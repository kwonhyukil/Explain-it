import { useState } from "react";
import { sampleDocuments } from "../../data/documents";
import { useAppNavigate } from "../../navigation";

export function DocumentStart({
  onConcept,
  onStart,
  selectedSubjectId,
  onOpenWorkspaceMaterials,
}: {
  onConcept: (id: string) => void;
  onStart: (id: string) => void;
  selectedSubjectId?: string;
  onOpenWorkspaceMaterials?: () => void;
}) {
  const navigate = useAppNavigate();
  const [documentId, setDocumentId] = useState<string>(sampleDocuments[0].id);
  const [topic, setTopic] = useState("");
  const [extracted, setExtracted] = useState(false);
  const [unsupported, setUnsupported] = useState("");
  const document =
    sampleDocuments.find((item) => item.id === documentId) ??
    sampleDocuments[0];

  const trimmedTopic = topic.trim().toLowerCase();
  const matchedDoc = trimmedTopic
    ? sampleDocuments.find(
        (item) =>
          item.topic.toLowerCase().includes(trimmedTopic) ||
          item.title.toLowerCase().includes(trimmedTopic) ||
          item.concepts.some((c) => c.toLowerCase().includes(trimmedTopic)),
      )
    : undefined;

  const select = (id: string) => {
    setDocumentId(id);
    setExtracted(false);
    setUnsupported("");
  };

  const handleTopicChange = (value: string) => {
    setTopic(value);
    const query = value.trim().toLowerCase();
    if (!query) return;
    const match = sampleDocuments.find(
      (item) =>
        item.topic.toLowerCase().includes(query) ||
        item.title.toLowerCase().includes(query) ||
        item.concepts.some((c) => c.toLowerCase().includes(query)),
    );
    if (match && match.id !== documentId) {
      setDocumentId(match.id);
      setExtracted(false);
    }
  };

  return (
    <section className="surface document-start">
      <div className="surface-head">
        <div>
          <span className="eyebrow">강의자료</span>
          <h2>강의자료에서 시작하기</h2>
        </div>
        <span className="badge badge-violet">시연용 샘플</span>
      </div>
      <p>
        샘플 강의자료를 선택하거나 주제를 입력한 뒤 핵심 개념을 추출해 바로
        학습을 시작할 수 있어요.
      </p>
      <div className="document-layout">
        <div>
          <div className="document-options">
            {sampleDocuments.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={documentId === item.id}
                className={documentId === item.id ? "selected" : ""}
                onClick={() => select(item.id)}
              >
                <strong>
                  {item.title}
                  {matchedDoc?.id === item.id && (
                    <span className="topic-match-pill">주제 일치</span>
                  )}
                </strong>
                <small>
                  {item.topic} · {item.page}
                </small>
              </button>
            ))}
          </div>
          <label className="document-topic">
            학습 주제 입력
            <input
              value={topic}
              onChange={(event) => handleTopicChange(event.target.value)}
              placeholder="예: ACID, 트랜잭션, 인덱스"
            />
          </label>
          {trimmedTopic && (
            <p className="topic-feedback" role="status">
              {matchedDoc
                ? `추천 자료: ${matchedDoc.title} (${matchedDoc.topic})`
                : "일치하는 샘플이 없어 현재 선택된 자료를 유지합니다."}
            </p>
          )}
          <div className="document-actions-row">
            <button
              type="button"
              className="document-action"
              onClick={() => {
                setUnsupported("");
                setExtracted(true);
              }}
            >
              샘플 개념 추출 시뮬레이션
            </button>
            <button
              type="button"
              className="document-action secondary"
              onClick={() => {
                if (onOpenWorkspaceMaterials) {
                  onOpenWorkspaceMaterials();
                } else {
                  const query = selectedSubjectId
                    ? `?tab=materials&subject=${encodeURIComponent(selectedSubjectId)}`
                    : "?tab=materials";
                  navigate(`/workspace${query}`);
                }
              }}
            >
              내 강의자료로 학습하기
            </button>
          </div>
          <label className="document-file">
            샘플 영역 파일 확인 (실제 PDF 추출은 위 ‘내 강의자료로 학습하기’ 이용)
            <input
              type="file"
              accept=".pdf,application/pdf"
              onChange={(event) => {
                setUnsupported(event.target.files?.[0]?.name ?? "");
                setExtracted(false);
              }}
            />
          </label>
          {unsupported && (
            <p className="topic-feedback warning" role="status">
              {unsupported}: 이 영역에서는 등록된 샘플 강의자료만 분석 결과를
              시연합니다. 실제 PDF 텍스트 추출과 등록은 ‘내 강의자료로
              학습하기’(`/workspace?tab=materials`)에서 바로 진행할 수 있습니다.
            </p>
          )}
        </div>
        <div className="document-preview">
          <img
            src={document.preview}
            alt={`${document.title} 시연용 미리보기`}
          />
          <small>{document.title} · 샘플 미리보기 화면</small>
        </div>
      </div>
      {extracted && (
        <div className="document-extracted" role="status">
          <strong>사전 등록된 핵심 개념</strong>
          <p>{document.concepts.join(" · ")}</p>
          <button
            type="button"
            onClick={() => {
              onConcept(document.learningConceptId);
              onStart(document.learningConceptId);
            }}
          >
            이 개념으로 학습 미션 시작
          </button>
        </div>
      )}
    </section>
  );
}
