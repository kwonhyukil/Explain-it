# Explain-It v4.3 · UI 최종 검수

2026-12-12 · v43_competition_edition · [수정 전후 비교 열기](compare.html) · [수정 전](../screenshots/) · [수정 후](after/)

기존 v4.3 작업 트리의 캡처 15쌍과 [디자인 참조 10장](../../design-reference/)을 대조했다. 참조 01~08의 탐색·집중·결과 구성을 적용하고 09~10은 배치만 참고했다. Figma 원본 토큰은 확인하지 못했다. 기존 이미지와 저장 데이터는 유지했다.

**03~15는 API 응답 또는 설정 오류를 Playwright로 주입한 UI 시험이다.** 화면에 표시된 Gemini 표기는 실제 호출의 증거가 아니다. 17은 합성 자료 두 건이고 18은 360px 브라우저의 로컬 체험이다. 모든 시험은 독립된 브라우저 컨텍스트에서 진행했다.

## 화면 비교

비교 파일에서 화면과 기기를 바꾸고 이미지로 원본을 열 수 있다. 수정 후 모바일 탐색 화면은 고정 메뉴의 실제 위치를 볼 수 있게 뷰포트를 캡처했다. 수정 전 전체 페이지 캡처와 세로 길이가 다를 수 있다.

|화면|변경 이유와 관찰|수정 후|
|---|---|---|
|첫 방문|자료를 올리기 전에 설명과 적용의 순서를 알 수 있도록 했다. PDF 빠른 등록과 샘플은 처음에만 제공한다.|[PC](after/01-home-desktop.png) · [모바일](after/01-home-mobile.png)|
|학습 준비|전체 등록 방식과 분석 단계는 학습하기에서 유지한다.|[PC](after/02-setup-desktop.png) · [모바일](after/02-setup-mobile.png)|
|개념 선택|자료 정보 아래에 한 개의 학습 시작 동작을 유지했다.|[PC](after/03-fixture-roadmap-desktop.png) · [모바일](after/03-fixture-roadmap-mobile.png)|
|최초 설명|접힌 자료 패널과 가운데 정렬한 질문·입력 영역. 힌트는 보이지 않는다.|[PC](after/04-fixture-explain-desktop.png) · [모바일](after/04-fixture-explain-mobile.png)|
|진단|인용할 수 있는 오개념은 붉은 밑줄과 같은 문구로 연결한다. 누락에는 인용을 붙이지 않는다.|[PC](after/05-fixture-diagnosis-desktop.png) · [모바일](after/05-fixture-diagnosis-mobile.png)|
|상세 진단|근거를 펼쳐 읽는 동안 상단 제목과 하단 동작을 볼 수 있다. 작은 높이에서는 전체를 스크롤한다.|[PC](after/06-fixture-report-desktop.png) · [모바일](after/06-fixture-report-mobile.png)|
|단계별 힌트|공개 단계와 남은 개수를 함께 표시한다. 3단계까지 공개한 예시다.|[PC](after/07-fixture-hints-desktop.png) · [모바일](after/07-fixture-hints-mobile.png)|
|자기 교정|대화 안에서 교정 질문과 선택한 힌트를 참고한다.|[PC](after/08-fixture-revise-desktop.png) · [모바일](after/08-fixture-revise-mobile.png)|
|새 상황 적용|이전 피드백을 접고 별도 문제에 집중한다.|[PC](after/09-fixture-transfer-desktop.png) · [모바일](after/09-fixture-transfer-mobile.png)|
|최종 성장 리포트|첫 설명과 재설명 비교 옆에 별도 응용 결과를 배치하고 원문과 항목 변화를 아래에서 대조한다.|[PC](after/10-fixture-growth-desktop.png) · [모바일](after/10-fixture-growth-mobile.png)|
|내 학습자료|한 자료의 제목과 진행 상황을 같은 행에서 읽는다.|[PC](after/11-fixture-materials-desktop.png) · [모바일](after/11-fixture-materials-mobile.png)|
|학습 기록|출처를 펼쳐 고르는 방식으로 바꾸고 핵심 기록을 우선한다.|[PC](after/12-fixture-history-desktop.png) · [모바일](after/12-fixture-history-mobile.png)|
|교수자 분석|현재 브라우저의 교정·미해결·재평가 전 항목과 응용 통과 분모를 함께 보여 준다.|[PC](after/13-fixture-instructor-desktop.png) · [모바일](after/13-fixture-instructor-mobile.png)|
|재방문|업로드 양식을 반복하지 않고 최근 리포트와 학습자료를 앞에 둔다.|[PC](after/14-fixture-return-desktop.png) · [모바일](after/14-fixture-return-mobile.png)|
|설정 오류|이번 캡처는 오류가 보이는 실제 뷰포트다. 이전 전체 페이지 캡처와 스크롤 위치가 다르다.|[PC](after/15-fixture-error-desktop.png) · [모바일](after/15-fixture-error-mobile.png)|

추가 확인 · [빈 자료함](after/16-empty-mobile.png) · [여러 자료](after/17-fixture-multiple-desktop.png) · [360px 첫 질문](after/18-mock-first-360.png) · [체험 진단](after/18-mock-diagnosis-360.png) · [힌트](after/18-mock-hint-360.png) · [성장 리포트](after/18-mock-result-360.png)

## 이번 수정 파일

apps/web/src 기준이다. 엔진·프롬프트·API·평가 기준·상태 머신·저장 형식은 이번 UI 작업에서 변경하지 않았다.

- FR-03~08 · T03~05 — components/learning/FocusStudio.tsx, styles/focus43.css. 질문과 편집 영역을 같은 열에 묶고 접이식 자료, 교정 질문, 인용, 단계별 진행과 대화상자 동작을 정리했다.
- FR-09·12 · T05~06 — components/learning/LearningResult.tsx, pages/InstructorDashboard.tsx, styles/report43.css. 중복된 진행 메뉴를 숨기고 별도 응용 상태와 교정·응용 분포를 추가했다. 기존 세션 단위 분모를 사용한다.
- FR-01·10·12 — pages/DashboardPage.tsx, MaterialsLibraryPage.tsx, HistoryPage.tsx, components/materials/PdfUploadDropzone.tsx, components/history/ReviewRecommendationList.tsx, styles/workspace43.css. 첫 등록과 재방문을 나눴다. 한 자료는 넓은 행으로, 여러 자료는 그리드로 표시한다. 미해결·보류·복습 일정을 구분하고 평가 출처는 접을 수 있다.
- apps/web/e2e/v43_studio.spec.ts, v42_gemini_consent.spec.ts. 전후 캡처 디렉터리를 분리하고 실제 위치와 입력 검사를 추가했다.

## 검증 결과

|실행|판정|
|---|---|
|npm.cmd run check:contracts · typecheck · build · check:secrets|PASS · 계약 53개, 타입 검사, 빌드, 번들 금지 문자열 검사|
|npm.cmd test|PASS · 30파일 190건|
|apps/api에서 .venv/Scripts/python.exe -m pytest -q --tb=short -p no:cacheprovider|PASS · 129건, 의존성 경고 1건|
|EXPLAIN_IT_E2E_PREVIEW=1 및 EXPLAIN_IT_CAPTURE=1로 npm.cmd run test:e2e|PASS · Chromium 데스크톱과 모바일 총 18건|
|node .qa/p-mobile.cjs · 360×800|PASS · 홈에서 화면 확인 후 별도 /demo로 진입해 체험·진단·힌트·교정·응용·결과·출처 필터까지 9개 캡처, 문서 가로 넘침 0px|
|비교 파일 Chromium 점검|PASS · 데스크톱 30장, 모바일 30장 로드 및 디코딩|
|실제 Gemini 및 의미 정확도|BLOCKED · 비용과 호출 조건 미확인, 요청 0건|

총 337건은 웹·API·E2E 합계다. 캡처와 계약 검사를 더하지 않았다. 로컬 실행 로그는 .qa/p-*.log에 있다. 1920×1080과 390×844에서 합성 첫 질문 하단부터 작성 영역 상단까지 각각 20px, 19px였다. 1920에서 응용 답변까지 첫 화면에 들어왔다. 긴 실제 답변은 스크롤이 필요할 수 있다. 자료함 0·1·2건, 큰 글자 응용 질문과 입력창, 상세 진단의 근거 펼치기 전후 하단 버튼, Escape와 포커스 복귀, 3단계 힌트 닫기 버튼을 점검했다. 360·390·768·1024·1440·1920px에서 주요 경로의 가로 넘침도 검사했다.

## 남은 한계

- 기존 긴 스크린샷만으로 sticky 헤더 겹침이나 모달 하단 접근 불가를 단정할 수 없다. 이번 설정 오류 화면에서 중앙 스크롤 뒤 경고 상단이 헤더 아래인지 검사했다. 좁은 화면에서 긴 대화는 일부가 위로 스크롤된다.
- ACID 체험에서 “조건 하나를 바꿔도 같은 결론이 나올까요?”라는 질문은 격리성과 원자성을 혼동한 이유를 구체적으로 묻지 않는다. 이번에는 학생의 검증된 표현과 교정 질문을 가까이 배치했다. 의미 검증 전까지 기존 질문 생성과 채점은 유지했다.
- 실제 프로젝터, 모바일 가상 키보드, Safari, 사람의 180초 리허설은 NOT RUN이다. 실제 학급 통계나 교육 효과를 입증하지 않는다. 출품 판단은 CONDITIONAL READY를 유지한다.
