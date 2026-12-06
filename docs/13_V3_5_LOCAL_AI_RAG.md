# Explain-It · Knowledge Lab — v3.5 Local AI & RAG 아키텍처 명세

## 1. 개요 및 설계 원칙

Explain-It v3.5는 기존의 무비용 체험 모드(Mock), 개인 학습 공간(PDF/텍스트 추출·IndexedDB), 결정론적 `PolicyEngine`, 그리고 선택형 Gemini 평가 프록시를 그대로 유지하면서 **내 PC에서 실행되는 Ollama + 로컬 RAG 기반 AI 학습 코치**를 추가한 아키텍처이다.

### 핵심 불변 원칙 (Non-Negotiable Constraints)

1. **LLM 책임 제한**: 로컬 LLM(Ollama)과 외부 LLM(Gemini) 모두 **구조화된 평가 후보 추출기(`temperature: 0`, JSON Schema 강제)** 역할만 수행한다. 최종 점수 계산, 필수 항목 검증, 오개념 차단, `PASS / RETRY / HOLD` 라우팅은 결정론적 `PolicyEngine`이 담당한다.
2. **평가 출처 엄격 분리**: 모든 시도는 `live_user`(Gemini), `local_ai_user`(Ollama), `mock_sample`, `mock_free_ungraded`, `self_check`, `legacy_unverified` 중 하나로 엄격히 분류되며, `provider`, `modelName`, `modelDigest`, `contractId`, `contractVersion`, `evidenceSnapshotId`, `policyVersion`, `retrievalMode`, `evaluatedAt` 메타데이터를 함께 보존한다. 서로 다른 모델·제공자·평가 계약 버전 간 점수는 직접 비교하지 않는다(`CT-07`).
3. **외부 유료 API 자동 호출 금지**: 기본 모드는 항상 무비용 체험 모드(`mock`)이다. 로컬 AI 실행 실패(Ollama 미실행, 타임아웃, VRAM 부족 등) 시 외부 Gemini/OpenAI API로 절대 자동 폴백하지 않으며, 작성 중인 초안을 보존하고 재시도·자기점검·체험 모드 전환 선택지를 제공한다(`AI-09`).
4. **로컬 전용 보안 경계**:
   - 로컬 AI·RAG·GPU 엔드포인트는 loopback(`127.0.0.1` / `::1` / `localhost`) 요청만 허용하며, `Host` 헤더 검증과 선택적 `X-Explain-It-Local-Token` 헤더 검증을 적용한다.
   - `OllamaProvider`는 loopback `OLLAMA_BASE_URL`만 허용하고 `follow_redirects=False`, `trust_env=False`, `OLLAMA_NO_CLOUD=1` 확인을 강제한다.
   - `nvidia-smi` 호출은 `shell=False` 고정 인자 배열·2초 타임아웃·16KB 출력 상한으로 제한한다.
   - 요청/응답 본문 바이트 상한은 `request.stream()` 및 스트리밍 청크 누적으로 즉시 차단(HTTP 413 / 502)하여 메모리 폭주를 방지한다.
5. **현재 구조의 한계 명시**: `PolicyEngine` 최종 점수 계산과 학습 기록 영속화는 브라우저(`LocalStorage` / `IndexedDB`) 및 로컬 단일 PC SQLite에 기반하므로, 본 v3.5 버전은 **자기주도 학습 코치용**이며 다중 사용자 인증·공식 학사 성적 산출·교수자 공식 승인 시스템을 대체하지 않는다.

---

## 2. Phase 0 선행 안정화 (v3.1 잔존 취약점 해결)

| 항목 | 해결 내용 | 구현 위치 |
| --- | --- | --- |
| `FIX-01` | `request.stream()` 기반 실제 스트리밍 요청 바이트 상한(일반 32KB / 색인 4MB -> 즉시 413) 및 업스트림 스트리밍 응답 바이트 상한(즉시 502) | `apps/api/app/main.py`, `apps/api/app/providers/base.py` |
| `FIX-02` | 자료 작업 저널 `writeMaterialOperationsStrict`(실패 시 쓰기 중단), 6단계 상태(`PENDING / COMMITTED / RECOVERY_REQUIRED / RECOVERING / ROLLED_BACK / FAILED`), 활성 작업 트림 제외, 다중 자료 과목 삭제 Forward Recovery | `apps/web/src/services/materialOperationService.ts`, `apps/web/src/services/workspaceService.ts` |
| `FIX-03` | 브라우저 Web Locks API(`navigator.locks`) 기반 멀티탭 독점 락(`withWorkspaceLock`, `withOperationLeaseLock`) 및 미지원 환경 안전 읽기전용 폴백 | `apps/web/src/infrastructure/crossTabLock.ts` |
| `FIX-04` | `SlidingWindowRateLimiter`의 `max_buckets` 도달 시 활성 버킷 축출 대신 fail-closed 차단 | `apps/api/app/security.py` |
| `FIX-05` | IndexedDB 근거 조회 5상태(`ok / empty / idb_error / cached_partial / temporary_only`) 및 AI 평가 사용 가능 여부(`usableForAiEvaluation`) 명시 | `apps/web/src/infrastructure/materialStore.ts`, `apps/web/src/features/evidence/SelfCheckPanel.tsx` |
| `FIX-06` | `SelfCheck` 기준 상태 추적 키를 `(conceptId, questionId, rubricScope, criterionId, criterionVersion)`으로 분리해 `quick_check`가 `full_explanation` 미해결 항목을 덮어쓰지 않도록 보호 | `apps/web/src/features/studyPlan.ts` |

---

## 3. 시스템 아키텍처 다이어그램 (필수 8종)

### 3.1 전체 Local AI & RAG 아키텍처

```mermaid
flowchart TD
  subgraph Browser["Browser Client (React · TypeScript · Vite)"]
    UI["학습 UI · 자료 관리 · 설정/GPU 모니터"]
    PDF["PDF.js 텍스트 추출 · 청킹"]
    IDB["IndexedDB (원문 청크 영속화)"]
    LS["LocalStorage (세션 · 워크스페이스 · Web Locks)"]
    PE["Deterministic PolicyEngine (점수 · PASS/RETRY/HOLD)"]
    UI --> PDF --> IDB
    UI --> LS
  end

  subgraph FastAPI["Local FastAPI Backend (127.0.0.1:8000)"]
    SEC["Loopback · Host · Body Limit · Rate Limit"]
    ING["Ingestion & LocalEmbeddingService"]
    SQL["SQLite LocalDocumentStore & LocalContractStore"]
    HYB["HybridSearchEngine (BM25 + Cosine + RRF)"]
    RR["CrossEncoder Reranker (CPU · local_files_only)"]
    CTX["ContextBuilder (토큰 예산 · 필수 항목 추적)"]
    ORCH["13-Stage Workflow Orchestrator & RunEventStore"]
    VAL["CandidateValidator (허용 근거 · 스키마 검증)"]
    GPU["GPU Monitor (nvidia-smi shell=False) & Metrics"]
  end

  subgraph Ollama["Local Ollama Runtime (127.0.0.1:11434 · OLLAMA_NO_CLOUD=1)"]
    EMB["Embedding Model (bge-m3 / qwen3-embedding)"]
    LLM["Local Chat LLM (qwen2.5:3b / qwen3:4b / qwen2.5:7b)"]
  end

  subgraph OptionalCloud["선택형 외부 모드 (명시적 '실제 AI' 선택 시만)"]
    GEM["Gemini Proxy (/api/v1/evaluate)"]
  end

  UI -- "127.0.0.1 HTTP" --> SEC
  SEC --> ING --> EMB
  ING --> SQL
  SEC --> ORCH
  ORCH --> HYB --> SQL
  HYB --> RR
  HYB --> CTX --> LLM
  LLM --> VAL --> ORCH
  ORCH -- "Validated Candidate + Events" --> PE --> UI
  SEC --> GPU --> UI
  UI -. "수동 전환 시에만 (자동 폴백 금지)" .-> GEM
```

### 3.2 PDF 업로드부터 색인 완료까지의 Ingestion 파이프라인

```mermaid
flowchart LR
  A["PDF 파일 또는 텍스트 붙여넣기"] --> B["PDF.js 페이지별 추출 · 텍스트 정규화"]
  B --> C{"이미지 스캔 PDF 여부"}
  C -- "텍스트 부족" --> D["OCR 미지원 안내 · 텍스트 입력 유도"]
  C -- "정상 텍스트" --> E["문단·크기 기반 청킹 & SHA-256 해시"]
  E --> F["IndexedDB 원문 저장 & LocalStorage 메타 커밋 (Web Locks)"]
  F --> G["사용자 '로컬 색인' 클릭 (127.0.0.1 전송 안내)"]
  G --> H["POST /api/v1/materials/index (4MB 스트리밍 제한)"]
  H --> I["SQLite 청크 저장 (INDEXING 상태)"]
  I --> J["장문 자동 분할 · Ollama /api/embed 배치 임베딩 (truncate=false)"]
  J --> K{"차원·NaN·영벡터 검증"}
  K -- "실패" --> L["FAILED 상태 기록 (부분 임베딩 숨김 금지)"]
  K -- "성공" --> M["chunk_embeddings 저장 · READY (N/M 청크)"]
```

### 3.3 Hybrid Search + Reranker + Context Builder 파이프라인

```mermaid
flowchart LR
  Q["개념명 + 질문 + 핵심 평가 항목 + 학생 답변"] --> BQ["build_retrieval_query (다중 신호 질의)"]
  BQ --> KW["BM25KeywordIndex (조사 제거 · CJK 2-gram · 코드 식별자)"]
  BQ --> VEC["LocalEmbeddingService + VectorCosineIndex (NumPy 가속)"]
  KW --> RRF["Reciprocal Rank Fusion (k=60 · 과목/문서/버전 서버 필터)"]
  VEC --> RRF
  RRF --> CHK{"Reranker 로컬 캐시 사용 가능?"}
  CHK -- "사용 가능" --> RR["BAAI/bge-reranker-v2-m3 (CPU CrossEncoder)"]
  CHK -- "미설치/비활성" --> HO["retrievalMode = hybrid_only 명시"]
  RR --> HR["retrievalMode = hybrid_reranked 명시"]
  HR --> CB["ContextBuilder (보수적 토큰 예산 · 필수 기준 근거 보장)"]
  HO --> CB
  CB --> MISS{"필수 평가 항목 근거 확보?"}
  MISS -- "누락 발생" --> HOLD["missing_required_criterion_ids 기록 -> HOLD 유도"]
  MISS -- "확보 완료" --> PROM["신뢰 불가 데이터 격리 프롬프트 조립"]
```

### 3.4 Local AI Evaluation Sequence Diagram

```mermaid
sequenceDiagram
  autonumber
  actor Learner as 학습자 (Browser)
  participant UI as SessionPage + LocalAIService
  participant API as FastAPI Orchestrator
  participant RAG as HybridSearch + SQLite
  participant OLL as Ollama (127.0.0.1:11434)
  participant PE as Deterministic PolicyEngine

  Learner->>UI: 설명 입력 후 제출 ('로컬 AI' 모드)
  UI->>API: POST /api/v1/local/evaluate (run_id, model, answer, contract)
  par 실시간 진행 이벤트 폴링
    UI->>API: GET /api/v1/runs/{run_id}/events
    API-->>UI: 13단계 실측 WorkflowEvent 목록
  and 로컬 RAG + 후보 추출 실행
    API->>RAG: 확정 계약/문서 버전 확인 & Hybrid(+Rerank) 검색
    RAG-->>API: 근거 청크 + retrievalMode + evidenceSnapshotId
    API->>OLL: POST /api/chat (temperature=0, strict JSON schema)
    OLL-->>API: Candidate JSON + load/eval_duration(ns)
    API->>API: CandidateValidator 교차 검증 (허용 근거·중복·누락 차단)
  end
  API-->>UI: 검증된 Candidate + ApprovedSources + Metrics + Events
  UI->>PE: evaluatePolicy(candidate, rubric, answerLength, selfScore)
  PE-->>UI: 최종 점수 · PASS / RETRY / HOLD · 오개념/누락 진단
  UI-->>Learner: 출처·모델·검색모드 배지 + 근거 카드 + 실행 과정 표시
```

### 3.5 사용자 자료 기반 평가 계약 초안 생성·검토·확정 흐름

```mermaid
stateDiagram-v2
  [*] --> MaterialUnindexed: 자료 등록 (IndexedDB)
  MaterialUnindexed --> MaterialIndexed: 로컬 색인 완료 (READY)
  MaterialIndexed --> DraftUnapproved: 초안 생성 (로컬 AI 또는 직접 작성)
  note right of DraftUnapproved
    trust_level = draft_unapproved
    평가 실행 차단 (CT-01, CT-02)
  end note
  DraftUnapproved --> DraftUnapproved: 질문·기준·가중치·필수항목·근거 수정
  DraftUnapproved --> ValidationRejected: 확정 요청 (가중치 합 != 100 / 미색인 청크 / 필수 0개)
  ValidationRejected --> DraftUnapproved: 오류 안내 후 재수정
  DraftUnapproved --> ConfirmedV1: 확정 성공 (trust_level = user_reviewed_material)
  note right of ConfirmedV1
    사용자 검토 기준 · 공식/교수자 승인 아님
    정적 DB 계약과 SQLite 격리 (CT-04)
  end note
  ConfirmedV1 --> ConfirmedV2: 기준 수정 후 새 버전 확정 (불변 스냅샷 보존)
  ConfirmedV1 --> StaleBlocked: 연결 자료 수정/삭제 시 버전 불일치 (409 차단)
```

### 3.6 Local Workflow 실행 상태 및 취소 흐름

```mermaid
stateDiagram-v2
  [*] --> Pending: run_id 생성 (monotonic sequence = 0)
  Pending --> Running: validate_request 시작
  Running --> Running: 13개 실제 백엔드 단계 순차 실행
  Running --> Completed: validate_candidate & save_summary 완료
  Running --> Failed: Ollama 오류 / 스키마 불일치 / 타임아웃 (초안 보존)
  Running --> CancelRequested: 사용자 '평가 취소' 클릭 (AbortController + POST /cancel)
  CancelRequested --> Cancelled: asyncio.Task 취소 (backend_cancelled = true)
  CancelRequested --> Completed: 이미 완료된 경우 (already_finished = true 명시)
  Completed --> [*]
  Failed --> [*]
  Cancelled --> [*]
```

### 3.7 평가 출처 분리 데이터 경계 다이어그램

```mermaid
flowchart TD
  ATT["학습 Attempt 저장 (storage.ts + evaluationSource.ts)"]
  ATT --> S1["local_ai_user (Ollama · modelName · contractId · retrievalMode)"]
  ATT --> S2["live_user (Gemini · static DB 4 concepts)"]
  ATT --> S3["mock_sample (사전 등록 시연 예시)"]
  ATT --> S4["mock_free_ungraded (체험 자유 입력 · 점수 null)"]
  ATT --> S5["self_check (자기점검 체크리스트 · AI 미채점)"]
  ATT --> S6["legacy_unverified (충돌/구버전 보수적 격리)"]

  S1 --> F1["로컬 AI 탭 · 로컬 AI 복습 추천 · 동일 모델/계약 버전만 성장 비교 (CT-07)"]
  S2 --> F2["실제 AI 탭 · Gemini 복습 추천 · DB 4개 마스터리"]
  S3 --> F3["체험 기록 탭 · 시연 흐름 완료 표시"]
  S4 --> F4["실제 통계 및 복습 추천에서 완전 제외"]
  S5 --> F5["항목별 자기점검 복습 (quick_check / full_explanation 스코프 분리)"]
  S6 --> F6["통계·성장률 비교 차단"]
```

### 3.8 GPU·VRAM 모니터링 및 추론 동시성 제어 흐름

```mermaid
flowchart LR
  REQ["로컬 AI 평가 요청 (POST /api/v1/local/evaluate)"] --> SEM{"LOCAL_AI_MAX_CONCURRENT = 1 세마포어"}
  SEM -- "슬롯 점유 중" --> Q["queued_ai_requests 증가 · 순차 대기"]
  SEM -- "슬롯 획득" --> ACT["active_ai_requests = 1 · Ollama 단독 추론"]
  Q --> ACT
  ACT --> MET["SystemMetricsTracker 기록 (total_ms · load/eval_ms · tok/s)"]

  UI["이용 방법 · 설정 > GPU 모니터 (Opt-in 토글)"] -- "열림 시 3초 폴링" --> EP["GET /api/v1/system/gpu"]
  EP --> SMI["nvidia-smi (shell=False · 2s timeout · 16KB cap)"]
  EP --> PS["Ollama /api/ps (모델별 size_vram · size_bytes)"]
  EP --> MET
  SMI --> RESP["전체 시스템 VRAM + GPU 온도/전력 + Ollama 모델 점유량 분리 표시"]
  PS --> RESP
  MET --> RESP
  SMI -. "GPU 미감지/CPU 환경" .-> NA["available = false · N/A 정상 표시 (앱 중단 없음)"]
```

---

## 4. 백엔드 API 엔드포인트 요약

| 메서드 | 경로 | 역할 | 보안 경계 |
| --- | --- | --- | --- |
| `GET` | `/api/v1/local/status` | Ollama 연결·모델 목록·Reranker·색인 수·동시성 한도 조회 | Loopback + Host |
| `GET` | `/api/v1/local/models` | 설치된 Ollama 모델 및 메모리 로딩 모델(`/api/ps`) 조회 | Loopback + Host |
| `POST` | `/api/v1/materials/index` | 자료 청크 SQLite 저장 및 로컬 배치 임베딩 | Loopback + 4MB 스트리밍 제한 |
| `GET` | `/api/v1/materials/index-list` | 색인된 문서 목록 및 상태 조회 | Loopback + Host |
| `GET` | `/api/v1/materials/{id}/index-status` | 개별 문서 색인 상태(`NOT_INDEXED`~`READY/STALE/FAILED`) 조회 | Loopback + Host |
| `DELETE` | `/api/v1/materials/{id}/index` | 색인·청크·임베딩 원자적 삭제 및 관련 계약 무효화 연동 | Loopback + Host |
| `POST` | `/api/v1/retrieval/search` | Hybrid Search (+선택 Reranker) 근거 검색 | Loopback + 32KB 제한 |
| `POST` | `/api/v1/contracts/draft` | 로컬 LLM 기반 미승인 평가 계약 초안 생성(`draft_unapproved`) | Loopback + 동시성 제어 |
| `POST` | `/api/v1/contracts/confirm` | 가중치 합 100·필수항목·실존 청크 검증 후 불변 계약 확정 | Loopback + 정적 개념 보호 |
| `GET` | `/api/v1/contracts` | 확정된 사용자 자료 기반 로컬 평가 계약 조회 | Loopback + Host |
| `POST` | `/api/v1/local/evaluate` | 13단계 로컬 AI + RAG 평가 실행 (검증된 후보 + 이벤트 반환) | Loopback + 세마포어=1 |
| `GET` | `/api/v1/runs/{run_id}/events` | 실행 단계 이벤트 조회 (JSON 폴링 및 SSE 스트림 지원) | Loopback + Run 격리 |
| `POST` | `/api/v1/runs/{run_id}/cancel` | 실행 중인 백엔드 Task 취소 및 `backend_cancelled` 실측 반환 | Loopback + Host |
| `GET` | `/api/v1/system/gpu` | `nvidia-smi` 실측 GPU/VRAM + Ollama `/api/ps` + 최근 추론 지표 | Loopback + 2s 타임아웃 |
