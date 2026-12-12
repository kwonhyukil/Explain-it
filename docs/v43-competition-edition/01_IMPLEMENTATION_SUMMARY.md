# Explain-It v4.3 Competition Edition

E=qual · 영진전문대학교 · 2026 X+AI 융합 아이디어 창의경진대회 · 2026-12-12

**판정은 CONDITIONAL READY다.** 현재 재현할 수 있는 발표 동선은 ACID 체험이다. 모델 응답을 주입한 화면은 UI 검증에만 쓰고, 의미 판정 성능이나 교육 효과의 증거로 쓰지 않는다.

## 변경 범위

main의 282a213을 출발점으로 로컬 v43_competition_edition 브랜치에서 작업했다. 기존 [독립 평가](../competition-review/01_EXECUTIVE_SUMMARY.md)와 [참조 자료](../design-reference/)는 보존했다. 다음 표의 ID는 기존 요구사항 중 관련 영역을 가리킨다. 초기 운영 시스템의 승인·인증·DB 요구사항 전체가 충족됐다는 뜻은 아니다.

|작업과 관련 요구|이전 문제와 변경|주요 파일|
|---|---|---|
|V43-A · FR-01~04|자료 등록 뒤에도 선택 과정이 복잡했다. 홈에 실제 학습 상태를 연결하고 준비 화면에 분석 단계와 선택한 개념의 시작 동작을 모았다.|apps/web/src/pages/DashboardPage, MaterialDetailPage, MaterialsLibraryPage, components/materials, components/layout, styles/workspace43.css|
|V43-B · FR-05~06 · T02~04|학생 발화와 판정 사유를 대조하기 어려웠다. 원문에서 유일한 인용만 연결하고 근거·항목·보류 신호를 검사한다.|apps/api/app/providers, evaluation/candidate_validator.py, workflow/orchestrator.py, main.py, local_routes.py 및 웹 services/LocalAIService, LiveAIService, PolicyEngine, diagnostic43|
|V43-C · FR-07~09 · T05~06|교정과 응용의 정보가 섞였다. 집중 화면에서 질문과 입력에 우선순위를 주고 교정에만 힌트를 열었다. 응용은 이전 문답을 접고 별도로 평가한다.|SessionPage, components/learning/FocusStudio, styles/focus43.css, services/learningService, scenarioEngine|
|V43-D · FR-10·12 · T03·05|불일치한 기준과 과거 오개념이 변화량·복습에 반영될 위험이 있었다. 비교 가능성, 출처, 마지막 응용 상태를 분리했다.|features/evaluationSource, achievements, review, instructorSummary, learningIntegrity, highlightSegments, types, LearningResult, HistoryPage, InstructorDashboard, styles/report43.css|
|V43-E · FR-10·12|설정 오류 때 사용자가 조치할 수 있는 범위가 불명확했다. 한국어 안내와 별도 체험 동작을 제공한다. 자동 체험 전환은 하지 않는다.|SettingsPage, components/settings, 자료 등록 UI, e2e/v42_*, e2e/v43_studio.spec.ts, playwright.config.ts|

PDF.js, 기존 평가 후보와 정책, 상태 머신, 초안·기록 저장 방식을 이어 썼다. 사용자 데이터 초기화나 DB 이전은 하지 않았다. 집중 화면의 주 대상은 Gemini 자료 학습과 ACID 심화 체험이다. 기존 자기점검·단기 연습과 일부 체험은 별도 흐름을 유지한다. 구형 운영 계획의 음성·인증·학급·모델 확장은 제외했다. 대회용 체험은 프론트엔드 단독으로 실행하며 기존 서버 변경은 격리된 테스트로 검증했다.

## 검토 자료

[화면 및 30개 캡처](02_FIGMA_UI_UX_MAPPING.md) · [진단 정책](03_AI_ENGINE_IMPROVEMENTS.md) · [Gemini 검증 조건](04_GEMINI_VERIFICATION.md) · [학습 무결성](05_LEARNING_INTEGRITY.md) · [회귀 시험](06_REGRESSION_TEST_REPORT.md) · [발표 동선](07_FINAL_DEMO_GUIDE.md) · [출품 판단](08_COMPETITION_READINESS.md)
