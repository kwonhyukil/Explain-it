import { useState } from "react";
import { useAppContext } from "../appContext";
import { EvaluationView } from "../components/EvaluationView";
import { Icon } from "../components/Icon";
import {
  Badge,
  Button,
  Empty,
  formatDate,
  Heading,
  phaseName,
  statusName,
} from "../components/UiPrimitives";
import { getConcept, getScenario } from "../data/catalog";
import { useAppNavigate } from "../navigation";

export default function HistoryPage() {
  const { state } = useAppContext();
  const navigate = useAppNavigate();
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
                    {s.origin === "sample"
                      ? "샘플 학습 이력"
                      : "실제 체험 기록"}{" "}
                    · {getScenario(s.scenarioId).title} ·{" "}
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
                  before={s.attempts.find((item) => item.phase === "EXPLAIN")}
                  revisionCount={
                    s.attempts.filter((item) => item.phase === "REVISE").length
                  }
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
