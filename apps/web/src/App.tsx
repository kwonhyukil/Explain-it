import { lazy, Suspense, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
const Charts = lazy(() => import("./components/Charts"));
import { Icon } from "./components/Icon";
import { DocumentStart } from "./features/documents/DocumentStart";
import { SituationDiagram } from "./features/transfer/SituationDiagram";
import { BeforeAfter } from "./features/correction/BeforeAfter";
import { rubrics } from "./data/rubrics";
import {
  concepts,
  getConcept,
  getScenario,
  hintsFor,
  scenarios,
} from "./data/catalog";
import { gapData, progressFor, summaryMetrics } from "./features/analytics";
import { navigate, usePath } from "./navigation";
import { currentStep } from "./scenarioEngine";
import { mockService } from "./services/mockService";
import { createLearningService, type AiMode } from "./services/learningService";
import InstructorDashboard from "./pages/InstructorDashboard";
import type {
  Attempt,
  DemoState,
  LearningSession,
  Phase,
  ScenarioId,
  Verdict,
} from "./types";

const verdictName: Record<Verdict, string> = {
  MATCH: "일치",
  MISSING: "누락",
  MISCONCEPTION: "오개념",
  HOLD: "판정 보류",
};
const phaseName: Record<Phase, string> = {
  EXPLAIN: "자기설명",
  REVISE: "자기 교정",
  TRANSFER: "응용 검증",
};
const statusName: Record<LearningSession["status"], string> = {
  WAITING_INPUT: "답변 작성 중",
  SHOWING_RESULT: "진단 확인",
  REVIEW_REQUIRED: "판정 보류",
  COMPLETED: "학습 완료",
  PAUSED: "중단됨",
};
const learningStatusName: Record<NonNullable<LearningSession["learningStatus"]>, string> = {
  NOT_STARTED: "미검증",
  NEEDS_CORRECTION: "교정 필요",
  EXPLANATION_PASSED: "독립 설명 통과",
  REVISION_PASSED: "재설명 통과",
  TRANSFER_PASSED: "응용 검증 통과",
  REVIEW_REQUIRED: "판정 보류",
};
const formatDate = (s: string) =>
  new Intl.DateTimeFormat("ko-KR", {
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(s));

function Label() {
  return (
    <span className="demo-label">
      <Icon name="spark" size={13} /> DEMO DATA <span>가상 시뮬레이션</span>
    </span>
  );
}
function Badge({
  children,
  tone = "violet",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
function Button({
  children,
  onClick,
  kind = "primary",
  disabled = false,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  kind?: "primary" | "secondary" | "ghost" | "danger";
  disabled?: boolean;
}) {
  return (
    <button className={`btn btn-${kind}`} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}
function Heading({
  eyebrow,
  title,
  detail,
  action,
}: {
  eyebrow: string;
  title: string;
  detail?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        {detail && <p>{detail}</p>}
      </div>
      {action}
    </div>
  );
}
function Empty({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <span>
        <Icon name="layers" size={26} />
      </span>
      <h3>{title}</h3>
      <p>{detail}</p>
      {action}
    </div>
  );
}
const links = [
  { href: "/", name: "대시보드", icon: "grid" as const },
  { href: "/learn", name: "학습 시작", icon: "book" as const },
  { href: "/history", name: "학습 기록", icon: "history" as const },
  { href: "/analytics", name: "학습 분석", icon: "chart" as const },
  { href: "/demo", name: "데모 시나리오", icon: "spark" as const },
  { href: "/instructor", name: "교수자 리포트", icon: "chart" as const },
];

function Shell({
  path,
  state,
  children,
  aiMode,
  setAiMode,
}: {
  path: string;
  state: DemoState;
  children: React.ReactNode;
  aiMode: AiMode;
  setAiMode: (mode: AiMode) => void;
}) {
  const [open, setOpen] = useState(false);
  const active = state.sessions.find((s) => s.id === state.activeSessionId);
  return (
    <div className="shell">
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <button
          className="brand"
          onClick={() => {
            navigate("/");
            setOpen(false);
          }}
        >
          <span className="brand-icon">
            e<span>.</span>
          </span>
          <span>
            <strong>
              explain<span>it.</span>
            </strong>
            <small>KNOWLEDGE LAB</small>
          </span>
        </button>
        <div className="workspace-label">
          WORKSPACE <span>01</span>
        </div>
        <nav aria-label="주 메뉴">
          {links.map((l) => (
            <button
              key={l.href}
              className={`nav-link ${path === l.href ? "active" : ""}`}
              onClick={() => {
                navigate(l.href);
                setOpen(false);
              }}
            >
              <Icon name={l.icon} size={19} />
              {l.name}
              {l.href === "/demo" && <b>8</b>}
            </button>
          ))}
        </nav>
        <div className="sidebar-fill" />
        <div className="sidebar-message">
          <span>
            <Icon name="spark" size={18} />
          </span>
          <strong>
            설명할 수 있을 때,
            <br />
            진짜 내 것이 됩니다.
          </strong>
          <p>내 생각을 꺼내고, 근거를 확인하고, 새로운 문제에 적용해 보세요.</p>
        </div>
        <div className="profile">
          <span>DE</span>
          <div>
            <strong>Demo learner</strong>
            <small>시연용 로컬 프로필</small>
          </div>
        </div>
      </aside>
      {open && (
        <button
          className="mobile-scrim"
          onClick={() => setOpen(false)}
          aria-label="메뉴 닫기"
        />
      )}
      <div className="main-area">
        <header className="topbar">
          <div>
            <button
              className="mobile-menu"
              onClick={() => setOpen(true)}
              aria-label="메뉴 열기"
            >
              <Icon name="menu" />
            </button>
            Knowledge Lab <Icon name="chevron" size={14} />{" "}
            <strong>
              {links.find((l) => l.href === path)?.name ?? "학습 스튜디오"}
            </strong>
          </div>
          <div>
            <div className="mode-switch" role="group" aria-label="AI 평가 모드">
              <button type="button" className={aiMode === "mock" ? "selected" : ""} aria-pressed={aiMode === "mock"} onClick={() => setAiMode("mock")}>Mock</button>
              <button type="button" className={aiMode === "live" ? "selected" : ""} aria-pressed={aiMode === "live"} onClick={() => setAiMode("live")}>Live AI</button>
            </div>
            <button className="view-switch" onClick={() => navigate(path === "/instructor" ? "/" : "/instructor")}>{path === "/instructor" ? "학생 모드" : "교수자 리포트"}</button>
            <Label />
            {active && (
              <button
                className="continue-link"
                onClick={() => navigate(`/session/${active.id}`)}
              >
                <i /> 이어서 학습 <Icon name="arrow" size={14} />
              </button>
            )}
            <span className="top-avatar">DE</span>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

function Dashboard({
  state,
  start,
}: {
  state: DemoState;
  start: (id: ScenarioId) => void;
}) {
  const metrics = summaryMetrics(state.sessions);
  const progress = progressFor(state.sessions);
  const active = state.sessions.find((s) => s.id === state.activeSessionId);
  return (
    <>
      <Heading
        eyebrow="YOUR LEARNING SPACE"
        title="안녕하세요, 오늘도 한 걸음 더."
        detail="전공 지식을 직접 설명하고, 근거로 확인하며, 새로운 상황에 적용해 보세요."
        action={<Label />}
      />
      <section className="hero">
        <div className="hero-copy">
          <Badge tone="light">✦ 오늘의 추천 학습</Badge>
          <h2>
            아는 것과 설명할 수 있는 것의
            <br />
            <em>차이를 발견해 보세요.</em>
          </h2>
          <p>
            시나리오 기반 진단으로 이어지는 3단계 학습 여정. 내 생각을 문장으로
            만들어 보세요.
          </p>
          <Button
            onClick={() =>
              active
                ? navigate(`/session/${active.id}`)
                : start("misconception")
            }
          >
            {active ? "이어서 학습하기" : "학습 시작하기"}{" "}
            <Icon name="arrow" size={17} />
          </Button>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orbit a" />
          <div className="orbit b" />
          <span className="planet one">
            <Icon name="book" />
          </span>
          <span className="planet two">
            <Icon name="spark" />
          </span>
          <span className="planet three">
            <Icon name="target" />
          </span>
          <div className="hero-core">
            explain<strong>it.</strong>
          </div>
          <div className="hero-note">
            <Icon name="check" size={16} /> 생각이 명확해지는 순간
          </div>
        </div>
      </section>
      <div className="section-heading">
        <div>
          <span className="eyebrow">OVERVIEW</span>
          <h2>나의 학습 현황</h2>
        </div>
        <button className="text-link" onClick={() => navigate("/analytics")}>
          분석 자세히 보기 <Icon name="arrow" size={15} />
        </button>
      </div>
      <div className="metrics">
        {[
          [
            "layers",
            String(concepts.length).padStart(2, "0"),
            "학습 개념",
            "데모 개념 카드",
            "violet",
          ],
          [
            "check",
            String(metrics.completed).padStart(2, "0"),
            "완료한 여정",
            "로컬 기록 기준",
            "teal",
          ],
          [
            "target",
            metrics.avg === null ? "—" : `${metrics.avg}%`,
            "최초 설명 평균",
            "시연 fixture · 보류 제외",
            "blue",
          ],
          [
            "clock",
            String(metrics.active).padStart(2, "0"),
            "진행 중 세션",
            "중단 포함",
            "amber",
          ],
        ].map(([icon, value, name, note, tone]) => (
          <div className="metric" key={name}>
            <span className={`metric-icon ${tone}`}>
              <Icon
                name={icon as Parameters<typeof Icon>[0]["name"]}
                size={20}
              />
            </span>
            <strong>{value}</strong>
            <span>{name}</span>
            <small>{note}</small>
          </div>
        ))}
      </div>
      <div className="dashboard-grid">
        <section className="surface">
          <div className="surface-head">
            <div>
              <span className="eyebrow">LEARNING PATH</span>
              <h2>핵심 개념 살펴보기</h2>
            </div>
            <button
              className="round-link"
              onClick={() => navigate("/learn")}
              aria-label="개념 모두 보기"
            >
              <Icon name="arrow" />
            </button>
          </div>
          {concepts.slice(0, 3).map((c) => {
            const p = progress.find((v) => v.conceptId === c.id)!;
            return (
              <button
                className="concept-row"
                key={c.id}
                onClick={() => navigate("/learn")}
              >
                <span className={`concept-icon ${c.accent}`}>{c.code}</span>
                <span>
                  <strong>{c.title}</strong>
                  <small>{c.course} · {p.status} · {p.source === "sample" ? "샘플 이력" : p.source === "experience" ? "체험 기록" : "기록 없음"}</small>
                </span>
                <b>{p.mastery === null ? "미검증" : `최초 ${p.mastery}%`}</b>
                <Icon name="chevron" size={16} />
              </button>
            );
          })}
          <button className="surface-footer" onClick={() => navigate("/learn")}>
            전체 개념 보기 <Icon name="arrow" size={15} />
          </button>
        </section>
        <section className="surface">
          <div className="surface-head">
            <div>
              <span className="eyebrow">INSIGHT PREVIEW</span>
              <h2>최초 독립 설명 점수</h2>
            </div>
            <Badge tone="slate">시연 fixture · 미학습 제외</Badge>
          </div>
          <div className="chart">
            <Suspense fallback={<div className="chart-empty">차트 준비 중</div>}><Charts kind="overview" data={progress.map(p => ({ name: getConcept(p.conceptId).title.split(" ")[0], value: p.mastery }))} /></Suspense>
          </div>
          <p className="chart-note">
            최초 독립 설명의 시연 fixture 점수만 표시합니다. 미학습 개념은 미검증입니다.
          </p>
        </section>
      </div>
      <div className="section-heading">
        <div>
          <span className="eyebrow">RECENT ACTIVITY</span>
          <h2>최근 학습 기록</h2>
        </div>
        <button className="text-link" onClick={() => navigate("/history")}>
          전체 기록 <Icon name="arrow" size={15} />
        </button>
      </div>
      {state.sessions.length ? (
        <div className="activity">
          {state.sessions.slice(0, 3).map((s) => (
            <button key={s.id} onClick={() => navigate(`/session/${s.id}`)}>
              <span className="activity-symbol">
                <Icon name="book" />
              </span>
              <span>
                <strong>{getConcept(s.conceptId).title}</strong>
                <small>
                  {getScenario(s.scenarioId).title} · {formatDate(s.updatedAt)}
                </small>
              </span>
              <Badge
                tone={
                  s.status === "COMPLETED"
                    ? "green"
                    : s.status === "REVIEW_REQUIRED"
                      ? "slate"
                      : "amber"
                }
              >
                {statusName[s.status]}
              </Badge>
              <Icon name="chevron" size={17} />
            </button>
          ))}
        </div>
      ) : (
        <Empty
          title="아직 학습 기록이 없습니다"
          detail="첫 번째 시나리오를 시작하면 여기에 학습 여정이 쌓입니다."
          action={
            <Button onClick={() => navigate("/learn")}>
              개념 선택하기 <Icon name="arrow" size={16} />
            </Button>
          }
        />
      )}
    </>
  );
}

function Learn({
  state,
  chooseScenario,
  chooseConcept,
  start,
}: {
  state: DemoState;
  chooseScenario: (id: ScenarioId) => void;
  chooseConcept: (id: string) => void;
  start: (id: ScenarioId, conceptId?: string, mode?: "guided" | "free") => void;
}) {
  const [mode, setMode] = useState<"guided" | "free">("guided");
  return (
    <>
      <Heading
        eyebrow="LEARNING STUDIO"
        title="무엇을 설명해 볼까요?"
        detail="전공 개념과 시연 흐름을 선택하세요. 실제 AI 평가는 수행되지 않습니다."
        action={<Label />}
      />
      <DocumentStart onConcept={chooseConcept} onStart={(conceptId) => start(conceptId === "acid" ? "misconception" : "weak_concept", conceptId, mode)} />
      <div className="mode-picker" role="group" aria-label="체험 모드"><button type="button" aria-pressed={mode === "guided"} onClick={() => setMode("guided")}>Guided Demo · 예시 답변과 고정 진단</button><button type="button" aria-pressed={mode === "free"} onClick={() => setMode("free")}>Free Experience · 자유 입력과 샘플 진단</button></div>
      <div className="learn-layout">
        <div>
          <div className="section-heading tight">
            <div>
              <span className="eyebrow">01 · SUBJECT</span>
              <h2>학습 개념 선택</h2>
            </div>
          </div>
          <div className="concept-grid">
            {concepts.map((c) => (
              <button
                className={`concept-card ${state.selectedConceptId === c.id ? "selected" : ""}`}
                key={c.id}
                onClick={() => chooseConcept(c.id)}
                aria-pressed={state.selectedConceptId === c.id}
              >
                <span className={`concept-icon ${c.accent}`}>{c.code}</span>
                <Badge tone="slate">{c.course}</Badge>
                <strong>{c.title}</strong>
                <p>{c.description}</p>
                <span>
                  개념 선택 <Icon name="arrow" size={15} />
                </span>
              </button>
            ))}
          </div>
          <div className="section-heading tight">
            <div>
              <span className="eyebrow">02 · SCENARIO</span>
              <h2>데모 시나리오 선택</h2>
            </div>
            <small>결과는 선택한 시나리오에 따라 고정됩니다</small>
          </div>
          <div className="scenario-grid">
            {scenarios.map((s) => (
              <button
                className={`scenario-card ${state.selectedScenarioId === s.id ? "selected" : ""}`}
                key={s.id}
                onClick={() => chooseScenario(s.id)}
                aria-pressed={state.selectedScenarioId === s.id}
              >
                <span className="scenario-top">
                  <span>
                    <Icon
                      name={
                        s.id === "hold"
                          ? "shield"
                          : s.id.includes("analysis") || s.id === "weak_concept"
                            ? "chart"
                            : "spark"
                      }
                      size={18}
                    />
                  </span>
                  <Badge
                    tone={
                      s.tag === "보류"
                        ? "slate"
                        : s.tag === "교정"
                          ? "amber"
                          : "violet"
                    }
                  >
                    {s.tag}
                  </Badge>
                </span>
                <strong>{s.title}</strong>
                <small>{s.description}</small>
                <i />
              </button>
            ))}
          </div>
        </div>
        <aside className="start-card">
          <span className="eyebrow">YOUR SELECTION</span>
          <h2>학습 여정 미리보기</h2>
          <div className="selection">
            <b>01</b>
            <span>
              <small>선택한 개념</small>
              <strong>{getConcept(state.selectedConceptId).title}</strong>
            </span>
          </div>
          <div className="selection">
            <b>02</b>
            <span>
              <small>시뮬레이션 흐름</small>
              <strong>{getScenario(state.selectedScenarioId).title}</strong>
            </span>
          </div>
          <div className="journey">
            <span>① 자기설명</span>
            <span>② 근거 진단</span>
            <span>③ 교정·응용</span>
          </div>
          <Button
            onClick={() =>
              start(state.selectedScenarioId, state.selectedConceptId, mode)
            }
          >
            이 여정 시작하기 <Icon name="arrow" size={17} />
          </Button>
          <p>
            <Icon name="info" size={15} /> 모든 결과는 시연용 가상 데이터입니다.
          </p>
        </aside>
      </div>
    </>
  );
}

function EvaluationView({ attempt, before, revisionCount = 1 }: { attempt: Attempt; before?: Attempt; revisionCount?: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const e = attempt.evaluation;
  const live = e.origin === "live";
  const counts = { MATCH: 0, MISSING: 0, MISCONCEPTION: 0, HOLD: 0 };
  e.judgments.forEach((j) => counts[j.verdict]++);
  const mood = e.passed === null ? "hold" : e.passed ? "pass" : "revise";
  const gap = e.total === null || attempt.selfScore === null ? null : attempt.selfScore - e.total * 10;
  return (
    <div className="evaluation">
      <div className={`result-banner ${mood}`}>
        <span className="result-icon">
          <Icon
            name={
              mood === "pass" ? "check" : mood === "hold" ? "info" : "alert"
            }
            size={27}
          />
        </span>
        <div>
          <small>{live ? "Live AI가 내 답변에서 추출한 후보 · 시연용 근거 카드 기준" : "사전 등록된 예시 답변의 시연 진단 · 내 입력의 평가가 아닙니다"}</small>
          <h2>
            {mood === "pass"
              ? "설명이 명확해졌어요"
              : mood === "hold"
                ? "판정을 보류합니다"
                : "다시 설명해 볼까요?"}
          </h2>
          <p>{e.summary}</p>
          {e.decision === "HOLD" && <p role="alert">근거 부족/충돌로 판정이 보류되었습니다. {e.holdReason}</p>}
        </div>
        <div className="result-number">
          <strong>
            {e.total === null ? "—" : e.total}
            <small>{e.total === null ? "" : "/10"}</small>
          </strong>
          <span>{e.total === null ? "점수 보류" : "시뮬레이션 점수"}</span>
        </div>
      </div>
      <div className="result-counts">
        {(["MATCH", "MISSING", "MISCONCEPTION", "HOLD"] as Verdict[]).map(
          (v) => (
            <div key={v}>
              <strong>{counts[v]}</strong>
              <span>{verdictName[v]}</span>
            </div>
          ),
        )}
      </div>
      <section className="surface">
        <div className="surface-head">
          <div>
            <span className="eyebrow">RUBRIC ANALYSIS</span>
            <h2>항목별 진단</h2>
          </div>
          <Badge tone="slate">{e.rubricVersion}</Badge>
        </div>
        <div className="judgments">
          {e.judgments.map((j, index) => (
            <div className="judgment" key={j.code}>
              <button
                onClick={() => setOpen(open === j.code ? null : j.code)}
                aria-expanded={open === j.code}
              >
                <span className="judgment-index">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="judgment-name">
                  <strong>{j.title}</strong>
                  <small>
                    {j.code} · {j.reason}
                  </small>
                  {j.evidence.length > 0 && <small className="citation-badge">[근거: {j.evidence[0].source} {j.evidence[0].locator}]</small>}
                </span>
                <span className={`verdict ${j.verdict.toLowerCase()}`}>
                  <Icon
                    name={
                      j.verdict === "MATCH"
                        ? "check"
                        : j.verdict === "HOLD"
                          ? "info"
                          : "alert"
                    }
                    size={14}
                  />
                  {verdictName[j.verdict]}
                </span>
                <b>{j.score === null ? "—" : `${j.score}/2`}</b>
                <Icon
                  name="chevron"
                  size={16}
                  className={open === j.code ? "rotated" : ""}
                />
              </button>
              {open === j.code && (
                <div className="evidence">
                  <p>{j.reason}</p>
                  {j.evidence.length ? (
                    j.evidence.map((source) => (
                      <blockquote key={source.id}>
                        <small>
                          <Icon name="book" size={14} /> {source.source} ·{" "}
                          {source.locator}
                        </small>
                        <span>“{source.quote}”</span>
                        {source.sourceUrl ? <a href={source.sourceUrl} target="_blank" rel="noreferrer">출처 URL</a> : <small>출처 URL: 없음 · 로컬 가상 근거</small>}
                        <em>
                          {source.kind === "verified" ? "확인된 자료" : "데모용 근거 예시"} · 의미적 타당성은 실제 검증되지 않았습니다.
                        </em>
                      </blockquote>
                    ))
                  ) : (
                    <div className="no-evidence">
                      <Icon name="info" size={15} /> 충분한 근거가 없어 판정을
                      보류했습니다.
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
        <p className="rubric-foot">
          <Icon name="shield" size={16} /> MATCH=2, MISSING=0/1,
          MISCONCEPTION=0, HOLD=점수 없음. HOLD가 있으면 총점과 통과 여부를
          보류합니다.
        </p>
      </section>
      <div className="comparison">
        <section className="surface">
          <div className="surface-head">
            <div>
              <span className="eyebrow">YOUR EXPLANATION</span>
              <h2>{live ? "진단 대상 내 답변" : "진단 대상 예시 답변"}</h2>
            </div>
            <Badge tone={attempt.assisted ? "amber" : "slate"}>
              {attempt.assisted ? "힌트 사용" : "도움 없이 작성"}
            </Badge>
          </div>
          <p className="answer-copy">{(() => {
            const source = attempt.evaluatedAnswer || attempt.answer;
            const marked = e.judgments.filter(j => j.highlightRange).sort((a, b) => a.highlightRange!.start - b.highlightRange!.start);
            if (!marked.length) return source;
            let cursor = 0;
            return <>{marked.map(j => {
              const range = j.highlightRange!;
              if (range.start < cursor) return null;
              const before = source.slice(cursor, range.start);
              cursor = range.end;
              return <span key={j.code}>{before}<button type="button" className={`sentence-highlight ${j.verdict.toLowerCase()}`} onClick={() => setOpen(j.code)} aria-label={`${j.title} 근거 보기`}>{source.slice(range.start, range.end)}</button></span>;
            })}{source.slice(cursor)}</>;
          })()}</p>
          {e.judgments.filter(j => j.verdict === "MISSING").map(j => <div className="missing-note" key={j.code}>누락 · {j.title}: {j.reason}</div>)}
          {!attempt.isSampleAnswer && <div className="caution">내가 작성한 답변은 이 진단의 대상이 아닙니다. 아래에 별도로 보존됩니다.</div>}
          {!attempt.isSampleAnswer && <details><summary>내가 작성한 답변 보기</summary><p className="answer-copy">{attempt.answer}</p></details>}
          <small className="keyword-note">{live ? "Live AI 후보의 근거 ID와 형식만 검증했습니다. 근거의 의미적 타당성은 검증되지 않았습니다." : "문장 강조는 시연 예시 답변의 고정 판정과 연결됩니다. 자유 입력은 분석하지 않습니다."}</small>
        </section>
        <section className="surface">
          <div className="surface-head">
            <div>
              <span className="eyebrow">SELF ASSESSMENT</span>
              <h2>생각과 진단의 차이</h2>
            </div>
          </div>
          <div className="gap-values">
            <span>
              <small>예상한 이해도</small>
              <strong>{attempt.selfScore === null ? "미입력" : `${attempt.selfScore}%`}</strong>
            </span>
            <span>
              <small>시뮬레이션 점수</small>
              <strong>{e.total === null ? "보류" : `${e.total * 10}%`}</strong>
            </span>
          </div>
          <div className="gap-note">
            {gap === null
              ? "판정 보류 또는 자기평가 미입력으로 격차를 계산하지 않습니다."
              : gap === 0
                ? "예상과 시뮬레이션 점수가 같습니다."
                : gap > 0
                  ? `예상보다 ${gap}%p 낮았습니다. 근거를 다시 살펴보세요.`
                  : `예상보다 ${Math.abs(gap)}%p 높았습니다.`}
          </div>
        </section>
      </div>
      {before && attempt.phase === "REVISE" && <BeforeAfter before={before} after={attempt} revisionCount={revisionCount} />}
    </div>
  );
}

function Session({
  session,
  action,
  aiMode,
  busy,
}: {
  session: LearningSession;
  aiMode: AiMode;
  action: (kind: string, answer?: string, score?: number | null) => Promise<void>;
  busy: boolean;
}) {
  const scenario = getScenario(session.scenarioId);
  const step = currentStep(session);
  const attempt = session.attempts.find(
    (a) => a.stepIndex === session.stepIndex,
  );
  const [draft, setDraft] = useState(session.draft);
  const [score, setScore] = useState(session.selfScore);
  const [storageError, setStorageError] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  useEffect(() => {
    setDraft(session.draft);
    setScore(session.selfScore);
  }, [session.id, session.stepIndex]);
  const saveInput = (answer: string, self: number | null) => {
    setSavedNotice("");
    void mockService.saveDraft(session.id, answer, self).then(() => { setStorageError(""); setSavedNotice("답변 초안이 이 브라우저에 저장되었습니다."); }, () => setStorageError("브라우저 저장에 실패했습니다. 저장 공간과 브라우저 설정을 확인해 주세요."));
  };
  const stepNo =
    step?.phase === "EXPLAIN" ? 0 : step?.phase === "REVISE" ? 1 : 2;
  return (
    <>
      <div className="session-toolbar">
        <button className="back-link" onClick={() => navigate("/learn")}>
          <Icon name="arrow" size={16} /> 학습 선택으로
        </button>
        <div>
          <Label />
          {session.status !== "COMPLETED" &&
            session.status !== "REVIEW_REQUIRED" && (
              <Button
                kind="ghost"
                onClick={() =>
                  action(
                    session.status === "PAUSED" ? "resume" : "pause",
                    draft,
                    score,
                  )
                }
              >
                <Icon
                  name={session.status === "PAUSED" ? "play" : "pause"}
                  size={16}
                />{" "}
                {session.status === "PAUSED" ? "학습 재개" : "중단하고 저장"}
              </Button>
            )}
        </div>
      </div>
      <Heading
        eyebrow={`${getConcept(session.conceptId).course} / ${scenario.title}`}
        title={getConcept(session.conceptId).title}
        detail={scenario.description}
        action={
          <Badge
            tone={
              session.status === "COMPLETED"
                ? "green"
                : session.status === "REVIEW_REQUIRED"
                  ? "slate"
                  : "violet"
            }
          >
            {statusName[session.status]} · {learningStatusName[session.learningStatus ?? "NOT_STARTED"]}
          </Badge>
        }
      />
      {storageError && <div className="global-error" role="alert">{storageError}</div>}
      <div className="stepper">
        {(["EXPLAIN", "REVISE", "TRANSFER"] as Phase[]).map((phase, index) => (
          <div
            key={phase}
            className={index === stepNo ? "current" : session.attempts.some(a => a.phase === phase) ? "done" : "skipped"}
          >
            <span>
              {session.attempts.some(a => a.phase === phase) ? <Icon name="check" size={15} /> : index + 1}
            </span>
            <strong>{phaseName[phase]}{index < stepNo && !session.attempts.some(a => a.phase === phase) ? " · 건너뜀" : ""}</strong>
          </div>
        ))}
      </div>
      {session.status === "PAUSED" ? (
        <div className="status-screen">
          <span>
            <Icon name="pause" size={30} />
          </span>
          <h2>여기까지 저장했어요</h2>
          <p>작성한 답변과 학습 단계가 이 브라우저에 보관되었습니다.</p>
          <Button onClick={() => action("resume")}>
            <Icon name="play" size={16} /> 이어서 학습하기
          </Button>
        </div>
      ) : session.status === "COMPLETED" ? (
        <div className="status-screen">
          <span>
            <Icon name="check" size={32} />
          </span>
          <h2>학습 여정을 완료했어요</h2>
          <p>아래에서 이전 답변과 근거를 다시 확인할 수 있어요.</p>
          <Button onClick={() => navigate("/analytics")}>
            학습 분석 보기 <Icon name="arrow" size={16} />
          </Button>
          <div className="completed-attempts">
            {session.attempts.map((a, index) => (
              <details key={a.id}>
                <summary>
                  {index + 1}. {phaseName[a.phase]} ·{" "}
                  {a.evaluation.total === null
                    ? "판정 보류"
                    : `${a.evaluation.total}/10`}
                </summary>
                <EvaluationView attempt={a} before={session.attempts.find(item => item.phase === "EXPLAIN")} revisionCount={session.attempts.filter(item => item.phase === "REVISE").length} />
              </details>
            ))}
          </div>
        </div>
      ) : (
        <div className="session-grid">
          <div>
            {session.status === "WAITING_INPUT" && step && (
              <>
                <section className="question">
                  <div>
                    <span>
                      QUESTION {String(session.stepIndex + 1).padStart(2, "0")}
                    </span>
                    <Badge tone={step.phase === "TRANSFER" ? "teal" : "violet"}>
                      {phaseName[step.phase]}
                    </Badge>
                  </div>
                  <h2>{step.question}</h2>
                  <SituationDiagram question={step.question} />
                  <p>
                    <Icon name="shield" size={16} /> 정답 예시는 먼저 공개되지
                    않습니다. 자신의 말로 설명해 보세요.
                  </p>
                </section>
                <section className="surface editor">
                  <div className="surface-head">
                    <div>
                      <span className="eyebrow">YOUR THINKING</span>
                      <h2>나의 설명</h2>
                    </div>
                    <small>{draft.length}자</small>
                  </div>
                  <label className="sr-only" htmlFor="answer">
                    나의 설명
                  </label>
                  <textarea
                    id="answer"
                    value={draft}
                    onChange={(e) => { setDraft(e.target.value); saveInput(e.target.value, score); }}
                    rows={9}
                    placeholder="이 개념을 친구에게 설명하듯 자유롭게 작성해 보세요. 핵심 원리와 이유를 함께 적으면 좋아요."
                  />
                  <p>
                    <Icon name="info" size={15} /> 답변은 브라우저에만
                    저장됩니다. 진단은 별도 예시 답변에만 연결됩니다.
                  </p>
                  <Button kind="ghost" onClick={() => saveInput(draft, score)}>답변 초안 저장</Button>
                  {savedNotice && <small role="status">{savedNotice}</small>}
                  {session.mode !== "free" && <Button kind="secondary" onClick={() => { setDraft(step.sampleAnswer ?? ""); saveInput(step.sampleAnswer ?? "", score); }}>이 단계의 예시 답변 자동 입력</Button>}
                </section>
                <section className="surface confidence">
                  <div>
                    <span className="eyebrow">SELF ASSESSMENT</span>
                    <h2>지금 얼마나 이해했다고 생각하나요?</h2>
                    <p>예시 답변의 시연 점수와 내 예상의 차이를 확인할 수 있어요.</p>
                  </div>
                  <div>
                    <label><input type="checkbox" checked={score !== null} onChange={e => { const value = e.target.checked ? 70 : null; setScore(value); saveInput(draft, value); }} /> 자기평가 점수 입력</label>
                    <strong>{score === null ? "미입력" : <>{score}<small>%</small></>}</strong>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      value={score ?? 70}
                      disabled={score === null}
                      aria-label="자기평가 점수"
                      onChange={(e) => { const value = Number(e.target.value); setScore(value); saveInput(draft, value); }}
                    />
                    <span>
                      잘 모르겠어요 <b>완전히 이해했어요</b>
                    </span>
                  </div>
                </section>
                <div className="submit-bar">
                  <span><Icon name="shield" size={16} /> {aiMode === "live" ? "내 답변 Live AI 평가 · ACID/인덱스 지원" : "예시 답변 진단 시뮬레이션"}</span>
                  <Button
                    disabled={busy || !draft.trim()}
                    onClick={() => action("submit", draft, score)}
                  >
                    {busy ? "결과 준비 중..." : "설명 제출하기"}{" "}
                    <Icon name="arrow" size={16} />
                  </Button>
                </div>
              </>
            )}
            {busy && (
              <div className="loading-card" aria-live="polite">
                <i />
                <h3>시나리오 결과를 준비하고 있어요</h3>
                <p>{aiMode === "live" ? "Gemini 응답을 기다리고 있습니다." : "실제 AI 호출은 수행하지 않습니다."}</p>
                <span />
                <span />
              </div>
            )}
            {(session.status === "SHOWING_RESULT" ||
              session.status === "REVIEW_REQUIRED") &&
              attempt && (
                <>
                  <EvaluationView attempt={attempt} before={session.attempts.find(a => a.phase === "EXPLAIN")} revisionCount={session.attempts.filter(a => a.phase === "REVISE").length} />
                  {session.status === "REVIEW_REQUIRED" ? (
                    <div className="review-box">
                      <Icon name="shield" size={22} />
                      <span>
                        <strong>사람의 검토가 필요한 상태</strong>
                        <p>이 데모에서는 실제 검토 요청을 전송하지 않습니다.</p>
                      </span>
                    </div>
                  ) : (
                    <div className="next-bar">
                      <span>
                        <small>NEXT STEP</small>
                        <strong>
                          {session.stepIndex + 1 < scenario.steps.length
                            ? phaseName[
                                scenario.steps[session.stepIndex + 1].phase
                              ]
                            : "학습 마무리"}
                        </strong>
                        <p>진단을 확인했다면 다음 단계로 이동하세요.</p>
                      </span>
                      <Button onClick={() => action("continue")}>
                        {session.stepIndex + 1 < scenario.steps.length
                          ? "다음 단계로"
                          : "여정 마치기"}{" "}
                        <Icon name="arrow" size={16} />
                      </Button>
                    </div>
                  )}
                </>
              )}
          </div>
          <aside className="session-aside">
            <div className="guide-card">
              <span className="eyebrow">LEARNING GUIDE</span>
              <h3>지금의 학습 단계</h3>
              <div className="guide-art">
                <Icon
                  name={step?.phase === "TRANSFER" ? "target" : "light"}
                  size={30}
                />
              </div>
              <strong>{step ? phaseName[step.phase] : "학습 완료"}</strong>
              <p>
                {step?.phase === "TRANSFER"
                  ? "새로운 상황에서 스스로 답해 보세요. 응용 단계에는 힌트가 없습니다."
                  : "정답을 먼저 보기보다 내 생각을 문장으로 만들어 보세요."}
              </p>
            </div>
            {session.status === "WAITING_INPUT" &&
              step?.phase === "REVISE" && (
                <div className="guide-card">
                  <span className="eyebrow">NEED A NUDGE?</span>
                  <h3>단계별 힌트</h3>
                  <p>사용 여부는 학습 기록에 표시돼요.</p>
                  <div className="hints">
                    {hintsFor(session.conceptId).map((h, i) => (
                      <div
                        key={h}
                        className={i < session.hintLevel ? "shown" : ""}
                      >
                        <b>{i + 1}</b>
                        <span>
                          {i < session.hintLevel
                            ? h
                            : `힌트 ${i + 1} · 아직 잠겨 있어요`}
                        </span>
                      </div>
                    ))}
                  </div>
                  <Button
                    kind="secondary"
                    disabled={session.hintLevel >= 3 || busy}
                    onClick={() => action("hint")}
                  >
                    <Icon name="light" size={16} />{" "}
                    {session.hintLevel >= 3
                      ? "모든 힌트를 확인했어요"
                      : "다음 힌트 보기"}
                  </Button>
                </div>
              )}
            <div className="sim-note">
              <Icon name="spark" size={18} />
              <strong>시뮬레이션 안내</strong>
              <p>
                답변의 의미를 분석하지 않습니다. 선택한 시나리오의 사전 정의된
                결과를 보여줍니다.
              </p>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

function History({ state }: { state: DemoState }) {
  const [selected, setSelected] = useState<string | null>(null);
  const all = state.sessions.flatMap((s) =>
    s.attempts.map((a) => ({ session: s, attempt: a })),
  );
  return (
    <>
      <Heading
        eyebrow="LEARNING ARCHIVE"
        title="학습 기록"
        detail="작성한 설명과 시나리오 진단을 시간 순서대로 확인하세요."
        action={<Label />}
      />
      <div className="history-metrics">
        <span>
          <strong>{state.sessions.length}</strong>전체 세션
        </span>
        <span>
          <strong>{all.length}</strong>작성한 답변
        </span>
        <span>
          <strong>
            {state.sessions.filter((s) => s.status === "COMPLETED").length}
          </strong>
          완료한 여정
        </span>
      </div>
      {state.sessions.length ? (
        <div className="history-list">
          {state.sessions.map((s) => (
            <div className="history-card" key={s.id}>
              <div className="history-head">
                <span
                  className={`concept-icon ${getConcept(s.conceptId).accent}`}
                >
                  {getConcept(s.conceptId).code}
                </span>
                <span>
                  <strong>{getConcept(s.conceptId).title}</strong>
                  <small>
                    {s.origin === "sample" ? "샘플 학습 이력" : "실제 체험 기록"} · {getScenario(s.scenarioId).title} ·{" "}
                    {formatDate(s.updatedAt)}
                  </small>
                </span>
                <Badge
                  tone={
                    s.status === "COMPLETED"
                      ? "green"
                      : s.status === "REVIEW_REQUIRED"
                        ? "slate"
                        : "amber"
                  }
                >
                  {statusName[s.status]}
                </Badge>
                <Button
                  kind="ghost"
                  onClick={() => navigate(`/session/${s.id}`)}
                >
                  열기 <Icon name="external" size={16} />
                </Button>
              </div>
              <div className="attempt-links">
                {s.attempts.length ? (
                  s.attempts.map((a, i) => (
                    <button
                      className={selected === a.id ? "active" : ""}
                      key={a.id}
                      onClick={() =>
                        setSelected(selected === a.id ? null : a.id)
                      }
                    >
                      {i + 1}. {phaseName[a.phase]} ·{" "}
                      {a.evaluation.total === null
                        ? "보류"
                        : `${a.evaluation.total}/10`}
                    </button>
                  ))
                ) : (
                  <span>아직 제출한 답변이 없습니다.</span>
                )}
              </div>
              {all.find((item) => item.attempt.id === selected)?.session.id ===
                s.id && (
                <EvaluationView
                  attempt={
                    all.find((item) => item.attempt.id === selected)!.attempt
                  }
                  before={s.attempts.find(item => item.phase === "EXPLAIN")}
                  revisionCount={s.attempts.filter(item => item.phase === "REVISE").length}
                />
              )}
            </div>
          ))}
        </div>
      ) : (
        <Empty
          title="저장된 학습 기록이 없습니다"
          detail="학습을 시작하면 답변과 진단 결과가 브라우저에 저장됩니다."
          action={
            <Button onClick={() => navigate("/learn")}>
              학습 시작하기 <Icon name="arrow" size={16} />
            </Button>
          }
        />
      )}
    </>
  );
}

function Analytics({ state, chooseConcept }: { state: DemoState; chooseConcept: (id: string) => Promise<void> }) {
  const progress = progressFor(state.sessions),
    metrics = summaryMetrics(state.sessions);
  const priority = (p: typeof progress[number]) => p.status === "판정 보류" ? -1 : p.misconceptionCount * 10 + p.missingCoreCount * 3 + (p.transferScore !== null && p.transferScore < 8 ? 4 : 0) + (p.revisionScore !== null && p.explanationScore !== null && p.explanationScore < 8 ? 2 : 0) + (p.status === "교정 필요" ? 5 : 0) + (p.status === "미시작" ? 1 : 0);
  const weak = [...progress].sort((a, b) => priority(b) - priority(a))[0];
  const gaps = gapData(state.sessions)
    .filter((v) => v.evaluated !== null && v.self !== null)
    .slice(-6)
    .map((v, i) => ({
      name: `답변 ${i + 1}`,
      self: v.self,
      evaluated: v.evaluated,
    }));
  const acidAttempts = state.sessions.filter(s => s.conceptId === "acid").flatMap(s => s.attempts);
  const lastAcid = (phase: Phase) => [...acidAttempts].reverse().find(a => a.phase === phase);
  const matrixStatus = (attempt: Attempt | undefined, code: string) => {
    if (!attempt) return "미검증";
    const verdict = attempt.evaluation.judgments.find(j => j.code === code)?.verdict;
    return verdict === "MATCH" ? "검증 성공" : verdict === "HOLD" ? "판정 보류" : verdict ? "교정 필요" : "해당 없음";
  };
  return (
    <>
      <Heading
        eyebrow="LEARNING ANALYTICS"
        title="나의 학습 분석"
        detail="예상과 시연 진단의 차이를 살펴보고 다음에 집중할 개념을 찾아보세요."
        action={<Label />}
      />
      <div className="caution">
        <Icon name="info" size={18} /> 모든 점수는 예시 답변의 시연 fixture입니다. 샘플 이력과 체험 기록은 아래에서 구분합니다. 실제 학습 효과나 AI 정확도를 나타내지 않습니다.
      </div>
      <div className="analytics-feature-grid">
        <div className="surface analytics-feature">
          <span className="eyebrow">FOCUS AREA</span>
          <span className="feature-icon">
            <Icon name="target" size={25} />
          </span>
          <h2>지금 집중할 개념</h2>
          <strong>{getConcept(weak.conceptId).title}</strong>
          <p>{weak.status === "판정 보류" ? "근거 검토가 필요합니다." : `오개념 ${weak.misconceptionCount}건 · 핵심 누락 ${weak.missingCoreCount}건을 기준으로 추천합니다.`}</p>
          <Button onClick={() => { void chooseConcept(weak.conceptId).then(() => navigate("/learn")); }}>
            학습하러 가기 <Icon name="arrow" size={16} />
          </Button>
        </div>
        <div className="surface analytics-feature">
          <span className="eyebrow">LEARNING MOMENTUM</span>
          <span className="feature-icon teal">
            <Icon name="chart" size={25} />
          </span>
          <h2>나의 학습 활동</h2>
          <strong>{metrics.totalAttempts}개 답변 기록</strong>
          <p>
            {metrics.completed}개 여정 완료 · {metrics.active}개 진행 중. 로컬
            기록 기준입니다.
          </p>
          <Button kind="secondary" onClick={() => navigate("/history")}>
            기록 살펴보기 <Icon name="arrow" size={16} />
          </Button>
        </div>
      </div>
      <div className="analytics-charts">
        <section className="surface">
          <div className="surface-head">
            <div>
              <span className="eyebrow">CONCEPT MAP</span>
              <h2>최초 독립 설명 점수</h2>
            </div>
            <Badge tone="slate">시연 fixture · 미학습 제외</Badge>
          </div>
          <div className="chart bar">
            <Suspense fallback={<div className="chart-empty">차트 준비 중</div>}><Charts kind="concept" data={progress.map(p => ({ name: getConcept(p.conceptId).title, value: p.mastery }))} /></Suspense>
          </div>
        </section>
        <section className="surface">
          <div className="surface-head">
            <div>
              <span className="eyebrow">CALIBRATION</span>
              <h2>자기평가 격차</h2>
            </div>
          </div>
          {gaps.length ? (
            <div className="chart bar">
              <Suspense fallback={<div className="chart-empty">차트 준비 중</div>}><Charts kind="gap" data={gaps} /></Suspense>
            </div>
          ) : (
            <div className="chart-empty">
              <Icon name="chart" size={28} />
              <strong>답변을 작성하면 비교가 시작됩니다</strong>
              <p>자기평가와 시뮬레이션 점수를 나란히 볼 수 있어요.</p>
            </div>
          )}
          <p className="legend">
            <span>
              <i />
              자기평가
            </span>
            <span>
              <i />
              시뮬레이션
            </span>
          </p>
        </section>
      </div>
      <div className="section-heading">
        <div>
          <span className="eyebrow">PROGRESS BY CONCEPT</span>
          <h2>개념별 상태</h2>
        </div>
      </div>
      <div className="progress-grid">
        {progress.map((p) => (
          <div className="progress-card" key={p.conceptId}>
            <span className={`concept-icon ${getConcept(p.conceptId).accent}`}>
              {getConcept(p.conceptId).code}
            </span>
            <Badge
              tone={
                p.status === "응용 통과"
                  ? "green"
                  : p.status === "판정 보류"
                    ? "slate"
                    : p.status === "교정 필요"
                      ? "amber"
                      : "violet"
              }
            >
              {p.status}
            </Badge>
            <strong>{getConcept(p.conceptId).title}</strong>
            <small>{p.source === "sample" ? "샘플 이력" : p.source === "experience" ? "체험 기록" : "기록 없음"}</small>
            <div className="progress-track">
              <i style={{ width: `${p.mastery ?? 0}%` }} />
            </div>
            <small>
              {p.mastery === null ? "미검증" : `최초 설명 ${p.mastery}%`} · 답변 {p.attempts}회
            </small>
          </div>
        ))}
      </div>
      <section className="surface matrix-section"><div className="surface-head"><div><span className="eyebrow">ACID VERIFICATION MATRIX</span><h2>개념별 검증 상태</h2></div></div><p>각 칸은 시연 fixture의 해당 단계 판정입니다. 응용 루브릭에 포함되지 않은 특성은 해당 없음으로 표시합니다.</p><div className="matrix-scroll"><table><thead><tr><th>개념</th><th>독립 설명</th><th>자기 교정</th><th>응용 검증</th><th>복습</th></tr></thead><tbody>{rubrics.acid.criteria.map((criterion, index) => <tr key={criterion.criterionId}><th>{index === 0 ? "Transaction" : criterion.title}</th><td>{matrixStatus(lastAcid("EXPLAIN"), criterion.criterionId)}</td><td>{matrixStatus(lastAcid("REVISE"), criterion.criterionId)}</td><td>{index < 3 ? matrixStatus(lastAcid("TRANSFER"), `ACID-T${index + 1}`) : "해당 없음"}</td><td>{acidAttempts.some(a => a.evaluation.passed === false) ? "교정 필요" : "미검증"}</td></tr>)}</tbody></table></div></section>
    </>
  );
}

function Demo({
  start,
  reset,
  loadSamples,
  clearSamples,
}: {
  start: (id: ScenarioId) => void;
  reset: () => void;
  loadSamples: () => void;
  clearSamples: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const dialog = document.querySelector<HTMLElement>(".dialog");
    const buttons = Array.from(
      dialog?.querySelectorAll<HTMLButtonElement>("button") ?? [],
    );
    buttons[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirm(false);
      if (event.key !== "Tab" || buttons.length === 0) return;
      const first = buttons[0],
        last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus();
    };
  }, [confirm]);
  return (
    <>
      <Heading
        eyebrow="DEMO CONTROL ROOM"
        title="시연 시나리오"
        detail="원하는 학습 흐름을 바로 시작하고, 로컬 데모 데이터를 초기화할 수 있습니다."
        action={<Label />}
      />
      <div className="demo-intro">
        <Icon name="spark" size={25} />
        <span>
          <strong>정해진 흐름을 안전하게 시연하세요</strong>
          <p>
            답변은 자유롭게 입력하지만 진단과 분기는 사전 정의됩니다. 외부 AI나
            인증 서버에 연결하지 않습니다.
          </p>
        </span>
      </div>
      <div className="presentation-actions"><Button onClick={() => start("misconception")}>대표 시나리오 바로 시작</Button><Button kind="secondary" onClick={() => { if (!document.fullscreenElement) void document.documentElement.requestFullscreen(); else void document.exitFullscreen(); }}>전체 화면 전환</Button><Button kind="secondary" onClick={loadSamples}>샘플 학습 이력 불러오기</Button><Button kind="secondary" onClick={clearSamples}>샘플 기록 삭제</Button></div>
      <div className="demo-grid">
        {scenarios.map((s) => (
          <div className="demo-card" key={s.id}>
            <span className="demo-index">{s.demoId}</span>
            <Badge
              tone={
                s.tag === "보류"
                  ? "slate"
                  : s.tag === "교정"
                    ? "amber"
                    : "violet"
              }
            >
              {s.tag}
            </Badge>
            <h2>{s.title}</h2>
            <p>{s.description}</p>
            <div>
              <small>
                {s.steps.length}단계 · {getConcept(s.conceptId).title}
              </small>
              <Button kind="secondary" onClick={() => start(s.id)}>
                시작 <Icon name="arrow" size={15} />
              </Button>
            </div>
          </div>
        ))}
      </div>
      <div className="reset-section">
        <span>
          <span className="eyebrow">LOCAL DEMO DATA</span>
          <h2>처음부터 다시 시연하기</h2>
          <p>이 브라우저에 저장된 세션, 답변, 진단 기록을 모두 삭제합니다.</p>
        </span>
        <Button kind="danger" onClick={() => setConfirm(true)}>
          <Icon name="reset" size={16} /> 데모 데이터 초기화
        </Button>
      </div>
      {confirm && (
        <div className="dialog-scrim">
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-title"
          >
            <span>
              <Icon name="alert" size={25} />
            </span>
            <h2 id="reset-title">데모 데이터를 초기화할까요?</h2>
            <p>이 브라우저의 모든 학습 기록이 삭제되며 되돌릴 수 없습니다.</p>
            <div>
              <Button kind="secondary" onClick={() => setConfirm(false)}>
                취소
              </Button>
              <Button
                kind="danger"
                onClick={() => {
                  setConfirm(false);
                  reset();
                }}
              >
                초기화하기
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function App() {
  const path = usePath(),
    client = useQueryClient();
  const { data: state, isPending } = useQuery({
    queryKey: ["demo"],
    queryFn: mockService.getState,
    staleTime: 0,
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [aiMode, setAiMode] = useState<AiMode>("mock");
  const learningService = createLearningService(() => aiMode);
  const refresh = () => client.invalidateQueries({ queryKey: ["demo"] });
  const start = async (id: ScenarioId, conceptId?: string, mode: "guided" | "free" = "guided") => {
    try {
      const s = await mockService.startSession(id, conceptId, mode);
      await refresh();
      navigate(`/session/${s.id}`);
    } catch (e) {
      setError(String(e));
    }
  };
  const chooseScenario = async (id: ScenarioId) => {
    await mockService.chooseScenario(id);
    await refresh();
  };
  const chooseConcept = async (id: string) => {
    await mockService.chooseConcept(id);
    await refresh();
  };
  const reset = async () => {
    await mockService.reset();
    await refresh();
    navigate("/");
  };
  const loadSamples = async () => { await mockService.loadSampleHistory(); await refresh(); };
  const clearSamples = async () => { await mockService.clearSampleHistory(); await refresh(); };
  const action = async (
    sessionId: string,
    kind: string,
    answer?: string,
    score?: number | null,
  ) => {
    setBusy(true);
    setError("");
    try {
      if (kind === "submit") {
        await new Promise((r) => setTimeout(r, 550));
        await learningService.submitAnswer(sessionId, answer ?? "", score === undefined ? null : score);
      } else if (kind === "hint") await mockService.requestHint(sessionId);
      else if (kind === "continue")
        await mockService.continueSession(sessionId);
      else if (kind === "pause") {
        await mockService.saveDraft(sessionId, answer ?? "", score === undefined ? null : score);
        await mockService.pauseSession(sessionId);
      } else if (kind === "resume") await mockService.resumeSession(sessionId);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "작업을 완료하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    document.title = "Explain-It · Knowledge Lab";
  }, []);
  if (isPending || !state)
    return (
      <div className="app-loading">
        <i />
        <strong>Knowledge Lab을 준비하고 있어요</strong>
      </div>
    );
  const session = state.sessions.find((s) => path === `/session/${s.id}`);
  return (
    <Shell path={path} state={state} aiMode={aiMode} setAiMode={setAiMode}>
      {aiMode === "live" && <div className="live-notice" role="status">Live AI: 입력한 답변이 Gemini로 전송됩니다. 브라우저용 API 키는 공개되므로 로컬 시연에서만 사용하고 개인정보를 입력하지 마세요. 근거는 시연용 개념 카드입니다.</div>}
      {error && (
        <div className="global-error" role="alert">
          <Icon name="alert" size={17} /> {error}
          {aiMode === "live" && <button type="button" className="fallback-button" onClick={() => { setAiMode("mock"); setError(""); }}>Mock 모드로 전환</button>}
          <button onClick={() => setError("")} aria-label="오류 닫기">
            <Icon name="close" size={15} />
          </button>
        </div>
      )}
      {path === "/" ? (
        <Dashboard state={state} start={start} />
      ) : path === "/learn" ? (
        <Learn
          state={state}
          start={start}
          chooseScenario={chooseScenario}
          chooseConcept={chooseConcept}
        />
      ) : path === "/history" ? (
        <History state={state} />
      ) : path === "/analytics" ? (
        <Analytics state={state} chooseConcept={chooseConcept} />
      ) : path === "/instructor" ? (
        <InstructorDashboard state={state} />
      ) : path === "/demo" ? (
        <Demo start={start} reset={reset} loadSamples={loadSamples} clearSamples={clearSamples} />
      ) : session ? (
        <Session
          key={session.id}
          session={session}
          aiMode={aiMode}
          action={(kind, answer, score) =>
            action(session.id, kind, answer, score)
          }
          busy={busy}
        />
      ) : (
        <Empty
          title="페이지를 찾을 수 없습니다"
          detail="요청한 학습 화면이 없거나 초기화되었습니다."
          action={
            <Button onClick={() => navigate("/")}>대시보드로 돌아가기</Button>
          }
        />
      )}
    </Shell>
  );
}
