import { lazy, Suspense } from "react";
import { useAppContext } from "../appContext";
import { Icon } from "../components/Icon";
import { Badge, Button, Heading } from "../components/UiPrimitives";
import { getConcept } from "../data/catalog";
import { rubrics } from "../data/rubrics";
import { gapData, progressFor, summaryMetrics } from "../features/analytics";
import { useAppNavigate } from "../navigation";
import type { Attempt, Phase } from "../types";

const Charts = lazy(() => import("../components/Charts"));

export default function AnalyticsPage() {
  const { state, chooseConcept } = useAppContext();
  const navigate = useAppNavigate();
  const progress = progressFor(state.sessions);
  const metrics = summaryMetrics(state.sessions);
  const priority = (p: (typeof progress)[number]) =>
    p.status === "판정 보류"
      ? -1
      : p.misconceptionCount * 10 +
        p.missingCoreCount * 3 +
        (p.transferScore !== null && p.transferScore < 8 ? 4 : 0) +
        (p.revisionScore !== null &&
        p.explanationScore !== null &&
        p.explanationScore < 8
          ? 2
          : 0) +
        (p.status === "교정 필요" ? 5 : 0) +
        (p.status === "미시작" ? 1 : 0);
  const weak = [...progress].sort((a, b) => priority(b) - priority(a))[0];
  const gaps = gapData(state.sessions)
    .filter((v) => v.evaluated !== null && v.self !== null)
    .slice(-6)
    .map((v, i) => ({
      name: `답변 ${i + 1}`,
      self: v.self,
      evaluated: v.evaluated,
    }));
  const acidAttempts = state.sessions
    .filter((s) => s.conceptId === "acid")
    .flatMap((s) => s.attempts);
  const lastAcid = (phase: Phase) =>
    [...acidAttempts].reverse().find((a) => a.phase === phase);
  const matrixStatus = (attempt: Attempt | undefined, code: string) => {
    if (!attempt) return "미검증";
    const verdict = attempt.evaluation.judgments.find(
      (j) => j.code === code,
    )?.verdict;
    return verdict === "MATCH"
      ? "검증 성공"
      : verdict === "HOLD"
        ? "판정 보류"
        : verdict
          ? "교정 필요"
          : "해당 없음";
  };

  return (
    <>
      <Heading
        eyebrow="LEARNING ANALYTICS"
        title="나의 학습 분석"
        detail="예상과 시연 진단의 차이를 살펴보고 다음에 집중할 개념을 찾아보세요."
      />
      <div className="caution">
        <Icon name="info" size={18} /> 모든 점수는 예시 답변의 시연 fixture입니다.
        샘플 이력과 체험 기록은 아래에서 구분합니다. 실제 학습 효과나 AI
        정확도를 나타내지 않습니다.
      </div>
      <div className="analytics-feature-grid">
        <div className="surface analytics-feature">
          <span className="eyebrow">FOCUS AREA</span>
          <span className="feature-icon">
            <Icon name="target" size={25} />
          </span>
          <h2>지금 집중할 개념</h2>
          <strong>{getConcept(weak.conceptId).title}</strong>
          <p>
            {weak.status === "판정 보류"
              ? "근거 검토가 필요합니다."
              : `오개념 ${weak.misconceptionCount}건 · 핵심 누락 ${weak.missingCoreCount}건을 기준으로 추천합니다.`}
          </p>
          <Button
            onClick={() => {
              void chooseConcept(weak.conceptId).then(() => navigate("/learn"));
            }}
          >
            학습하러 가기 <Icon name="arrow" size={16} />
          </Button>
        </div>
        <div className="surface analytics-feature">
          <span className="eyebrow">LEARNING MOMENTUM</span>
          <span className="feature-icon teal">
            <Icon name="chart" size={25} />
          </span>
          <h2>나의 학습 활동</h2>
          <strong>{metrics.totalAttempts}개 답변 기록</strong>
          <p>
            {metrics.completed}개 여정 완료 · {metrics.active}개 진행 중. 로컬
            기록 기준입니다.
          </p>
          <Button kind="secondary" onClick={() => navigate("/history")}>
            기록 살펴보기 <Icon name="arrow" size={16} />
          </Button>
        </div>
      </div>
      <div className="analytics-charts">
        <section className="surface">
          <div className="surface-head">
            <div>
              <span className="eyebrow">CONCEPT MAP</span>
              <h2>최초 독립 설명 점수</h2>
            </div>
            <Badge tone="slate">시연 fixture · 미학습 제외</Badge>
          </div>
          <div className="chart bar">
            <Suspense fallback={<div className="chart-empty">차트 준비 중</div>}>
              <Charts
                kind="concept"
                data={progress.map((p) => ({
                  name: getConcept(p.conceptId).title,
                  value: p.mastery,
                }))}
              />
            </Suspense>
          </div>
        </section>
        <section className="surface">
          <div className="surface-head">
            <div>
              <span className="eyebrow">CALIBRATION</span>
              <h2>자기평가 격차</h2>
            </div>
          </div>
          {gaps.length ? (
            <div className="chart bar">
              <Suspense fallback={<div className="chart-empty">차트 준비 중</div>}>
                <Charts kind="gap" data={gaps} />
              </Suspense>
            </div>
          ) : (
            <div className="chart-empty">
              <Icon name="chart" size={28} />
              <strong>답변을 작성하면 비교가 시작됩니다</strong>
              <p>자기평가와 시뮬레이션 점수를 나란히 볼 수 있어요.</p>
            </div>
          )}
          <p className="legend">
            <span>
              <i />
              자기평가
            </span>
            <span>
              <i />
              시뮬레이션
            </span>
          </p>
        </section>
      </div>
      <div className="section-heading">
        <div>
          <span className="eyebrow">PROGRESS BY CONCEPT</span>
          <h2>개념별 상태</h2>
        </div>
      </div>
      <div className="progress-grid">
        {progress.map((p) => (
          <div className="progress-card" key={p.conceptId}>
            <span className={`concept-icon ${getConcept(p.conceptId).accent}`}>
              {getConcept(p.conceptId).code}
            </span>
            <Badge
              tone={
                p.status === "응용 통과"
                  ? "green"
                  : p.status === "판정 보류"
                    ? "slate"
                    : p.status === "교정 필요"
                      ? "amber"
                      : "violet"
              }
            >
              {p.status}
            </Badge>
            <strong>{getConcept(p.conceptId).title}</strong>
            <small>
              {p.source === "sample"
                ? "샘플 이력"
                : p.source === "experience"
                  ? "체험 기록"
                  : "기록 없음"}
            </small>
            <div className="progress-track">
              <i style={{ width: `${p.mastery ?? 0}%` }} />
            </div>
            <small>
              {p.mastery === null ? "미검증" : `최초 설명 ${p.mastery}%`} ·
              답변 {p.attempts}회
            </small>
          </div>
        ))}
      </div>
      <section className="surface matrix-section">
        <div className="surface-head">
          <div>
            <span className="eyebrow">ACID VERIFICATION MATRIX</span>
            <h2>개념별 검증 상태</h2>
          </div>
        </div>
        <p>
          각 칸은 시연 fixture의 해당 단계 판정입니다. 응용 루브릭에 포함되지
          않은 특성은 해당 없음으로 표시합니다.
        </p>
        <div className="matrix-scroll">
          <table>
            <thead>
              <tr>
                <th>개념</th>
                <th>독립 설명</th>
                <th>자기 교정</th>
                <th>응용 검증</th>
                <th>복습</th>
              </tr>
            </thead>
            <tbody>
              {rubrics.acid.criteria.map((criterion, index) => (
                <tr key={criterion.criterionId}>
                  <th>{index === 0 ? "Transaction" : criterion.title}</th>
                  <td>
                    {matrixStatus(lastAcid("EXPLAIN"), criterion.criterionId)}
                  </td>
                  <td>
                    {matrixStatus(lastAcid("REVISE"), criterion.criterionId)}
                  </td>
                  <td>
                    {index < 3
                      ? matrixStatus(lastAcid("TRANSFER"), `ACID-T${index + 1}`)
                      : "해당 없음"}
                  </td>
                  <td>
                    {acidAttempts.some((a) => a.evaluation.passed === false)
                      ? "교정 필요"
                      : "미검증"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
