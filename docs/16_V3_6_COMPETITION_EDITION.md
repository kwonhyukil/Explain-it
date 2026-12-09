# Explain-It v3.6 — Competition Edition
# 경진대회 최종 제출용 UI·UX 전면 개편 및 안정화 기록

- **서비스명**: Explain-It (`읽었다고, 이해한 것은 아닙니다.`)
- **보조 메시지**: `AI에게 배우는 것에서, AI에게 설명하는 것으로.`
- **목표 버전**: v3.6 Competition Edition (기반 커밋: `0a1af7693c6f235841b21908cb9a0c91db83e49c`)
- **출품 목적**: 2026 X+AI 융합 아이디어 창의경진대회

---

## 1. 디자인 철학 — Focus & Growth (집중과 성장)

v3.5까지 누적된 다수의 학습 모드·평가 계약·모니터링·설정·통계 패널을 학생 중심의 독립 EdTech 서비스 구조로 전면 재설계했습니다.

1. **One Screen, One Purpose**: 화면당 핵심 행동 1~2개만 전면 배치하고 카드 남발과 장식 요소를 제거했습니다.
2. **Progressive Disclosure**: 평가 계약 ID, 청크 ID, 임베딩 모델·차원, 13단계 실행 로그, GPU/VRAM 모니터 등 기술 정보는 `설정` 또는 접이식 상세 영역으로 이동했습니다.
3. **Learning First**: 모델·시스템 지표보다 질문 → 내 말로 설명 → 근거 기반 진단 → 교정 → 변화 확인을 최우선에 두었습니다.
4. **Evidence Before Decoration**: 허구 통계·가짜 진행률·가짜 스트릭을 생성하지 않으며, 동일 평가 기준(`areAttemptsScoreComparable`)에서만 점수 비교를 표시합니다.
5. **Accessible Focus**: WCAG AA 본문 대비(`#52607A` 6.0:1+), 큰 글씨 모드, 애니메이션 감소(`prefers-reduced-motion` + 수동 토글), 키보드 포커스 링, 44px 이상 터치 영역을 일관 적용했습니다.

---

## 2. 정보 구조(IA) 및 탐색 개편

| 구분 | v3.5 (기존) | v3.6 Competition Edition (개편) |
|---|---|---|
| **메인 메뉴** | 홈 · 학습 시작 · 나의 학습 · 학습 분석 · 학습 기록 · 시연 제어 · 교수자 리포트 · 이용 방법(8개 분산) | **4개 단일 축**: `홈`(/) · `학습하기`(/learn) · `내 학습자료`(/workspace) · `학습 기록`(/history) + 하단 `설정`(/settings) |
| **학습 세션** | 사이드바·모드 스위치·진행률·복수 배너 상시 노출 | **집중 모드(`FocusLayout`)**: 뒤로 가기 + 과목·개념 + 저장하고 나가기 + 4단계 진행 바(`설명하기 → AI 진단 → 다시 설명하기 → 결과 확인`) |
| **모바일 탐색** | 상단 드로어 메뉴 중심 | **하단 4탭 고정 내비게이션** (`env(safe-area-inset-bottom)` 대응) + 상단 컴팩트 헤더 |
| **기존 URL 호환** | `/session/:id`, `/analytics`, `/demo`, `/guide`, `/instructor` | 100% 보존 + `/learn/session/:id`, `/settings` 신규 도입 |

---

## 3. 핵심 화면 재설계 요약

1. **홈 (`DashboardPage.tsx`)**:
   - 핵심 슬로건 `읽었다고, 이해한 것은 아닙니다.` + 4단계 학습 루프 시각 미리보기 + 단일 주요 CTA(`나의 이해도 확인하기`) + 접근성 모달(`Explain-It 이용 방법`).
   - 미완료 세션이 있으면 최상단 `이어서 학습하기` 배너, 복습 항목이 있으면 `오늘 다시 확인할 개념`, 첫 방문자(세션 0건)에게는 3단계 온보딩 스트립만 표시.
2. **학습하기 (`LearnPage.tsx`)**:
   - 즉시 검색(과목·단원·개념 통합) + 조용한 보조 방식 전환(`집중 학습 · 빠른 확인 · 취약 개념 복습`) + 최근 학습 개념 칩 + 기본/사용자 과목 통일 카드 + 설명 전 정답/정의 비노출 + 원클릭 `학습 시작`.
3. **핵심 학습 세션 (`SessionPage.tsx` + `components/learning/*`)**:
   - 4단계 진행 바(`LearningProgress`, `TRANSFER` 단계 잔여 시 `추가 확인 · 새 상황 응용` 정직 표기), 질문 카드(`QuestionCard`), 집중 에디터(`ExplanationEditor`, Live/Local AI 예시 자동 입력 차단), 3단계 이해도 선택(`ConfidenceSelector`, 미선택 시 `null` 유지), 가짜 퍼센트 없는 침착한 진행 표시 및 실제 취소(`EvaluationProgress`).
   - **3블록 진단 요약 (`DiagnosisSummary` + `CriterionFeedback` + `EvidenceDisclosure`)**: `정확하게 이해한 개념`(녹색) · `다르게 이해한 개념`(차분한 적색) · `설명에 빠진 개념`(주황) + 별도 `판정 보류` 중립 박스 + 문장 하이라이트 및 펼침 근거 인용.
   - **자기 교정 (`CorrectionQuestion` + `HintDisclosure`)**: `REVISE` 단계에서만 힌트 허용(`EXPLAIN`·`TRANSFER` 차단), 맞춤형 교정 질문, 접이식 이전 답변 확인.
4. **대표 결과 화면 (`LearningResult.tsx` + `BeforeAfterComparison.tsx` + `CriterionTransition.tsx`)**:
   - 정직한 결과 헤드라인 + 동일 기준 교정 전후 점수 비교(`4/10 → +6점 성장 → 10/10`) + 항목별 상태 전이(`오개념 → 교정 확인`, `누락 → 보완 완료`) + 데스크톱 좌우 / 모바일 상하 문장 비교.
   - 출처·모델·다이제스트·계약·정책 불일치 시 `"두 학습 결과의 평가 기준이 달라 직접 비교할 수 없어요."` 안내와 함께 델타 비교 차단.
5. **내 학습자료 (`WorkspacePage.tsx` + `MaterialManager.tsx` + `StudyPlanManager.tsx`)**:
   - 5단계 위저드를 **3단계(`1. 자료 추가 → 2. 내용 확인 → 3. 학습 준비`)**로 단순화.
   - 사용자 친화 색인 상태(`학습 준비 전` · `자료를 준비하고 있어요.` · `학습 준비 완료` · `자료를 다시 준비해야 해요.` · `자료 준비 중 문제가 발생했어요.`), 기술 ID 접이식 처리, 삭제 동기화 대기 배너(`다시 동기화`).
6. **통합 학습 기록 (`HistoryPage.tsx`)**:
   - 기록 0건 시 깔끔한 빈 상태, 기록 존재 시 3핵심 요약 카드 + 3탭(`전체 기록` · `복습할 개념` · `과목별 학습`) + 출처 분리 필터 + 동일 기준 변화 추이 차트(지연 로딩).
7. **설정 (`SettingsPage.tsx` + `components/settings/*`)**:
   - `일반 설정`(큰 글씨·애니메이션 감소·음성 상태·이용 방법), `AI 설정`(3모드 선택·Ollama 모델·Reranker·출처 분리 원칙), `시연 설정`(경진대회 3분 시연 준비 상태 + A/B 대표 시연 버튼 + 8개 시나리오 + 샘플/초기화), `개발자 도구`(지연 로딩 GPU/VRAM·워크플로우 로그).

---

## 4. v3.5 잔여 결함 선행 안정화 (P0 · P1)

| ID | 내용 | 주요 수정 파일 | 검증 |
|---|---|---|---|
| **P0-01** | 질문↔계약 엄격 일치(`contracts[0]` 폴백 제거), 매칭 계약의 실제 `questionText` UI 표시 및 `attempt.questionSnapshot` 기록 | `LocalAIService.ts`, `learningService.ts`, `scenarioEngine.ts`, `SessionPage.tsx` | Vitest · E2E (`UX-11`, `v35_local_ai_rag`) |
| **P0-02** | 벤치마크 판정 정책과 TypeScript `PolicyEngine` 1:1 정합화(15자 미만·근거 없는 주장·3회 재시도 HOLD) | `apps/api/benchmarks/run_benchmark.py` | pytest (`test_v36_stabilization.py`) |
| **P0-03** | 브라우저↔서버 자료 삭제 동기화 실패 감지, 영구 대기 큐(`explain-it-pending-index-deletes-v1`), 영향 계약 로컬 AI 차단 및 `다시 동기화` 재시도 UI | `LocalAIService.ts`, `learningService.ts`, `App.tsx`, `MaterialManager.tsx` | Vitest · E2E (`UX-19`) |
| **P1-01** | 권한 사칭·루브릭 조작 프롬프트 인젝션 다층 방어기(`injection_guard.py`) 추가 및 Stage 11 통합 (정상 CS/DB 답안 오탐 없음) | `apps/api/app/evaluation/injection_guard.py`, `orchestrator.py` | pytest 7종 + 실제 Ollama 실측 |
| **P1-02** | 오개념 vs 누락 대비 프롬프트 정교화 및 교정 질문 기준 연결 메타 보강 | `apps/api/app/providers/base.py`, `apps/web/src/features/followUp.ts` | Vitest · 실제 Ollama 실측 |
| **P1-03** | 연속 재시도·Before/After 비교의 모델·다이제스트·계약·정책 격리 강화 및 `storage.ts` `local_ai_user` 검증 보완 | `learningService.ts`, `evaluationSource.ts`, `BeforeAfterComparison.tsx`, `storage.ts` | Vitest · E2E (`UX-16`) |
| **P1-04** | Ollama `modelDigest` 조회 캐시 + 임베딩 다이제스트/차원 드리프트 시 자동 `STALE` 마킹 | `ollama.py`, `document_store.py`, `hybrid_search.py`, `local_routes.py` | pytest + 실제 Ollama 실측 |
| **P1-05** | 과목·개념·커스텀 질문·학습 계획 CRUD Web Locks(`*Locked`) 전환 + 체크박스 낙관적 토글 | `workspaceService.ts`, `WorkspacePage.tsx`, `StudyPlanManager.tsx` | Vitest · E2E (`Persona A/B`) |

---

## 5. 기존 AI·데이터 신뢰성 보존 확인

- Ollama loopback(`OLLAMA_NO_CLOUD=1`) 로컬 AI, 선택형 Gemini 프록시(53개 SSOT 계약), BM25 + Vector + Hybrid RRF + 선택형 CPU Reranker, 사용자 검토 평가 계약, 결정론적 `PolicyEngine`, 실제 `pdfjs-dist` + 오프라인 CMap, 8개 시연 시나리오, 6종 출처 분리(`live_user`, `local_ai_user`, `mock_sample`, `mock_free_ungraded`, `self_check`, `legacy_unverified`)를 100% 보존했습니다.
- 외부 유료 API를 자동 호출하지 않으며, Local AI 장애 시 초안을 보존하고 유료 API나 Mock으로 자동 전환하지 않습니다.
- 기존 v3/v4/v5 LocalStorage 및 IndexedDB 사용자 데이터를 초기화하지 않고 마이그레이션 호환성을 유지합니다.
