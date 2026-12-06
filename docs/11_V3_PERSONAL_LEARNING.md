# Explain-It · Knowledge Lab v3.0
# 학습 콘텐츠 확장 및 개인 맞춤형 학습 서비스 구현 기록

기준 커밋: `e1db7615fffe274ea7c4c39897d4c522678ff6c6` (v2.1)  
작성일: 2026-12-06

---

## 1. 개요 및 개발 목표

Explain-It v3.0은 기존 데이터베이스 4개 개념 중심의 고정형 시연 프로토타입에서 벗어나, 학습자가 **자신의 과목·실제 PDF/텍스트 강의자료·학습 개념·개인 학습 계획**을 관리하면서 무비용(API Key 불필요)으로 역설명 학습을 이어갈 수 있는 개인 맞춤형 학습 서비스로 확장한 버전입니다.

핵심 데이터 신뢰성 원칙을 전 구간에 유지합니다.
- **실제 문서 텍스트 추출** vs **규칙 기반 학습 개념 후보 추출** vs **로컬 키워드·문단 근거 검색** vs **사용자 자기점검** vs **시연용 평가(Mock)** vs **실제 AI 평가(Live)**를 코드와 화면에서 명확히 분리합니다.
- 외부 유료 API 호출을 강제하지 않으며, 사용자 승인 없이 Gemini API를 호출하지 않습니다.

---

## 2. Phase 0 — v2.1 잔여 문제 5건 해결 (FIX-01 ~ FIX-05)

| ID | 기존 문제 (v2.1) | v3.0 해결 내용 | 주요 파일 |
|---|---|---|---|
| **FIX-01** | Live AI 모드에서도 예시 답변 자동 입력 버튼이 노출되고, Mock에서 예시를 입력·수정한 뒤 Live로 전환해 제출하면 독립 성취로 처리될 위험 | Live AI 모드에서 예시 답변 자동 입력 버튼을 숨김/제한. `LearningSession.draftUsedSampleAnswer`와 `Attempt.usedSampleAnswer`를 평가 출처(`evaluationSource`)와 별도로 영속 추적하며, 초안 텍스트를 수정해도 플래그가 자동 해제되지 않음(초안을 완전히 비우고 명시적 재작성할 때만 초기화). `isIndependentAttempt()` 및 `canUseForLearningMastery()`로 예시 참고 기록을 독립 성취·마일스톤·Live 복습 해결에서 제외 | `types.ts`, `features/evaluationSource.ts`, `scenarioEngine.ts`, `storage.ts`, `services/mockService.ts`, `features/achievements.ts`, `features/review.ts`, `pages/SessionPage.tsx`, `components/EvaluationView.tsx` |
| **FIX-02** | 혼합 세션(예: Mock 설명 → Mock 교정 → Live 응용 통과)에서 전체 세션의 검증 상태가 `passed`로 과대 표기됨 | 중앙 분류기 `deriveSessionVerificationStatus()` 및 단계별 분해 `getSessionStageVerification()` 도입. 검증 상태를 **미학습(`unlearned`) · 미평가(`ungraded`) · 자기점검(`self_checked`) · 부분 검증(`partial_verified`) · 전체 설명 검증(`explanation_verified`) · 응용 검증(`transfer_verified`) · 전체 학습 여정 검증(`full_journey_verified`) · 판정 보류(`hold`) · 체험 완료(`demo_completed`) · 교정 필요(`failed`)**로 세분화하고 미검증 단계를 화면에 명시 | `types.ts`, `features/evaluationSource.ts`, `scenarioEngine.ts`, `storage.ts`, `features/achievements.ts`, `pages/SessionPage.tsx`, `pages/HistoryPage.tsx` |
| **FIX-03** | 실제 AI 평가 기반 복습을 Mock 모드에서 열었을 때 모드 불일치 안내가 부족 | `SessionPage`에서 `reviewBasisSource === "live"`인데 `aiMode === "mock"`인 경우 경고 배너로 평가 방식 차이와 "체험 모드 제출 시 실제 AI 취약 항목의 해결 상태가 갱신되지 않음"을 명시하고, 자동 호출 없이 사용자 동의 클릭 시에만 모드 전환 버튼 제공. `computeConceptCriterionStates()` 회귀 테스트로 Mock 복습의 Live 상태 비오염을 검증 | `pages/SessionPage.tsx`, `features/review.ts`, `v30_phase0_fixes.test.ts` |
| **FIX-04** | 전체 설명 평가 기록이 없을 때 빠른 이해도 확인(`quick_check`)이나 항목별 복습 점수가 `explanationScore`·`mastery`의 대체 값으로 사용됨 | `ConceptProgress`에 `quickCheckScore/Percent`, `explanationScore`, `targetedReviewScore/Percent`, `revisionScore`, `transferScore/Percent`를 독립 분리. `progressFor()`와 `summaryMetrics()`에서 `full_explanation` 범위가 없으면 `mastery`·`liveMastery`·`liveAvg`를 `null`로 유지하고 절대 대체하지 않음 | `types.ts`, `features/analytics.ts`, `pages/DashboardPage.tsx`, `pages/AnalyticsPage.tsx` |
| **FIX-05** | 전체 개념 수(4개→32개+)를 분모로 사용해 실제 AI 지원 범위(2개)와 혼동 발생 | `MasterySummary`에 `liveSupportedConceptIds`·`liveSupportedCount`·`liveMasteryPercent`·`selfCheckedCount`·`experiencedCount`를 동적 계산. 화면에 `실제 AI 응용 검증 N/M`과 `전체 개념 체험 K/T · 실제 AI 지원 범위: 전체 T개 중 M개`를 분리 표기(하드코딩 분모 제거) | `features/achievements.ts`, `pages/DashboardPage.tsx`, `pages/LearnPage.tsx`, `pages/SessionPage.tsx`, `pages/AnalyticsPage.tsx` |

---

## 3. 변경된 데이터 모델 및 저장 아키텍처

### 3.1 신규·확장 도메인 (`apps/web/src/types.ts`)
- **과목·자료·청크**: `Subject`, `LearningUnit`, `LearningMaterial`, `MaterialChunk`, `ConceptCandidate`
- **콘텐츠·질문·근거**: `LearningConcept` (`EvaluationCapability`: `live_and_demo` | `demo_only` | `curated_self_check` | `user_self_check`), `LearningQuestion` (8개 `QuestionType`, `rubricId`, `rubricVersion`, `targetCriterionIds`, `evidenceIds`, `difficulty`, `questionSource`, `verificationStatus`), `EvidenceRecord` (`evidenceType`: `demo_fixture` | `official_doc` | `user_material` | `user_authored`)
- **세션·자기점검·계획**: `LearningSession` (`subjectId`, `subjectTitleSnapshot`, `conceptTitleSnapshot`, `materialId`, `materialTitleSnapshot`, `sessionEvaluationMode`, `draftUsedSampleAnswer`), `Attempt` (`usedSampleAnswer`, `selfCheckItems`, `selfCheckNote`, `evaluationSource: "self_check"`), `StudyPlan`, `WorkspaceState`

### 3.2 이중 로컬 저장 전략 (무비용 · 용량 보호)
- **기존 학습 세션 (`explain-it-demo-v1`, LocalStorage)**: v1/v2/v3/v4 멱등 마이그레이션 유지. 삭제된 사용자 과목/개념의 과거 기록도 `conceptTitleSnapshot`/`subjectTitleSnapshot`으로 참조 무결성 보존.
- **학습 공간 메타데이터 (`explain-it-workspace-v1`, LocalStorage)**: 과목, 개념, 자료 메타데이터(해시·쪽 수·버전), 사용자 질문, 학습 계획 등 경량 메타데이터만 보관.
- **강의자료 원문 청크 (`explain-it-materials-v1`, IndexedDB)**: 대용량 PDF/텍스트 추출 청크를 `infrastructure/materialStore.ts`에서 IndexedDB에 저장(미지원 환경 시 메모리 폴백 및 저장 실패 경고·복구 제공). 원본 PDF 바이너리나 대용량 텍스트를 LocalStorage에 무제한 저장하지 않음.

---

## 4. 실제 PDF 처리 라이브러리 선정 및 파이프라인

### 4.1 라이브러리 평가 (`pdfjs-dist@6.5.438`)
- **라이선스**: Apache-2.0 (Mozilla 공식 유지보수)
- **번들 영향**: 동적 `import("pdfjs-dist")` 및 Vite `?url` 로컬 워커(`pdf.worker.min.mjs`)로 초기 `index` 번들에 포함하지 않고 지연 로드(`pdf` 청크 444.23 kB, `index` 102.81 kB, Vite 500 kB 경고 0건)
- **오프라인 한·일문 지원**: `apps/web/scripts/copy-cmaps.mjs` (`predev`·`prebuild`)가 `pdfjs-dist/cmaps/*.bcmap` 168개 파일을 로컬 `/pdfjs/cmaps/`로 동기화해 외부 CDN 호출 없이 한국어·일본어 CMap 디코딩 지원
- **보안·예외 처리**: `isEvalSupported: false`, 최대 20MB / 200쪽 제한, `INVALID_EXTENSION`, `EMPTY_FILE`, `FILE_TOO_LARGE`, `ENCRYPTED_PDF`, `CORRUPTED_PDF`, `IMAGE_SCAN_PDF`(OCR 미지원 명시 및 텍스트 붙여넣기 복구 버튼 제공), 중복 콘텐츠 해시 감지 및 버전 업(`v1 → v2`) 구현

### 4.2 5단계 자료 등록 흐름 (`WorkspacePage` → `MaterialManager`)
1. **자료 선택**: 과목 선택 + PDF 업로드 또는 텍스트 붙여넣기(기존 시연 샘플 시뮬레이션과 명확히 분리)
2. **텍스트 추출 확인**: 페이지별(`1쪽`, `2쪽`...) 원문 확인, 문단/청크 수 확인, 선택 문장으로 후보 수동 추가
3. **학습 개념 후보 검토**: 무비용 규칙 기반 추출(`conceptExtractor.ts`: 전공 용어 사전·소제목·반복 용어·문서 제목·사용자 선택) 결과에 **"규칙 기반 학습 개념 후보 (AI 의미 분석 아님)"** 명시, 체크/이름 수정/직접 추가 지원
4. **질문 초안 확인**: 8개 질문 유형 템플릿 기반 초안(**AI 생성 아님 · 직접 수정 가능**) 편집
5. **저장 및 학습 시작**: IndexedDB 청크 + LocalStorage 메타데이터 저장 후 즉시 자기설명 세션 진입

---

## 5. 확장 학습 콘텐츠 및 자료 기반 근거 검색

### 5.1 기본 제공 4개 과목 · 32개 개념
1. **데이터베이스 (4개 — 기존 100% 보존)**: `ACID 트랜잭션`(실제 AI+시연), `트랜잭션 격리`(시연), `COMMIT과 ROLLBACK`(시연), `데이터베이스 인덱스`(실제 AI+시연) + 기존 8개 시연 시나리오 및 16개 맞춤형 복습 질문 유지
2. **AI Agent 및 LangGraph (22개 — 전 항목 구축)**:
   - 에이전트 기초 패턴: `AI Agent`, `Agentic System`, `PDA Loop`, `ReAct`, `Workflow`
   - LangGraph 그래프 실행 구조: `State`, `Node`, `Edge`, `Fan-out`, `Fan-in`, `Super-step`, `Reducer`
   - 제어 흐름 · 상태 영속성: `Conditional Edge`, `Command`, `Checkpointer`, `Interrupt`, `Human-in-the-loop`
   - 확장 아키텍처 · 도구 연동: `Subgraph`, `Multi-Agent System`, `Tool Calling`, `RAG`, `MCP`
3. **프로그래밍 기초 (3개)**: `값 복사와 참조 복사`, `함수 스코프와 클로저`, `비동기 처리와 이벤트 루프`
4. **Spring 및 객체지향 (3개)**: `캡슐화와 다형성`, `의존성 주입(DI)과 제어의 역전(IoC)`, `Spring @Transactional과 프록시`

신규 28개 개념은 모두 공식 문서 요약 기반 참고 근거(`evidenceType: "official_doc"`), 가중치 합 100의 3항목 루브릭, 빠른 확인/전체 설명/응용 3종 질문, 3단계 힌트, 제출 후 비교용 참고 예시를 갖추었으며, 실제 AI 평가 미지원(`curated_self_check`)임을 명확히 표기합니다.

### 5.2 로컬 근거 검색 및 RAG 확장 경계
- `infrastructure/retrievalInterface.ts`: 검색 모듈(`EvidenceRetriever`)과 평가 모듈을 분리하고, 향후 `EmbeddingProvider`, `VectorStore`, `Reranker` 확장 인터페이스를 정의.
- `features/evidence/localEvidenceSearch.ts`: `LocalKeywordRetriever`가 한국어 조사 제거·영문·일본어 토큰화를 통해 사용자 업로드 청크(실제 `pageNumber`, `chunkId`, 원문 그대로)와 공식 문서 참고 카드를 검색. 모든 결과에 **"로컬 키워드·문단 검색 결과이며 정답성을 자동으로 보장하지 않음"** 고지를 표시.

---

## 6. 사용자 시나리오(Persona A~F) 및 자동 검증 결과

> 아래 검증은 자동화 단위 테스트와 Chromium 브라우저(데스크톱·모바일) 시뮬레이션 결과이며, **실제 학생 대상 사용성 조사나 실제 교육 효과 입증으로 해석하지 않습니다.**

| 검증 항목 | 결과 | 근거 |
|---|---|---|
| TypeScript 타입 검사 (`npm run typecheck`) | **PASS** | 오류 0건 |
| 프론트엔드 단위 테스트 (`npm test`) | **PASS (107/107, 18개 파일)** | 기존 v2.1 87건 + Phase 0 5건 + Workspace/PDF/Extractor/Search/StudyPlan/확장콘텐츠 15건 |
| 프로덕션 빌드 & 시크릿 검사 (`npm run build`, `npm run check:secrets`) | **PASS** | Vite 500 kB 청크 경고 0건, 번들 시크릿 0건, 로컬 CMap 168개 포함 |
| FastAPI 백엔드 테스트 (`apps/api` `pytest`) | **PASS (9/9)** | 기존 헬스·평가 프록시·루브릭 계약 전체 통과 |
| Playwright E2E (`EXPLAIN_IT_E2E_PREVIEW=1`) | **PASS (58/58)** | 데스크톱·모바일 기존 46건 + Persona A~F 12건(각 2환경) 전체 통과, 외부 요청 0건 |
| 5개 반응형 폭 (`360·390·768·1024·1440px`) + 큰 글씨 | **PASS** | `/`, `/workspace`, `/learn`, `/history`, `/analytics`, `/instructor`, `/guide` 가로 넘침 `0px` |
| 시각 QA 스크린샷 점검 (8장) | **PASS** | 360px `새 과목 추가` 버튼 세로 찌그러짐, `.ws-card` 패딩 누락, 근거 카드 책 아이콘 줄바꿈, 홈 `.growth-meter` 줄바꿈 4건 발견·수정 후 재캡처 확인 |
| 실제 Gemini API 실모델 호출 Smoke Test | **BLOCKED** | 유료 API 키 및 비용 승인 미확보 (무비용 원칙 준수) |
| 실제 대학생 참여 사용성 평가 / 교육 효과 실측 | **SKIP (미검증)** | 향후 실제 학습자 파일럿 범위 |

---

## 7. 미해결 과제 및 향후 확장 계획

1. **실모델 Live AI Smoke Test (`BLOCKED`)**: 승인된 API 키와 비용 예산 확보 시 `acid`·`index` 및 신규 승인 루브릭의 실제 Gemini 의미 평가 정확도 검증 필요.
2. **이미지 스캔 PDF OCR**: 현재는 이미지 전용 PDF를 감지해 OCR 미지원을 안내하고 텍스트 붙여넣기로 우회합니다. 향후 로컬 WASM OCR 또는 선택형 서버 OCR 연계 검토.
3. **의미 기반 Hybrid RAG & Reranker**: 현재 `EvidenceRetriever` 인터페이스 뒤에 `LocalKeywordRetriever`가 연결되어 있으며, 향후 임베딩·벡터 저장소·리랭커를 플러그인 형태로 확장 가능.
4. **로컬 LLM(Ollama 등) 어댑터**: 현재 FastAPI 평가 프록시와 정책 엔진(`PolicyEngine`)의 분리를 유지해, 향후 선택형 로컬 LLM 어댑터 추가 시 기본 무비용 실행 조건을 해치지 않도록 확장 가능.
5. **계정 인증·클라우드 동기화·교수자 원문 승인 워크플로우**: v3.0 범위 제외 항목으로 유지하며, 기존 `docs/01~07` 풀스택 설계 자료를 보존합니다.
