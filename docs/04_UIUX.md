# UI/UX (STEP05/06)
원본: [STEP05](reference/STEP05.pdf). 실제 와이어프레임/도식은 PDF 참조.

Knowledge Lab. Primary #635BFF, Midnight #101B35, Teal #0F766E, Background #F4F6FB, Surface #FFFFFF, Text #334155. 본문 16px/1.6, Noto Sans KR 또는 Pretendard. 판정: MATCH #15803D/#DCFCE7, MISSING #92400E/#FEF3C7, MISCONCEPTION #B91C1C/#FEE2E2, HOLD #475569/#E2E8F0. 색상 외 레이블과 아이콘.

| 화면 | 요소 | API/완료 기준 |
|---|---|---|
| UI-01 홈 | 과목/개념, 상태, 시작·재개 | courses, concepts, active sessions |
| UI-02 설명 | 질문, 입력, 선택 자기평가(P1) | sessions, attempts; 빈값 차단, 중복 제출 방지 |
| UI-03 진단 | 판정, 점수, 사유, 근거 | evaluations; HOLD 미확정, 검토 요청 |
| UI-04 교정 | 힌트 1~3, 이전 설명, 수정 입력 | hints/attempts; 서버 버전 갱신 |
| UI-05 응용 | 새로운 독립 문제, 답변 | sessions/attempts; 이전 힌트 숨김 |
| UI-06 리포트 | 개념별 상태, 실제 이력, 자기평가 격차 | progress; P1; 동일 루브릭 비교 |
| UI-07 운영 | 승인 자료/루브릭, 검토 | admin; P0 CLI 대체 가능 |

## 상태
TanStack Query: 서버 상태, RUNNING 시 제한 polling. React State: 입력, 패널, 모달. 같은 제출 재시도는 동일 키. 실패 시 상태 재조회, 접수된 원문 보존; 초안은 메모리 기본, 영속 브라우저 저장은 정책 승인 후. 상태별 다음 행동은 서버 next_action. 화면 이동 전 서버 결과 확인. 실제 진행률이 없으면 퍼센트 로딩 표시 금지. 60초 후 지연 안내. 모바일 360px, desktop 1280px 검증. 키보드 포커스, label, aria-live, 오류 안내. 답변 하이라이트는 정확히 원문 대응 가능한 경우만, 그렇지 않으면 판정 카드 표시.

## 컴포넌트
AppLayout, Sidebar, Header, Button, Card, Dialog, StatusLabel, ConceptCard, QuestionCard, AnswerEditor, ConfidenceInput, StepIndicator, EvaluationSummary, JudgmentCard, EvidencePanel, AnswerHighlight, HintPanel, AttemptHistory, ProgressCard, LearningChart. API 타입은 OpenAPI 계약과 동기화. 실측 아닌 데이터는 mock 라벨.
