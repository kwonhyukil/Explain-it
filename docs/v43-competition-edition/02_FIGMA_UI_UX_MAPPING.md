# 디자인 참조와 브라우저 검수

[Figma 파일](https://www.figma.com/design/xMM5YrBdw14nLAehqoYbem/?node-id=0-1)의 세션 접근이 거부되어 노드·컴포넌트·정확한 토큰은 확인하지 못했다. [저장된 PNG 10장](../design-reference/)을 확인해 01~08의 구성과 명세의 참고 색상을 적용했다. 09·10의 음성 중심 구도만 참고했고 마이크나 녹음 기능은 제공하지 않는다.

탐색 화면에는 밝은 배경과 보라색 동작 버튼, 데스크톱 사이드바와 모바일 하단 메뉴를 적용했다. 집중 화면에는 어두운 배경, 학생 발화와 진단의 구분, 입력 영역을 유지했다. 상세 진단과 힌트는 같은 학습 흐름 위의 대화상자로 제공한다. 미확인 개념을 임의로 계산하지 않고 보류를 명시한다. 색상은 styles/focus43.css 등의 CSS 변수로 관리한다.

## 캡처 해석

**03~14는 Playwright 합성 API 응답으로 실행한 화면이다. 화면에 ‘실제 AI’나 Gemini가 표시되어도 실모델 증거로 사용하면 안 된다.** 01·02는 빈 상태, 15는 설정 오류 주입이다. 파일명에 fixture가 붙은 그림은 외부 발표 시에도 ‘합성 응답 기반 UI 검증’ 문구를 함께 표시한다. 별도 브라우저 컨텍스트에서 실행해 일상 학습 기록과 섞지 않았다. ACID Mock 시연은 [별도 시험](06_REGRESSION_TEST_REPORT.md)이다.

01~14는 Chromium 1920×1080 및 390×844 CSS 픽셀 기준이며 15는 기본 테스트 기기다. 긴 페이지 전체 캡처의 고정 메뉴는 첫 화면 높이에 나타날 수 있다. 실제 스크롤 시 메뉴 위치는 뷰포트 기준이다.

|화면|참조 번호|관찰과 주의점|데스크톱|모바일|
|---|---|---|---|---|
|첫 방문|01·02|다크 배너와 연결 그래픽이 시작점을 보여 준다. 장식 그래픽에는 성과 수치가 없다.|[보기](screenshots/01-home-desktop.png)|[보기](screenshots/01-home-mobile.png)|
|학습 준비|03|자료 종류와 등록 단계를 묶었다. 모바일에서는 아래 샘플까지 스크롤이 필요하다.|[보기](screenshots/02-setup-desktop.png)|[보기](screenshots/02-setup-mobile.png)|
|자료 분석과 선택|03|등록한 자료와 선택 동작이 연결된다. 샘플 PDF의 분석 결과는 주입했다.|[보기](screenshots/03-fixture-roadmap-desktop.png)|[보기](screenshots/03-fixture-roadmap-mobile.png)|
|첫 설명|04·05|탐색 메뉴를 줄이고 질문과 입력창을 함께 보여 준다. 교정 힌트는 숨겼다.|[보기](screenshots/04-fixture-explain-desktop.png)|[보기](screenshots/04-fixture-explain-mobile.png)|
|진단|04~06|원문 강조와 오개념·누락 표지를 함께 읽는다. 긴 답은 위로 스크롤한다.|[보기](screenshots/05-fixture-diagnosis-desktop.png)|[보기](screenshots/05-fixture-diagnosis-mobile.png)|
|상세 진단|06|항목별 사유를 선택적으로 본다. 상세 창을 열지 않아도 진행 가능하다.|[보기](screenshots/06-fixture-report-desktop.png)|[보기](screenshots/06-fixture-report-mobile.png)|
|힌트|07|이 캡처는 세 번 공개한 뒤의 상태다. 작은 화면에서 하단 내용은 스크롤한다.|[보기](screenshots/07-fixture-hints-desktop.png)|[보기](screenshots/07-fixture-hints-mobile.png)|
|재설명|04·05|이전 피드백과 교정 질문을 참고한다. 긴 진단은 질문 쪽을 먼저 보여 준다.|[보기](screenshots/08-fixture-revise-desktop.png)|[보기](screenshots/08-fixture-revise-mobile.png)|
|새 상황 적용|04·05|현재 문항이 먼저 보인다. 이전 기록을 펼칠 수 있는 적용 연습이다.|[보기](screenshots/09-fixture-transfer-desktop.png)|[보기](screenshots/09-fixture-transfer-mobile.png)|
|성장 리포트|08|최초와 교정 원문을 비교하고 응용은 독립 영역으로 읽는다. 모바일은 세로 순서다.|[보기](screenshots/10-fixture-growth-desktop.png)|[보기](screenshots/10-fixture-growth-mobile.png)|
|저장 자료|공통|개념과 진행 상태를 자료에 연결했다. 자료가 하나일 때 넓은 화면에 여백이 남는다.|[보기](screenshots/11-fixture-materials-desktop.png)|[보기](screenshots/11-fixture-materials-mobile.png)|
|학습 기록|공통|출처와 복습 상태를 구별한다. 모바일은 필터 아래로 스크롤한다.|[보기](screenshots/12-fixture-history-desktop.png)|[보기](screenshots/12-fixture-history-mobile.png)|
|교수자|공통|현재 브라우저 범위와 예시 구역을 분리했다. 화면 수치는 합성 세션 한 건이다.|[보기](screenshots/13-fixture-instructor-desktop.png)|[보기](screenshots/13-fixture-instructor-mobile.png)|
|학습 후 홈|01·02|최근 결과와 자료가 생긴 상태다. 사용자가 없는 환경에 가짜 계정을 만들지 않았다.|[보기](screenshots/14-fixture-return-desktop.png)|[보기](screenshots/14-fixture-return-mobile.png)|
|오류 복구|공통|프로젝트 설정 오류를 한국어로 안내한다. 사용자가 체험 전환을 선택한다.|[보기](screenshots/15-fixture-error-desktop.png)|[보기](screenshots/15-fixture-error-mobile.png)|

실제 프로젝터 거리, 키보드가 올라온 iOS Safari, 스크린 리더와 운영체제별 폰트 차이는 미검증이다. 발표에서는 전체 페이지를 한 화면에 축소하기보다 현재 발화·진단·응용 문항 순서로 이동한다.
