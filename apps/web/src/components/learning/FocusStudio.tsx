import { Evidence44 } from "./Evidence44";
import "../../styles/learning44.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, ChevronRight, Lightbulb, Send, Sparkles, X } from "lucide-react";
import { useAppContext } from "../../appContext";
import { useAppNavigate } from "../../navigation";
import { hintsFor } from "../../data/catalog";
import { getAttemptSource, getEffectiveEvaluation, isHoldAttempt } from "../../features/evaluationSource";
import { buildHighlightSegments } from "../../features/highlightSegments";
import { correctionPrompt, diagnosticReason, priorityItems, verdictText, verifiedQuote } from "../../services/diagnostic43";
import type { Attempt, Judgment, LearningConcept, LearningSession, Phase, ScenarioStep } from "../../types";
import { phaseName } from "../UiPrimitives";

type Props = {
  session: LearningSession;
  step: ScenarioStep;
  title: string;
  concepts: LearningConcept[];
  supplement?: string;
  draft: string;
  saved: boolean;
  storageError: string;
  sampleUsed: boolean;
  change: (value: string, sample?: boolean) => void;
  submit: () => void;
  exit: () => void;
  transition: { nextPhase: Phase | null; kind: string } | null;
};

function Excerpt({ attempt, judgments }: { attempt: Attempt; judgments: Judgment[] }) {
  const safe = judgments.flatMap(item => {
    const quote = verifiedQuote(attempt.answer, item.highlight);
    return quote && (item.verdict === "MATCH" || item.verdict === "MISCONCEPTION")
      ? [{ ...item, highlight: quote, highlightRange: undefined }] : [];
  });
  return <p className="fs43-original">{buildHighlightSegments(attempt.answer, safe).map(span =>
    span.primaryVerdict ? <mark key={span.start} data-verdict={span.primaryVerdict}
      aria-label={verdictText[span.primaryVerdict] + " · " + span.text}>{span.text}</mark> : span.text
  )}</p>;
}

function Diagnosis({ attempt, title, items, close, revise }: {
  attempt: Attempt; title: string; items: Judgment[]; close: () => void; revise?: () => void;
}) {
  const gaps = priorityItems(items);
  const matches = items.filter(j => j.verdict === "MATCH");
  const sample = getAttemptSource(attempt) === "mock_sample";
  return <div className="fs43-report">
    <header><div><small>{sample ? "체험 예시" : "Gemini"} · 중간 학습 리포트</small>
      <h2 id="fs43-panel-title">{title} 진단</h2></div>
      <button onClick={close} aria-label="상세 진단 닫기"><X /></button></header>
    <section className="fs43-summary">
      <div><small>설명 분석 결과</small><h3>{gaps.length ? "‘" + gaps[0].title + "’부터 다시 살펴볼까요?" : "이번 설명의 평가 항목을 확인하세요."}</h3>
        <p>{sample ? "미리 정한 체험 시나리오의 판정이에요." : "자료와 내 설명을 직접 대조해 보세요. AI 판정에는 오류가 있을 수 있어요."}</p></div>
      <div className="fs43-counts">{(["MATCH","MISSING","MISCONCEPTION","HOLD"] as const).map(key =>
        <div key={key} data-verdict={key}><small>{verdictText[key]}</small><strong>{items.filter(j => j.verdict === key).length}개</strong></div>)}</div>
    </section>
    <section className="fs43-analysis"><h3>내 설명에서 확인한 부분</h3>
      <Excerpt attempt={attempt} judgments={items} />
      <small>초록 밑줄은 이해한 부분, 붉은 밑줄은 오개념이에요. 위치가 분명한 인용만 표시해요.</small>
    </section>
    <div className="fs43-cards">{[...gaps, ...matches, ...items.filter(j => j.verdict === "HOLD")].map(j =>
      <article key={j.criterionId} data-verdict={j.verdict}><small><span aria-hidden="true">{{ MATCH:"✓", MISSING:"＋", MISCONCEPTION:"!", HOLD:"?" }[j.verdict]}</span>{verdictText[j.verdict]}</small>
        <h3>{j.title}</h3><p>{sample ? j.reason : diagnosticReason(j)}</p>
        {gaps.includes(j) && <p className="fs43-prompt">{correctionPrompt(j)}</p>}
        {!!j.evidence?.length && <details><summary>참고한 원문과 근거 보기</summary><Evidence44 items={j.evidence} /></details>}
      </article>)}</div>
    <footer><button onClick={close}>집중 학습으로 돌아가기</button>
      {revise && <button className="fs43-primary" onClick={revise}>부족한 개념 다시 설명하기 <ArrowRight /></button>}</footer>
  </div>;
}

export function FocusStudio({ session, step, title, concepts, supplement, draft, saved, storageError, sampleUsed,
  change, submit, exit, transition }: Props) {
  const { workspace, error, busy, activeRunId, cancelActiveEvaluation, action, aiMode } = useAppContext();
  const navigate = useAppNavigate();
  const latest = session.attempts.at(-1);
  const mock = aiMode === "mock";
  const waiting = session.status === "WAITING_INPUT";
  const transfer = step.phase === "TRANSFER";
  const correcting = waiting && step.phase === "REVISE";
  const hold = session.status === "REVIEW_REQUIRED" || !!latest && isHoldAttempt(latest);
  const previous = transfer && waiting ? session.attempts : session.attempts.slice(0,-1);
  const active = transfer && waiting ? undefined : latest;
  const evaluation = active && getEffectiveEvaluation(active);
  const items = hold ? [] : evaluation?.judgments ?? [];
  const gaps = priorityItems(items);
  const focus = gaps[0];
  const matched = items.filter(j => j.verdict === "MATCH");
  const evidence = items.flatMap(j => j.evidence ?? []);
  const material = workspace.materials.find(m => m.id === session.materialId);
  const [panel, setPanel] = useState<"material" | "hints" | "diagnosis" | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const timeline = useRef<HTMLElement>(null);
  const current = useRef<HTMLElement>(null);
  const [sidebar,setSidebar] = useState(false);
  const close = () => dialog.current?.close();
  useLayoutEffect(() => { if (panel && dialog.current) { dialog.current.showModal(); dialog.current.scrollTop = 0; } }, [panel]);
  useEffect(() => {
    const view = window.visualViewport;
    const resize = () => {
      if (viewport.current && view && view.scale === 1) viewport.current.style.height = view.height + "px";
    };
    resize();
    view?.addEventListener("resize",resize);
    return () => view?.removeEventListener("resize",resize);
  }, []);
  useLayoutEffect(() => {
    const container = timeline.current;
    const focusArea = current.current;
    if (!container || !focusArea) return;
    const reveal = () => {
      if (correcting && focusArea.offsetHeight > container.clientHeight) {
        container.scrollTop = container.scrollHeight;
        return;
      }
      const offset = focusArea.getBoundingClientRect().top - container.getBoundingClientRect().top;
      container.scrollTop += offset - Math.max(16,(container.clientHeight - focusArea.offsetHeight) / 3);
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(container);
    reveal();
    return () => observer.disconnect();
  }, [session.id, session.stepIndex, session.status, session.attempts.length, correcting, session.hintLevel]);
  const advance = () => { close(); void action(session.id,"continue"); };
  const requestHint = () => void action(session.id,"hint");
  const source = mock ? "체험 · 정해진 시나리오" : "Gemini · 외부 AI";
  const refPage = focus?.evidence?.find(e => e.groundingKind === "verbatim_quote");
  const hints = mock && evaluation ? hintsFor(session.conceptId) : [
    focus ? `‘${focus.title}’에 대한 문장을 찾아보세요. 처음 질문에서 어떤 상황을 설명해야 했나요?` : "내 설명을 조건, 작동 원리, 결과로 나눠 생각해 보세요.",
    focus && active && verifiedQuote(active.answer, focus.highlight) ? `‘${verifiedQuote(active.answer, focus.highlight)}’에서 원인과 결과를 구분해 보세요. 이 연결은 ‘${focus.title}’의 역할과 맞나요?` : "어떤 조건이 바뀌면 결론도 달라질까요?",
    refPage ? refPage.locator + "의 조건과 반대 상황을 비교해 보세요." : "실제로 이 원리가 적용되지 않으면 무슨 일이 생길지 한 가지 예로 풀어 보세요.",
  ];
  const materialInfo = <>
    <h3><BookOpen /> 학습자료</h3>
    <p>{material?.title ?? session.materialTitleSnapshot ?? title}</p>
    {material && material.pageCount > 0 && material.sourceType === "pdf_upload" && <small>전체 {material.pageCount}쪽</small>}
    <h3>핵심 개념</h3>
    <ul>{concepts.length ? concepts.map(c => <li key={c.id} aria-current={c.id === session.conceptId ? "step" : undefined}>
      {c.title}<small>{c.id === session.conceptId ? "현재 주제" : c.sourcePages?.length ? c.sourcePages.join(", ") + "쪽" : ""}</small>
    </li>) : <li aria-current="step">{title}<small>현재 주제</small></li>}</ul>
    {evidence.length > 0 && <details><summary>자료 근거 보기</summary><Evidence44 items={evidence} /></details>}
    {supplement && !transfer && <details><summary>일반 전공 지식 보충</summary><p>{supplement}</p><small>개념 사전의 복습 참고 정보예요. 평가에는 사용하지 않아요.</small></details>}
  </>;
  const retryTransfer = transfer && transition?.kind === "RETRY_SAME_STEP";
  const blocked = /운영자|관리자|권한|설정된 Gemini|버전이 달라|일일 사용량/.test(error);
  const requestLabel = transition?.nextPhase === "REVISE" ? "다시 설명하기"
    : retryTransfer ? "같은 응용 문항 다시 풀기" : transition?.nextPhase === "TRANSFER" ? "응용 확인하기" : "결과 확인하기";
  const canHint = correcting && !hold;
  const openHints = () => { setPanel("hints"); if (!session.hintLevel) requestHint(); };
  const stage = transfer ? 3 : correcting || step.phase === "REVISE" ? 2 : waiting ? 0 : 1;
  return <div data-prompt={waiting && !correcting} ref={viewport} className="v42-conversation fs43" data-side={sidebar && !transfer}>
    <header className="v42-conversation-head">
      <button disabled={busy} aria-label="저장하고 나가기" onClick={exit}><ArrowLeft /></button>
      <div className="fs43-title"><small>{source}</small><h1>{title}</h1></div>
      {!hold && <ol className="fs43-path" aria-label="학습 진행">
        {["설명하기", "이해 확인", "다시 설명하기", "응용하기"].map((name,index) =>
          <li key={name} aria-current={stage === index ? "step" : undefined}><span aria-hidden="true">{stage > index && (index !== 2 || session.attempts.some(a => a.phase === "REVISE")) ? <CheckCircle2 /> : index + 1}</span>{name}</li>)}
      </ol>}
      <span className="fs43-phase">{hold ? "판정 보류" : waiting ? phaseName[step.phase] : "설명 진단"}</span>
      <button aria-label="참고 자료" aria-expanded={panel === "material" || (sidebar && !transfer)} onClick={() => !transfer && window.matchMedia("(min-width: 1100px)").matches
        ? setSidebar(!sidebar) : setPanel("material")}><BookOpen /><span>참고 자료</span></button>
    </header>
    <div className="fs43-exchange">
    <section className="v42-timeline" ref={timeline} aria-label="학습 대화" tabIndex={0}>
      {previous.length > 0 && <details key={step.phase} className="fs43-previous">
        <summary>이전 설명과 피드백 · {previous.length}회</summary>
        {previous.map(a => {
          const ev = getEffectiveEvaluation(a);
          return <article key={a.id}><small>{phaseName[a.phase]}</small><p>{a.question}</p><blockquote>{a.answer}</blockquote>
            <p>{ev?.summary ?? "평가 기록 없음"}</p>
            {!!ev && !isHoldAttempt(a) && <Evidence44 items={ev.judgments.flatMap(j => j.evidence ?? [])} />}</article>;
        })}
      </details>}
      {active && <>
        <article className="fs43-bubble"><small>{phaseName[active.phase]}</small><p>{active.question}</p></article>
        <article className="fs43-bubble fs43-me"><small>내 설명 {getAttemptSource(active) === "mock_sample" && "· 체험 예시"}</small>
          <Excerpt attempt={active} judgments={items} /></article>
      </>}
      <article ref={current} className="fs43-bubble fs43-current" aria-live="polite">
        <small><span className="fs43-core" aria-hidden="true"><Sparkles /></span> {hold ? "판정 보류" : waiting && !correcting ? transfer ? "새 상황 적용 연습" : "첫 설명" : mock ? "체험 피드백" : "AI 진단"}</small>
        {hold ? <p>{evaluation?.holdReason ?? "판정을 확정하지 못해 점수나 통과 여부를 표시하지 않아요."}</p> : <>
          {active && evaluation && <>
            {gaps.slice(0,2).map((item,index) => <div className="fs43-gap" key={item.criterionId} data-verdict={item.verdict}>
              {index > 0 ? <details><summary>함께 살펴볼 부분 · {item.title}</summary>
                <p>{mock ? item.reason : diagnosticReason(item)}</p></details> : <>
              <b>{item.verdict === "MISSING" ? "누락" : "오개념"} · {item.title}</b>
              {item.verdict === "MISCONCEPTION" && verifiedQuote(active.answer,item.highlight) &&
                <q>{verifiedQuote(active.answer,item.highlight)}</q>}
              <p>{mock ? item.reason : diagnosticReason(item)}</p></>}</div>)}
            {focus && !transfer && <h2 className="fs43-question"><small>다시 생각해 볼 질문</small>{correctionPrompt(focus)}</h2>}
            {evaluation.passed && <p>{transfer ? "응용 기준을 충족했어요." : "이번 설명이 평가 기준을 충족했어요."}</p>}
            <div className="coach44-tools">
              <button className="fs43-link" onClick={() => setPanel("diagnosis")}>상세 진단 보기 · 원문 확인 <ChevronRight /></button>
              {matched.length > 0 && <p className="fs43-match"><CheckCircle2 /> 이해한 개념 {matched.length}개</p>}
            </div>
          </>}
          {active && !evaluation && <p>직접 쓴 답변은 체험에서 채점하지 않아요. 정해진 순서로 다음 장면을 살펴보세요.</p>}
          {waiting && <>{!(correcting && focus) && <h2>{step.question}</h2>}
            {transfer && <p>앞선 설명과 별도의 기준으로 연습해요.{latest?.phase === "TRANSFER" && " 같은 문항을 다시 풀고 있어요."}</p>}
            {!active && !transfer && <p>기억나는 원리와 이유부터 자신의 언어로 풀어보세요.</p>}</>}
          {session.transferPreparationFailed && !waiting && <p>응용 문항을 준비하지 못해 이번에는 설명 결과만 남겨요.</p>}
        </>}
      </article>
    </section>
    <section className="v42-composer" aria-label="설명 입력">
      {(storageError || error) && <p role="alert">{storageError || (/[가-힣]/.test(error) ? error : "연결을 확인한 뒤 다시 시도해 주세요.")}</p>}
      {waiting && !hold ? <>
        <div className="fs43-writing">
          <label htmlFor="fs-answer">내 말로 설명하기</label>
          <textarea id="fs-answer" placeholder="이해한 내용을 자유롭게 작성해 보세요." disabled={busy} value={draft}
            aria-describedby="fs-guide" onChange={e => change(e.currentTarget.value)}
            onKeyDown={e => {
              if (!e.nativeEvent.isComposing && e.key === "Enter" && (e.ctrlKey || e.metaKey) && !blocked && draft.length <= 4000) {
                e.preventDefault(); submit();
              }
            }} />
          <small id="fs-guide">{saved && !storageError && "자동 저장 · "}{mock ? "직접 입력은 미채점" : "15자 미만은 판정 보류"} · {draft.length.toLocaleString("ko-KR")} / 4,000자</small>
        </div>
        {busy && <span role="status">{mock ? "체험 진행 중" : activeRunId ? "설명 분석 중" : "평가 기준 확인 중"}</span>}
        <div className="fs43-controls">
          {canHint && <button disabled={busy} onClick={openHints}><Lightbulb />힌트 보기{session.hintLevel > 0 && ` (${session.hintLevel}/3)`}</button>}
          {mock && step.sampleAnswer && <button disabled={busy} onClick={() => change(step.sampleAnswer!,true)}>예시 답변 자동 입력</button>}
          {mock && sampleUsed && <button disabled={busy} onClick={() => change("",false)}>예시 지우기</button>}
          {busy && activeRunId && <button onClick={() => void cancelActiveEvaluation()}>평가 취소</button>}
          {!mock && error && !busy && <button onClick={async () => {
            await action(session.id,"pause",draft,session.selfScore);
            navigate("/demo");
          }}>별도 체험 시작</button>}
          {blocked && <button onClick={exit}>저장하고 나가기</button>}
          {!blocked && <button className="fs43-primary" disabled={busy || !draft.trim() || draft.length > 4000} onClick={submit}>
            {error ? "다시 시도" : "설명 제출하기"} <Send /></button>}
        </div>
      </> : <div className="v36-submit-footer fs43-controls">
        {hold || !transition ? <button className="fs43-primary" onClick={() => navigate("/history")}>학습 기록 보기</button>
          : <button className="fs43-primary" disabled={busy} onClick={advance}>{requestLabel} <ArrowRight /></button>}
      </div>}
    </section>
    </div>
    {sidebar && !transfer && <aside className="fs43-side">{materialInfo}</aside>}
    <dialog ref={dialog} aria-labelledby="fs43-panel-title" className={panel === "diagnosis" ? "fs43-detail" : "fs43-sheet"} onClose={() => setPanel(null)}>
      {panel === "diagnosis" && active ? <Diagnosis title={title} attempt={active} items={items} close={close}
        revise={!waiting && transition?.nextPhase === "REVISE" ? advance : undefined} /> :
        <div className="fs43-reference">
          <header><h2 id="fs43-panel-title">{panel === "hints" ? "생각을 돕는 힌트" : "참고 자료"}</h2><button aria-label={panel === "hints" ? "힌트 닫기" : "참고 자료 닫기"} onClick={close}><X /></button></header>
          {panel === "material" && materialInfo}
          {canHint && panel === "hints" && <section aria-label="단계별 힌트">
            <div className="fs43-level" role="status">
              <strong>힌트 {session.hintLevel} / 3</strong>
              <span className="fs43-steps" aria-hidden="true">{[1,2,3].map(n => <i key={n} data-revealed={session.hintLevel >= n} />)}</span>
              <span>{3-session.hintLevel}개 남음</span>
            </div>
            {hints.slice(0,session.hintLevel).map((text,i) => <details className="fs43-hint" key={i} open={i === session.hintLevel - 1}>
              <summary>{["1단계 · 생각의 방향","2단계 · 핵심 개념 연결","3단계 · 구체적인 단서"][i]}</summary>
              <p>{text}</p>{i === 2 && refPage && <Evidence44 items={[refPage]} />}
            </details>)}
            {session.hintLevel < 3 && <button disabled={busy} onClick={requestHint}>{session.hintLevel ? "다음 힌트 보기" : "첫 힌트 보기"}</button>}
          </section>}
          <footer><button className="fs43-primary" onClick={close}>닫고 설명 계속하기</button></footer>
        </div>}
    </dialog>
  </div>;
}
