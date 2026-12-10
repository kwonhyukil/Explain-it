import type React from "react";
import { Icon, type IconName } from "./Icon";
import type { LearningSession, Phase, Verdict } from "../types";

export const verdictName: Record<Verdict, string> = {
  MATCH: "이해한 내용",
  MISSING: "빠진 내용",
  MISCONCEPTION: "다르게 이해함",
  HOLD: "판정 보류",
};

export const phaseName: Record<Phase, string> = {
  EXPLAIN: "설명하기",
  REVISE: "다시 설명하기",
  TRANSFER: "응용 확인",
};

export const statusName: Record<LearningSession["status"], string> = {
  WAITING_INPUT: "설명 작성 중",
  SHOWING_RESULT: "AI 진단 확인",
  REVIEW_REQUIRED: "판정 보류",
  COMPLETED: "학습 완료",
  PAUSED: "임시 저장됨",
};

export const learningStatusName: Record<
  NonNullable<LearningSession["learningStatus"]>,
  string
> = {
  NOT_STARTED: "학습 전",
  NEEDS_CORRECTION: "다시 생각해 보기",
  EXPLANATION_PASSED: "설명 완료",
  REVISION_PASSED: "교정 확인",
  TRANSFER_PASSED: "응용 완료",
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
      <Icon name="spark" size={13} /> 시연 모드
    </span>
  );
}

export function Badge({
  children,
  tone = "violet",
  icon,
}: {
  children: React.ReactNode;
  tone?: string;
  icon?: IconName;
}) {
  return (
    <span className={`badge badge-${tone}`}>
      {icon && <Icon name={icon} size={13} />}
      {children}
    </span>
  );
}

export function Button({
  children,
  onClick,
  kind = "primary",
  disabled = false,
  type = "button",
  className = "",
  ariaLabel,
  title,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  kind?: "primary" | "secondary" | "ghost" | "danger";
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
  className?: string;
  ariaLabel?: string;
  title?: string;
}) {
  return (
    <button
      type={type}
      className={`btn btn-${kind} ${className}`.trim()}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      title={title}
    >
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
  eyebrow?: string;
  title: string;
  detail?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {detail && <p>{detail}</p>}
      </div>
      {action && <div className="heading-action">{action}</div>}
    </div>
  );
}

export function Empty({
  title,
  detail,
  action,
  icon = "layers",
}: {
  title: string;
  detail: string;
  action?: React.ReactNode;
  icon?: IconName;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon name={icon} size={26} />
      </span>
      <h3>{title}</h3>
      <p>{detail}</p>
      {action}
    </div>
  );
}

export function ErrorState({
  title,
  detail,
  actions,
}: {
  title: string;
  detail: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="error-state-box" role="alert">
      <div className="error-state-head">
        <Icon name="alert" size={18} />
        <div>
          <strong>{title}</strong>
          <p>{detail}</p>
        </div>
      </div>
      {actions && <div className="error-state-actions">{actions}</div>}
    </div>
  );
}

export function LoadingState({
  title = "불러오는 중...",
  detail,
}: {
  title?: string;
  detail?: string;
}) {
  return (
    <div className="v41-loading-state" role="status" aria-live="polite">
      <span className="v36-spinner" aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        {detail && <p>{detail}</p>}
      </div>
    </div>
  );
}

export function Toast({
  message,
  tone = "info",
  onDismiss,
}: {
  message: string;
  tone?: "success" | "info" | "warning";
  onDismiss?: () => void;
}) {
  return (
    <div className={`v41-toast tone-${tone}`} role="status" aria-live="polite">
      <Icon
        name={tone === "success" ? "check" : tone === "warning" ? "alert" : "info"}
        size={16}
      />
      <span>{message}</span>
      {onDismiss && (
        <button
          type="button"
          className="v41-toast-close"
          aria-label="알림 닫기"
          onClick={onDismiss}
        >
          <Icon name="close" size={14} />
        </button>
      )}
    </div>
  );
}
