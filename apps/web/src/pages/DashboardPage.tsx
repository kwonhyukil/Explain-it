import { useEffect, useRef, useState } from "react";
import { useAppContext } from "../appContext";
import { Icon } from "../components/Icon";
import {
  Badge,
  Button,
  formatDate,
  phaseName,
  statusName,
} from "../components/UiPrimitives";
import { scenarios } from "../data/catalog";
import {
  getSessionSourceSummary,
  sessionSourceSummaryLabel,
} from "../features/evaluationSource";
import {
  buildReviewRecommendations,
  type ReviewRecommendation,
} from "../features/review";
import {
  buildTodayStudyRecommendations,
  type TodayRecommendation,
} from "../features/studyPlan";
import { useAppNavigate } from "../navigation";
import { currentStep } from "../scenarioEngine";
import {
  isDbDemoConcept,
  resolveConcept,
} from "../services/workspaceService";
import type { ScenarioId } from "../types";

const FLAGSHIP_SCENARIO: Record<string, ScenarioId> = {
  acid: "misconception",
  isolation: "hold",
  rollback: "missing",
  index: "weak_concept",
};

function defaultScenarioForConcept(conceptId: string): ScenarioId {
  return (
    FLAGSHIP_SCENARIO[conceptId] ??
    scenarios.find((s) => s.conceptId === conceptId)?.id ??
    "misconception"
  );
}

function reviewSourceBadge(source: ReviewRecommendation["source"]): {
  label: string;
  tone: string;
} {
  if (source === "live") return { label: "실제 AI", tone: "green" };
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
  const isFirstVisit = userSessions.length === 0;

  // Prefer activeSessionId if still unfinished, otherwise latest unfinished user session
  const unfinishedSession =
    userSessions.find(
      (s) =>
        s.id === state.activeSessionId &&
        s.status !== "COMPLETED",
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
  const todayRecs = buildTodayStudyRecommendations(
    state.sessions,
    workspace,
    new Date(),
    reviewFilter,
  );

  // Actionable review items (unresolved weakness / due / hold) + self-check & study plan items
  const urgentReviews = reviewList.filter(
    (r) =>
      r.reasonKind === "MISCONCEPTION" ||
      r.reasonKind === "MISSING_CORE" ||
      r.reasonKind === "TRANSFER_FAILED" ||
      r.reasonKind === "HOLD_REVIEW" ||
      r.isDue,
  );
  const planOrSelfCheckRecs = todayRecs.filter(
    (r) => r.kind === "study_plan_goal" || r.kind === "self_check_review",
  );
  const hasTodayItems =
    urgentReviews.length > 0 || planOrSelfCheckRecs.length > 0;

  const recentCompleted = userSessions
    .filter((s) => s.id !== unfinishedSession?.id)
    .slice(0, 3);

  const launchReview = (rec: ReviewRecommendation) => {
    const targetConcept = resolveConcept(rec.conceptId, workspace);
    const isDb = isDbDemoConcept(targetConcept.id);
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
            customQuestionText: targetConcept.explainQuestion,
            customTransferQuestionText: targetConcept.transferQuestion,
            sessionEvaluationMode:
              aiMode === "local_ai" ? undefined : "self_check",
          },
    );
  };

  const launchTodayRec = (rec: TodayRecommendation) => {
    const targetConcept = resolveConcept(rec.conceptId, workspace);
    const isDb = isDbDemoConcept(targetConcept.id);
    void start(
      isDb ? defaultScenarioForConcept(targetConcept.id) : "misconception",
      targetConcept.id,
      isDb && aiMode === "mock" ? "guided" : "free",
      "deep",
      undefined,
      undefined,
      isDb
        ? undefined
        : {
            subjectId: targetConcept.subjectId,
            subjectTitleSnapshot: targetConcept.course,
            conceptTitleSnapshot: targetConcept.title,
            customQuestionText: targetConcept.explainQuestion,
            customTransferQuestionText: targetConcept.transferQuestion,
            sessionEvaluationMode:
              aiMode === "local_ai" ? undefined : "self_check",
          },
    );
  };

  return (
    <div className="v36-page-stack">
      {/* 1. Hero — Clear Value Proposition + Illustrative 4-Step Learning Loop */}
      <section className="v36-home-hero" aria-label="Explain-It 소개">
        <div>
          <span className="v36-hero-kicker">
            <Icon name="spark" size={14} /> AI에게 배우는 것에서, AI에게 설명하는 것으로.
          </span>
          <h1>읽었다고, 이해한 것은 아닙니다.</h1>
          <p className="v36-hero-sub">
            오늘 배운 내용을 자신의 말로 설명해 보세요. AI가 부족한 개념을
            발견하고, 스스로 이해할 수 있도록 도와드립니다.
          </p>
          <div className="v36-hero-cta">
            <Button onClick={() => navigate("/learn")}>
              나의 이해도 확인하기 <Icon name="arrow" size={17} />
            </Button>
            <button
              ref={guideTriggerRef}
              type="button"
              className="btn btn-secondary"
              onClick={() => setGuideOpen(true)}
            >
              Explain-It 이용 방법
            </button>
          </div>
        </div>

        <div
          className="v36-hero-visual"
          aria-label="Explain-It 4단계 역설명 학습 흐름 미리보기"
        >
          <div className="v36-hero-visual-label">
            <span>AI 역설명 학습 흐름</span>
            <Badge tone="violet">근거 기반 자기 교정</Badge>
          </div>
          <div className="v36-loop-steps">
            <div className="v36-loop-step">
              <span className="v36-loop-icon">01</span>
              <div>
                <strong>자신의 말로 설명하기</strong>
                <p>정답을 보지 않고 지금 이해한 만큼만 편하게 써 내려가요.</p>
              </div>
            </div>
            <div className="v36-loop-step warning">
              <span className="v36-loop-icon">02</span>
              <div>
                <strong>이해 · 오개념 · 누락 진단</strong>
                <p>강의자료 근거와 평가 기준으로 부족한 개념을 구분해 줘요.</p>
              </div>
            </div>
            <div className="v36-loop-step highlight">
              <span className="v36-loop-icon">03</span>
              <div>
                <strong>교정 질문으로 다시 설명하기</strong>
                <p>정답 대신 핵심 질문으로 스스로 생각을 바로잡아요.</p>
              </div>
            </div>
            <div className="v36-loop-step success">
              <span className="v36-loop-icon">04</span>
              <div>
                <strong>교정 전후 이해 변화 확인</strong>
                <p>처음 설명과 다시 쓴 설명이 어떻게 달라졌는지 한눈에 봐요.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Resume Learning Banner (only when unfinished session exists) */}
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

      {/* 3. Today's Review (only when real review or study-plan items exist) */}
      {hasTodayItems && (
        <section aria-label="오늘 다시 확인할 개념">
          <div className="v36-section-head">
            <div>
              <h2>오늘 다시 확인할 개념</h2>
              <p>
                이전 학습에서 보완이 필요했거나 계획된 개념을 우선 정리했어요.
              </p>
            </div>
            <Button kind="ghost" onClick={() => navigate("/history")}>
              학습 기록 전체 보기 <Icon name="arrow" size={15} />
            </Button>
          </div>
          <div className="v36-review-list">
            {urgentReviews.slice(0, 3).map((rec) => {
              const concept = resolveConcept(rec.conceptId, workspace);
              const badge = reviewSourceBadge(rec.source);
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
                      {rec.weakItems[0] && (
                        <Badge tone="amber">보완: {rec.weakItems[0]}</Badge>
                      )}
                    </div>
                    <p>{rec.reasonText}</p>
                  </div>
                  <Button kind="secondary" onClick={() => launchReview(rec)}>
                    다시 설명하기 <Icon name="arrow" size={15} />
                  </Button>
                </article>
              );
            })}

            {urgentReviews.length < 3 &&
              planOrSelfCheckRecs
                .slice(0, 3 - urgentReviews.length)
                .map((rec) => (
                  <article className="v36-review-item" key={rec.id}>
                    <div className="v36-review-item-body">
                      <div className="v36-review-item-top">
                        <strong>{rec.conceptTitle}</strong>
                        <Badge tone="slate">{rec.subjectName}</Badge>
                        <Badge
                          tone={
                            rec.kind === "self_check_review"
                              ? "violet"
                              : "teal"
                          }
                        >
                          {rec.basisLabel}
                        </Badge>
                      </div>
                      <p>{rec.reasonText}</p>
                    </div>
                    <Button kind="secondary" onClick={() => launchTodayRec(rec)}>
                      학습 시작 <Icon name="arrow" size={15} />
                    </Button>
                  </article>
                ))}
          </div>
        </section>
      )}

      {/* 4. First-time user 3-step onboarding (shown when no user sessions yet) */}
      {isFirstVisit && (
        <section aria-label="처음 시작하는 방법">
          <div className="v36-section-head">
            <div>
              <h2>어떻게 진행되나요?</h2>
              <p>복잡한 설정 없이 3단계로 내 이해 상태를 확인할 수 있어요.</p>
            </div>
            <Button
              kind="ghost"
              onClick={() =>
                void start(
                  "misconception",
                  "acid",
                  aiMode === "mock" ? "guided" : "free",
                  "deep",
                )
              }
            >
              ACID 트랜잭션으로 바로 체험하기 <Icon name="arrow" size={15} />
            </Button>
          </div>
          <div className="v36-onboarding-grid">
            <div className="v36-onboarding-step">
              <span className="v36-step-num">1</span>
              <strong>학습할 개념을 선택하세요</strong>
              <p>
                전공 기본 개념을 고르거나 내 PDF 강의자료를 올려 학습할 개념을
                선택해요.
              </p>
            </div>
            <div className="v36-onboarding-step">
              <span className="v36-step-num">2</span>
              <strong>자신의 언어로 설명하세요</strong>
              <p>
                정답을 보지 않고 지금 알고 있는 만큼만 편하게 설명해 보세요.
              </p>
            </div>
            <div className="v36-onboarding-step">
              <span className="v36-step-num">3</span>
              <strong>부족한 부분을 발견하고 다시 설명하세요</strong>
              <p>
                오개념과 빠진 개념을 확인하고 다시 설명하면 교정 전후 변화를
                비교할 수 있어요.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 5. Calm recent study links for returning users when no urgent reviews */}
      {!isFirstVisit && !hasTodayItems && recentCompleted.length > 0 && (
        <section aria-label="최근 학습">
          <div className="v36-section-head">
            <div>
              <h2>최근 학습</h2>
              <p>방금 마친 개념의 교정 전후 결과를 언제든 다시 볼 수 있어요.</p>
            </div>
            <Button kind="ghost" onClick={() => navigate("/history")}>
              전체 기록 <Icon name="arrow" size={15} />
            </Button>
          </div>
          <div className="v36-review-list">
            {recentCompleted.map((s) => {
              const concept = resolveConcept(s.conceptId, workspace, {
                title: s.conceptTitleSnapshot,
                course: s.subjectTitleSnapshot,
              });
              const srcSummary = sessionSourceSummaryLabel(
                getSessionSourceSummary(s),
              );
              return (
                <article className="v36-review-item" key={s.id}>
                  <div className="v36-review-item-body">
                    <div className="v36-review-item-top">
                      <strong>{concept.title}</strong>
                      <Badge tone="slate">{concept.course}</Badge>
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
                    <p>
                      {srcSummary} · {formatDate(s.updatedAt)}
                    </p>
                  </div>
                  <Button
                    kind="secondary"
                    onClick={() => navigate(`/learn/session/${s.id}`)}
                  >
                    결과 보기 <Icon name="arrow" size={15} />
                  </Button>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Accessible How-To Modal */}
      {guideOpen && (
        <div
          className="v36-dialog-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setGuideOpen(false);
              guideTriggerRef.current?.focus();
            }
          }}
        >
          <div
            className="v36-dialog-box"
            role="dialog"
            aria-modal="true"
            aria-labelledby="v36-guide-dialog-title"
          >
            <div className="v36-card-head">
              <div>
                <span className="eyebrow">Explain-It 이용 방법</span>
                <h2 id="v36-guide-dialog-title">
                  AI에게 설명하며 진짜 이해를 확인하세요
                </h2>
              </div>
              <button
                ref={guideCloseRef}
                type="button"
                className="v36-icon-btn"
                aria-label="안내 창 닫기"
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
                <span className="v36-step-num">1</span>
                <div>
                  <strong>개념 선택 후 먼저 설명하기</strong>
                  <p>
                    정답이나 요약본을 먼저 보지 않고, 지금 머릿속에 있는
                    내용만으로 설명을 작성해요.
                  </p>
                </div>
              </li>
              <li>
                <span className="v36-step-num">2</span>
                <div>
                  <strong>이해 · 오개념 · 누락 확인</strong>
                  <p>
                    강의자료 근거와 평가 기준에 따라 정확히 이해한 부분,
                    다르게 이해한 부분, 빠진 부분을 구분해요.
                  </p>
                </div>
              </li>
              <li>
                <span className="v36-step-num">3</span>
                <div>
                  <strong>교정 질문으로 다시 설명하기</strong>
                  <p>
                    바로 정답을 알려주는 대신 스스로 오류를 깨닫게 돕는 질문과
                    선택 힌트를 제공해요.
                  </p>
                </div>
              </li>
              <li>
                <span className="v36-step-num">4</span>
                <div>
                  <strong>교정 전후 변화 확인</strong>
                  <p>
                    처음 설명과 다시 쓴 설명의 항목별 변화를 나란히 비교하고
                    복습 일정을 관리해요.
                  </p>
                </div>
              </li>
            </ol>
            <div
              className="v36-inline-actions"
              style={{ marginTop: "24px", justifyContent: "flex-end" }}
            >
              <Button
                kind="secondary"
                onClick={() => {
                  setGuideOpen(false);
                  navigate("/settings");
                }}
              >
                시연·AI 설정 보기
              </Button>
              <Button
                onClick={() => {
                  setGuideOpen(false);
                  navigate("/learn");
                }}
              >
                개념 고르러 가기 <Icon name="arrow" size={16} />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
