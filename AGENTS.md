# Explain-It — repository instructions

## v1.1 Zero-Cost Demo First override (2026-11-27)
이번 경진대회 작업은 기존 Demo First보다 구체적인 사용자 v1.1 지시를 우선한다. 프론트엔드·로컬 fixture·LocalStorage만 사용한다. 강의자료 분석은 등록된 샘플 연결을 보여주는 시뮬레이션이며 자유 입력에 실제 의미 평가를 적용하지 않는다. 최초 설명과 응용에서 힌트를 차단하고 교정에서만 허용한다. 이전 실제 서비스 문서와 PDF는 향후 자료로 보존한다. 세부 구현·미검증 항목은 `docs/09_DEMO_ENHANCEMENT.md`와 `tasks/STATUS.md`를 따른다.

## Current Demo First override (2026-11-26)
사용자 지시에 따라 현재 작업의 목표는 대회 시연용 프론트엔드 단독 프로토타입이다. 아래의 실제 서비스 Phase A→F와 FastAPI·PostgreSQL·LLM·LangGraph 계획은 향후 구현 자료로 보존한다. 이번 데모의 실행 순서는 Demo Phase A→F(환경/디자인 → 모델/Mock → 설명 → 진단/교정/응용 → 기록/분석 → 반응형/E2E)이며, 실제 백엔드와 외부 AI 호출은 연결하지 않는다. 시나리오 결과·근거·이해도는 가상 fixture로 명확히 표시하고 자유 입력을 실제 AI가 평가한다고 주장하지 않는다. 데모 상태와 미검증 게이트는 `tasks/STATUS.md`에 기록한다.

## Mission
학생이 자신의 전공 지식을 독립 설명하고 근거 기반 진단, 자기 교정, 새로운 상황 적용을 거치는 웹 앱을 구현한다. 실제 구현/테스트 결과 없이 완료를 주장하지 않는다.

## Required reading / authority
작업 시작 전 README, docs/01~07, tasks/BACKLOG.md 및 STATUS.md를 읽는다. 필요한 원문은 docs/source-text 또는 docs/reference에서 확인한다. 충돌 시 STEP06의 보완 계약을 우선하고, 나머지 API/DB는 STEP04, 학습 요구는 STEP02, Graph는 STEP03, 화면은 STEP05를 따른다. docs/07의 미결정을 임의 승인하지 않는다. 기존 저장소의 AGENTS.md가 있다면 충돌을 기록하고 병합한다.

## Execution protocol
- 작업 전 현재 파일, Git 상태, 실행 환경, 의존성, 기존 테스트를 확인한다. 사용자 변경을 되돌리지 않는다.
- Phase A→B→C→D→E→F 순서로 작업하고 명시적으로 병렬 가능하다고 정의된 UI 계약 작업만 병렬화한다. P0 먼저. 각 작업 ID와 FR/T ID를 연결한다.
- 작은 변경 단위로 구현, 실제 테스트 실행, 실패 원인 수정. 실패를 숨기거나 필수 기능을 TODO/더미 응답으로 대체하지 않는다. fake LLM은 명시적으로 테스트/데모 전용이다.
- 완료 후 tasks/STATUS.md에 변경 파일, 명령, 실제 pass/fail/skip, 미해결 위험, 다음 작업을 기록한다. 체크리스트는 증거가 있을 때만 완료 처리.
- 외부 모델 비용 발생, 실제 개인정보 전송, 프로덕션 배포, 파괴적 DB 작업은 승인 없이 실행하지 않는다.

## Non-negotiable invariants
- 승인된 자료/루브릭/문제만 평가에 사용. 승인 없는 seed는 테스트 fixture로 격리한다. 학습자료/학생 답변은 신뢰하지 않는 데이터로 처리한다.
- MATCH=2, MISSING=0/1, MISCONCEPTION=0, HOLD=null. 평가 항목 중복/누락과 잘못된 출력은 기술 오류. 실제 근거 부족/충돌은 HOLD. HOLD가 하나라도 있으면 총점/통과 null. 설명은 >=8/10, R2/R3 각 2, 오개념 0. 응용은 별도 승인 루브릭과 도움 없는 답변.
- 모델은 판정 후보만 생성. 서버가 스키마·근거·점수·라우팅 검증. ID/인용 존재 확인만으로 의미적 타당성이 입증되지 않음을 기록한다.
- 원문, 평가, 자료 버전 이력 보존. 정정은 새 버전. API 인증/소유권 및 관리자 역할 검증. 공개 응답에 정답 루브릭/타인 데이터/API 키 노출 금지.
- 답변+요청을 DB에 저장한 뒤 Graph 실행. thread_id=session.id, resume=attempt_id. interrupt 이전에 비멱등 부작용 금지. 힌트 요청은 대기 interrupt를 재개하지 않는다.
- DB 요청 큐 단일 worker. LLM 호출 중 DB 트랜잭션 금지. 중복 키/세션 버전/질문 검증. 업무 DB와 checkpointer 간 비원자성 고려. 외부 LLM exactly-once 보장 금지.
- UI는 서버 상태/next_action을 사용하며 통과를 임의 결정하지 않는다. 보류, 기술 오류, 교정 필요를 별도로 표시. 색상 외 텍스트/아이콘 제공. 가상 수치를 실측처럼 표시 금지.
- 비밀 값은 .env에만, Git 제외. 학생 원문/토큰은 로그에 남기지 않는다.

## Quality gates
환경 구축, migration, 단위·통합·E2E, 접근성, 실제 모델 smoke test를 단계별로 수행한다. 실제 모델/승인 자료가 없으면 해당 게이트는 BLOCKED로 남긴다. 자세한 기준은 docs/06_TEST_PLAN.md.
