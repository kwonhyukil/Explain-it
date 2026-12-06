import { expect, test } from "@playwright/test";

test("STB-05 & STB-06: 실제 브라우저 2개 탭에서 동시 자료 등록 시 Web Locks 직렬화로 메타·청크 유실 없이 보존된다", async ({
  context,
}) => {
  const pageA = await context.newPage();
  const pageB = await context.newPage();

  for (const [p, title, body] of [
    [
      pageA,
      "분산합의 Raft 노트",
      "# Raft 합의 알고리즘\nRaft는 리더 선출과 로그 복제를 통해 분산 시스템의 일관성을 유지합니다.",
    ],
    [
      pageB,
      "B-Tree 인덱스 노트",
      "# B-Tree 인덱스 구조\nB-Tree는 균형 트리를 유지하여 O(log N) 탐색과 범위 검색을 효율적으로 지원합니다.",
    ],
  ] as const) {
    await p.goto("/workspace?tab=materials");
    await p.getByRole("tab", { name: /텍스트 직접 붙여넣기/ }).click();
    await p.getByPlaceholder(/예: LangGraph 3주차 실행 모델/).fill(title);
    await p.getByPlaceholder(/강의 슬라이드나 노트 내용을 붙여넣으세요/).fill(body);
    await p.getByRole("button", { name: /텍스트 추출 및 개념 후보 탐색/ }).click();
    await p.getByRole("button", { name: /개념 후보 검토하기/ }).click();
    await p.getByRole("button", { name: /질문 초안 확인/ }).click();
  }

  // Trigger concurrent IndexedDB + localStorage transaction writes from 2 tabs simultaneously!
  await Promise.all([
    pageA.getByRole("button", { name: /강의자료 및 개념 저장/ }).click(),
    pageB.getByRole("button", { name: /강의자료 및 개념 저장/ }).click(),
  ]);

  await expect(pageA.getByText("영구 저장 완료")).toBeVisible();
  await expect(pageB.getByText("영구 저장 완료")).toBeVisible();

  // Reload to verify persistent workspace + IndexedDB has BOTH materials with zero lost update
  await pageA.reload();
  await expect(
    pageA.locator(".material-item").filter({ hasText: "분산합의 Raft 노트" }),
  ).toBeVisible();
  await expect(
    pageA.locator(".material-item").filter({ hasText: "B-Tree 인덱스 노트" }),
  ).toBeVisible();

  await pageA.close();
  await pageB.close();
});

test("v3.5 E2E: 로컬 AI 설정 → 자료 등록·로컬 색인 → 평가 계약 초안·확정 → 로컬 AI RAG 평가·실행 이벤트 → 기록/분석 출처 분리", async ({
  page,
}) => {
  const indexedDocs: Record<string, unknown>[] = [];
  const confirmedContracts: Record<string, unknown>[] = [];
  let geminiCalls = 0;

  await page.route("**/api/v1/evaluate", async (route) => {
    geminiCalls += 1;
    await route.abort();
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
            {
              name: "qwen2.5:3b",
              model: "qwen2.5:3b",
              digest: "sha256:3btest",
              size_bytes: 2000000000,
              parameter_size: "3B",
            },
            {
              name: "bge-m3:latest",
              model: "bge-m3:latest",
              digest: "sha256:bgetest",
              size_bytes: 1200000000,
            },
          ],
          running_models: [],
        },
        reranker: {
          enabled: true,
          available: false,
          model_name: "BAAI/bge-reranker-v2-m3",
          device: "cpu",
          local_files_only: true,
          error: "local cache not found",
        },
        indexed_documents: indexedDocs.length,
        total_documents: indexedDocs.length,
        default_chat_model: "qwen2.5:3b",
        default_embed_model: "bge-m3:latest",
        concurrency_limit: 1,
      }),
    });
  });

  await page.route("**/api/v1/materials/index-list**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ documents: indexedDocs }),
    });
  });

  await page.route("**/api/v1/materials/index", async (route) => {
    const body = route.request().postDataJSON() as {
      document_id: string;
      subject_id: string;
      title: string;
      document_version: number;
      content_hash: string;
      chunks: { chunk_id: string }[];
    };
    const statusObj = {
      document_id: body.document_id,
      subject_id: body.subject_id,
      title: body.title,
      document_version: body.document_version,
      content_hash: body.content_hash,
      index_status: "READY",
      total_chunks: body.chunks.length,
      indexed_chunks: body.chunks.length,
      embedding_model: "bge-m3:latest",
      embedding_dimension: 1024,
      error_message: null,
      updated_at: "2026-12-06T10:00:00Z",
    };
    const existingIdx = indexedDocs.findIndex(
      (d) => d.document_id === body.document_id,
    );
    if (existingIdx >= 0) indexedDocs[existingIdx] = statusObj;
    else indexedDocs.push(statusObj);

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        status: statusObj,
        chunk_ids: body.chunks.map((c) => c.chunk_id),
        embed_duration_ms: 42,
      }),
    });
  });

  await page.route("**/api/v1/contracts/draft", async (route) => {
    const body = route.request().postDataJSON() as {
      concept_id: string;
      subject_id: string;
      document_ids: string[];
      concept_title: string;
    };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        draft: {
          draftId: "draft-e2e-1",
          conceptId: body.concept_id,
          subjectId: body.subject_id,
          questionText: `${body.concept_title}의 핵심 상태 저장 역할을 설명해 보세요.`,
          phase: "EXPLAIN",
          rubricScope: "full_explanation",
          criteria: [
            {
              id: "LC-1",
              keyword: "체크포인트 스냅샷",
              description: "각 super-step마다 그래프 상태를 스냅샷으로 저장함을 설명",
              weight: 60,
              required: true,
              evidenceIds: ["chunk-e2e-1"],
            },
            {
              id: "LC-2",
              keyword: "실행 재개(thread_id)",
              description: "thread_id 기반으로 중단된 실행을 복구함을 설명",
              weight: 40,
              required: false,
              evidenceIds: ["chunk-e2e-1"],
            },
          ],
          possibleMisconceptions: ["캐시와 혼동"],
          transferQuestion: "장애 복구 상황에서 Checkpointer를 어떻게 활용하나요?",
          selfCheckPrompts: ["스냅샷 저장 시점을 설명했나요?"],
          evidenceSnapshotIds: ["chunk-e2e-1"],
          documentVersions: [
            { documentId: body.document_ids[0], version: 1, contentHash: "h1" },
          ],
          trustLevel: "draft_unapproved",
          modelName: "qwen2.5:3b",
          createdAt: "2026-12-06T10:00:00Z",
        },
      }),
    });
  });

  await page.route("**/api/v1/contracts/confirm", async (route) => {
    const body = route.request().postDataJSON() as {
      concept_id: string;
      subject_id: string;
      question_text: string;
      criteria: {
        id: string;
        keyword: string;
        description: string;
        weight: number;
        required: boolean;
        evidenceIds: string[];
      }[];
      document_ids: string[];
    };
    const contract = {
      contractId: "local-contract-e2e-1",
      version: 1,
      conceptId: body.concept_id,
      subjectId: body.subject_id,
      questionId: "q-local-e2e-1",
      questionText: body.question_text,
      phase: "EXPLAIN",
      rubricId: "local-contract-e2e-1",
      rubricVersion: "LOCAL-V1",
      rubricScope: "full_explanation",
      criteria: body.criteria,
      evidenceSnapshotIds: ["chunk-e2e-1"],
      documentVersions: [
        { documentId: body.document_ids[0], version: 1, contentHash: "h1" },
      ],
      trustLevel: "user_reviewed_material",
      contentHash: "ch-e2e",
      createdAt: "2026-12-06T10:01:00Z",
    };
    confirmedContracts.push(contract);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ contract }),
    });
  });

  await page.route(/\/api\/v1\/contracts(\?.*)?$/, async (route) => {
    const url = new URL(route.request().url());
    const cid = url.searchParams.get("concept_id");
    const filtered = cid
      ? confirmedContracts.filter((c) => c.conceptId === cid)
      : confirmedContracts;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ contracts: filtered }),
    });
  });

  await page.route("**/api/v1/runs/*/events**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ finished: true, cancelled: false, events: [] }),
    });
  });

  await page.route("**/api/v1/local/evaluate", async (route) => {
    const body = route.request().postDataJSON() as { run_id: string };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        runId: body.run_id,
        provider: "ollama",
        contractSource: "user_reviewed_material",
        contractId: "local-contract-e2e-1",
        contractVersion: 1,
        evidenceSnapshotId: "snap-e2e-1",
        retrievalMode: "hybrid_only",
        rubricId: "local-contract-e2e-1",
        rubricVersion: "LOCAL-V1",
        rubricScope: "full_explanation",
        approvedSources: [
          {
            id: "chunk-e2e-1",
            page: "p.1",
            text: "Checkpointer saves graph state snapshots per super-step and resumes via thread_id.",
          },
        ],
        rubricItems: [
          {
            id: "LC-1",
            keyword: "체크포인트 스냅샷",
            weight: 60,
            required: true,
            evidenceIds: ["chunk-e2e-1"],
          },
          {
            id: "LC-2",
            keyword: "실행 재개(thread_id)",
            weight: 40,
            required: false,
            evidenceIds: ["chunk-e2e-1"],
          },
        ],
        candidate: {
          rubricResults: [
            {
              rubricId: "LC-1",
              status: "MATCHED",
              evidenceId: "chunk-e2e-1",
              detail: "각 super-step 상태 스냅샷 저장을 정확히 설명했습니다.",
            },
            {
              rubricId: "LC-2",
              status: "MISSING",
              evidenceId: null,
              detail: "thread_id 기반 실행 재개 설명이 빠졌습니다.",
            },
          ],
          hasUnsupportedClaim: false,
          evidenceConflict: false,
          hintForNextStep: "thread_id로 중단 지점을 이어가는 원리를 보충해 보세요.",
        },
        providerMetrics: {
          modelName: "qwen2.5:3b",
          modelDigest: "sha256:3btest",
          tokensPerSecond: 48.2,
        },
        events: [
          {
            runId: body.run_id,
            sequence: 1,
            stage: "validate_request",
            stageLabel: "요청 검증",
            status: "completed",
            elapsedMs: 2,
            summary: "요청 형식 검증 완료",
          },
          {
            runId: body.run_id,
            sequence: 2,
            stage: "hybrid_fusion",
            stageLabel: "Hybrid Search (RRF)",
            status: "completed",
            elapsedMs: 14,
            summary: "키워드·벡터 결합 상위 근거 추출",
          },
          {
            runId: body.run_id,
            sequence: 3,
            stage: "model_loading_and_extract",
            stageLabel: "로컬 LLM 후보 생성",
            status: "completed",
            elapsedMs: 410,
            summary: "qwen2.5:3b 구조화 평가 후보 추출 완료",
          },
        ],
        holdForcedReason: null,
      }),
    });
  });

  // 1. Guide page: verify Local AI settings, external API non-usage badge, and select model
  await page.goto("/guide");
  await expect(page.getByText("외부 유료 API 미사용", { exact: true })).toBeVisible();
  await expect(page.getByText("Ollama 연결됨")).toBeVisible();
  await expect(page.getByText("미설치 · hybrid_only 폴백")).toBeVisible();
  await page
    .getByLabel("로컬 평가 모델 (설치된 모델만 표시)")
    .selectOption("qwen2.5:3b");

  // 2. Upload text material & run Local RAG Index
  await page.goto("/workspace?tab=materials");
  await page.getByRole("tab", { name: /텍스트 직접 붙여넣기/ }).click();
  await page
    .getByPlaceholder(/예: LangGraph 3주차 실행 모델/)
    .fill("Checkpointer 아키텍처 노트");
  await page
    .getByPlaceholder(/강의 슬라이드나 노트 내용을 붙여넣으세요/)
    .fill(
      "# Checkpointer 핵심 원리\nCheckpointer는 각 super-step 종료 시 그래프 상태 스냅샷을 저장합니다.\nthread_id를 이용해 중단된 대화를 정확히 복구하고 재개할 수 있습니다.",
    );
  await page.getByRole("button", { name: /텍스트 추출 및 개념 후보 탐색/ }).click();
  await page.getByRole("button", { name: /개념 후보 검토하기/ }).click();
  await page.getByRole("button", { name: /질문 초안 확인/ }).click();
  await page.getByRole("button", { name: /강의자료 및 개념 저장/ }).click();
  await expect(page.getByText("영구 저장 완료")).toBeVisible();

  // Trigger Local Index on the saved material
  const materialCard = page
    .locator(".material-item")
    .filter({ hasText: "Checkpointer 아키텍처 노트" });
  await expect(materialCard).toContainText("미색인");
  await materialCard.getByRole("button", { name: "로컬 색인" }).click();
  await expect(materialCard).toContainText(/색인 완료 \(1\/1 청크\)/);

  // 3. Draft -> Review -> Confirm Local AI Evaluation Contract
  const contractSection = page.locator('section[aria-label="로컬 AI 평가 계약 구성"]');
  await contractSection.getByRole("button", { name: /초안 생성 \(로컬 AI\)/ }).click();
  await expect(
    contractSection.getByText("미승인 초안 (확정 전 평가에 사용 불가)"),
  ).toBeVisible();
  await expect(contractSection.getByText("가중치 합계: 100/100")).toBeVisible();
  await contractSection.getByRole("button", { name: /평가 계약 확정/ }).click();
  await expect(contractSection.getByText("확정됨 · v1")).toBeVisible();
  await expect(
    contractSection.getByText("사용자 검토 기준 · 공식/교수자 승인 아님").first(),
  ).toBeVisible();

  // 4. Start session from confirmed contract & evaluate in Local AI mode
  await contractSection
    .getByRole("button", { name: /로컬 AI로 학습하기/ })
    .click();
  await expect(page).toHaveURL(/\/session\//);

  // Switch topbar mode to 로컬 AI
  await page
    .locator(".mode-switch")
    .getByRole("button", { name: "로컬 AI" })
    .click();
  await expect(
    page.getByText(/로컬 AI 모드 \(Ollama\)/),
  ).toBeVisible();
  await expect(
    page.getByText(/사용자 검토 자료 계약 v1/),
  ).toBeVisible();

  await page
    .getByRole("textbox", { name: "나의 설명" })
    .fill("Checkpointer는 각 super-step 끝날 때 그래프 상태를 스냅샷으로 저장하는 구성요소입니다.");
  await page.getByRole("button", { name: /설명 제출하기/ }).click();

  // Verify Local AI provenance, deterministic score (60/100 -> 6/10 RETRY), and real workflow events viewer
  await expect(page.getByText("로컬 AI (Ollama · qwen2.5:3b)")).toBeVisible();
  await expect(page.getByText("Hybrid (Reranker 미사용)")).toBeVisible();
  await expect(
    page.getByText(/사용자 검토 자료 계약 \(공식\/교수자 승인 아님\)/),
  ).toBeVisible();

  const wfPanel = page.locator(".workflow-events-panel");
  await expect(wfPanel).toBeVisible();
  await wfPanel.locator("summary").click();
  await expect(wfPanel).toContainText("hybrid_fusion");
  await expect(wfPanel).toContainText("model_loading_and_extract");

  // 5. Verify History & Analytics isolate Local AI from Gemini Live and Mock
  await page.goto("/history");
  await expect(page.getByRole("tab", { name: /로컬 AI 1/ })).toBeVisible();
  await expect(page.getByRole("tab", { name: /실제 AI 0/ })).toBeVisible();
  await page.getByRole("tab", { name: /로컬 AI 1/ }).click();
  await expect(page.getByText("로컬 AI 평가 (Ollama)").first()).toBeVisible();

  await page.goto("/analytics");
  await page.getByRole("tab", { name: /로컬 AI 1/ }).click();
  await expect(page.getByText("로컬 AI 기준").first()).toBeVisible();

  // Zero calls to Gemini paid API!
  expect(geminiCalls).toBe(0);
});

test("v3.5 E2E: Ollama 연결 실패 시 초안 보존·외부 API 미호출·자기점검 폴백 및 GPU 미지원(N/A) 정상 동작", async ({
  page,
}) => {
  let geminiCalls = 0;

  await page.route("**/api/v1/evaluate", async (route) => {
    geminiCalls += 1;
    await route.abort();
  });

  await page.route("**/api/v1/local/status", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ollama: {
          available: false,
          base_url: "http://127.0.0.1:11434",
          ollama_no_cloud_configured: true,
          installed_models: [],
          running_models: [],
          error_code: "OLLAMA_UNREACHABLE",
          error_message: "Ollama 서버가 실행 중이지 않습니다.",
        },
        reranker: {
          enabled: false,
          available: false,
          model_name: "BAAI/bge-reranker-v2-m3",
          device: "cpu",
          local_files_only: true,
        },
        indexed_documents: 0,
        total_documents: 0,
        concurrency_limit: 1,
      }),
    });
  });

  await page.route("**/api/v1/system/gpu", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        gpu: {
          available: false,
          error_code: "NVIDIA_SMI_NOT_FOUND",
          error_message: "nvidia-smi 명령을 찾을 수 없습니다 (CPU 환경).",
        },
        ollama: {
          available: false,
          base_url: "http://127.0.0.1:11434",
          ollama_no_cloud_configured: true,
          installed_models: [],
          running_models: [],
        },
        system: {
          active_ai_requests: 0,
          queued_ai_requests: 0,
          indexing_documents: 0,
          indexed_chunks_total: 0,
          recent_failures: [],
          last_run_metrics: null,
        },
      }),
    });
  });

  await page.route(/\/api\/v1\/contracts(\?.*)?$/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ contracts: [] }),
    });
  });

  await page.route("**/api/v1/local/evaluate", async (route) => {
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        detail: {
          code: "OLLAMA_UNREACHABLE",
          message: "로컬 Ollama 서버에 연결할 수 없습니다. 답변은 보존되었습니다.",
        },
      }),
    });
  });

  // Default mode must remain Mock ("체험 모드")
  await page.goto("/guide");
  await expect(
    page.locator(".mode-switch").getByRole("button", { name: "체험 모드" }),
  ).toHaveAttribute("aria-pressed", "true");

  // GPU unavailable (N/A) degrades gracefully when monitor is opened
  await page.getByRole("button", { name: "GPU · 시스템 모니터 열기" }).click();
  await expect(page.getByText("GPU 미감지 / N/A")).toBeVisible();

  // Start self-check concept, pre-select a model in localStorage, switch to 로컬 AI, hit Ollama 503 -> preserve draft & fallback to SelfCheck!
  await page.evaluate(() => {
    localStorage.setItem(
      "explain-it-local-ai-settings-v1",
      JSON.stringify({
        selectedChatModel: "qwen2.5:3b",
        selectedEmbedModel: "",
        useReranker: false,
        numCtx: 4096,
        maxOutputTokens: 1024,
      }),
    );
  });

  await page.goto("/learn");
  await page.getByRole("tab", { name: /AI Agent 및 LangGraph/ }).click();
  await page.getByRole("button", { name: /Reducer/ }).first().click();
  await page.getByRole("button", { name: /이 여정 시작하기/ }).click();

  await page
    .locator(".mode-switch")
    .getByRole("button", { name: "로컬 AI" })
    .click();

  const myDraft =
    "Reducer는 병렬 노드의 상태 업데이트 충돌을 막기 위해 병합 규칙을 정의하는 함수입니다.";
  await page.getByRole("textbox", { name: "나의 설명" }).fill(myDraft);
  await page.getByRole("button", { name: /설명 제출하기/ }).click();

  // Error shown, draft preserved, ZERO Gemini calls
  await expect(page.locator(".global-error")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "나의 설명" })).toHaveValue(myDraft);
  expect(geminiCalls).toBe(0);

  // Fallback to 자기점검 preserves the draft and shows SelfCheckPanel
  await page.getByRole("button", { name: "자기점검으로 전환" }).click();
  await expect(page.getByText(myDraft)).toBeVisible();
  await expect(page.locator(".self-check-row").first()).toBeVisible();
});
