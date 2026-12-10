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


test("a textless scan offers notes fallback without sending the scan to AI", async ({ page }) => {
  const api: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/")) api.push(path);
  });
  const contents = "0.4 g 20 20 80 50 re f";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>",
    "<< /Length " + contents.length + " >>\nstream\n" + contents + "\nendstream",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += (i + 1) + " 0 obj\n" + body + "\nendobj\n";
  });
  const xref = pdf.length;
  pdf += "xref\n0 5\n0000000000 65535 f \n" +
    offsets.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("") +
    "trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  await page.goto("/");
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator('input[type="file"]').setInputFiles({
    name: "synthetic-scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdf),
  });
  await page.getByRole("button", { name: "\ud544\uae30\ub098 \uc694\uc57d\uc73c\ub85c \ud559\uc2b5\ud558\uae30" }).click();
  await expect(page.getByRole("textbox", { name: /\uc790\ub8cc \uc81c\ubaa9/ })).toHaveValue("synthetic-scan");
  await expect(page.getByRole("status")).toContainText("\uc2a4\uce94 \uc774\ubbf8\uc9c0\ub294 \uc804\uc1a1\ud558\uc9c0 \uc54a\uc544\uc694");
  expect(api).toEqual([]);
});
