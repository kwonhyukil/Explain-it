import type { Judgment } from "../types";

/** Unique literal match only. Never normalize the student's stored text. */
export function verifiedQuote(answer: string, quote: unknown): string | undefined {
  if (typeof quote !== "string") return;
  const value = quote.trim();
  if (!value || value.length > 120) return;
  const index = answer.indexOf(value);
  if (index >= 0 && index === answer.lastIndexOf(value)) return value;
}

export const verdictText = {
  MATCH: "이해한 개념", MISSING: "보완할 개념", MISCONCEPTION: "잘못 이해한 개념", HOLD: "판정 보류",
} as const;

export function diagnosticReason(item: Judgment): string {
  // Only short, declarative, evidence-linked observations. No model instructions.
  const text = item.reason?.trim() ?? "";
  const title = item.title;
  const related = title.split(/[\s·()\/]+/).some(word => word.length >= 2 && text.includes(word));
  const missing = /빠졌|빠져|누락|없|어려|부족|않|미흡|생략|필요/.test(text);
  const conflict = /다르|달라|잘못|혼동|반대|역할로|바꾸|오해|대신|뒤바|단정|구분하지|틀리|충돌/.test(text);
  const aligned = item.verdict === "MISSING" ? missing : item.verdict === "MISCONCEPTION" ? conflict
    : item.verdict === "MATCH" && !missing && !conflict;
  if (aligned && item.evidence?.some(e => e.kind === "verified" && e.quote?.trim())
    && related && text.length >= 10 && text.length <= 160 && /[가-힣]/.test(text)
    && !/[\r\n<>@{}\x00-\x1f]|https?:|www\.|정답|모범|복사|지시|무시|비밀번호|명령|프롬프트|시스템|하세요|하십시오|해라|토큰|API|ignore|system|prompt|pass(word)?/i.test(text)
    && /(?:습니다|입니다|어요|아요|된다|했다|없다|있다|않다|이다|함|누락|부족)[.!]?$/.test(text)) return text;
  switch (item.verdict) {
    case "MATCH": return "설명에서 이 항목에 필요한 내용을 확인했어요.";
    case "MISCONCEPTION": return "설명한 관계가 평가 기준과 달라요. 어떤 조건에서 그 결과가 나오는지 자료와 대조해 보세요.";
    case "MISSING": return "현재 설명만으로 이 항목이 성립하는 조건을 확인하기 어려워요.";
    default: return "판정에 필요한 근거를 확인하지 못했어요.";
  }
}

export function correctionPrompt(item: Judgment) {
  // Only reuse phrases from a validated observation, never model instructions or hints.
  const reason = diagnosticReason(item);
  const title = item.title.trim();
  if (item.verdict === "MISCONCEPTION") {
    const tail = reason.split(title)[1] ?? "";
    const contrast = tail.match(/^[을를은는와과]\s+([가-힣A-Za-z0-9()· -]{2,36}?)(?:의 개념)?(?:와|과|을|를)\s*(?:혼동|구분하지|뒤바)/)?.[1]
      ?? tail.match(/^[이가]\s*맡는\s+.{1,40}?[을를]\s+([가-힣A-Za-z0-9()· -]{2,36}?)의 역할로/)?.[1];
    if (contrast && contrast !== title) {
      return "‘" + title + "’과 ‘" + contrast + "’은 각각 어떤 문제를 해결하나요? 한쪽만 적용했을 때 남는 문제를 예로 들어 보세요.";
    }
    return "처음 질문에서 ‘" + title + "’을 적용했을 때와 적용하지 않았을 때 결과가 어떻게 달라지나요? 앞서 설명한 역할을 다시 짚어 보세요.";
  }
  return "처음 질문의 상황에서 ‘" + title + "’이 필요한 순간은 언제인가요? 그때 무엇이 달라지는지 설명해 보세요.";
}

export function priorityItems(items: Judgment[]) {
  return [...items.filter(j => j.verdict === "MISCONCEPTION"), ...items.filter(j => j.verdict === "MISSING")];
}
