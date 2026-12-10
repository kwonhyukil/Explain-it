import { expect, test } from "@playwright/test";

function buildValidPdfBuffer(pagesText: string[]): Buffer {
  const objects: string[] = [];
  const pageObjNums: number[] = [];
  const contentObjNums: number[] = [];
  let nextId = 4;
  for (let i = 0; i < pagesText.length; i++) {
    pageObjNums.push(nextId++);
    contentObjNums.push(nextId++);
  }
  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pagesText.length} >>\nendobj\n`,
  );
  objects.push(
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`,
  );
  for (let i = 0; i < pagesText.length; i++) {
    const pNum = pageObjNums[i];
    const cNum = contentObjNums[i];
    const lines = pagesText[i].split("\n").filter((l) => l.length > 0);
    const stream = lines
      .map((line, idx) => {
        const safe = line
          .replace(/\\/g, "\\\\")
          .replace(/\(/g, "\\(")
          .replace(/\)/g, "\\)");
        return `BT /F1 12 Tf 50 ${740 - idx * 20} Td (${safe}) Tj ET`;
      })
      .join("\n");
    objects.push(
      `${pNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${cNum} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${cNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
    );
  }
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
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

test("Persona A: 처음 사용하는 학생이 과목을 만들고 자료를 등록해 첫 자기설명을 저장한다", async ({
  page,
}) => {
  await page.goto("/workspace?tab=subjects");
  await expect(
    page.getByRole("heading", { name: "나의 학습자료" }),
  ).toBeVisible();

  // 새 과목 생성
  await page.getByRole("button", { name: /새 과목 추가/ }).click();
  await page.getByPlaceholder(/예: 운영체제/).fill("운영체제");
  await page.getByRole("button", { name: "과목 생성" }).click();
  await expect(
    page.locator(".v36-subject-card").filter({ hasText: "운영체제" }),
  ).toBeVisible();

  // 자료 등록 (3단계 위저드: 텍스트 붙여넣기)
  await page.getByRole("tab", { name: /내 강의자료/ }).click();
  await page.getByRole("tab", { name: /텍스트 직접 붙여넣기/ }).click();
  await page
    .getByPlaceholder(/예: LangGraph 3주차/)
    .fill("운영체제 4주차 메모리 관리");
  await page
    .getByPlaceholder(/강의 슬라이드나 노트/)
    .fill(
      "## 1. 가상 메모리와 페이징\n가상 메모리는 물리 메모리보다 큰 프로세스를 실행하기 위해 주소를 페이지 단위로 매핑합니다.\n\n---\n\n## 2. 페이지 폴트\n페이지 폴트는 필요한 페이지가 물리 메모리에 없을 때 디스크에서 적재하는 인터럽트입니다.",
    );
  await page
    .getByRole("button", { name: /텍스트 추출 및 개념 후보 탐색/ })
    .click();

  // 2단계: 페이지별 추출 결과 + 규칙 기반 개념 후보 통합 확인
  await expect(page.getByText("텍스트 추출 완료")).toBeVisible();
  await page.getByRole("button", { name: "2쪽", exact: true }).click();
  await expect(page.locator(".extracted-text-box")).toContainText("페이지 폴트");
  await expect(page.getByText(/규칙 기반 학습 개념 후보/)).toBeVisible();

  // 3단계: 질문 확인 및 저장
  await page.getByRole("button", { name: /질문 초안 확인/ }).click();
  await expect(page.getByText(/템플릿 질문 초안/).first()).toBeVisible();
  await page.getByRole("button", { name: /강의자료 및 개념 저장/ }).click();
  await expect(page.getByText("저장 완료")).toBeVisible();

  // 바로 첫 자기설명 시작
  await page.getByRole("button", { name: /학습 시작하기/ }).click();
  await page
    .getByRole("textbox", { name: "나의 설명" })
    .fill(
      "가상 메모리는 프로세스 주소 공간을 페이지로 나누어 물리 메모리에 유연하게 매핑하는 기법입니다.",
    );
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(page.getByText("자기점검 · 실제 AI 점수 없음")).toBeVisible();
  await expect(
    page.getByText("운영체제 4주차 메모리 관리").first(),
  ).toBeVisible();
});

test("Persona B: 시험 준비 학생이 목표 날짜와 학습 계획을 등록하고 완료 상태를 관리한다", async ({
  page,
}) => {
  await page.goto("/workspace?tab=plans");
  await expect(
    page.getByRole("heading", { name: "개인 학습 목표 등록" }),
  ).toBeVisible();

  await page.getByPlaceholder(/중간고사 대비/).fill("기말고사 LangGraph 핵심");
  await page.locator("select").first().selectOption("ai-agent");
  await page.getByRole("button", { name: "Fan-out", exact: true }).click();
  await page.getByRole("button", { name: "Fan-in", exact: true }).click();
  await page.getByRole("button", { name: /학습 계획 등록하기/ }).click();

  await expect(page.getByText("기말고사 LangGraph 핵심")).toBeVisible();
  await expect(page.getByText(/규칙 기반 추정치/).first()).toBeVisible();
  await expect(page.getByText("완료 0/2개 (0%)")).toBeVisible();

  // 1개 개념 완료 토글
  await page
    .locator(".plan-checklist li")
    .first()
    .locator('input[type="checkbox"]')
    .check();
  await expect(page.getByText("완료 1/2개 (50%)")).toBeVisible();
});

test("Persona C: 큰 글씨 모드, 음성 미지원 폴백, 손상·이미지 스캔 PDF 오류 복구가 동작한다", async ({
  page,
}) => {
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
    delete (window as unknown as Record<string, unknown>)
      .webkitSpeechRecognition;
  });

  await page.goto("/settings");
  await page.getByRole("button", { name: /큰 글씨 켜기/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
  await expect(page.getByText(/음성 입력\(STT\): 미지원/)).toBeVisible();

  await page.goto("/workspace?tab=materials");
  // 1. 손상된 PDF 업로드 -> 오류 안내 표시
  await page.locator('input[type="file"]').setInputFiles({
    name: "corrupted.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("NOT_A_VALID_PDF_STREAM"),
  });
  await expect(page.getByRole("alert")).toContainText(
    /올바른 PDF 헤더를 찾을 수 없습니다/,
  );

  // 2. 이미지 스캔 PDF(텍스트 없음) 업로드 -> OCR 미지원 안내 + 텍스트 입력 전환 복구 버튼
  await page.locator('input[type="file"]').setInputFiles({
    name: "scan_only.pdf",
    mimeType: "application/pdf",
    buffer: buildValidPdfBuffer([""]),
  });
  await expect(page.getByRole("alert")).toContainText(
    /OCR\(이미지 문자 인식\)을 지원하지 않습니다/,
  );
  await page.getByRole("button", { name: "텍스트 입력으로 전환" }).click();
  await expect(page.getByPlaceholder(/강의 슬라이드나 노트/)).toBeVisible();
});

test("Persona D: AI Agent 학습자가 LangGraph Fan-out을 학습하고 공식 근거 확인 및 자기점검을 완료한다", async ({
  page,
}) => {
  await page.goto("/workspace?tab=subjects");
  await page
    .locator(".v36-subject-card")
    .filter({ hasText: "AI Agent 및 LangGraph" })
    .click();
  await page
    .locator(".ws-concept-row")
    .filter({ hasText: "Fan-out" })
    .first()
    .getByRole("button", { name: /학습 시작/ })
    .click();

  await expect(page.locator(".v36-question-card")).toContainText("Fan-out");
  await page
    .getByRole("textbox", { name: "나의 설명" })
    .fill(
      "Fan-out은 하나의 노드에서 여러 병렬 분기를 동시에 실행하는 패턴이며 동적 분기에는 Send API를 사용합니다.",
    );
  await page.getByRole("button", { name: /설명 제출하기/ }).click();

  await expect(page.getByText("자기점검 · 실제 AI 점수 없음")).toBeVisible();
  await expect(page.getByText(/LangGraph Official Docs/).first()).toBeVisible();

  const rows = page.locator(".self-check-row");
  const count = await rows.count();
  for (let i = 0; i < count; i++) {
    await rows.nth(i).getByRole("button", { name: "충분히 설명함" }).click();
  }
  await page.getByRole("button", { name: /응용 확인하기/ }).click();
  await expect(page.locator(".v36-question-card")).toContainText("PDF");

  await page.goto("/analytics");
  await expect(
    page.locator(".analytics-kpi").filter({ hasText: "자기점검 완료" }),
  ).toContainText("1개");
  await expect(
    page.locator(".analytics-kpi").filter({ hasText: "실제 AI 평가 완료" }),
  ).toContainText("0개");
});

test("Persona E: API Key와 외부 네트워크 없이 실제 PDF 텍스트 추출·저장 및 Live 모드 예시 자동 입력 차단이 동작한다", async ({
  page,
}) => {
  let externalRequests = 0;
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (!/^https?:/.test(url) || new URL(url).hostname === "127.0.0.1") {
      return route.continue();
    }
    externalRequests += 1;
    return route.abort();
  });

  await page.goto("/workspace?tab=materials");
  const pdfBuf = buildValidPdfBuffer([
    "1. LangGraph Architecture\nFan-out runs parallel branches in one Super-step using Send API.",
    "2. Fan-in and Checkpointer\nFan-in merges parallel updates via Reducer and Checkpointer saves thread_id.",
  ]);
  await page.locator('input[type="file"]').setInputFiles({
    name: "langgraph_real.pdf",
    mimeType: "application/pdf",
    buffer: pdfBuf,
  });

  await expect(page.getByText("텍스트 추출 완료")).toBeVisible();
  await expect(page.locator(".extracted-text-box")).toContainText("Fan-out");
  await page.getByRole("button", { name: "2쪽", exact: true }).click();
  await expect(page.locator(".extracted-text-box")).toContainText("Checkpointer");
  await expect(page.locator(".candidate-list")).toContainText("전공 용어 사전 일치");

  await page.getByRole("button", { name: /질문 초안 확인/ }).click();
  await page.getByRole("button", { name: /강의자료 및 개념 저장/ }).click();
  await expect(page.getByText("저장 완료")).toBeVisible();

  // FIX-01 브라우저 검증: Live AI 모드 전환 시 예시 답변 자동 입력 버튼이 제한된다
  await page.goto("/settings?tab=ai");
  await page.getByRole("radio", { name: /외부 AI/ }).click();
  await page.goto("/workspace?tab=subjects");
  await page
    .locator(".ws-concept-row")
    .filter({ hasText: "ACID 트랜잭션" })
    .getByRole("button", { name: /학습 시작/ })
    .click();
  await expect(page.getByRole("button", { name: "예시 답변 자동 입력" })).toHaveCount(
    0,
  );
  await expect(
    page.getByText(/실제 AI 평가에서는 예시 자동 입력이 비활성화돼요/),
  ).toBeVisible();

  expect(externalRequests).toBe(0);
});

test("Persona F: 이전 버전(v3) 학습 기록이 손실 없이 마이그레이션되고 신규 자료 등록과 공존한다", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("__seeded_v3")) return;
    localStorage.setItem("__seeded_v3", "1");
    const legacyV3 = {
      version: 3,
      selectedScenarioId: "misconception",
      selectedConceptId: "acid",
      activeSessionId: null,
      sessions: [
        {
          id: "legacy-session-01",
          scenarioId: "misconception",
          conceptId: "acid",
          learningMode: "deep",
          stepIndex: 1,
          status: "COMPLETED",
          hintLevel: 0,
          draft: "",
          selfScore: 80,
          mode: "free",
          origin: "user",
          attempts: [
            {
              id: "legacy-att-01",
              stepIndex: 0,
              phase: "EXPLAIN",
              question: "은행 계좌 이체 ACID 설명",
              answer: "이전 v3 버전에서 작성해 둔 소중한 자유 입력 기록입니다.",
              selfScore: 80,
              evaluatedAnswer: "예시 답변",
              isSampleAnswer: false,
              evaluationSource: "mock_free_ungraded",
              assisted: false,
              submittedAt: "2026-11-30T09:00:00.000Z",
              evaluation: {
                id: "legacy-eval-1",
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
          startedAt: "2026-11-30T08:55:00.000Z",
          updatedAt: "2026-11-30T09:00:00.000Z",
        },
      ],
    };
    localStorage.setItem("explain-it-demo-v1", JSON.stringify(legacyV3));
  });

  await page.goto("/history");
  await expect(page.getByText("ACID 트랜잭션")).toBeVisible();
  await page.getByRole("button", { name: /1\. 설명하기/ }).click();
  await expect(page.getByText("미검증 · 실제 평가 없음")).toBeVisible();
  await page
    .locator("details")
    .filter({ hasText: "내가 작성한 답변 보기" })
    .locator("summary")
    .click();
  await expect(
    page.getByText("이전 v3 버전에서 작성해 둔 소중한 자유 입력 기록입니다."),
  ).toBeVisible();

  // 신규 과목 등록 후에도 기존 기록 유지 확인
  await page.goto("/workspace?tab=subjects");
  await page.getByRole("button", { name: /새 과목 추가/ }).click();
  await page.getByPlaceholder(/예: 운영체제/).fill("알고리즘");
  await page.getByRole("button", { name: "과목 생성" }).click();
  await page.goto("/history");
  await expect(page.getByText("ACID 트랜잭션")).toBeVisible();
});
