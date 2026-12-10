# Explain-It v4.1 — Competition Final Edition
## Feature Freeze · UI/UX Polish · Demo Stabilization

> **읽었다고, 이해한 것은 아닙니다.** — *AI에게 배우는 것에서, AI에게 설명하는 것으로.*

---

## 1. 릴리스 목표 및 Feature Freeze 준수 현황

**Explain-It v4.1 Competition Final Edition (`v4_competition_final_polish`)**은 v4.0 (`v4_pdf_learning_studio`, 기준 커밋 `28b9483004c3bd77286d608a96e2f5c825ed5017`)에 구현된 기능을 동결(**Feature Freeze**)하고, 다음 세 가지 목표에만 집중해 경진대회 최종 제출 수준으로 완성도를 끌어올린 버전입니다.

1. **Premium AI Learning Studio 시각 완성도 향상 (SCREEN 01~10)**
2. **기존 v4.0 코드 리뷰 기반 핵심 안정화 4건 (`P0-01 ~ P0-04`) 해결**
3. **실제 로컬 Ollama 다중 문서 실측 검증 · 6종 뷰포트 시각 QA · 3분 시연 안정화**

### Feature Freeze 점검
- **100% 보존된 기능**: PDF 업로드·텍스트 추출(`pdfjs-dist`), 텍스트 붙여넣기, 체험용 샘플 PDF 2종, Two-Stage Just-in-Time 파이프라인, 로컬 AI(Ollama)·Hybrid RAG·PDF 원문 근거 연결, 결정론적 `PolicyEngine`, 역설명·오개념/누락 진단·교정·Before/After 비교, 불변 평가 기준 버전 관리(`v1→v2`), 학습 기록·복습, 실제 AI와 Mock 출처 분리, 기존 사용자 데이터 및 레거시 URL 호환.
- **신규 개발 금지 범위 준수**: 신규 AI Agent/LangGraph 재작성, 신규 DB, 인증/로그인, 교수자 확장, 신규 학습 모드, 신규 통계 차트, OCR, 신규 외부 유료 AI API, 불필요한 외부 라이브러리 추가 **0건**.

---

## 2. Phase 1~2 — 디자인 시스템 및 화면별 UI·UX 고도화 (SCREEN 01~10)

### 2.1 디자인 시스템 정비 (`tokens.css`, `v41.css`, `UiPrimitives.tsx`)
- **색상·대비·발표 가독성**: Indigo 브랜드 톤(`#5b4ce2`/`#4738c7`)과 WCAG AA 고대비 Slate 텍스트(`#0f172a`/`#475569`/`#5b6982`), 빔프로젝터 대응 본문 크기(`--text-body: 0.99rem`, `--text-small: 0.875rem`), 계층 그림자(`--shadow-xs/sm/md`) 및 키보드 `:focus-visible` 링(`--focus-ring`) 통일.
- **공통 컴포넌트 보강**: `LoadingState`, `Toast` 추가; 데스크톱 사이드바 활성 좌측 악센트 바 및 실시간 로컬 AI 연결 상태 배지(`확인 중 · 연결됨 · 모델 필요 · 미연결`) 도입.
- **3+1 정보 구조 유지**: `홈` · `내 강의실` · `학습 기록` + 하단 `설정` (신규 메인 메뉴 추가 없음).

### 2.2 핵심 화면별 개선 요약

| 화면 | 개선 전 (v4.0) | 개선 후 (v4.1) | 주요 파일 |
|---|---|---|---|
| **SCREEN 01 홈** | 기본 드롭존·샘플 2종 | 슬로건·드롭존 시각 계층 강화, 보조 체험 샘플 톤 분리, 로컬 AI 연결 자동 감지 표시 | `PdfUploadDropzone.tsx`, `DesktopNavigation.tsx`, `v41.css` |
| **SCREEN 02 PDF 분석** | 일반 텍스트 진행 안내 | 정확한 4단계(`강의자료 읽기 → 핵심 내용 및 검색 근거 준비 → AI 학습 콘텐츠 생성 → 학습 로드맵 준비 완료`) + `완료/진행 중/대기` 상태 필 + 추출 쪽수/글자/문단 배지 | `PdfUploadDropzone.tsx`, `v41.css` |
| **SCREEN 03 학습 로드맵** | 단순 수직 카드 나열 + 상단 편집 버튼 밀집 | 전체 학습 진행률 바 + **`다음에 설명할 추천 개념` 스포트라이트 카드(1클릭 시작)** + 시각적으로 연결된 수직 타임라인 + `자료 관리` 접이식 메뉴로 편집 기능 분리 | `MaterialDetailPage.tsx`, `v41.css` |
| **SCREEN 04 역설명** | Focus Mode 기본 입력 | 발표 가독성 타이포·자동 저장·제출 동기 락(`submittingRef`), 최초 단계 모범 답안·평가 기준·힌트 비노출 유지 | `SessionPage.tsx`, `tokens.css` |
| **SCREEN 05 AI 진단** | 3블록 요약·일반 근거 | **4상태 명시 분리**(이해/다르게 이해/빠진 개념/판정 보류), 각 카드에 **`내 문장` 칩 + 클릭형 원문 문장 하이라이트 + PDF 쪽수** 연결, 4종 근거 출처 배지(`실제 PDF 원문 인용`·`AI 원문 요약`·`관련 근거`·`근거 확인 불가`), 정직한 점수 고지(`항목 충족 요약 · 이해 전체 단정 아님`) | `DiagnosisSummary.tsx`, `EvidenceDisclosure.tsx`, `EvaluationView.tsx`, `highlightSegments.ts` |
| **SCREEN 06 자기 교정** | 단일 세로 스택(이전 답변 확인 시 스크롤 반복) | **데스크톱 2단 분할 집중 모드(`1120px`, `.v41-revise-split`)**: 왼쪽에 이전 설명·AI 발견 오개념/누락 카드 상시 배치, 오른쪽에 교정 질문·REVISE 한정 힌트·수정 입력창 배치 (`<1024px` 상하 자동 전환) | `SessionPage.tsx`, `v41.css` |
| **SCREEN 07 학습 결과** | 큰 히어로 아래 비교 카드 위치 | 컴팩트 상단 히어로 + 동일 기준 점수 변화(감소·보류 포함 정직 표기) + `누락 N건 보완` 배지 + **문장 단위 변화 하이라이트(`보완·추가된 문장`)** + 남은 취약 개념 안내 | `LearningResult.tsx`, `BeforeAfterComparison.tsx` |
| **SCREEN 08 내 강의실** | 과목 필터만 제공, 카드 내 삭제 버튼 직접 노출 | **`강의자료 검색`** 입력창 추가, `최근 학습` 배지, 카드별 완료 진행률 바, `관리` 접이식 메뉴로 삭제/관리 통합 | `MaterialsLibraryPage.tsx` |
| **SCREEN 09 학습 기록** | 출처/단계 칩 다수 나열 | 강의자료 제목 스냅샷·비교 가능 점수 변화(`Before → After`) 배지 강조 및 카드 정보 정리 | `LearningHistoryCard.tsx` |
| **SCREEN 10 설정** | 4탭(일반/AI/시연/개발자) | 기존 기능 100% 보존, GPU·모델·개발자 정보는 설정 내부 격리 유지 | `SettingsPage.tsx`, `AISettings.tsx`, `DemoSettings.tsx` |

---

## 3. Phase 3 — 핵심 안정화 (`P0-01 ~ P0-04`)

### P0-01. 초기 AI 모드 자동 감지 및 명시적 선택 존중
- **문제**: 새 탭 접속 시 `App.tsx`가 무조건 `mock`으로 초기화되어, 로컬 Ollama 서버가 정상 실행 중이어도 등록한 PDF 학습 시 자기점검으로 진입하는 문제가 있었습니다.
- **해결**:
  - `App.tsx` 마운트 시 `/api/v1/local/status`를 1회 확인해 `localAiConnection`(`checking` → `connected` / `no_model` / `offline`) 상태를 추적합니다.
  - 사용자가 현재 탭에서 명시적으로 모드를 선택하지 않았고(`!hasExplicitTabAiMode()`) Ollama 및 채팅 모델이 준비된 경우에만 `local_ai`로 자동 전환하며, 사용자가 명시적으로 `시연 체험(Mock)`을 선택하면 이를 존중합니다.
  - **안전 불변식**: 외부 유료 API(Gemini)를 자동 호출하지 않으며, 명시적 `local_ai` 장애 시 Mock으로 자동 대체하지 않습니다.
  - `vite.config.ts`에서 읽기 전용 `GET /api/v1/local/status`에 한해 로컬 백엔드 오프라인 시 FastAPI와 동일한 JSON 스키마(`LOCAL_API_UNREACHABLE`)로 응답하도록 처리해 정적 오프라인 실행 시 콘솔 500 오류를 제거했습니다(평가·색인·계약 API는 계속 fail-closed).

### P0-02. PDF 원문 인용 신뢰성 4단계 분류
- **문제**: 기존 `pdf_blueprint.py`는 토큰 일치율(`>= 0.65`)만으로 `quoteVerified=True`를 부여해, 어휘만 유사한 AI 의역 문장이 실제 PDF 원문 인용처럼 오인될 여지가 있었습니다.
- **해결**:
  - `_quote_match_score()`가 `(meets_threshold, exact_substring_match, coverage)`를 반환하도록 개선하고, 모든 평가 기준을 4종 `groundingKind`로 엄격 분류합니다:
    1. `verbatim_quote` (**실제 PDF 원문 인용**): 정규화된 원문 청크에 정확히 부분 문자열로 일치하는 문장만 부여 (`quoteVerified=True`).
    2. `ai_summary` (**AI 원문 요약**): 부분 문자열은 아니나 원문 토큰 커버리지 임계치(`>= 0.65`)를 충족한 AI 재구성 요약 (`quoteVerified=False`, UI에서 큰따옴표 제거 및 "직접 인용 아님" 명시).
    3. `related_excerpt` (**관련 근거**): 직접 인용 문자열 없이 해당 개념 원문 문단과 어휘 지지도(`>= 0.25`)로 연결된 근거.
    4. `unverified` (**근거 확인 불가**): 원문 확인 실패 (필수 항목일 경우 자동 확정 차단).
  - `LocalContractCriterion` → `orchestrator.py` → `PolicyEngine.ts` (`Evidence.groundingKind` 및 `Judgment.highlight`) → `EvidenceDisclosure.tsx`까지 전 구간 전달합니다.
  - **정직한 고지**: 구조 검증·부분 문자열 일치 검증은 인용 실존 여부를 확인할 뿐, 평가 기준의 의미적 완전성을 보장하지 않습니다.

### P0-03. 평가 기준 불변 버전 일관성 및 교차 버전 비교 차단
- 진단 후 평가 기준 수정 시 기존 `v1`과 학습 기록을 덮어쓰지 않고 불변 `v(N+1)`을 저장하며, `areAttemptsScoreComparable()`이 `contractId`, `contractVersion`, `modelName`, `modelDigest`, `policyVersion`, `evaluationSource`, `rubricScope`가 모두 동일한 경우에만 Before & After 점수 변화를 표시함을 단위 테스트(`v40_pdf_pipeline.test.ts`) 및 E2E(`V4-06`, `V4-07`)로 재검증했습니다.

### P0-04. 중복 AI 요청 제거 및 로딩·제출 안정성
- **문제**: `LocalAIService.ts`의 `prepareConceptContract`와 `generateMaterialBlueprint`가 `if (!input.signal)` 조건으로 in-flight 캐시를 건너뛰어, `MaterialDetailPage` 백그라운드 프리페치(신호 없음)와 `SessionPage` 진입 요청(`AbortSignal` 포함)이 동시에 실행될 때 중복 Ollama 호출이 발생할 수 있었습니다.
- **해결**: `raceWithAbortSignal()` 헬퍼를 도입해 `AbortSignal` 유무와 관계없이 동일 키의 진행 중 요청을 단일 Promise로 공유하되, 호출자별 취소(`AbortError`)는 독립적으로 처리합니다. 또한 `SessionPage.tsx`에 동기 `submittingRef` 락을 추가해 제출 버튼 연속 클릭을 차단하고 실패 시 작성 중인 설명 초안을 100% 보존합니다.

---

## 4. Phase 4 — 실제 로컬 Ollama 다중 문서 검증 및 시각 QA

### 4.1 실제 로컬 Ollama 다중 문서 실측 검증 (`OLLAMA_NO_CLOUD=1`, 외부 비용 \$0)
- **실측 환경**: `NVIDIA GeForce RTX 5060 (8,151 MiB)`, Driver `596.71`, Chat `qwen3:4b-instruct-2507-q4_K_M`, Embedding `qwen3-embedding:0.6b` (원본 로그: 아티팩트 `scratch/v41_ollama_validation_results.json`)
- **사전 워밍업**: `2.08s` (`load_duration_ms: 2,037ms`), 실측 중 피크 시스템 VRAM `6,734 / 8,151 MiB (82.6%)`, `63°C`.
- **자료 출처 투명성 고지**: 아래 5종 중 2종은 저장소에 포함된 **체험용 제작 PDF**(`apps/web/public/samples/*.pdf`)이며, 3종은 길이·다국어·한계 검증을 위해 **로컬에서 직접 구성한 테스트 문서**입니다. 실제 대학에서 배포한 외부 실전 강의자료 PDF는 이번 세션에 제공되지 않았으므로 실전 대학 자료로 표기하지 않습니다.

| 검증 문서 (출처 명시) | 전략 | 색인 | Stage 1 | Stage 2 | 자동 확정 | P0-02 근거 분류 결과 | 비고 |
|---|---|---:|---:|---:|---|---|---|
| **운영체제 — 교착 상태** (`os-deadlock-lecture.pdf`, 3쪽·9청크, 체험용 제작 PDF) | `full_document` | `1.08s` | `7.76s` (4개념) | `9.27s` | **True** | `verbatim_quote: 4` | **3분 시연 풀 루프**: 오답(`4.66s`, `102.9 tok/s`, `RETRY 0/10`) → 교정(`4.05s`, `105.9 tok/s`, **`PASS 10/10`**) · 총 AI 연산 **`26.82s`** |
| **데이터베이스 — 트랜잭션과 ACID** (`db-transaction-acid-lecture.pdf`, 3쪽·7청크, 체험용 제작 PDF) | `full_document` | `0.14s` | `7.26s` (3개념) | `8.90s` | **True** | `verbatim_quote: 3`, **`ai_summary: 1`** | **P0-02 실증**: 의역된 1개 기준을 원문 인용이 아닌 `AI 원문 요약`으로 정확 분리 |
| **AI Agent & LangGraph** (8쪽·16청크, 자체 제작 테스트 문서) | **`toc_and_stratified`** (`10/16`) | `0.29s` | `8.65s` (5개념) | `9.35s` | **True** | `verbatim_quote: 4` | **후반부 추출 검증**: 5~8쪽(`Checkpointer·Interrupt·Subgraph`) 개념 추출 및 Hybrid RAG Stage 2 확정 |
| **일본어 DB 정규화 강의노트** (3쪽·6청크, 자체 제작 일본어 테스트 문서) | `full_document` | `0.11s` | `5.41s` (3개념) | `6.16s` | **True** | `verbatim_quote: 3` | 다국어 CJK 2-gram BM25 + 일본어 원문 직접 인용 3/3 검증 |
| **수식 중심 테스트 문서** (`∀ε>0 ∃δ>0...`, 자체 제작 한계 테스트) | `full_document` | `0.42s` | 완료(2개념) | 완료 | **False (안전 차단)** | `verbatim_quote: 2`, **`unverified: 1`** | 원문에 없는 산문 기준(`수렴의 정의`) 자동 확정 차단 — 수식/기호 중심 PDF 한계 정직 검증 |
| **이미지 스캔(빈 텍스트) PDF** (Playwright E2E `V4-08`) | 추출 단계 차단 | — | — | — | 차단 | — | `IMAGE_SCAN_PDF` 오류 + `"OCR을 지원하지 않습니다"` + 1클릭 텍스트 붙여넣기 복구 |

### 4.2 시각 QA 및 6종 반응형 검증 (`360·390·768·1024·1440·1920px`)
- **자동 레이아웃 검사**: 6종 뷰포트 × 6개 핵심 경로(`/`, `/materials`, `/materials/:docId`, `/learn/session/:id`, `/history`, `/settings`) = **36매트릭스 전 구간 가로 넘침 `0px` (`offenders: []`)**.
- **육안 검수(BEFORE 12장 vs AFTER 12장)에서 발견·즉시 수정한 결함 3건**:
  1. `SCREEN 06`: `.v36-focus-shell:has(.v41-revise-split)` 선택자가 실제 폭 제한 요소(`.v36-focus-main`)를 넓히지 못해 좌우 분할이 780px 안에서 좁게 표시되고, `position: sticky`로 왼쪽 컬럼이 하단 정렬되던 현상 → `.v36-focus-main:has(.v41-revise-split)`(`1120px`) 및 상단 수평 정렬로 수정 후 재캡처 확인.
  2. `SCREEN 05 & 07`: 로컬 AI의 `studentQuote`(`Judgment.highlight`)가 `highlightRange` 미포함 시 본문 하이라이트로 변환되지 않던 문제 → `highlightSegments.ts`에 비-MISSING 원문 부분 문자열 자동 위치 해석 및 `.sentence-highlight { display: inline; text-align: left; }` 적용으로 진단·결과 화면 문장 하이라이트 완성.
  3. `SCREEN 07`: Before/After 점수 화살표 배지(`.v36-ba-arrow`) 줄바꿈 → `white-space: nowrap` 보강.

---

## 5. 최종 자동화 테스트 및 미검증 항목 (최종 코드 수정 이후 실측)

| 검증 항목 | 실행 명령 | 결과 | 구분 |
|---|---|---|---|
| 평가 계약 SSOT 정합성 | `npm run check:contracts` | **PASS** (53계약 일치) | 자동 |
| TypeScript 정적 타입 | `npm run typecheck` | **PASS** (`tsc -b --noEmit`) | 자동 |
| 프론트엔드 단위 테스트 | `npm test` (Vitest) | **PASS (165/165, 27파일)** | Mock/단위 |
| 백엔드 통합·보안·파이프라인 테스트 | `uv run pytest -v` | **PASS (90/90)** | Mock/통합 |
| 프로덕션 빌드 & 시크릿 검사 | `npm run build` · `npm run check:secrets` | **PASS** (시크릿 0건) | 자동 |
| 브라우저 E2E (Desktop + Mobile) | `EXPLAIN_IT_E2E_PREVIEW=1 npm run test:e2e` | **PASS (108/108)** (`V41-01~02` 포함) | Mock 기반 E2E |
| 반응형 시각 QA (6폭 × 6라우트) | `capture_v41_suite.mjs v41_after` + 12장 육안 검수 | **PASS (`0px` 넘침, 36/36)** | 브라우저 실렌더 |
| 실제 로컬 Ollama 다중 문서 검증 | `validate_v41_ollama_pdfs.py` + 사용자 제공 실전 PDF 2건(15쪽 일본어회화·17쪽 AI Agent/LangGraph) 실측 | **PASS** (Stage 1 `7.7~11.1s`, Stage 2 `7.3~8.1s`, 2/2 `autoConfirmed=True` · `8/8 verbatim_quote`) | 실제 Ollama |
| 외부 유료 Gemini API 실모델 Smoke Test | — | **BLOCKED** (무비용 원칙 · 외부 API 키 미사용) | 미실행 |
| 실제 대학생 파일럿 | — | **SKIP** (경진대회 이후 과제) | 미실행 |

---

## 6. 남아 있는 제한사항
1. **로컬 단일 기기 저장**: 학습 이력과 PDF 원문 청크는 브라우저(`LocalStorage`/`IndexedDB`) 및 로컬 PC SQLite에 보관되며, `PolicyEngine` 최종 채점도 클라이언트에서 수행되므로 공식 시험·성적 평가 용도로 사용할 수 없습니다.
2. **소형 로컬 모델(4B)의 판정 정밀도 및 `studentQuote` 선택성**: 실측에서 `qwen3:4b`는 4가지 개별 조건 기준 채점 시 오개념 문장을 `MISSING`으로 묶거나 `studentQuote`를 생략(`null`)하는 경우가 관찰되었습니다. 따라서 평가 기준·진단 결과는 학습 보조용이며 진단 후 불변 `v(N+1)` 수정과 PDF 원문 대조를 함께 제공합니다.
3. **OCR 및 수식 전용 PDF 미지원**: 이미지 스캔 PDF는 OCR 없이 텍스트 붙여넣기 복구만 제공하며, 설명 문장 없는 수식 중심 PDF는 원문 인용 검증(`unverified`)으로 자동 확정이 차단됩니다.
