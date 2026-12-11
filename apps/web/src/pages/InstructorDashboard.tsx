import { useState } from "react";
import { concepts } from "../data/catalog";
import { mockClassRecords, type ClassRecord } from "../data/mockClassRecords";
import { rubrics, allCriteriaList } from "../data/rubrics";
import {
  canUseForDemoAnalytics,
  canUseForLiveAnalytics,
  getEffectiveEvaluation,
  getEvaluationScorePercent,
  isHoldAttempt,
  isIndependentAttempt,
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

export function verifiedInstructorRecords(state: DemoState, selectedConceptId = "") {
  const availableConcepts = new Map<string, string>();
  const phases = new Map<string, Attempt>();
  const transferGroups = new Map<string, { concept: string; question: string; count: number; passed: number }>();
  const issues = new Map<string, {
    title: string;
    concept: string;
    label: string;
    phase: Attempt["phase"];
    count: number;
  }>();
  for (const session of state.sessions) {
    if (session.origin === "sample") continue;
    const latest = new Map<Attempt["phase"], Attempt>();
    for (const attempt of session.attempts) {
      if (attempt.provider === "gemini" && canUseForLiveAnalytics(attempt) && isIndependentAttempt(attempt)) {
        latest.set(attempt.phase, attempt);
      }
    }
    if (latest.size === 0) continue;
    const concept = session.conceptTitleSnapshot ?? concepts.find(({ id }) => id === session.conceptId)?.title ?? session.conceptId;
    availableConcepts.set(session.conceptId, concept);
    if (selectedConceptId && session.conceptId !== selectedConceptId) continue;
    for (const [phase, attempt] of latest) {
      phases.set(JSON.stringify([session.id, phase]), attempt);
      const evaluation = getEffectiveEvaluation(attempt);
      if (!evaluation) continue;
      // An unidentified rubric is never combined with another session.
      const grouping = attempt.contractId && attempt.contractVersion != null && attempt.modelName && attempt.policyVersion && attempt.questionId
        ? [attempt.contractId, attempt.contractVersion, attempt.modelName, attempt.policyVersion, attempt.questionId,
          (attempt.documentVersions ?? []).map(({ documentId, version, contentHash }) => JSON.stringify([documentId, version, contentHash])).sort()]
        : [session.id];
      if (phase === "TRANSFER") {
        const key = JSON.stringify([session.conceptId, ...grouping, evaluation.rubricId, evaluation.rubricVersion]);
        const group = transferGroups.get(key) ?? { concept, question: attempt.question, count: 0, passed: 0 };
        group.count++;
        if (evaluation.passed === true && !isHoldAttempt(attempt)) group.passed++;
        transferGroups.set(key, group);
      }
      if (evaluation.passed === null || isHoldAttempt(attempt)) continue;
      const seenCriteria = new Set<string>();
      for (const item of evaluation.judgments) {
        if (item.verdict !== "MISCONCEPTION" && item.verdict !== "MISSING") continue;
        if (seenCriteria.has(item.criterionId)) continue;
        seenCriteria.add(item.criterionId);
        const key = JSON.stringify([session.conceptId, ...grouping, evaluation.rubricId,
          evaluation.rubricVersion, phase, item.criterionId, item.verdict]);
        const aggregate = issues.get(key) ?? {
          title: item.title,
          concept,
          label: item.verdict === "MISCONCEPTION" ? "오개념" : "빠진 개념",
          phase,
          count: 0,
        };
        issues.set(key, { ...aggregate, count: aggregate.count + 1 });
      }
    }
  }
  const records = [...phases.values()];
  return {
    availableConcepts: [...availableConcepts.entries()].sort((a, b) => a[1].localeCompare(b[1], "ko")),
    recordCount: records.length,
    hold: records.filter(isHoldAttempt).length,
    transferGroups: [...transferGroups.entries()],
    issues: [...issues.entries()].sort((a, b) => b[1].count - a[1].count),
  };
}

const instructorPhaseLabels: Partial<Record<Attempt["phase"], string>> = {
  EXPLAIN: "첫 설명", REVISE: "재설명 후", TRANSFER: "응용",
};

function VerifiedInstructorDashboard({ state }: { state: DemoState }) {
  const [selectedConcept, setSelectedConcept] = useState("");
  const report = verifiedInstructorRecords(state, selectedConcept);
  const sampleTop = classReport({ ...state, sessions: [] }).top;
  const reteach = report.issues.find(([, item]) => item.phase === "REVISE")?.[1]
    ?? report.issues.find(([, item]) => item.phase === "EXPLAIN")?.[1];
  return (
    <div className="instructor-page">
      <header className="page-heading">
        <span className="eyebrow">교수자 보기</span>
        <h1>교수자 리포트</h1>
        <p>현재 브라우저에 저장된 설명 기록입니다. 실제 학급 통계가 아닙니다.</p>
      </header>
      <section className="surface v42-stage" aria-label="실제 Gemini 평가 기록">
        <h2>실제 Gemini 평가 기록</h2>
        <p>체험 예시 답안과 미평가 입력은 제외합니다. 반복 설명은 세션과 단계별 최신 평가만 집계합니다.</p>
        {report.availableConcepts.length > 0 && (
          <label className="ws-field">
            <span>개념별 기록 보기</span>
            <select value={selectedConcept} onChange={(event) => setSelectedConcept(event.target.value)}>
              <option value="">모든 개념</option>
              {report.availableConcepts.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select>
          </label>
        )}
        {!report.recordCount ? <p>아직 실제 평가 기록이 없어요.</p> : (
          <>
            <p>실제 평가 기록 {report.recordCount}건 · 판정 보류 {report.hold}건</p>
            <h3>신규 문제 적용 결과</h3>
            {report.transferGroups.length ? <ul>{report.transferGroups.map(([key, item]) => (
              <li key={key}><strong>{item.concept}</strong> · 기준 통과 {item.passed}/{item.count}건<p>{item.question}</p></li>
            ))}</ul> : <p>아직 응용 평가 기록이 없어요.</p>}
            <h3>개념별 오개념과 빠진 설명</h3>
            {report.issues.length ? <ul>{report.issues.slice(0, 12).map(([key, item]) => (
              <li key={key}>{item.concept} · {instructorPhaseLabels[item.phase] ?? item.phase} · {item.label}: {item.title} ({item.count}건)</li>
            ))}</ul> : <p>확정된 오개념이나 누락 항목이 없어요.</p>}
            <h3>수업 보강에 활용하기</h3>
            <p>{reteach
              ? `‘${reteach.title}’의 원리와 그 원리가 적용되지 않는 경우를 짧은 예제로 비교해 보세요.`
              : "새로운 상황을 제시해 학생이 같은 개념을 적용할 수 있는지 확인해 보세요."}</p>
          </>
        )}
      </section>
      <section className="surface v42-stage" aria-label="체험용 예시 데이터">
        <h2>체험용 예시 데이터</h2>
        <p>가상의 평가 예시 {mockClassRecords.length}건입니다. 실제 기록에 포함되지 않아요.</p>
        <h3>예시 기록에서 반복된 오개념</h3>
        <ul>{sampleTop.map((item) => (
          <li key={item.id}>{item.title} ({item.count}건)</li>
        ))}</ul>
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
