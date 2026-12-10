import { isLiveAttempt, isUngradedFreeAttempt } from "../../features/analytics";
import {
  areAttemptsScoreComparable,
  attemptMatchesFilter,
  attemptSourceLabel,
  getAttemptSource,
  getEffectiveEvaluation,
  getSessionSourceSummary,
  isSelfCheckAttempt,
  sessionSourceSummaryLabel,
  verificationStatusLabel,
} from "../../features/evaluationSource";
import { SelfCheckPanel } from "../../features/evidence/SelfCheckPanel";
import { resolveConcept } from "../../services/workspaceService";
import type {
  Attempt,
  DataFilter,
  LearningMode,
  LearningSession,
  WorkspaceState,
} from "../../types";
import { EvaluationView } from "../EvaluationView";
import { Icon } from "../Icon";
import {
  Badge,
  Button,
  formatDate,
  phaseName,
  statusName,
} from "../UiPrimitives";

const MODE_BADGE: Record<LearningMode, string> = {
  quick_check: "빠른 확인",
  deep: "집중 학습",
  review: "복습",
};

export interface LearningHistoryCardProps {
  session: LearningSession;
  workspace: WorkspaceState;
  filter: DataFilter;
  selectedAttemptId: string | null;
  onSelectAttempt: (attemptId: string | null) => void;
  onOpenSession: (sessionId: string) => void;
  onSaveSelfCheck: (
    sessionId: string,
    attemptId: string,
    items: NonNullable<Attempt["selfCheckItems"]>,
    note?: string,
  ) => Promise<void>;
}

export function LearningHistoryCard({
  session: s,
  workspace,
  filter,
  selectedAttemptId,
  onSelectAttempt,
  onOpenSession,
  onSaveSelfCheck,
}: LearningHistoryCardProps) {
  const summary = getSessionSourceSummary(s);
  const sourceTitle =
    summary === "sample"
      ? "샘플 학습 이력"
      : sessionSourceSummaryLabel(summary);
  const visibleAttempts = s.attempts.filter((a) =>
    attemptMatchesFilter(s, a, filter),
  );
  const selectedAttempt =
    visibleAttempts.find((a) => a.id === selectedAttemptId) ?? null;

  const conceptObj = resolveConcept(s.conceptId, workspace, {
    title: s.conceptTitleSnapshot,
    course: s.subjectTitleSnapshot,
    subjectId: s.subjectId,
  });

  const sourceTone =
    summary === "live_only"
      ? "green"
      : summary === "local_ai_only"
        ? "teal"
        : summary === "mixed"
          ? "amber"
          : summary === "sample" || summary === "ungraded_only"
            ? "slate"
            : "violet";

  const explainAttempt = s.attempts.find((a) => a.phase === "EXPLAIN");
  const latestReviseAttempt = [...s.attempts]
    .reverse()
    .find((a) => a.phase === "REVISE");
  const explainEv = explainAttempt
    ? getEffectiveEvaluation(explainAttempt)
    : null;
  const reviseEv = latestReviseAttempt
    ? getEffectiveEvaluation(latestReviseAttempt)
    : null;
  const comparableChange =
    explainAttempt &&
    latestReviseAttempt &&
    explainEv?.total !== null &&
    explainEv?.total !== undefined &&
    reviseEv?.total !== null &&
    reviseEv?.total !== undefined &&
    areAttemptsScoreComparable(
      explainAttempt,
      latestReviseAttempt,
      s.conceptId,
      s.conceptId,
    )
      ? {
          before: explainEv.total,
          after: reviseEv.total,
          max: reviseEv.maxScore ?? 10,
          delta: Number((reviseEv.total - explainEv.total).toFixed(1)),
        }
      : null;

  return (
    <article className="v36-card" style={{ padding: "20px" }}>
      <div
        className="v36-card-head"
        style={{ marginBottom: visibleAttempts.length > 0 ? "14px" : "0" }}
      >
        <div>
          <div className="v36-inline-actions" style={{ marginBottom: "6px" }}>
            <Badge tone="slate">{conceptObj.course}</Badge>
            <Badge tone={sourceTone}>{sourceTitle}</Badge>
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
            {comparableChange && (
              <Badge tone={comparableChange.delta > 0 ? "green" : "slate"}>
                {comparableChange.before} → {comparableChange.after}/
                {comparableChange.max}
                {comparableChange.delta !== 0
                  ? ` (${comparableChange.delta > 0 ? "+" : ""}${comparableChange.delta}점)`
                  : ""}
              </Badge>
            )}
          </div>
          <h3 style={{ fontSize: "17px", margin: 0 }}>{conceptObj.title}</h3>
          <p className="v36-subcopy" style={{ marginTop: "4px" }}>
            {s.materialTitleSnapshot ? `${s.materialTitleSnapshot} · ` : ""}
            {MODE_BADGE[s.learningMode ?? "deep"]} ·{" "}
            {verificationStatusLabel(s.learningVerificationStatus)} ·{" "}
            {formatDate(s.updatedAt)}
          </p>
        </div>
        <Button kind="secondary" onClick={() => onOpenSession(s.id)}>
          자세히 보기 <Icon name="arrow" size={15} />
        </Button>
      </div>

      {visibleAttempts.length > 0 && (
        <div className="attempt-links">
          {visibleAttempts.map((a, i) => {
            const ungraded = isUngradedFreeAttempt(a);
            const isSelf = isSelfCheckAttempt(a);
            const isLive = isLiveAttempt(a);
            const ev = getEffectiveEvaluation(a);
            const chipScore = isSelf
              ? "자기점검"
              : ungraded
                ? "미평가"
                : !ev || ev.total === null
                  ? "보류"
                  : `${ev.total}/${ev.maxScore ?? 10}`;
            const sourceShort =
              getAttemptSource(a) === "local_ai_user"
                ? "로컬 AI"
                : isLive
                  ? "실제 AI"
                  : attemptSourceLabel(getAttemptSource(a));

            return (
              <button
                type="button"
                key={a.id}
                className={selectedAttemptId === a.id ? "active" : ""}
                onClick={() =>
                  onSelectAttempt(selectedAttemptId === a.id ? null : a.id)
                }
              >
                {i + 1}. {phaseName[a.phase]} · {chipScore} · {sourceShort}
                {a.assisted ? " · 힌트" : ""}
              </button>
            );
          })}
        </div>
      )}

      {selectedAttempt && (
        <div style={{ marginTop: "16px" }}>
          {isSelfCheckAttempt(selectedAttempt) ? (
            <SelfCheckPanel
              session={s}
              attempt={selectedAttempt}
              workspace={workspace}
              onSaveSelfCheck={(items, note) =>
                onSaveSelfCheck(s.id, selectedAttempt.id, items, note)
              }
            />
          ) : (
            <EvaluationView
              conceptId={s.conceptId}
              attempt={selectedAttempt}
              before={s.attempts.find((item) => item.phase === "EXPLAIN")}
              revisionCount={
                s.attempts.filter((item) => item.phase === "REVISE").length
              }
            />
          )}
        </div>
      )}
    </article>
  );
}
