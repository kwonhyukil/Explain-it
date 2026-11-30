import { concepts } from "../data/catalog";
import { mockClassRecords, type ClassRecord } from "../data/mockClassRecords";
import { rubrics } from "../data/rubrics";
import type { DemoState } from "../types";
import { classifyMetacognitiveGap } from "../services/PolicyEngine";

function riskFor(record: ClassRecord) {
  if (record.score === null || record.selfScore === null) return undefined;
  return record.metacognitiveRisk ?? classifyMetacognitiveGap(record.selfScore - record.score);
}

export function classReport(state: DemoState) {
  const local: ClassRecord[] = state.sessions.filter(session => session.origin !== "sample").flatMap(session =>
    session.attempts.map(attempt => ({
      id: attempt.id, name: "내 로컬 기록", conceptId: session.conceptId,
      score: attempt.evaluation.total === null ? null : attempt.evaluation.total * 10,
      selfScore: attempt.selfScore,
      misconceptions: attempt.evaluation.judgments.filter(item => item.verdict === "MISCONCEPTION").map(item => item.code),
      hold: attempt.evaluation.passed === null, summary: attempt.evaluation.holdReason ?? attempt.evaluation.summary,
      metacognitiveRisk: attempt.evaluation.metacognitiveRisk,
    })));
  const records = [...mockClassRecords, ...local];
  const scored = records.filter(record => record.score !== null);
  const comparable = scored.filter(record => record.selfScore !== null);
  const misconceptionCounts = new Map<string, number>();
  records.forEach(record => record.misconceptions.forEach(id => misconceptionCounts.set(id, (misconceptionCounts.get(id) ?? 0) + 1)));
  const top = [...misconceptionCounts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, count]) => {
    const conceptId = Object.keys(rubrics).find(key => rubrics[key].criteria.some(item => item.criterionId === id));
    const eligible = records.filter(record => record.conceptId === conceptId).length;
    return { id, count, rate: eligible ? Math.round(count / eligible * 100) : 0,
      title: Object.values(rubrics).flatMap(rubric => rubric.criteria).find(item => item.criterionId === id)?.title ?? id };
  });
  return {
    records, localCount: local.length, participants: 29 + (local.length ? 1 : 0),
    average: scored.length ? Math.round(scored.reduce((sum, value) => sum + value.score!, 0) / scored.length) : null,
    overconfident: comparable.length ? Math.round(100 * comparable.filter(value => riskFor(value) === "OVERCONFIDENT").length / comparable.length) : null,
    highRisk: comparable.filter(value => riskFor(value) === "OVERCONFIDENT").length,
    hold: records.filter(record => record.hold), top,
  };
}

export default function InstructorDashboard({ state }: { state: DemoState }) {
  const report = classReport(state);
  const top = report.top[0];
  return <div className="instructor-page">
    <header className="page-heading"><span className="eyebrow">INSTRUCTOR VIEW · DEMO DATA</span><h1>교수자 리포트</h1><p>가상 수강생 29명과 내 브라우저의 학습 기록을 합산한 시연 리포트입니다. 실제 학급 분석 결과가 아닙니다.</p></header>
    <section className="instructor-kpis" aria-label="학급 요약">
      <div className="surface"><small>참여 인원</small><strong>{report.participants}명</strong><span>가상 29명 + 내 기록 {report.localCount ? "1명" : "0명"}</span></div>
      <div className="surface"><small>평균 이해도</small><strong>{report.average ?? "—"}%</strong><span>점수 있는 기록 기준</span></div>
      <div className="surface"><small>메타인지 과신 비율</small><strong>{report.overconfident ?? "—"}%</strong><span>자기평가가 시스템 점수보다 25점 이상 높은 기록</span></div>
      <div className="surface"><small>HOLD 검토 대기</small><strong>{report.hold.length}건</strong><span>판정 보류 답변</span></div>
    </section>
    <div className="instructor-grid">
      <section className="surface"><span className="eyebrow">MISCONCEPTION TOP 3</span><h2>개념별 최다 오개념</h2><p>시연 기록의 항목별 발생 건수입니다.</p>
        {report.top.map(item => <div className="instructor-bar" key={item.id}><div><strong>{item.title}</strong><span>{item.count}건 · {item.rate}%</span></div><progress max={100} value={item.rate} /><small>{item.id} · 해당 개념 기록 기준 오개념 비율</small></div>)}
      </section>
      <section className="surface"><span className="eyebrow">METACOGNITION</span><h2>메타인지 격차</h2><p>자기평가가 실제 시연 점수보다 25점 이상 높은 고위험 착각군</p><strong className="instructor-big">{report.highRisk}건</strong><p>비교 가능한 기록 {report.records.filter(item => item.score !== null && item.selfScore !== null).length}건 기준</p></section>
      <section className="surface"><span className="eyebrow">REVIEW QUEUE</span><h2>HOLD 검토 큐</h2>{report.hold.length ? <ul className="instructor-queue">{report.hold.map(item => <li key={item.id}><strong>{item.name}</strong><span>{concepts.find(concept => concept.id === item.conceptId)?.title ?? item.conceptId} · {item.summary}</span></li>)}</ul> : <p>검토 대기 건이 없습니다.</p>}</section>
      <section className="surface"><span className="eyebrow">NEXT CLASS · 5 MIN</span><h2>다음 수업 보강 추천</h2><p>{top ? `${top.title} (${top.id})을 5분간 다시 설명하고, 서로 다른 상황에 적용하는 짧은 질문을 제시하세요.` : "누적 오개념이 없습니다."}</p><small>가상 데이터 기반 시연용 추천입니다.</small></section>
    </div>
  </div>;
}
