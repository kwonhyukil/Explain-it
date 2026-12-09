import { expect, test } from "@playwright/test";

test("UI-01 & UI-02: /learn의 '내 자료로 학습하기' CTA가 /workspace?tab=materials로 직접 진입하고 과목을 유지한다", async ({
  page,
}) => {
  await page.goto("/learn");
  await page.getByRole("tab", { name: /AI Agent 및 LangGraph/ }).click();
  await page
    .getByRole("button", { name: /내 자료로 학습하기/ })
    .first()
    .click();

  await expect(page).toHaveURL(/\/workspace\?tab=materials&subject=ai-agent/);
  await expect(page.getByRole("tab", { name: /내 강의자료/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(
    page.getByRole("heading", { name: "내 강의자료 등록하기" }),
  ).toBeVisible();
  await expect(page.locator(".material-wizard select").first()).toHaveValue(
    "ai-agent",
  );
});

test("UI-03, UI-09 & Task 13: DB 4개 개념 Live AI 지원 표시, 자기점검 unchecked/partial 교정 라우팅 및 자료 근거 반영이 동작한다", async ({
  page,
}) => {
  await page.goto("/analytics");
  await expect(
    page.locator(".analytics-kpi").filter({ hasText: "등록된 학습 콘텐츠" }),
  ).toContainText("실제 AI 4개 지원");
  await expect(
    page.locator(".analytics-kpi").filter({ hasText: "실제 AI 응용 검증" }),
  ).toContainText("0/4");

  await page.goto("/learn");
  await page.getByRole("tab", { name: /AI Agent 및 LangGraph/ }).click();
  await page
    .locator(".v36-concept-card")
    .filter({ hasText: "Reducer" })
    .first()
    .getByRole("button", { name: /학습 시작/ })
    .click();

  await page
    .getByRole("textbox", { name: "나의 설명" })
    .fill("Reducer는 여러 Node의 State 키 업데이트를 병합하는 규칙 함수입니다.");
  await page.getByRole("button", { name: /설명 제출하기/ }).click();

  await expect(page.getByText(/필수 미선택/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /점검 건너뛰고 기록하기/ }),
  ).toBeVisible();

  const rows = page.locator(".self-check-row");
  const count = await rows.count();
  await rows.nth(0).getByRole("button", { name: "일부 보완 필요" }).click();
  for (let i = 1; i < count; i++) {
    await rows.nth(i).getByRole("button", { name: "충분히 설명함" }).click();
  }
  await page.getByRole("button", { name: /다시 설명하기/ }).click();
  await expect(page.locator(".v36-question-card")).toContainText(
    "보완이 필요하다고 표시한 항목",
  );
});

test("UI-03: 자료 등록 후 해당 개념 학습 세션의 SelfCheckPanel 근거 검색에 내 등록 자료가 반영된다", async ({
  page,
}) => {
  await page.goto("/workspace?tab=materials");
  await page.getByRole("tab", { name: /텍스트 직접 붙여넣기/ }).click();
  await page
    .getByPlaceholder(/예: LangGraph 3주차/)
    .fill("트랜잭션 로그 복구 노트");
  await page
    .getByPlaceholder(/강의 슬라이드나 노트/)
    .fill(
      "### Write-Ahead Logging (WAL)\nWrite-Ahead Logging은 데이터 페이지를 디스크에 쓰기 전에 반드시 로그 레코드를 먼저 기록해 장애 복구 원자성과 지속성을 보장하는 핵심 기법입니다.",
    );
  await page
    .getByRole("button", { name: /텍스트 추출 및 개념 후보 탐색/ })
    .click();
  await page.getByRole("button", { name: /질문 초안 확인/ }).click();
  await page.getByRole("button", { name: /강의자료 및 개념 저장/ }).click();

  await expect(
    page.getByText("트랜잭션 로그 복구 노트", { exact: true }),
  ).toBeVisible();

  await page.goto("/learn");
  await page
    .locator(".v36-concept-card")
    .filter({ hasText: "Write-Ahead Logging" })
    .first()
    .getByRole("button", { name: /학습 시작/ })
    .click();
  await page
    .getByRole("textbox", { name: "나의 설명" })
    .fill(
      "Write-Ahead Logging은 데이터 변경 전 로그를 먼저 디스크에 기록합니다.",
    );
  await page.getByRole("button", { name: /설명 제출하기/ }).click();

  const evidencePanel = page.locator(".self-check-view");
  await expect(evidencePanel).toBeVisible();
  await expect(evidencePanel).toContainText("트랜잭션 로그 복구 노트");
  await expect(evidencePanel).toContainText("로그 레코드를 먼저 기록");
});

test("UI-07 & UI-08: IndexedDB 저장 실패 시 복구 선택지를 제공하고, 임시 이용 자료는 새로고침 후 영구 목록에 남지 않는다", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", {
      value: undefined,
      configurable: true,
    });
  });

  await page.goto("/workspace?tab=materials");
  await page.getByRole("tab", { name: /텍스트 직접 붙여넣기/ }).click();
  await page.getByPlaceholder(/예: LangGraph 3주차/).fill("임시 저장 검증 노트");
  await page
    .getByPlaceholder(/강의 슬라이드나 노트/)
    .fill(
      "IndexedDB가 차단된 환경에서도 임시 이용과 영구 저장을 명확히 분리해 안내해야 합니다.",
    );
  await page
    .getByRole("button", { name: /텍스트 추출 및 개념 후보 탐색/ })
    .click();
  await page.getByRole("button", { name: /질문 초안 확인/ }).click();
  await page.getByRole("button", { name: /강의자료 및 개념 저장/ }).click();

  await expect(page.getByRole("alert")).toContainText(/IndexedDB/);
  await expect(page.getByRole("button", { name: "저장 재시도" })).toBeVisible();
  await expect(page.getByRole("button", { name: /임시 이용/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "등록 취소" })).toBeVisible();

  await page.getByRole("button", { name: /임시 이용/ }).click();
  await expect(page.getByText("임시 이용 중 (영구 저장 아님)")).toBeVisible();
  await expect(page.getByText("임시 이용 자료 (1)")).toBeVisible();
  await expect(page.getByText("등록된 강의자료 (0)")).toBeVisible();

  await page.reload();
  await expect(page.getByText("등록된 강의자료 (0)")).toBeVisible();
  await expect(page.getByText("임시 이용 자료")).toHaveCount(0);
});

test("Task 12 & UI-10: 학습 계획 시간 부족 시 부족 시간·미배정 개념·대안을 표시하고 360px 모바일에서 가로 넘침이 없다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/settings");
  await page.getByRole("button", { name: /큰 글씨 켜기/ }).click();

  await page.goto("/workspace?tab=plans");
  await page.locator("select").first().selectOption("ai-agent");
  const chips = page.locator(".plan-concept-chip");
  for (let i = 0; i < 5; i++) {
    await chips.nth(i).click();
  }
  const todayIso = new Date().toISOString().slice(0, 10);
  await page.locator('input[type="date"]').fill(todayIso);
  await page.getByLabel("하루 학습 가능 시간 (분)").fill("30");
  await page.getByRole("button", { name: /학습 계획 등록하기/ }).click();

  await expect(page.locator(".plan-card").first()).toContainText("학습 시간 부족");
  await expect(page.locator(".plan-card").first()).toContainText("미배정 3개");
  await expect(page.locator(".plan-card").first()).toContainText("부족 45분");

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
