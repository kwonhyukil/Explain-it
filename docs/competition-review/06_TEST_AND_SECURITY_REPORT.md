# 06 · 실행 증거와 안전성 판정

2026-12-12 · Windows · main 282a213 · 시작 시 main...origin/main, 추적 파일 변경 0. 외부 생성 요청을 허용하지 않았다. 실모델의 거절이나 정확도 실패를 관찰했다는 뜻은 아니다.

## 시험 경계와 재현

- git status -sb, git log -1 --oneline, git ls-files '*AGENTS.md'로 루트와 apps/web 지침을 확인했다. README, docs 01–07·09·17, tasks의 이력, .github/workflows/ci.yml과 현재 명령·라우트를 대조했다. 평가 전용 지시에 따라 기존 STATUS, 코드, 설정, Git 브랜치·인덱스를 변경하지 않았다.
- git archive --format=tar -o <임시경로>/source.tar HEAD로 추적 파일을 분리하고 Windows 임시 디렉터리의 explain-review-282a213-16400에 풀었다. node_modules는 설치된 프로젝트 의존성으로 연결하고 Python은 원래 apps/api/.venv의 인터프리터를 사용했다. 빌드 출력·시험 이력·로그·시험용 SQLite는 이 복사본에 격리했다. 원래 브라우저 프로필이나 사용자 자료는 사용하지 않았다. 임시 복사본과 의존성 연결은 남아 있다.
- Git 2.46.0, Node 26.15.0, npm 11.21.3, CPython 3.13.18, Chromium 159.0.8154.6. 서버 키·DATABASE_URL을 프로세스에서 비우고 GEMINI_PROJECT_CONFIRMED=false, LOCAL_RAG_DB_PATH는 임시 경로로 지정했다. 기존 .env를 복사하지 않았다. CI의 Node 22·Linux와 환경이 다르다.
- [종료 코드](evidence/checks.txt) · [브라우저 기록](evidence/browser.json) · [추가 동선](evidence/tour.json) · [측정 코드](evidence/browser.cjs). runtime.txt는 임시 폴더명이다. 스크립트는 위 복사본과 빌드가 있어야 한다. 새 측정은 다른 기록 디렉터리에서 수행한다.

|실제 명령 또는 검사|판정|관찰과 범위|
|---|---|---|
|npm.cmd run check:contracts|PASS|정적 계약 53개 동기화. 임의 PDF의 평가 품질과 별개다.|
|npm.cmd run typecheck|PASS|tsc -b --noEmit 종료 0.|
|npm.cmd test|PASS|Vitest 27개 파일 171건, 3.99초. src의 정책·상태·저장·PDF 회귀 포함.|
|npm.cmd run build|PASS|tsc와 Vite 성공. Vite 출력 1.56초.|
|npm.cmd run check:secrets|PASS|고정 금지 문자열 3개가 대상 번들에서 검출되지 않았다. 임의 키 형식·서버 로그·Git 과거 전체 감사 범위는 아니다.|
|apps/api에서 가상환경 python.exe -m pytest -q|PASS|118건, 26.58초. Starlette TestClient의 httpx 사용 중단 예정 경고 1건. tests/test_gemini_provider.py, test_v40_pdf_pipeline.py, test_local_contracts.py, test_workflow_and_monitoring.py 등 포함.|
|EXPLAIN_IT_E2E_PREVIEW=1 환경에서 npm.cmd run test:e2e|PASS|12건, 28.5초. apps/web/playwright.config.ts 기본 v42 3개 명세 × 데스크톱·모바일. 구버전 전체 통과로 읽으면 안 된다.|
|node docs/competition-review/evidence/browser.cjs|PASS|별도 Vite preview 45173, uvicorn app.main:app 48081, 둘 다 127.0.0.1. 새 프로필에서 Mock·입력 오류·실서버 비활성·합성 계약 시나리오 관찰. 자동 단언 수에 더하지 않았다.|
|GET /health/live|PASS|HTTP 200. FastAPI 프로세스 작동.|
|GET /health/ready|FAIL|HTTP 503. DB URL이 없는 격리 조건에서 main.py 334–349의 예상 응답이다. 외부 AI 상태를 측정하는 검사가 아니다. DB 연결은 BLOCKED.|
|npm run lint, 구버전 E2E, Docker 및 실기기·스크린리더|NOT RUN|lint 스크립트 없음. 기본 배포 대상 외 스위트와 물리 환경 미검사.|
|실제 Gemini, 승인 자료 의미 평가 T12|BLOCKED|과금 확인·키·승인 자료 미확보. 모델 응답 성공률·비용·토큰·정확도·지연은 평가하지 않았다.|

## 실제로 통과한 구간

1. **실서버**에서 제공된 샘플 PDF를 읽어 index와 blueprint 요청까지 갔다. 화면에 영어로 결제 및 할당량 확인이 필요하다는 실패 사유가 나왔다. 자동으로 예시 평가가 실행되지 않았다. 0바이트와 손상 PDF는 각각 한국어 복구 안내를 표시하고 API 요청이 없었다. v42_gemini_consent.spec.ts는 텍스트 없는 합성 PDF → 필기 또는 키워드 → 점수 없는 자기점검과 API 0건을 검사한다.
2. **합성 응답**에서는 실제 PDF.js의 추출 결과로 chunks가 담긴 요청이 만들어졌다. 이후 Playwright가 색인·로드맵·계약·후보 응답을 대체했다. 기준 한 항목과 임의의 근거, 미리 지정한 오개념·충족 판정을 사용했다. 이 경로는 FastAPI 검증기를 통과하지 않는다. 진행 화면을 위해 색인 응답에 의도적으로 1.6초를 부여했다. 첫 평가는 429, 재시도 후 진단이 표시됐다. 네 차례 evaluate 요청 중 3건만 시도로 저장됐다. 준비 요청 4건을 Gemini 호출로 환산할 수 없다.
3. **저장**에서 fixture-EXPLAIN → 같은 ID → fixture-TRANSFER, 힌트 수 0·3·0, 통과 false·true·true, 입력 길이 31·33·27과 출처가 재로딩 후 동일했다. Mock에서도 mock_sample 3건의 상태가 유지됐다. 원문 바이트 단위 동일성이나 다른 기기 동기화는 검증하지 않았다. 실평가 형식 응답은 live_user로 표시된다. 합성 자료 화면을 실적 증거로 전용하면 안 된다.
4. **실패 복구**는 v42_gemini_consent.spec.ts에서 429 → 504 → 새로고침 → 연결 단절 → 별도 체험을 모사했다. 첫 초안과 PAUSED 상태, 시도 0건이 검사됐다. v42_demo_smoke.spec.ts는 체험 중 외부·평가 요청 0건과 180초 이내 결과 표시를 단언한다. 발표자 말하기나 실제 API 응답은 포함하지 않는다.

## 방어 검토와 한계

[기술 보고서 D1–D6](03_TECHNICAL_EVALUATION.md)에 파일과 줄 번호, 조건, 영향, 확인법, 심각도, 수정안을 함께 기록했다. [AI 보고서](05_AI_RELIABILITY_EVALUATION.md)는 자료·학생 입력의 지시문 분리와 후보 판정 범위를 다룬다. 공개 시스템 대상 시험이나 공격성 입력 실험은 수행하지 않았다.

|대상|검증 방법과 관찰|위험 및 권장 방어|
|---|---|---|
|업로드와 전송|빈 파일·손상·이미지뿐인 샘플은 중단했다. 파일 선택과 별도로 자료·답변의 외부 처리 동의 지점이 있다.|중간. 추출 텍스트도 민감할 수 있다. 발표는 합성 자료와 새 프로필을 사용한다.|
|후보·입력·XSS|서버 스키마, 요청 크기 제한, React 텍스트 출력, 기존 가드 시험을 확인했다. 원문 속 지시문이 의미 해석을 바꿀 가능성은 남는다.|중간. 근거와 결과를 사용자가 대조하고 중요한 판단은 검토자로 넘긴다. 전체 XSS 부재를 보증하지 않는다.|
|공유 PC·교수자 권한·로그|Mock B 후 교수자 실제 영역은 비었다. 합성 live 형식 3건은 기록으로 집계됐다. 브라우저 데이터만 읽으며 계정 경계는 없다.|공유 운영 시 높음. 개인 사용으로 한정한다. 요청 본문·원문·키를 기록하지 않고 별도 프록시까지 보관 정책을 검증한다.|
|중복·상태·비용|연속 재시도에서 실패 항목은 저장되지 않았다. 상태 재확인과 요청 공유가 있다. 제한은 프로세스에 종속된다.|중간. 서버 재시도 및 여러 탭에서 중복 비용이 없다는 보장은 없다. 캐시·한도와 실제 사용량을 분리 감시한다.|
|보류와 통계|InstructorDashboard.tsx 189–197은 보류 포함 전체 응용 시도를 분모로 쓴다. 보강 문구가 이미 정정된 첫 오류에서도 생성될 수 있었다.|중간. 확정·보류 분리, 첫 오류와 현재 미해결 구분. 해당 화면을 학급 성취율로 사용하지 않는다.|

T01–04와 T07은 정책·모의 응답 수준, T05는 체험 및 합성 전환, T10–11은 일부 오류·뷰포트에서만 근거가 있다. T06의 다른 문제 재시도와 T08–09의 실제 DB 복구·학생별 권한은 입증되지 않았다. 이전 설계 문서의 게이트 전체가 통과했다는 판정은 내리지 않는다.

## 추가 사용자 동선과 실패 기록

- **부분 FAIL** · node docs/competition-review/evidence/browser.cjs --tour 실행에서 계측기가 설정을 링크로 찾다가 6.5초에 시간 초과했다. [원기록](evidence/tour.json)의 errors에 보존했다. 동일 실행의 별도 360px 세션은 완료했다. 응용 입력은 이전과 동일하게 두고 불통과 후보를 강제로 반환하자 응용만 false가 됐다. 이전 두 시도의 결과는 유지됐다. 의미적으로 옳은 후보인지 정책이 다시 판단하지 않는 한계를 보여 준다.
- **재측정 PASS** · 메뉴가 button인 것을 확인하고 평가용 선택자만 수정했다. node docs/competition-review/evidence/browser.cjs --tour --timing에서 Mock B부터 교수자 실제 기록 없음까지 16클릭, 4.391초, 경로 전환 4회, API 요청 0건이었다. [최종 계측](evidence/timing.json) 참조. 제품 코드와 기존 테스트 조건을 변경하지 않았다. 보조 스크립트는 오류를 JSON으로 기록하므로 종료 코드 외에 errors와 최종 단계도 대조했다.

## 단계별 최종 상태

[명령 출력 발췌](evidence/results.txt)와 [03의 단계별 코드 위치](03_TECHNICAL_EVALUATION.md)를 결합한 판정이다. VERIFIED는 해당 열에 적은 범위에 한한다.

|단계|실행으로 확인|아직 증명되지 않은 부분|
|---|---|---|
|등록|VERIFIED · 제공 샘플 추출·전송 요청 생성, 손상·빈 파일·스캔 안내|로드맵 생성 경로 IMPLEMENTED, 실제 개념 선정은 BLOCKED|
|역설명|VERIFIED · 합성 로드맵에서 질문과 직접 작성, 첫 힌트·정답 미노출|작성자 확인 NOT IMPLEMENTED|
|진단|PARTIAL · 주입한 후보로 점수·피드백 분기, 계약 회귀 통과|실제 10유형 의미 판정 BLOCKED|
|힌트|VERIFIED · 교정에서 단계 1–3과 항목·쪽수 반영|독립적인 모델 생성 힌트 주장 불가|
|교정|VERIFIED · 합성 최초·재설명 계약 ID 일치와 교정 성공 표시|동일 오해를 정말 해소했는지는 BLOCKED|
|신규 응용|PARTIAL · 합성 상황 문항과 별도 계약, 성공·실패 표시|과거 답안 열람 가능. 다른 문제로 자동 재출제 미확인|
|축적|VERIFIED · 로컬 재로딩 및 출처 구분. B의 평가 결과는 MOCK ONLY|학급 단위 수집 NOT IMPLEMENTED|

따라서 한 경로에서 7단계 모두 실모델로 검증됐다는 결론은 내리지 않는다.