import { useState } from "react";
import { instructorSummary } from "../features/instructorSummary";
import "../styles/report43.css";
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
import type { Attempt, DemoState } from "../types";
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

// Preserve the public record selector used by existing dashboards.
export function verifiedInstructorRecords(state: DemoState, selectedConceptId = "") {
  const { availableConcepts, recordCount, hold, transferGroups, issues } = instructorSummary(state, selectedConceptId);
  return { availableConcepts, recordCount, hold, transferGroups, issues };
}

const instructorPhaseLabels: Partial<Record<Attempt["phase"], string>> = {
  EXPLAIN: "첫 설명 · 재평가 전", REVISE: "재설명 후", TRANSFER: "응용",
};

function VerifiedInstructorDashboard({ state }: { state: DemoState }) {
  const [selectedConcept, setSelectedConcept] = useState("");
  const report = instructorSummary(state, selectedConcept);
  const sampleTop = classReport({ ...state, sessions: [] }).top;
  const { transfer, transferRate, corrections } = report;
  const reteach = report.issues.find(([, item]) => item.phase !== "EXPLAIN")?.[1];
  return (
    <div className="report43 instructor43">
      <header>
        <span className="r43-label">교수자 분석</span>
        <h1>교수자 리포트</h1>
        <p>현재 브라우저에 저장된 기록만 분석해요. 실제 학급 통계가 아닙니다.</p>
      </header>
      <section className="r43-panel" aria-label="실제 Gemini 평가 기록">
        <div className="r43-heading">
          <h2>실제 Gemini 평가 기록</h2>
          {report.availableConcepts.length > 0 && (
            <select aria-label="개념별 기록 보기" value={selectedConcept} onChange={(event) => setSelectedConcept(event.target.value)}>
              <option value="">모든 개념</option>
              {report.availableConcepts.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select>
          )}
        </div>
        {!report.recordCount ? <p>아직 실제 평가 기록이 없어요.</p> : (
          <>
            <p>예시 답변을 제외하고 학습 단계마다 마지막 평가만 집계해요.</p>
            <aside className="insight44">
              <h3>수업 보강 후보</h3>
              {reteach ? <p><strong>{reteach.concept} · {reteach.title}</strong>에서 {reteach.label}이 {reteach.count}건 남았어요. 이 원리가 적용되는 사례와 적용되지 않는 사례를 비교해 보세요.</p>
                : <p>재설명이나 응용 후에 남은 항목이 확인되면 보강 주제를 제안해요.</p>}
            </aside>
            <dl className="r43-metrics">
              <div><dt>학습 횟수</dt><dd>{report.sessionCount}건</dd></div>
              <div><dt>단계별 기록</dt><dd>{report.recordCount}건</dd></div>
              <div><dt>판정 보류</dt><dd>{report.hold}건</dd></div>
              <div><dt>응용 통과율</dt><dd>{transferRate === null ? "미평가" : transferRate + "%"}</dd>{report.confirmed > 0 && <dd className="r43-base">통과 {transfer.passed} / 확정 {report.confirmed}건</dd>}</div>
            </dl>
            <div className="r43-columns">
              <section>
                <h3>첫 설명의 오개념 {corrections.initial}개</h3>
                <p>동일 기준으로 재평가한 항목만 교정 여부를 판정해요.</p>
                {corrections.initial > 0 && <div className="r43-band" aria-hidden="true">
                  <i style={{flex:corrections.corrected}}/><i style={{flex:corrections.unresolved}}/><i style={{flex:corrections.pending}}/>
                </div>}
                <dl className="r43-list">
                  <div><dt>교정 완료</dt><dd>{corrections.corrected}개</dd></div>
                  <div><dt>재설명 후 미해결</dt><dd>{corrections.unresolved}개</dd></div>
                  <div><dt>재평가 전 · 보류 · 기준 변경</dt><dd>{corrections.pending}개</dd></div>
                </dl>
              </section>
              <section>
                <h3>새 상황 응용</h3>
                <p>세션별 마지막 응용 중 통과와 미통과만 분모에 포함해요.</p>
                {report.confirmed > 0 && <div className="r43-band" aria-hidden="true">
                  <i style={{flex:transfer.passed}}/><i style={{flex:transfer.retry}}/>
                </div>}
                <dl className="r43-list">
                  <div><dt>통과 / 확정</dt><dd>{transfer.passed} / {report.confirmed}건</dd></div>
                  <div><dt>미통과 · 보류</dt><dd>{transfer.retry}건 · {transfer.hold}건</dd></div>
                  <div><dt>미실시 · 준비 실패 · 진행 중</dt><dd>{transfer.not_started}건 · {transfer.unavailable}건 · {transfer.in_progress}건</dd></div>
                </dl>
              </section>
            </div>
            {!!report.transferGroups.length && <details>
              <summary>응용 문항별 결과 보기</summary>
              {report.transferGroups.map(([key, item]) => (
                <p key={key}><strong>{item.concept} · 통과 {item.passed}/{item.count}건</strong><br />{item.question}</p>
              ))}
            </details>}
            <h3>아직 해결하지 못한 오개념과 누락</h3>
            {report.issues.length ? <ul className="r43-issues">{report.issues.map(([key, item]) => (
              <li key={key}><strong>{item.concept} · {item.title}</strong> {instructorPhaseLabels[item.phase]} · {item.label} ({item.count}건)</li>
            ))}</ul> : <p>확인된 미해결 항목이 없어요.</p>}
          </>
        )}
      </section>
      <section className="r43-panel r43-sample" aria-label="체험용 예시 데이터">
        <span className="r43-label">DEMO · 실제 기록에서 제외</span>
        <details className="subjects44"><summary>체험용 예시 데이터 보기</summary>
        <p>가상 평가 {mockClassRecords.length}건에서 반복된 오개념입니다.</p>
        <ul className="r43-samples">{sampleTop.map((item) => (
          <li key={item.id}>{item.title} <strong>{item.count}건</strong></li>
        ))}</ul>
        </details>
      </section>
    </div>
  );
}

export default function InstructorDashboard({ state }: { state: DemoState }) {
  if (import.meta.env.VITE_LEGACY_OLLAMA !== "true") {
    return <VerifiedInstructorDashboard state={state} />;
  }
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
