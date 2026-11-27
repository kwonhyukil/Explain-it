# 데이터베이스 및 REST API (STEP04/06)
원본: [STEP04](reference/STEP04.pdf) 3~11쪽, [STEP06](reference/STEP06.pdf) 2·5·6쪽. 상세 필드/제약은 [텍스트 추출본](source-text/STEP04.md) 참조.

## 19개 업무 테이블
UUID PK, UTC TIMESTAMPTZ. UQ=unique. 상세 컬럼은 원문 그대로 구현 전 migration에 명시한다.
| 테이블 | 주요 필드/관계 |
|---|---|
| users | display_name, role(student/admin), created_at, deleted_at? |
| courses | code UQ, title |
| concepts | course_id, code, title, description; UQ(course_id,code) |
| sources | course_id,title,kind |
| source_versions | source_id,version,locator,sha256,status,approved_by/at; UQ(source_id,version) |
| evidence_chunks | source_version_id,locator,content,content_hash |
| rubric_versions | concept_id,phase,version,status,pass_score,approved_by/at |
| rubric_items | rubric_version_id,code,description,partial_rule,max_score,is_core |
| criterion_evidence | rubric_item_id,chunk_id 복합 PK |
| questions | rubric_version_id,prompt,status,created_at |
| sessions | user_id,concept_id,explanation/transfer/retention_rubric_id,current_question_id,phase,run_status,version,timestamps |
| attempts | session_id,question_id,attempt_no,phase,answer,self_score?,assisted,submitted_at |
| evaluations | attempt_id,rubric_version_id,evaluation_version,model_id,prompt_version,total_score?,passed?,status,created_at |
| judgments | evaluation_id,rubric_item_id,verdict,score?,reason |
| judgment_evidence | judgment_id,chunk_id,quote; 복합 PK |
| hints | evaluation_id,level,content,exposed_at?; UQ(evaluation_id,level) |
| progress | user_id,concept_id 복합 PK,status,last_evaluation_id?,review_due_at?,updated_at |
| requests | user_id,scope,idempotency_key,payload_hash,session_id?,attempt_id?,status,response_code?,response_body?,timestamps |
| review_requests | evaluation_id,user_id,reason,status,created_at,resolved_at? |

UQ: attempts(session_id,attempt_no); evaluations(attempt_id,evaluation_version); judgments(evaluation_id,rubric_item_id); requests(user_id,scope,idempotency_key). 평가 판정/점수 CHECK: MATCH=2, MISSING=0/1, MISCONCEPTION=0, HOLD NULL; non-HOLD 점수 NOT NULL. 세션/문항/루브릭/근거 소속 및 총점은 복합 FK 또는 서비스 트랜잭션으로 검증. 승인된 자료/루브릭 불변, 변경 시 새 버전. correction_target, 종료 사유, 인증 자격정보, 큐 claim/복구에 필요한 필드는 migration 전에 명세 보완(결정 기록 참조).

## API 계약
base `/api/v1`. 학생은 본인 데이터만, admin은 승인/정정. 모든 변경 요청의 멱등 키 및 세션 버전 정책은 OpenAPI에 명시.
| Method | Path | 주요 입력/응답 |
|---|---|---|
| GET | /courses | 과목 목록 |
| GET | /courses/{id}/concepts | 개념 및 상태 |
| POST | /sessions | concept_id, mode → 201/202, session |
| GET | /sessions?status=active | 본인 활성 세션, cursor/limit |
| GET | /sessions/{id} | version, phase, run_status, learning_status, question, evaluation_id, hint_level, next_action, retryable, correction_target? |
| POST | /sessions/{id}/attempts | question_id, expected_version, answer, self_score? → 202/200, attempt_id |
| POST | /sessions/{id}/hints | evaluation_id, expected_version → 200/202, level,content,version |
| POST | /sessions/{id}/retry | 현재 버전/요청 확인 → 202/200 |
| POST | /sessions/{id}/close | 현재 버전, 종료 사유 → 200; RUNNING 409 |
| GET | /sessions/{id}/attempts | 시도 및 평가 이력 |
| GET | /evaluations/{id} | 평가·판정·근거 상세 |
| GET | /me/progress | 개념별 진행 |
| POST | /evaluations/{id}/review | 검토 요청 → 202 |
| POST | /admin/sources | 자료 등록 |
| POST | /admin/rubrics | 루브릭 초안 |
| POST | /admin/rubrics/{id}/approve | 승인 |
| GET | /admin/reviews | 검토 목록 |
| POST | /admin/reviews/{id}/resolve | 사유, 새 평가 버전; CLI 대체 가능 |
| POST | /auth/login | 파일럿용 계정 토큰 (승인 필요) |
| GET | /me | 현재 사용자 |

### 제출 예시
```http
POST /api/v1/sessions/{session_id}/attempts
Idempotency-Key: <UUID>
```
```json
{"question_id":"<UUID>","expected_version":1,"answer":"자신의 설명","self_score":80}
```
```json
{"session_id":"<UUID>","attempt_id":"<UUID>","run_status":"RUNNING","version":2}
```
`judgments[]`: criterion_id, verdict, score, reason, evidence[{chunk_id,title,version,page 또는 URL,quote}]. HOLD: total_score/passed=null. 응답 예시는 계약 예시이지 실제 결과가 아님.

### 상태 및 오류
phase EXPLAIN/REVISE/TRANSFER/RETENTION. run_status INITIALIZING/RUNNING/WAITING_INPUT/REVIEW_REQUIRED/FAILED_RETRYABLE/COMPLETED/CLOSED. learning_status NOT_STARTED/NEEDS_CORRECTION/EXPLANATION_PASSED/REVISION_PASSED/TRANSFER_PASSED/RETENTION_PASSED/REVIEW_REQUIRED. next_action ANSWER/WAIT/REQUEST_HINT/REVISE/ANSWER_TRANSFER/REQUEST_REVIEW/RETRY/VIEW_REPORT/CLOSE. 409 STALE_VERSION, INVALID_QUESTION, IDEMPOTENCY_CONFLICT, SESSION_BUSY; 422 INVALID_INPUT; 503 MODEL_UNAVAILABLE; 429 RATE_LIMITED. 인증/인가 401/403 또는 리소스 은닉 정책에 따라 404. HOLD 정상 평가, HTTP 장애 아님.

### 멱등성
동일 키+payload hash: 기존 응답/상태 반환(버전 재검사로 기존 성공을 막지 않음). 동일 키 다른 payload: 409. 다른 키라도 stale version/질문 불일치/실행 중이면 409. 권한 검증 후 트랜잭션으로 attempt+request+RUNNING 저장. worker claim → checkpoint 대조 → 실행 → 멱등 평가 커밋 → interrupt/END 확인 → 업무 상태 동기화. 60초 지연 안내는 취소 아님. 외부 LLM 중복 호출 가능성은 인정.
