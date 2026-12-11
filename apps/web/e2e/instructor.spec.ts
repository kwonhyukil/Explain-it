import { expect, test } from "@playwright/test";

test("체험 모드 기본값: 미평가 자유 입력은 제외하고 평가된 체험 예시 오개념만 교수자 리포트에 반영한다", async ({
  page,
}) => {
  await page.goto("/settings?tab=ai");
  await expect(
    page.getByRole("radio", { name: /시연 체험 모드/ }),
  ).toHaveAttribute("aria-checked", "true");

  await page.goto("/demo");
  await page.getByRole("button", { name: /B\. 비상용 Mock 시연/ }).click();

  // 1. 자유 입력(미평가)은 교수자 리포트 평균·참여 수에서 제외되어야 한다 (TC-11)
  await page
    .getByRole("textbox", { name: "나의 설명" })
    .fill("미평가 자유 입력 답변입니다.");
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(page.getByText("미검증 · 실제 평가 없음")).toBeVisible();
  await page.goto("/instructor");
  await expect(page.getByText("29명", { exact: true })).toBeVisible();
  await expect(page.getByText(/미평가 1건 제외/)).toBeVisible();

  // 2. 사전 등록 예시 답변(mock_sample)은 시연 합산 기록으로 반영되며 출처가 표시된다
  await page.goto("/demo");
  await page
    .locator(".demo-card")
    .filter({ hasText: "오개념 탐지와 교정" })
    .getByRole("button", { name: /시작/ })
    .click();
  await page.getByRole("button", { name: "예시 답변 자동 입력" }).click();
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(page.getByText("조금 더 생각해 볼 부분이 있어요.")).toBeVisible();
  await page.goto("/instructor");
  await expect(page.getByText("30명", { exact: true })).toBeVisible();
  await expect(page.getByText(/가상 29명 \+ 내 기록 1명/)).toBeVisible();
  await expect(page.getByText("Isolation · 격리성", { exact: true })).toBeVisible();
});

test("키가 없는 실제 AI는 안내와 체험 모드 복귀 옵션을 제공", async ({ page }) => {
  await page.route("**/api/v1/evaluate", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ external_processing_confirmed: true });
    await route.fulfill({ status: 503, json: { detail: "Gemini is not configured." } });
  });
  await page.goto("/settings?tab=ai");
  await page.getByRole("radio", { name: /외부 AI/ }).click();

  await page.goto("/workspace?tab=subjects");
  await page
    .locator(".ws-concept-row")
    .filter({ hasText: "ACID 트랜잭션" })
    .getByRole("button", { name: /학습 시작/ })
    .click();
  await page
    .getByRole("textbox", { name: "나의 설명" })
    .fill("트랜잭션 원자성과 일관성을 설명하는 실제 입력입니다.");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(
    page.getByRole("button", { name: "체험 모드로 전환" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "체험 모드로 전환" }).click();

  await page.goto("/settings?tab=ai");
  await expect(
    page.getByRole("radio", { name: /시연 체험 모드/ }),
  ).toHaveAttribute("aria-checked", "true");
});
