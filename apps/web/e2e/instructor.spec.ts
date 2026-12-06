import { expect, test } from "@playwright/test";

test("체험 모드 기본값과 교수자 리포트의 로컬 오개념 반영", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "체험 모드", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /학습 시작하기/ }).click();
  await page.getByRole("textbox", { name: "나의 설명" }).fill("원자성과 격리성을 설명합니다.");
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(page.getByText("다시 설명해 볼까요?")).toBeVisible();
  await page.goto("/instructor");
  await expect(page.getByText("30명")).toBeVisible();
  await expect(page.getByText("가상 29명 + 내 기록 1명")).toBeVisible();
  await expect(page.getByText("Isolation · 격리성", { exact: true })).toBeVisible();
});

test("키가 없는 실제 AI는 안내와 체험 모드 복귀 옵션을 제공", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "실제 AI", exact: true }).click();
  await page.getByRole("button", { name: /학습 시작하기/ }).click();
  await page.getByRole("textbox", { name: "나의 설명" }).fill("트랜잭션 원자성과 일관성을 설명하는 실제 입력입니다.");
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(page.getByRole("button", { name: "체험 모드로 전환" })).toBeVisible();
  await page.getByRole("button", { name: "체험 모드로 전환" }).click();
  await expect(page.getByRole("button", { name: "체험 모드", exact: true })).toHaveAttribute("aria-pressed", "true");
});
