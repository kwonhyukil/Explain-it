import type { ReviewRecommendation } from "../../features/review";
import type { TodayRecommendation } from "../../features/studyPlan";
import { resolveConcept } from "../../services/workspaceService";
import type { WorkspaceState } from "../../types";
import { Icon } from "../Icon";
import { Badge, Button, Empty } from "../UiPrimitives";

export interface ReviewRecommendationListProps {
  reviews: ReviewRecommendation[];
  selfCheckAndPlanRecs: TodayRecommendation[];
  workspace: WorkspaceState;
  onStartReview: (rec: ReviewRecommendation) => void;
  onStartTodayRec: (rec: TodayRecommendation) => void;
  onOpenLearn: () => void;
}

function sourceBadge(source: ReviewRecommendation["source"]): {
  label: string;
  tone: string;
} {
  if (source === "live") return { label: "실제 AI", tone: "green" };
  if (source === "local_ai") return { label: "로컬 AI", tone: "teal" };
  return { label: "체험용", tone: "amber" };
}

function intervalCopy(days: number | null): string {
  if (days === null) return "보류 · 재확인 필요";
  if (days === 0) return "오늘 다시 설명 권장";
  return `${days}일 주기 복습`;
}

export function ReviewRecommendationList({
  reviews,
  selfCheckAndPlanRecs,
  workspace,
  onStartReview,
  onStartTodayRec,
  onOpenLearn,
}: ReviewRecommendationListProps) {
  if (reviews.length === 0 && selfCheckAndPlanRecs.length === 0) {
    return (
      <Empty
        icon="book"
        title="지금 다시 확인할 복습 개념이 없어요"
        detail="학습을 진행하면 오개념이나 빠진 개념, 복습 주기가 지난 개념을 이곳에 정리해 드려요."
        action={
          <Button onClick={onOpenLearn}>
            새 개념 학습하기 <Icon name="arrow" size={16} />
          </Button>
        }
      />
    );
  }

  return (
    <div className="v36-review-list">
      {reviews.map((rec) => {
        const concept = resolveConcept(rec.conceptId, workspace);
        const badge = sourceBadge(rec.source);
        return (
          <article
            className="v36-review-item"
            key={`${rec.conceptId}-${rec.source}`}
          >
            <div className="v36-review-item-body">
              <div className="v36-review-item-top">
                <strong>{concept.title}</strong>
                <Badge tone="slate">{concept.course}</Badge>
                <Badge tone={badge.tone}>{badge.label}</Badge>
                <Badge tone={rec.isDue || rec.intervalDays === 0 ? "amber" : "slate"}>
                  {rec.reasonKind === "HOLD_REVIEW" ? "판정 보류" : rec.intervalDays === 0 ? "미해결 · 다시 설명" : rec.isDue ? "오늘 복습" : "복습 예정 · " + intervalCopy(rec.intervalDays)}
                </Badge>
                {rec.weakItems[0] && (
                  <Badge tone="violet">보완: {rec.weakItems[0]}</Badge>
                )}
              </div>
              <p>{rec.reasonText}</p>
            </div>
            <Button onClick={() => onStartReview(rec)}>
              다시 설명하기 <Icon name="arrow" size={15} />
            </Button>
          </article>
        );
      })}

      {selfCheckAndPlanRecs.map((rec) => (
        <article className="v36-review-item" key={rec.id}>
          <div className="v36-review-item-body">
            <div className="v36-review-item-top">
              <strong>{rec.conceptTitle}</strong>
              <Badge tone="slate">{rec.subjectName}</Badge>
              <Badge
                tone={rec.kind === "self_check_review" ? "violet" : "teal"}
              >
                {rec.basisLabel}
              </Badge>
            </div>
            <p>{rec.reasonText}</p>
          </div>
          <Button kind="secondary" onClick={() => onStartTodayRec(rec)}>
            학습 시작 <Icon name="arrow" size={15} />
          </Button>
        </article>
      ))}
    </div>
  );
}
