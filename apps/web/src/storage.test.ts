import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSession, initialState } from "./scenarioEngine";
import { clearState, readState, writeState } from "./storage";

describe("LocalStorage 복원력 및 백업 정책", () => {
  const values = new Map<string, string>();
  beforeEach(() => {
    values.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: (key: string) => {
        values.delete(key);
      },
    });
    clearState();
  });

  it("skipBackup 옵션은 백업 키를 덮어쓰지 않고 주 상태만 저장한다", () => {
    const base = initialState();
    writeState({ ...base, selectedScenarioId: "first_success" });
    writeState(
      { ...base, selectedScenarioId: "hold", selectedConceptId: "isolation" },
      { skipBackup: true },
    );
    expect(values.get("explain-it-demo-v1-backup")).toBeUndefined();
    expect(readState().selectedScenarioId).toBe("hold");
  });

  it("QuotaExceededError 발생 시 백업을 비우고 1회 재시도해 저장을 유지한다", () => {
    const base = initialState();
    writeState({ ...base, selectedScenarioId: "first_success" });
    writeState({ ...base, selectedScenarioId: "misconception" });
    expect(values.has("explain-it-demo-v1-backup")).toBe(true);

    let failedOnce = false;
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (key === "explain-it-demo-v1" && !failedOnce) {
          failedOnce = true;
          throw new DOMException("QuotaExceededError", "QuotaExceededError");
        }
        values.set(key, value);
      },
      removeItem: (key: string) => {
        values.delete(key);
      },
    });

    const next = { ...base, sessions: [createSession("first_success")] };
    expect(() => writeState(next)).not.toThrow();
    expect(values.has("explain-it-demo-v1-backup")).toBe(false);
    expect(readState().sessions).toHaveLength(1);
  });

  it("재시도 후에도 저장이 불가능하면 명확한 오류 메시지를 던진다", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("SecurityError");
      },
      removeItem: () => {},
    });

    expect(() => writeState(initialState())).toThrow("브라우저 저장 공간이 부족");
  });

  it("v1 출처 미상 레거시 기록을 v4로 마이그레이션하고 legacy_unverified 및 evaluation null로 분리한다", () => {
    const legacy = createSession("first_success");
    const legacyAttempt = {
      id: "legacy-a1",
      stepIndex: 0,
      phase: "EXPLAIN" as const,
      question: "질문",
      answer: "과거 브라우저에서 저장한 자유 입력",
      selfScore: 70,
      assisted: false,
      submittedAt: new Date().toISOString(),
      evaluation: {
        id: "eval-1",
        phase: "EXPLAIN" as const,
        rubricVersion: "DEMO-ACID-EXPLAIN-R2",
        total: 10,
        passed: true,
        judgments: [],
        summary: "요약",
        nextAction: "CONTINUE" as const,
      },
    };
    values.set(
      "explain-it-demo-v1",
      JSON.stringify({
        version: 1,
        sessions: [{ ...legacy, attempts: [legacyAttempt] }],
        activeSessionId: legacy.id,
        selectedScenarioId: "first_success",
        selectedConceptId: "acid",
      }),
    );

    const migrated = readState();
    expect(migrated.version).toBe(5);
    expect(migrated.sessions[0].learningMode).toBe("deep");
    expect(migrated.sessions[0].attempts[0].evaluationSource).toBe(
      "legacy_unverified",
    );
    expect(migrated.sessions[0].attempts[0].verificationStatus).toBe(
      "legacy_unverified",
    );
    expect(migrated.sessions[0].attempts[0].userEvaluation).toBeNull();
    expect(migrated.sessions[0].attempts[0].evaluation).toBeNull();
    expect(migrated.sessions[0].attempts[0].demoEvaluation?.total).toBe(10);
    expect(migrated.sessions[0].attempts[0].answer).toBe(
      "과거 브라우저에서 저장한 자유 입력",
    );
  });
});
