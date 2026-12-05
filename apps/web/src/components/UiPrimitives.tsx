import type React from "react";
import { Icon } from "./Icon";
import type { LearningSession, Phase, Verdict } from "../types";

export const verdictName: Record<Verdict, string> = {
  MATCH: "일치",
  MISSING: "누락",
  MISCONCEPTION: "오개념",
  HOLD: "판정 보류",
};

export const phaseName: Record<Phase, string> = {
  EXPLAIN: "자기설명",
  REVISE: "자기 교정",
  TRANSFER: "응용 검증",
};

export const statusName: Record<LearningSession["status"], string> = {
  WAITING_INPUT: "답변 작성 중",
  SHOWING_RESULT: "진단 확인",
  REVIEW_REQUIRED: "판정 보류",
  COMPLETED: "학습 완료",
  PAUSED: "중단됨",
};

export const learningStatusName: Record<
  NonNullable<LearningSession["learningStatus"]>,
  string
> = {
  NOT_STARTED: "미검증",
  NEEDS_CORRECTION: "교정 필요",
  EXPLANATION_PASSED: "독립 설명 통과",
  REVISION_PASSED: "재설명 통과",
  TRANSFER_PASSED: "응용 검증 통과",
  REVIEW_REQUIRED: "판정 보류",
};

export const formatDate = (s: string) =>
  new Intl.DateTimeFormat("ko-KR", {
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(s));

export function Label() {
  return (
    <span className="demo-label">
      <Icon name="spark" size={13} /> DEMO DATA <span>가상 시뮬레이션</span>
    </span>
  );
}

export function Badge({
  children,
  tone = "violet",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Button({
  children,
  onClick,
  kind = "primary",
  disabled = false,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  kind?: "primary" | "secondary" | "ghost" | "danger";
  disabled?: boolean;
}) {
  return (
    <button className={`btn btn-${kind}`} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

export function Heading({
  eyebrow,
  title,
  detail,
  action,
}: {
  eyebrow: string;
  title: string;
  detail?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        {detail && <p>{detail}</p>}
      </div>
      {action}
    </div>
  );
}

export function Empty({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <span>
        <Icon name="layers" size={26} />
      </span>
      <h3>{title}</h3>
      <p>{detail}</p>
      {action}
    </div>
  );
}
