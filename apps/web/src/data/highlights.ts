// Explicit excerpts from local example answers. No free-input text is classified.
const excerpts: Record<string, Record<string, Partial<Record<number, string>>>> = {
  acid: {
    explain_pass: {
      0: "트랜잭션은 계좌 차감과 입금을 하나의 작업으로 묶어 부분 처리를 막는다.",
      1: "원자성은 모두 성공하거나 모두 취소한다.",
      2: "일관성은 잔액과 같은 데이터 제약을 지킨다.",
      3: "격리성은 동시 이체 간섭을 제어한다.",
      4: "지속성은 확정된 결과가 장애 후에도 남도록 한다.",
    },
    misconception: {
      0: "트랜잭션은 차감과 입금을 하나로 묶는다.",
      1: "원자성은 모두 성공하거나 모두 취소한다.",
      3: "격리성은 실패한 이체를 모두 되돌리는 성질이다.",
    },
    revise_pass: {
      0: "트랜잭션은 계좌 차감과 입금을 하나의 작업으로 묶어 부분 처리를 막는다.",
      1: "원자성은 모두 성공하거나 모두 취소한다.",
      2: "일관성은 잔액과 같은 데이터 제약을 지킨다.",
      3: "격리성은 동시 이체 간섭을 제어한다.",
      4: "지속성은 확정된 결과가 장애 후에도 남도록 한다.",
    },
    transfer_fail: { 3: "주문이 기록됐으면 재고 차감이 실패해도 주문만 확정하면 된다." },
    transfer_revise: { 0: "트랜잭션은 주문과 재고 변경을 하나의 작업으로 묶는다.", 1: "원자성은 일부가 실패하면 전체를 취소하게 한다.", 2: "일관성은 재고 제약을 유지한다.", 3: "격리성은 동시 주문의 간섭을 제어한다.", 4: "지속성은 확정된 주문이 장애 후에도 남도록 한다." },
    transfer_pass: { 0: "좌석 예약과 잔여 좌석 감소를 한 트랜잭션으로 처리한다.", 1: "둘 다 성공하면 확정하고, 하나라도 실패하면 모두 취소해 중복 예약과 재고 불일치를 막는다." },
  },
  rollback: {
    missing: { 0: "주문에서 결제와 재고를 한 트랜잭션으로 묶는다.", 1: "COMMIT은 변경을 확정한다.", 2: "ROLLBACK은 확정 전 변경을 취소한다." },
    revise_pass: { 0: "결제와 재고를 한 트랜잭션으로 묶는다.", 1: "모두 성공하면 COMMIT으로 확정하고,", 2: "재고 차감이 실패하면 ROLLBACK으로 확정 전 결제 변경까지 취소해 주문 상태를 일치시킨다." },
  },
  index: {
    index_missing: { 0: "인덱스는 검색 경로를 제공해 조회를 빠르게 한다." },
    revise_pass: { 0: "인덱스는 검색 경로를 제공하고 조회 비용을 낮출 수 있다.", 2: "데이터 변경 시 인덱스도 갱신하므로 쓰기 비용이 늘 수 있다.", 3: "읽기와 쓰기 비율을 보고 선택한다." },
    transfer_pass: { 0: "쓰기 비율이 높은 테이블에는 인덱스를 무조건 늘리지 않는다.", 2: "조회 이점과 변경 시 인덱스 갱신 비용을 비교해 필요한 인덱스만 선택한다." },
  },
  isolation: {
    hold: { 0: "두 사용자가 같은 좌석을 동시에 예약하려고 한다." },
  },
};

export const highlightTextFor = (conceptId: string, evaluationKey: string, criterionIndex: number) => excerpts[conceptId]?.[evaluationKey]?.[criterionIndex];
