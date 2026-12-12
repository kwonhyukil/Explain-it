import { expect, test } from "@playwright/test";

test("Gemini recovery preserves the PDF draft and opens a separate Mock session", async ({ page }) => {
  let evaluations = 0;
  let contract: object | undefined;
  const title = "합성 자료 트랜잭션";
  const question = "트랜잭션의 원자성을 자신의 말로 설명해 주세요.";
  const draft = "트랜잭션은 모든 변경을 함께 확정하거나 모든 변경을 되돌립니다.";
  page.on("dialog", (dialog) => dialog.accept());

  await page.route("**/api/v1/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    expect(pathname).not.toBe("/api/v1/local/status");
    if (pathname.endsWith("/materials/index")) {
      return route.fulfill({ json: { status: { index_status: "READY" }, chunk_ids: [] } });
    }
    if (pathname.endsWith("/materials/blueprint")) {
      const { document_id } = route.request().postDataJSON();
      return route.fulfill({ json: { blueprint: {
        documentId: document_id, documentTitle: title, inferredSubjectName: "데이터베이스",
        summaryOneLine: title, totalPages: 1, totalChunkCount: 1, includedChunkCount: 1,
        samplingStrategy: "full_document", modelName: "gemini-3.5-flash-lite",
        concepts: [{ order: 1, title, learningGoal: title, explainQuestion: question, sourcePages: [1], anchorChunkIds: [] }],
      } } });
    }
    if (pathname.endsWith("/materials/prepare-concept")) {
      const { concept_id, subject_id, document_ids } = route.request().postDataJSON();
      const groundingReport = { passed: true, items: [], failureReasons: [] };
      contract = {
        contractId: "test-contract", version: 1, conceptId: concept_id, subjectId: subject_id,
        questionId: "test-question", questionText: question, phase: "EXPLAIN", rubricScope: "full_explanation",
        rubricId: "test-rubric", rubricVersion: "v1", criteria: [], groundingReport,
        documentVersions: [{ documentId: document_ids[0], version: 1, contentHash: "test-pdf" }],
      };
      return route.fulfill({ json: { autoConfirmed: true, contract, groundingReport } });
    }
    if (pathname.endsWith("/contracts")) return route.fulfill({ json: { contracts: contract ? [contract] : [] } });
    if (pathname.endsWith("/local/evaluate")) {
      expect(route.request().postDataJSON()).toMatchObject({ ai_engine: "gemini", answer: draft });
      evaluations++;
      if (evaluations === 3) return route.abort("internetdisconnected");
      const timeout = evaluations === 2;
      return route.fulfill({ status: timeout ? 504 : 429, json: {
        detail: { code: timeout ? "GEMINI_TIMEOUT" : "GEMINI_RATE_LIMIT", message: "Fixture" },
      } });
    }
    return route.fulfill({ json: { events: [], documents: [] } });
  });

  await page.goto("/");
  await page.locator(".v4-sample-btn").first().click();
  await expect(page.getByRole("button", { name: "바로 설명 시작" })).toBeVisible();
  await expect(page.getByText(/평가 기준 확인 및 수정|자기점검 모드/)).toHaveCount(0);
  await page.getByRole("button", { name: "바로 설명 시작" }).click();
  const originalUrl = page.url();
  const editor = page.getByLabel("내 말로 설명하기");
  await editor.fill(draft);
  const layout = await page.locator(".v42-conversation").evaluate((element) => {
    const header = element.querySelector("header")!.getBoundingClientRect();
    const timeline = element.querySelector(".v42-timeline")!.getBoundingClientRect();
    const composer = element.querySelector(".v42-composer")!.getBoundingClientRect();
    return { separated: header.bottom <= timeline.top && timeline.bottom <= composer.top, visible: composer.bottom <= innerHeight };
  });
  expect(layout).toEqual({ separated: true, visible: true });
  await page.getByRole("button", { name: "설명 제출하기" }).click();
  await expect(page.getByRole("alert")).toContainText("Gemini 요청이 제한됐어요");
  await expect(editor).toHaveValue(draft);
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(page.getByRole("alert")).toContainText("Gemini 응답 시간이 초과됐어요");
  await expect(editor).toHaveValue(draft);
  await page.reload();
  await expect(editor).toHaveValue(draft);
  await page.getByRole("button", { name: "설명 제출하기" }).click();
  await expect(page.getByRole("alert")).toContainText("평가 서버에 연결할 수 없어요");
  await expect(editor).toHaveValue(draft);
  await page.getByRole("button", { name: "별도 체험 시작" }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await page.getByRole("button", { name: /B\. 비상용 Mock 시연/ }).click();
  await expect(page).not.toHaveURL(originalUrl);
  const original = await page.evaluate((url) => {
    const id = new URL(url).pathname.split("/").at(-1);
    const state = JSON.parse(localStorage.getItem("explain-it-demo-v1") ?? "{}");
    return state.sessions?.find((session: { id: string }) => session.id === id);
  }, originalUrl);
  expect(original).toMatchObject({ draft, attempts: [], status: "PAUSED" });
  expect(evaluations).toBe(3);
});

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
  await expect(page.getByRole("alert")).toContainText("운영자");
  await expect(page.getByText("Gemini project not confirmed")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "별도 체험 시작" })).toBeVisible();
  if (process.env.EXPLAIN_IT_CAPTURE === "1") {
    await page.getByRole("alert").evaluate(el => el.scrollIntoView({block:"center",behavior:"instant"}));
    await expect(page.getByRole("alert")).toBeInViewport({ratio:0.98});
    const clear = await page.evaluate(()=>document.querySelector('[role="alert"]')!.getBoundingClientRect().top >= document.querySelector(".v36-header")!.getBoundingClientRect().bottom);
    expect(clear).toBe(true);
    await page.screenshot({ path: "../../docs/v43-competition-edition/polish/after/15-fixture-error-" +
      (page.viewportSize()!.width < 600 ? "mobile" : "desktop") + ".png", fullPage: false });
  }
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
  await page.getByRole("textbox", { name: "필기가 없다면 학습할 키워드" }).fill("동시성 제어");
  await page.getByRole("button", { name: "키워드로 학습하기" }).click();
  await expect(page).toHaveURL(/\/learn\/session\//);
  await page.getByRole("textbox", { name: "나의 설명" }).fill("동시에 실행되는 작업의 결과가 충돌하지 않도록 제어합니다.");
  await page.getByRole("button", { name: "설명 제출하기" }).click();
  await expect(page.getByRole("heading", { name: "자기점검 체크리스트" })).toBeVisible();
  const saved = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("explain-it-demo-v1") ?? "{}");
    return state.sessions?.at(-1);
  });
  expect(saved).toMatchObject({
    conceptTitleSnapshot: "동시성 제어",
    attempts: [{ evaluationSource: "self_check", evaluation: null }],
  });
  expect(saved.materialId).toBeUndefined();
  expect(api).toEqual([]);
});
