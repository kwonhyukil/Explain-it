import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useAppContext } from "../../appContext";
import { BUNDLED_SAMPLE_PDFS, type BundledSamplePdf } from "../../data/samplePdfs";
import { LocalAIError } from "../../services/LocalAIService";
import { DocumentProcessingError } from "../../services/documentService";
import { workspaceService } from "../../services/workspaceService";
import {
  runPdfStudioUploadPipeline,
  type PdfStudioUploadSource,
  type StudioPipelineProgress,
  type StudioPipelineStage,
} from "../../services/pdfStudioPipeline";
import { Icon } from "../Icon";
import { Badge, Button, ErrorState } from "../UiPrimitives";

const STAGE_ORDER: { key: StudioPipelineStage; label: string }[] = [
  { key: "extract", label: "강의자료 읽기" },
  { key: "save_and_index", label: "핵심 내용 및 검색 근거 준비" },
  { key: "blueprint", label: "AI 학습 콘텐츠 생성" },
  { key: "ready", label: "학습 로드맵 준비 완료" },
];

export function PdfUploadDropzone({
  quickStart = false,
  compact = false,
  onCompleted,
  onAnalyzing,
}: {
  compact?: boolean;
  quickStart?: boolean;
  onCompleted?: (materialId: string) => void;
  onAnalyzing?: (busy: boolean) => void;
}) {
  const { aiMode, refreshWorkspace, setAiMode, start } = useAppContext();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [inputMode, setInputMode] = useState<"pdf" | "text">("pdf");
  const [dragging, setDragging] = useState(false);
  const [textTitle, setTextTitle] = useState("");
  const [textBody, setTextBody] = useState("");
  const [scanFallback, setScanFallback] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [startingKeyword, setStartingKeyword] = useState(false);
  const [keywordError, setKeywordError] = useState("");
  const [running, setRunning] = useState(false);
  const [fileName, setFileName] = useState("");
  const feedbackRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState<StudioPipelineProgress | null>(null);
  const [errorInfo, setErrorInfo] = useState<{
    code: string;
    title: string;
    detail: string;
    suggestion?: string;
    lastSource?: PdfStudioUploadSource;
  } | null>(null);

  useEffect(() => {
    if (running || errorInfo) feedbackRef.current?.scrollIntoView({ block: "center" });
  }, [running, errorInfo]);

  const startPipeline = async (source: PdfStudioUploadSource) => {
    if (running || abortRef.current) return;
    const useGemini = aiMode === "live";
    if (useGemini && !window.confirm(
      "\uac15\uc758\uc790\ub8cc\uc5d0\uc11c \ucd94\ucd9c\ud55c \ud14d\uc2a4\ud2b8\ub97c Google Gemini\uc5d0 \uc804\uc1a1\ud569\ub2c8\ub2e4. \uac1c\uc778\uc815\ubcf4\uac00 \uc5c6\ub294 \uc790\ub8cc\uc778\uc9c0 \ud655\uc778\ud55c \ub4a4 \uacc4\uc18d\ud560\uae4c\uc694?",
    )) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setFileName(source.kind === "pdf_file" ? source.file.name
      : source.kind === "sample_pdf" ? source.sample.fileName : source.title);
    setRunning(true);
    onAnalyzing?.(true);
    setErrorInfo(null);
    setProgress({
      stage: "extract",
      label: "강의자료 분석을 시작하고 있어요",
      detail: "잠시만 기다려 주세요.",
      completedStages: [],
    });

    try {
      const res = await runPdfStudioUploadPipeline({
        source,
        geminiConsent: useGemini ? true : undefined,
        allowLegacyProbe: import.meta.env.VITE_LEGACY_OLLAMA === 'true',
        onProgress: (p) => setProgress(useGemini
          ? { ...p, label: p.label.replace("로컬 AI", "Gemini") }
          : p),
        signal: controller.signal,
      });
      if (res.usedLocalAi) {
        setAiMode("local_ai");
      }
      refreshWorkspace();
      onCompleted?.(res.material.id);
      navigate(`/materials/${encodeURIComponent(res.material.id)}`, {
        state: {
          fallbackNotice: res.fallbackNotice,
          usedLocalAi: res.usedLocalAi,
          reusedExisting: res.reusedExisting,
          geminiMaterialApproved: useGemini && Boolean(res.blueprint),
        },
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setErrorInfo({
          code: "CANCELLED",
          title: "자료 분석을 취소했어요",
          detail: "원할 때 다시 PDF를 올리거나 체험용 제작 자료로 시작할 수 있어요.",
          lastSource: source,
        });
      } else if (err instanceof DocumentProcessingError) {
        setErrorInfo({
          code: err.code,
          title: err.message,
          detail: err.suggestion,
          lastSource: source,
        });
      } else {
        const configuration = err instanceof LocalAIError && (
          /CONFIG|API_KEY|PROJECT|AUTH|MODEL_NOT_FOUND|FORBIDDEN|KEY_MISSING/.test(err.code)
        );
        setErrorInfo({
          code: configuration ? "CONFIG" : "PIPELINE_FAILED",
          title: configuration ? "AI 분석을 시작할 수 없어요" : "강의자료 분석 중 문제가 발생했어요",
          detail: configuration
            ? "Gemini 서버 설정을 운영자에게 확인해 주세요. 별도 체험을 이용할 수 있어요."
            : err instanceof LocalAIError && /[가-힣]/.test(err.message)
              ? err.message
              : "서버 연결과 자료 형식을 확인해 주세요. 다른 자료를 고르거나 필기를 입력할 수 있어요.",
          lastSource: source,
        });
      }
    } finally {
      abortRef.current = null;
      setRunning(false);
      onAnalyzing?.(false);
    }
  };

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    void startPipeline({ kind: "pdf_file", file });
  };

  const handleSamplePick = (sample: BundledSamplePdf) => {
    void startPipeline({ kind: "sample_pdf", sample });
  };

  const handleTextSubmit = () => {
    if (textBody.trim().length < 10) {
      setErrorInfo({
        code: "EMPTY_FILE",
        title: "강의 내용을 10자 이상 입력해 주세요",
        detail: "수업 필기나 교재 핵심 문단을 붙여넣으면 자동으로 개념과 질문을 구성해 드려요.",
      });
      return;
    }
    void startPipeline({
      kind: "text_paste",
      title: textTitle.trim() || "직접 입력한 강의노트",
      text: textBody,
    });
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const startKeywordPractice = async () => {
    const title = keyword.trim();
    if (!title || startingKeyword) return;
    setStartingKeyword(true);
    setKeywordError("");
    try {
      const { subject } = await workspaceService.findOrCreateUserSubjectLocked(
        "키워드 학습", "학습자가 직접 입력한 개념을 설명하고 자기점검하는 공간",
      );
      const concept = await workspaceService.findOrCreateKeywordConceptLocked(subject.id, title);
      refreshWorkspace();
      await start("misconception", concept.id, "free", "deep", undefined, undefined, {
        subjectId: subject.id,
        subjectTitleSnapshot: subject.name,
        conceptTitleSnapshot: concept.title,
        customQuestionText: concept.explainQuestion,
        sessionEvaluationMode: "self_check",
      });
    } catch {
      setKeywordError("키워드 학습을 시작하지 못했어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setStartingKeyword(false);
    }
  };

  // SCREEN 02: Inline real-time 4-stage analysis view (no fake percentages!)
  if (running && progress) {
    return (
      <section
        className="v4-pipeline-card"
        aria-live="polite"
        aria-label="강의자료 AI 분석 진행 상태"
      >
        <div className="studio-file-name" ref={feedbackRef}><Icon name="fileText" size={16} />{fileName}</div>
        <div className="v4-pipeline-head">
          <div className="v4-pipeline-title-row">
            <span className="v36-spinner" aria-hidden="true" />
            <div>
              <span className="eyebrow">실시간 자료 분석</span>
              <h2>{progress.label}</h2>
            </div>
          </div>
          <Button kind="ghost" onClick={handleCancel}>
            분석 취소
          </Button>
        </div>

        <details><summary>처리 정보 보기</summary>
          <p className="v4-pipeline-detail">{progress.detail}</p>

        {(progress.pageCount || progress.chunkCount) && (
          <div className="v4-pipeline-metrics">
            {progress.pageCount && (
              <Badge tone="slate">추출 {progress.pageCount}쪽</Badge>
            )}
            {progress.charCount && (
              <Badge tone="slate">
                {progress.charCount.toLocaleString()}자
              </Badge>
            )}
            {progress.chunkCount && (
              <Badge tone="teal">원문 문단 {progress.chunkCount}개</Badge>
            )}
          </div>
        )}

        </details>
        {progress.warning && (
          <div className="pre-submit-warning" role="status">
            <Icon name="alert" size={16} />
            <span>{progress.warning}</span>
          </div>
        )}

        <ol className="v4-stage-list" aria-label="분석 단계">
          {STAGE_ORDER.map((st, idx) => {
            const done = progress.completedStages.includes(st.key);
            const active = !done && progress.stage === st.key;
            return (
              <li
                key={st.key}
                className={`v4-stage-item ${done ? "done" : active ? "active" : "pending"}`}
              >
                <div className="v4-stage-item-top">
                  <span className="v4-stage-dot" aria-hidden="true">
                    {done ? <Icon name="check" size={13} /> : idx + 1}
                  </span>
                  <span className="v4-stage-state-tag">
                    {done ? "완료" : active ? "진행 중" : "대기"}
                  </span>
                </div>
                <span className="v4-stage-label">{st.label}</span>
              </li>
            );
          })}
        </ol>
      </section>
    );
  }

  return (
    <div className={`v4-upload-studio ${compact ? "compact" : ""}`}>
      {(!quickStart || inputMode === "text") && <div className="v4-upload-mode-bar" role="group" aria-label="강의자료 입력 방식">
        <button
          type="button"
          aria-pressed={inputMode === "pdf"}
          className={`v4-mode-tab ${inputMode === "pdf" ? "active" : ""}`}
          onClick={() => {
            setInputMode("pdf");
            setErrorInfo(null);
          }}
        >
          PDF 업로드
          <small aria-hidden="true">강의안에서 개념 찾기</small>
        </button>
        <button
          type="button"
          aria-pressed={inputMode === "text"}
          className={`v4-mode-tab ${inputMode === "text" ? "active" : ""}`}
          onClick={() => {
            setInputMode("text");
            setErrorInfo(null);
          }}
        >
          {import.meta.env.VITE_LEGACY_OLLAMA === "true" ? "텍스트 직접 붙여넣기" : "필기·키워드"}
          <small aria-hidden="true">내가 정리한 내용으로 연습</small>
        </button>
        <button type="button" className="v4-mode-tab" onClick={() => navigate("/materials")}>
          기존 학습자료
          <small aria-hidden="true">저장한 자료에서 이어가기</small>
        </button>
      </div>}

      {errorInfo && (
        <div ref={feedbackRef}>
        <ErrorState
          title={errorInfo.title}
          detail={errorInfo.detail}
          actions={
            <>
              {errorInfo.code === "IMAGE_SCAN_PDF" && (
                <Button
                  kind="secondary"
                  onClick={() => {
                    if (errorInfo.lastSource?.kind === "pdf_file") {
                      const name = errorInfo.lastSource.file.name.replace(/\.pdf$/i, "");
                      setTextTitle((title) => title || name);
                    }
                    setScanFallback(true);
                    setInputMode("text");
                    setErrorInfo(null);
                  }}
                >
                  필기나 요약으로 학습하기
                </Button>
              )}
              {(errorInfo.code === "CONFIG" || errorInfo.code === "PIPELINE_FAILED") && (
                <Button onClick={() => navigate("/demo")}>별도 체험 시작</Button>
              )}
              {errorInfo.lastSource && errorInfo.code !== "IMAGE_SCAN_PDF" && errorInfo.code !== "CONFIG" && (
                <Button
                  kind="secondary"
                  onClick={() => void startPipeline(errorInfo.lastSource!)}
                >
                  <Icon name="refresh" size={14} /> 다시 시도
                </Button>
              )}
              <Button kind="ghost" onClick={() => setErrorInfo(null)}>
                닫기
              </Button>
            </>
          }
        />
        </div>
      )}

      {inputMode === "pdf" ? (
        <div
          className={`v4-dropzone ${quickStart ? "studio-quick" : ""} ${dragging ? "dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0];
            handleFilePick(file);
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="sr-only"
            aria-label="강의자료 PDF 파일 선택"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              handleFilePick(file);
            }}
          />
          <div className="v4-dropzone-icon" aria-hidden="true">
            <Icon name="upload" size={28} />
          </div>
          <div className="v4-dropzone-copy">
            <strong>{quickStart ? "내 강의자료 PDF" : "수업 강의자료 PDF를 끌어다 놓거나 선택해 주세요"}</strong>
            <p>
              최대 20MB · {aiMode === "live"
                ? "동의 후 추출된 텍스트만 Google Gemini에 전송해요. 개인정보는 제거해 주세요."
                : "이 모드에서는 Gemini로 자료를 전송하지 않습니다."}
            </p>
          </div>
          <Button onClick={() => fileInputRef.current?.click()}>
            <Icon name="upload" size={16} /> PDF 파일 선택하기
          </Button>
        </div>
      ) : (
        <div className="v4-text-dropzone">
          {scanFallback && (
            <p className="v36-subcopy" role="status">
              스캔 이미지는 전송하지 않아요. 아래에 입력한 필기나 요약만 학습 근거로 사용하며, 스캔 원문 인용으로 표시하지 않아요.
            </p>
          )}
          {import.meta.env.VITE_LEGACY_OLLAMA !== "true" && (
            <form className="ws-field" onSubmit={(event) => {
              event.preventDefault();
              void startKeywordPractice();
            }}>
              <label htmlFor="scan-keyword">필기가 없다면 학습할 키워드</label>
              <input id="scan-keyword" value={keyword} maxLength={80}
                onChange={(event) => setKeyword(event.target.value)} placeholder="예: 트랜잭션 원자성" />
              <p>키워드만으로 점수 없이 자기점검해요. 자료나 답변을 외부로 전송하지 않아요.</p>
              {keywordError && <p role="alert">{keywordError}</p>}
              <div><Button type="submit" kind="secondary" disabled={startingKeyword || !keyword.trim()}>키워드로 학습하기</Button></div>
            </form>
          )}
          <p className="v36-subcopy">{aiMode === "live" ? "필기는 동의 후 Gemini로 분석해요. 개인정보는 지워 주세요." : "입력한 필기로 설명을 연습해요."}</p>
          <label className="ws-field">
            <span>자료 제목 (선택)</span>
            <input
              value={textTitle}
              onChange={(e) => setTextTitle(e.target.value)}
              placeholder="예: 운영체제 7주차 — 교착 상태 정리"
            />
          </label>
          <label className="ws-field">
            <span>강의 필기 또는 교재 텍스트</span>
            <textarea
              rows={5}
              value={textBody}
              onChange={(e) => setTextBody(e.target.value)}
              placeholder="공부한 강의 노트나 PDF에서 복사한 본문을 붙여넣어 주세요. (최소 10자 이상)"
            />
          </label>
          <div className="v4-text-actions">
            <small>{textBody.trim().length.toLocaleString()}자 입력됨</small>
            <Button onClick={handleTextSubmit}>
              <Icon name="spark" size={16} /> 개념과 질문 자동 생성하기
            </Button>
          </div>

        </div>
      )}

      {/* 1-Click Bundled Real Sample PDFs (explicitly labeled "체험용 제작 자료") */}
      <div className="v4-sample-strip" aria-label="체험용 제작 샘플 PDF">
        <div className="v4-sample-strip-head">
          <span>
            <Icon name="book" size={14} /> <strong>샘플 강의노트로 시작하기</strong>
          </span>
        </div>
        <div className="v4-sample-grid">
          {BUNDLED_SAMPLE_PDFS.map((sample) => (
            <button
              key={sample.id}
              type="button"
              className="v4-sample-btn"
              onClick={() => handleSamplePick(sample)}
            >
              <div className="v4-sample-btn-top">
                <strong>{sample.title}</strong>
                <Badge tone="violet">{sample.originNotice}</Badge>
              </div>
              <p>{sample.summary}</p>
              <span className="v4-sample-btn-cta">
                {sample.pageCountHint}쪽 PDF로 바로 시작{" "}
                <Icon name="arrow" size={14} />
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
