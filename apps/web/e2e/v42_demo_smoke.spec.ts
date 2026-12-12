import { expect, test } from "@playwright/test";

test("explicit Mock demonstration reaches results without network AI", async ({ page }, info) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/v1/") || !["127.0.0.1", "localhost"].includes(url.hostname)) {
      requests.push(url.pathname);
    }
  });
  const started = Date.now();
  await page.goto("/demo");
  await page.getByRole("button", { name: /B\. \ube44\uc0c1\uc6a9 Mock \uc2dc\uc5f0/ }).click();
  for (let index = 0; index < 3; index++) {
    await page.getByRole("button", { name: "\uc608\uc2dc \ub2f5\ubcc0 \uc790\ub3d9 \uc785\ub825" }).click();
    await page.getByRole("button", { name: /\uc124\uba85 \uc81c\ucd9c\ud558\uae30/ }).click();
    await page.locator(".v36-submit-footer").getByRole("button").last().click();
    if (await page.locator(".v36-result-hero").isVisible()) break;
  }
  await expect(page.locator(".v36-result-hero")).toBeVisible();
  await expect(page.locator(".v36-result-hero")).toContainText(/\uccb4\ud5d8|Mock|\uc608\uc2dc/);
  const elapsedMs = Date.now() - started;
  console.log("v4.2 explicit Mock", info.project.name, elapsedMs, "ms");
  expect(elapsedMs).toBeLessThan(180_000);
  expect(requests).toEqual([]);
});

test("student routes have no horizontal overflow at the demo widths", async ({ page }) => {
  test.setTimeout(90_000);
  for (const width of [360, 390, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: width === 1280 ? 720 : width === 1920 ? 1080 : 900 });
    for (const path of ["/", "/learn", "/materials", "/history", "/settings", "/instructor"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 ? [] :
        [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1)
          .slice(0, 12).map((e) => e.tagName + "." + e.getAttribute("class")));
      expect(overflow, `horizontal overflow at ${width}px on ${path}`).toEqual([]);
    }
  }
});
