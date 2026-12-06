# Explain-It v2.1 · 안정화 및 데이터 신뢰성 개선 기록

기준 커밋: `1a6383aff7190a9348bcc15fc0e429f66cfa3171` (v2.0)  
작업 브랜치: `fix_quick_check_rubric`  
작성일: 2026-12-06

---

## 1. 개선 배경 및 5대 핵심 문제 해결

v2.0의 기존 UI·UX·접근성·무비용 시연 흐름을 보존하면서 평가의 신뢰성과 데이터 정합성을 저해하던 다섯 가지 구조적 문제를 도메인 모델·상태 전이·정책 엔진·스토리지 마이그레이션 수준에서 해결했습니다.

| 문제 ID | 기존 문제 (v2.0) | v2.1 해결 내용 | 주요 파일 |
|---|---|---|---|
| **FIX-01** | 빠른 이해도 확인이 짧은 상황 질문을 보여주면서도 내부 평가 기준은 전체 설명(5항목) 루브릭을 그대로 적용 | `RubricScope`(`quick_check` / `full_explanation` / `transfer` / `targeted_review`)와 질문별 루브릭 식별자 우선 조회 도입. 4개 개념 모두 전용 3항목 `quickCheckRubrics`(가중치 합 100) 및 전용 예시·하이라이트·Mock fixture 구성. `PolicyEngine`과 `scoreJudgmentsDetailed`의 가변 평가 항목·배점 합계(100) 검증, `LiveAIService` 및 FastAPI `/api/v1/evaluate`의 `question`·`question_id`·`rubric_id`·`rubric_scope` 전달 적용 | `types.ts`, `data/rubrics.ts`, `data/catalog.ts`, `data/fixtures.ts`, `data/highlights.ts`, `data/evaluations.ts`, `data/liveRubrics.ts`, `scenarioEngine.ts`, `services/PolicyEngine.ts`, `services/LiveAIService.ts`, `apps/api/app/main.py` |
| **FIX-02** | `sessionSourceKind()`가 Live Attempt가 1건만 있어도 세션 전체를 `live`로 분류해 혼합 세션의 Mock 평가가 실제 AI 통계에 혼입 | `features/evaluationSource.ts` 중앙 도메인 모듈 도입(`getAttemptSource`, `getEffectiveEvaluation`, `canUseForLiveAnalytics`, `canUseForDemoAnalytics`, `canUseForLearningMastery`, `getSessionSourceSummary`, `attemptMatchesFilter`). 충돌 메타데이터는 보수적으로 `legacy_unverified`로 강등. 모든 분석·기록·성취·복습·교수자 집계를 Attempt 단위로 전환하고 세션 출처는 `live_only` / `mock_only` / `mixed` / `ungraded_only` / `sample`로 표기 | `features/evaluationSource.ts`, `features/analytics.ts`, `features/achievements.ts`, `pages/HistoryPage.tsx`, `pages/AnalyticsPage.tsx`, `pages/DashboardPage.tsx`, `pages/SessionPage.tsx` |
| **FIX-03** | `review.ts`가 과거 Live 기록 유무로 출처를 `live`로 정하면서도 오개념·누락은 가장 최근 세션(Mock 포함)에서 가져와 출처·근거 불일치 발생 | `live`와 `mock_experience` 풀을 완전 분리해 각 출처별 `ReviewRecommendation`을 독립 계산. `basisAttemptIds`·`parentSessionId`·`targetCriterionIds`·`basisEvaluatedAt` 추적, 판정 보류(`HOLD_REVIEW`) 별도 처리(통과 복습 주기 미부여), 복습 예정일(`dueAt`) 기준을 `session.updatedAt`이 아닌 유효 평가 시각(`attempt.submittedAt`)으로 고정, 전 화면 출처 필터 일관성 확보 | `features/review.ts`, `pages/DashboardPage.tsx`, `pages/LearnPage.tsx`, `pages/AnalyticsPage.tsx`, `pages/SessionPage.tsx` |
| **FIX-04** | Mock 자유 입력(`mock_free_ungraded`)에 시연용 평가 객체를 그대로 연결해 점수·오개념·통과 상태가 생성되고 통계·교수자 리포트 오염 | `Attempt`에 `userEvaluation`(실제 AI 전용)과 `demoEvaluation`(시연·참고 예시 전용) 분리. 미검증 자유 입력과 `legacy_unverified`는 `userEvaluation: null`, `evaluation: null`, `verificationStatus: "ungraded_free" | "legacy_unverified"`로 격리. `demoFlowStatus`와 `learningVerificationStatus` 분리. `storage.ts` v1/v2/v3 → v4 멱등 마이그레이션 및 교수자 리포트 출처·학생 수/기록 수 분리 적용 | `types.ts`, `scenarioEngine.ts`, `storage.ts`, `components/EvaluationView.tsx`, `pages/InstructorDashboard.tsx` |
| **FIX-05** | 복습 추천이 부족 항목을 알고 있어도 복습 시작 시 개념 전체 고정 시나리오를 재실행 | 4개 개념 16개 평가 항목 대상 로컬 검토 질문 은행(`data/reviewQuestions.ts`)과 항목 전용 2기준 루브릭(가중치 60/40, `scope: "targeted_review"`) 구축. `selectReviewQuestionForCriteria`로 미해결 항목 우선 선택, 전용 질문 미등록 시 전체 개념 복습 대체 안내, 복습 통과 시 `computeConceptCriterionStates`가 해당 항목만 갱신하고 남은 취약 항목으로 이어지도록 연결 | `data/reviewQuestions.ts`, `features/review.ts`, `scenarioEngine.ts`, `pages/SessionPage.tsx`, `pages/LearnPage.tsx`, `pages/DashboardPage.tsx`, `pages/AnalyticsPage.tsx`, `theme.css` |

---

## 2. 추가 점검 사항 구현 결과

- **성장 지표 및 Before/After 비교 (`evaluationSource.ts`, `achievements.ts`, `BeforeAfter.tsx`)**: 동일 개념·동일 출처(`live_user` 또는 `mock_sample`)·동일 `rubricId`·동일 `rubricVersion`·동일 `rubricScope`·동일 평가 항목 집합·유효 점수(`total !== null`) 조건을 모두 만족할 때만 점수 변화를 계산합니다. 오개념 교정은 단순 개수 차이가 아니라 항목 ID별 상태 전이(`compareMisconceptionsByCriterion`)로 계산해 해결된 항목과 새로 발생한 항목을 구분하며, 힌트 사용 여부(`독립 수정` vs `힌트 활용 수정`)를 함께 표시합니다.
- **성취 배지 및 개념 정복률 분리 (`achievements.ts`, `DashboardPage.tsx`)**: 행동 성취(`첫 목소리` — 예시 자동 입력 제외), 체험 성취(`체험 흐름 완주`), 실제 AI 검증 성취(`실제 오개념 교정`, `실제 응용 통과`, `정확한 자기평가`)를 분리했습니다. `masteredCount`는 실제 AI 도움 없는 응용 통과만 집계하며 체험 완료(`demoCompletedCount`)는 별도로 표기합니다.
- **평가 재시도 정책 개선 (`services/learningService.ts`)**: 과거 개념 전체의 모든 Live `RETRY`를 무한 합산하던 방식을 개선해, 같은 `(conceptId, rubricScope)`에서 **가장 최근 Live `PASS` 이후의 연속 미해결 `RETRY` 횟수**만 누적하도록 수정했습니다. 이전 학습에서 이미 해결된 실패가 새 학습을 즉시 보류시키지 않습니다.

---

## 3. 데이터 마이그레이션 (v1/v2/v3 → v4)

- `DemoState.version`을 `4`로 상향하고 `storage.ts`의 `parseState`에서 `1 | 2 | 3 | 4`를 모두 안전하게 정규화합니다.
- 원본 `answer`, `id`, `submittedAt`, `parentSessionId`, `selfScore`, `hintCount`를 보존합니다.
- 출처 메타데이터 충돌(예: `evaluationSource: "live_user"`인데 `evaluation.origin !== "live"`, 또는 `isSampleAnswer: true`)은 임의로 Live AI로 승격하지 않고 보수적으로 `legacy_unverified`로 분류합니다.
- v1~v3의 미검증 자유 입력에 붙어 있던 시연 평가 객체는 `demoEvaluation`으로 이동하고 `evaluation`·`userEvaluation`은 `null`로 격리합니다.
- 멱등성(반복 읽기/쓰기 시 동일 구조 유지) 및 주 저장소 손상 시 백업 키 복원을 단위 테스트로 검증했습니다.

---

## 4. 기존 테스트 수정 사유 (명세 3.4 준수)

v2.0의 일부 기존 테스트는 Mock 자유 입력 문자열에 시연 점수·오개념·마일스톤이 자동 부여되는 **기존 결함 동작**을 기대하고 있어 v2.1 요구사항에 맞게 수정했습니다.

- `scenarioEngine.test.ts`: Mock 예시 평가 정책을 검증하는 테스트는 사전 등록 예시 답변(`step.sampleAnswer`)을 제출하도록 정정하고, 자유 입력의 `evaluation === null` 및 격차 통계 제외를 명시 검증했습니다. v1 마이그레이션 기대 버전을 `4`로 갱신했습니다.
- `storage.test.ts`: v1 출처 미상 레거시 기록 마이그레이션의 기대 버전을 `4`로 갱신하고 `userEvaluation === null`, `evaluation === null`, `demoEvaluation` 보존을 검증했습니다.
- `achievements.test.ts`: 체험 예시 완주(`demoCompletedCount`)와 실제 AI 응용 정복(`masteredCount`) 분리를 반영해 체험 완주 테스트와 실제 AI 완주 테스트를 분리 검증했습니다.
- `review.test.ts`: 미평가 자유 입력의 복습 제외를 추가하고, 복습 예정일 기준 시각을 `session.updatedAt`이 아닌 `attempt.submittedAt`으로 설정해 검증했습니다.
- `InstructorDashboard.test.ts` 및 `e2e/instructor.spec.ts`: 미평가 자유 입력이 평균 점수·참여 수·오개념에서 제외됨을 검증하고, 평가된 체험 예시(`mock_sample`)의 반영을 별도로 검증하도록 수정했습니다.
- `e2e/demo.spec.ts`: 체험 모드 완주 시 실제 AI 배지/정복률이 올라가지 않음을 확인하고, 빠른 확인에서 자유 입력 미검증(복습 미생성)과 예시 답변 기반 맞춤형 복습 진입 흐름을 검증하도록 확장했습니다.

---

## 5. 현재 한계 및 향후 작업

- **실제 Gemini API 실모델 Smoke Test (`BLOCKED`)**: 유료 API 키 및 비용 승인 없이 외부 모델 호출을 수행하지 않았습니다. Live AI 계약은 모의 응답·FastAPI TestClient·로컬 정책 엔진 단위 테스트로 검증했으며, 실모델 의미 판정 정확성은 별도 승인 후 검증 대상입니다.
- **근거 자료의 성격**: 현재 근거 카드는 실제 교수자 승인 PDF 원문이 아닌 로컬 시연용 `fixture`(`kind: "fixture"`)입니다.
- **향후 확장(P3)**: 실제 PDF 원문 파싱, 승인 강의자료 기반 RAG, 사용자 계정·서버 영속화, 실제 교수자 검토 전송, 실제 마이크 환경 STT/TTS 및 대학생 대상 사용성 평가.
