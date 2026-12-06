import { useState } from "react";
import { useAppContext } from "../appContext";
import { EvaluationView } from "../components/EvaluationView";
import { Icon } from "../components/Icon";
import {
  Badge,
  Button,
  Empty,
  formatDate,
  Heading,
  phaseName,
  statusName,
} from "../components/UiPrimitives";
import { getConcept, getScenario } from "../data/catalog";
import {
  filterSessionsBySource,
  isLiveAttempt,
  isUngradedFreeAttempt,
  sessionSourceKind,
} from "../features/analytics";
import { useAppNavigate } from "../navigation";
import type { DataFilter, LearningMode } from "../types";

const FILTER_TABS: { id: DataFilter; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "live", label: "실제 AI" },
  { id: "mock", label: "체험 기록" },
  { id: "sample", label: "샘플 이력" },
];

const MODE_BADGE: Record<LearningMode, string> = {
  quick_check: "빠른 확인",
  deep: "집중 학습",
  review: "복습",
};

export default function HistoryPage() {
  const { state } = useAppContext();
  const navigate = useAppNavigate();
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<DataFilter>("all");

  const filteredSessions = filterSessionsBySource(state.sessions, filter);
  const all = filteredSessions.flatMap((s) =>
    s.attempts.map((a) => ({ session: s, attempt: a })),
  );

  const countBy = (f: DataFilter) =>
    filterSessionsBySource(state.sessions, f).length;

  return (
    <>
      <Heading
        eyebrow="학습 기록"
        title="학습 기록"
        detail="실제 AI 평가, 체험 기록, 샘플 이력을 구분해 답변과 진단 결과를 다시 볼 수 있어요."
      />

      <div
        className="filter-pills"
        role="tablist"
        aria-label="학습 기록 출처 필터"
      >
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={filter === tab.id}
            className={filter === tab.id ? "active" : ""}
            onClick={() => setFilter(tab.id)}
          >
            {tab.label} <b>{countBy(tab.id)}</b>
          </button>
        ))}
      </div>

      <div className="history-metrics">
        <span>
          <strong>{filteredSessions.length}</strong>표시된 세션
        </span>
        <span>
          <strong>{all.length}</strong>작성한 답변
        </span>
        <span>
          <strong>
            {filteredSessions.filter((s) => s.status === "COMPLETED").length}
          </strong>
          완료한 여정
        </span>
      </div>
      {filteredSessions.length ? (
        <div className="history-list">
          {filteredSessions.map((s) => {
            const kind = sessionSourceKind(s);
            const sourceTitle =
              kind === "sample"
                ? "샘플 학습 이력"
                : kind === "live"
                  ? "실제 AI 평가"
                  : "체험 기록";
            return (
              <div className="history-card" key={s.id}>
                <div className="history-head">
                  <span
                    className={`concept-icon ${getConcept(s.conceptId).accent}`}
                  >
                    {getConcept(s.conceptId).code}
                  </span>
                  <span>
                    <strong>{getConcept(s.conceptId).title}</strong>
                    <small>
                      {sourceTitle} ·{" "}
                      {MODE_BADGE[s.learningMode ?? "deep"]} ·{" "}
                      {getScenario(s.scenarioId).title} ·{" "}
                      {formatDate(s.updatedAt)}
                    </small>
                  </span>
                  <div className="history-badges">
                    <Badge
                      tone={
                        kind === "live"
                          ? "green"
                          : kind === "sample"
                            ? "slate"
                            : "violet"
                      }
                    >
                      {sourceTitle}
                    </Badge>
                    <Badge
                      tone={
                        s.status === "COMPLETED"
                          ? "green"
                          : s.status === "REVIEW_REQUIRED"
                            ? "slate"
                            : "amber"
                      }
                    >
                      {statusName[s.status]}
                    </Badge>
                  </div>
                  <Button
                    kind="ghost"
                    onClick={() => navigate(`/session/${s.id}`)}
                  >
                    열기 <Icon name="external" size={16} />
                  </Button>
                </div>
                <div className="attempt-links">
                  {s.attempts.length ? (
                    s.attempts.map((a, i) => {
                      const ungraded = isUngradedFreeAttempt(a);
                      const isLive = isLiveAttempt(a);
                      const chipScore = ungraded
                        ? "미검증"
                        : a.evaluation.total === null
                          ? "보류"
                          : `${a.evaluation.total}/10`;
                      return (
                        <button
                          className={selected === a.id ? "active" : ""}
                          key={a.id}
                          onClick={() =>
                            setSelected(selected === a.id ? null : a.id)
                          }
                        >
                          {i + 1}. {phaseName[a.phase]} · {chipScore}
                          {isLive ? " (AI)" : ""}
                          {a.assisted ? " · 힌트" : ""}
                        </button>
                      );
                    })
                  ) : (
                    <span>아직 제출한 답변이 없습니다.</span>
                  )}
                </div>
                {all.find((item) => item.attempt.id === selected)?.session.id ===
                  s.id && (
                  <EvaluationView
                    attempt={
                      all.find((item) => item.attempt.id === selected)!.attempt
                    }
                    before={s.attempts.find((item) => item.phase === "EXPLAIN")}
                    revisionCount={
                      s.attempts.filter((item) => item.phase === "REVISE")
                        .length
                    }
                  />
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <Empty
          title={
            filter === "all"
              ? "저장된 학습 기록이 없습니다"
              : `${FILTER_TABS.find((t) => t.id === filter)?.label} 기록이 아직 없습니다`
          }
          detail={
            filter === "all"
              ? "학습을 시작하면 답변과 진단 결과가 브라우저에 저장됩니다."
              : "다른 출처 탭을 선택하거나 새로운 학습을 시작해 보세요."
          }
          action={
            filter === "all" ? (
              <Button onClick={() => navigate("/learn")}>
                학습 시작하기 <Icon name="arrow" size={16} />
              </Button>
            ) : (
              <Button kind="secondary" onClick={() => setFilter("all")}>
                전체 기록 보기
              </Button>
            )
          }
        />
      )}
    </>
  );
}
