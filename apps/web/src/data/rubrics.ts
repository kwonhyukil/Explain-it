import type { Criterion, Evidence, Judgment } from "../types";

// All text here is a local teaching fixture, not a verified source quotation.
const quotes: Record<string, string> = {
  transaction: "트랜잭션은 관련 변경을 하나의 작업 단위로 묶는다.",
  atomicity: "원자성은 작업 전체가 성공하거나 전체가 취소되도록 한다.",
  consistency: "일관성은 트랜잭션 전후에 정의된 데이터 제약을 유지한다.",
  isolation: "격리성은 동시에 실행되는 트랜잭션의 간섭을 제어한다.",
  durability: "지속성은 확정된 변경이 장애 후에도 유지되는 성질이다.",
  conflict: "동시 작업이 같은 데이터를 읽고 변경하면 충돌할 수 있다.",
  level: "격리 수준에 따라 허용되는 동시 실행 현상이 달라진다.",
  commit: "COMMIT은 트랜잭션의 변경을 확정한다.",
  rollback: "ROLLBACK은 확정 전의 변경을 취소한다.",
  index: "인덱스는 특정 조건의 데이터를 찾는 경로를 제공한다.",
  read: "적절한 인덱스는 조회 비용을 낮출 수 있다.",
  write: "데이터 변경 시 관련 인덱스도 갱신해야 하므로 쓰기 비용이 증가할 수 있다.",
  balance: "인덱스 선택에는 조회 이점과 저장·쓰기 비용을 함께 고려한다.",
};
export const evidenceById: Record<string, Evidence> = Object.fromEntries(Object.entries(quotes).map(([id, quote], index) => [id, { id, source: "시연용 강의자료 fixture", locator: `개념 카드 ${index + 1}`, quote, kind: "fixture" as const }]));
const item = (criterionId: string, title: string, description: string, evidenceIds: string[], isCore = false): Criterion => ({ criterionId, title, description, evidenceIds, isCore, maxScore: 2, partialScoreRule: "핵심 뜻은 맞지만 조건이나 상황 연결이 부족하면 1점, 미언급이면 0점" });
export const rubrics: Record<string, { version: string; criteria: Criterion[] }> = {
  acid: { version: "DEMO-ACID-EXPLAIN-R2", criteria: [
    item("ACID-R1", "트랜잭션 정의와 필요성", "이체의 두 변경을 하나로 묶는 이유", ["transaction"]),
    item("ACID-R2", "Atomicity · 원자성", "전체 성공 또는 전체 취소", ["atomicity"], true),
    item("ACID-R3", "Consistency · 일관성", "전후 데이터 제약 유지", ["consistency"], true),
    item("ACID-R4", "Isolation · 격리성", "동시 이체 간섭 제어", ["isolation"], true),
    item("ACID-R5", "Durability · 지속성", "확정된 변경의 장애 후 유지", ["durability"], true),
  ] },
  isolation: { version: "DEMO-ISOLATION-EXPLAIN-R2", criteria: [
    item("ISO-R1", "동시 실행 상황", "같은 좌석의 동시 예약", ["conflict"]),
    item("ISO-R2", "읽기 충돌 이해", "동시 읽기와 변경의 충돌", ["conflict"], true),
    item("ISO-R3", "격리성의 핵심", "트랜잭션 간 간섭 제어", ["isolation"], true),
    item("ISO-R4", "격리 수준 차이", "수준별 허용 현상", ["level"]),
    item("ISO-R5", "예약 상황 적용", "중복 예약을 막는 판단", ["isolation", "conflict"]),
  ] },
  rollback: { version: "DEMO-ROLLBACK-EXPLAIN-R2", criteria: [
    item("RB-R1", "트랜잭션 단위", "결제와 재고 변경을 묶음", ["transaction"]),
    item("RB-R2", "COMMIT의 역할", "모두 성공 시 확정", ["commit"], true),
    item("RB-R3", "ROLLBACK의 역할", "실패 시 확정 전 변경 취소", ["rollback"], true),
    item("RB-R4", "확정·취소 조건", "작업 결과에 따른 분기", ["commit", "rollback"]),
    item("RB-R5", "주문 상황 적용", "결제와 재고의 일관된 처리", ["transaction", "rollback"]),
  ] },
  index: { version: "DEMO-INDEX-EXPLAIN-R2", criteria: [
    item("IDX-R1", "인덱스 목적", "검색 경로 제공", ["index"]),
    item("IDX-R2", "조회 성능 이점", "조회 비용 감소", ["read"], true),
    item("IDX-R3", "쓰기 갱신 비용", "데이터 변경 시 인덱스 갱신", ["write"], true),
    item("IDX-R4", "설계 균형", "읽기와 쓰기 비용 균형", ["balance"]),
    item("IDX-R5", "상황 적용", "작업 비율에 따른 선택", ["balance"]),
  ] },
};
export const transferRubrics: Record<string, { version: string; criteria: Criterion[] }> = {
  acid: { version: "DEMO-ACID-TRANSFER-R2", criteria: [
    item("ACID-T1", "새 상황 파악", "두 변경을 식별", ["transaction"]),
    item("ACID-T2", "원자성 적용", "부분 완료 불허", ["atomicity"], true),
    item("ACID-T3", "일관성 유지", "재고·주문 또는 좌석 제약 유지", ["consistency"], true),
    item("ACID-T4", "확정·취소 판단", "실패 시 취소, 성공 시 확정", ["commit", "rollback"]),
    item("ACID-T5", "상황 근거", "판단 이유를 새 상황에 연결", ["atomicity", "consistency"]),
  ] },
  rollback: { version: "DEMO-ROLLBACK-TRANSFER-R2", criteria: [
    item("RB-T1", "오류 상황 파악", "결제와 재고의 부분 처리", ["transaction"]),
    item("RB-T2", "변경 일관성", "작업 전체의 성공 조건", ["transaction"], true),
    item("RB-T3", "취소 범위", "확정 전 변경 전체 취소", ["rollback"], true),
    item("RB-T4", "ROLLBACK 판단", "실패 시 취소", ["rollback"]),
    item("RB-T5", "근거 제시", "주문 상황에 연결", ["transaction", "rollback"]),
  ] },
  index: { version: "DEMO-INDEX-TRANSFER-R2", criteria: [
    item("IDX-T1", "작업 비율 파악", "읽기와 쓰기 비율", ["balance"]),
    item("IDX-T2", "조회 효과", "검색 이점", ["read"], true),
    item("IDX-T3", "쓰기 비용", "갱신 비용", ["write"], true),
    item("IDX-T4", "인덱스 선택", "추가 여부 판단", ["balance"]),
    item("IDX-T5", "근거 제시", "비용 근거", ["balance"]),
  ] },
};
export function scoreJudgments(judgments: Judgment[], criteria: Criterion[]) {
  if (judgments.length !== criteria.length || new Set(judgments.map(j => j.criterionId)).size !== criteria.length || criteria.some(c => !judgments.some(j => j.criterionId === c.criterionId))) throw new Error("루브릭 항목 불일치");
  if (judgments.some(j => j.verdict === "MATCH" ? j.score !== 2 : j.verdict === "MISSING" ? j.score !== 0 && j.score !== 1 : j.verdict === "MISCONCEPTION" ? j.score !== 0 : j.score !== null)) throw new Error("판정과 점수 불일치");
  if (judgments.some(j => j.verdict === "HOLD")) return { total: null, passed: null };
  const total = judgments.reduce((sum, j) => sum + (j.score ?? 0), 0);
  return { total, passed: total >= 8 && !judgments.some(j => j.verdict === "MISCONCEPTION") && criteria.filter(c => c.isCore).every(c => judgments.find(j => j.criterionId === c.criterionId)?.score === c.maxScore) };
}
