import { expect, test } from "@playwright/test";

test("v4.2 student navigation keeps the materials and instructor routes accessible", async ({ page }, info) => {
  await page.goto("/");
  const buttons = info.project.name.includes("mobile")
    ? page.locator(".v42-mobile-nav button")
    : page.locator(".v36-sidebar .v36-nav button");
  await expect(buttons).toHaveText(["홈","학습하기","내 학습자료","학습 기록"]);
  await expect(page.locator(".studio-hero")).toBeVisible();
  await expect(page.locator(".v4-dropzone")).toHaveCount(0);
  await buttons.filter({ hasText: "내 학습자료" }).click();
  await expect(page).toHaveURL(/\/materials$/);
  await page.getByRole("button",{name:"설정",exact:true}).first().click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("tab", { name: /\uac1c\ubc1c\uc790/ })).toHaveCount(0);
  await page.getByRole("link", { name: "\uad50\uc218\uc790 \ubd84\uc11d \uc5f4\uae30" }).click();
  await expect(page).toHaveURL(/\/instructor$/);
  await expect(page.getByRole("region", { name: "\uc2e4\uc81c Gemini \ud3c9\uac00 \uae30\ub85d" })).toContainText("\uc544\uc9c1 \uc2e4\uc81c \ud3c9\uac00 \uae30\ub85d\uc774 \uc5c6\uc5b4\uc694");
  await expect(page.getByRole("region", { name: "\uccb4\ud5d8\uc6a9 \uc608\uc2dc \ub370\uc774\ud130" })).toBeVisible();
});
