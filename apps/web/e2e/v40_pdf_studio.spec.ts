import { expect, test } from "@playwright/test";

function buildBlankPdfBuffer(): Buffer {
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    "4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n",
    "5 0 obj\n<< /Length 0 >>\nstream\n\nendstream\nendobj\n",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

test.describe("Explain-It v4.0 — PDF-First Personal AI Learning Studio (V4-01 ~ V4-12)", () => {
  test("V4-01 & V4-02: PDF-First 홈(사전 과목 미노출·샘플 PDF 2종 명시) · 3+1 메인 메뉴 · /learn 리다이렉트", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto("/");

    // V4-01: PDF dropzone + 2 bundled real sample PDFs explicitly marked as 체험용 제작 자료
    await expect(
      page.getByRole("heading", { name: "읽었다고, 이해한 것은 아닙니다." }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "PDF 파일 선택하기" }),
    ).toBeVisible();
    await expect(
      page.locator(".v4-sample-btn").filter({ hasText: "운영체제 — 교착 상태(Deadlock)" }),
    ).toBeVisible();
    await expect(
      page.locator(".v4-sample-btn").filter({ hasText: "데이터베이스 — 트랜잭션과 ACID" }),
    ).toBeVisible();
    await expect(page.getByText("체험용 제작 자료").first()).toBeVisible();

    // No pre-built 4-subject / 32-concept catalog cards on Home
    await expect(page.locator(".v36-concept-card")).toHaveCount(0);

    // V4-02: 3+1 main navigation
    const mainNav = page.locator('nav[aria-label="메인 메뉴"] button');
    await expect(mainNav).toHaveCount(3);
    await expect(mainNav.nth(0)).toHaveText("홈");
    await expect(mainNav.nth(1)).toHaveText("내 강의실");
    await expect(mainNav.nth(2)).toHaveText("학습 기록");
    await expect(
      page.locator("aside").getByRole("button", { name: "설정", exact: true }),
    ).toBeVisible();

    // /learn redirects cleanly to /materials (empty studio shows upload dropzone, zero pre-built catalog)
    await page.goto("/learn");
    await expect(page).toHaveURL(/\/materials$/);
    await expect(
      page.getByRole("heading", { name: "나의 강의자료와 학습 공간" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "PDF 파일 선택하기" })).toBeVisible();
    await expect(page.locator(".v4-material-card")).toHaveCount(0);
  });

  test("V4-03 ~ V4-07: 실제 샘플 PDF → AI 로드맵 → PDF 원문 뷰어 → Stage 2 진단 → 불변 v2 기준 수정 → 교정 → Before/After 결과", async ({
    page,
  }) => {
    let externalCalls = 0;
    let evalCallCount = 0;
    const savedContracts: Record<string, unknown>[] = [];
    let latestDocumentId = "doc-os-deadlock";
    let latestConceptId = "";

    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (!/^https?:/.test(url) || new URL(url).hostname === "127.0.0.1") {
        return route.continue();
      }
      externalCalls += 1;
      return route.abort();
    });

    await page.route("**/api/v1/local/status", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ollama: {
            available: true,
            base_url: "http://127.0.0.1:11434",
            ollama_no_cloud_configured: true,
            installed_models: [
              { name: "qwen3:4b-instruct-2507-q4_K_M", digest: "sha256:qwen3v4", size: 2500000000 },
              { name: "qwen3-embedding:0.6b", digest: "sha256:embedv4", size: 600000000 },
            ],
            running_models: [],
          },
          reranker: {
            enabled: false,
            available: false,
            model_name: "BAAI/bge-reranker-v2-m3",
            device: "cpu",
            local_files_only: true,
          },
          indexed_documents: 1,
          total_documents: 1,
          concurrency_limit: 1,
        }),
      });
    });

    await page.route("**/api/v1/materials/index", async (route) => {
      const payload = route.request().postDataJSON() as { document_id: string; chunks: { id: string }[] };
      latestDocumentId = payload.document_id;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          document_id: payload.document_id,
          index_status: "READY",
          chunk_count: payload.chunks.length,
          embedded_chunk_count: payload.chunks.length,
          retrieval_mode: "hybrid_bm25_vector",
          embedding_model: "qwen3-embedding:0.6b",
          embedding_model_digest: "sha256:embedv4",
          embedding_dimension: 1024,
          elapsed_ms: 140,
        }),
      });
    });

    await page.route("**/api/v1/materials/blueprint", async (route) => {
      const payload = route.request().postDataJSON() as { document_id: string };
      latestDocumentId = payload.document_id;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          blueprint: {
            documentId: payload.document_id,
            inferredSubjectName: "운영체제",
            documentTitle: "운영체제 — 교착 상태(Deadlock)",
            summaryOneLine: "교착 상태의 4가지 필요조건과 해결 전략(예방·회피·탐지·회복)을 다루는 체험용 강의노트입니다.",
            samplingStrategy: "full_document",
            includedChunkCount: 3,
            totalChunkCount: 3,
            totalPages: 3,
            modelName: "qwen3:4b-instruct-2507-q4_K_M",
            durationMs: 1850,
            concepts: [
              {
                order: 1,
                title: "교착 상태와 4가지 필요조건",
                learningGoal: "교착 상태의 정의와 상호 배제·점유와 대기·비선점·순환 대기 4가지 필요조건을 설명할 수 있다.",
                explainQuestion: "교착 상태(Deadlock)가 무엇인지 정의하고, 발생하기 위한 4가지 필요조건을 설명해 주세요.",
                sourcePages: [1],
                anchorChunkIds: [`${payload.document_id}-c1`],
              },
              {
                order: 2,
                title: "은행원 알고리즘과 회피 전략",
                learningGoal: "안전 상태(Safe State)와 은행원 알고리즘의 원리를 설명할 수 있다.",
                explainQuestion: "교착 상태 회피 전략에서 안전 상태가 무엇이며 은행원 알고리즘은 어떻게 동작하는지 설명해 주세요.",
                sourcePages: [2, 3],
                anchorChunkIds: [`${payload.document_id}-c2`],
              },
            ],
          },
        }),
      });
    });

    await page.route("**/api/v1/materials/prepare-concept", async (route) => {
      const payload = route.request().postDataJSON() as {
        concept_id: string;
        concept_title: string;
        subject_id: string;
        explain_question?: string;
        document_ids: string[];
      };
      latestConceptId = payload.concept_id;
      const contract = {
        contractId: `local-contract-${payload.concept_id}`,
        version: 1,
        conceptId: payload.concept_id,
        subjectId: payload.subject_id,
        questionId: `q-${payload.concept_id}`,
        questionText:
          payload.explain_question ||
          "교착 상태(Deadlock)가 무엇인지 정의하고, 발생하기 위한 4가지 필요조건을 설명해 주세요.",
        phase: "EXPLAIN",
        rubricId: `rubric-${payload.concept_id}`,
        rubricVersion: "LOCAL-V1",
        rubricScope: "full_explanation",
        learningGoal: "교착 상태의 정의와 4가지 필요조건 설명",
        trustLevel: "auto_verified_from_pdf",
        criteria: [
          {
            id: "DL-R1",
            keyword: "교착 상태의 정의",
            description: "둘 이상의 프로세스가 서로 상대방의 자원을 기다리며 무한 대기하는 상태",
            required: true,
            weight: 35,
            evidenceIds: [`${latestDocumentId}-c1`],
            sourceQuote: "둘 이상의 프로세스가 서로 상대방이 점유하고 있는 자원을 기다리며 무한정 대기하는 상태",
          },
          {
            id: "DL-R2",
            keyword: "4가지 필요조건(Coffman)",
            description: "상호 배제, 점유와 대기, 비선점, 순환 대기 모두 동시 성립",
            required: true,
            weight: 35,
            evidenceIds: [`${latestDocumentId}-c1`],
            sourceQuote: "상호 배제, 점유와 대기, 비선점, 순환 대기",
          },
          {
            id: "DL-R3",
            keyword: "조건 중 하나라도 불성립 시 미발생",
            description: "네 가지 조건 중 하나만 성립하지 않아도 교착 상태가 발생하지 않음",
            required: false,
            weight: 30,
            evidenceIds: [`${latestDocumentId}-c1`],
            sourceQuote: "네 가지 조건 중 하나라도 성립하지 않으면 교착 상태는 발생하지 않는다",
          },
        ],
        evidenceSnapshotIds: [`${latestDocumentId}-c1`],
        documentVersions: [
          { documentId: latestDocumentId, version: 1, contentHash: "hash-os-v4" },
        ],
        groundingReport: {
          passed: true,
          questionAligned: true,
          requiredCriteriaPreserved: true,
          verifiedCriterionCount: 3,
          totalCriterionCount: 3,
          quoteCoverageThreshold: 0.65,
          lexicalSupportThreshold: 0.25,
          items: [],
          failureReasons: [],
          disclaimer:
            "PDF 원문 인용과 구조 검사를 통과한 AI 생성 기준입니다. 의미적 완전성을 보장하지 않으므로 진단 후 직접 수정할 수 있습니다.",
        },
        contentHash: "hash-contract-os-v1",
        createdAt: "2026-12-10T03:00:00.000Z",
      };
      if (!savedContracts.some((c) => c.contractId === contract.contractId && c.version === 1)) {
        savedContracts.push(contract);
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          contract,
          autoConfirmed: true,
          groundingReport: contract.groundingReport,
        }),
      });
    });

    await page.route(/\/api\/v1\/contracts(\?.*)?$/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ contracts: savedContracts }),
      });
    });

    await page.route("**/api/v1/contracts/confirm", async (route) => {
      const req = route.request().postDataJSON() as Record<string, unknown>;
      const v2Contract = {
        contractId: String(req.contract_id || `local-contract-${latestConceptId}`),
        version: 2,
        conceptId: String(req.concept_id || latestConceptId),
        subjectId: String(req.subject_id || "subj-os"),
        questionId: `q-${latestConceptId}`,
        questionText: String(req.question_text),
        phase: "EXPLAIN",
        rubricId: `rubric-${latestConceptId}`,
        rubricVersion: "LOCAL-V2",
        rubricScope: "full_explanation",
        trustLevel: "user_reviewed_material",
        criteria: req.criteria,
        evidenceSnapshotIds: [`${latestDocumentId}-c1`],
        documentVersions: [{ documentId: latestDocumentId, version: 1, contentHash: "hash-os-v4" }],
        contentHash: "hash-contract-os-v2",
        createdAt: "2026-12-10T03:05:00.000Z",
      };
      savedContracts.push(v2Contract);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ contract: v2Contract }),
      });
    });

    await page.route("**/api/v1/local/evaluate", async (route) => {
      evalCallCount += 1;
      const isSecond = evalCallCount >= 2;
      const approvedSources = [
        {
          id: `${latestDocumentId}-c1`,
          page: "1쪽",
          text: "교착 상태는 둘 이상의 프로세스가 서로 상대방이 점유하고 있는 자원을 기다리며 무한정 대기하는 상태이며, 상호 배제·점유와 대기·비선점·순환 대기의 4가지 조건이 동시에 성립해야 발생한다.",
        },
      ];
      const rubricItems = [
        {
          id: "DL-R1",
          keyword: "교착 상태의 정의",
          weight: 35,
          required: true,
          evidenceIds: [`${latestDocumentId}-c1`],
        },
        {
          id: "DL-R2",
          keyword: "4가지 필요조건(Coffman)",
          weight: 35,
          required: true,
          evidenceIds: [`${latestDocumentId}-c1`],
        },
        {
          id: "DL-R3",
          keyword: "조건 중 하나라도 불성립 시 미발생",
          weight: 30,
          required: false,
          evidenceIds: [`${latestDocumentId}-c1`],
        },
      ];

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          runId: `run-v4-${evalCallCount}`,
          retrievalMode: "hybrid_only",
          contractSource: "auto_verified_from_pdf",
          contractId: `local-contract-${latestConceptId}`,
          contractVersion: 1,
          questionText:
            "교착 상태(Deadlock)가 무엇인지 정의하고, 발생하기 위한 4가지 필요조건을 설명해 주세요.",
          evidenceSnapshotId: "snap-v4-os",
          rubricId: `local-contract-${latestConceptId}`,
          rubricVersion: "LOCAL-V1",
          rubricScope: "full_explanation",
          approvedSources,
          rubricItems,
          candidate: {
            rubricResults: isSecond
              ? [
                  {
                    rubricId: "DL-R1",
                    status: "MATCHED",
                    detail: "서로의 자원을 기다리며 무한 대기하는 상태를 정확히 설명했습니다.",
                    evidenceId: `${latestDocumentId}-c1`,
                    studentQuote: "서로 점유한 자원을 기다리며 무한 대기",
                  },
                  {
                    rubricId: "DL-R2",
                    status: "MATCHED",
                    detail: "4가지 필요조건(상호 배제, 점유와 대기, 비선점, 순환 대기)을 정확히 설명했습니다.",
                    evidenceId: `${latestDocumentId}-c1`,
                    studentQuote: "상호 배제, 점유와 대기, 비선점, 순환 대기",
                  },
                  {
                    rubricId: "DL-R3",
                    status: "MATCHED",
                    detail: "네 조건 중 하나라도 성립하지 않으면 발생하지 않음을 정확히 설명했습니다.",
                    evidenceId: `${latestDocumentId}-c1`,
                    studentQuote: "하나라도 성립하지 않으면 교착 상태는 발생하지 않습니다",
                  },
                ]
              : [
                  {
                    rubricId: "DL-R1",
                    status: "MATCHED",
                    detail: "교착 상태의 무한 대기 개념을 정확히 설명했습니다.",
                    evidenceId: `${latestDocumentId}-c1`,
                    studentQuote: "프로세스들이 서로 자원을 기다리며 멈추는 상태",
                  },
                  {
                    rubricId: "DL-R2",
                    status: "MISCONCEPTION",
                    detail: "선점이 가능할 때 교착 상태가 발생한다고 반대로 설명했습니다. 강제로 빼앗을 수 없는 '비선점'이 조건입니다.",
                    evidenceId: `${latestDocumentId}-c1`,
                    studentQuote: "강제로 자원을 빼앗을 수 있는 선점이 필요합니다",
                  },
                  {
                    rubricId: "DL-R3",
                    status: "MISSING",
                    detail: "4가지 조건 중 하나라도 성립하지 않으면 발생하지 않는다는 점이 빠져 있습니다.",
                    evidenceId: null,
                  },
                ],
            hasUnsupportedClaim: false,
            evidenceConflict: false,
            hintForNextStep: isSecond
              ? "핵심 개념을 모두 정확히 설명했어요. 다음 개념으로 넘어가 보세요."
              : "자원을 강제로 빼앗을 수 있다면(선점) 교착 상태가 유지될까요? 비선점 조건과 4가지 필요조건의 관계를 다시 설명해 보세요.",
          },
          providerMetrics: {
            modelName: "qwen3:4b-instruct-2507-q4_K_M",
            modelDigest: "sha256:qwen3v4",
            totalDurationMs: 1420,
          },
          events: [
            {
              runId: `run-v4-${evalCallCount}`,
              sequence: 1,
              stage: "hybrid_fusion",
              stageLabel: "Hybrid Search (RRF)",
              status: "completed",
              elapsedMs: 95,
              summary: "내 PDF 강의자료 원문 1쪽 근거 확보",
            },
            {
              runId: `run-v4-${evalCallCount}`,
              sequence: 2,
              stage: "model_loading_and_extract",
              stageLabel: "로컬 AI 진단 후보 생성",
              status: "completed",
              elapsedMs: 1320,
              summary: "qwen3:4b-instruct-2507-q4_K_M",
            },
          ],
        }),
      });
    });

    // V4-03: 1-click real bundled sample PDF (os-deadlock-lecture.pdf) on Home
    await page.goto("/");
    await page
      .locator(".v4-sample-btn")
      .filter({ hasText: "운영체제 — 교착 상태(Deadlock)" })
      .click();

    // Auto-navigates to SCREEN 03 (MaterialDetailPage) after real pdfjs-dist extraction + mocked Local AI Blueprint
    await expect(page).toHaveURL(/\/materials\/.+/);
    await expect(page.getByText("체험용 제작 자료").first()).toBeVisible();
    await expect(page.getByText("AI 개념 로드맵 생성됨")).toBeVisible();
    await expect(page.getByText("전체 원문 분석")).toBeVisible();

    // V4-04: Spoiler-protected criteria hidden initially (collapsed <details>) + PDF 원문 보기 works with page pills
    await expect(
      page.getByText("둘 이상의 프로세스가 서로 상대방의 자원을 기다리며 무한 대기하는 상태"),
    ).not.toBeVisible();
    await page.getByRole("button", { name: /PDF 원문 보기/ }).click();
    await expect(page.locator(".v4-source-viewer")).toBeVisible();
    await expect(page.locator(".v4-source-viewer")).toContainText("교착 상태");
    await page.locator(".v4-source-viewer").getByRole("button", { name: "2쪽", exact: true }).click();
    await expect(page.locator(".v4-source-viewer")).toContainText("2쪽");
    await page.getByRole("button", { name: /PDF 원문 닫기/ }).click();

    // V4-05: Start Concept #1 -> Focus Mode (SCREEN 04)
    const firstCard = page
      .locator(".v4-roadmap-card")
      .filter({ hasText: "교착 상태와 4가지 필요조건" });
    await firstCard.getByRole("button", { name: /설명 시작/ }).click();
    await expect(page).toHaveURL(/\/learn\/session\/.+/);
    await expect(page.locator(".v36-focus-bar")).toBeVisible();
    // Hints blocked in EXPLAIN
    await expect(page.getByRole("button", { name: /힌트 보기/ })).toHaveCount(0);
    // Live AI sample-fill blocked
    await expect(page.getByRole("button", { name: "예시 답변 자동 입력" })).toHaveCount(0);

    // Submit flawed explanation -> SCREEN 05 Diagnosis
    await page
      .getByRole("textbox", { name: "나의 설명" })
      .fill(
        "교착 상태는 프로세스들이 서로 자원을 기다리며 멈추는 상태이고 강제로 자원을 빼앗을 수 있는 선점이 필요합니다.",
      );
    await page.getByRole("button", { name: /설명 제출하기/ }).click();

    await expect(page.getByText("조금 더 생각해 볼 부분이 있어요.")).toBeVisible();
    await expect(page.getByText("PDF 원문 기반 AI 기준 · v1")).toBeVisible();
    await expect(page.locator(".v36-diagnosis-3grid")).toContainText("교착 상태의 정의");
    await expect(page.locator(".v36-diagnosis-3grid")).toContainText("4가지 필요조건(Coffman)");
    await expect(page.locator(".v36-diagnosis-3grid")).toContainText("조건 중 하나라도 불성립 시 미발생");

    // V4-07: Self-correction (REVISE on same v1 contract) -> Re-explanation -> Pass!
    await page.getByRole("button", { name: /다시 설명하기/ }).click();
    await expect(page.locator(".revision-coach")).toContainText("비선점 조건");
    await page.getByRole("button", { name: /힌트 보기/ }).click();
    await page
      .getByRole("textbox", { name: "나의 설명" })
      .fill(
        "교착 상태는 둘 이상의 프로세스가 서로 점유한 자원을 기다리며 무한 대기하는 상태이며, 상호 배제, 점유와 대기, 비선점, 순환 대기가 모두 성립해야 발생하고 하나라도 성립하지 않으면 교착 상태는 발생하지 않습니다.",
      );
    await page.getByRole("button", { name: /설명 제출하기/ }).click();
    await expect(page.getByText("핵심 개념을 충분히 설명했어요.")).toBeVisible();

    // V4-06 (P1): Post-diagnosis immutable v2 rubric edit preserves v1 untouched
    await page.getByRole("button", { name: /기준 수정 \(v2\)/ }).click();
    await expect(page.getByText("기존 v1 기록 불변 보존")).toBeVisible();
    await page.getByLabel("수정 항목 1 제목").fill("교착 상태의 정확한 정의");
    await page.getByRole("button", { name: /새 버전\(v2\)으로 저장/ }).click();
    await expect(
      page.getByText(/내가 검토한 기준 v2을 저장했어요 \(이전 v1 기록 보존됨\)/),
    ).toBeVisible();

    // Flagship Before/After Result (SCREEN 07 — apples-to-apples v1 vs v1 comparison!)
    await page.getByRole("button", { name: /결과 확인하기/ }).click();

    await expect(page.locator(".v36-result-hero")).toContainText("한 단계 더 이해했어요!");
    await expect(page.locator(".v36-transition-list")).toContainText("오개념 → 교정 확인");
    await expect(page.locator(".v36-answer-compare-grid")).toContainText("처음 쓴 설명 (Before)");
    await expect(page.locator(".v36-answer-compare-grid")).toContainText("다시 쓴 설명 (After)");
    expect(externalCalls).toBe(0);
  });

  test("V4-08: 손상된 PDF 및 이미지 스캔 PDF 업로드 시 정직한 오류 안내와 텍스트 붙여넣기 복구 전환", async ({
    page,
  }) => {
    await page.goto("/");

    // 1. Corrupted PDF
    await page.locator('input[type="file"]').setInputFiles({
      name: "broken.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("NOT_A_PDF_HEADER"),
    });
    await expect(page.getByRole("alert")).toContainText(/올바른 PDF 헤더를 찾을 수 없습니다/);

    // 2. Empty/image-scan PDF -> OCR unsupported notice + 1-click switch to text paste
    await page.locator('input[type="file"]').setInputFiles({
      name: "scanned_slides.pdf",
      mimeType: "application/pdf",
      buffer: buildBlankPdfBuffer(),
    });
    await expect(page.getByRole("alert")).toContainText(/OCR\(이미지 문자 인식\)을 지원하지 않습니다/);
    await page.getByRole("button", { name: "텍스트 붙여넣기로 전환" }).click();
    await expect(page.getByPlaceholder(/공부한 강의 노트나 PDF/)).toBeVisible();
  });

  test("V4-09: 로컬 AI 오프라인 시 외부 API 미호출 · 규칙 기반 로드맵 및 자기점검 정직한 폴백", async ({
    page,
  }) => {
    let externalCalls = 0;
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (!/^https?:/.test(url) || new URL(url).hostname === "127.0.0.1") {
        return route.continue();
      }
      externalCalls += 1;
      return route.abort();
    });
    await page.route("**/api/v1/local/status", async (route) => {
      await route.fulfill({ status: 503, body: JSON.stringify({ detail: "offline" }) });
    });

    await page.goto("/");
    await page.getByRole("tab", { name: /텍스트 직접 붙여넣기/ }).click();
    await page.getByPlaceholder(/예: 운영체제 7주차/).fill("컴퓨터 네트워크 3주차 TCP");
    await page
      .getByPlaceholder(/공부한 강의 노트나 PDF/)
      .fill(
        "## 1. TCP 3-Way Handshake\nTCP는 SYN, SYN-ACK, ACK 세 단계를 거쳐 신뢰성 있는 연결을 수립합니다.\n\n## 2. 혼잡 제어(Congestion Control)\nSlow Start와 AIMD 알고리즘을 사용하여 네트워크 혼잡을 방지합니다.",
      );
    await page.getByRole("button", { name: /개념과 질문 자동 생성하기/ }).click();

    await expect(page).toHaveURL(/\/materials\/.+/);
    await expect(page.getByText("규칙 기반 개념 로드맵")).toBeVisible();
    await page.locator(".v4-roadmap-card").first().getByRole("button", { name: /설명 시작/ }).click();
    await page
      .getByRole("textbox", { name: "나의 설명" })
      .fill("TCP 3-Way Handshake는 SYN, SYN-ACK, ACK로 연결을 설정하는 과정입니다.");
    await page.getByRole("button", { name: /설명 제출하기/ }).click();
    await expect(page.getByText("자기점검 · 실제 AI 점수 없음")).toBeVisible();
    expect(externalCalls).toBe(0);
  });

  test("V4-10 & V4-11: 기존 사용자 기록 보존 · 시연 설정 워밍업 API 및 비상 Mock 시연 분리", async ({
    page,
  }) => {
    let warmupCalled = false;

    await page.addInitScript(() => {
      if (localStorage.getItem("__v410_seeded")) return;
      localStorage.setItem("__v410_seeded", "1");
      localStorage.setItem(
        "explain-it-local-ai-settings-v1",
        JSON.stringify({
          selectedChatModel: "qwen3:4b-instruct-2507-q4_K_M",
          selectedEmbedModel: "qwen3-embedding:0.6b",
          useReranker: false,
          numCtx: 4096,
          maxOutputTokens: 1024,
        }),
      );
      localStorage.setItem(
        "explain-it-demo-v1",
        JSON.stringify({
          version: 4,
          selectedScenarioId: "misconception",
          selectedConceptId: "acid",
          activeSessionId: null,
          sessions: [
            {
              id: "v36-preserved-session",
              scenarioId: "misconception",
              conceptId: "acid",
              learningMode: "deep",
              stepIndex: 1,
              status: "COMPLETED",
              hintLevel: 0,
              draft: "",
              selfScore: 70,
              mode: "free",
              origin: "user",
              attempts: [
                {
                  id: "v36-att-1",
                  conceptId: "acid",
                  stepIndex: 0,
                  phase: "EXPLAIN",
                  rubricScope: "full_explanation",
                  question: "ACID 설명",
                  answer: "v3.6 시절 보존되어야 할 기존 학습 기록입니다.",
                  selfScore: 70,
                  evaluatedAnswer: "v3.6 시절 보존되어야 할 기존 학습 기록입니다.",
                  isSampleAnswer: false,
                  evaluationSource: "mock_free_ungraded",
                  verificationStatus: "unverified_free_input",
                  assisted: false,
                  submittedAt: "2026-12-08T10:00:00.000Z",
                  evaluation: {
                    id: "v36-eval-1",
                    origin: "mock",
                    phase: "EXPLAIN",
                    rubricVersion: "DEMO-ACID-EXPLAIN-R2",
                    total: 4,
                    passed: false,
                    judgments: [],
                    summary: "시연 진단",
                    nextAction: "REVISE",
                  },
                },
              ],
              startedAt: "2026-12-08T09:55:00.000Z",
              updatedAt: "2026-12-08T10:00:00.000Z",
            },
          ],
        }),
      );
    });

    await page.route("**/api/v1/local/status", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ollama: {
            available: true,
            base_url: "http://127.0.0.1:11434",
            ollama_no_cloud_configured: true,
            installed_models: [{ name: "qwen3:4b-instruct-2507-q4_K_M" }],
            running_models: [],
          },
          reranker: { enabled: false, available: false, model_name: "", device: "cpu", local_files_only: true },
          indexed_documents: 0,
          total_documents: 0,
          concurrency_limit: 1,
        }),
      });
    });
    await page.route("**/api/v1/materials/index-list**", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ documents: [] }) });
    });
    await page.route(/\/api\/v1\/contracts(\?.*)?$/, async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ contracts: [] }) });
    });
    await page.route("**/api/v1/local/warmup", async (route) => {
      warmupCalled = true;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          warmedUp: true,
          modelName: "qwen3:4b-instruct-2507-q4_K_M",
          loadDurationMs: 1980,
          keepAlive: "15m",
        }),
      });
    });

    // V4-10: Existing v3.6 history preserved
    await page.goto("/history");
    await expect(page.getByText("ACID 트랜잭션")).toBeVisible();

    // V4-11: Settings > 시연 설정 Warmup button & explicit emergency Mock button
    await page.goto("/settings?tab=demo");
    await page.getByRole("button", { name: /로컬 모델 사전 워밍업/ }).click();
    await expect(page.getByText(/워밍업 완료 \(1980ms/)).toBeVisible();
    expect(warmupCalled).toBe(true);

    await page.getByRole("button", { name: /B\. 비상용 Mock 시연/ }).click();
    await expect(page).toHaveURL(/\/learn\/session\/.+/);
    await expect(page.locator(".v36-question-card")).toBeVisible();
  });

  test("V4-12: 6개 반응형 뷰포트(360·390·768·1024·1440·1920px)에서 v4.0 핵심 화면 가로 넘침 0px", async ({
    page,
  }) => {
    await page.route("**/api/v1/local/status", async (route) => {
      await route.fulfill({ status: 503, body: JSON.stringify({ detail: "offline" }) });
    });

    // Upload 1 real sample PDF so /materials and /materials/:docId have real content
    await page.goto("/");
    await page
      .locator(".v4-sample-btn")
      .filter({ hasText: "운영체제 — 교착 상태(Deadlock)" })
      .click();
    await expect(page).toHaveURL(/\/materials\/.+/);
    const detailUrl = new URL(page.url()).pathname;

    // Start 1 session so /learn/session/:id is also verified
    await page.locator(".v4-roadmap-card").first().getByRole("button", { name: /설명 시작/ }).click();
    await expect(page).toHaveURL(/\/learn\/session\/.+/);
    const sessionUrl = new URL(page.url()).pathname;

    const routes = ["/", "/materials", detailUrl, sessionUrl, "/history", "/settings"];
    for (const width of [360, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 820 });
      for (const routePath of routes) {
        await page.goto(routePath);
        await expect(page.locator("main")).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `overflow (${overflow}px) at ${width}px on ${routePath}`).toBeLessThanOrEqual(1);
      }
    }
  });
});
