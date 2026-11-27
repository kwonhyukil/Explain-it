# STEP 04 — 원본 PDF 텍스트 추출

원본: [STEP04.pdf](../reference/STEP04.pdf)

자동 추출본: 표/그림의 배치와 화살표는 원본 PDF가 기준입니다.

## Page 1

```text
EXPLAIN-IT / STEP 04 / 01


데이터베이스 및 API 설계
v1.0 | 2026.11.26 | STEP 02 PRD 및 STEP 03 아키텍처에 연결되는 구현 계약서



설계 목표
학생의 최초 설명과 수정 설명을 보존하고, 승인된 평가 기준과 출처를 고정하여 각 평가의 근거를 재현한다. 앱 DB를 학
습 기록의 기준으로 삼고 Checkpointer는 실행 재개에 사용한다.

 영역                                선택 및 책임

 Database                          PostgreSQL / 업무 데이터와 체크포인터 논리 분리

 Backend                           FastAPI + Pydantic / HTTP 계약과 검증

 ORM / Migration                   SQLAlchemy 2.x + Alembic (신규 제안, 버전 미확정)

 식별 / 시간                           UUID, TIMESTAMPTZ(UTC), 정수 version

 실행                                단일 학습 세션당 하나의 Graph thread, 순차 처리

 자료 범위                             검토된 데이터베이스 개념 3~5개 및 설명·응용 루브릭



이번 단계 산출물
전체 ERD, 테이블별 필드 및 제약, 평가 저장 정책, REST API, 요청/응답 예제, 상태 및 오류 계약, 중복 제출과 복구 절
차, 테스트 및 UI 단계 인계.


확정하지 않은 사항
공식 대회 양식, 인증 제공사, LLM 제공사, PostgreSQL 및 패키지 버전, 실제 승인 자료 및 평가 정확도는 미확정이다.
본 문서는 설계 제안이며 SQL 실행 또는 API 구현은 완료하지 않았다.




Explain-It | STEP 04 ERD 및 API 설계 v1.0 | 내부 개발 기준                             01
```

## Page 2

```text
EXPLAIN-IT / STEP 04 / 02


전체 ERD 및 데이터 영역
1:N 관계를 중심으로 분리하고 N:M 근거 연결을 관계 테이블로 구현한다. 아래 도식은 핵심 관계를 단순화한 논리 ERD
이다.




                users                                    courses                  concepts




           source_versions                            rubric_versions             questions




          evidence_chunks                              rubric_items                sessions




         criterion_evidence                                                       attempts




                                                       evaluations




             judgments                              judgment_evidence              progress




추가 관계: users 1:N sessions/progress; sessions 1:N requests/hints; questions 1:N attempts;
evidence_chunks 1:N judgment_evidence. sources 1:N source_versions. 전체 FK는 다음 페이지를 기준으로 한다.




Explain-It | STEP 04 ERD 및 API 설계 v1.0 | 내부 개발 기준                                             02
```

## Page 3

```text
EXPLAIN-IT / STEP 04 / 03


콘텐츠 및 근거 스키마
모든 id는 UUID PK, 날짜는 TIMESTAMPTZ. 별도 표시가 없는 필드는 NOT NULL. UQ=UNIQUE, FK=외래키, ?
=NULL 허용.


 테이블                             주요 컬럼 / 제약

 users                           id, display_name TEXT, role TEXT(student/admin), created_at; deleted_at?

 courses                         id, title TEXT, code TEXT UQ, created_at

 concepts                        id, course_id FK, code TEXT, title TEXT, description TEXT; UQ(course_id, code)

 sources                         id, course_id FK, title TEXT, kind TEXT(PDF/TECH_DOC), created_at

 source_versions                 id, source_id FK, version INT, locator TEXT, sha256 TEXT, status TEXT, approved_by?
                                 FK users, approved_at?; UQ(source_id, version)

 evidence_chunks                 id, source_version_id FK, locator TEXT(page/section), content TEXT, content_hash
                                 TEXT; UQ(source_version_id, locator, content_hash)

 rubric_versions                 id, concept_id FK, phase TEXT(EXPLAIN/TRANSFER/RETENTION), version INT, status
                                 TEXT, pass_score SMALLINT, approved_by? FK, approved_at?; UQ(concept_id, phase,
                                 version)

 rubric_items                    id, rubric_version_id FK, code TEXT, description TEXT, partial_rule TEXT, max_score
                                 SMALLINT=2, is_core BOOL; UQ(rubric_version_id, code)

 criterion_evidence              rubric_item_id FK, chunk_id FK; 복합 PK(rubric_item_id, chunk_id)

 questions                       id, rubric_version_id FK, prompt TEXT, status TEXT, created_at; 승인 후 수정 대신 신규
                                 ID 발급



버전 정책
APPROVED 자료와 루브릭은 내용 변경 금지. 수정본은 새로운 버전으로 등록한다. 루브릭 승인 시 연결된 모든 자료와
항목 수, 합계, 기준 점수 검증. 이전 질문 및 평가의 참조는 유지한다. 승인 철회 자료는 새 평가에 사용하지 않고 기존 세
션은 검토 대상으로 전환한다.




Explain-It | STEP 04 ERD 및 API 설계 v1.0 | 내부 개발 기준                                                                      03
```

## Page 4

```text
EXPLAIN-IT / STEP 04 / 04


학습 세션과 평가 데이터
세션은 실행 단위, attempt는 학생 제출 단위, evaluation은 한 제출에 대한 평가 버전이다.


 테이블                             주요 컬럼 / 제약

 sessions                        id, user_id FK, concept_id FK, explanation_rubric_id FK, transfer_rubric_id FK,
                                 retention_rubric_id? FK, current_question_id? FK, phase, run_status, version INT,
                                 created_at, updated_at; thread_id는 id와 동일

 attempts                        id, session_id FK, question_id FK, attempt_no INT, phase, answer TEXT, self_score?
                                 SMALLINT(0~100), assisted BOOL, submitted_at; UQ(session_id, attempt_no)

 evaluations                     id, attempt_id FK, rubric_version_id FK, evaluation_version INT, model_id TEXT,
                                 prompt_version TEXT, total_score? SMALLINT, passed? BOOL, status, created_at;
                                 UQ(attempt_id, evaluation_version)

 judgments                       id, evaluation_id FK, rubric_item_id FK, verdict TEXT, score? SMALLINT, reason TEXT;
                                 UQ(evaluation_id,rubric_item_id)

 judgment_evidence               judgment_id FK, chunk_id FK, quote TEXT; 복합 PK(judgment_id,chunk_id)

 hints                           id, evaluation_id FK, level SMALLINT(1~3), content TEXT, exposed_at?;
                                 UQ(evaluation_id,level)

 progress                        user_id FK, concept_id FK, status TEXT, last_evaluation_id? FK, review_due_at?,
                                 updated_at; 복합 PK(user_id,concept_id)

 requests                        id, user_id FK, scope TEXT, idempotency_key TEXT, payload_hash TEXT, session_id?
                                 FK, attempt_id? FK, status, response_code? INT, response_body? JSONB, created_at,
                                 updated_at; UQ(user_id,scope,idempotency_key)



관계 검증
질문/평가/루브릭이 동일 개념·단계에 속하는지 서비스와 DB 복합 FK 또는 트리거로 검증한다. progress의
last_evaluation은 같은 사용자·개념에 속해야 한다. 제출 원문과 완료 평가를 직접 수정하지 않는다.




Explain-It | STEP 04 ERD 및 API 설계 v1.0 | 내부 개발 기준                                                                       04
```

## Page 5

```text
EXPLAIN-IT / STEP 04 / 05


평가 정책 및 데이터 무결성
PRD 통과 기준을 서버 코드로 강제한다. LLM은 항목별 판정 후보를 반환하며 합산 및 상태 변경 권한은 없다.


 판정                               저장 규칙

 MATCH                            score=2; 근거 필수

 MISSING                          score=0 또는 1; 누락 사유 및 루브릭 근거

 MISCONCEPTION                    score=0; 반증 근거 및 사유 필수

 HOLD                             score=NULL; 보류 사유 필수, 근거 부족 허용


5개 항목 x 2점 = 10점. 설명 통과 = 총점 8점 이상 AND 핵심 항목 모두 2점 AND 오개념 0 AND 보류 0. HOLD가 하
나라도 있으면 전체 total_score와 passed를 NULL로 저장한다. 응용은 별도 승인 루브릭으로 평가하며, 초기 기준은 동
일하게 8/10으로 제안한다. 도움을 받은 응용은 독립 응용 통과로 기록하지 않는다.

  CHECK (
      (verdict = 'MATCH' AND score IS NOT NULL AND score = 2) OR
      (verdict = 'MISSING' AND score IS NOT NULL AND score IN (0,1)) OR
      (verdict = 'MISCONCEPTION' AND score IS NOT NULL AND score = 0) OR
      (verdict = 'HOLD' AND score IS NULL)
  )



추가 제약 및 인덱스
항목 전체 존재 여부와 근거 소속, 승인 여부, 총점 정합성은 단일 행 CHECK로 표현할 수 없어 커밋 서비스/복합 FK/트
리거로 검증한다. 인덱스: sessions(user_id,updated_at), attempts(session_id,attempt_no),
evaluations(attempt_id,evaluation_version), progress(user_id,review_due_at), requests(status,updated_at).
FK 참조 컬럼은 조회 패턴에 맞추어 인덱싱한다. [1]




Explain-It | STEP 04 ERD 및 API 설계 v1.0 | 내부 개발 기준                                                       05
```

## Page 6

```text
EXPLAIN-IT / STEP 04 / 06


상태 관리 및 실행 복구
업무 상태와 Graph 실행 상태를 별도로 유지한다. 상태 조회의 기준은 업무 DB이며 재개 가능 여부는 Checkpointer와
대조한다.


 업무 학습 상태                                      기록 시점

 NOT_STARTED                                   설명 전

 NEEDS_CORRECTION                              설명/응용 기준 미충족

 EXPLANATION_PASSED                            최초 독립 설명 통과

 REVISION_PASSED                               힌트 후 재설명 통과

 TRANSFER_PASSED                               도움 없는 응용 통과

 RETENTION_PASSED                              지연 독립 검증 통과

 REVIEW_REQUIRED                               근거 부족/충돌로 보류


 run_status                                    의미

 INITIALIZING / RUNNING                        질문 준비 또는 평가 진행

 WAITING_INPUT                                 interrupt로 사용자 답변 대기

 REVIEW_REQUIRED                               판정 보류, 운영자 확인 필요

 FAILED_RETRYABLE                              기술 실패; 제출 원문 유지

 COMPLETED / CLOSED                            응용·지연 성공 또는 사용자 종료



체크포인트 계약
thread_id=session.id. Graph에 제출 ID만 전달하고 서버에서 answer를 조회한다. 체크포인터 테이블은 라이브러리
마이그레이션으로 관리하며 직접 작성하지 않는다. 기존 평가가 이미 커밋되었다면 해당 evaluation을 재사용하고 그래
프 경로를 복구한다. 동일 thread의 실행은 단일 실행자로 제한한다.




Explain-It | STEP 04 ERD 및 API 설계 v1.0 | 내부 개발 기준                          06
```

## Page 7

```text
EXPLAIN-IT / STEP 04 / 07


REST API 목록 및 권한
Base path: /api/v1. 모든 학생 API는 인증 필요, user_id는 인증 토큰에서 얻는다. 관리자 API는 역할 검사. UUID 경로
변수는 {id}로 표기한다.


 Method / Endpoint                                  기능 / 반환

 GET /courses                                       과목 목록 / 200

 GET /courses/{id}/concepts                         승인된 학습 개념 및 개인 상태 / 200

 POST /sessions                                     학습 세션 생성·질문 준비 / 201 또는 202

 GET /sessions/{id}                                 현재 질문, 실행 상태, 버전 / 200

 POST /sessions/{id}/attempts                       설명·교정·응용 답변 제출 / 202 또는 200

 POST /sessions/{id}/hints                          단계별 힌트 노출 요청 / 200 또는 202

 POST /sessions/{id}/retry                          실패한 실행 복구 / 202 또는 200

 POST /sessions/{id}/close                          세션 종료 / 200

 GET /sessions/{id}/attempts                        설명 및 평가 이력 / 200

 GET /evaluations/{id}                              항목별 진단·근거 / 200

 GET /me/progress                                   개념별 학습 현황 / 200

 POST /evaluations/{id}/review                      판정 검토 요청 / 202

 POST /admin/sources                                자료 등록 / 201

 POST /admin/rubrics                                루브릭 초안 등록 / 201

 POST /admin/rubrics/{id}/approve                   근거·질문 검토 후 승인 / 200


P0 관리 화면이 지연될 경우 운영자 CLI/seed로 동일한 승인 규칙을 적용한다. P1 대시보드 및 P2 복습은 기존
progress와 신규 세션을 재사용한다. 목록은 cursor/limit을 사용하고, 정답 루브릭 원문은 설명 전 학생 응답에 노출하
지 않는다.




Explain-It | STEP 04 ERD 및 API 설계 v1.0 | 내부 개발 기준                                 07
```

## Page 8

```text
EXPLAIN-IT / STEP 04 / 08


API 계약: 세션과 답변 제출
예시는 설명을 위한 가상 데이터이다. 실제 UUID와 세션 버전은 서버 응답으로 전달된다.



POST /api/v1/sessions

  Idempotency-Key: <client UUID>
  { "concept_id": "<UUID>", "mode": "EXPLAIN" }


  201 Created (질문 준비 완료)
  { "session_id": "<UUID>", "version": 1,
   "run_status": "WAITING_INPUT", "phase": "EXPLAIN",
   "question": { "id": "<UUID>", "prompt": "트랜잭션을 설명하세요." } }



POST /api/v1/sessions/{id}/attempts

  Idempotency-Key: <client UUID>
  { "question_id": "<UUID>", "expected_version": 1,
   "answer": "여러 SQL을 하나의 작업 단위로 처리합니다.",
   "self_score": 80 }


  202 Accepted
  { "session_id": "<UUID>", "attempt_id": "<UUID>",
   "run_status": "RUNNING", "version": 2 }


202는 저장된 요청을 서버 실행자가 처리한다는 의미이며 완료를 보장하지 않는다. GET /sessions/{id}로 상태를 조회
하고 준비 완료 시 evaluation_id와 다음 행동을 받는다. 파일럿 초기에는 DB requests를 실행 큐로 사용하며 단일 워커
로 시작한다.


응답 공통 규칙
같은 Idempotency-Key와 동일 정규화 payload는 기존 결과 또는 현재 처리 상태를 반환한다. 다른 payload로 재사용
하면 409. 이전 질문 또는 버전 제출은 409. 인증 실패 401, 권한 없음 403 또는 존재 은닉 404, 잘못된 요청 422.




Explain-It | STEP 04 ERD 및 API 설계 v1.0 | 내부 개발 기준                             08
```

## Page 9

```text
EXPLAIN-IT / STEP 04 / 09


API 계약: 평가와 교정
판정 예시: 5개 항목 중 일부만 표시한 축약 응답. 실제 반환은 승인된 루브릭의 모든 항목을 포함한다.


  GET /api/v1/evaluations/{id} -> 200
  { "evaluation_id": "<UUID>", "total_score": 3,
   "passed": false, "rubric_version_id": "<UUID>",
   "judgments": [
    { "criterion_id": "<UUID>", "verdict": "MATCH", "score": 2,
      "reason": "작업 단위 설명", "evidence": ["<chunk UUID>"] },
    { "criterion_id": "<UUID>", "verdict": "MISSING", "score": 1,
      "reason": "원리 설명 부족", "evidence": ["<chunk UUID>"] }
   ], "next_action": "REQUEST_HINT" }



힌트 및 응용 규칙
POST /sessions/{id}/hints: Idempotency-Key, evaluation_id, expected_version. 서버가 다음 level(1~3)을 산정하
고 노출 기록 저장. 학생이 재제출하면 assisted=true. 힌트 노출은 새 interrupt를 만드는 것이 아니라 기다리는 질문의
지원 이력을 갱신한다. 응용 실패 시 교정 후 신규 독립 응용 문제로 검증한다.


오류 응답 예시

  409 Conflict
  { "error": { "code": "STALE_VERSION",
   "message": "현재 학습 상태를 다시 조회해 주세요.",
   "retryable": false }, "request_id": "<UUID>" }


추가 오류 코드: INVALID_QUESTION(409), IDEMPOTENCY_CONFLICT(409), SESSION_BUSY(409),
INVALID_INPUT(422), MODEL_UNAVAILABLE(503), RATE_LIMITED(429). 근거 부족은 HTTP 오류가 아니라 정
상적인 평가 HOLD이다.




Explain-It | STEP 04 ERD 및 API 설계 v1.0 | 내부 개발 기준                                                09
```

## Page 10

```text
EXPLAIN-IT / STEP 04 / 10


트랜잭션 및 중복 제출 방지
장시간 LLM 호출 중에 DB 트랜잭션을 유지하지 않는다. Checkpointer와 업무 DB 간 원자성은 보장하지 않는다.


 순서                          처리 절차

 1. 접수                       인증 → 멱등 키 조회 → 세션 행 잠금 → 질문·버전 검증 → request + attempt 저장 → RUNNING
                             및 version 증가 → 커밋

 2. 실행                       단일 워커가 요청을 가져와 thread 상태 대조. interrupt 대기이면
                             Command(resume=attempt_id). 이미 진행된 경우 재개 위치 확인.

 3. 평가                       근거 조회 → LLM 평가 → 스키마 및 근거 검증 → 서버 점수/경로 계산. API 실패시 제한 재시도.

 4. 결과 저장                    evaluation, judgments, evidence, progress를 짧은 트랜잭션으로 저장. 같은 attempt/version이
                             존재하면 재사용.

 5. 다음 질문                    다음 Graph interrupt 또는 END 확인 후 current_question, phase, run_status, request 결과 갱
                             신.

 6. 클라이언트                    GET 상태 조회. 60초 초과 시 안내; 실행이 취소되었다고 가정하지 않음.



복구 결정표

 장애 위치                                재개 기준

 접수 후 실행 전                            PENDING request에서 다시 시작

 평가 저장 전                              제출 원문으로 재평가; 모델 재호출 가능

 평가 저장 후                              기존 평가 재사용, 다음 질문 및 상태 동기화

 HTTP 응답 유실                           같은 키로 기존 요청 결과 조회

 워커 중단                                단일 워커 종료 확인 후 재실행; 다중 워커는 fencing/lease 검증 필요


DB 요청 큐는 이번 MVP 설계 추가 사항이다. 백그라운드 워커 또는 재시작 복구 실제 구현 및 장애 테스트가 필요하다.




Explain-It | STEP 04 ERD 및 API 설계 v1.0 | 내부 개발 기준                                                               10
```

## Page 11

```text
EXPLAIN-IT / STEP 04 / 11


검증 기준 및 STEP 05 인계
구현 전 계약 검토 및 테스트 케이스를 작성한다. 테스트 결과는 아직 없으며 아래는 수용 기준이다.


 테스트                          통과 조건

 DB-01                        미승인 근거/루브릭 차단, 잘못된 FK·중복 항목·판정/점수 조합 거부

 DB-02                        최초 설명 및 수정 이력 보존, 평가 버전과 근거 추적 가능

 API-01                       인증/소유권, 타인 세션 접근 거부, 정답 노출 방지

 API-02                       동일 멱등 키 재전송 1개 제출, 다른 payload 및 stale version 409

 API-03                       오개념/보류/응용 통과의 분기와 점수 일치

 API-04                       서버 중단, 응답 유실, 평가 저장 직후 재실행시 중복 없음

 API-05                       힌트 단계 제한, 독립 응용과 도움받은 시도 구분

 PRIV-01                      삭제 요청시 업무 DB·체크포인트·로그·백업 보존 정책 정합성



UI/UX 단계 인계
홈: courses/concepts, progress. 자기설명: sessions, attempts. 진단: evaluations, evidence. 교정: hints 및
attempts. 응용: sessions의 phase와 question. 대시보드: me/progress. 운영자: 승인된 자료·루브릭 관리.


보안 및 남은 결정
참여 동의와 사용자 삭제 절차, 인증 제공사, 모델/자료 버전, 실제 보관 기간과 외부 API 정책은 팀 승인 필요. 검토 요청
의 영속화는 운영자용 별도 review_requests 테이블(id, evaluation_id, user_id, reason, status, created_at,
resolved_at?)으로 구현 제안. 평가 정정은 새 evaluation_version을 만들고 감사 이력을 남긴다.


참고 및 확인 범위
내부 기준: STEP 02 PRD v1.0, STEP 03 시스템 아키텍처 v1.0. [1] PostgreSQL 18 Constraints:
https://www.postgresql.org/docs/18/ddl-constraints.html. LangGraph Interrupts 및 Persistence는 STEP 03의
공식 문서 참조를 계승한다. 설계서이며 실제 DDL/API 실행 테스트는 하지 않았다.




Explain-It | STEP 04 ERD 및 API 설계 v1.0 | 내부 개발 기준                                                   11
```
