import { expect, test } from "@playwright/test";

test("Gemini PDF upload waits for consent and reports a disabled project without fallback", async ({ page }) => {
  let approved = false;
  const apiPaths: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    expect(path).not.toBe("/api/v1/local/status");
    if (path.endsWith("/materials/index") || path.endsWith("/materials/blueprint")) {
      apiPaths.push(path);
      expect(approved).toBe(true);
    }
    if (path.endsWith("/materials/index")) {
      expect(route.request().postDataJSON().skip_embeddings).toBe(true);
      return route.fulfill({ json: { status: { index_status: "READY" }, chunk_ids: [] } });
    }
    if (path.endsWith("/materials/blueprint")) {
      expect(route.request().postDataJSON()).toMatchObject({
        ai_engine: "gemini", external_processing_confirmed: true,
      });
      return route.fulfill({ status: 503, json: { detail: "Gemini project not confirmed" } });
    }
    return route.fulfill({ status: 503, json: { detail: "Test only" } });
  });
  await page.goto("/");
  const sample = page.locator(".v4-sample-btn").first();
  await expect(sample).toBeVisible();
  page.once("dialog", async (dialog) => {
    expect(dialog.message()).toContain("Google Gemini");
    await dialog.dismiss();
  });
  await sample.click();
  expect(apiPaths).toEqual([]);
  page.once("dialog", async (dialog) => {
    approved = true;
    await dialog.accept();
  });
  await sample.click();
  await expect(page.getByText("Gemini project not confirmed")).toBeVisible();
  expect(apiPaths).toEqual(["/api/v1/materials/index", "/api/v1/materials/blueprint"]);
});
