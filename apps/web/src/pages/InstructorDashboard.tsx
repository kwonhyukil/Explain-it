import { concepts } from "../data/catalog";
import { mockClassRecords, type ClassRecord } from "../data/mockClassRecords";
import { rubrics, allCriteriaList } from "../data/rubrics";
import {
  canUseForDemoAnalytics,
  canUseForLiveAnalytics,
  getEffectiveEvaluation,
  getEvaluationScorePercent,
  isHoldAttempt,
  isUngradedAttempt,
} from "../features/evaluationSource";
import type { DemoState } from "../types";
import { classifyMetacognitiveGap } from "../services/PolicyEngine";

export type InstructorRecordSource = "synthetic" | "live_user" | "mock_sample";

export interface InstructorRecord extends ClassRecord {
  recordSource: InstructorRecordSource;
}

function riskFor(record: ClassRecord) {
  if (record.score === null || record.selfScore === null) return undefined;
  return (
    record.metacognitiveRisk ??
    classifyMetacognitiveGap(record.selfScore - record.score)
  );
}

export function classReport(state: DemoState) {
  const userSessions = state.sessions.filter(
    (session) => session.origin !== "sample",
  );
  const allUserAttempts = userSessions.flatMap((session) =>
    session.attempts.map((attempt) => ({ session, attempt })),
  );

  const ungradedCount = allUserAttempts.filter(({ attempt }) =>
    isUngradedAttempt(attempt),
  ).length;

  const liveRecords: InstructorRecord[] = [];
  const demoRecords: InstructorRecord[] = [];

  for (const { session, attempt } of allUserAttempts) {
    // Strictly exclude ungraded free input & legacy_unverified from scores and misconceptions!
    const isLive = canUseForLiveAnalytics(attempt);
    const isDemo = canUseForDemoAnalytics(attempt);
    if (!isLive && !isDemo) continue;
    const ev = getEffectiveEvaluation(attempt);
    if (!ev) continue;

    const record: InstructorRecord = {
      id: attempt.id,
      name: isLive ? "내 실제 AI 기록" : "내 체험 예시 기록",
      conceptId: session.conceptId,
      score: getEvaluationScorePercent(ev),
      selfScore: attempt.selfScore,
      misconceptions:
        ev.passed === null
          ? []
          : ev.judgments
              .filter((item) => item.verdict === "MISCONCEPTION")
              .map((item) => item.code),
      hold: isHoldAttempt(attempt),
      summary: ev.holdReason ?? ev.summary,
      metacognitiveRisk: ev.metacognitiveRisk,
      recordSource: isLive ? "live_user" : "mock_sample",
    };
    if (isLive) liveRecords.push(record);
    else demoRecords.push(record);
  }

  const syntheticRecords: InstructorRecord[] = mockClassRecords.map((r) => ({
    ...r,
    recordSource: "synthetic",
  }));

  const localEvaluated = [...liveRecords, ...demoRecords];
  const records = [...syntheticRecords, ...localEvaluated];
  const scored = records.filter((record) => record.score !== null && !record.hold);
  const comparable = scored.filter((record) => record.selfScore !== null);

  const liveScored = liveRecords.filter((r) => r.score !== null && !r.hold);
  const liveAverage = liveScored.length
    ? Math.round(
        liveScored.reduce((sum, v) => sum + v.score!, 0) / liveScored.length,
      )
    : null;

  const criteriaCatalog = allCriteriaList();
  const misconceptionCounts = new Map<string, number>();
  records.forEach((record) =>
    record.misconceptions.forEach((id) =>
      misconceptionCounts.set(id, (misconceptionCounts.get(id) ?? 0) + 1),
    ),
  );

  const top = [...misconceptionCounts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id, count]) => {
      const matchedCriterion = criteriaCatalog.find(
        (item) => item.criterion.criterionId === id,
      );
      const conceptId =
        matchedCriterion?.conceptId ??
        Object.keys(rubrics).find((key) =>
          rubrics[key].criteria.some((item) => item.criterionId === id),
        );
      const eligible = records.filter(
        (record) => record.conceptId === conceptId,
      ).length;
      return {
        id,
        count,
        rate: eligible ? Math.round((count / eligible) * 100) : 0,
        title: matchedCriterion?.criterion.title ?? id,
      };
    });

  const hasLocalEvaluatedLearner = localEvaluated.length > 0;

  return {
    records,
    syntheticCount: syntheticRecords.length,
    localCount: localEvaluated.length,
    liveRecordCount: liveRecords.length,
    demoRecordCount: demoRecords.length,
    ungradedCount,
    totalEvaluatedRecordCount: records.length,
    syntheticStudents: 29,
    localLearners: hasLocalEvaluatedLearner ? 1 : 0,
    participants: 29 + (hasLocalEvaluatedLearner ? 1 : 0),
    average: scored.length
      ? Math.round(
          scored.reduce((sum, value) => sum + value.score!, 0) / scored.length,
        )
      : null,
    liveAverage,
    overconfident: comparable.length
      ? Math.round(
          (100 *
            comparable.filter((value) => riskFor(value) === "OVERCONFIDENT")
              .length) /
            comparable.length,
        )
      : null,
    highRisk: comparable.filter((value) => riskFor(value) === "OVERCONFIDENT")
      .length,
    hold: records.filter((record) => record.hold),
    top,
  };
}

export default function InstructorDashboard({ state }: { state: DemoState }) {
  const report = classReport(state);
  const top = report.top[0];
  return (
    <div className="instructor-page">
      <header className="page-heading">
        <span className="eyebrow">교수자 보기 · 시연 합산 리포트</span>
        <h1>교수자 리포트</h1>
        <p>
          가상 수강생 29명과 현재 브라우저의 평가된 기록(실제 AI{" "}
          {report.liveRecordCount}건 · 체험 예시 {report.demoRecordCount}건)을
          합산한 시연 리포트입니다.{" "}
          <strong>
            실제 학급 통계로 해석할 수 없으며, 미평가 자유 입력(
            {report.ungradedCount}건)은 평균 점수·오개념 집계에서 제외됩니다.
          </strong>
        </p>
      </header>
      <section className="instructor-kpis" aria-label="학급 요약">
        <div className="surface">
          <small>시연 참여 학생 / 평가 기록</small>
          <strong>{report.participants}명</strong>
          <span>
            가상 {report.syntheticStudents}명 + 내 기록{" "}
            {report.localLearners}명 · 평가 기록{" "}
            {report.totalEvaluatedRecordCount}건
          </span>
        </div>
        <div className="surface">
          <small>시연 합산 평균 이해도</small>
          <strong>{report.average ?? "—"}%</strong>
          <span>
            실제 AI 평균 {report.liveAverage === null ? "기록 없음" : `${report.liveAverage}%`} · 미평가 {report.ungradedCount}건 제외
          </span>
        </div>
        <div className="surface">
          <small>이해 과신 비율</small>
          <strong>{report.overconfident ?? "—"}%</strong>
          <span>예상 점수가 평가 점수보다 25점 이상 높은 기록 기준</span>
        </div>
        <div className="surface">
          <small>판정 보류 대기</small>
          <strong>{report.hold.length}건</strong>
          <span>검토가 필요한 평가 답변 (미평가와 별도)</span>
        </div>
      </section>
      <div className="instructor-grid">
        <section className="surface">
          <span className="eyebrow">최다 오개념 TOP 3 · 시연 합산</span>
          <h2>개념별 최다 오개념</h2>
          <p>
            가상 29명 + 평가된 로컬 기록({report.localCount}건) 기준이며 미평가
            자유 입력은 제외됩니다.
          </p>
          {report.top.map((item) => (
            <div className="instructor-bar" key={item.id}>
              <div>
                <strong>{item.title}</strong>
                <span>
                  {item.count}건 · {item.rate}%
                </span>
              </div>
              <progress max={100} value={item.rate} />
              <small>{item.id} · 해당 개념 평가 기록 기준 오개념 비율</small>
            </div>
          ))}
        </section>
        <section className="surface">
          <span className="eyebrow">이해 착각 분석 · 기록 단위</span>
          <h2>예상과 실제 이해도 격차</h2>
          <p>예상 이해도가 평가 점수보다 25점 이상 높은 고위험 착각 기록</p>
          <strong className="instructor-big">{report.highRisk}건</strong>
          <p>
            비교 가능한 평가 기록{" "}
            {
              report.records.filter(
                (item) =>
                  item.score !== null && !item.hold && item.selfScore !== null,
              ).length
            }
            건 기준 (미평가 자유 입력 {report.ungradedCount}건 제외)
          </p>
        </section>
        <section className="surface">
          <span className="eyebrow">보류 검토 목록</span>
          <h2>판정 보류 검토 큐</h2>
          {report.hold.length ? (
            <ul className="instructor-queue">
              {report.hold.map((item) => (
                <li key={item.id}>
                  <strong>
                    {item.name} (
                    {item.recordSource === "live_user"
                      ? "실제 AI"
                      : item.recordSource === "mock_sample"
                        ? "체험 예시"
                        : "가상 데이터"}
                    )
                  </strong>
                  <span>
                    {concepts.find((concept) => concept.id === item.conceptId)
                      ?.title ?? item.conceptId}{" "}
                    · {item.summary}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>검토 대기 건이 없습니다.</p>
          )}
        </section>
        <section className="surface">
          <span className="eyebrow">다음 수업 5분 보강</span>
          <h2>다음 수업 보강 추천</h2>
          <p>
            {top
              ? `${top.title} (${top.id})을 5분간 다시 설명하고, 서로 다른 상황에 적용하는 짧은 질문을 제시하세요.`
              : "누적 오개념이 없습니다."}
          </p>
          <small>
            가상 학급({report.syntheticCount}건) · 실제 AI({report.liveRecordCount}
            건) · 체험 예시({report.demoRecordCount}건) 출처를 구분한 시연용
            추천입니다.
          </small>
        </section>
      </div>
    </div>
  );
}
