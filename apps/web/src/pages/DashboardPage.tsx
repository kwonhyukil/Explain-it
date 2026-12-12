import { useRef, useState } from "react";
import { PreparationSteps } from "../components/materials/PreparationSteps";
import { ConceptMap } from "../components/materials/ConceptMap";
import { canResume, materialActivity, roadmapStatus, unresolvedTitles } from "../components/materials/materialActivity";
import { sessionGrowthSummary } from "../features/achievements";
import { getSessionSourceSummary, sessionSourceSummaryLabel } from "../features/evaluationSource";
import { transferLabels, transferStatus } from "../features/learningIntegrity";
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

export default function DashboardPage({ preparation = false }: { preparation?: boolean }) {
  const { state, workspace, aiMode, start } = useAppContext();
  const navigate = useAppNavigate();
  const guide = useRef<HTMLDialogElement>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const userSessions = state.sessions.filter(s => s.origin !== "sample")
    .sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));
  const isFirstVisit = workspace.materials.length === 0 && userSessions.length === 0;
  const unfinishedSession = userSessions.find(s => s.id === state.activeSessionId && canResume(s))
    ?? userSessions.find(canResume);
  const remaining = unfinishedSession ? unresolvedTitles(unfinishedSession) : [];
  const recentReport = userSessions.find(s => {
    if (s.status !== "COMPLETED") return false;
    const growth = sessionGrowthSummary(s);
    return growth.isLiveEvaluated && growth.sameRubricCompared && !growth.hasSampleAssistedLive;
  });
  const completed = userSessions.find(s => s.status === "COMPLETED" && s.attempts.length > 0);
  const reviewFilter =
    aiMode === "live" ? "live" : aiMode === "local_ai" ? "local_ai" : "all";
  const reviewList = buildReviewRecommendations(
    state.sessions,
    new Date(),
    reviewFilter,
  );
  const urgentReviews = reviewList
    .filter(r => r.source === "live" || (LEGACY_OLLAMA && r.source === "local_ai"))
    .filter(
      (r) =>
        r.reasonKind === "MISCONCEPTION" ||
        r.reasonKind === "MISSING_CORE" ||
        r.reasonKind === "TRANSFER_FAILED" ||
        r.reasonKind === "HOLD_REVIEW" ||
        r.isDue,
    )
    .slice(0, 3);

  const recentMaterials = workspace.materials
    .map(mat => ({ mat, last: materialActivity(state.sessions, mat).last }))
    .sort((a, b) => (b.last?.updatedAt ?? b.mat.updatedAt).localeCompare(a.last?.updatedAt ?? a.mat.updatedAt))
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
    <div className="v36-page-stack studio-home" data-dashboard={!preparation}>
      {preparation ? (
        <header className="studio-preparation">
          <h1>학습 준비</h1>
          <p>새 자료를 등록하거나 저장한 자료에서 설명할 개념을 선택하세요.</p>
        </header>
      ) : (
        <section className="studio-hero" aria-label="Explain-It AI Learning Studio">
          <div className="studio-hero-copy">
            <span className="studio-eyebrow">Don’t just learn. Explain it.</span>
            <h1>읽는 학습에서<br /><em>설명하는 학습으로.</em></h1>
            <p>스스로 설명해 보면 내가 진짜 아는 것과 헷갈리는 지점이 선명해집니다.</p>
            <div className="studio-actions">
              {unfinishedSession && (
                <Button onClick={() => navigate(`/learn/session/${unfinishedSession.id}`)}>
                  <span><span className="studio-long">진행 중인 학습 </span>이어가기</span> <Icon name="arrow" size={17} />
                </Button>
              )}
              <Button kind={unfinishedSession ? "secondary" : "primary"} onClick={() => navigate("/learn")}>
                <span>새<span className="studio-long">로운</span> 학습 시작</span>
              </Button>
            </div>
          </div>
          <ConceptMap />
        </section>
      )}

      {preparation && <PreparationSteps analyzing={analyzing} />}
      {!preparation && !userSessions.length && (
        <section className="welcome44">
          <h2>아직 학습 기록이 없어요. 첫 번째 학습을 시작해 보세요.</h2>
          <p>{recentMaterials.length ? "아래 자료에서 주제를 선택하거나 새 자료를 등록해 보세요." : "강의자료 PDF, 필기, 키워드 중 하나만 있으면 돼요. 준비된 예시 자료로도 시작할 수 있어요."}</p>
        </section>
      )}
      {!preparation && isFirstVisit && <ol className="studio-intro intro44" aria-label="처음 학습하는 순서">
        <li><b>01</b><div><strong>개념 선택</strong><p>강의자료에서 설명할 주제를 골라요.</p></div></li>
        <li><b>02</b><div><strong>내 말로 설명</strong><p>헷갈린 부분을 찾고 다시 설명해요.</p></div></li>
        <li><b>03</b><div><strong>새 상황에 적용</strong><p>다른 사례에 같은 원리를 써 봐요.</p></div></li>
      </ol>}
      {!preparation && (unfinishedSession || urgentReviews.length > 0 || recentReport || completed) && (
        <div className="studio-insights insights44">
          {/* Resume Unfinished Session Banner */}
          {unfinishedSession && (
            <section className="resume44" aria-label="이어서 학습하기">
              <div>
                <div className="v36-resume-meta">
                  <Badge tone="violet">이어서 학습할 주제</Badge>
                  <Badge tone="slate">{sessionSourceSummaryLabel(getSessionSourceSummary(unfinishedSession))}</Badge>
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
                {remaining.length > 0 && <p>보완할 부분 · {remaining.join(" · ")}</p>}
              </div>
            </section>
          )}

          {/* Today's Review (real review engine items only) */}
          {urgentReviews.length > 0 && (
            <section aria-label="복습이 필요한 개념">
              <div className="v36-section-head">
                <div>
                  <h2>복습이 필요한 개념</h2>
                </div>
                <Button kind="ghost" onClick={() => navigate("/history")}>
                  전체 기록 <Icon name="arrow" size={15} />
                </Button>
              </div>
              <div className="studio-review-list">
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

          {completed && !recentReport && (
            <section className="studio-recent-report">
              <div><Badge tone="violet">{sessionSourceSummaryLabel(getSessionSourceSummary(completed))}</Badge>
                <h2>최근 완료 · {completed.conceptTitleSnapshot ?? resolveConcept(completed.conceptId, workspace).title}</h2>
                <p>{formatDate(completed.updatedAt)} · {transferLabels[transferStatus(completed)]}</p>
              </div>
              <Button kind="secondary" onClick={() => navigate(`/learn/session/${completed.id}`)}>학습 결과 보기</Button>
            </section>
          )}
          {recentReport && (
            <section aria-label="최근 학습 리포트" className="studio-recent-report">
              <div>
                <Badge tone="violet">{sessionSourceSummaryLabel(getSessionSourceSummary(recentReport))}</Badge>
                <h2>최근 성장 리포트 · {recentReport.conceptTitleSnapshot ?? resolveConcept(recentReport.conceptId, workspace).title}</h2>
                <p>교정한 항목 {sessionGrowthSummary(recentReport).correctedItems.length}개 · 남은 보완 항목 {unresolvedTitles(recentReport).length}개 · {transferLabels[transferStatus(recentReport)]}</p>
              </div>
              <Button kind="secondary" onClick={() => navigate(`/learn/session/${recentReport.id}`)}>결과 다시 보기</Button>
            </section>
          )}


        </div>
      )}
      {preparation && <section className="studio-upload" aria-label="새 강의자료 등록">
        <div className="studio-rail">
          <h2>{analyzing ? "자료를 살펴보고 있어요" : "무엇으로 공부할까요?"}</h2>
          <div>
            <Button kind="ghost" onClick={() => guide.current?.showModal()}>
              <Icon name="help" size={17} /> 이용 방법
            </Button>
          </div>
        </div>
        <PdfUploadDropzone onAnalyzing={setAnalyzing} />
      </section>}

      {/* Recent Uploaded Materials */}
      {recentMaterials.length > 0 && (
        <section aria-label="최근 등록한 강의자료">
          <div className="v36-section-head">
            <div>
            <h2>{preparation ? "저장한 자료 선택" : "최근 학습자료"}</h2>
              <p>자료를 선택하면 핵심 개념 로드맵에서 바로 역설명을 시작할 수 있어요.</p>
            </div>
            <Button kind="ghost" onClick={() => navigate("/materials")}>
              내 강의자료 전체 보기 <Icon name="arrow" size={15} />
            </Button>
          </div>
          <div className="v4-material-grid">
            {recentMaterials.map(({mat, last}) => {
              const subj = getSubjectById(mat.subjectId, workspace);
              const concepts = getMaterialConcepts(mat.id, workspace);
              return (
                <article key={mat.id} className="v4-material-card">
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
                      {roadmapStatus(mat)}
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
                      {last ? `최근 학습 ${formatDate(last.updatedAt)}` : `등록 ${formatDate(mat.createdAt)}`}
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

      <dialog className="studio-guide" ref={guide} aria-labelledby="v4-guide-title">
          <div className="v36-modal-card">
            <div className="v36-modal-head">
              <div>
                <span className="eyebrow">Explain-It 이용 방법</span>
                <h2 id="v4-guide-title">강의자료로 역설명 학습하는 법</h2>
              </div>
              <button
                type="button"
                className="v36-icon-btn"
                aria-label="이용 방법 닫기"
                onClick={() => guide.current?.close()}
              >
                <Icon name="close" size={18} />
              </button>
            </div>
            <ol className="v36-guide-steps">
              <li>
                <strong>1. PDF 강의자료 올리기</strong>
                <p>
                  수업 PDF를 드래그해 올리거나 학습 준비 화면의 예시 PDF를 클릭하세요.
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
                  guide.current?.close();
                  navigate("/demo");
                }}
              >
                비상 시연·설정 보기
              </Button>
              <Button
                onClick={() => guide.current?.close()}
              >
                바로 시작하기
              </Button>
            </div>
          </div>
      </dialog>
    </div>
  );
}
