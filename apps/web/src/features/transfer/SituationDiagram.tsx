export function SituationDiagram({ question }: { question: string }) {
  const kind = question.includes("좌석") ? "seat" : question.includes("쇼핑몰") || question.includes("재고") ? "shop" : question.includes("계좌") || question.includes("이체") ? "bank" : null;
  if (!kind) return null;
  const labels = kind === "seat" ? ["예약 기록", "좌석 수 감소", "동시 예약 확인"] : kind === "shop" ? ["주문 기록", "재고 차감", "확정 또는 취소"] : ["A 계좌 차감", "B 계좌 입금", "전체 확정 또는 취소"];
  const title = kind === "seat" ? "공연 좌석 예약" : kind === "shop" ? "쇼핑몰 주문" : "은행 계좌이체";
  return <figure className="situation-diagram"><svg viewBox="0 0 680 118" role="img" aria-label={`${title}: ${labels.join(" → ")}`}><rect x="1" y="1" width="678" height="116" rx="16" fill="#f6f5ff" stroke="#d9d5fa"/><text x="20" y="28" fill="#5144ae" fontSize="15" fontWeight="700">{title} · 시연 상황</text>{labels.map((label, index) => <g key={label}><rect x={20 + index * 222} y="45" width="192" height="52" rx="10" fill={index === 1 ? "#eee9ff" : "#fff"} stroke="#bbb5ed"/><text x={116 + index * 222} y="77" textAnchor="middle" fill="#25314f" fontSize="15" fontWeight="600">{label}</text>{index < 2 && <text x={220 + index * 222} y="77" fill="#6756dc" fontSize="18">→</text>}</g>)}</svg><figcaption>관련 변경을 하나의 작업으로 묶어 판단합니다. 그림은 시연용 개념도입니다.</figcaption></figure>;
}
