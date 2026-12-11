# 작업 목록

## v1.1 Zero-Cost Demo First 우선순위 (2026-11-27)

기존 실제 서비스 A01~P201은 보존한다. 아래 순서가 현재 사용자 지시다. 세부 증거와 미검증 항목은 `STATUS.md` 참조.

| ID | Phase | 우선 | FR/T 연결 | 작업 | 현재 상태 |
|---|---|---|---|---|---|
| V11-01 | 1 | P0 | FR-02/03/05/06/07/09, T01~03 | 루브릭·질문·근거·점수·힌트·응용 정합성 | 구현, 단위 검증 완료 |
| V11-02 | 2 | P0 | FR-04/05/10, T05 | Guided/Free와 8개 고정 시나리오 | 구현, 데스크톱·모바일 E2E 완료 |
| V11-03 | 3 | P0 | FR-01/03, T01 | 샘플 강의자료에서 학습 시작 | 구현, 실제 PDF 파싱 제외 |
| V11-04 | 4 | P0 | FR-05~09, T03/05 | 문장 하이라이트·근거·비교·응용 화면 | 대표 fixture 구현, 전체 문장 하이라이트 미완료 |
| V11-05 | 5 | P0 | FR-11/12/14, T11 | 분리 점수·매트릭스·샘플 이력 | 일부 구현, 추천 정책 보강 필요 |
| V11-06 | 6 | P0 | UI01~06, T11 | 반응형·접근성·시각 QA | 진행 중 |
| V11-07 | 7 | P0 | UI01~06, T11 | 발표 모드와 2~3분 흐름 | 일부 구현, 리허설 미측정 |
| V11-08 | 8 | P0 | FR-10/15, T07/08 | 저장 안정성·호환성·오프라인 | v1 호환·백업·외부 요청 차단 E2E 통과, 추가 실패 상황 검증 필요 |
| V11-09 | 9 | P0 | T01~T11 | 빌드·단위·E2E·정적 preview | 빌드·단위·정적 preview E2E 통과, 전체 접근성 감사 미완료 |
| V11-10 | 10 | P0 | FR-15 | 문서와 결과 보고 | 진행 중 |

모든 작업 초기 상태: TODO. 게이트를 통과한 경우만 STATUS 및 체크박스 갱신.

| ID | Phase | 우선 | 작업 | 의존 | 완료 기준 |
|---|---|---|---|---|---|
| A01 | A | P0 | 프로젝트/Git/환경 조사 | - | 기존 변경 보존, 버전 및 실행환경 기록 |
| A02 | A | P0 | Monorepo 및 lockfile, Compose, env, health | A01 | 빈 환경 시작, health 확인 |
| B01 | B | P0 | 19개 업무 테이블/migration | A02 | 실제 DB upgrade, 제약 테스트 |
| B02 | B | P0 | 루브릭 정책 및 평가 도메인 | B01 | T02/T03, 점수와 분기 단위 테스트 |
| B03 | B | P0 | 자료/질문/루브릭 버전 및 승인 seed | B01 | T01, 승인 없는 fixture 격리 |
| C01 | C | P0 | LLM adapter/fake 및 근거 검증 | B02,B03 | T04, 잘못된 출력 및 근거 차단 |
| C02 | C | P0 | Graph/interrupt/checkpointer/routing | C01 | T05/T06, 재개 통합 테스트 |
| D01 | D | P0 | 인증, 권한, OpenAPI 동결 | B01 | T09, 계약·권한 테스트 |
| D02 | D | P0 | 세션/attempt/queue/worker | C02,D01 | T07/T08, 중복·복구 |
| D03 | D | P0 | 힌트/평가/정정/close/retry API | D02 | T03/T05/T10 |
| E01 | E | P0 | UI shell 및 홈/설명 | D01 | UI01/02, 360px 및 API 연동 |
| E02 | E | P0 | 진단/교정/응용/오류 상태 | D03,E01 | UI03~05, T05/T06/T10/T11 |
| F01 | F | P0 | 실제 DB + fake LLM E2E | D03,E02 | T01~T11, 로그 확보 |
| F02 | F | P0 | 실제 LLM 및 사람 검토 smoke | F01 | T12, 승인·비용·정책 확인 |
| F03 | F | P0 | README/릴리스 게이트 | F01,F02 | 실행 절차 및 증거 기록 |
| P101 | P1 | P1 | 자기평가/리포트 | F03 | FR11/12 실제 데이터 |
| P102 | P1 | P1 | 파일럿 및 결과 분석 | P101 | 동의/실측, 한계 보고 |
| P201 | P2 | P2 | 지연 인출/복습/발표 안정화 | P102 | FR13/14, 실제 경과 시간 |

## 체크리스트
- [x] A01 — 프로젝트/Git/환경 조사
- [ ] A02 — Monorepo 및 lockfile, Compose, env, health
- [ ] B01 — 19개 업무 테이블/migration
- [ ] B02 — 루브릭 정책 및 평가 도메인
- [ ] B03 — 자료/질문/루브릭 버전 및 승인 seed
- [ ] C01 — LLM adapter/fake 및 근거 검증
- [ ] C02 — Graph/interrupt/checkpointer/routing
- [ ] D01 — 인증, 권한, OpenAPI 동결
- [ ] D02 — 세션/attempt/queue/worker
- [ ] D03 — 힌트/평가/정정/close/retry API
- [ ] E01 — UI shell 및 홈/설명
- [ ] E02 — 진단/교정/응용/오류 상태
- [ ] F01 — 실제 DB + fake LLM E2E
- [ ] F02 — 실제 LLM 및 사람 검토 smoke
- [ ] F03 — README/릴리스 게이트
- [ ] P101 — 자기평가/리포트
- [ ] P102 — 파일럿 및 결과 분석
- [ ] P201 — 지연 인출/복습/발표 안정화

기존 풀스택 게이트: A02 BLOCKED. 웹 빌드와 로컬 HTTP 응답은 통과했으나 API lockfile·테스트와 DB/Compose health가 검증되지 않았다. B01 의존성은 미충족이다. 이 게이트는 아래 Demo First 작업의 선행 조건이 아니다. 세부 결과는 STATUS.md를 따른다.

## Demo First 우선 작업 (2026-11-26 사용자 지시)

위의 원래 풀스택 A01~F03은 향후 실제 서비스 개발 목록으로 보존한다. 현재 시연 목표에는 아래 목록을 우선 적용한다. 완료 표시는 실제 증거가 확보된 경우에만 갱신한다.

| ID | Phase | 작업 | 상태 | 남은 게이트 |
|---|---|---|---|---|
| DA | A | 프론트엔드 환경·Knowledge Lab 디자인 시스템 | DONE | 빌드·1280px/360px 화면 확인 |
| DB | B | 데이터 모델·Mock Service·8개 시나리오 | DONE | 단위 테스트 14개 및 빌드 증거는 STATUS 참조 |
| DC | C | 홈·개념 선택·자기설명 | DONE | 데스크톱·모바일 E2E 확인 |
| DD | D | 진단·근거·힌트·교정·응용 | DONE | 8개 시나리오 E2E 확인 |
| DE | E | 기록·LocalStorage·분석·초기화 | DONE | 새로고침·재개·초기화 E2E 확인 |
| DF | F | 시연 품질·Playwright·접근성·콘솔 | IN_PROGRESS | 전체 접근성·정적 호스팅·빈 환경 설치 미검증 |

### Demo First 체크리스트

- [x] DA — 프론트엔드 환경·Knowledge Lab 디자인 시스템
- [x] DB — 데이터 모델·Mock Service·8개 시나리오
- [x] DC — 홈·개념 선택·자기설명
- [x] DD — 진단·근거·힌트·교정·응용
- [x] DE — 기록·LocalStorage·분석·초기화
- [ ] DF — 시연 품질·Playwright·접근성·콘솔
  - [x] Chromium 데스크톱·모바일 E2E 22개 통과
  - [x] 1280px·360px 대시보드 시각 확인
  - [ ] 빈 환경 `npm ci` 검증
  - [ ] 전체 접근성 감사
  - [ ] 실제 정적 호스팅 검증

데모에서 실제 백엔드·LLM·인증·DB를 구현하지 않는 것은 사용자 지정 범위다. 이전 A02 BLOCKED는 실제 서비스 개발 게이트로 남기며 데모 진행의 의존성으로 사용하지 않는다.

## v2.0 사용자 중심 UX 개선 작업 현황 (2026-12-06)

| ID | Phase | 우선 | 항목 | 상태 | 비고 |
|---|---|---|---|---|---|
| V2-01 | 1 | P0 | Mock/Sample/Live AI 분리, v1/v2→v3 마이그레이션, Live AI 오류/타임아웃 | DONE | 단위 69/69·E2E 46/46 PASS |
| V2-02 | 2 | P1 | 신규·재방문 홈 분리, 3학습 방식, 과목›단원›개념, 이해 중심 진단 결과 | DONE | 7개 화면 시각 QA 완료 |
| V2-03 | 3 | P1 | 규칙 기반 복습 추천(MVP), 동일 루브릭 완료 요약, 출처 필터·반복 오개념 분석 | DONE | `review.ts` 단위·E2E PASS |
| V2-04 | 4 | P2 | `/guide` 보조 메뉴, `:focus-visible`, 360~1440px 반응형·큰 글씨 검증 | DONE | 5개 폭 가로 넘침 0px PASS |
| V2-05 | 5 | P3 | 실모델 Smoke Test, 대학생 5~8명 사용성 평가, 실제 PDF·RAG·계정 동기화 | BLOCKED / TODO | API 키 승인·실사용자 모집 필요 |

## v2.1 안정화 및 데이터 신뢰성 개선 현황 (2026-12-06)

| ID | Phase | 우선 | 항목 | 상태 | 비고 |
|---|---|---|---|---|---|
| FIX-01 | 2 | P0 | 빠른 이해도 확인 전용 질문·3항목 루브릭·가변 배점 정책·API 계약 | DONE | TC-01/02 단위·FastAPI·E2E PASS |
| FIX-02 | 1 | P0 | Attempt 단위 평가 출처 분리(`evaluationSource.ts`)·혼합 세션 처리 | DONE | TC-03/14 단위·E2E PASS |
| FIX-03 | 3 | P0 | 출처 일관 복습 추천·HOLD 분리·평가 시각 기준 `dueAt` 고정 | DONE | TC-04/07/13/14 단위·E2E PASS |
| FIX-04 | 1 | P0 | 미검증 자유 입력·시연 평가 분리, v1/v2/v3→v4 마이그레이션, 교수자 리포트 | DONE | TC-05/06/11/12 단위·E2E PASS |
| FIX-05 | 4 | P1 | 16개 평가 항목별 맞춤형 복습 질문 은행·전용 루브릭·항목 상태 갱신 | DONE | TC-08 단위·E2E·시각 QA PASS |
| V21-EX | 3 | P1 | 동일 루브릭/항목 비교, 항목별 오개념 전이, 성취 분리, 재시도 정책 개선 | DONE | TC-09/10·재시도 단위 PASS |
| V21-LIVE | 5 | P3 | 실제 Gemini API 실모델 Smoke Test | BLOCKED | 유료 API 키·비용 승인 미확보 |

## v3.0 학습 콘텐츠 확장 및 개인 맞춤형 학습 서비스 (2026-12-06)

| ID | Phase | 우선 | 항목 | 상태 | 비고 |
|---|---|---|---|---|---|
| V3-P0 | 0 | P0 | v2.1 잔여 문제 5건 해결 (예시 답변 독립 성취 차단, 혼합 세션 검증 상태 세분화, 복습 모드 일치 안내, 부분·전체 점수 분리, 동적 Live AI 분모) | DONE | `v30_phase0_fixes.test.ts` 5/5·E2E PASS |
| V3-P1 | 1 | P0 | 개인 학습 공간(`/workspace`), 과목·개념 CRUD, 삭제 영향 안내·참조 무결성, 4개 기본 과목 구조 | DONE | `workspaceService.test.ts`·E2E PASS |
| V3-P2 | 2 | P0 | `pdfjs-dist` 로컬 PDF·텍스트 추출, 오프라인 CMap 한·일문 지원, 예외/OCR 안내, IndexedDB 청크 저장 | DONE | `documentService.test.ts`·Persona C/E E2E PASS |
| V3-P3 | 3 | P1 | 규칙 기반 개념 후보 검토, 8유형 질문 계약, AI Agent·LangGraph 22종 + 프로그래밍 3종 + Spring·OOP 3종 확장 | DONE | `conceptExtractor.test.ts`·`v30_content_and_selfcheck.test.ts` PASS |
| V3-P4 | 4 | P1 | 무비용 로컬 키워드·문단 근거 검색(`LocalKeywordRetriever`) 및 `EvidenceRetriever` RAG 확장 경계 | DONE | `localEvidenceSearch.test.ts`·Persona D/E E2E PASS |
| V3-P5 | 5 | P1 | 신규·사용자 개념 역설명 세션 연동(`SelfCheckPanel`), 실제 AI 미지원 격리 및 자기점검 체크리스트 | DONE | `v30_content_and_selfcheck.test.ts`·Persona A/D E2E PASS |
| V3-P6 | 6 | P1 | 개인 학습 계획(`StudyPlan`), 규칙 기반 일정 산정, 출처 분리 오늘의 추천, 0/1/3/7 복습 유지 | DONE | `studyPlan.test.ts`·Persona B E2E PASS |
| V3-P7 | 7 | P0 | Persona A~F 자동 검증, 5개 반응형 폭·큰 글씨·시각 QA, 문서 갱신 | DONE | 단위 107/107·E2E 58/58·API 9/9·시각 QA 8장 PASS |
| V3-LIVE | - | P3 | 실제 Gemini API 실모델 Smoke Test 및 실사용자 파일럿 | BLOCKED / SKIP | API 키 승인·실제 학습자 모집 필요 |

## v3.1 보안·데이터 무결성·아키텍처 안정화 (2026-12-06)

| ID | Phase | 우선 | 항목 | 상태 | 비고 |
|---|---|---|---|---|---|
| V31-01 | 1 | P0 | 서버 권위 평가 계약 SSOT(`contracts/evaluation_contracts.v1.json`) 및 클라이언트 식별자 전용 요청 | DONE | `check:contracts`·pytest 52/52 PASS |
| V31-02 | 1 | P0 | LLM 출력 엄격 교차검증(`StrictStr`/`StrictBool`, 항목 집합 일치, 근거 AND, 출력/바이트 상한) | DONE | `SEC-01~06` pytest PASS |
| V31-03 | 1 | P0 | `TRUSTED_PROXY_CIDRS` IP 해석, IP/전역 Rate Limit(`max_buckets`), `ConcurrencyGuard`, 32KB 제한(413) | DONE | `SEC-07~10` pytest PASS |
| V31-04 | 2 | P0 | IndexedDB 영구 저장 검증 vs 세션 임시 이용 완전 분리 및 복구 UI(`재시도/임시/취소`) | DONE | `v31_data_integrity.test.ts`·E2E PASS |
| V31-05 | 2 | P0 | 이중 저장소 저널(`explain-it-material-ops-v1`) 원자적 커밋·정밀 롤백·시작 시 멱등 복구 | DONE | `DATA-01~08` 단위 PASS |
| V31-06 | 2 | P0 | `crypto.randomUUID()` 충돌 방지 ID 및 삭제 시 `linkedChunkIds` 참조 정리 | DONE | `DATA-09~12` 단위 PASS |
| V31-07 | 3 | P1 | DB 4개 개념(`acid`, `isolation`, `rollback`, `index`) 전체 Live AI 지원 확장 | DONE | 53개 계약·`v31_live_db4.test.ts` PASS |
| V31-08 | 3 | P1 | FastAPI `lifespan` 공유 `httpx.AsyncClient` 관리 | DONE | `test_evaluate.py` lifespan 검증 PASS |
| V31-09 | 3 | P1 | `TestClient` + `httpx.MockTransport` 기반 백엔드 통합/보안 테스트 스위트 | DONE | pytest 52/52 PASS |
| V31-10 | 4 | P1 | Sweep-line 하이라이트, `BeforeAfter` `conceptId` 필수화, `LatestSearchCoordinator` 경쟁 상태 차단 | DONE | `v31_frontend_stability.test.ts` PASS |
| V31-11 | 4 | P1 | `/learn` → `/workspace?tab=materials` 직행 CTA 및 과목 선택 유지 | DONE | `UI-01~03` E2E PASS |
| V31-12 | 5 | P1 | `StudyPlan` 5종 실현 가능성·초과 배정 차단·부족/미배정/대안·`self_check_review` 통합 | DONE | `v31_learning_engine.test.ts`·E2E PASS |
| V31-13 | 5 | P1 | 자기점검 초기 `unchecked`·미선택 완료 차단·`partial` 교정 라우팅·단계별 기준·`v5` 마이그레이션 | DONE | `LEARN-07~12` 단위·E2E PASS |
| V31-14 | 5~6 | P1 | v3.1 단위·통합·E2E 스위트 및 `Charts.tsx` 정리·5개 뷰포트 시각 QA·문서 정비 | DONE | Vitest 135/135·E2E 68/68·시각 QA 0px PASS |
| V31-LIVE | - | P3 | 실제 Gemini API 실모델 Smoke Test | BLOCKED | 유료 API 키·비용 승인 미확보 |
| V31-NEXT | - | P3 | 서버 측 `PolicyEngine` 이관 · PostgreSQL 영속화 · 인증 · Redis 분산 Rate Limit · Ollama · Hybrid RAG · LangGraph | TODO | v3.1 범위 제외 (중장기 로드맵) |

## v3.5 Local AI & RAG Learning Coach (2026-12-06)

| ID | Phase | 우선 | 항목 | 상태 | 비고 |
|---|---|---|---|---|---|
| V35-P0 | 0 | P0 | v3.1 잔존 취약점 6건 해결(`FIX-01~06`: 스트리밍 본문/응답 제한, Rate Limiter fail-closed, Web Locks 멀티탭 락, 6단계 저널/과목 삭제 복구, IDB 5상태 근거, SelfCheck 스코프 분리) | DONE | `v35_phase0_stability.test.ts` 10/10 · pytest · 2탭 E2E PASS |
| V35-P1 | 1 | P0 | Loopback 전용 `OllamaProvider`(per-criterion GBNF 키드 스키마, OWASP 데이터 격리, `OLLAMA_NO_CLOUD=1`, `temperature: 0`) | DONE | `test_ollama_provider.py` 9/9 PASS |
| V35-P2 | 2~3 | P0 | SQLite `LocalDocumentStore` + `LocalEmbeddingService` + 다국어 BM25 + NumPy 코사인 + Hybrid RRF + 토큰 예산 `ContextBuilder` | DONE | `test_retrieval.py` 6/6 · A/B/C/D 실측 PASS |
| V35-P3 | 4~5 | P0 | CPU CrossEncoder Reranker(`BAAI/bge-reranker-v2-m3`, `local_files_only=True`, 정직 폴백) + 사용자 자료 평가 계약 초안/검토/확정(불변 버전) | DONE | `test_local_contracts.py` · E2E PASS |
| V35-P4 | 6~8 | P1 | 13단계 `RunEventStore`(실제 Task 취소), `nvidia-smi` GPU 모니터(`shell=False`), 14개 로컬 API 엔드포인트 | DONE | `test_workflow_and_monitoring.py` 5/5 PASS |
| V35-P5 | 11 | P0 | 프론트엔드 3-way 모드 스위치, 로컬 AI 설정·GPU 모니터, 자료 색인·계약 확정 UI, 실행 이벤트 뷰어, 출처/모델 분리(`storage.ts` 포함) | DONE | Vitest 150/150 · E2E 74/74 · 시각 QA 0px PASS |
| V35-P6 | 9 | P0 | RTX 5060 8GB 실측 벤치마크(70건 eval + 10건 dev + 20개 검색 질의 · 3B/4B/7B · A/B/C/D) | DONE | `results_rtx5060_v35.json` · `docs/15_MODEL_BENCHMARK.md` |
| V35-P7 | 10 | P1 | `.env.example`, `docs/13_V3_5_LOCAL_AI_RAG.md`(Mermaid 8종), `docs/14_LOCAL_AI_SETUP.md`, `docs/15_MODEL_BENCHMARK.md`, `README`/`STATUS`/`BACKLOG` | DONE | 최종 검증 완료 |
| V35-LIVE | - | P3 | 외부 유료 Gemini API 실모델 Smoke Test 및 실사용자 파일럿 | BLOCKED / SKIP | 무비용 원칙 · 외부 키 미사용 |
| V35-NEXT | - | P3 | 소형 모델 프롬프트 인젝션 사전 방어기 · 오개념 재현율 개선 · 서버 측 `PolicyEngine`/PostgreSQL/인증/LangGraph 이관 | TODO | v3.5 후속 과제 |

## v3.6 Competition Edition — UI·UX 전면 개편 및 안정화 (2026-12-07)

| ID | Phase | 우선 | 항목 | 상태 | 비고 |
|---|---|---|---|---|---|
| V36-P0 | 0 | P0 | v3.5 잔여 결함 해결(P0-01~03 질문↔계약 일치·벤치마크 정책 정합·삭제 동기화 큐, P1-01~05 인젝션 방어기·오개념 프롬프트·모델/계약 격리·임베딩 STALE·Web Locks CRUD) | DONE | Vitest 156/156 · pytest 85/85 PASS |
| V36-P1 | 1 | P0 | Focus & Growth 디자인 시스템(`tokens.css`, `v36.css`), 4메뉴+설정 `AppShell`, 모바일 하단 4탭, `FocusLayout`, `SettingsPage` 4탭 | DONE | WCAG AA 대비 · E2E PASS |
| V36-P2 | 2 | P0 | 홈(`DashboardPage`) 슬로건·4단계 루프 미리보기·이어서 학습·복습·온보딩·모달 및 학습하기(`LearnPage`) 검색·원클릭 시작·정답 비노출 | DONE | `UX-01~03`, `UX-08` E2E PASS |
| V36-P3 | 3 | P0 | 집중 모드 학습 세션(`SessionPage`, `components/learning/*`): 4단계 진행·3단계 자기평가·진행/취소·3블록 진단·REVISE 한정 힌트·오류 복구 | DONE | `UX-04~06`, `UX-11~12`, `UX-17~18` PASS |
| V36-P4 | 4 | P0 | 대표 학습 결과 화면(`LearningResult`, `BeforeAfterComparison`, `CriterionTransition`) 및 통합 3탭 `HistoryPage` | DONE | `UX-07`, `UX-09`, `UX-15~16` PASS |
| V36-P5 | 5 | P0 | `내 학습자료` 3단계 위저드·친화 색인 상태·삭제 동기화 재시도 UI·`DemoPage` 디자인 통일 | DONE | `UX-10`, `UX-19~20` PASS |
| V36-P6 | 6 | P0 | E2E 92/92(`UX-01~UX-20` 포함), 6종 뷰포트(`360~1920px`) 0px 넘침·12장 시각 QA, 로컬 Ollama 실측 검증 | DONE | 92/92 E2E · 로컬 `qwen3:4b` 3케이스 실측 PASS |
| V36-P7 | 7 | P1 | `docs/16_V3_6_COMPETITION_EDITION.md`, `docs/17_COMPETITION_DEMO_GUIDE.md`, `README`/`STATUS`/`BACKLOG` 갱신 | DONE | 최종 검증 완료 |
| V36-LIVE | - | P3 | 외부 유료 Gemini API 실모델 Smoke Test | BLOCKED | 무비용 원칙 · 외부 키 미사용 |
| V36-PILOT | - | P3 | 실제 대학생 사용성·학습 효과 파일럿 | SKIP | 자동화 테스트와 별도 수행 필요 |


## v4.0 PDF-First Personal AI Learning Studio (2026-12-10 · `v4_pdf_learning_studio`)

| ID | Phase | 우선 | 항목 | 상태 | 비고 |
|---|---|---|---|---|---|
| V4-P0 | 0 | P0 | 실제 체험용 제작 샘플 PDF 2종(`os-deadlock`, `db-acid`), `documentService` 반복 헤더/푸터 정리·저텍스트 경고, DB 정적 개념 오매칭 차단 | DONE | `documentService.test.ts` 6/6 PASS |
| V4-P1 | 1 | P0 | 길이 적응형 Stage 1 Blueprint(`full_document`/`toc_and_stratified`), Stage 2 `prepare-concept`(`source_pages` 격리 + GBNF `enum` + `sourceQuote` 검증), `warmup`, in-flight 중복 방지 | DONE | FastAPI pytest 89/89 PASS |
| V4-P2 | 2 | P0 | 프론트엔드 타입·`PolicyEngine` PDF 출처 라벨·`LocalAIService`·`pdfStudioPipeline`(취소/중복/오프라인 폴백)·`learningService` On-Demand Stage 2 | DONE | Vitest 162/162 PASS |
| V4-P3 | 3 | P0 | 3+1 내비게이션(`홈 · 내 강의실 · 학습 기록` + `설정`), PDF-First 홈(`PdfUploadDropzone`), `내 강의실`, `강의자료 상세`(PDF 원문 뷰어·스포일러 방지 로드맵), 가짜 `DocumentStart` 제거 | DONE | `V4-01~04`, `V4-08~09` E2E PASS |
| V4-P4 | 4 | P0 | PDF 개념 역설명 세션 연동·AI 진단(원문 근거)·교정 질문·Before/After 결과 비교·명시적 비상 Mock 분리 | DONE | `V4-05`, `V4-07`, `V4-10~11` E2E PASS |
| V4-P5 | 5 | P1 | 진단 후 불변 `v(N+1)` 평가 기준 수정 UI, 자료/개념 수정·`AI로 다시 분석`, 시연 워밍업 버튼, RTX 5060 8GB 3도메인 실측 벤치마크 및 스코프/GBNF 최적화 | DONE | `V4-06` E2E · RTX 5060 실측 6/6 자동확정 · 3/3 PASS |
| V4-P6 | 6 | P1 | 전체 E2E 104/104(`V4-01~V4-12` 포함), 6종 뷰포트 36매트릭스 `0px` 넘침·9종 시각 QA, `docs/18_V4_0_PDF_LEARNING_STUDIO.md`·`docs/17_COMPETITION_DEMO_GUIDE.md`·`README`/`STATUS`/`BACKLOG` | DONE | 총 355/355 자동화 테스트 PASS |
| V4-LIVE | - | P3 | 외부 유료 Gemini API 실모델 Smoke Test | BLOCKED | 무비용 원칙 · 외부 키 미사용 |
| V4-PILOT | - | P3 | 실제 대학생 사용성·학습 효과 파일럿 및 P2(OCR·인증·PostgreSQL/LangGraph 이관·100쪽+ 요약) | SKIP / TODO | 경진대회 이후 범위 |

## v4.1 Competition Final Edition — Feature Freeze · UI/UX Polish · Demo Stabilization (2026-12-10 · `v4_competition_final_polish`)

| ID | Phase | 우선 | 항목 | 상태 | 비고 |
|---|---|---|---|---|---|
| V41-P0 | 0 | P0 | 기준 브랜치(`v4_pdf_learning_studio`) 보존·신규 브랜치 분기·Feature Freeze·BEFORE 12장 캡처 | DONE | `screenshots/v41_before/` 12장 |
| V41-P1 | 1 | P0 | 디자인 시스템 정비(`tokens.css`, `v41.css`, `LoadingState`/`Toast`, 사이드바 연결 상태·악센트) | DONE | 3+1 정보 구조 유지 |
| V41-P2 | 2 | P0 | 핵심 화면 SCREEN 01~10 시각 고도화(4단계 분석, 스포트라이트·수직 타임라인, 4상태 진단·`내 문장` 하이라이트, 데스크톱 2단 분할 교정, 문장 변화 Before/After, 강의실 검색) | DONE | AFTER 12장 육안 검수·결함 3건 수정 |
| V41-P3 | 3 | P0 | `P0-01`(로컬 AI 자동 감지), `P0-02`(4종 원문 근거 분류), `P0-03`(v1↔v2 불변 비교 차단), `P0-04`(in-flight 중복 제거·제출 락) | DONE | pytest 90/90 · Vitest 164/164 PASS |
| V41-P4 | 4 | P0 | 실제 로컬 Ollama 5종 다중 문서 실측(`OLLAMA_NO_CLOUD=1`, \$0) · 6종 뷰포트 36매트릭스 0px · Playwright E2E 108/108 | DONE | 3분 시연 AI 총 `26.82s` · `V41-01~02` PASS |
| V41-P5 | 5 | P0 | `docs/19_V4_1_COMPETITION_FINAL.md`, `docs/17_COMPETITION_DEMO_GUIDE.md`, `README`/`STATUS`/`BACKLOG` 및 최종 보고서 아티팩트 | DONE | 최종 제출 준비 완료 |
| V41-LIVE | - | P3 | 외부 유료 Gemini API 실모델 Smoke Test | BLOCKED | 무비용 원칙 · 외부 키 미사용 |
| V41-PILOT | - | P3 | 실제 대학생 사용성 파일럿 및 외부 대학 배포 PDF 실전 테스트 | SKIP | 경진대회 이후 과제 |

## v4.2 release follow-ups

- [x] Textless scan fallback: continue with learner notes, with accurate source labels and no scan upload.
- [x] Phase 6: start offline self-check from a keyword when a scan has no readable text, show curated review notes separately from thin PDF evidence, and filter verified instructor records by concept.
- [ ] Optional OCR or multimodal scan reading; not part of the manual notes fallback.
- [x] Reuse a separately grounded transfer contract from the same Gemini preparation; five planned calls, with bounded fallback or retry when required.
- [x] Share the three-attempt transport and schema-repair budget across PDF generation, rubric preparation, and both evaluation routes. Verify consent enforcement on both evaluation routes.
- [x] Reconfirm the Gemini project's billing and quotas and rerun the synthetic browser flow on the revised provider with an application scenario absent from the sample PDF.
- [x] Continue through CHECKPOINT 01 and CHECKPOINT 02 under the user's 10.6 instruction to report together.
- [x] Meter actual Gemini HTTP calls across sessions in one FastAPI process, including retries, and record per-call token metadata and status without prompts, answers, or secrets.
- [x] Capture matching v4.1/v4.2 home, settings, and instructor screens at 390px and 1440px. Capture the v4.2 live session and three-part result.
- [x] Verify that 429, timeout, and browser disconnect recovery preserve the draft and that an explicit Mock run starts a separate session.
- [ ] Compare separate billing records and run a timed human rehearsal on the presentation computer. Automated paths A and B were timed.
- [x] Inspect app API responses, LocalStorage, SessionStorage, and synthetic PDF IndexedDB records for the exact configured key.
- [ ] Extend secret checks to historical screenshots and any deployed production logs.
