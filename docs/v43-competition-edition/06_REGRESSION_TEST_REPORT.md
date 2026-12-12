# 회귀 시험 · 2026-12-12

**최종 337건 PASS** · Vitest 190 + pytest 129 + Playwright 18. 계약 확인 53건은 별도다. 282a213의 분리한 스냅숏과 변경 후 작업 트리를 비교했다. 미실행 운영 시험은 합계에서 제외했다.

|Windows 실행 명령|기준선|변경 후|
|---|---|---|
|npm.cmd run check:contracts|PASS 53|PASS 53|
|npm.cmd run typecheck|PASS|PASS|
|npm.cmd test|PASS 171 / 27파일|PASS 190 / 30파일|
|npm.cmd run build|PASS|PASS|
|npm.cmd run check:secrets|PASS|PASS|
|apps/api에서 .venv/Scripts/python.exe -m pytest -q --tb=short -p no:cacheprovider|PASS 118|PASS 129|
|npm.cmd run test:e2e|PASS 12|PASS 18|

Gemini 키를 테스트 환경에서 비우고 프로젝트 확인을 false로 유지했다. API 시험은 메모리 DB를 사용했다. 패키지 설치 상태가 있는 Windows 환경이다. E2E는 EXPLAIN_IT_E2E_PREVIEW=1로 빌드한 앱을 띄웠고 최종 실행에 EXPLAIN_IT_CAPTURE=1을 추가했다. 기본 설정의 v42·v43 스펙만 실행했다. 전체 레거시 Playwright 모음은 NOT RUN이다. 로컬 로그는 .qa/v43-base 및 .qa/v43-{test,build,capture}.log에 있다.

## 실제 관찰

- **서버** · test_v43_diagnostics.py 11건 추가. 인용 누락·중첩·위조, 강제 보류와 오개념의 공존, 오류 분류와 기존 API 호환성을 합성 후보로 확인했다.
- **웹** · diagnostic43.test.ts 7건, learningIntegrity.test.ts 9건, materialActivity.test.ts 3건 추가. 기준 불일치, 최초 통과와 교정 생략, 응용 분모·보류·재도전, 동일 문항 재사용 방지, 근거와 판정에 어긋나는 진단 문구의 대체를 포함한다.
- **브라우저** · Chromium 데스크톱과 모바일 에뮬레이션에서 9건씩 실행했다. PDF 등록 동의, 스캔 대체 경로, 설정 오류, 초안과 체험 분리, 메뉴 경로를 검사했다. 합성 API 세션은 첫 설명·교정·응용 평가 요청 3건, 힌트 순차 공개, 상세 창 Escape 종료와 초점 복귀, 응용 시 힌트 숨김, 결과 새로고침, 교수자 교정 한 항목 및 응용 1/1을 확인했다. 별도 보류 사례에서 다음 단계가 차단됐다. ACID Mock은 API와 외부 요청이 모두 0건이었다.
- **반응형** · 홈·자료·기록·설정·교수자는 폭 360/390/768/1024/1440/1920에서 문서 가로 넘침을 검사했다. 응용은 큰 글자 설정으로 같은 너비와 1536에서 질문·입력창이 뷰포트에 98% 이상 들어오고 가로 넘침이 1px 이하인지 확인했다. 1920은 응용에서 높이 1080을 사용했다. 실제 브라우저 배율 확대, 휴대폰 키보드, 프로젝터 검사는 NOT RUN이다.
- **대비** · CSS의 불투명 색상 쌍을 상대 휘도로 계산했다. 집중 배경 #1D1D30 위 본문 #F7F7FF는 15.51대 1, 보조 문구 #B9B9D4는 8.62대 1, #4F46D5 위 흰색은 6.63대 1이다. 모든 조합의 접근성 인증 범위로 확대하지 않는다.

## 중간 실패와 조치

초기 웹 회귀 5건에서 오래된 세션의 출처·초안 처리와 영어 오류 기대값이 충돌했다. 체험 판별과 초안 처리를 고치고 한국어 안내와 원문 오류 비노출을 검사했다. 모바일 첫 진입의 짧은 버튼명 차이로 캡처 시험이 한 번 실패해 화면별 정확한 이름을 검사했다. 누락 판정과 긍정 문구가 함께 나온 합성 사례는 회귀 시험으로 추가했다. 최종 실행에서 해당 실패가 재현되지 않았다.

서버 시험의 의존성 경고와 Node의 localStorage 경고가 있었다. 번들 검사는 지정된 키 이름·엔드포인트 문자열 노출만 탐지한다. 실제 모델 요청과 비용·지연·정확도는 [BLOCKED](04_GEMINI_VERIFICATION.md)이며 운영 보안 감사, 다중 사용자 권한 검증, 학생 대상 학습 효과 시험은 NOT RUN이다.
