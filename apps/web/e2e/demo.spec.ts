import { expect, test } from "@playwright/test";

test("오개념 → 근거 확인 → 힌트 → 교정 → 도움 없는 응용", async ({ page }) => {
  const errors: string[] = [];
  const externalRequests: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("request", (request) => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== "http://127.0.0.1:5173") {
      externalRequests.push(request.url());
    }
  });
  await page.goto("/");
  await page.getByRole("button", { name: /학습 시작하기/ }).click();
  await page.getByRole("textbox", { name: "나의 설명" }).fill("원자성은 전부 성공하거나 취소됩니다. 격리성도 설명합니다.");
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(page.getByText("다시 설명해 볼까요?")).toBeVisible();
  await page.getByRole("button", { name: /격리성의 핵심/ }).click();
  await expect(page.getByText(/데모용 근거 예시/).first()).toBeVisible();
  await page.getByRole("button", { name: /다음 단계로/ }).click();
  await page.getByRole("button", { name: /다음 힌트 보기/ }).click();
  await expect(page.getByText(/이체 전체가 하나의 작업/)).toBeVisible();
  await page.getByRole("textbox", { name: "나의 설명" }).fill("원자성과 격리성의 역할을 구분해 다시 설명합니다.");
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(page.getByText("설명이 명확해졌어요")).toBeVisible();
  await page.getByRole("button", { name: /다음 단계로/ }).click();
  await expect(page.getByText(/응용 단계에는 힌트가 없습니다/)).toBeVisible();
  await page.getByRole("textbox", { name: "나의 설명" }).fill("부분 처리된 이체는 취소하고 원자성을 보장해야 합니다.");
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await page.getByRole("button", { name: /여정 마치기/ }).click();
  await expect(page.getByText("학습 여정을 완료했어요")).toBeVisible();
  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test("HOLD는 총점과 통과를 보류한다", async ({ page }) => {
  await page.goto("/demo");
  await page.locator(".demo-card").filter({ hasText: "근거 부족 · 판정 보류" }).getByRole("button", { name: /시작/ }).click();
  await page.getByRole("textbox", { name: "나의 설명" }).fill("두 사용자가 같은 좌석을 예약할 수 있습니다.");
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(page.getByText("판정을 보류합니다")).toBeVisible();
  await expect(page.getByText("점수 보류")).toBeVisible();
  await expect(page.getByText("사람의 검토가 필요한 상태")).toBeVisible();
});

test("중단·새로고침·재개와 데이터 초기화", async ({ page }) => {
  await page.goto("/demo");
  await page.locator(".demo-card").filter({ hasText: "중단 후 재개" }).getByRole("button", { name: /시작/ }).click();
  await page.getByRole("textbox", { name: "나의 설명" }).fill("작성 중인 설명이 보존되어야 합니다.");
  await page.getByRole("button", { name: /중단하고 저장/ }).click();
  await page.reload();
  await expect(page.getByText("여기까지 저장했어요")).toBeVisible();
  await page.getByRole("button", { name: /이어서 학습하기/ }).click();
  await expect(page.getByRole("textbox", { name: "나의 설명" })).toHaveValue("작성 중인 설명이 보존되어야 합니다.");
  await page.goto("/demo");
  await page.getByRole("button", { name: /데모 데이터 초기화/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "초기화하기" }).click();
  await page.goto("/history");
  await expect(page.getByText("저장된 학습 기록이 없습니다")).toBeVisible();
});

test("모바일 화면에서 가로 넘침이 없다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  for (const path of ["/", "/learn", "/analytics", "/history", "/demo"]) {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow, `horizontal overflow on ${path}`).toBe(false);
  }
});

for (const [title, steps] of [
  ["첫 설명 성공", 2],
  ["설명 누락과 재설명", 3],
  ["응용 실패와 재교정", 4],
  ["자기평가 격차 분석", 3],
  ["취약 개념 분석", 3],
] as const) {
  test(`${title} 시나리오가 마지막 단계까지 진행된다`, async ({ page }) => {
    await page.goto("/demo");
    await page.locator(".demo-card").filter({ hasText: title }).getByRole("button", { name: /시작/ }).click();
    for (let index = 0; index < steps; index++) {
      await page.getByRole("textbox", { name: "나의 설명" }).fill(`${title}의 ${index + 1}번째 시연 답변입니다.`);
      await page.getByRole("button", { name: /설명 제출하기/ }).click();
      await expect(page.getByText("시나리오 기반 진단 결과")).toBeVisible();
      await page.getByRole("button", { name: index === steps - 1 ? /여정 마치기/ : /다음 단계로/ }).click();
    }
    await expect(page.getByText("학습 여정을 완료했어요")).toBeVisible();
  });
}

test("개념 선택 시 관련 시나리오와 질문이 연결된다", async ({ page }) => {
  await page.goto("/learn");
  await page.getByRole("button", { name: /데이터베이스 인덱스/ }).click();
  await expect(page.locator(".start-card")).toContainText("취약 개념 분석");
  await page.getByRole("button", { name: /이 여정 시작하기/ }).click();
  await expect(page.locator(".question")).toContainText("인덱스가 조회 성능");
});

test("초기화 대화상자는 키보드로 닫고 포커스를 복원한다", async ({ page }) => {
  await page.goto("/demo");
  const trigger = page.getByRole("button", { name: /데모 데이터 초기화/ });
  await trigger.click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "취소" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("dialog").getByRole("button", { name: "초기화하기" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(trigger).toBeFocused();
});
