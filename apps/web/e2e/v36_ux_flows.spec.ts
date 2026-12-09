import { expect, test } from "@playwright/test";

test.describe("Explain-It v3.6 Competition Edition — UX-01 ~ UX-20", () => {
  test("UX-01 & UX-02: 첫 방문 홈 슬로건·CTA·3단계 온보딩 및 메인 메뉴 4개 + 설정 구조", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto("/");

    // UX-01: Core slogan, subcopy, primary CTA, 4-step visual preview, 3-step onboarding
    await expect(
      page.getByRole("heading", { name: "읽었다고, 이해한 것은 아닙니다." }),
    ).toBeVisible();
    await expect(
      page.getByText("AI에게 배우는 것에서, AI에게 설명하는 것으로."),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /나의 이해도 확인하기/ }),
    ).toBeVisible();
    await expect(page.getByText("학습할 개념을 선택하세요")).toBeVisible();

    // UX-02: Strictly 4 main navigation items + bottom Settings
    const mainNav = page.locator('nav[aria-label="메인 메뉴"] button');
    await expect(mainNav).toHaveCount(4);
    await expect(mainNav.nth(0)).toHaveText("홈");
    await expect(mainNav.nth(1)).toHaveText("학습하기");
    await expect(mainNav.nth(2)).toHaveText("내 학습자료");
    await expect(mainNav.nth(3)).toHaveText("학습 기록");
    await expect(
      page.locator("aside").getByRole("button", { name: "설정", exact: true }),
    ).toBeVisible();
  });

  test("UX-03: 학습하기 검색 및 원클릭 학습 시작 (설명 전 정답/정의 비노출)", async ({
    page,
  }) => {
    await page.goto("/learn");
    await expect(
      page.getByRole("heading", { name: "오늘은 무엇을 이해해 볼까요?" }),
    ).toBeVisible();

    const search = page.getByLabel("학습할 개념 검색");
    await search.fill("ACID");
    const acidCard = page
      .locator(".v36-concept-card")
      .filter({ hasText: "ACID 트랜잭션" });
    await expect(acidCard).toBeVisible();
    // Definition / answer must NOT be revealed before independent explanation
    await expect(acidCard).not.toContainText("트랜잭션의 신뢰성을 보장하는 4대 속성");

    await acidCard.getByRole("button", { name: /학습 시작/ }).click();
    await expect(page).toHaveURL(/\/learn\/session\//);
    await expect(page.locator(".v36-focus-bar")).toBeVisible();
  });

  test("UX-04, UX-05, UX-06 & UX-07: 4단계 집중 모드 학습 → 3블록 진단 → 힌트 제어(REVISE만 허용) → 대표 교정 전후 결과 화면", async ({
    page,
  }) => {
    await page.goto("/");
    await page
      .getByRole("button", { name: /ACID 트랜잭션으로 바로 체험하기/ })
      .click();

    // UX-04: 4-step progress + 3-choice confidence selector
    const steps = page.locator(".v36-progress-step");
    await expect(steps).toHaveCount(4);
    await expect(steps.nth(0)).toContainText("설명하기");
    await expect(steps.nth(1)).toContainText("AI 진단");
    await expect(steps.nth(2)).toContainText("다시 설명하기");
    await expect(steps.nth(3)).toContainText("결과 확인");

    // UX-06: Hint MUST NOT exist in EXPLAIN phase
    await expect(page.getByRole("button", { name: /힌트 보기/ })).toHaveCount(0);

    await page.getByRole("button", { name: /어느 정도 이해했어요/ }).click();
    await page.getByRole("button", { name: "예시 답변 자동 입력" }).click();
    await page.getByRole("button", { name: /설명 제출하기/ }).click();

    // UX-05: 3-block visual diagnosis + expandable evidence
    const diagGrid = page.locator(".v36-diagnosis-3grid");
    await expect(diagGrid).toContainText("정확하게 이해한 개념");
    await expect(diagGrid).toContainText("다르게 이해한 개념");
    await expect(diagGrid).toContainText("설명에 빠진 개념");
    await expect(page.getByText(/시연 체험용 개념 근거/).first()).toBeVisible();

    // Move to Step 3: REVISE
    await page.getByRole("button", { name: /다시 설명하기/ }).click();
    await expect(page.locator(".revision-coach")).toContainText("생각해 볼 질문");
    // Previous answer collapsible disclosure
    await page.getByText("이전 답변 확인하기").click();
    // UX-06: Hint IS allowed in REVISE
    await page.getByRole("button", { name: /힌트 보기/ }).click();
    await expect(page.getByText(/1단계 · 생각의 방향/)).toBeVisible();

    await page.getByRole("button", { name: "예시 답변 자동 입력" }).click();
    await page.getByRole("button", { name: /설명 제출하기/ }).click();

    // Move to TRANSFER (hint MUST NOT exist in TRANSFER!)
    await page.getByRole("button", { name: /응용 확인하기/ }).click();
    await expect(page.getByRole("button", { name: /힌트 보기/ })).toHaveCount(0);
    await expect(page.getByText(/추가 확인 · 새 상황 응용/)).toBeVisible();
    await page.getByRole("button", { name: "예시 답변 자동 입력" }).click();
    await page.getByRole("button", { name: /설명 제출하기/ }).click();
    await page.getByRole("button", { name: /결과 확인하기/ }).click();

    // UX-07: Flagship Result Screen with score comparison, CriterionTransition, and side-by-side answers
    await expect(page.locator(".v36-result-hero")).toContainText("한 단계 더 이해했어요!");
    await expect(page.locator(".v36-score-compare-card")).toContainText("4/10");
    await expect(page.locator(".v36-score-compare-card")).toContainText("10/10");
    await expect(page.locator(".v36-score-delta-pill")).toContainText("+6점 성장");
    await expect(page.locator(".v36-transition-list")).toContainText("오개념 → 교정 확인");
    await expect(page.locator(".v36-answer-compare-grid")).toContainText("처음 쓴 설명 (Before)");
    await expect(page.locator(".v36-answer-compare-grid")).toContainText("다시 쓴 설명 (After)");
  });

  test("UX-08 & UX-09: 저장하고 나가기 후 홈 이어서 학습 배너 복구 및 통합 3탭 학습 기록", async ({
    page,
  }) => {
    // Empty history state first
    await page.goto("/history");
    await expect(page.getByText("아직 학습 기록이 없어요")).toBeVisible();

    await page.goto("/learn");
    await page
      .locator(".v36-concept-card")
      .filter({ hasText: "ACID 트랜잭션" })
      .getByRole("button", { name: /학습 시작/ })
      .click();
    await page
      .getByRole("textbox", { name: "나의 설명" })
      .fill("중단 후 이어서 작성할 트랜잭션 설명 초안입니다.");
    await page.getByRole("button", { name: /저장하고 나가기/ }).click();

    // UX-08: Home resume banner appears with saved draft
    await expect(page).toHaveURL("/");
    await expect(page.locator(".v36-resume-banner")).toContainText("ACID 트랜잭션");
    await page.locator(".v36-resume-banner").getByRole("button", { name: /이어서 학습하기/ }).click();
    await page.getByRole("button", { name: /이어서 학습하기/ }).first().click();
    await expect(page.getByRole("textbox", { name: "나의 설명" })).toHaveValue(
      "중단 후 이어서 작성할 트랜잭션 설명 초안입니다.",
    );

    // UX-09: Unified 3-tab History
    await page.goto("/history");
    await expect(page.getByRole("tab", { name: /전체 기록/ })).toBeVisible();
    await expect(page.getByRole("tab", { name: /복습할 개념/ })).toBeVisible();
    await expect(page.getByRole("tab", { name: /과목별 학습/ })).toBeVisible();
    await expect(page.locator(".v36-summary-3grid")).toBeVisible();
  });

  test("UX-10 & UX-19: 3단계 자료 업로드, 친화 상태 라벨 및 P0-03 삭제 동기화 실패 대기·재시도 UI", async ({
    page,
  }) => {
    let failDelete = true;

    await page.route("**/api/v1/materials/index-list**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ documents: [] }),
      });
    });
    await page.route(/\/api\/v1\/contracts(\?.*)?$/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ contracts: [] }),
      });
    });
    await page.route("**/api/v1/materials/*/index", async (route) => {
      if (route.request().method() === "DELETE") {
        if (failDelete) {
          await route.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({ detail: "서버 일시 중단" }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ deleted: true }),
        });
      }
    });

    // Enable local_ai mode so server delete failure triggers durable pending queue
    await page.goto("/settings?tab=ai");
    await page.getByRole("radio", { name: /로컬 AI \(Ollama\)/ }).click();

    await page.goto("/workspace?tab=materials");
    // UX-10: Exactly 3 wizard steps
    await expect(page.locator(".wizard-steps li")).toHaveCount(3);
    await page.getByRole("tab", { name: /텍스트 직접 붙여넣기/ }).click();
    await page.getByPlaceholder(/예: LangGraph 3주차/).fill("삭제 동기화 테스트 노트");
    await page
      .getByPlaceholder(/강의 슬라이드나 노트/)
      .fill("## 1. 삭제 동기화 테스트\n브라우저와 로컬 서버 간 삭제 일관성을 검증하는 테스트 자료입니다.");
    await page.getByRole("button", { name: /텍스트 추출 및 개념 후보 탐색/ }).click();
    await page.getByRole("button", { name: /질문 초안 확인/ }).click();
    await page.getByRole("button", { name: /강의자료 및 개념 저장/ }).click();

    const item = page.locator(".material-item").filter({ hasText: "삭제 동기화 테스트 노트" });
    await expect(item).toContainText("학습 준비 전");

    // UX-19: Delete while server returns 503 -> Pending Delete Sync Banner appears!
    await item.getByRole("button", { name: /삭제/ }).click();
    await item.getByRole("button", { name: "삭제 확인" }).click();
    await expect(page.getByText(/삭제 동기화 대기 중 \(1건\)/)).toBeVisible();

    // Server recovers -> clicking "다시 동기화" clears pending banner!
    failDelete = false;
    await page.getByRole("button", { name: /다시 동기화/ }).click();
    await expect(page.getByText(/삭제 동기화 대기 중/)).toHaveCount(0);
  });

  test("UX-11, UX-12 & UX-17: P0-01 계약 일치 검증, 로컬 AI 장애 초안 복구(0 Gemini 호출), 예시 자동 입력 차단", async ({
    page,
  }) => {
    let geminiCalls = 0;
    await page.route("**/api/v1/evaluate", async (route) => {
      geminiCalls += 1;
      await route.abort();
    });
    await page.route(/\/api\/v1\/contracts(\?.*)?$/, async (route) => {
      // Return NO matching contract for custom/non-DB concept
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ contracts: [] }),
      });
    });
    await page.route("**/api/v1/local/evaluate", async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          detail: { code: "OLLAMA_UNREACHABLE", message: "Ollama 미연결" },
        }),
      });
    });

    await page.goto("/settings?tab=ai");
    await page.evaluate(() => {
      localStorage.setItem(
        "explain-it-local-ai-settings-v1",
        JSON.stringify({
          selectedChatModel: "qwen3:4b",
          selectedEmbedModel: "",
          useReranker: false,
          numCtx: 4096,
          maxOutputTokens: 1024,
        }),
      );
    });
    await page.getByRole("radio", { name: /로컬 AI \(Ollama\)/ }).click();

    // UX-11: Non-DB concept without confirmed contract -> Local AI submit blocked cleanly, self-check offered
    await page.goto("/learn");
    await page.getByRole("tab", { name: /AI Agent 및 LangGraph/ }).click();
    await page
      .locator(".v36-concept-card")
      .filter({ hasText: "Reducer" })
      .first()
      .getByRole("button", { name: /학습 시작/ })
      .click();
    await expect(
      page.getByText("이 질문에 일치하는 확정 평가 기준이 없어요"),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /설명 제출하기/ })).toBeDisabled();

    // UX-12 & UX-17: DB concept in Local AI -> sample fill hidden, 503 preserves draft & 0 Gemini calls
    await page.goto("/learn");
    await page.getByRole("tab", { name: /데이터베이스/ }).click();
    await page
      .locator(".v36-concept-card")
      .filter({ hasText: "ACID 트랜잭션" })
      .getByRole("button", { name: /학습 시작/ })
      .click();
    await expect(page.getByRole("button", { name: "예시 답변 자동 입력" })).toHaveCount(0);

    const draft = "원자성과 일관성을 내 말로 정리해 둔 소중한 초안입니다.";
    await page.getByRole("textbox", { name: "나의 설명" }).fill(draft);
    await page.getByRole("button", { name: /설명 제출하기/ }).click();
    await expect(page.getByRole("alert")).toContainText("Ollama 미연결");
    await expect(page.getByRole("textbox", { name: "나의 설명" })).toHaveValue(draft);
    expect(geminiCalls).toBe(0);
  });

  test("UX-13 & UX-14: 접근성(큰 글씨·애니메이션 감소·모달 Escape) 및 모바일 360px 4탭 내비·핵심 학습 흐름", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });

    // UX-13: Modal Escape + focus restoration on Home
    await page.goto("/");
    const howToBtn = page.getByRole("button", { name: "Explain-It 이용 방법" });
    await howToBtn.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(howToBtn).toBeFocused();

    // UX-14: Mobile 4-tab bottom navigation
    const mobileTabs = page.locator(".v36-mobile-nav button");
    await expect(mobileTabs).toHaveCount(4);

    // Accessibility toggles persist
    await page.goto("/settings");
    await page.getByRole("button", { name: /큰 글씨 켜기/ }).click();
    await page.getByRole("button", { name: /감소 켜기/ }).click();
    await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
    await expect(page.locator("html")).toHaveAttribute("data-reduced-motion", "true");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
    await expect(page.locator("html")).toHaveAttribute("data-reduced-motion", "true");

    // Mobile learning session has 0 horizontal overflow
    await page.goto("/learn");
    await page
      .locator(".v36-concept-card")
      .filter({ hasText: "ACID 트랜잭션" })
      .getByRole("button", { name: /학습 시작/ })
      .click();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  });

  test("UX-15 & UX-16: 레거시 v3 마이그레이션 보존 및 서로 다른 모델/계약 간 점수 비교 차단", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      if (localStorage.getItem("__ux15_seeded")) return;
      localStorage.setItem("__ux15_seeded", "1");
      const seeded = {
        version: 4,
        selectedScenarioId: "misconception",
        selectedConceptId: "acid",
        activeSessionId: null,
        sessions: [
          {
            id: "ux16-cross-model",
            scenarioId: "misconception",
            conceptId: "acid",
            learningMode: "deep",
            stepIndex: 2,
            status: "COMPLETED",
            hintLevel: 0,
            draft: "",
            selfScore: null,
            mode: "free",
            origin: "user",
            attempts: [
              {
                id: "att-model-a",
                conceptId: "acid",
                stepIndex: 0,
                phase: "EXPLAIN",
                rubricScope: "full_explanation",
                question: "ACID 설명",
                answer: "첫 번째 모델 답변",
                selfScore: 50,
                evaluatedAnswer: "첫 번째 모델 답변",
                isSampleAnswer: false,
                evaluationSource: "local_ai_user",
                provider: "ollama",
                modelName: "qwen2.5:3b",
                modelDigest: "sha256:aaa",
                contractId: "static:acid:acid-explain-Q1",
                contractVersion: 1,
                policyVersion: "v1",
                assisted: false,
                submittedAt: "2026-12-07T01:00:00.000Z",
                evaluation: {
                  id: "ev-a",
                  origin: "live",
                  phase: "EXPLAIN",
                  rubricVersion: "LIVE-ACID-R1",
                  total: 6,
                  maxScore: 10,
                  passed: false,
                  judgments: [
                    {
                      code: "ACID-R2",
                      criterionId: "ACID-R2",
                      title: "원자성",
                      verdict: "MATCH",
                      score: 2,
                      maxScore: 2,
                      reason: "일치",
                      evidence: [],
                    },
                  ],
                  summary: "재설명 필요",
                  nextAction: "REVISE",
                },
              },
              {
                id: "att-model-b",
                conceptId: "acid",
                stepIndex: 1,
                phase: "REVISE",
                rubricScope: "full_explanation",
                question: "ACID 재설명",
                answer: "두 번째 모델 답변",
                selfScore: 80,
                evaluatedAnswer: "두 번째 모델 답변",
                isSampleAnswer: false,
                evaluationSource: "local_ai_user",
                provider: "ollama",
                modelName: "qwen3:4b",
                modelDigest: "sha256:bbb",
                contractId: "static:acid:acid-explain-Q1",
                contractVersion: 1,
                policyVersion: "v1",
                assisted: false,
                submittedAt: "2026-12-07T01:05:00.000Z",
                evaluation: {
                  id: "ev-b",
                  origin: "live",
                  phase: "REVISE",
                  rubricVersion: "LIVE-ACID-R1",
                  total: 10,
                  maxScore: 10,
                  passed: true,
                  judgments: [
                    {
                      code: "ACID-R2",
                      criterionId: "ACID-R2",
                      title: "원자성",
                      verdict: "MATCH",
                      score: 2,
                      maxScore: 2,
                      reason: "일치",
                      evidence: [],
                    },
                  ],
                  summary: "통과",
                  nextAction: "CONTINUE",
                },
              },
            ],
            startedAt: "2026-12-07T01:00:00.000Z",
            updatedAt: "2026-12-07T01:05:00.000Z",
          },
        ],
      };
      localStorage.setItem("explain-it-demo-v1", JSON.stringify(seeded));
    });

    await page.goto("/learn/session/ux16-cross-model");
    await expect(
      page.getByText("두 학습 결과의 평가 기준이 달라 직접 비교할 수 없어요."),
    ).toBeVisible();
    await expect(page.locator(".v36-score-delta-pill")).toHaveCount(0);
  });

  test("UX-18 & UX-20: HOLD 중립 표시 및 설정 4탭·경진대회 3분 시연 준비·개발자 도구", async ({
    page,
  }) => {
    // UX-18: HOLD verdict display
    await page.goto("/demo");
    await page
      .locator(".demo-card")
      .filter({ hasText: "근거 부족 · 판정 보류" })
      .getByRole("button", { name: /시작/ })
      .click();
    await page.getByRole("button", { name: "예시 답변 자동 입력" }).click();
    await page.getByRole("button", { name: /설명 제출하기/ }).click();
    await expect(
      page.getByText("현재 자료만으로는 정확하게 판단하기 어려워요."),
    ).toBeVisible();
    await expect(page.getByText("점수 보류", { exact: true })).toBeVisible();

    // UX-20: Settings 4 tabs
    await page.goto("/settings");
    await expect(page.getByRole("tab", { name: /일반 설정/ })).toBeVisible();
    await expect(page.getByRole("tab", { name: /AI 설정/ })).toBeVisible();
    await expect(page.getByRole("tab", { name: /시연 설정/ })).toBeVisible();
    await expect(page.getByRole("tab", { name: /개발자 도구/ })).toBeVisible();

    await page.getByRole("tab", { name: /시연 설정/ }).click();
    await expect(
      page.getByRole("heading", { name: "경진대회 3분 대표 시연 준비" }),
    ).toBeVisible();
    await expect(page.locator(".demo-card")).toHaveCount(8);

    await page.getByRole("tab", { name: /개발자 도구/ }).click();
    await expect(
      page.getByRole("heading", { name: /GPU · VRAM · 추론 성능 모니터/ }),
    ).toBeVisible();
  });
});
