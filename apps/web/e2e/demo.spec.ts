import { expect, test } from "@playwright/test";

test("오개념 → 근거 확인 → 힌트 → 교정 → 도움 없는 응용", async ({ page }) => {
  const errors: string[] = [];
  const externalRequests: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("request", (request) => {
    if (
      /^https?:/.test(request.url()) &&
      new URL(request.url()).hostname !== "127.0.0.1"
    ) {
      externalRequests.push(request.url());
    }
  });

  await page.goto("/");
  await page.getByRole("button", { name: /나의 이해도 확인하기/ }).click();
  await page
    .locator(".v36-concept-card")
    .filter({ hasText: "ACID 트랜잭션" })
    .getByRole("button", { name: /학습 시작/ })
    .click();

  await page
    .getByRole("textbox", { name: "나의 설명" })
    .fill("원자성은 전부 성공하거나 취소됩니다. 격리성도 설명합니다.");
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(page.getByText("조금 더 생각해 볼 부분이 있어요.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /트랜잭션 정의와 필요성 근거 보기/ }),
  ).toHaveClass(/match/);
  await page.getByRole("button", { name: /Isolation · 격리성 근거 보기/ }).click();
  await expect(page.getByText(/시연 체험용 개념 근거/).first()).toBeVisible();

  await page.getByRole("button", { name: /다시 설명하기/ }).click();
  await page.getByRole("button", { name: /힌트 보기/ }).click();
  await expect(page.getByText(/차감과 입금을 하나의 작업/)).toBeVisible();
  await page
    .getByRole("textbox", { name: "나의 설명" })
    .fill("원자성과 격리성의 역할을 구분해 다시 설명합니다.");
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(page.getByText("핵심 개념을 충분히 설명했어요.")).toBeVisible();
  await expect(page.getByText(/교정 확인 1/)).toBeVisible();
  await expect(page.getByText(/사용한 힌트:\s*1회/)).toBeVisible();

  await page.getByRole("button", { name: /응용 확인하기/ }).click();
  await expect(page.getByText(/응용 확인 단계에서는 힌트가 제공되지 않아요/)).toBeVisible();
  await page
    .getByRole("textbox", { name: "나의 설명" })
    .fill("부분 처리된 이체는 취소하고 원자성을 보장해야 합니다.");
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await page.getByRole("button", { name: /결과 확인하기/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test("HOLD는 총점과 통과를 보류한다", async ({ page }) => {
  await page.goto("/demo");
  await page
    .locator(".demo-card")
    .filter({ hasText: "근거 부족 · 판정 보류" })
    .getByRole("button", { name: /시작/ })
    .click();
  await page
    .getByRole("textbox", { name: "나의 설명" })
    .fill("두 사용자가 같은 좌석을 예약할 수 있습니다.");
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(
    page.getByRole("heading", { name: "현재 자료만으로는 정확하게 판단하기 어려워요." }),
  ).toBeVisible();
  await expect(page.getByText("점수 보류", { exact: true })).toBeVisible();
  await expect(page.getByText(/판정 보류 · 추가 확인 필요/)).toBeVisible();
});

test("중단·새로고침·재개와 데이터 초기화", async ({ page }) => {
  await page.goto("/demo");
  await page
    .locator(".demo-card")
    .filter({ hasText: "중단 후 재개" })
    .getByRole("button", { name: /시작/ })
    .click();
  await page
    .getByRole("textbox", { name: "나의 설명" })
    .fill("작성 중인 설명이 보존되어야 합니다.");
  await page.getByRole("button", { name: /저장하고 나가기/ }).click();
  await expect(page).toHaveURL("/");
  await page.reload();
  await expect(page.getByText("이어서 학습하기").first()).toBeVisible();
  await page.getByRole("button", { name: /이어서 학습하기/ }).click();
  await expect(page.getByText("여기까지 안전하게 저장했어요")).toBeVisible();
  await page.getByRole("button", { name: /이어서 학습하기/ }).first().click();
  await expect(page.getByRole("textbox", { name: "나의 설명" })).toHaveValue(
    "작성 중인 설명이 보존되어야 합니다.",
  );

  await page.goto("/demo");
  await page.getByRole("button", { name: /데모 데이터 초기화/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "초기화하기" }).click();
  await page.goto("/history");
  await expect(page.getByText("아직 학습 기록이 없어요")).toBeVisible();
});

test("모바일 화면에서 가로 넘침이 없다", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  for (const path of ["/", "/learn", "/workspace", "/history", "/analytics", "/demo", "/settings"]) {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow, `horizontal overflow on ${path}`).toBe(false);
  }
});

for (const [title, steps] of [
  ["첫 설명 성공", 2],
  ["설명 누락과 재설명", 3],
  ["응용 실패와 재교정", 4],
  ["자기평가 격차 분석", 3],
  ["취약 개념 분석", 3],
] as const) {
  test(`${title} 시나리오가 마지막 단계까지 진행된다`, async ({ page }) => {
    await page.goto("/demo");
    await page
      .locator(".demo-card")
      .filter({ hasText: title })
      .getByRole("button", { name: /시작/ })
      .click();
    for (let index = 0; index < steps; index++) {
      await page
        .getByRole("textbox", { name: "나의 설명" })
        .fill(`${title}의 ${index + 1}번째 시연 답변입니다.`);
      await page.getByRole("button", { name: /설명 제출하기/ }).click();
      await expect(page.getByText(/시연 예시 진단/).first()).toBeVisible();
      await page
        .locator(".v36-submit-footer")
        .getByRole("button")
        .last()
        .click();
    }
    await expect(page.locator(".v36-result-hero")).toBeVisible();
  });
}

test("개념 선택 시 관련 시나리오와 질문이 연결된다", async ({ page }) => {
  await page.goto("/learn");
  await page
    .locator(".v36-concept-card")
    .filter({ hasText: "데이터베이스 인덱스" })
    .getByRole("button", { name: /학습 시작/ })
    .click();
  await expect(page.locator(".v36-question-card")).toContainText("인덱스가 조회 성능");
});

test("초기화 대화상자는 키보드로 닫고 포커스를 복원한다", async ({ page }) => {
  await page.goto("/demo");
  const trigger = page.getByRole("button", { name: /데모 데이터 초기화/ });
  await trigger.click();
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "취소" }),
  ).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "초기화하기" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("샘플 강의자료 선택과 개념 추출로 학습을 시작한다", async ({ page }) => {
  await page.goto("/learn?tab=document");
  await page.getByRole("button", { name: /데이터베이스_07주차.pdf/ }).click();
  await expect(
    page.getByAltText(/데이터베이스_07주차.pdf 시연용 미리보기/),
  ).toBeVisible();
  await page.getByRole("textbox", { name: "학습 주제 입력" }).fill("ACID");
  await page.getByRole("button", { name: "샘플 개념 추출 시뮬레이션" }).click();
  await expect(
    page.getByText(/Transaction · Atomicity · Consistency/),
  ).toBeVisible();
  await page.getByRole("button", { name: "이 개념으로 학습 미션 시작" }).click();
  await expect(page.locator(".v36-question-card")).toContainText("지속성");
  await page.getByRole("button", { name: "예시 답변 자동 입력" }).click();
  await expect(page.getByRole("textbox", { name: "나의 설명" })).toHaveValue(
    /격리성은 실패한 이체/,
  );
});

test("임의 PDF에는 가상 분석 결과를 생성하지 않는다", async ({ page }) => {
  await page.goto("/learn?tab=document");
  await page.getByRole("button", { name: "샘플 개념 추출 시뮬레이션" }).click();
  await expect(page.getByText("사전 등록된 핵심 개념")).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: "unknown.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("demo"),
  });
  await expect(
    page.getByText(/등록된 샘플 강의자료만 분석 결과/),
  ).toBeVisible();
  await expect(page.getByText("사전 등록된 핵심 개념")).toHaveCount(0);
});

test("자유 입력은 보존하고 샘플 진단 대상과 구분한다", async ({ page }) => {
  await page.goto("/learn");
  await page
    .locator(".v36-concept-card")
    .filter({ hasText: "ACID 트랜잭션" })
    .getByRole("button", { name: /학습 시작/ })
    .click();
  await page
    .getByRole("textbox", { name: "나의 설명" })
    .fill("내가 직접 쓴 자유 답변입니다.");
  await expect(page.getByText("선택 안 함")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "나의 설명" })).toHaveValue(
    "내가 직접 쓴 자유 답변입니다.",
  );
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(page.getByText("미검증 · 실제 평가 없음")).toBeVisible();
  await expect(page.getByText("미선택", { exact: true })).toBeVisible();
  await page
    .locator("details")
    .filter({ hasText: "내가 작성한 답변 보기" })
    .locator("summary")
    .click();
  await expect(page.getByText("내가 직접 쓴 자유 답변입니다.")).toBeVisible();
});

test("샘플 학습 이력은 실제 체험과 구분하고 삭제할 수 있다", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: /샘플 이력 불러오기/ }).click();
  await page.goto("/history");
  await expect(
    page.getByText("샘플 학습 이력", { exact: false }).first(),
  ).toBeVisible();
  await page.goto("/demo");
  await page.getByRole("button", { name: "샘플 기록 삭제" }).click();
  await page.goto("/history");
  await expect(page.getByText("아직 학습 기록이 없어요")).toBeVisible();
});

test("응용 실패 후 새 상황 문제가 나온다", async ({ page }) => {
  await page.goto("/demo");
  await page
    .locator(".demo-card")
    .filter({ hasText: "응용 실패와 재교정" })
    .getByRole("button", { name: /시작/ })
    .click();
  for (const expected of ["쇼핑몰", "쇼핑몰", "공연 좌석"]) {
    await page.getByRole("button", { name: "예시 답변 자동 입력" }).click();
    await page.getByRole("button", { name: /설명 제출하기/ }).click();
    await page.locator(".v36-submit-footer").getByRole("button").last().click();
    await expect(page.locator(".v36-question-card")).toContainText(expected);
  }
});

test("외부 네트워크를 차단해도 샘플 학습 흐름이 동작한다", async ({ page }) => {
  let blocked = 0;
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).hostname === "127.0.0.1") {
      return route.continue();
    }
    blocked += 1;
    return route.abort();
  });
  await page.goto("/learn?tab=document");
  await page.getByRole("button", { name: "샘플 개념 추출 시뮬레이션" }).click();
  await page.getByRole("button", { name: "이 개념으로 학습 미션 시작" }).click();
  await page.getByRole("button", { name: "예시 답변 자동 입력" }).click();
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(page.getByText(/시연 예시 답변 진단/).first()).toBeVisible();
  expect(blocked).toBe(0);
});

test("초보자 온보딩, 빠른 자기평가, 맞춤형 꼬리 질문, 교정 전후 비교 및 출처 분리 흐름", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "읽었다고, 이해한 것은 아닙니다." }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /ACID 트랜잭션으로 바로 체험하기/ })
    .click();

  await page.getByRole("button", { name: /어느 정도 이해했어요/ }).click();
  await expect(page.getByText("60%", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "예시 답변 자동 입력" }).click();
  await page.getByRole("textbox", { name: "나의 설명" }).press("Control+Enter");
  await expect(page.getByText("조금 더 생각해 볼 부분이 있어요.")).toBeVisible();
  await expect(page.getByText(/시연 체험용 개념 근거/).first()).toBeVisible();

  await page.getByRole("button", { name: /다시 설명하기/ }).click();
  await expect(page.locator(".revision-coach")).toContainText("생각해 볼 질문");
  await expect(page.locator(".revision-coach")).toContainText("격리성");
  await page.getByRole("button", { name: "예시 답변 자동 입력" }).click();
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(page.getByText("+6점 성장")).toBeVisible();

  await page.getByRole("button", { name: /응용 확인하기/ }).click();
  await page.getByRole("button", { name: "예시 답변 자동 입력" }).click();
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await page.getByRole("button", { name: /결과 확인하기/ }).click();

  await expect(page.locator(".v36-result-hero")).toContainText("한 단계 더 이해했어요!");
  await expect(page.locator(".v36-score-compare-card")).toContainText("4/10");
  await expect(page.locator(".v36-score-compare-card")).toContainText("10/10");
  await expect(page.locator(".v36-score-delta-pill")).toContainText("+6점 성장");

  // 출처 분리: 체험 완주는 실제 AI 응용 검증 0/4에 합산되지 않음
  await page.goto("/analytics");
  await expect(
    page.locator(".analytics-kpi").filter({ hasText: "실제 AI 응용 검증" }),
  ).toContainText("0/4");
});

test("큰 글씨 모드가 유지되고 360px 모바일에서도 가로 넘침이 없다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/settings");
  await page.getByRole("button", { name: /큰 글씨 켜기/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
  for (const path of ["/", "/workspace", "/learn", "/history", "/analytics", "/settings"]) {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow, `large-text horizontal overflow on ${path}`).toBe(false);
  }
});

test("빠른 이해도 확인 전용 루브릭, 미검증 자유 입력 복습 제외 및 평가 항목별 맞춤형 복습 흐름", async ({
  page,
}) => {
  // 1. 빠른 확인 자유 입력은 미검증으로 구분되고 복습 추천을 생성하지 않는다
  await page.goto("/learn?mode=quick_check");
  await page
    .locator(".v36-concept-card")
    .filter({ hasText: "ACID 트랜잭션" })
    .getByRole("button", { name: /학습 시작/ })
    .click();
  await expect(page.locator(".v36-question-card")).toContainText("출금은 성공했지만");
  await page
    .getByRole("textbox", { name: "나의 설명" })
    .fill("출금만 성공했다면 전체 이체를 취소해 원상태로 돌려야 합니다.");
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await expect(page.getByText("미검증 · 실제 평가 없음")).toBeVisible();
  await expect(page.getByText("정확하게 이해한 개념")).toBeVisible();
  await expect(page.getByText(/DEMO-ACID-QUICK-R1/)).toBeVisible();
  await expect(page.locator(".judgments")).not.toContainText("Durability · 지속성");
  await expect(
    page.getByRole("button", { name: "집중 학습으로 이어가기" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /결과 확인하기/ }).click();
  await expect(page.locator(".v36-result-hero")).toBeVisible();

  await page.goto("/");
  await expect(page.getByText("오늘 다시 확인할 개념")).toHaveCount(0);

  // 2. 예시 답변으로 빠른 확인 진행 시 체험용 복습이 생성되고 맞춤형 복습 질문으로 진입한다
  await page.goto("/learn?mode=quick_check");
  await page
    .locator(".v36-concept-card")
    .filter({ hasText: "ACID 트랜잭션" })
    .getByRole("button", { name: /학습 시작/ })
    .click();
  await page.getByRole("button", { name: "예시 답변 자동 입력" }).click();
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await page.getByRole("button", { name: /결과 확인하기/ }).click();

  await page.goto("/");
  await expect(page.getByText("오늘 다시 확인할 개념")).toBeVisible();
  await expect(page.getByText("체험용", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: /다시 설명하기/ }).first().click();
  await expect(page.getByText("취약 개념 복습")).toBeVisible();
  await page.getByRole("button", { name: "예시 답변 자동 입력" }).click();
  await page.getByRole("button", { name: /설명 제출하기/ }).click();
  await page.getByRole("button", { name: /결과 확인하기/ }).click();
  await expect(page.locator(".v36-result-hero")).toBeVisible();

  await page.goto("/analytics");
  await expect(page.getByText("다음 복습 권장 개념")).toBeVisible();
  await page.getByRole("tab", { name: /실제 AI/ }).click();
  await expect(page.getByText("0개 답변 기록")).toBeVisible();

  await page.goto("/guide");
  await expect(
    page.getByRole("heading", { name: "설정", exact: true }),
  ).toBeVisible();
});

test("주요 반응형 폭(360·390·768·1024·1440·1920px)에서 가로 넘침이 없다", async ({
  page,
}) => {
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 820 });
    for (const path of [
      "/",
      "/workspace",
      "/learn",
      "/history",
      "/analytics",
      "/instructor",
      "/settings",
    ]) {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `overflow at ${width}px on ${path}`).toBe(false);
    }
  }
});
