import { BookOpen } from "lucide-react";
import { useState } from "react";
import { getMaterialChunksDetailed } from "../../infrastructure/materialStore";
import type { Evidence } from "../../types";
import "../../styles/evidence44.css";

function Passage({ item }: { item: Evidence }) {
  const [page, setPage] = useState<string>();
  async function loadPage() {
    if (!item.documentId || page) return;
    const unavailable = "이 버전의 전체 원문을 찾을 수 없어요. 저장된 발췌문을 확인하세요.";
    try {
      const result = await getMaterialChunksDetailed(item.documentId);
      const chunks = result.status === "found" ? result.chunks.filter(c =>
        c.version === item.documentVersion && c.documentId === item.documentId) : [];
      const source = chunks.find(c => c.chunkId === item.chunkId);
      setPage(source ? chunks.filter(c => c.pageNumber === source.pageNumber)
        .sort((a,b) => a.charStart - b.charStart).map(c => c.text).join("\n\n") : unavailable);
    } catch { setPage(unavailable); }
  }
  const { quote, sourcePassage: passage, groundingKind, kind } = item;
  const fixture = kind === "fixture";
  const start = !fixture && kind === "verified" && groundingKind === "verbatim_quote" &&
    passage && quote?.trim() ? passage.indexOf(quote) : -1;
  const summary = !fixture && groundingKind === "ai_summary" && !!passage;
  const label = fixture ? "시연 예시" : start >= 0 ? "원문 직접 인용" :
    summary ? "AI 원문 요약" : groundingKind === "unverified" ? "근거 확인 불가" : "관련 자료 발췌";
  const excerpt = start >= 0 || summary || fixture ? quote : passage || quote;
  return <div className="ev44-card">
    <div className="ev44-source">
      <BookOpen size={16} aria-hidden="true" />
      <strong>{item.source || "학습자료"}</strong>
      <span>{item.locator || "위치 미확인"}{item.documentVersion ? " · v" + item.documentVersion : ""}</span>
    </div>
    <div className="ev44-meta">
      <span>{label}</span>{item.criterionTitle}
    </div>
    <div className="ev44-passage">{start >= 0 ? <q>{quote}</q> : excerpt}</div>
    {passage && (summary || (start >= 0 && passage !== quote)) &&
      <details>
        <summary>{summary ? "요약과 참고 원문 대조하기" : "앞뒤 문맥 보기"}</summary>
        <div className="ev44-passage">{start < 0 ? passage : <>
          {passage.slice(0, start)}<strong>{quote}</strong>{passage.slice(start + quote.length)}
        </>}</div>
      </details>}
    {item.documentId && item.documentVersion && item.chunkId &&
      <details onToggle={e => { if (e.currentTarget.open) void loadPage(); }}>
        <summary>해당 쪽 원문 보기</summary>
        <div className="ev44-passage" style={{ whiteSpace: "pre-wrap" }}>{page ?? "원문을 찾고 있어요…"}</div>
      </details>}
    {item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl) &&
      <a href={item.sourceUrl} target="_blank" rel="noreferrer">참고 출처 열기</a>}
  </div>;
}

export function Evidence44({ items, title }: { items: Evidence[]; title?: string }) {
  // One passage can support distinct observations. Preserve those separate links.
  const distinct = new Map(items.map(item => [JSON.stringify([
    item.documentId, item.documentVersion, item.id, item.kind,
    item.groundingKind, item.criterionTitle, item.quote,
  ]), item]));
  return <div className="ev44">
    {title && <strong>{title}</strong>}
    {distinct.size ? Array.from(distinct, ([key, item]) => <Passage key={key} item={item} />)
      : <p>확인된 자료 근거가 없어요.</p>}
  </div>;
}
