import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { Badge, Button } from "../../components/UiPrimitives";
import { getCuratedConceptSpec } from "../../data/expandedContent";
import { getAllMaterialChunksWithStatus } from "../../infrastructure/materialStore";
import { resolveConcept } from "../../services/workspaceService";
import type {
  Attempt,
  EvidenceRecord,
  EvidenceSearchStatus,
  LearningSession,
  RubricScope,
  SelfCheckItem,
  SelfCheckStatus,
  WorkspaceState,
} from "../../types";
import { LatestSearchCoordinator } from "./latestSearchCoordinator";
import {
  LOCAL_SEARCH_DISCLAIMER,
  searchLocalEvidence,
} from "./localEvidenceSearch";

const STATUS_OPTIONS: { value: Exclude<SelfCheckStatus, "unchecked">; label: string }[] = [
  { value: "understood", label: "충분히 설명함" },
  { value: "partial", label: "일부 보완 필요" },
  { value: "needs_review", label: "다시 확인 필요" },
];

const SCOPE_LABELS: Record<RubricScope, string> = {
  quick_check: "빠른 확인 기준",
  full_explanation: "전체 설명 기준",
  transfer: "응용 질문 기준",
  targeted_review: "맞춤 복습 기준",
};

export function SelfCheckPanel({
  session,
  attempt,
  workspace,
  onSaveSelfCheck,
}: {
  session: LearningSession;
  attempt: Attempt;
  workspace: WorkspaceState;
  onSaveSelfCheck: (
    items: NonNullable<Attempt["selfCheckItems"]>,
    note?: string,
  ) => Promise<void>;
}) {
  const concept = resolveConcept(session.conceptId, workspace, {
    title: session.conceptTitleSnapshot,
    course: session.subjectTitleSnapshot,
    subjectId: session.subjectId,
  });
  const curated = getCuratedConceptSpec(session.conceptId);

  const [items, setItems] = useState<NonNullable<Attempt["selfCheckItems"]>>(
    attempt.selfCheckItems ?? [],
  );
  const [note, setNote] = useState(attempt.selfCheckNote ?? "");
  const [savedNotice, setSavedNotice] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchRetryTick, setSearchRetryTick] = useState(0);
  const [evidenceItems, setEvidenceItems] = useState<EvidenceRecord[]>([]);
  const [searchStatus, setSearchStatus] = useState<EvidenceSearchStatus>("ok");
  const [searchStatusWarning, setSearchStatusWarning] = useState<string | null>(
    null,
  );
  const [searchError, setSearchError] = useState<string | null>(null);
  const [loadingEvidence, setLoadingEvidence] = useState(false);
  const coordinatorRef = useRef<
    LatestSearchCoordinator<{
      items: EvidenceRecord[];
      status: EvidenceSearchStatus;
      warning?: string;
      error?: string;
    }> | null
  >(null);
  if (!coordinatorRef.current) {
    coordinatorRef.current = new LatestSearchCoordinator();
  }

  useEffect(() => {
    setItems(attempt.selfCheckItems ?? []);
    setNote(attempt.selfCheckNote ?? "");
    setSavedNotice("");
  }, [attempt.id]);

  // Stable scalar signatures covering all 7 search dependencies without object-reference loops (Task 11)
  const effectiveSubjectId = session.subjectId ?? concept.subjectId ?? "";
  const materialsSignature = workspace.materials
    .map((m) => `${m.id}:${m.version}:${m.updatedAt}:${m.chunkCount}`)
    .join("|");
  const documentIdsKey = (
    session.materialId ? [session.materialId] : concept.linkedMaterialIds ?? []
  ).join("|");
  const linkedChunkIdsKey = (concept.linkedChunkIds ?? []).join("|");
  const effectiveQuery =
    searchQuery.trim() || `${concept.title} ${attempt.answer.slice(0, 120)}`;

  useEffect(() => {
    let mounted = true;
    const coordinator = coordinatorRef.current!;
    setLoadingEvidence(true);
    setSearchError(null);

    const docIds = documentIdsKey ? documentIdsKey.split("|") : undefined;
    const chunkIds = linkedChunkIdsKey ? linkedChunkIdsKey.split("|") : undefined;

    void coordinator
      .run(async () => {
        const load = await getAllMaterialChunksWithStatus({
          subjectId: effectiveSubjectId || undefined,
        });
        const res = searchLocalEvidence({
          query: effectiveQuery,
          chunks: load.chunks,
          materials: workspace.materials,
          options: {
            subjectId: effectiveSubjectId || undefined,
            conceptId: session.conceptId,
            documentIds: docIds,
            linkedChunkIds: chunkIds,
            limit: 5,
            includeDemoFixtures: false,
          },
        });
        const effectiveStatus: EvidenceSearchStatus =
          load.status === "idb_error" && res.items.length === 0
            ? "idb_error"
            : load.status === "cached_partial"
              ? "cached_partial"
              : load.status === "temporary_only"
                ? "temporary_only"
                : res.items.length === 0
                  ? "empty"
                  : "ok";
        return {
          items: res.items,
          status: effectiveStatus,
          warning: load.warning,
          error: load.error,
        };
      })
      .then((outcome) => {
        if (!mounted || outcome.stale) return;
        if (outcome.ok && outcome.data) {
          setEvidenceItems(outcome.data.items);
          setSearchStatus(outcome.data.status);
          setSearchStatusWarning(outcome.data.warning ?? null);
          setSearchError(
            outcome.data.status === "idb_error"
              ? outcome.data.error ?? "IndexedDB 원문 조회에 실패했습니다."
              : null,
          );
        } else {
          setEvidenceItems([]);
          setSearchStatus("idb_error");
          setSearchStatusWarning(null);
          setSearchError(
            outcome.error ?? "자료 근거를 검색하는 중 오류가 발생했습니다.",
          );
        }
        setLoadingEvidence(false);
      });

    return () => {
      mounted = false;
      coordinator.invalidate();
    };
  }, [
    attempt.id,
    attempt.answer,
    effectiveQuery,
    materialsSignature,
    effectiveSubjectId,
    session.conceptId,
    concept.title,
    documentIdsKey,
    linkedChunkIdsKey,
    searchRetryTick,
  ]);

  const setItemStatus = (
    criterionId: string,
    status: Exclude<SelfCheckStatus, "unchecked">,
  ) => {
    const next: SelfCheckItem[] = items.map((item) =>
      item.criterionId === criterionId
        ? { ...item, status, legacyDefaultUncertain: false }
        : item,
    );
    setItems(next);
    setSavedNotice("");
    void onSaveSelfCheck(next, note).then(() =>
      setSavedNotice("자기점검 상태가 저장되었습니다."),
    );
  };

  const understoodCount = items.filter((i) => i.status === "understood").length;
  const partialCount = items.filter((i) => i.status === "partial").length;
  const needsReviewCount = items.filter(
    (i) => i.status === "needs_review",
  ).length;
  const uncheckedRequiredCount = items.filter(
    (i) => i.required !== false && i.status === "unchecked",
  ).length;
  const hasLegacyUncertain = items.some((i) => Boolean(i.legacyDefaultUncertain));
  const scopeLabel = SCOPE_LABELS[attempt.rubricScope ?? "full_explanation"];

  return (
    <div className="evaluation self-check-view">
      <section className="surface ungraded-user-card" role="status">
        <div className="surface-head">
          <div>
            <span className="eyebrow">자기설명 · 자기점검 (무비용)</span>
            <h2>내 설명을 저장하고 자료 근거와 직접 비교해 보세요</h2>
          </div>
          <Badge tone="teal">자기점검 · 실제 AI 점수 없음</Badge>
        </div>
        <p className="ungraded-copy">
          이 개념은 검증된 외부 AI 채점을 호출하지 않고{" "}
          <strong>자기설명 원문 보존 + 근거 후보 확인 + 자기점검</strong>으로
          학습합니다. 실제 AI 평가 평균이나 실제 AI 정복률에는 합산되지
          않습니다.
        </p>
        <div className="self-answer-box">
          <small>내가 작성한 설명 (원본 보존)</small>
          <p className="answer-copy">{attempt.answer}</p>
        </div>
      </section>

      <section className="surface ws-card" aria-label="자기점검 체크리스트">
        <div className="surface-head">
          <div>
            <span className="eyebrow">
              직접 이해도 점검 · {scopeLabel} (실제 AI 판정 아님)
            </span>
            <h2>자기점검 체크리스트</h2>
          </div>
          <Badge tone={uncheckedRequiredCount > 0 ? "amber" : "slate"}>
            {uncheckedRequiredCount > 0
              ? `필수 미선택 ${uncheckedRequiredCount}개 · `
              : ""}
            충분함 {understoodCount} · 보완 {partialCount} · 다시 확인{" "}
            {needsReviewCount}
          </Badge>
        </div>
        {uncheckedRequiredCount > 0 && (
          <p className="topic-feedback warning" role="status">
            필수 자기점검 항목 {uncheckedRequiredCount}개가 아직 미선택
            상태입니다. 항목을 직접 선택해야 교정 필요 여부를 정확히 안내할 수
            있으며, 미선택 항목은 이해 완료로 처리되지 않습니다.
          </p>
        )}
        {hasLegacyUncertain && (
          <p className="topic-feedback" role="status">
            이전 버전 기본값으로 저장된 자기점검 항목이 포함되어 있습니다. 실제
            이해도에 맞게 다시 선택해 주세요.
          </p>
        )}
        {attempt.selfCheckSkipped && (
          <p className="topic-feedback warning" role="status">
            이 답변은 자기점검을 건너뛰어 미완료 상태로 기록되었습니다. 언제든
            아래 항목을 선택해 점검을 마칠 수 있습니다.
          </p>
        )}
        <div className="self-check-list">
          {items.map((item) => (
            <div className="self-check-row" key={item.criterionId}>
              <div>
                <div className="review-rec-head">
                  <Badge tone={item.required === false ? "slate" : "violet"}>
                    {item.required === false ? "선택" : "필수"}
                  </Badge>
                  {item.status === "unchecked" && (
                    <Badge tone="amber">미선택</Badge>
                  )}
                  {item.legacyDefaultUncertain && (
                    <Badge tone="slate">기존 기록 · 재확인 권장</Badge>
                  )}
                </div>
                <p>{item.title}</p>
              </div>
              <div
                className="self-check-btns"
                role="group"
                aria-label={`${item.title} 자기점검 선택`}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={item.status === opt.value}
                    className={`sc-btn sc-${opt.value} ${item.status === opt.value ? "active" : ""}`}
                    onClick={() => setItemStatus(item.criterionId, opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <label className="ws-field self-check-note">
          <span>스스로 정리한 보완 메모 (선택)</span>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => {
              void onSaveSelfCheck(items, note).then(() =>
                setSavedNotice("자기점검 메모가 저장되었습니다."),
              );
            }}
            placeholder="헷갈렸던 부분이나 다시 확인할 내용을 짧게 남겨 두세요."
          />
        </label>
        {savedNotice && (
          <small className="wizard-note" role="status">
            <Icon name="check" size={14} /> {savedNotice}
          </small>
        )}
      </section>

      <section className="surface ws-card" aria-label="연결된 자료 근거 후보">
        <div className="surface-head">
          <div>
            <span className="eyebrow">자료 기반 근거 확인</span>
            <h2>관련 강의자료 · 공식 참고 원문</h2>
          </div>
          <Badge tone="slate">로컬 키워드 검색</Badge>
        </div>
        <div className="inline-add-row">
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="내 강의자료에서 키워드로 추가 검색..."
            aria-label="세션 근거 검색어"
          />
          {searchQuery && (
            <Button kind="ghost" onClick={() => setSearchQuery("")}>
              초기화
            </Button>
          )}
        </div>
        <p className="wizard-note">{LOCAL_SEARCH_DISCLAIMER}</p>
        {!loadingEvidence &&
          (searchStatus === "cached_partial" ||
            searchStatus === "temporary_only") &&
          searchStatusWarning && (
            <div className="pre-submit-warning stacked" role="status">
              <Icon name="alert" size={16} />
              <div className="warning-copy">
                <strong>
                  {searchStatus === "cached_partial"
                    ? "캐시 기반 제한적 검색 (IndexedDB 조회 오류)"
                    : "임시 자료 기반 검색 (영구 저장 아님)"}
                </strong>
                <p>{searchStatusWarning}</p>
              </div>
            </div>
          )}
        {loadingEvidence ? (
          <p className="wizard-note">관련 원문을 찾는 중...</p>
        ) : searchError ? (
          <div className="pre-submit-warning" role="alert">
            <Icon name="alert" size={16} />
            <div>
              <strong>자료 근거 검색 중 오류가 발생했습니다</strong>
              <p>{searchError}</p>
            </div>
            <Button
              kind="secondary"
              onClick={() => setSearchRetryTick((n) => n + 1)}
            >
              다시 검색
            </Button>
          </div>
        ) : evidenceItems.length > 0 ? (
          <div className="evidence-search-list">
            {evidenceItems.map((ev) => (
              <blockquote className="evidence-card" key={ev.id}>
                <div className="review-rec-head">
                  <strong>
                    <Icon name="book" size={14} /> {ev.materialName}
                  </strong>
                  <Badge
                    tone={
                      ev.evidenceType === "user_material" ? "teal" : "violet"
                    }
                  >
                    {ev.evidenceType === "user_material"
                      ? "사용자 업로드 자료"
                      : "공식 문서 참고 요약"}
                  </Badge>
                  <small>{ev.locator}</small>
                </div>
                <p>“{ev.excerpt}”</p>
                {ev.sourceUrl && (
                  <a href={ev.sourceUrl} target="_blank" rel="noreferrer">
                    공식 문서 원문 보기
                  </a>
                )}
              </blockquote>
            ))}
          </div>
        ) : (
          <p className="review-empty-inline">
            연결된 강의자료 청크가 아직 없습니다. ‘나의 학습 → 자료 등록’에서
            PDF나 노트를 올리면 여기서 실제 원문 페이지를 함께 확인할 수 있어요.
          </p>
        )}

        {curated && (
          <details className="ws-inline-details reference-compare">
            <summary>제출 후 참고 설명 예시 비교하기 (정답 강제 아님)</summary>
            <p className="answer-copy">
              {attempt.phase === "TRANSFER"
                ? curated.transferExample
                : curated.referenceExample}
            </p>
            <small>
              참고 예시는 제출 후 자기점검 비교 용도로만 제공되며, 내 설명은
              위 원문 그대로 저장되었습니다.
            </small>
          </details>
        )}
      </section>
    </div>
  );
}
