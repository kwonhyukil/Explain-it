import type { Attempt } from "../types";
import { getFlowEvaluation, isUngradedAttempt } from "./evaluationSource";

export interface RevisionCoach {
  misconceptions: { code: string; title: string; reason: string }[];
  missing: { code: string; title: string; reason?: string }[];
  primaryCriterionId: string;
  primaryCriterionTitle: string;
  followUpQuestion: string;
  liveHint?: string;
  isReferenceOnly: boolean;
}

const FOLLOW_UP_BY_CODE: Record<string, string> = {
  "ACID-R1":
    "이체 과정에서 출금과 입금을 굳이 하나의 작업(트랜잭션)으로 묶어야 하는 가장 큰 이유는 무엇일까요?",
  "ACID-R2":
    "A 계좌에서 돈이 빠져나간 직후 오류가 나면, 원자성은 이 중간 상태를 어떻게 처리해야 할까요?",
  "ACID-R3":
    "이체가 끝난 뒤 전체 잔액 합계나 마이너스 잔액 금지 같은 규칙을 지켜주는 성질은 무엇이고 어떤 역할을 하나요?",
  "ACID-R4":
    "방금 진단에서 '격리성'을 다른 성질과 헷갈리셨어요. 두 사람이 동시에 같은 계좌나 좌석을 건드릴 때 격리성은 어떤 문제를 막아줄까요?",
  "ACID-R5":
    "이체가 확정(저장)된 직후 서버 전원이 꺼져도 결과가 사라지지 않게 지키는 성질은 무엇인가요?",
  "ACID-Q2":
    "출금만 성공하고 입금이 실패한 상황에서, 출금을 그대로 두지 않고 전체를 취소해야 하는 이유를 설명해 볼까요?",
  "ACID-Q3":
    "부분 완료를 허용했을 때 데이터에 어떤 문제가 생기며 원자성이 이를 어떻게 막는지 설명해 볼까요?",
  "ACID-T2":
    "주문만 저장되고 재고 차감이 실패한 상황에서, 부분 완료를 그대로 두면 어떤 문제가 생기고 어떻게 되돌려야 할까요?",
  "ACID-T3":
    "주문 기록과 남은 재고 수가 서로 어긋나지 않게 맞추는 것은 어떤 성질과 연결되나요?",
  "ACID-T4":
    "작업 일부가 실패했을 때와 모두 성공했을 때 각각 취소(ROLLBACK)와 확정(COMMIT) 중 무엇을 선택해야 할까요?",
  "RB-R2":
    "결제와 재고 변경이 모두 정상으로 끝났을 때 변경 내용을 최종 확정하는 명령은 무엇이며 언제 써야 하나요?",
  "RB-R3":
    "결제는 기록됐지만 재고 차감에서 오류가 났을 때, 확정 전 변경을 전부 취소하는 ROLLBACK은 어떤 역할을 하나요?",
  "RB-R4":
    "성공했을 때와 실패했을 때 확정과 취소로 나뉘는 기준을 구체적으로 설명해 볼까요?",
  "RB-R5":
    "쇼핑몰 주문 상황에서 결제와 재고를 하나의 단위로 묶지 않으면 어떤 문제가 생길까요?",
  "IDX-R2":
    "인덱스가 있을 때 원하는 데이터를 처음부터 끝까지 다 찾지 않아도 되는 이유를 쉽게 설명해 볼까요?",
  "IDX-R3":
    "인덱스가 검색을 빠르게 해주는 대신, 데이터를 새로 추가·수정·삭제할 때는 어떤 추가 비용이 생길까요?",
  "IDX-R4":
    "읽기 작업과 쓰기 작업의 비율에 따라 인덱스를 넣을지 말지 어떤 기준으로 결정해야 할까요?",
  "IDX-R5":
    "쓰기가 훨씬 많은 로그 테이블에 인덱스를 많이 만들면 왜 오히려 느려질 수 있을까요?",
  "ISO-R2":
    "두 사람이 같은 좌석을 동시에 조회하고 예약할 때 어떤 충돌이 일어날 수 있나요?",
  "ISO-R3":
    "격리성이 동시에 실행되는 두 작업 사이의 간섭을 어떻게 막아주는지 쉽게 풀어 설명해 볼까요?",
};

export function followUpQuestionForCriterion(
  code: string,
  title: string,
  verdict: "MISCONCEPTION" | "MISSING" = "MISSING",
): string {
  return (
    FOLLOW_UP_BY_CODE[code] ??
    (verdict === "MISCONCEPTION"
      ? `방금 진단에서 '${title}' 부분에 오개념이 있었어요. 이 개념의 핵심 역할을 쉬운 예와 함께 다시 설명해 볼까요?`
      : `'${title}' 내용이 빠져 있었어요. 이 부분이 왜 필요한지 한두 문장으로 덧붙여 설명해 볼까요?`)
  );
}

export function buildRevisionCoach(
  previousAttempt: Attempt | undefined,
): RevisionCoach | null {
  if (!previousAttempt) return null;

  const ev = getFlowEvaluation(previousAttempt);
  if (!ev) return null;

  const judgments = ev.judgments;
  const misconceptions = judgments
    .filter((j) => j.verdict === "MISCONCEPTION")
    .map((j) => ({ code: j.code, title: j.title, reason: j.reason }));
  const missing = judgments
    .filter((j) => j.verdict === "MISSING")
    .map((j) => ({ code: j.code, title: j.title, reason: j.reason }));

  if (!misconceptions.length && !missing.length) return null;

  const primary = misconceptions[0] ?? missing[0];
  const liveHint = ev.hintForNextStep?.trim() || undefined;
  const followUpQuestion = followUpQuestionForCriterion(
    primary.code,
    primary.title,
    misconceptions.length > 0 ? "MISCONCEPTION" : "MISSING",
  );

  return {
    misconceptions,
    missing,
    primaryCriterionId: primary.code,
    primaryCriterionTitle: primary.title,
    followUpQuestion,
    liveHint,
    isReferenceOnly: isUngradedAttempt(previousAttempt),
  };
}
