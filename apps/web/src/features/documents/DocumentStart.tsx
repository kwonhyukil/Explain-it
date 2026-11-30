import { useState } from "react";
import { sampleDocuments } from "../../data/documents";

export function DocumentStart({ onConcept, onStart }: { onConcept: (id: string) => void; onStart: (id: string) => void }) {
  const [documentId, setDocumentId] = useState<string>(sampleDocuments[0].id);
  const [topic, setTopic] = useState("");
  const [extracted, setExtracted] = useState(false);
  const [unsupported, setUnsupported] = useState("");
  const document = sampleDocuments.find(item => item.id === documentId) ?? sampleDocuments[0];
  const select = (id: string) => { setDocumentId(id); setExtracted(false); setUnsupported(""); };
  return <section className="surface document-start">
    <div className="surface-head"><div><span className="eyebrow">LECTURE MATERIAL · LOCAL DEMO</span><h2>강의자료에서 학습 시작</h2></div><span className="badge">시연용 샘플</span></div>
    <p>등록된 샘플 자료의 개념 연결을 보여줍니다. PDF 내용 분석이나 AI 호출은 수행하지 않습니다.</p>
    <div className="document-layout"><div>
      <div className="document-options">{sampleDocuments.map(item => <button key={item.id} type="button" aria-pressed={documentId === item.id} className={documentId === item.id ? "selected" : ""} onClick={() => select(item.id)}><strong>{item.title}</strong><small>{item.topic} · {item.page}</small></button>)}</div>
      <label className="document-file">내 PDF 선택 (분석 미지원)<input type="file" accept=".pdf,application/pdf" onChange={event => { setUnsupported(event.target.files?.[0]?.name ?? ""); setExtracted(false); }} /></label>
      {unsupported && <p role="status">{unsupported}: 현재 데모에서는 등록된 샘플 강의자료만 분석 결과를 제공합니다.</p>}
      <label className="document-topic">학습 주제 입력<input value={topic} onChange={event => setTopic(event.target.value)} placeholder="예: 트랜잭션과 ACID" /></label>
      <button type="button" className="document-action" onClick={() => { setUnsupported(""); setExtracted(true); }}>샘플 개념 추출 시뮬레이션</button>
    </div><div className="document-preview"><img src={document.preview} alt={`${document.title} 시연용 미리보기`} /><small>{document.title} · 로컬 미리보기 fixture</small></div></div>
    {extracted && <div className="document-extracted" role="status"><strong>사전 등록된 핵심 개념</strong><p>{document.concepts.join(" · ")}</p><button type="button" onClick={() => { onConcept(document.learningConceptId); onStart(document.learningConceptId); }}>이 개념으로 학습 미션 시작</button></div>}
  </section>;
}
