# STEP 06 — 원본 PDF 텍스트 추출

원본: [STEP06.pdf](../reference/STEP06.pdf)

자동 추출본: 표/그림의 배치와 화살표는 원본 PDF가 기준입니다.

## Page 1

```text
EXPLAIN-IT / STEP 06 / IMPLEMENTATION



MVP 통합 개발 명세서
2026.11.26 | v1.0 | 구현 전 확정할 개발 기준 및 작업 계획


목표: 검토된 데이터베이스 전공 개념을 대상으로 독립 설명 → 근거 기반 평가 → 자기 교정 → 새로운
상황 응용 → 기록 저장을 하나의 웹 서비스로 구현한다. 이번 산출물은 구현 지침이며 소스 코드, 실행
결과 및 실제 학생 평가 성과는 포함하지 않는다.

01 개발 범위

 단계                             기능 / 완료 목표


 P0 · 12.03                     승인 자료·루브릭, 질문·답변, 4종 판정, 근거, 힌트·재설명, 응용, 기록 및 재개·오류 복구


 P1 · 12.08                     자기평가 격차, 개념 리포트, 6~10명 파일럿 목표


 P2 · 12.14                     48~72시간 지연 인출, 복습 추천, 발표 안정화


 P3 · 이후                        음성, 교수자 집계, 다전공, 범용 자료 검색



02 최종 기술 구성

 영역                             기술


 Web                            React / TypeScript / Vite / Tailwind / TanStack Query / Recharts


 API · AI                       Python / FastAPI / Pydantic / LangGraph / LLM API


 Persistence                    PostgreSQL / SQLAlchemy / Alembic / PostgreSQL Checkpointer


 Infra · Test                   Docker Compose / Pytest / Vitest / Playwright


Vite·테스트 도구는 이번 제안. 패키지 버전, LLM 모델, 인증 방식은 팀 승인 및 호환성 테스트 후 고정한다. 공식 대회 제출 양식은 여전히
미확인.




Explain-It | STEP 06 통합 개발 명세 v1.0 | 내부 개발 기준                                                      01
```

## Page 2

```text
EXPLAIN-IT / STEP 06 / IMPLEMENTATION



통합 계약 및 설계 우선순위
STEP 02~05의 요구사항을 실제 구현의 단일 기준으로 정리


 계약                         STEP 06 구현 기준


 평가 정책                      설명 8/10 이상 + R2·R3 각 2 + 오개념·HOLD 0. 응용은 별도 승인 루브릭 및 도움 없는 새 문제.


 근거                         승인된 자료·루브릭 버전 고정. 누락·오개념 포함 근거 연결; 부재/충돌 시 HOLD. 스키마 장애는 기술
                            오류.


 질문                         초기에는 승인된 질문 풀 사용. 모델 생성 질문은 검토 없이 평가에 사용하지 않음.


 상태                         업무 DB run_status: INITIALIZING, RUNNING, WAITING_INPUT, REVIEW_REQUIRED,
                            FAILED_RETRYABLE, COMPLETED, CLOSED. 영구 실패는 CLOSED + 종료 사유로 기록.


 Resume                     thread_id=session.id; Command(resume=attempt_id). await_answer에서 저장된 답변·권한·
                            질문 일치 조회.


 힌트                         POST hints는 대기 질문에 대한 도움 노출 기록만 갱신. 새 interrupt를 만들지 않음. 서버가 도움 여
                            부를 산정.


 응용 실패                      교정은 phase=REVISE로 수행하되 평가 대상이 응용 교정인지 별도 correction_target으로 구분. 통
                            과 후 다른 승인 응용 문항을 배정.


 평가 정정                      기존 평가를 수정하지 않고 새 evaluation_version으로 저장; 보류 세션은 종료하고 정정 후 새 세션
                            으로 재검증.


 진행률                        업무 DB를 UI 조회 기준으로 사용. Graph 상태를 확인하기 전 RUNNING 완료 처리 금지.



변경 관리
상충하는 이전 예시에서는 STEP 04의 영속화·API 계약을 우선하고, STEP 06의 보완 규칙은 변경 기록으로 관리한다.
DB/API 필드 변경은 Alembic migration과 OpenAPI 계약에 반영하며 양쪽 팀원이 검토한다.




Explain-It | STEP 06 통합 개발 명세 v1.0 | 내부 개발 기준                                                             02
```

## Page 3

```text
EXPLAIN-IT / STEP 06 / IMPLEMENTATION



프로젝트 구조 및 실행 환경
모노레포 · 2인 팀 · 하나의 PostgreSQL 서버와 단일 실행 워커


  explain-it/
    apps/web/                 # React + TypeScript
    apps/api/
       app/routers/           # HTTP API / auth
       app/services/          # scoring / session policy
       app/repositories/      # database operations
       app/models/            # SQLAlchemy schema
       app/schemas/           # Pydantic contracts
       app/workflows/nodes/    # LangGraph nodes
       app/knowledge/         # approved evidence retrieval
       app/prompts/           # versioned prompts
       app/workers/           # persisted request worker
       migrations/            # Alembic
       tests/
    content/seed/             # approved content only
    docs/                     # STEP 01-06 PDFs / decisions
    compose.yaml
    .env.example
    README.md




Compose 서비스 및 환경 변수

 서비스                           기준


 db                            PostgreSQL, named volume, healthcheck; 업무 스키마와 checkpoint 논리 분리


 api                           migration 완료 후 시작; /health/live, /health/ready


 worker                        동일 API 이미지, 별도 명령, 단일 인스턴스; 요청 큐 소비


 web                           API base URL만 공개; 비밀 키는 서버 환경 변수로 제한


환경 변수 예시: DATABASE_URL, CHECKPOINT_DATABASE_URL, LLM_API_KEY, LLM_MODEL, AUTH_SECRET,
CORS_ORIGINS. .env는 Git 제외. 실제 실행 명령은 Compose 및 README 작성 후 검증.




Explain-It | STEP 06 통합 개발 명세 v1.0 | 내부 개발 기준                                                    03
```

## Page 4

```text
EXPLAIN-IT / STEP 06 / IMPLEMENTATION



백엔드 구현 순서
P0: 영속화와 평가 정책 먼저, 이후 Graph와 UI 연동


 작업                           구현 내용 / 수용 기준


 B01 · DB                     STEP 04의 19개 테이블, PK/FK/UQ/CHECK, migration. 빈 DB에서 upgrade 성공; 승인 콘텐츠
                              seed.


 B02 · 정책                     루브릭 기반 점수 계산 순수 함수. HOLD 하나라도 있으면 total_score/passed NULL. R2/R3·오개념
                              테스트.


 B03 · 자료                     PDF 페이지 텍스트 추출, source_versions·evidence_chunks·criterion_evidence 연결. 이미지
                              PDF 수동 검토.


 B04 · 평가                     LLM adapter / 구조화 판정 후보 / 항목 중복 및 누락 검증 / 인용 원문과 승인 ID 확인. 의미적 지지
                              검토 별도.


 B05 · Graph                  load_context → prepare_question → await_answer → retrieve → evaluate → validate →
                              decide → commit → route. 교정/응용/보류/종료 경로.


 B06 · 큐                      requests 영속화, 단일 worker, 동일 thread 중복 실행 금지. 저장 후 resume, 실패 위치에 따라 재
                              개.


 B07 · API                    OpenAPI 계약, 인증 및 소유권, 멱등 키, 세션 버전, 오류 코드, 운영자 검토.


 B08 · 통합                     실제 DB와 Graph, fake LLM으로 재현 테스트. 실제 LLM 연결 검증은 별도 수행.



평가 함수의 결정 규칙
  if any(j.verdict == "HOLD" for j in judgments):
      return None, None, "REVIEW_REQUIRED"
  score = sum(j.score for j in judgments)
  passed = (score >= rubric.pass_score
             and all_core_items_full
             and not has_misconception)
  # Only after schema, provenance and rubric validation.



위는 구현 의사코드이다. 모델 출력 오류를 학습자 HOLD로 바꾸지 않고 제한 재시도 후 기술 오류로 기록한다.




Explain-It | STEP 06 통합 개발 명세 v1.0 | 내부 개발 기준                                                                     04
```

## Page 5

```text
EXPLAIN-IT / STEP 06 / IMPLEMENTATION



LangGraph · 요청 큐 실행 계약
STEP 03 실행 구조와 STEP 04 데이터 영속화 연결



정상 요청 흐름

 순서                        처리


 1. 접수                     권한, 멱등 키·payload hash, version, question_id 검증. DB 트랜잭션으로 attempt + request 저장
                           및 RUNNING 전환.


 2. 워커                     PENDING 요청을 짧은 트랜잭션으로 claim. 저장된 checkpoint 대조 후 interrupt라면 제출 ID로
                           resume; 이미 진행했다면 해당 위치에서 복구.


 3. 평가                     승인 근거 검색 → LLM 후보 → 구조/근거 검증 → 결정. LLM 호출 동안 DB 트랜잭션 유지 금지.


 4. 커밋                     evaluation·judgments·evidence·progress를 저장. attempt_id/evaluation_version 및 요청 연결로
                            동일 결과 재사용.


 5. 동기화                    다음 interrupt 또는 END 확인 후 세션 상태·question·phase·version·요청 결과 확정.


 6. 조회                     UI는 GET session으로 현재 next_action 확인. 60초 초과는 지연 안내이며 실행 취소가 아님.



실패 및 재개

 상황                               조치


 접수 후 종료                          PENDING 요청 재처리. 원문 보존.


 RUNNING 중 종료                     단일 기존 워커 종료 확인 후 복구. checkpoint/attempt/evaluation 대조.


 평가 커밋 후 종료                       기존 결과를 재사용하며 Graph 경로와 UI 상태 동기화.


 힌트 / 종료                          힌트 단계 1~3, 세션 잠금 하에 노출 기록. 3단계 후 재제출 또는 해설/종료. 최대 5회 교정 시
                                  도 제안.


워커 단일 운영을 전제하며 다중 워커 확장 시 lease, fencing 및 stale claim 정책을 별도로 검증해야 한다. 외부 모델 호출의 정확히 한
번 실행은 보장하지 않는다.




Explain-It | STEP 06 통합 개발 명세 v1.0 | 내부 개발 기준                                                               05
```

## Page 6

```text
EXPLAIN-IT / STEP 06 / IMPLEMENTATION



API 계약 보완 및 화면 연동
기존 /api/v1 유지 · 미정 필드를 개발용으로 구체화


 계약                                             보완 필드 및 규칙


 GET /sessions?status=active                    사용자 본인의 활성 세션 목록. cursor/limit 적용. 개념별 활성 세션 최대 1개 제
                                                안.


 GET /sessions/{id}                             version, phase, run_status, learning_status, question, evaluation_id,
                                                hint_level, next_action, retryable; correction_target은 필요 시 반환.


 POST /sessions/{id}/hints                      evaluation_id, expected_version, Idempotency-Key. 노출된 힌트 content,
                                                level, version 반환. 대기 질문 유지.


 GET /evaluations/{id}                          판정별 evidence: chunk_id, title, version, page 또는 URL, quote. 근거 미확
                                                인 시 HOLD 사유 제공.


 POST /auth/login · GET /me                     파일럿용 운영자 발급 계정 및 단기 토큰 방식 제안. 비밀번호 해시 저장, 만료·역
                                                할·소유권 검증. 인증 구현 전 팀 승인.


 GET /admin/reviews · POST                      운영자 전용 목록 및 정정. 사유·새 평가 버전 저장. P0는 동일 규칙의 CLI 대체 허
 /admin/reviews/{id}/resolve                    용.


 POST /sessions/{id}/close                      현재 버전 확인. RUNNING 중 409; WAITING_INPUT/REVIEW_REQUIRED 등
                                                허용 상태에서 종료 사유 저장.



next_action 표준 값
ANSWER, WAIT, REQUEST_HINT, REVISE, ANSWER_TRANSFER, REQUEST_REVIEW, RETRY, VIEW_REPORT,
CLOSE. 서버가 결정하며 UI는 상태와 next_action 조합으로 표시한다. 교정 화면에서 힌트 없이 재설명도 허용하되
assisted는 실제 노출 이력으로만 산정.

정확한 OpenAPI 모델은 구현 전 동결한다. 공개 학생 응답에 정답 루브릭, 비밀 키, 타 사용자 기록을 포함하지 않는다.




Explain-It | STEP 06 통합 개발 명세 v1.0 | 내부 개발 기준                                                                           06
```

## Page 7

```text
EXPLAIN-IT / STEP 06 / IMPLEMENTATION



프론트엔드 개발 작업
STEP 05 디자인 토큰과 UI-01~07을 서버 상태와 연결


 작업                            수용 기준


 F01 · AppShell                Primary #635BFF, Midnight #101B35, Teal #0F766E. 모바일 360px/데스크톱 1280px 검증
                               목표.


 F02 · 홈                       과목·개념·활성 세션 조회. 신규 시작 및 재개 가능. 빈 데이터 및 API 오류 표시.


 F03 · 설명                      정답 없는 질문, 답변 입력, 빈값 차단, 초안 보존. 같은 제출의 재시도는 같은 멱등 키.


 F04 · 진단                      4종 판정과 항목별 점수/사유/근거. HOLD는 총점 미확정. 실제 근거 발췌 표시.


 F05 · 교정                      서버 hint_level 및 이전 설명 표시. 3단계 제한. 서버 평가 후 다음 화면 이동.


 F06 · 응용                      이전 힌트·정답 숨김, 새 질문. 응용 실패 후 교정/새 문항. 기준 충족 후 완료 화면.


 F07 · 리포트                     P1: 실제 progress, 자기평가 격차, 동일 루브릭 점수 비교. 가상 수치 금지.


 F08 · 운영자                     승인·검토 기능. P0에서는 CLI 가능. 화면과 API 모두 권한 통제.



클라이언트 상태 규칙
TanStack Query: 서버 상태, RUNNING 동안 제한된 polling, 오류 후 상태 재조회. React State: 입력 및 UI 상태. 초안은
기본 메모리 보관, 새로고침 보존은 개인정보 안내·만료·삭제 정책을 승인한 뒤 적용.

색상만으로 판정하지 않는다. 키보드 포커스, 라벨, 오류 안내, aria-live 처리 상태를 제공하고 실제 접근성 테스트를 수행한다.




Explain-It | STEP 06 통합 개발 명세 v1.0 | 내부 개발 기준                                                              07
```

## Page 8

```text
EXPLAIN-IT / STEP 06 / IMPLEMENTATION



개발 WBS 및 병렬 작업 분담
일정은 계획이며 실제 진행 상황을 의미하지 않음


 기간                 팀원 A · AI/Backend            팀원 B · Web/Integration      완료 게이트


 11.26~27           DB/API 계약, 루브릭·근거 검토         UI shell, API type, 화면 골격   계약·자료 동결


 11.28~29           Migration, 점수 함수, mock LLM   홈·설명·진단 UI, mock API        스키마/정책 테스트


 11.30~12.01        Graph, interrupt, 워커, API    교정·응용, polling, 오류 처리       핵심 경로 연결


 12.02              실제 LLM·복구 검증                 통합 E2E, 시연 흐름               사전 신청 확인


 12.03              권한·중복·HOLD 검증                반응형·재개·실패 테스트               P0 release gate


 12.04~05           AI/사람 평가 비교                  파일럿 지원·리포트                  실제 응답 수집


 12.06~08           결과 분석·수정                     제안서·데모 안정화                  제안서 제출


 12.09~14           P2 지연 인출·회귀                  시연 및 발표 준비                  발표 평가



공동 작업 및 위험 관리
브랜치 예시: main / feat/api-* / feat/web-*; 작은 PR 단위로 병합하고 API 변경은 상대 팀원 확인 후 적용. 매일 통합 테
스트를 우선한다. 승인된 자료가 없거나 평가 근거가 부정확하면 파일럿을 진행하지 않는다.

일정 지연 시 P1/P2부터 축소. P0 보류·오류·기록 보존·권한은 유지한다. mock 데모는 반드시 mock임을 표시한다.




Explain-It | STEP 06 통합 개발 명세 v1.0 | 내부 개발 기준                                                  08
```

## Page 9

```text
EXPLAIN-IT / STEP 06 / IMPLEMENTATION



테스트와 릴리스 게이트
실제 실행 결과가 아닌 검증 계획 / 완료 여부는 테스트 증적으로 판정


 ID              검증 시나리오                           기대 결과


 T01             미승인 루브릭·근거                        세션 생성/평가 차단


 T02             8점, 핵심 미충족 또는 오개념                 불통과; 교정 이동


 T03             HOLD 하나 이상                        총점·통과 NULL; 검토


 T04             없는 출처 ID/잘못된 인용                   해당 결과 보류 또는 기술 오류


 T05             오개념 → 힌트 → 재설명                    원문·도움 이력 보존, 응용 진입


 T06             응용 실패 → 교정 → 새 문제                 이전 정답 숨김, 독립 응용 재검증


 T07             동일 키·다른 payload / stale version   409, 중복 attempt 없음


 T08             평가 저장 전후 worker 강제 종료             기존 제출 복구, 중복 평가 없음


 T09             타 사용자 세션 / 관리자 API                접근 차단; 데이터 노출 없음


 T10             새로고침·60초 지연·모델 장애                 서버 상태 확인, 제출 원문 보존


 T11             360px 및 키보드 탐색                    입력·판정·근거 확인 가능


 T12             실제 LLM 및 검토된 문제 세트                사람 채점과 비교 및 오류 기록



릴리스 기준
Migration, 백엔드 단위/통합, UI 테스트, E2E, 실제 모델 smoke test를 수행하고 결과 로그·실패 원인·재현 절차를 기록한
다. P0 미통과 시 발표용 mock만 별도 표시하고 실제 학습 효과로 주장하지 않는다.




Explain-It | STEP 06 통합 개발 명세 v1.0 | 내부 개발 기준                                 09
```

## Page 10

```text
EXPLAIN-IT / STEP 06 / IMPLEMENTATION



AI 코딩 에이전트 작업 지침
Codex / 개발 팀 공통 인계 · 단계별 실행 및 검증


역할: Explain-It의 시니어 풀스택 개발자. docs의 STEP 01~06을 읽고 STEP 06 보완 계약을 적용한다. 없는 파
일과 테스트 결과를 만들었다고 보고하지 않는다. 변경 전에 현재 저장소·도구·버전을 조사하고, 충돌과 미확정
사항을 기록한다.

 Phase                         에이전트 실행 지시


 A. Bootstrap                  모노레포, compose, .env.example, 의존성 lock, README. 빈 환경에서 재현 가능한 설치 방법
                               작성.


 B. Domain                     DB migration, 검토 seed, rubric/score 정책, 오류 타입, 단위 테스트. 승인 없이 콘텐츠를 확정하
                               지 않음.


 C. Workflow                   LLM adapter + fake, 근거 검증, StateGraph, PostgreSQL checkpoint, interrupt/resume, 라
                               우팅 테스트.


 D. API                        인증/소유권, 세션·attempt·hint·review API, DB 요청 큐 및 복구. OpenAPI와 TypeScript 타입
                               정합성 유지.


 E. UI                         UI-01~06, 디자인 토큰, API 연동, 상태·오류·보류 및 접근성. 운영자 CLI 허용.


 F. Verify                     실제 DB 및 mock LLM E2E → 실제 모델 smoke test → 실패 복구 → README에 실행·테스트
                               결과 기록.



작업 원칙
한 Phase 완료 후 테스트를 실행하고 변경 파일, 명령, 통과/실패, 남은 문제를 보고한다. 기능을 TODO나 더미 응답으로 숨
기지 않는다. mock과 실제 모델 모드를 구분한다. 보안 키·개인 답변·정답 루브릭을 로그에 노출하지 않는다.

다음 STEP 07: 파일럿 설계 및 실행, 독립 문항·사람 교차 채점, 실제 데이터 분석. 구현이 완료되었다는 증거가 확보된 뒤 시행한다.




Explain-It | STEP 06 통합 개발 명세 v1.0 | 내부 개발 기준                                                                      10
```

## Page 11

```text
EXPLAIN-IT / STEP 06 / IMPLEMENTATION



근거 문서 및 미확정 사항
문서의 사실과 신규 설계 판단 구분


 기준 문서                                          반영 내용


 STEP 01 개선 제안서, 1~11쪽                          대회 일정, 문제 정의, 학습 루프, MVP 범위, 효과 검증


 STEP 02 PRD, 1~10쪽                             FR-01~15, NFR, 화면 요구사항, 루브릭, 일정


 STEP 03 아키텍처, 1~11쪽                            StateGraph, 승인 근거, interrupt/resume, 검증 및 복구


 STEP 04 ERD/API, 1~11쪽                         19개 업무 테이블, API, 상태, 요청 큐, 멱등성


 STEP 05 UI/UX, 1~10쪽                           디자인 토큰, 화면별 계약, 반응형·접근성, API 공백



개발 전 승인 또는 검증이 필요한 항목
1. 시범 자료의 사용 권한, DBMS/버전 및 루브릭·질문 승인 담당자.
2. 인증 방식과 계정 발급 정책, 개인정보 보관·삭제, 외부 모델 API 처리 정책.
3. 모델 제공사, 패키지 버전, 토큰/비용 한도 및 실제 응답 시간.
4. 활성 세션 제한, 최대 교정 5회, next_action, correction_target, 정정 후 새 세션 및 종료 규칙.
5. 공식 경진대회 제출 양식과 심사기준. 실제 파일럿 참가 및 평가자 확보.


완료 상태의 구분
STEP 01~05 기획·설계 산출물과 STEP 06 통합 개발 명세는 문서화되었다. 소스 코드, PostgreSQL
migration, API 실행, 실제 LLM 평가, 브라우저 테스트 및 파일럿 결과는 이 문서에서 제공하거나 검증하지 않
았다. 따라서 MVP 구현 완료를 의미하지 않는다.




Explain-It | STEP 06 통합 개발 명세 v1.0 | 내부 개발 기준                                                  11
```
