# Explain-It · Knowledge Lab

> **읽었다고, 이해한 것은 아닙니다.** — *AI에게 배우는 것에서, AI에게 설명하는 것으로.*

🏆 **2026학년도 영진전문대학교 X+AI 융합 아이디어 창의경진대회 장려상**

<p align="center">
  <img alt="React 19" src="https://img.shields.io/badge/React_19-61DAFB?style=flat-square&logo=react&logoColor=0B0B0B">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white">
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white">
  <img alt="Python 3.13" src="https://img.shields.io/badge/Python_3.13-3776AB?style=flat-square&logo=python&logoColor=white">
  <img alt="Gemini API" src="https://img.shields.io/badge/Gemini_API-8E75B2?style=flat-square&logo=googlegemini&logoColor=white">
  <img alt="Playwright" src="https://img.shields.io/badge/Playwright-2EAD33?style=flat-square&logo=playwright&logoColor=white">
</p>

## 왜 만들었나요? (Why Explain-It?)

AI에게 물으면 30초 만에 매끄러운 답이 나옵니다. 문제는 그 답을 **읽고 이해했다고 착각**하는 것입니다 — 인지과학에서 말하는 **유창성의 착각(Illusion of Competence)**. 잘 정리된 설명을 다시 읽는 것만으로는 내가 어디서 어떻게 틀렸는지 알 수 없습니다.

Explain-It은 순서를 뒤집습니다. 학생이 **AI에게 설명**하고, AI는 학생이 올린 **강의자료 원문**을 근거로 오개념과 누락을 짚습니다. AI는 점수를 주는 채점기가 아니라, 내 설명이 원문과 어긋난 지점을 가리키는 대화 상대입니다. 근거가 없으면 억지로 감점하지 않고 **판정을 보류**합니다.

## 핵심 학습 흐름

| 단계 | 하는 일 | 확인하는 것 |
|:--:|---|---|
| **1. PDF 업로드** | 강의자료 PDF(또는 붙여넣은 텍스트)에서 이 자료로 배울 개념 로드맵을 생성 | 이 자료에서 무엇을 설명할 수 있어야 하는가 |
| **2. 내 말로 역설명** | 예시 답변을 고르는 대신, 개념을 내 언어로 직접 설명 | 내가 실제로 어디까지 이해했는가 |
| **3. 원문 근거 기반 AI 진단** | 자료명·쪽수·문단을 근거로 오개념·누락을 지적하고, 근거가 없으면 `HOLD` | 왜 틀렸고 무엇이 빠졌는가 |
| **4. 자기교정 · 응용** | 같은 평가 기준으로 **다시 설명**하고, 마지막에 **새 상황**에 적용 | 고쳐졌는가, 다른 문제로 옮겨 쓸 수 있는가 |

## 실제 동작 화면

실제 Gemini(`gemini-3.5-flash-lite`)로 합성 강의노트를 학습한 기록입니다. 화면의 `6.7/10 → 10/10`은 **같은 평가 기준의 충족 결과**이며, 이해도 전체를 단정하는 점수가 아닙니다.

<p align="center">
  <img src="docs/v44-ux-first/live/growth.png" alt="성장 리포트 — 첫 설명 6.7/10, 재설명 10/10, 새 상황 응용 통과" width="92%">
</p>

**성장 리포트** — 최초 설명과 재설명을 같은 기준 위에서 비교하고, 메워지지 않은 오개념·누락 항목을 따로 남깁니다. 응용은 별도 기준으로 평가합니다.

<p align="center">
  <img src="docs/v44-ux-first/live/sources.png" alt="항목별 원문과 판단 이유 — db-transaction-acid-lecture.pdf 1쪽 원문 직접 인용" width="92%">
</p>

**항목별 원문과 판단 이유** — 어떤 문장이 왜 오개념인지, `db-transaction-acid-lecture.pdf` 1쪽의 어느 문단이 근거인지 펼쳐서 확인합니다. 원문 인용과 AI 요약은 배지로 구분하고, 확인되지 않는 항목은 `근거 확인 불가`로 표시합니다.

## 아키텍처 & 안전장치

```text
apps/web  (React 19 · TypeScript · Vite)
  │   PDF 텍스트·쪽수·청크 추출 (pdfjs-dist, 브라우저)  ·  학습 기록 (IndexedDB / LocalStorage)
  ▼   사용자가 전송에 동의한 경우에만
apps/api  (FastAPI 프록시)
  │   Gemini 호출 · 호출 상한 · 재시도 · API 키 보관
  ▼
Gemini API
```

| 계층 | 역할 |
|---|---|
| `apps/web` | React 19 · TypeScript · Vite. PDF 텍스트를 브라우저에서 직접 추출하고(pdfjs-dist + 오프라인 CMap), 학습 기록을 IndexedDB·LocalStorage에 보관합니다. |
| `apps/api` | FastAPI 프록시. 프롬프트 구성과 Gemini 호출은 서버에서만 수행하며, API 키는 브라우저 번들에 남지 않습니다(`npm run check:secrets`로 빌드 결과물 검사). |

**안전장치**

- **API 키 서버 격리** — 브라우저는 자체 FastAPI만 호출합니다. 키와 Gemini 엔드포인트 문자열이 빌드 결과물에 들어가면 CI가 실패합니다.
- **호출 상한** — 단일 FastAPI 프로세스 기준 **분당 15건 · 최근 24시간 500건**(재시도 포함, 환경변수로 조정). 프로젝트 전체 한도는 Google AI Studio에서 따로 확인합니다.
- **재시도 상한** — 요청 1건당 **최대 3회 시도**(구조 보정 재요청 포함). 일일 쿼터가 소진된 `429`는 재시도하지 않고 그대로 알립니다.
- **근거 부족 시 `HOLD`** — 원문에서 확인되지 않는 항목은 점수로 확정하지 않고 **판정 보류**로 남깁니다. 근거 없는 감점보다 정직한 보류를 택합니다.
- **`/demo` Mock 체험 모드 분리** — 외부 전송 없이 화면을 체험하는 경로이며, 체험 기록은 실제 AI 평가 기록과 섞이지 않습니다.
- **테스트** — 웹 195 · API 129 · E2E 18, **합계 342건**(Playwright 데스크톱·모바일 포함).

## 빠르게 실행하기 (Quick Start)

```bash
# Node.js 22.12 이상이 필요합니다
npm ci
npm run dev:all      # 웹(Vite) + API(FastAPI) 동시 실행
```

터미널에 표시되는 웹 주소(기본 `http://127.0.0.1:5173`)를 엽니다. `npm run dev:all`은 비어 있는 포트를 찾아 웹과 API를 함께 띄웁니다.

- **실제 Gemini로 학습하려면** — `apps/api`에서 `uv sync`로 파이썬 환경을 만들고, 저장소 루트 `.env`에 `GEMINI_API_KEY`와 `GEMINI_PROJECT_CONFIRMED=true`를 설정합니다(무료 프로젝트의 과금 등급·한도를 먼저 확인). PDF 텍스트와 답변은 **사용자가 전송에 동의한 뒤에만** 외부로 나갑니다.
- **키 없이 화면만 보려면** — `/demo`에서 **B. 비상용 Mock 시연**을 선택합니다. 외부 전송이 없습니다.
- **검증 명령** — `npm run typecheck` · `npm test` · `npm run check:contracts` · `npm run build` · `npm run test:e2e`

## 더 읽기

- [v4.4 실행 설정과 3분 시연 가이드](docs/v44-ux-first/README.md)
- [실제 Gemini 성장 리포트](docs/v44-ux-first/live/growth.png) · [판단 근거 원문](docs/v44-ux-first/live/sources.png)
- [구현 상태와 최신 테스트 기록](tasks/STATUS.md)
- 아래 접기 블록 안의 **설계 자료** — 제품 요구사항·아키텍처·DB/API 계약·UI·테스트 계획 원문

---

<details>
<summary>📜 버전별 상세 개발 이력 보기 (v2.0 ~ v4.4)</summary>

## v4.4 · 내 설명과 강의자료를 함께 확인하기

루트에서 `npm run dev:all`로 웹과 FastAPI를 함께 실행하고 터미널에 나온 웹 주소를 엽니다. 홈 → 새 학습 시작 → 샘플 강의노트 → 개념 선택 순서로 진행합니다. 전송에 동의하면 실제 Gemini를 사용합니다. 외부 전송 없이 체험하려면 `/demo`에서 Mock을 선택합니다.

상세 진단의 **참고한 원문과 근거 보기**에서 자료명·쪽수·문단을 확인할 수 있습니다. 학습 기록에서 성장 리포트를 다시 열고 **항목별 원문과 판단 이유**를 펼치면 당시 답변과 비교할 수 있습니다.

[실행 설정과 3분 시연](docs/v44-ux-first/README.md) · [실제 Gemini 결과](docs/v44-ux-first/live/growth.png) · [판단 근거](docs/v44-ux-first/live/sources.png)

아래 내용은 버전별 개발 이력입니다.

## v4.3 Competition Edition

[구현 요약](docs/v43-competition-edition/01_IMPLEMENTATION_SUMMARY.md) · [화면 검수](docs/v43-competition-edition/02_FIGMA_UI_UX_MAPPING.md) · [회귀 시험](docs/v43-competition-edition/06_REGRESSION_TEST_REPORT.md) · [3분 시연](docs/v43-competition-edition/07_FINAL_DEMO_GUIDE.md)

대회 체험은 `npm run dev`로 웹을 실행한 뒤 `/demo`에서 **B. 비상용 Mock**을 선택합니다. 정해진 ACID 예시를 사용하며 자유 입력을 채점하지 않습니다. 이번 버전의 실제 Gemini 호출과 의미 판정은 미검증입니다.

## v4.2 Gemini Conversational Learning Edition

- `v42_gemini_conversational_learning`의 기본 경로는 홈 → PDF 업로드 → 개념 선택 → 한 화면에서 첫 설명·힌트·재설명·응용 → 학습 결과입니다. 실제 평가는 FastAPI를 경유해 Gemini를 사용합니다.
- 실모델을 켜기 전에 Google AI Studio에서 백엔드 키가 속한 프로젝트의 과금 등급과 사용량 한도를 확인합니다. 서버 환경에서 `GEMINI_API_KEY`와 `GEMINI_PROJECT_CONFIRMED=true`를 설정합니다. 기본 모델은 `gemini-3.5-flash-lite`입니다. PDF 관련 텍스트와 답변의 외부 전송에는 사용자 확인이 필요합니다.
- FastAPI 프로세스는 실제 Gemini 요청을 기본 분당 15건, 최근 24시간 500건으로 제한합니다. 재시도와 구조 보정도 포함하며 `GEMINI_MAX_REQUESTS_PER_MINUTE`, `GEMINI_MAX_REQUESTS_PER_DAY`로 설정할 수 있습니다. 프로젝트 전체 한도와 토큰·과금 내역은 Google AI Studio에서 확인합니다.
- `/demo`의 **B. 비상용 Mock 시연**은 명시적으로 선택하는 체험 경로입니다. 설정의 교수자 리포트는 현재 브라우저에서 얻은 Gemini 기록과 체험용 예시를 따로 표시합니다.
- 텍스트를 읽을 수 없는 스캔은 필기를 붙여넣거나 키워드만으로 자기점검을 시작할 수 있습니다. PDF 본문이 적을 때는 개념 사전에 일치하는 항목의 복습 설명을 본문 근거와 별도로 표시합니다.
- [3분 시연 안내](docs/17_COMPETITION_DEMO_GUIDE.md) · [구현 및 검증 상태](tasks/STATUS.md)

## v4.1 Competition Final Edition (`v4_competition_final_polish`)

**Feature Freeze · UI/UX Polish · Demo Stabilization** 원칙에 따라 v4.0의 PDF-First AI 역설명 기능을 100% 보존하면서, **Premium AI Learning Studio** 시각 완성도와 P0 안정화 4건, 실제 로컬 Ollama 다중 문서 실측 및 3분 시연 안정화를 완료한 경진대회 최종 제출 버전입니다.

- **핵심 화면 시각 완성도 (SCREEN 01~10)**:
  - **SCREEN 02 PDF 분석**: 실제 4단계(`강의자료 읽기 → 핵심 내용 및 검색 근거 준비 → AI 학습 콘텐츠 생성 → 학습 로드맵 준비 완료`)와 `완료/진행 중/대기` 상태 필, 추출 쪽수·글자·문단 수 표시.
  - **SCREEN 03 학습 로드맵**: 전체 진행률 바, **`다음에 설명할 추천 개념` 스포트라이트(1클릭 시작)**, 번호가 연결된 수직 학습 타임라인, `자료 관리` 접이식 메뉴.
  - **SCREEN 05 AI 진단**: 4상태(이해·다르게 이해·빠진 개념·판정 보류) 분리, 각 카드 `내 문장` 칩 + 클릭형 본문 문장 하이라이트, **4종 근거 출처 배지(`실제 PDF 원문 인용`·`AI 원문 요약`·`관련 근거`·`근거 확인 불가`)**, 정직한 점수 고지(`항목 충족 요약 · 이해 전체 단정 아님`).
  - **SCREEN 06 자기 교정**: **데스크톱 2단 분할 집중 화면(`1120px`)** — 왼쪽 이전 설명·AI 발견 오개념/누락 상시 참고 + 오른쪽 교정 질문·REVISE 한정 힌트·수정 작성 (`<1024px` 상하 자동 전환).
  - **SCREEN 07 학습 결과 & SCREEN 08 내 강의실**: 컴팩트 히어로·동일 기준 점수 변화(감소·보류 포함)·`누락 N건 보완`·문장 변화 하이라이트, `강의자료 검색` 및 카드별 완료 진행률 바.
- **P0 안정화 4건 (`P0-01 ~ P0-04`)**:
  - `P0-01`: 최초 접속 시 `/api/v1/local/status` 자동 확인으로 로컬 AI 정상 연결 자동 감지(사용자 명시적 Mock 전환 존중 · 외부 유료 API 미호출 · 장애 시 Mock 자동 대체 차단).
  - `P0-02`: 실제 PDF 부분 문자열 일치만 `실제 PDF 원문 인용(verbatim_quote)`으로, 어휘 기반 의역은 `AI 원문 요약(ai_summary)`으로 엄격 분리.
  - `P0-03`: 평가 기준 수정 시 불변 `v(N+1)` 저장 및 교차 버전 점수 비교 차단 재검증.
  - `P0-04`: `AbortSignal` 유무와 무관한 in-flight 중복 AI 요청 제거(`raceWithAbortSignal`) 및 제출 동기 락(`submittingRef`).
- **실제 로컬 Ollama 다중 문서 실측 (`OLLAMA_NO_CLOUD=1`, RTX 5060 8GB, 외부 비용 \$0)**:
  - 체험용 제작 샘플 PDF 2종(`os-deadlock` 3분 시연 풀 루프 총 AI 연산 **`26.82s`**, `db-acid` `verbatim_quote 3 + ai_summary 1`), 자체 제작 8쪽/16청크 AI Agent·LangGraph 문서(`toc_and_stratified` 5~8쪽 후반부 추출 및 4/4 `verbatim_quote`), 자체 제작 일본어 강의노트(3/3 `verbatim_quote`), 수식 중심 한계 문서(`unverified` 자동 확정 안전 차단) 및 스캔 PDF(`V4-08` OCR 미지원 복구) 검증 완료.
- **최종 검증 현황**: `check:contracts` PASS(53계약), `typecheck` PASS, Vitest **165/165 PASS**, FastAPI pytest **90/90 PASS**, Vite build & `check:secrets` PASS, Playwright E2E **108/108 PASS**(데스크톱·모바일, `V41-01~V41-02` 포함), 6종 뷰포트(`360~1920px`) × 6라우트 **가로 넘침 `0px`** 및 BEFORE/AFTER 각 12장 시각 QA 완료.
- 자세한 보고서와 3분 시연 가이드는 아래 문서를 참고하세요:
  - [v4.1 Competition Final Edition 최종 개선·실측 보고서](docs/19_V4_1_COMPETITION_FINAL.md)
  - [v4.1 경진대회 3분 대표 시연 가이드 (실제 PDF 업로드 + 비상 Mock)](docs/17_COMPETITION_DEMO_GUIDE.md)

## v4.0 PDF-First Personal AI Learning Studio (`v4_pdf_learning_studio`)

2026 X+AI 융합 아이디어 창의경진대회 출품을 위해, 사전 정의된 과목 중심 구조에서 **학생이 직접 올린 강의자료 PDF만으로 개인 맞춤형 AI 역설명 학습 공간을 자동 생성하는 스튜디오**로 진화했습니다. 기존 Local AI(Ollama)·Hybrid RAG·결정론적 `PolicyEngine`·데이터 출처 격리 엔진은 100% 유지합니다.

- **PDF-First 홈 & 3+1 정보 구조**: 최초 접속 시 사전 등록 32개 개념 카탈로그를 숨기고, **PDF 업로드(또는 텍스트 붙여넣기) + 체험용 제작 샘플 PDF 2종(`운영체제 — 교착 상태`, `데이터베이스 — 트랜잭션과 ACID`)**을 중심에 배치합니다. 메인 내비게이션을 `홈`(/) · `내 강의실`(/materials) · `학습 기록`(/history) + 하단 `설정`(/settings)으로 통합했습니다.
- **Two-Stage Just-in-Time AI 파이프라인**:
  - **Stage 1 (`POST /api/v1/materials/blueprint`)**: 짧은 PDF는 전체 원문(`full_document`), 긴 PDF는 전체 목차/소제목+초·중·후반부 균등 샘플(`toc_and_stratified`)로 핵심 개념 로드맵과 역설명 질문을 자동 생성합니다.
  - **Stage 2 (`POST /api/v1/materials/prepare-concept`)**: 개념 선택 시 `source_pages` 우선 격리 + Hybrid RAG Top-6 + GBNF `enum` 실존 청크 잠금 + `sourceQuote` 원문 인용 검증으로 평가 기준을 준비하고, `PDF 원문 기반 AI 생성 기준 (공식 승인 아님)`으로 정직하게 표시합니다.
- **불변 버전 기준 수정(P1) & PDF 원문 연동**: 진단 후 학생이 기준을 수정하면 기존 `v1` 기록을 보존한 채 불변 `v(N+1)`(`user_reviewed_material`)을 생성하며 교차 버전 점수 비교를 자동 차단합니다. `내 강의실` 상세 화면에서 PDF 원문 페이지 뷰어·개념 추가/수정·`AI로 다시 분석`을 지원합니다.
- **RTX 5060 8GB 로컬 실측 최적화 (`OLLAMA_NO_CLOUD=1`, 외부 비용 \$0)**: `qwen3:4b-instruct-2507-q4_K_M` + `qwen3-embedding:0.6b` 환경에서 사전 워밍업(`2.07s`), 3쪽 PDF Stage 1(`4.95~7.39s`), 3개 도메인(운영체제·데이터베이스·인지심리학 간접 인젝션 포함) 6/6 개념 자동 확정 및 23/23 기준 원문 인용 검증(`quoteCoverage 0.946~1.000`), 피크 VRAM `5,966 / 8,151 MiB (73.2%)`, OS Deadlock 오개념(`3.04s`)→교정 3/3 PASS(`2.84s`) 실측 완료.
- **검증 현황**: `check:contracts` PASS(53계약), `typecheck` PASS, Vitest **162/162 PASS**, FastAPI pytest **89/89 PASS**, Vite build & `check:secrets` PASS, Playwright E2E **104/104 PASS**(데스크톱·모바일, `V4-01~V4-12` 포함), 6종 뷰포트(`360~1920px`) × 6라우트 가로 넘침 `0px` 및 9종 화면 시각 QA 완료.
- 자세한 명세와 3분 시연 가이드는 아래 문서를 참고하세요:
  - [v4.0 PDF-First Personal AI Learning Studio 명세 및 RTX 5060 실측 보고](docs/18_V4_0_PDF_LEARNING_STUDIO.md)
  - [v4.0 경진대회 3분 대표 시연 가이드 (실제 PDF 업로드 + 비상 Mock)](docs/17_COMPETITION_DEMO_GUIDE.md)

## v3.6 Competition Edition (UI·UX 전면 개편 & 안정화)

2026 X+AI 융합 아이디어 창의경진대회 제출을 위해 기존 v3.5의 AI·RAG·데이터 신뢰성 엔진을 100% 보존하면서, 학생 중심의 **Focus & Growth(집중과 성장)** 디자인 시스템과 정보 구조로 UI·UX를 전면 개편하고 v3.5 잔여 P0/P1 결함을 선행 해결했습니다.

- **간결한 4메뉴 정보 구조 & 집중 모드**: 메인 탐색을 `홈` · `학습하기` · `내 학습자료` · `학습 기록` 4개(+ 하단 `설정`)로 통합하고, 모바일 하단 4탭 고정 내비게이션과 학습 전용 `FocusLayout`(`설명하기 → AI 진단 → 다시 설명하기 → 결과 확인`)을 적용했습니다.
- **대표 화면 고도화 (3블록 진단 & 교정 전후 비교)**: 진단 결과에서 `정확하게 이해한 개념` · `다르게 이해한 개념` · `설명에 빠진 개념` 3블록과 펼침 근거를 제공하고, 완료 화면(`LearningResult`)에서 동일 기준 점수 변화(`4/10 → +6점 성장 → 10/10`), 항목별 상태 전이(`CriterionTransition`), 좌우 문장 비교(`BeforeAfterComparison`)를 시각화했습니다.
- **내 학습자료 3단계 단순화 & 통합 기록/설정**: 자료 등록을 3단계(`자료 추가 → 내용 확인 → 학습 준비`)와 사용자 친화 색인 상태로 단순화하고, `학습 기록`을 3탭(`전체 기록 · 복습할 개념 · 과목별 학습`)으로, `설정`을 4탭(`일반 설정 · AI 설정 · 시연 설정 · 개발자 도구`)으로 정리했습니다.
- **v3.5 잔여 결함 P0/P1 선행 안정화**: 질문↔평가 계약 엄격 매칭(`contracts[0]` 폴백 제거), 벤치마크↔`PolicyEngine` 정책 1:1 정합화, 브라우저↔서버 자료 삭제 동기화 영구 대기 큐 및 `다시 동기화` UI, Stage 11 프롬프트 인젝션 다층 방어기(`injection_guard.py`), 모델/다이제스트/계약/정책 격리, 임베딩 다이제스트·차원 드리프트 `STALE` 검증, Workspace CRUD Web Locks 전환을 완료했습니다.
- **검증 현황**: `check:contracts` PASS(53계약), `typecheck` PASS, Vitest **156/156 PASS**, FastAPI pytest **85/85 PASS**, Vite build & `check:secrets` PASS, Playwright E2E **92/92 PASS**(데스크톱·모바일, `UX-01~UX-20` 포함), 6종 뷰포트(`360~1920px`) 가로 넘침 `0px` 및 12개 화면 시각 QA 완료, 로컬 Ollama(`qwen3:4b-instruct-2507-q4_K_M`, `OLLAMA_NO_CLOUD=1`, 외부 비용 \$0) ACID 오개념→교정·인젝션 차단 실측 PASS.
- 자세한 명세와 3분 시연 가이드는 아래 문서를 참고하세요:
  - [v3.6 Competition Edition UI·UX 개편 및 안정화 명세](docs/16_V3_6_COMPETITION_EDITION.md)
  - [경진대회 3분 대표 시연 가이드](docs/17_COMPETITION_DEMO_GUIDE.md)

## v3.5 Local AI & RAG Learning Coach (Phase 0~11)

- **Phase 0 선행 보안·데이터 무결성 안정화 (`FIX-01~06`)**: `request.stream()` 기반 실제 스트리밍 요청/응답 바이트 상한(일반 32KB / 색인 4MB -> 즉시 413/502), `SlidingWindowRateLimiter`의 `max_buckets` fail-closed 차단, 브라우저 **Web Locks API(`navigator.locks`) 멀티탭 직렬화**, 6단계 자료 작업 저널(`PENDING~ROLLED_BACK/FAILED`) 및 다중 자료 과목 삭제 Forward Recovery, IndexedDB 근거 조회 5상태(`usableForAiEvaluation`), `SelfCheck` 기준 `(conceptId, questionId, rubricScope, criterionId, criterionVersion)` 스코프 격리를 구현했습니다.
- **로컬 AI 평가 코치 (Ollama · 외부 유료 API 0원)**: `127.0.0.1:11434` loopback 전용 `OllamaProvider`(`OLLAMA_NO_CLOUD=1`, `follow_redirects=False`, `trust_env=False`, `temperature: 0`, **per-criterion GBNF 키드 JSON 스키마** + OWASP XML 데이터 격리)를 도입했습니다. 기본 모드는 여전히 무비용 체험 모드(`mock`)이며, 로컬 AI 실패 시 외부 Gemini/OpenAI API로 절대 자동 폴백하지 않고 초안을 보존합니다(`AI-09`).
- **로컬 RAG 파이프라인 (SQLite + BM25 + 벡터 + 선택형 CPU Reranker)**: 사용자가 등록한 PDF/텍스트 강의자료를 127.0.0.1 로컬 SQLite(`LocalDocumentStore`)에 저장하고, 다국어 BM25(한국어 조사 제거·CJK 2-gram·코드 식별자 분할) + Ollama `/api/embed`(`truncate: false`, 차원/NaN/영벡터 검증) + NumPy 코사인 유사도 + RRF(`k=60`) + 선택형 CPU CrossEncoder Reranker(`BAAI/bge-reranker-v2-m3`, `local_files_only=True`, 미설치 시 `hybrid_only` 정직 표기)를 결합했습니다.
- **사용자 자료 기반 평가 계약 워크플로우 & 투명 실행 추적**: 로컬 AI로 생성한 평가 기준은 반드시 `draft_unapproved` 상태로 시작하며, 사용자가 질문·기준·가중치(합계 100)·필수 항목·연결 청크를 검토·수정한 뒤 확정(`user_reviewed_material` · 공식/교수자 승인 아님)해야만 로컬 AI 평가에 사용됩니다. 13단계 실제 백엔드 `WorkflowEvent`(취소 `asyncio.Task` 실측 보고 포함)와 Opt-in GPU·VRAM 실측 모니터(`nvidia-smi` `shell=False` + Ollama `/api/ps`)를 제공합니다.
- **RTX 5060 8GB 실측 벤치마크**: 70건 held-out 평가셋 + 20개 다국어 검색 질의에서 `qwen2.5:3b` / `qwen3:4b-instruct-2507-q4_K_M` / `qwen2.5:7b` 및 A/B/C/D 4모드 검색을 실측 검증했습니다(`qwen3:4b` 스키마 `70/70 (100%)`, 판정 일치 `64/70 (91.4%)`, 반복성 `10/10 (100%)`, warm p50 `2.66s`, `106.5 tok/s`, 100% GPU 적재).
- 자세한 설계·설치·실측 결과는 아래 문서를 참고하세요:
  - [v3.5 Local AI & RAG 아키텍처 명세 (Mermaid 8종 포함)](docs/13_V3_5_LOCAL_AI_RAG.md)
  - [v3.5 로컬 AI & RAG 설치·실행 가이드 (RTX 5060 기준)](docs/14_LOCAL_AI_SETUP.md)
  - [v3.5 로컬 모델 품질·성능 실측 벤치마크 보고서](docs/15_MODEL_BENCHMARK.md)

## v3.1 보안 · 데이터 무결성 · 아키텍처 안정화 (Task 01~15)

- **서버 권위 평가 계약(SSOT) & 백엔드 보안 강화**: 클라이언트가 임의 질문·루브릭·근거를 전송해 채점 기준을 변조하지 못하도록 `contracts/evaluation_contracts.v1.json`(데이터베이스 4개 개념 53개 계약)을 단일 진실 공급원으로 도입했습니다. FastAPI `/api/v1/evaluate`는 서버 보유 계약으로만 프롬프트를 구성하고, `StrictStr`/`StrictBool`·항목 집합 일치·근거 교차검증(`AND`), `TRUSTED_PROXY_CIDRS` 기반 IP 해석, IP별/전역 Rate Limit, 동시성 제한(`ConcurrencyGuard`), 본문/응답 크기 제한(413/502), 공유 `httpx.AsyncClient` lifespan을 적용합니다.
- **브라우저 이중 저장소 무결성 & 복구**: IndexedDB 영구 저장과 세션 한정 `임시 이용(새로고침 시 사라짐)`을 엄격히 분리하고, 저널(`explain-it-material-ops-v1`) 기반 원자적 커밋·정밀 롤백·앱 시작 시 멱등 복구·`crypto.randomUUID()` 기반 충돌 없는 ID 체계를 구현했습니다.
- **실제 AI 평가 범위 확장 (DB 4개 개념 전체)**: `ACID 트랜잭션`, `트랜잭션 격리`(전용 응용 루브릭 포함), `COMMIT과 ROLLBACK`, `데이터베이스 인덱스` 4개 개념 모두에서 서버 프록시 기반 선택형 Live AI를 지원합니다(기존 Mock `DEMO-04` 1단계 HOLD 시연은 그대로 유지).
- **프론트엔드·학습 엔진 신뢰성 강화**: Sweep-line 하이라이트 구간 정규화기, `conceptId` 필수 기반 동일 기준 비교, 비동기 근거 검색 경쟁 상태 차단(`LatestSearchCoordinator`), `/learn` → `/workspace?tab=materials` 직행 CTA, 목표일·일일 시간 한도를 넘기지 않는 실현 가능성 중심 `StudyPlan`(부족 시간·미배정 개념·대안 제시), 초기 `unchecked` 자기점검·`partial` 교정 라우팅·단계별 기준 분리·`DemoState v5` 마이그레이션을 적용했습니다.
- 자세한 설계·환경 변수·검증 결과는 [v3.1 보안·데이터 무결성·아키텍처 안정화 기록](docs/12_V3_1_SECURITY_AND_STABILITY.md)을 참고하세요.

### 현재 구현 상태 vs 향후 계획 (정직한 범위 구분)

| 구분 | 내용 |
|---|---|
| **현재 구현 완료 (v3.5)** | 무비용 기본 Mock 모드 · 4과목 32개 개념 · 기존 8개 시연 시나리오 · **로컬 AI 코치 (Ollama loopback + GBNF 키드 스키마 + 외부 유료 API 미사용)** · **로컬 RAG (SQLite + BM25 + 로컬 임베딩 + RRF + 선택형 CPU Reranker)** · **사용자 자료 기반 평가 계약 초안·검토·확정(불변 버전)** · 13단계 실제 실행 이벤트·취소 · Opt-in GPU/VRAM 모니터 · 선택형 Gemini 프록시(DB 4개 개념) · `pdfjs-dist` PDF/텍스트 추출 · Web Locks 멀티탭 직렬화 · 자기점검·학습 계획·접근성 |
| **현재 한계 (필수 고지)** | `PolicyEngine`과 학습 이력은 브라우저(`LocalStorage`/`IndexedDB`) 및 로컬 단일 PC SQLite에 보관되므로 **공식 성적/시험 평가 용도로 사용할 수 없습니다**. 사용자 확정 자료 계약은 `사용자 검토 기준(공식/교수자 승인 아님)`이며, 소형 로컬 모델(4B/7B)은 권한 사칭 프롬프트 인젝션 4건 중 2건에 취약함이 실측 확인되었습니다([벤치마크 보고서](docs/15_MODEL_BENCHMARK.md)). 이미지 스캔 PDF OCR, 다중 사용자 인증, PostgreSQL/LangGraph 전체 이관, 실제 Gemini API 실모델 Smoke Test(`BLOCKED`)는 범위 밖입니다. |
| **향후 계획 (Roadmap)** | 서버 측 `PolicyEngine` 이관 · PostgreSQL 영속화 · 인증/권한 분리 · 다중 인스턴스 분산 Rate Limit(Redis) · 규칙/보조모델 기반 프롬프트 인젝션 사전 방어기 · 실제 교수자 승인 원문 관리 · LangGraph 전체 워크플로우 이관 |

## v3.0 학습 콘텐츠 확장 및 개인 맞춤형 학습 서비스 (Phase 0~7)

- **Phase 0 v2.1 잔여 문제 안정화 (`FIX-01~05`)**: Live AI 독립 평가에서 예시 답변 자동 입력을 제한하고 초안 예시 사용 이력(`draftUsedSampleAnswer`/`usedSampleAnswer`)을 평가 출처와 분리해 독립 성취 승격을 차단했습니다. 혼합 세션 검증 상태를 8종 이상(미학습·미평가·자기점검·부분 검증·전체 설명 검증·응용 검증·전체 학습 여정 검증·판정 보류·체험 완료)으로 세분화하고, 실제 AI 기반 복습의 Mock 모드 불일치 안내, 빠른 확인·전체 설명·항목 복습·응용 점수 분리, 동적 실제 AI 지원 범위 분모(`실제 AI 응용 검증 N/M · 전체 T개 중 M개 지원`)를 적용했습니다.
- **개인 학습 공간 (`/workspace`)**: 과목(`Subject`) → 강의자료(`LearningMaterial`) → 단원(`LearningUnit`) → 개념(`LearningConcept`) → 학습 기록 계층과 과목 CRUD(삭제 전 영향 안내 및 학습 기록 스냅샷 참조 무결성 보존), 개념 CRUD, 개인 학습 계획(`StudyPlan`: 목표 날짜·하루 학습 시간 기반 규칙 일정 산정 및 추정치 고지)을 구축했습니다.
- **실제 PDF 및 텍스트 로컬 처리 (`pdfjs-dist` + IndexedDB)**: 브라우저에서 PDF 텍스트와 페이지 번호·청크를 직접 추출(Apache-2.0 `pdfjs-dist`, 로컬 오프라인 CMap 168종으로 한국어·일본어 지원)하며, 빈/손상/암호화/대용량/잘못된 확장자/이미지 스캔 PDF(OCR 미지원 명시 및 텍스트 붙여넣기 복구)와 중복 자료 버전 업을 처리합니다. 대용량 원문 청크는 IndexedDB에 분리 보관해 LocalStorage 용량 초과를 방지합니다.
- **확장 학습 콘텐츠 (4과목 · 32개 개념) & 자료 기반 로컬 근거 검색**: 기존 데이터베이스 4개 개념·8개 시연 시나리오를 100% 보존하면서 **AI Agent 및 LangGraph 22개 전 개념**, **프로그래밍 기초 3개**, **Spring 및 객체지향 3개**를 공식 문서 참고 근거·루브릭·3종 질문·힌트와 함께 추가했습니다. 신규·사용자 등록 개념은 무비용 **자기설명 + 로컬 키워드·문단 근거 검색(`LocalKeywordRetriever`) + 자기점검 체크리스트**로 학습하며 실제 AI 점수를 임의로 생성하지 않습니다.
- 자세한 설계·검증 내역·한계는 [v3.0 개인 맞춤형 학습 서비스 기록](docs/11_V3_PERSONAL_LEARNING.md)을 참고하세요.

## v2.1 안정화 및 데이터 신뢰성 개선 (FIX-01~05)

- **빠른 이해도 확인 전용 루브릭 (`FIX-01`)**: 4개 지원 개념 모두 빠른 질문과 1:1 연결된 3항목 전용 루브릭(가중치 합 100)과 전용 예시·하이라이트를 적용해 질문이 요구하지 않은 개념 누락 감점을 제거했습니다. `PolicyEngine`과 FastAPI `/api/v1/evaluate`가 가변 평가 항목 및 `question`·`rubric_id`·`rubric_scope`를 지원합니다.
- **Attempt 단위 평가 출처 분리 (`FIX-02`)**: `features/evaluationSource.ts` 중앙 도메인 로직으로 혼합 세션을 포함한 모든 통계·기록·분석·성취·복습·교수자 리포트를 개별 Attempt 출처(`live_user` / `mock_sample` / `mock_free_ungraded` / `legacy_unverified`) 기준으로 집계합니다.
- **출처 일관 복습 추천 (`FIX-03`)**: 실제 AI(`live`)와 체험 예시(`mock_experience`) 복습 풀을 완전 분리하고, 판정 보류(`HOLD_REVIEW`) 분리, 유효 평가 시각(`submittedAt`) 기준 복습 예정일 고정, 화면 간 출처 필터 일관성을 확보했습니다.
- **미검증 자유 입력·시연 평가 객체 분리 및 v4 마이그레이션 (`FIX-04`)**: Mock 자유 입력은 `userEvaluation: null`, `evaluation: null`로 격리하고 참고용 `demoEvaluation`만 별도 보관합니다. 기존 v1/v2/v3 저장 데이터는 원본 답변과 출처를 보존하며 v4로 멱등 마이그레이션합니다.
- **평가 항목별 맞춤형 복습 (`FIX-05`)**: 4개 개념 16개 평가 항목의 로컬 질문 은행과 전용 루브릭(`data/reviewQuestions.ts`)으로 부족한 항목만 집중 복습하고 해당 항목 상태만 갱신합니다. 자세한 내역은 [v2.1 안정화 기록](docs/10_V2_1_STABILIZATION.md)을 참고하세요.

## v2.0 사용자 중심 UX 주요 개선

- **신규·재방문 홈 분리**: 신규 사용자에게는 핵심 가치·1클릭 시작·3가지 학습 방식(빠른 이해도 확인/집중 학습/취약 개념 복습)을, 재방문 사용자에게는 중단 학습 이어하기·오늘 복습할 개념·최근 부족 개념·최근 기록을 우선 배치합니다.
- **학습 방식·평가 방식·입력 방식 분리**: 빠른 이해도 확인(1단계 상황 질문, 응용 정복으로 오표기하지 않음), 집중 학습(설명→진단·교정→응용), 취약 개념 복습(규칙 기반 MVP: 당일/1일/3일/7일 주기, `parentSessionId` 연결)을 선택할 수 있습니다.
- **데이터 신뢰성 및 마이그레이션(v1/v2 → v3)**: 사전 등록 샘플·체험(Mock)·실제 AI(Live)·미평가 자유 입력·출처 미상 레거시(`legacy_unverified`)를 명확히 분리합니다. Mock 자유 입력은 실제 평가 점수·오개념 개수·이해도 통계에 합산하지 않으며, 동일 루브릭(`EXPLAIN`↔`REVISE`)일 때만 점수 변화를 비교합니다.
- **이해 중심 진단 결과 & 접근성**: 결과 화면에서 정확히 설명한 개념·오개념·빠진 개념 3블록을 먼저 보여주고, 원클릭 큰 글씨 모드, 브라우저 한국어 음성 입출력(STT/TTS, 환경에 따라 네트워크 필요), `/guide`(이용 방법·접근성 설정) 보조 메뉴, Live AI 미지원 개념 사전 안내 및 타임아웃·오류 복구 행동을 제공합니다.
- **현재 한계 및 향후 확장(P3)**: 등록된 학습 개념은 데이터베이스 4개(트랜잭션 3, 인덱스 1)이며, AI/프로그래밍 확장 과목·실제 PDF 파싱·RAG 기반 동적 루브릭·계정 동기화·실제 교수자 검토 전송은 미구현(준비 중) 상태입니다.

## Gemini 실행

서버 환경에 Gemini 설정을 적용한 뒤 `apps/api`에서 `uv run uvicorn app.main:app --port 8000`을 실행합니다. 프로젝트 루트에서 `npm run dev`를 실행하고 홈에서 PDF를 등록합니다. 기본 웹 빌드는 FastAPI 프록시를 사용하며 키는 서버 환경에만 둡니다. 핵심 개념별 질문과 설명·응용 기준을 준비한 뒤 `PolicyEngine`이 검증된 후보로 학습 분기를 결정합니다. [서버 설정 예시](.env.example)

## 실행

Node.js 22.12 이상과 npm이 필요합니다.

```powershell
npm ci
npm run dev
```

브라우저에서 `http://localhost:5173/`을 엽니다. 외부 API 없이 시연하려면 `/demo`에서 **B. 비상용 Mock 시연**을 선택합니다.

개발 서버가 5174 등 다른 포트를 표시하면 이전 5173 서버가 남아 있을 수 있습니다. 이전 서버를 실행한 터미널에서 `Ctrl+C`로 종료한 뒤 `npm run dev`를 다시 실행하고, 터미널에 표시된 주소를 엽니다. `tsc` 또는 `vite` 명령을 찾지 못하면 루트 폴더에서 `npm install`을 다시 실행한 뒤 `npm ls --depth=0`으로 의존성을 확인합니다.

```powershell
npm run check:contracts   # TS 평가 정의 ↔ contracts/evaluation_contracts.v1.json 동기화 검증
npm run typecheck
npm test
npm run build
npm run check:secrets
npm run test:e2e
# 백엔드 테스트 (apps/api)
uv run pytest -v
```

실행 명령과 최신 pass/fail/skip 결과는 [tasks/STATUS.md](tasks/STATUS.md)에 기록합니다. 설치 후 로컬 서버와 정적 자산만으로 주요 시연 경로를 실행할 수 있습니다.

`npm run test:e2e`는 Gemini 기본 화면을 검증합니다. 레거시 회귀는 `$env:EXPLAIN_IT_E2E_SUITE = 'legacy'`를 설정하고 같은 명령으로 실행합니다.

## 이전 Demo First 시연 흐름

1. **학습 시작**에서 `데이터베이스_07주차.pdf`를 선택하고 로컬 미리보기를 확인합니다.
2. **샘플 개념 추출 시뮬레이션**을 누른 뒤 ACID 학습 미션을 시작합니다. 임의 PDF는 분석되지 않습니다.
3. Guided Demo에서 예시 답변을 자동 입력하거나 Free Experience에서 자유 입력합니다. 자기평가 점수를 선택합니다.
4. 예시 답변의 고정 진단에서 오개념 문장을 누르고 근거 fixture를 확인합니다. 자유 입력은 이 진단의 대상이 아닙니다.
5. 교정 단계에서만 최대 3단계 힌트를 보고 재설명합니다. Before/After 비교 후 새로운 좌석 예약 상황을 도움 없이 적용합니다.
6. **학습 분석**에서 최초 설명·수정 설명·응용 점수를 분리해 보고 검증 매트릭스를 확인합니다.
7. **데모 시나리오**에서 대표 흐름·전체 화면·샘플 이력·초기화를 조작합니다.

8개 시나리오: 첫 설명 성공, 오개념 탐지·교정, 설명 누락·재설명, 근거 부족·판정 보류, 응용 실패·재교정, 중단·재개, 자기평가 격차, 취약 개념 분석.

## 구조

```text
apps/web/src/
  components/       UI 아이콘
  data/             문서·개념·질문·루브릭·근거·답변 fixture
  features/         문서 시작 UI·분석 계산
  services/         LearningService 인터페이스의 LocalStorage Mock 구현
  App.tsx           화면과 상호작용
  scenarioEngine.ts 상태 전이와 시나리오 분기
  storage.ts        로컬 저장·복원
  types.ts          추후 REST 서비스 교체를 위한 데이터 모델
```

React, TypeScript, Vite, Tailwind CSS, TanStack Query, Recharts, Lucide React, LocalStorage, Vitest, Playwright를 사용합니다. [Playwright 시나리오](apps/web/e2e/demo.spec.ts)는 주요 학습 경로와 시연 모드를 검증합니다. 자세한 한계는 [Demo First 계약](docs/08_DEMO_FIRST.md)과 [v1.1 개선 기록](docs/09_DEMO_ENHANCEMENT.md)에 기록했습니다.

## 설계 자료

- [작업 지침](AGENTS.md)
- [제품 요구사항](docs/01_PRODUCT.md)
- [AI 아키텍처](docs/02_ARCHITECTURE.md)
- [DB/API 계약](docs/03_DATABASE_API.md)
- [UI·UX](docs/04_UIUX.md)
- [구현 및 운영](docs/05_IMPLEMENTATION.md)
- [테스트 계획](docs/06_TEST_PLAN.md)
- [결정 기록](docs/07_DECISIONS.md)
- [Demo First 범위와 검증](docs/08_DEMO_FIRST.md)
- [v1.1 Zero-Cost Demo First 개선](docs/09_DEMO_ENHANCEMENT.md)
- [v2.1 안정화 및 데이터 신뢰성 개선](docs/10_V2_1_STABILIZATION.md)
- [v3.0 학습 콘텐츠 확장 및 개인 맞춤형 학습 서비스](docs/11_V3_PERSONAL_LEARNING.md)
- [v3.1 보안 · 데이터 무결성 · 아키텍처 안정화 기록](docs/12_V3_1_SECURITY_AND_STABILITY.md)
- [v3.5 Local AI & RAG 아키텍처 명세 (Mermaid 8종)](docs/13_V3_5_LOCAL_AI_RAG.md)
- [v3.5 로컬 AI & RAG 설치·실행 가이드](docs/14_LOCAL_AI_SETUP.md)
- [v3.5 로컬 모델 품질·성능 실측 벤치마크](docs/15_MODEL_BENCHMARK.md)
- [v3.6 Competition Edition UI·UX 개편 및 안정화 명세](docs/16_V3_6_COMPETITION_EDITION.md)
- [v4.1 경진대회 3분 대표 시연 가이드](docs/17_COMPETITION_DEMO_GUIDE.md)
- [v4.0 PDF-First Personal AI Learning Studio 명세 및 실측](docs/18_V4_0_PDF_LEARNING_STUDIO.md)
- [v4.1 Competition Final Edition 최종 개선·실측 보고서](docs/19_V4_1_COMPETITION_FINAL.md)

STEP 01~06의 실제 서비스 설계는 삭제하지 않고 보존합니다. 현재 데모의 구현 결정은 기존 풀스택 일정에 대한 사용자 지시의 우선 변경이며, 실제 서비스 설계를 승인·완료한 것으로 간주하지 않습니다.

</details>
