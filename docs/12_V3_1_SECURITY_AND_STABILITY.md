# Explain-It · Knowledge Lab v3.1
# 보안 · 데이터 무결성 · 아키텍처 안정화 구현 기록

기준 커밋: `2428d0be2a5102224f98174bae79071a7e2dee5f` (v3.0)  
브랜치: `v21_stabilization_and_content_expansion`  
작성일: 2026-12-06

---

## 1. 개요 및 목표

Explain-It v3.1은 기능을 무분별하게 확장하기보다 v3.0에서 확인된 **백엔드 보안 취약점, 브라우저 이중 저장소 데이터 무결성 위험, 평가 범위 불일치, 프론트엔드 렌더링/경쟁 상태 결함, 학습 계획 및 자기점검 신뢰성 문제**를 근본적으로 해결하여 향후 PostgreSQL · LangGraph · 로컬 LLM(Ollama) · RAG 확장을 안전하게 연결할 수 있는 기반을 구축한 안정화 릴리스입니다.

### 절대 불변 원칙 및 현재 한계 고지
- **LLM 책임 제한**: Gemini 모델은 `temperature: 0` 및 제한된 출력 토큰(`GEMINI_MAX_OUTPUT_TOKENS`) 조건에서 **구조화된 평가 후보 추출기** 역할만 수행합니다. 최종 점수 계산, `PASS / RETRY / HOLD` 판정, 메타인지 격차 계산은 결정론적 `PolicyEngine` / `scoreJudgmentsDetailed`가 단독으로 수행합니다. (`temperature: 0`은 변동성을 줄일 뿐 결정론적 정확성을 보장하지 않습니다.)
- **클라이언트 실행 한계 (공식 평가 불가)**: 현재 `PolicyEngine`과 학습 이력(`LocalStorage` / `IndexedDB`)은 브라우저에서 실행되므로 클라이언트 측 위변조 방지가 불가능합니다. 따라서 현재 v3.1은 **자기주도 학습 및 시연 프로토타입**이며, 공식 학점·시험 성적 산출 용도로 사용할 수 없습니다. 공식 평가에는 서버 측 `PolicyEngine` 이관 및 인증·DB 영속화가 선행되어야 합니다.
- **무비용 기본 실행**: API Key·외부 LLM 호출 없이 기본 Mock 모드, 4과목 32개 개념, 로컬 PDF/텍스트 추출, 로컬 근거 검색, 자기점검 흐름이 100% 오프라인 동작합니다. 실제 Gemini API 실모델 Smoke Test는 유료 키 및 비용 승인 부재로 `BLOCKED` 상태를 유지합니다.

---

## 2. 작업별 구현 요약 (Task 01 ~ Task 15)

| Task | 영역 | 해결한 기존 문제 | v3.1 구현 내용 | 주요 파일 |
|---|---|---|---|---|
| **Task 01** | P0 백엔드 보안 | 클라이언트가 `question`, `approved_sources`, `rubric_items`를 직접 전송해 프롬프트 주입·채점 기준 변조 가능 | 단일 진실 공급원 `contracts/evaluation_contracts.v1.json`(53개 계약, DB 4개 개념 전체) 도입. 서버 `EvaluationContractRegistry`가 기동 시 10종 무결성 규칙 검증. 클라이언트는 계약 식별자(`concept_id`, `question_id`, `rubric_id`, `rubric_version`, `rubric_scope`, `phase`, `answer`, 선택적 `revision_focus_criterion_ids`)만 전송. 레거시 필드가 불일치하면 HTTP 400 차단. 알 수 없는 `rubricId` 조용한 fallback 제거 | `contracts/evaluation_contracts.v1.json`, `apps/web/src/data/evaluationContracts.ts`, `apps/web/scripts/export-contracts.mjs`, `apps/api/app/contracts.py`, `apps/api/app/main.py`, `apps/web/src/services/LiveAIService.ts`, `apps/web/src/data/liveRubrics.ts` |
| **Task 02** | P0 백엔드 보안 | LLM 출력 교차검증 미흡(중복/누락/비허용 근거, 문자열 boolean 암묵 변환, 거대 응답 무제한 수신) | `CandidatePayload`에 `StrictStr`/`StrictBool`·길이 제한(`detail <= 600`, `hint <= 400`) 적용. `validate_candidate_against_contract()`에서 항목 집합 정확 일치, `evidenceId ∈ approved_source_ids AND evidenceId ∈ criterion.evidenceIds` 교차검증, `MATCHED` 근거 필수화, `maxOutputTokens`·응답 바이트 상한(`GEMINI_MAX_RESPONSE_BYTES=65536`) 초과 시 HTTP 502 차단 | `apps/api/app/main.py` |
| **Task 03** | P0 백엔드 보안 | `X-Forwarded-For` 무검증 신뢰, 단일 IP 버킷 무한 증가, 전역/동시성/요청 크기 제한 부재 | `TRUSTED_PROXY_CIDRS` 화이트리스트 기반 우→좌 프록시 체인 IP 해석(`resolve_client_ip`), 주기적 만료 정리·빈 버킷 제거·`max_buckets` 상한·거부 요청 미기록 규칙의 `SlidingWindowRateLimiter`, 전역 Rate Limit, `ConcurrencyGuard`, 요청 본문 크기 제한 미들웨어(`MAX_REQUEST_BODY_BYTES=32768` → HTTP 413) 구현 | `apps/api/app/security.py`, `apps/api/app/main.py` |
| **Task 04** | P0 데이터 무결성 | IndexedDB 저장 실패 시 조용한 메모리 폴백으로 영구 저장처럼 표시되어 새로고침 시 유령 메타데이터 발생 | 영구 저장(`requirePersistent: true`, 쓰기 후 청크 수·`documentId` 재조회 검증)과 세션 한정 임시 저장(`temporaryChunks`/`temporaryMaterials`)을 완전 분리. 실패 시 `저장 재시도 / 임시 이용(새로고침 시 사라짐) / 등록 취소` 선택지 제공. 조회 실패(`read_error`)와 원문 누락(`missing`) 분리 표기 | `apps/web/src/infrastructure/materialStore.ts`, `apps/web/src/features/workspace/MaterialManager.tsx` |
| **Task 05** | P0 데이터 무결성 | IndexedDB·LocalStorage 이중 쓰기 중 부분 실패 시 고아 청크/메타데이터 잔류 및 다른 탭 상태 덮어쓰기 위험 | `explain-it-material-ops-v1` 저널 기반 `materialOperationService.ts` 도입. 인플라이트 락, 사전 `PENDING` 기록, 커밋 직전 최신 `WorkspaceState` 재조회(타 탭 변경 보존), 실패 시 해당 작업이 만든 청크·개념·질문만 정밀 롤백(복구 실패도 정직하게 보고), 앱 시작 시 멱등 복구(`recoverPendingMaterialOperations`) 및 `auditPersistedMaterials` 연결 | `apps/web/src/services/materialOperationService.ts`, `apps/web/src/App.tsx`, `apps/web/src/features/workspace/MaterialManager.tsx` |
| **Task 06** | P0 데이터 무결성 | `Date.now()`·`Math.random()`·짧은 한글 slug 기반 ID 충돌 및 삭제된 자료의 `linkedChunkIds` 잔류 | `crypto.randomUUID()`(폴백: RFC-4122 `getRandomValues`) 기반 `generateStableId()` 도입. 신규 과목/자료/개념/질문/계획 ID 충돌 제거(기존 저장 ID는 100% 보존). 자료 삭제 시 연관 개념의 `linkedChunkIds`·`linkedMaterialIds` 정리 | `apps/web/src/infrastructure/id.ts`, `apps/web/src/services/documentService.ts`, `apps/web/src/services/workspaceService.ts` |
| **Task 07** | P1 Live AI 확장 | DB 4개 개념 중 `acid`, `index`만 Live AI 지원(`isolation`, `rollback` 미지원), `isolation` 응용 루브릭 부재 | Live AI 지원 범위를 DB 4개 개념 전체(`acid`, `isolation`, `rollback`, `index`)로 확장. `isolation_tradeoff` 근거 카드(기존 1~13번 번호 불변 유지, 말미 추가) 및 전용 `DEMO-ISOLATION-TRANSFER-R1`(5항목, 합 100) 구축. Live AI의 `isolation` 3단계 여정(`EXPLAIN→REVISE→TRANSFER`)과 Mock `DEMO-04` 1단계 `HOLD` 시연 분리 유지. 계약 번들 53건 재내보내기 | `apps/web/src/data/{liveRubrics,rubrics,catalog,fixtures,reviewQuestions}.ts`, `apps/web/src/scenarioEngine.ts`, `apps/web/src/storage.ts`, `apps/web/src/pages/{LearnPage,SessionPage}.tsx`, `contracts/evaluation_contracts.v1.json` |
| **Task 08** | P1 백엔드 안정성 | 매 요청마다 `httpx.AsyncClient` 새로 생성·폐기 | FastAPI `lifespan`에서 공유 `httpx.AsyncClient`(세부 `Timeout`·`Limits` 설정, 종료 시 정상 close, 중복 과금 방지를 위한 무분별한 자동 재시도 금지) 관리 | `apps/api/app/main.py` |
| **Task 09** | P1 백엔드 테스트 | API 테스트가 단일 1항목 클라이언트 루브릭만 검증 | `TestClient(app)` 컨텍스트 매니저와 `httpx.MockTransport` 기반 52개 pytest 스위트 구축(`SEC-01~10`, DB 4개 개념 전 범위, 동적 REVISE 포커스, upstream 장애 8종, 경계값 검증) | `apps/api/tests/test_evaluate.py` |
| **Task 10** | P1 프론트 안정성 | 하이라이트 구간 겹침 시 텍스트 중복/누락, `BeforeAfter`의 `conceptId` 누락 시 교차 개념 비교 위험, 비동기 근거 검색 경쟁 상태(stale response)·오류 삼킴 | Sweep-line 구간 정규화기 `buildHighlightSegments()`(중복·부분 겹침·중첩·범위 외·역전·빈 구간 무손실 처리), `EvaluationView`/`BeforeAfter`의 `conceptId` 필수화 및 `areAttemptsScoreComparable()` 강화, 단조 증가 시퀀스 가드 `LatestSearchCoordinator` + 오류 알림/재시도 UI 분리 | `apps/web/src/features/highlightSegments.ts`, `apps/web/src/features/evaluationSource.ts`, `apps/web/src/components/EvaluationView.tsx`, `apps/web/src/features/correction/BeforeAfter.tsx`, `apps/web/src/features/evidence/{latestSearchCoordinator.ts,SelfCheckPanel.tsx}` |
| **Task 11** | P1 사용자 진입성 | `/learn` 강의자료 탭이 시연용 샘플만 노출해 실제 PDF 등록 진입 경로가 단절 | `DocumentStart` 및 `/learn` 강의자료 탭에 `"내 강의자료로 학습하기"` CTA 추가(`/workspace?tab=materials&subject=...` 직행 및 과목 선택 유지), 임의 PDF 업로드 안내 문구 보강 | `apps/web/src/features/documents/DocumentStart.tsx`, `apps/web/src/pages/{LearnPage,WorkspacePage}.tsx`, `apps/web/src/theme.css` |
| **Task 12** | P1 학습 계획 | 목표일 초과·하루 시간 초과 강제 배정, 시간 부족 숨김, 당일 포함 기준 모호, 자기점검 취약 항목 누락 | `includeTargetDate` 명시, 5종 실현 가능성 상태(`feasible / insufficient_time / overdue / unconfigured_time / unschedulable`), `requiredMinutes / availableMinutes / shortfallMinutes`·`unscheduledConceptIds`·구체 조정 대안 계산, 목표일 초과·하루 한도 초과 배정 원천 차단, 사용자 설정 추정치 고지(경과 시간 힌트와 활성 학습 시간 구분), `self_check_review` 오늘의 추천 분리 통합 | `apps/web/src/features/studyPlan.ts`, `apps/web/src/features/workspace/StudyPlanManager.tsx`, `apps/web/src/services/workspaceService.ts` |
| **Task 13** | P1 자기점검 정합성 | 자기점검 초기값이 `partial`로 사전 선택되어 의도 없는 완료 가능, `partial`이 교정으로 가지 않음, 3단계가 같은 체크리스트 재사용, 질문 수정 시 과거 기록 의미 변질 | 초기 상태 `"unchecked"`, 필수 미선택 시 `"AWAIT_SELF_CHECK"`로 완료 차단(명시적 `"점검 건너뛰고 미완료로 기록"` 버튼 제공), `partial`과 `needs_review` 모두 `REVISE` 라우팅, 28개 큐레이션 개념의 `quick_check`/`full_explanation`/`transfer` 전용 자기점검 기준·`rubricId`·`criteriaVersion` 분리, 사용자 질문별 자기점검 기준 편집기(`AI 생성 아님`) 및 `Attempt.questionSnapshot` 불변 저장, `DemoState v4→v5` 보수적 마이그레이션(`legacyDefaultUncertain: true`) | `apps/web/src/types.ts`, `apps/web/src/data/expandedContent.ts`, `apps/web/src/scenarioEngine.ts`, `apps/web/src/storage.ts`, `apps/web/src/services/{mockService,workspaceService}.ts`, `apps/web/src/features/evidence/SelfCheckPanel.tsx`, `apps/web/src/pages/{SessionPage,WorkspacePage}.tsx` |
| **Task 14** | P1·P2 품질 검증 | v3.1 보안·무결성·DB 4개념·프론트·학습엔진·E2E 자동 검증 부재 | Vitest 4개 신규 테스트 스위트(`evaluationContracts`, `v31_data_integrity`, `v31_live_db4`, `v31_frontend_stability`, `v31_learning_engine`) 및 Playwright `v31_stabilization.spec.ts` 구축 | `apps/web/src/v31_*.test.ts`, `apps/web/src/data/evaluationContracts.test.ts`, `apps/web/e2e/v31_stabilization.spec.ts` |
| **Task 15** | P2 코드·문서 정리 | 압축된 `Charts.tsx` JSX 가독성 저하 및 출처 모호 툴팁, 문서 불일치 | `Charts.tsx` 판별 유니온(`overview`/`concept`/`gap`)·가독성 포맷·출처 명시 툴팁으로 정리, 5개 뷰포트 + 큰 글씨 브라우저 시각 QA(발견한 5건 즉시 수정·재검증), v3.1 문서 및 환경 변수 정비 | `apps/web/src/components/Charts.tsx`, `apps/web/src/pages/AnalyticsPage.tsx`, `apps/web/src/theme.css`, `.env.example`, `README.md`, `docs/12_V3_1_SECURITY_AND_STABILITY.md`, `tasks/{STATUS,BACKLOG}.md` |

---

## 3. 아키텍처 개선 Before / After

### 3.1 Live AI 평가 요청·계약 검증 흐름
```mermaid
flowchart LR
  subgraph Before["v3.0 (신뢰 경계 취약)"]
    C0["Web Client"] -- "question + approved_sources + rubric_items + answer" --> A0["FastAPI /evaluate"]
    A0 -- "클라이언트 입력으로 프롬프트 구성" --> G0["Gemini API"]
    G0 -- "느슨한 스키마 검증" --> A0
    A0 --> P0["Client PolicyEngine"]
  end
  subgraph After["v3.1 (서버 권위 계약 + 엄격 교차검증)"]
    SSOT["contracts/evaluation_contracts.v1.json<br/>(53개 계약 · TS/JSON/Python 일치 검증)"] --> REG["Server ContractRegistry<br/>(기동 시 10종 무결성 검증)"]
    C1["Web Client"] -- "계약 식별자 + answer만 전송<br/>(Body <= 32KB)" --> MW["Body Limit + Trusted Proxy IP<br/>+ Per-IP/Global Rate Limit + ConcurrencyGuard"]
    MW --> A1["FastAPI /evaluate (Shared httpx.AsyncClient)"]
    REG -- "서버 보유 질문·루브릭·근거" --> A1
    A1 -- "temperature=0 · maxOutputTokens" --> G1["Gemini API"]
    G1 -- "응답 <= 64KB" --> VAL["StrictStr/StrictBool +<br/>항목 집합 일치 + 근거 AND 교차검증"]
    VAL -- "검증된 CandidatePayload" --> P1["PolicyEngine (결정론적 채점·분기)"]
  end
```

### 3.2 강의자료 저장 트랜잭션 및 복구 흐름
```mermaid
flowchart TD
  Start["자료 저장 요청"] --> Lock["in-flight Lock 확인"]
  Lock --> J1["저널 기록: PENDING (explain-it-material-ops-v1)"]
  J1 --> IDB["IndexedDB 영구 쓰기 + 청크 수/ID 재조회 검증"]
  IDB -- "성공" --> ReadLatest["최신 WorkspaceState 재조회 (타 탭 변경 보존)"]
  ReadLatest --> LS["단일 원자적 LocalStorage 커밋 (persistenceStatus: persisted)"]
  LS -- "성공" --> J2["저널 완료: COMMITTED"]
  IDB -- "실패 / IDB 미지원" --> Rollback1["임시 청크 정리 + 저널 FAILED"]
  LS -- "실패 (Quota 등)" --> Rollback2["해당 op가 만든 청크·개념·질문만 정밀 롤백<br/>(복구 실패도 숨기지 않고 보고)"]
  Rollback1 --> Offer["사용자 선택: 저장 재시도 / 임시 이용(메모리 전용) / 등록 취소"]
  Rollback2 --> Offer
```

### 3.3 비동기 근거 검색 경쟁 상태 방지 (`LatestSearchCoordinator`)
```mermaid
sequenceDiagram
  participant User as 사용자 입력
  participant Coord as LatestSearchCoordinator
  participant IDB as MaterialStore / LocalRetriever
  participant UI as SelfCheckPanel

  User->>Coord: 검색 A 요청 (seq=1)
  User->>Coord: 빠른 후속 입력 B 요청 (seq=2)
  Coord->>IDB: query A (seq=1)
  Coord->>IDB: query B (seq=2)
  IDB-->>Coord: 응답 B 도착 (seq=2 == latest)
  Coord-->>UI: 결과 B 반영
  IDB-->>Coord: 늦게 도착한 응답 A (seq=1 < latest)
  Coord--xUI: stale 응답 폐기 (UI 오염 차단)
```

### 3.4 학습 계획 실현 가능성 & 자기점검 상태 전이
```mermaid
flowchart LR
  Plan["StudyPlan 입력<br/>(targetDate, includeTargetDate, min/day)"] --> Check{"날짜·시간·단일 개념<br/>실현 가능성 판정"}
  Check -- "feasible" --> Sched["목표일 이내 · 일 한도 이내 배정"]
  Check -- "insufficient_time / overdue /<br/>unconfigured_time / unschedulable" --> Warn["부족 시간 + 미배정 개념 +<br/>3종 조정 대안 명시 (초과 강제 배정 금지)"]

  SC0["자기설명 제출 (초기 상태: unchecked)"] --> SC1{"필수 항목<br/>모두 선택?"}
  SC1 -- "미선택 잔존" --> Wait["AWAIT_SELF_CHECK (완료 차단)<br/>또는 '점검 건너뛰고 미완료로 기록'"]
  SC1 -- "partial 또는 needs_review 포함" --> Revise["REVISE (자기 교정)"]
  SC1 -- "전 항목 understood" --> Transfer["TRANSFER (응용 검증)"]
```

---

## 4. 백엔드 보안 설정 · 환경 변수 및 운영 한계

단일 인스턴스 시연/캡스톤 배포 기준으로 아래 기본값을 채택했습니다(`.env.example` 참조).

| 환경 변수 | 기본값 | 근거 및 역할 |
|---|---|---|
| `EVALUATION_CONTRACTS_PATH` | `contracts/evaluation_contracts.v1.json` | 서버 권위 평가 계약 JSON 경로. 기동 시 로드 및 10종 무결성 검증 실패 시 서버 기동 거부 |
| `TRUSTED_PROXY_CIDRS` | `""` (빈 값) | 신뢰할 리버스 프록시 CIDR 쉼표 목록. 비어 있으면 `X-Forwarded-For`를 완전히 무시하고 소켓 peer IP(`request.client.host`)만 사용 |
| `RATE_LIMIT_MAX_REQUESTS` | `20` | IP당 윈도우 최대 요청 수 (반복 교정 학습은 허용하면서 단일 클라이언트 남용 차단) |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | IP별 Rate Limit 슬라이딩 윈도우(초) |
| `RATE_LIMIT_MAX_BUCKETS` | `2048` | 인메모리 IP 버킷 상한 (IP 스푸핑·봇넷 환경에서 메모리 고갈 방지) |
| `GLOBAL_RATE_LIMIT_MAX_REQUESTS` | `120` | 전체 클라이언트 합산 분당 요청 상한 (외부 Gemini API 비용 급증 방지) |
| `GLOBAL_RATE_LIMIT_WINDOW_SECONDS` | `60` | 전역 Rate Limit 슬라이딩 윈도우(초) |
| `MAX_CONCURRENT_LLM_REQUESTS` | `5` | 동시 실행 가능한 업스트림 Gemini 호출 상한 (`asyncio.Semaphore`) |
| `MAX_REQUEST_BODY_BYTES` | `32768` | POST 본문 상한(32 KB; UTF-8 한국어 4,000자 약 12 KB + 여유) — 초과 시 HTTP 413 |
| `GEMINI_MAX_RESPONSE_BYTES` | `65536` | 업스트림 응답 바이트 상한(64 KB) — 초과 시 HTTP 502 |
| `GEMINI_MAX_OUTPUT_TOKENS` | `1024` | Gemini 출력 토큰 상한 |
| `GEMINI_{CONNECT,READ,WRITE,POOL}_TIMEOUT_SECONDS` | `5 / 25 / 10 / 5` | 공유 `httpx.AsyncClient` 세부 타임아웃 |
| `GEMINI_MAX_{CONNECTIONS,KEEPALIVE_CONNECTIONS}` | `20 / 10` | 공유 `httpx.AsyncClient` 커넥션 풀 상한 |

### 운영상 한계
- `SlidingWindowRateLimiter`와 `ConcurrencyGuard`는 **단일 프로세스 인메모리** 구현입니다. 다중 워커/다중 인스턴스 프로덕션 배포 시에는 Redis 등 공유 백엔드로 교체가 필요합니다.
- `CORS_ORIGINS`는 기본적으로 로컬 개발/프리뷰 오리진만 허용합니다.

### FE ↔ BE 필드 네이밍 계약
- **요청 (`POST /api/v1/evaluate`)**: `snake_case` (`concept_id`, `question_id`, `rubric_id`, `rubric_version`, `rubric_scope`, `phase`, `answer`, `revision_focus_criterion_ids`)
- **응답 (`EvaluateResponse.candidate`)**: `camelCase` (`rubricResults[].{rubricId, status, evidenceId, detail}`, `hasUnsupportedClaim`, `evidenceConflict`, `hintForNextStep`) — `PolicyEngine`과 Gemini Structured Output 스키마에 직접 정합됩니다.

---

## 5. 데이터 마이그레이션 및 복구 전략

1. **`DemoState` v1~v4 → v5 멱등 마이그레이션 (`apps/web/src/storage.ts`)**:
   - 기존 저장본의 모든 답변 원문, 평가 출처, 세션 이력을 손실 없이 보존합니다.
   - v5 이전 `selfCheckItems`에 자동 기본값으로 저장됐을 가능성이 있는 `partial` 항목은 `understood`로 승격하거나 AI 오개념으로 조작하지 않고 `legacyDefaultUncertain: true`를 보수적으로 표기해 복습 대상(`self_check_review`)으로 안전하게 유지합니다.
   - 이미 v5인 상태를 다시 마이그레이션해도 변경이 없는 멱등성을 단위 테스트(`v31_learning_engine.test.ts`)로 검증했습니다.
2. **이중 저장소 저널 복구 (`apps/web/src/services/materialOperationService.ts`)**:
   - 자료 저장 전 `explain-it-material-ops-v1`에 `PENDING` 저널을 기록하고, 브라우저 강제 종료·예외로 미완료 작업이 남으면 다음 앱 시작 시 `recoverPendingMaterialOperations()`가 멱등하게 고아 청크/메타데이터를 정리합니다.
   - `auditPersistedMaterials()`가 영구 목록에 등록된 자료의 IndexedDB 원문 실존 여부(`found` / `missing` / `read_error`)를 점검해 상태를 정확히 표기합니다.

---

## 6. 검증 결과 및 시각 QA 기록

### 6.1 자동 테스트 및 보안 검증
- **Backend pytest (`uv run pytest -v`, `apps/api`)**: **52/52 PASS** (`test_health.py` + `test_evaluate.py` — `SEC-01~10`, DB 4개념 전 범위, 업스트림 장애 매트릭스, lifespan, 경계값)
- **Contract SSOT Sync (`npm run check:contracts`)**: **PASS** (53개 계약, TS 정의와 `contracts/evaluation_contracts.v1.json` 100% 일치)
- **TypeScript Typecheck (`npm run typecheck`)**: **PASS**
- **Frontend Unit/Integration (`npm test`, Vitest)**: **135/135 PASS** (23개 테스트 파일)
- **Production Build (`npm run build`)**: **PASS** (`index` 123.68 kB, `Charts` 443.87 kB, `pdf` 444.23 kB, Vite 500 kB 경고 0건)
- **Bundle Secret Scan (`npm run check:secrets`)**: **PASS** (시크릿/직접 호출 0건)
- **Playwright E2E (`EXPLAIN_IT_E2E_PREVIEW=1 npm run test:e2e`)**: **68/68 PASS** (Chromium Desktop + Mobile 360px)

### 6.2 기존 테스트 수정 사유 (투명 기록)
- `apps/api/tests/test_evaluate.py`: 클라이언트 임의 1항목 루브릭 기반 테스트를 서버 권위 계약(`contracts/evaluation_contracts.v1.json`) 기반 52개 테스트로 교체 (Task 01·09).
- `apps/web/src/services/LiveAIService.test.ts`: 미지원 개념 대상을 `rollback` → `ai-agent`로 변경(Task 07 DB 4개념 확장)하고, 클라이언트가 신뢰할 수 없는 `approved_sources`/`rubric_items`/`question`을 전송하지 않음을 검증하도록 갱신(Task 01).
- `apps/web/src/v30_phase0_fixes.test.ts`, `apps/web/e2e/demo.spec.ts`: 실제 AI 지원 분모 기대값을 `2` → `4`로 갱신(Task 07).
- `apps/web/src/v30_content_and_selfcheck.test.ts`: REVISE/TRANSFER 진행 전 자기점검 선택 완료 단계 추가(Task 13 미선택 완료 차단 정책).
- `apps/web/src/storage.test.ts`, `scenarioEngine.test.ts`, `v21_regression.test.ts`: 마이그레이션 목표 스키마 버전을 `4` → `5`로 갱신(Task 13).

### 6.3 브라우저 시각 QA (5개 뷰포트 + 큰 글씨 모드)
- `360px`, `390px`, `768px`, `1024px`, `1440px` × 9개 라우트 + `360px` 큰 글씨 모드 × 9개 라우트(**총 54개 레이아웃 매트릭스**) 및 **17장 주요 화면 스크린샷**을 실제 Chromium에서 캡처해 육안 검수했습니다.
- **시각 QA로 발견해 수정한 5건**:
  1. 학습 계획 시간 부족 경고 박스(`.pre-submit-warning`)의 `space-between`으로 아이콘과 본문이 떨어지던 문제 → `.pre-submit-warning.stacked` 좌측 정렬 보정
  2. `목표일 당일 학습 포함` 체크박스가 숫자 입력 폭(`ws-inline-number`)을 상속하던 문제 → `.ws-inline-check` 전용 스타일 분리
  3. IndexedDB 오류 복구 버튼 3종(`저장 재시도 / 임시 이용 / 등록 취소`)의 불균형한 줄바꿈 → `.recovery-actions` 전체 폭 정렬 행으로 보정
  4. `WorkspacePage` 아이브로우의 구버전 표기(`개인 학습 공간 · v3.0`) → `개인 학습 공간`으로 정리
  5. `360px` 큰 글씨 모드 `SelfCheckPanel` 헤더에서 긴 상태 배지가 제목을 세로 1글자 폭으로 압박하며 `2px` 넘침이 발생하던 문제 → `@media (max-width: 720px)` `.surface-head` `flex-wrap: wrap` + 배지 줄바꿈 허용 적용
- **수정 후 재검증**: 54개 레이아웃 매트릭스 및 17장 스크린샷 모두 **가로 넘침 `0px`**, 브라우저 콘솔 오류 `0건`, `pageerror` `0건` 확인.

### 6.4 미검증 / 보류 항목
- **실제 Gemini API 실모델 Smoke Test**: `BLOCKED` (유료 API 키 및 비용 승인 미확보; 무비용 원칙 준수).
- **실제 학생 대상 학습 효과 / 사용성 평가**: `SKIP` (자동화 테스트를 실제 교육 효과 검증으로 간주하지 않음).
