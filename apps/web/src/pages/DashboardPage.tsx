import { useEffect, useRef, useState } from "react";
import { useAppContext } from "../appContext";
import { Icon } from "../components/Icon";
import { PdfUploadDropzone } from "../components/materials/PdfUploadDropzone";
import {
  Badge,
  Button,
  formatDate,
  phaseName,
  statusName,
} from "../components/UiPrimitives";
import {
  buildReviewRecommendations,
  type ReviewRecommendation,
} from "../features/review";
import { useAppNavigate } from "../navigation";
import { currentStep } from "../scenarioEngine";
import {
  getMaterialConcepts,
  getSubjectById,
  isDbDemoConcept,
  resolveConcept,
} from "../services/workspaceService";

const LEGACY_OLLAMA = import.meta.env.VITE_LEGACY_OLLAMA === "true";

function reviewSourceBadge(source: ReviewRecommendation["source"]): {
  label: string;
  tone: string;
} {
  if (source === "live") return { label: "외부 AI", tone: "green" };
  if (source === "local_ai") return { label: "로컬 AI", tone: "teal" };
  return { label: "체험용", tone: "amber" };
}

export default function DashboardPage() {
  const { state, workspace, aiMode, start } = useAppContext();
  const navigate = useAppNavigate();
  const [guideOpen, setGuideOpen] = useState(false);
  const guideTriggerRef = useRef<HTMLButtonElement | null>(null);
  const guideCloseRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!guideOpen) return;
    guideCloseRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setGuideOpen(false);
        guideTriggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [guideOpen]);

  const userSessions = state.sessions.filter((s) => s.origin !== "sample");
  const isFirstVisit =
    workspace.materials.length === 0 && userSessions.length === 0;

  const unfinishedSession =
    userSessions.find(
      (s) => s.id === state.activeSessionId && s.status !== "COMPLETED",
    ) ??
    userSessions.find(
      (s) =>
        s.status === "WAITING_INPUT" ||
        s.status === "SHOWING_RESULT" ||
        s.status === "PAUSED",
    ) ??
    null;

  const reviewFilter =
    aiMode === "live" ? "live" : aiMode === "local_ai" ? "local_ai" : "all";
  const reviewList = buildReviewRecommendations(
    state.sessions,
    new Date(),
    reviewFilter,
  );
  const urgentReviews = reviewList
    .filter(
      (r) =>
        r.reasonKind === "MISCONCEPTION" ||
        r.reasonKind === "MISSING_CORE" ||
        r.reasonKind === "TRANSFER_FAILED" ||
        r.reasonKind === "HOLD_REVIEW" ||
        r.isDue,
    )
    .slice(0, 3);

  const recentMaterials = [...workspace.materials]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 3);

  const launchReview = (rec: ReviewRecommendation) => {
    const targetConcept = resolveConcept(rec.conceptId, workspace);
    const isDb = isDbDemoConcept(targetConcept.id);
    const linkedMat = workspace.materials.find(
      (m) =>
        targetConcept.linkedMaterialIds?.includes(m.id) ||
        m.linkedConceptIds.includes(targetConcept.id),
    );
    void start(
      rec.scenarioId,
      rec.conceptId,
      isDb && aiMode === "mock" ? "guided" : "free",
      "review",
      rec.parentSessionId,
      {
        targetCriterionIds: rec.targetCriterionIds,
        reviewQuestionId: rec.reviewQuestionId,
        basisSource: rec.source,
        reasonText: rec.reasonText,
      },
      isDb
        ? undefined
        : {
            subjectId: targetConcept.subjectId,
            subjectTitleSnapshot: targetConcept.course,
            conceptTitleSnapshot: targetConcept.title,
            materialId: linkedMat?.id,
            materialTitleSnapshot: linkedMat?.title,
            customQuestionText: targetConcept.explainQuestion,
            customTransferQuestionText: targetConcept.transferQuestion,
            sessionEvaluationMode:
              aiMode === "mock" ? "self_check" : "live_ai",
          },
    );
  };

  return (
    <div className="v36-page-stack">
      {/* SCREEN 01: PDF-First Studio Hero */}
      <section className="v4-home-hero" aria-label="Explain-It PDF 역설명 스튜디오">
        <div className="v4-home-hero-head">
          <div className="v4-home-hero-copy">
            <span className="v36-hero-kicker">
              <Icon name="spark" size={14} /> AI에게 배우는 것에서, AI에게
              설명하는 것으로.
            </span>
            <h1>읽었다고, 이해한 것은 아닙니다.</h1>
            <p className="v36-hero-sub">
              강의자료를 올리고 핵심 개념을 내 말로 설명해 보세요.
              원문 근거를 확인하며 설명을 보완할 수 있어요.
            </p>
          </div>
          <div className="v4-home-hero-actions">
            {!LEGACY_OLLAMA && recentMaterials.length === 0 && (
              <Button kind="ghost" onClick={() => navigate("/materials")}>내 강의자료 전체 보기</Button>
            )}
            <button
              ref={guideTriggerRef}
              type="button"
              className="btn btn-secondary"
              onClick={() => setGuideOpen(true)}
            >
              <Icon name="help" size={16} /> Explain-It 이용 방법
            </button>
          </div>
        </div>

        {/* Primary Action: PDF Upload + Inline Real-Time 4-Stage Pipeline + 1-Click Sample PDFs */}
        <PdfUploadDropzone />
      </section>

      {/* Resume Unfinished Session Banner */}
      {unfinishedSession && (
        <section className="v36-resume-banner" aria-label="이어서 학습하기">
          <div>
            <div className="v36-resume-meta">
              <Badge tone="violet">이어서 학습하기</Badge>
              <Badge tone="slate">
                {
                  resolveConcept(unfinishedSession.conceptId, workspace, {
                    title: unfinishedSession.conceptTitleSnapshot,
                    course: unfinishedSession.subjectTitleSnapshot,
                  }).course
                }
              </Badge>
              <Badge tone="slate">
                {currentStep(unfinishedSession)
                  ? `${phaseName[currentStep(unfinishedSession)!.phase]} · `
                  : ""}
                {statusName[unfinishedSession.status]}
              </Badge>
            </div>
            <h2>
              {
                resolveConcept(unfinishedSession.conceptId, workspace, {
                  title: unfinishedSession.conceptTitleSnapshot,
                  course: unfinishedSession.subjectTitleSnapshot,
                }).title
              }
            </h2>
            <p>
              최근 학습 {formatDate(unfinishedSession.updatedAt)}
              {unfinishedSession.draft.trim()
                ? ` · 작성하던 설명 ${unfinishedSession.draft.trim().length}자 보관 중`
                : " · 중단한 단계부터 바로 이어서 설명할 수 있어요."}
            </p>
          </div>
          <Button
            onClick={() => navigate(`/learn/session/${unfinishedSession.id}`)}
          >
            이어서 학습하기 <Icon name="arrow" size={16} />
          </Button>
        </section>
      )}

      {/* Recent Uploaded Materials */}
      {recentMaterials.length > 0 && (
        <section aria-label="최근 등록한 강의자료">
          <div className="v36-section-head">
            <div>
            <h2>내 강의자료</h2>
              <p>자료를 선택하면 핵심 개념 로드맵에서 바로 역설명을 시작할 수 있어요.</p>
            </div>
            <Button kind="ghost" onClick={() => navigate("/materials")}>
              내 강의자료 전체 보기 <Icon name="arrow" size={15} />
            </Button>
          </div>
          <div className="v4-material-grid">
            {recentMaterials.map((mat) => {
              const subj = getSubjectById(mat.subjectId, workspace);
              const concepts = getMaterialConcepts(mat.id, workspace);
              return (
                <article
                  key={mat.id}
                  className="v4-material-card"
                  onClick={() =>
                    navigate(`/materials/${encodeURIComponent(mat.id)}`)
                  }
                >
                  <div className="v4-material-card-badges">
                    <Badge tone="violet">
                      {subj?.name ?? mat.inferredSubjectName ?? "내 강의자료"}
                    </Badge>
                    {mat.isSampleMaterial && (
                      <Badge tone="amber">
                        {mat.sampleDisclaimer ?? "체험용 제작 자료"}
                      </Badge>
                    )}
                    <Badge
                      tone={mat.blueprintStatus === "ready" ? "green" : "slate"}
                    >
                      {mat.blueprintStatus === "ready"
                        ? "AI 로드맵 준비됨"
                        : "규칙 기반 로드맵"}
                    </Badge>
                  </div>
                  <h3>{mat.title}</h3>
                  <p className="v4-material-summary">
                    {mat.summaryOneLine ??
                      `${mat.pageCount}쪽 강의자료 · 핵심 개념 ${concepts.length}개`}
                  </p>
                  <div className="v4-material-card-foot">
                    <small>
                      {mat.pageCount}쪽 · 개념 {concepts.length}개 ·{" "}
                      {formatDate(mat.updatedAt)}
                    </small>
                    <Button
                      kind="secondary"
                      onClick={() =>
                        navigate(`/materials/${encodeURIComponent(mat.id)}`)
                      }
                    >
                      학습 열기 <Icon name="arrow" size={14} />
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Today's Review (real review engine items only) */}
      {urgentReviews.length > 0 && (
        <section aria-label="복습이 필요한 개념">
          <div className="v36-section-head">
            <div>
              <h2>다시 확인하면 좋을 개념</h2>
              <p>
                이전 설명에서 오개념이 있었거나 빠뜨린 핵심 개념을 우선 정리했어요.
              </p>
            </div>
            <Button kind="ghost" onClick={() => navigate("/history")}>
              학습 기록 보기 <Icon name="arrow" size={15} />
            </Button>
          </div>
          <div className="v36-review-grid">
            {urgentReviews.map((rec) => {
              const concept = resolveConcept(rec.conceptId, workspace);
              const badge = reviewSourceBadge(rec.source);
              return (
                <article
                  key={`${rec.parentSessionId}-${rec.conceptId}`}
                  className="v36-review-card"
                >
                  <div className="v36-review-card-top">
                    <Badge tone={badge.tone}>{badge.label}</Badge>
                    <Badge tone="amber">복습 추천</Badge>
                  </div>
                  <h3>{concept.title}</h3>
                  <p>{rec.reasonText}</p>
                  <Button
                    kind="secondary"
                    onClick={() => launchReview(rec)}
                  >
                    다시 설명해 보기 <Icon name="arrow" size={14} />
                  </Button>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* First-Visit Simple 3-Step Guide (zero fake stats, zero hardcoded DB catalog) */}
      {LEGACY_OLLAMA && isFirstVisit && (
        <section className="v36-onboarding-strip" aria-label="Explain-It 학습 3단계">
          <div className="v36-section-head">
            <div>
              <h2>PDF 하나로 시작하는 3단계 역설명 학습</h2>
              <p>
                복잡한 설정 없이 강의자료만 올리면 바로 자신의 이해 상태를 점검할 수 있어요.
              </p>
            </div>
          </div>
          <ol className="v36-onboarding-grid">
            <li>
              <span className="v36-step-num">01</span>
              <strong>강의자료 PDF 업로드</strong>
              <p>
                수업 PDF나 필기를 올리면 AI가 핵심 개념과 역설명 질문을 자동으로 정리해요.
              </p>
            </li>
            <li>
              <span className="v36-step-num">02</span>
              <strong>내 말로 독립 설명 · AI 진단</strong>
              <p>
                정답을 보지 않고 설명하면, 원문 근거에 비추어 이해·오개념·누락을 구분해 드려요.
              </p>
            </li>
            <li>
              <span className="v36-step-num">03</span>
              <strong>자기 교정 · Before & After 확인</strong>
              <p>
                정답 대신 교정 질문으로 스스로 생각을 고치고, 처음과 달라진 이해 변화를 비교해요.
              </p>
            </li>
          </ol>
        </section>
      )}

      {/* Accessible How-To Modal */}
      {guideOpen && (
        <div
          className="v36-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="v4-guide-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setGuideOpen(false);
              guideTriggerRef.current?.focus();
            }
          }}
        >
          <div className="v36-modal-card">
            <div className="v36-modal-head">
              <div>
                <span className="eyebrow">Explain-It 이용 방법</span>
                <h2 id="v4-guide-title">강의자료로 역설명 학습하는 법</h2>
              </div>
              <button
                ref={guideCloseRef}
                type="button"
                className="v36-icon-btn"
                aria-label="이용 방법 닫기"
                onClick={() => {
                  setGuideOpen(false);
                  guideTriggerRef.current?.focus();
                }}
              >
                <Icon name="close" size={18} />
              </button>
            </div>
            <ol className="v36-guide-steps">
              <li>
                <strong>1. PDF 강의자료 올리기</strong>
                <p>
                  수업 PDF를 드래그해 올리거나 홈의 체험용 제작 PDF를 클릭하세요.
                  {LEGACY_OLLAMA
                    ? "브라우저에서 텍스트를 추출하고 내 PC 로컬 AI가 핵심 개념과 질문을 구성합니다."
                    : "외부 전송 안내를 확인하면 Gemini가 추출된 텍스트로 개념과 질문을 구성해요."}
                </p>
              </li>
              <li>
                <strong>2. 정답 없이 자신의 말로 설명하기</strong>
                <p>
                  개념을 고르면 평가 기준이나 모범 답안을 먼저 보여주지 않습니다.
                  지금 머릿속에 이해된 만큼만 편하게 설명해 보세요.
                </p>
              </li>
              <li>
                <strong>3. 원문 근거 진단 · 자기 교정 · 성장 비교</strong>
                <p>
                  정확히 이해한 개념, 다르게 이해한 오개념, 빠진 개념을 PDF 원문 인용과 함께 확인하고,
                  교정 질문에 따라 다시 설명해 Before & After 변화를 확인합니다.
                </p>
              </li>
            </ol>
            <div className="v36-modal-foot">
              <Button
                kind="ghost"
                onClick={() => {
                  setGuideOpen(false);
                  navigate("/settings?tab=demo");
                }}
              >
                비상 시연·설정 보기
              </Button>
              <Button
                onClick={() => {
                  setGuideOpen(false);
                  guideTriggerRef.current?.focus();
                }}
              >
                바로 시작하기
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
