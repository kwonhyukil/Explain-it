# 실제 개발 상태
초기: 모든 작업 TODO. 문서 패키지만 작성됨. 코드/실행 테스트/자료 승인/파일럿 없음.

## 작업 기록 양식 (Phase별 추가)
- 날짜 / 작업 ID:
- 상태: TODO / IN_PROGRESS / BLOCKED / DONE
- 변경 파일:
- 실행 명령:
- 테스트 결과 (pass/fail/skip 및 원인):
- 실제 확인한 증거/로그 위치:
- 변경 결정 및 미해결 위험:
- 다음 작업:

## 2026-11-26 — Phase A 사전 검토
- 이전 Phase: 없음. README와 기존 STATUS 모두 문서 패키지만 명시하며 구현 코드, migration, lockfile, 테스트 결과가 없었다. Git 저장소도 없었다. 따라서 이전 완료 항목은 없다.
- 기존 파일 및 변경 보존: 시작 시 README, AGENTS.md, docs/01~07, source-text/reference, tasks, prompts, `.omx`만 존재했다. 기존 문서를 삭제하거나 되돌리지 않았다.
- 지침 충돌: 사용자 제공 AGENTS.md와 저장소 AGENTS.md의 내용이 동일했다. 별도 병합이 필요하지 않았다.

## 2026-11-26 — A01 (DONE)
- 연결: Phase A 기반 조사; FR-01~10 및 T01~T11 구현 전 게이트. 기능/시나리오 통과를 의미하지 않는다.
- 환경: Windows PowerShell, Node 24.14.0, npm 11.9.0, Python 3.13.16 (`python`은 다른 프로젝트 venv), uv 0.13.0, Docker CLI 29.2.1 / Compose v5.0.2, Git 2.53.0. Docker Linux 엔진은 연결 불가. 기존 Git 저장소·앱 의존성·테스트 없음.
- 실행 명령: `git status --short`, `rg --files`, `node --version`, `npm --version`, `python --version`, `uv --version`, `docker --version`, `docker compose version`, `docker info`.
- 결과: 조사 완료. `git status`는 저장소 없음, `docker info`는 엔진 파이프 없음. 개발 환경 미비는 A02에서 추적.
- 변경 파일: 이 상태 기록, BACKLOG 체크박스.

## 2026-11-26 — A02 (BLOCKED)
- 연결: Phase A 환경/health 기반, FR-01~10의 후속 구현 선행 조건. T01~T11 기능 테스트는 아직 실행 대상이 아니다.
- 구현: npm workspace와 React/TS/Vite/Tailwind 골격, FastAPI `/health/live` 및 DB 연결을 검사하는 `/health/ready`, PostgreSQL·API·웹 Compose 설정, 로컬 포트 제한, DB named volume/healthcheck, Dockerfile, `.env.example`, `.gitignore`, API health 테스트를 추가했다. worker 패키지 위치만 준비했고 실행 기능은 없다.
- 생성 파일: `.dockerignore`, `.env.example`, `.gitignore`, `package.json`, `apps/web/package.json`, `apps/web/index.html`, `apps/web/tsconfig.json`, `apps/web/vite.config.ts`, `apps/web/src/main.tsx`, `apps/web/src/styles.css`, `apps/web/Dockerfile`, `apps/web/nginx.conf`, `apps/api/pyproject.toml`, `apps/api/app/__init__.py`, `apps/api/app/main.py`, `apps/api/app/workers/__init__.py`, `apps/api/tests/test_health.py`, `apps/api/Dockerfile`, `compose.yaml`. 로컬 `.env`도 생성했으며 Git 제외 대상이다.
- 수정 파일: `README.md`, `tasks/BACKLOG.md`, `tasks/STATUS.md`.
- 실행 명령/결과: `docker compose config --quiet` PASS; `python -m compileall -q apps/api/app apps/api/tests` PASS; JSON/TOML 파싱 PASS. `npm install --package-lock-only`는 네트워크 응답이 없어 중단; `npm install --package-lock-only --offline` FAIL (`@tailwindcss/vite` 캐시 없음). `uv lock` FAIL (기본 캐시 권한 및 작업 폴더 캐시에서 PyPI 소켓 차단); `uv lock --offline` FAIL (FastAPI 캐시 없음). `npm run build:web` FAIL (`tsc` 미설치); `uv run --offline pytest` FAIL (FastAPI 미설치). `docker info` FAIL (Linux 엔진 파이프 없음); Docker Desktop 실행 시도 후에도 동일. 실제 Compose 기동, HTTP health, API 테스트는 BLOCKED.
- 오류/해결: uv 기본 캐시 권한 오류는 작업 폴더 캐시로 우회했으나 패키지 네트워크 차단이 남았다. Docker 설정 문법은 검증했지만 엔진 장애는 해결하지 못했다. 실패를 통과로 간주하지 않았다.
- 남은 문제: `package-lock.json`/`apps/api/uv.lock` 미생성, 의존성 설치·빌드·테스트·Compose 기동 미검증. migration 선행 조건과 worker 서비스는 각각 B/D Phase에 추가해야 한다. `.env`의 로컬 비밀번호는 개발 환경용이며 외부 모델 키는 없다. docs/07의 D08~D15 미결정은 그대로 OPEN.
- 다음 작업: 패키지 저장소와 Docker 엔진이 가능한 환경에서 lockfile 생성, 설치, API 테스트, 웹 빌드, Compose 기동 및 실제 health 확인을 마쳐 A02 게이트를 통과시킨 뒤 B01로 진행한다.

## 2026-11-26 — A02 재검증 (BLOCKED 유지)
- 사용자 요청에 따라 이전 실패 항목을 다시 실행했다. 구현 파일 변경은 없고 이 상태 기록만 추가했다.
- `npm view vite version --fetch-retries=0 --fetch-timeout=10000` FAIL: registry.npmjs.org 접속 EACCES. `npm install --package-lock-only --offline --cache .npm-cache` FAIL: `@tailwindcss/vite`가 캐시에 없음. `package-lock.json`은 여전히 없다.
- 작업 폴더 캐시를 지정한 `uv lock` FAIL: pypi.org 소켓 접근 거부(os error 10013). `uv lock --offline` 및 `uv run --offline pytest` FAIL: FastAPI 캐시 없음. `apps/api/uv.lock`은 여전히 없고 API 테스트는 실행되지 않았다.
- `npm run build:web` FAIL: 의존성 미설치로 `tsc` 없음. 웹 빌드 검증 불가.
- Docker Desktop 프로세스는 실행 중이나 `docker info`, `docker compose ps`, `docker compose up -d --build db api web` 모두 Linux 엔진 파이프 접근 거부(Access is denied). 컨테이너와 HTTP health는 검증되지 않았다. 이는 이전의 '파이프 없음'에서 접근 거부로 바뀐 현재 관찰 결과다.
- 가능한 검사 재확인: `docker compose config --quiet` PASS, Python 구문 검사 PASS. A02 완료 기준인 lockfile·빈 환경 기동·health 확인은 충족되지 않았으므로 BACKLOG 체크박스는 그대로 비워 둔다. B01은 시작하지 않는다.

## 2026-11-26 — A02 후속 검증 (BLOCKED 유지)
- 연결: A02는 FR-01~10 구현을 위한 환경 게이트다. B01의 실제 PostgreSQL migration과 T01~T11 기능 테스트는 A02 완료 전 실행 대상이 아니다.
- 이전 Phase 검토: A01의 조사 기록은 확인했다. A02의 기존 설정·health 코드·테스트 파일은 존재하지만 이전 기록의 API lockfile·실행 테스트·Compose health 완료 증거는 없다. 현재 작업 폴더에는 `.git`이 없어 Git 변경 상태를 조회할 수 없다. 사용자 제공 AGENTS.md와 저장소 AGENTS.md 간 내용 충돌은 발견하지 못했다.
- 확인한 파일: `package-lock.json` 및 웹 `node_modules`는 현재 존재한다. `apps/api/uv.lock`은 없다. 이 후속 검증에서 앱 소스 코드를 생성·수정하지 않았다.
- 실행 명령: `rg --files`, `git status --short --branch`, `node --version`, `npm --version`, `python --version`, `uv --version`, `docker --version`, `docker compose version`, `npm ls --depth=0`, `npm run build:web`, `npm run test:web`, `npm run dev:web`, `Invoke-WebRequest http://127.0.0.1:5173/`, `docker compose config --quiet`, `docker info`, 작업 폴더 캐시를 지정한 `uv lock`, Python 패키지 import 검사.
- PASS: `npm ls --depth=0`에서 웹 직접 의존성이 확인됨; `npm run build:web` TypeScript/Vite 빌드 성공; `npm run dev:web` 실행 중 로컬 HTTP 200 및 root 요소 확인; `docker compose config --quiet` 성공. 웹 dev 서버는 확인 후 종료했다.
- FAIL: `npm run test:web`는 테스트 파일이 없어 종료 코드 1이다. `uv lock`은 PyPI 소켓 접근 거부(os error 10013)로 실패했다. 현재 `python`은 다른 프로젝트 venv를 가리키며 FastAPI가 없어 API 테스트를 실행할 수 없다. `docker info`는 Linux 엔진 파이프 접근 거부로 실패했다. 첫 웹 서버 실행에서 npm 인자 전달 오류로 URL이 404였고, 올바른 `npm run dev:web`로 다시 실행해 HTTP 200을 확인했다.
- SKIP/BLOCKED: `uv sync`, `uv run pytest`, Compose 기동, API `/health/live`·`/health/ready`, DB 연결 및 빈 환경 시작. lockfile과 엔진이 없어 실행하지 못했다. 실제 건강 상태를 통과로 간주하지 않는다.
- 변경 파일: `README.md`, `tasks/BACKLOG.md`, `tasks/STATUS.md`의 현 상태 및 증거 기록. 앱 소스 변경 없음.
- 남은 위험: `package-lock.json`은 현재 존재하지만 이 실행 환경에서 깨끗한 설치를 검증하지 못했다. API lockfile과 의존성, 실제 DB/HTTP health 검증이 빠져 있다. `.git`이 없어 변경 이력을 Git으로 검토할 수 없다. docs/07의 OPEN 항목은 승인된 결정으로 취급하지 않는다.
- 다음 작업: PyPI 접근 및 Docker Linux 엔진 접근이 가능한 환경에서 `uv lock`, `uv sync`, `uv run pytest`, 깨끗한 npm 설치, Compose 기동과 실제 API·웹 health를 확인한다. A02 완료 증거가 확보되면 B01 migration을 시작한다.

## 2026-11-26 — Demo First 전환 및 프론트엔드 프로토타입
- 사용자 우선 지시: 원래 풀스택 일정은 향후 실제 서비스 자료로 보존하고, 현재는 대회 시연용 프론트엔드 단독 Demo Phase A→F를 진행한다. FastAPI/PostgreSQL/LLM/LangGraph/RAG/인증/Docker 백엔드는 이번 범위에서 실행하지 않는다. 기존 A02 BLOCKED는 실제 서비스 게이트로 남는다.
- 연결: DA(환경·디자인, UI-01~05/T11), DB(모델·시나리오, FR-01~10/T02~06), DC(홈·선택·설명, FR-01/03/04·UI-01/02), DD(진단·교정·응용, FR-05~09/15·T02~06), DE(기록·저장·분석, FR-10~12·UI-06), DF(반응형·E2E, T10/T11). 데모 fixture의 성공은 실제 승인 자료나 LLM 검증 근거가 아니다.
- 구현: Knowledge Lab 카드형 대시보드, 4개 개념·8개 시나리오 선택, 자기평가/자기설명, 사전 정의 평가/근거/HOLD, 단계별 힌트와 재설명, 별도 응용 루브릭과 힌트 없는 응용, LocalStorage 기록·중단·재개·초기화, 개념별 상태·자기평가 격차 차트를 구현했다. 선택 개념과 시나리오를 동기화하고 각 개념의 질문·루브릭·근거 fixture·힌트를 분리했다. 답변 키워드 강조는 판정과 무관한 읽기 보조로 표시한다.
- 생성 파일: `apps/web/src/App.tsx`, `apps/web/src/components/Icon.tsx`, `apps/web/src/data/catalog.ts`, `apps/web/src/data/evaluations.ts`, `apps/web/src/features/analytics.ts`, `apps/web/src/navigation.ts`, `apps/web/src/scenarioEngine.ts`, `apps/web/src/scenarioEngine.test.ts`, `apps/web/src/services/mockService.ts`, `apps/web/src/storage.ts`, `apps/web/src/theme.css`, `apps/web/src/types.ts`, `apps/web/e2e/demo.spec.ts`, `apps/web/playwright.config.ts`, `docs/08_DEMO_FIRST.md`.
- 수정 파일: `AGENTS.md`, `README.md`, `package.json`, `apps/web/package.json`, `apps/web/src/main.tsx`, `apps/web/src/styles.css`, `apps/web/vite.config.ts`, `tasks/BACKLOG.md`, `tasks/STATUS.md`. STEP 01~06 문서와 기존 백엔드 골격은 삭제하지 않았다.
- 실행 명령/PASS: `npm install --offline --ignore-scripts --cache .npm-cache` 성공(이미 의존성이 있는 현재 폴더; 159개 감사, 취약점 0 보고). 이어 `npm install --fetch-retries=0 --fetch-timeout=5000 --cache .npm-cache` 성공(up to date; 빈 환경 설치 증거는 아님). `npm run build` 성공(TypeScript/Vite, 669 modules). `npm test` 성공(1 파일, 14개 테스트). 실행 중인 `npm run dev` 서버에서 `/`, `/learn`, `/analytics`, `/history`, `/demo` HTTP 200 확인. `rg -n 'fetch\(|XMLHttpRequest|https?://|openai|api\.openai|localhost:8000' apps/web/src`에서 일치 항목 없음(정적 소스 검사).
- 실행 명령/FAIL과 해결: 첫 `npm test`는 Vitest가 `e2e/demo.spec.ts`까지 수집해 미설치 `@playwright/test` import에 실패했다. `apps/web/package.json`의 단위 테스트 범위를 `vitest run src`로 제한했고 재실행 14개 PASS. 이전 구현의 rollback/isolation/index 화면이 ACID 질문·근거를 재사용하던 오류는 개념별 fixture로 수정하고 단위 테스트를 추가했다.
- BLOCKED/SKIP: `npm view react-router-dom version --fetch-retries=0 --fetch-timeout=5000`는 npm registry EACCES. `npm run test:e2e`는 `playwright` 명령 미설치로 실패. React Router·Lucide React·Playwright를 설치하지 못해 자체 경로 이동·SVG 아이콘을 사용하며 Playwright 명세만 작성했다. 빈 환경 `npm ci`, 실제 브라우저 화면·버튼·360px·콘솔·네트워크 요청 확인은 미검증. 브라우저 자동화 도구가 Windows에서 현재 URL을 정책상 충분히 확인하지 못해 이전 시도 중단; 이를 화면 검증으로 간주하지 않는다. `git status --short --branch`는 `.git` 부재로 실패.
- 남은 위험: 빌드 JS 청크 755.92 kB로 Vite 500 kB 경고. LocalStorage는 브라우저/기기 간 동기화하지 않는다. 가상 근거의 실제 문헌 존재·승인·의미적 타당성은 검증되지 않았다. HTTP 200은 SPA 문서 응답만 증명하며 화면 렌더링이나 콘솔 무오류를 증명하지 않는다.
- 다음 작업: npm 접근이 가능한 환경에서 `react-router-dom`, `lucide-react`, `@playwright/test` 설치 및 lockfile 갱신, 자체 라우팅/아이콘 교체, Playwright Chromium 설치와 전체 E2E·모바일·콘솔·네트워크 검증. 실패를 수정하고 빈 환경 설치, 코드 분할, 최종 시연 리허설을 수행한다. 검증 전 DA/DC/DD/DE/DF는 완료로 처리하지 않는다.

## 2026-11-27 — Demo First 의존성 복구 및 브라우저 검증
- 사용자 환경에서 `react-router@8.5.3`, `lucide-react@1.81.0`, `@playwright/test@1.65.1` 설치 확인(`npm ls react-router lucide-react @playwright/test --depth=0`). 기존 자체 경로 이동을 React Router의 `createBrowserRouter`/`RouterProvider`로, 자체 SVG 경로를 Lucide 컴포넌트로 교체했다.
- 연결: DA/DF(UI-01~06, T10/T11), DC(FR-01/03/04), DD(FR-05~09/15, T02~06), DE(FR-10~12). 시나리오 결과는 계속 가상 fixture이며 실제 AI·승인 자료 검증을 의미하지 않는다.
- 변경 파일: `apps/web/src/main.tsx`, `apps/web/src/navigation.ts`, `apps/web/src/components/Icon.tsx`, `apps/web/e2e/demo.spec.ts`, `README.md`, `docs/08_DEMO_FIRST.md`, `tasks/BACKLOG.md`, `tasks/STATUS.md`. 패키지 manifest와 lockfile은 사용자 설치 결과를 확인했으며 이 실행에서 다시 설치하지 않았다. 스크린샷 증거는 `.qa/dashboard-desktop.png`, `.qa/dashboard-mobile.png`에 생성했다.
- 명령/PASS: `npm run build` 성공(React Router·Lucide 적용 후 Vite/TypeScript). `npm test` 14/14 PASS. `npm run test:e2e` 최종 20/20 PASS(Chromium desktop/mobile). 8개 시나리오 진행, HOLD 점수 보류, 근거 확인, 힌트·교정·응용, 중단·새로고침·재개·초기화, 개념 선택 연결, 360px 가로 넘침을 검증했다. 주요 오개념 학습 흐름에서 `pageerror`·브라우저 console error·외부 HTTP 요청 없음. `npx playwright screenshot --browser chromium --viewport-size='1280,800'` 및 `360,780`으로 대시보드 화면을 캡처해 시각 확인했다.
- 실패/해결: 첫 Playwright 실행은 7 PASS/1 FAIL. 모바일 테스트의 공통 `beforeEach`가 페이지 이동 중 LocalStorage를 조작해 `Execution context was destroyed` 오류를 냈다. Playwright의 테스트별 독립 컨텍스트를 사용하고 불필요한 초기화 훅을 제거한 뒤 8/8 PASS; 콘솔·외부 요청 검사를 추가하고 전체 시나리오를 확장한 최종 실행 20/20 PASS.
- 남은 문제: JS 단일 청크 약 856 kB로 Vite 500 kB 경고. 빈 환경 `npm ci`, 전체 키보드·대화상자 포커스·색 대비 접근성, 정적 호스팅 배포는 미검증. 이 항목 때문에 DF는 IN_PROGRESS로 유지한다. `.git`이 없어 Git 상태는 확인할 수 없다. 가상 근거의 실제 승인·의미적 타당성은 데모 범위 밖이다.
- 다음 작업: 정적 호스팅 경로 fallback과 빈 환경 설치를 검증하고 전체 접근성 검사를 수행한다. 필요하면 차트/페이지 코드를 분할해 청크 경고를 줄인 뒤 대회 시연 리허설을 진행한다.

## 2026-11-27 — Demo First 추가 시연·접근성 확인
- 변경 파일: `apps/web/e2e/demo.spec.ts`, `apps/web/src/App.tsx`, `apps/web/nginx.conf`, `.gitignore`, `README.md`, `docs/08_DEMO_FIRST.md`, `tasks/STATUS.md`.
- 구현/해결: 8개 시나리오와 개념 선택 연결을 E2E로 확장했다. 초기화 대화상자에 첫 버튼 포커스, Tab 순환, Escape 닫기, 원래 버튼으로 포커스 복원을 추가했다. 사용하지 않는 Nginx `/health/` 백엔드 프록시를 제거해 정적 웹 설정으로 맞췄다.
- 실행 명령/결과: `npm run build` PASS, `npm test` 14/14 PASS, `npm run test:e2e` 22/22 PASS(Chromium desktop/mobile). `npm run preview --workspace @explain-it/web` 실행 후 `/`, `/learn`, `/analytics`, `/history`, `/demo`, `/session/example` 모두 HTTP 200; preview 서버는 확인 후 종료했다. `.qa/dashboard-desktop.png`, `.qa/dashboard-mobile.png`을 열어 대시보드 배치를 시각 확인했다.
- 미해결: 단일 JS 청크 약 856.67 kB 경고. 전체 접근성 감사와 실제 배포, 빈 환경 `npm ci`는 수행하지 않았다. Nginx 설정은 런타임 컨테이너로 검증하지 않았다. DF는 IN_PROGRESS 유지.
- 다음 작업: 전체 접근성 감사, 빈 환경 설치와 실제 정적 호스팅 확인, 필요 시 청크 분할, 최종 시연 리허설.

## 2026-11-27 — 로컬 실행 장애 복구
- 사용자 보고: 앱 실행 불가. 재현 결과 `npm run build` FAIL(`tsc` 명령 없음), `npm ls --depth=0` FAIL(웹 workspace 및 다수 패키지 누락·extraneous). 기존 5173 개발 서버 로그에 `Can't resolve 'tailwindcss'` 오류가 있었다.
- 원인: `node_modules`가 불완전한 상태였고 이전에 켜 둔 Vite 서버가 그 상태를 계속 참조했다. 작업 폴더 `.npm-cache`에는 필요한 tarball이 없어 `npm install --offline --cache .npm-cache`가 `ENOTCACHED`로 실패했다. 같은 캐시를 통한 온라인 설치도 npm registry EACCES로 실패했다.
- 해결 명령: 사용자 npm 캐시를 이용한 `npm install --offline --cache "$env:LOCALAPPDATA\npm-cache" --logs-max=0` 성공(157개 패키지 변경, 1개 추가, 취약점 0 보고). 이전 Vite 실행 세션을 종료한 뒤 `npm run dev`를 재시작했다. 기존 서버가 점유 중일 때 새 서버가 5174로 이동하는 현상도 확인하고 이전 세션 종료 후 5173으로 복구했다.
- 최종 검증: `npm ls --depth=0` PASS, `npm run build` PASS, `npm test` 14/14 PASS, `npm run test:e2e` 22/22 PASS(Chromium desktop/mobile). 새 `npm run dev`가 `http://localhost:5173/`에서 실행 중이다. 앱 소스 코드는 변경하지 않았다.
- 남은 주의: npm이 사용 중인 일부 임시 native 모듈 디렉터리를 정리하지 못했다는 EPERM 경고를 출력했지만 설치와 최종 검증은 통과했다. `README.md`에 재설치·포트 충돌 해결 절차를 추가했다.
## 2026-11-27 — GitHub initial publication
- Scope: publish the current Demo First frontend prototype and preserve the future service design documents. Demo tasks DA–DF relate to FR-01–12/15 and UI-01–06; no additional feature completion is claimed here.
- Repository state: local project directory initially had no `.git`; the target `kwonhyukil/Explain-it` was an empty private repository with no branches. Exclude `.env`, dependencies, build output, Playwright artifacts, caches, screenshots and TypeScript build metadata from publication.
- Verification: `npm run build` PASS (Vite bundle size warning remains); `npm test` PASS (14/14); `npm run test:e2e` PASS (22/22, Chromium desktop/mobile).
- Remaining gates: clean environment install, full accessibility audit, production deployment, approved source material and live model smoke test remain unverified or outside Demo First scope. The bundle size warning remains. No backend or external AI evaluation is represented by this publication.
- Next: finish the pending Demo First verification gates recorded above before claiming DF complete.

## 2026-11-27 — Local Git management
- Scope: connect this workspace to the published Demo First repository; no application behavior changes. Related demo tasks DA–DF and FR-01–12/15 retain their previously recorded status.
- Environment: the workspace permits creating `.git` but denies writes to `.git/config` and `.git/index.lock`. Direct `git ls-remote` also cannot reach github.com:443 from this session.
- Approach: store Git metadata in writable `.git-local/`, ignore that directory, and use `git-local.ps1` as the local Git command entry point. Reconstruct the published Git history from GitHub commit and tree data, then configure `origin`.
- Verification/PASS: local final tree `7d0b8c95` and reconstructed commits `07a3cb9`, `fcf42ac`, `0e97281` matched GitHub; `git fsck --full` passed; `./git-local.ps1 status --short --branch` showed clean `main...origin/main`; `origin` URL was confirmed. The connected GitHub tool confirmed the remote `main` head. Direct `git ls-remote` FAIL: github.com:443 was unreachable from this session.
- Remaining risk: plain `git` commands in this environment still select the read-only `.git` directory. Use `./git-local.ps1` here until `.git` write access and direct Git network access are available.

## 2026-11-30 — v1.1 Zero-Cost Demo First 개선 (V11-01~10)

### 목표·구현·설계

| Phase/작업 | 완료 기능과 설계 변경 | 주요 파일 | 미완료·다음 작업 | 외부 API |
|---|---|---|---|---|
| 1 / V11-01 (FR-02/03/05/06/07/09, T01~03) | ACID 5항목 10점 루브릭, 항목별 근거 ID, HOLD·핵심 항목 통과 정책, EXPLAIN/TRANSFER 힌트 차단, 쇼핑몰 실패 뒤 공연 좌석 새 문제 | `data/rubrics.ts`, `data/evaluations.ts`, `data/catalog.ts`, `scenarioEngine.ts`, `mockService.ts` | 실제 승인 자료·의미 평가 범위 밖. 근거 문구는 로컬 fixture로 유지 | 0 |
| 2 / V11-02 (FR-04/05/10, T05) | DEMO-01~08 유지, Guided 예시 자동 입력, Free 자유 입력 보존, 평가 대상 예시 답변 분리 | `data/fixtures.ts`, `types.ts`, `App.tsx` | 자유 입력 의미 판정은 의도적으로 미구현 | 0 |
| 3 / V11-03 (FR-01/03, T01) | 샘플 자료 목록·SVG 미리보기·주제 입력·개념 추출 시뮬레이션·미션 시작, 임의 PDF 분석 안내 | `data/documents.ts`, `features/documents/DocumentStart.tsx`, `public/samples/` | 실제 PDF 원문/파싱 없음. 샘플 미리보기만 제공 | 0 |
| 4 / V11-04 (FR-05~09, T03/05) | 오개념 문장 범위 클릭, 누락 카드, 근거 패널, Before/After, 상황별 로컬 SVG | `App.tsx`, `features/transfer/SituationDiagram.tsx`, `theme.css` | 모든 시나리오 문장 범위 연결과 전체 시각 QA는 미완료 | 0 |
| 5 / V11-05 (FR-11/12/14, T11) | 최초/수정/응용 점수 분리, 미검증 표시, 선택 자기평가·격차, ACID 매트릭스, 샘플 이력 불러오기·삭제, 추천 클릭 연결 | `features/analytics.ts`, `App.tsx`, `mockService.ts` | 추천 우선순위와 복습 주기 추가 검증 필요. 실제 학습 성과 아님 | 0 |
| 6 / V11-06 (UI01~06, T11) | Knowledge Lab 유지, 새 자료·문장·매트릭스 UI와 모바일 가로 넘침 대응 | `theme.css`, `App.tsx` | 전체 색 대비·키보드·스크린리더 감사 미완료 | 0 |
| 7 / V11-07 (UI01~06, T11) | 대표 시나리오 시작, 전체 화면 버튼, 샘플 이력, 확인 후 초기화 | `App.tsx`, `README.md`, `docs/09_DEMO_ENHANCEMENT.md` | 2~3분 실제 발표 리허설과 전환 시간 계측 미수행 | 0 |
| 8 / V11-08 (FR-10/15, T07/08) | LocalStorage v2·v1 호환·백업, 즉시/명시적 초안 저장, 중복 제출 차단, 차트 지연 로딩 | `storage.ts`, `scenarioEngine.ts`, `components/Charts.tsx`, `playwright.config.ts` | 저장 공간 부족·브라우저 강제 종료 등 추가 실패 상황 검증 필요 | 0 |
| 9 / V11-09 (T01~T11) | 루브릭·근거·HOLD·상태·복원 단위 테스트와 정적 preview E2E | `scenarioEngine.test.ts`, `e2e/demo.spec.ts` | 실제 AI 정확성·교육 효과 검증이 아님 | 0 |
| 10 / V11-10 (FR-15) | 현재 데모 우선 계약, 실행·시연·미검증 항목 문서화 | `AGENTS.md`, `README.md`, `docs/08_DEMO_FIRST.md`, `docs/09_DEMO_ENHANCEMENT.md`, `tasks/BACKLOG.md`, `tasks/STATUS.md` | 향후 실제 서비스 문서·PDF는 보존 | 0 |

### 실제 명령·결과

- `npm ci --offline --cache "$env:LOCALAPPDATA\npm-cache" --logs-max=0` PASS: lockfile 기준 158개 패키지 설치, npm 감사 취약점 0 보고. 이는 로컬 캐시가 있는 환경의 빈 설치 검증이며, 캐시 없는 완전 무인터넷 최초 설치를 보증하지 않는다.
- `npm run build` PASS: TypeScript/Vite 정적 빌드. 초기 단일 JS 청크 약 876 kB 경고를 차트 지연 로딩으로 해소. 최종 `index` 434.22 kB, `Charts` 443.72 kB, Vite 500 kB 경고 없음.
- `npx tsc -b --pretty false` PASS (`apps/web`에서 실행). 루트에는 `tsconfig.json`이 없어 루트에서 실행한 첫 시도는 TS5083 FAIL; 올바른 workspace에서 재실행 PASS.
- `npm test` PASS: Vitest 26/26. 최초 수정 중 이전 루브릭·힌트 정책을 가정한 테스트가 실패했고, 새 계약에 맞는 검증으로 고친 뒤 통과했다.
- `PLAYWRIGHT_BROWSERS_PATH=...`, `EXPLAIN_IT_E2E_PREVIEW=1`, `npm run test:e2e -- --reporter=list` PASS: 정적 빌드 preview에 대해 Chromium desktop/mobile 34/34. 샘플 자료 시작, 자유 답변 분리, 문장 근거, 교정, 새 응용 문제, HOLD, 재개, 즉시 새로고침, 샘플 이력, 초기화, 360px 가로 넘침, 외부 요청 차단 경로를 포함한다.
- 정적 preview HTTP 확인 PASS: `/`, `/learn`, `/analytics`, `/history`, `/demo`, `/samples/database-week-07.svg` 모두 200. 주요 E2E에서 브라우저 `pageerror`·console error·외부 HTTP 요청 0건. 외부 요청을 차단한 별도 E2E 2건도 PASS.
- 브라우저 실행 경로가 새 샌드박스로 바뀌면서 첫 E2E는 Playwright 실행 파일을 찾지 못했고, 기존 로컬 브라우저 경로를 지정한 뒤에는 샌드박스 간 localhost 접속이 차단됐다. 브라우저와 preview를 같은 허용 실행 환경에서 시작해 재실행한 최종 결과는 34/34 PASS. 앱 기능 실패로 분류하지 않는다.

### 현재 위험과 다음 작업

- 전체 접근성 감사, 공식 기술 자료의 출처·승인 검토, 실제 PDF 분석, 발표 2~3분 시간 측정, 프로덕션 배포는 미검증 또는 이번 데모 범위 밖이다. 실제 LLM·DB·Graph smoke test는 Zero-Cost Demo First 정책상 실행하지 않았다.
- 전체 fixture의 문장 하이라이트 범위 연결, 근거의 의미적 타당성 검토, 복습 추천 정책과 저장 실패 복원 테스트를 추가한다. `RETENTION_PASSED`는 표시하지 않는다.
- 정적 preview의 로컬 자산과 외부 요청 차단 경로는 검증했지만, 실제 행사장 네트워크·기기에서의 리허설은 남아 있다. 외부 AI API 사용 0건, API Key 사용 0건.

## 2026-11-30 · 선택형 Live AI 및 교수자 시연 리포트 (LIVE-01~04)

- 범위 충돌: 기존 v1.1 지침은 외부 AI 호출 금지였으나 이번 사용자 지시가 선택형 Gemini Live 모드를 명시적으로 요청했다. 기본 Mock 경로와 기존 시연 fixture를 보존하고, Live 모드에서만 외부 호출이 일어나도록 구현했다. 실제 학생 개인정보 전송과 유료 호출은 수행하지 않았다.
- LIVE-01 (FR-02/05/06/11, T02~04): `apps/web/src/data/liveRubrics.ts`, `services/PolicyEngine.ts`, `services/PolicyEngine.test.ts`, `types.ts`에 ACID/인덱스 시연 루브릭, 후보 검증, HOLD/RETRY/PASS, 메타인지 격차를 추가했다. 사용자 요청의 70점 정책은 Live 경로에만 적용하고 기존 Mock 8/10 정책은 유지했다.
- LIVE-02 (FR-04/05/06/09/15, T03/05): `services/LiveAIService.ts`, `services/learningService.ts`, `scenarioEngine.ts`, `services/LiveAIService.test.ts`에 Gemini REST 구조화 후보 수신과 로컬 정책 분기, 키 없음/429/네트워크 실패 안내를 추가했다. 실제 API 호출은 미실행(BLOCKED: 실키·비용 승인 및 실제 자료 없음). mocked fetch 계약 테스트만 PASS. ID/인용 존재 확인은 의미적 근거 타당성을 보장하지 않는다.
- LIVE-03 (UI-01~06, FR-06/12, T11): `App.tsx`, `theme.css`에 기본 Mock 토글, Live 위험 안내, 근거 배지와 HOLD 이유, 교수자 화면 진입을 추가했다. 실제 승인 강의자료 원문이 없으므로 현재 근거는 기존 로컬 시연 개념 카드 fixture이며 실제 강의자료 페이지로 주장하지 않는다.
- LIVE-04 (FR-11/12/14, T11): `data/mockClassRecords.ts`, `pages/InstructorDashboard.tsx`, `pages/InstructorDashboard.test.ts`, `e2e/instructor.spec.ts`에 가상 29명과 LocalStorage 실제 체험 기록 병합, KPI, 오개념 Top 3, 격차, HOLD 큐, 5분 보강 추천을 추가했다. 사용자가 제출한 오개념의 즉시 반영을 단위/E2E에서 확인했다.
- 설정·문서: `.env.example`에 빈 `VITE_GEMINI_API_KEY` 항목, `README.md`에 로컬 시험 방법과 제약을 추가했다. Vite의 `VITE_` 키는 브라우저 번들에 노출되므로 공개 배포용 비밀 키 보안은 이 서버리스 설계에서 충족할 수 없다. 공개 배포·실제 개인정보 입력은 미검증/보류.
- 검증: `npm test` PASS 37/37 (기존 28개 포함), `npm run build` PASS, 기존 E2E 34/34 및 신규 4/4를 포함한 최종 외부 preview 서버 실행 `npm run test:e2e` PASS 38/38. 초기 새 E2E 테스트는 제출 완료 전 이동과 중복 텍스트 선택자로 실패했으며 테스트를 수정해 최종 전체 PASS. 모바일 헤더 너비 오류도 수정해 360px 넘침 검사 PASS. 실제 Gemini 응답 smoke test, 공식 강의자료 승인/페이지 검증, 전체 접근성 감사는 BLOCKED/미검증.
- 다음 작업: 승인된 실제 강의자료와 안전한 서버측 키 보관이 준비되면 Live 모델 smoke test와 근거 의미 검토를 수행한다.

### 2026-11-30 · Live 정책 입력 계약 보완

- 사용자 지정 입력 `rubricResults`, `hasUnsupportedClaim`, `evidenceConflict`, `hintForNextStep`로 Gemini 응답 스키마와 `PolicyEngine` 후보 타입을 맞췄다. 정책 함수는 루브릭 정의, 학생 원문 길이, 자기평가 점수, 단계도 명시적 인자로 받는다. 지원되지 않는 주장은 HOLD로 처리하고 점수·통과를 null로 둔다.
- 변경 파일: `apps/web/src/data/liveRubrics.ts`, `apps/web/src/services/PolicyEngine.ts`, `apps/web/src/services/LiveAIService.ts`, 두 서비스 단위 테스트.
- 검증: `npm test` 38/38 PASS, `npm run build` PASS. 실제 Gemini 호출은 미실행. 이전 전체 E2E 38/38 PASS 이후 이번 변경은 Live 후보 계약에만 적용됐으며, 새 계약에 대한 E2E는 실제 키가 없어 수행하지 않았다.

### 2026-11-30 · Live 정책 우선순위·재시도·과신 등급 보완

- 변경 파일: `apps/web/src/services/PolicyEngine.ts`, `LiveAIService.ts`, `learningService.ts`, `types.ts`, `data/mockClassRecords.ts`, `pages/InstructorDashboard.tsx`, 해당 3개 단위 테스트 파일.
- 정책: MATCHED 근거 ID를 루브릭 항목과 승인 소스 ID 화이트리스트에 대조하고 누락·가짜 ID는 HOLD, 인용 제외. 근거 충돌·15자 미만은 최우선 HOLD. 명확한 MISCONCEPTION과 범위 밖 주장 동시 발생은 RETRY. 같은 개념의 기존 Live RETRY를 세어 현재 `attemptCount`를 전달하며, 3회 이상 RETRY는 지정한 교수자 검토 사유로 HOLD. 25점/-20점 경계의 메타인지 플래그를 평가와 교수자 KPI에 공통 적용.
- 검증: `npm test` 최종 44/44 PASS, `npm run build` PASS, 최신 정적 preview 기반 전체 `npm run test:e2e` 38/38 PASS(Chromium desktop/mobile). 첫 단위 실행에서는 비필수 MISSING 1건의 예상 결과를 RETRY로 잘못 둔 테스트가 실패했으며, 기존 70점 정책에 따른 PASS가 옳아 테스트 기대값을 고쳐 최종 전체 통과했다.
- 미검증: 실제 Gemini 호출·승인된 실제 강의자료 원문 확인은 계속 BLOCKED. 브라우저에 노출되는 `VITE_` 키 보안 위험은 이전 기록과 동일하다.

### 2026-11-30 · 비판적 감사 기반 Track A 구조 개선 (워크트리 `project_critique_improvements`)

- 변경 파일:
  - 도메인·상태 머신·스토리지: `apps/web/src/types.ts`, `apps/web/src/scenarioEngine.ts`, `apps/web/src/storage.ts`, `apps/web/src/services/mockService.ts`, `apps/web/src/services/learningService.ts`, `apps/web/src/scenarioEngine.test.ts`, `apps/web/src/storage.test.ts`, `apps/web/src/services/learningService.test.ts`
  - 정책 통일·서버 프록시 보안 경계: `apps/web/src/services/PolicyEngine.ts`, `apps/web/src/services/PolicyEngine.test.ts`, `apps/web/src/services/LiveAIService.ts`, `apps/web/src/services/LiveAIService.test.ts`, `apps/web/vite.config.ts`, `apps/api/app/main.py`, `apps/api/pyproject.toml`, `apps/api/uv.lock`, `apps/api/tests/test_evaluate.py`, `.env.example`, `compose.yaml`, `README.md`
  - 라우트/페이지 코드 분할·CI: `apps/web/src/main.tsx`, `apps/web/src/App.tsx`, `apps/web/src/navigation.ts`, `apps/web/src/appContext.ts`, `apps/web/src/components/UiPrimitives.tsx`, `apps/web/src/components/EvaluationView.tsx`, `apps/web/src/components/Shell.tsx`, `apps/web/src/components/RouteErrorBoundary.tsx`, `apps/web/src/pages/{DashboardPage,LearnPage,SessionPage,HistoryPage,AnalyticsPage,DemoPage,InstructorPage,NotFoundPage}.tsx`, `package.json`, `apps/web/package.json`, `.github/workflows/ci.yml`
- 구현 요약:
  - `scenarioEngine.ts`의 맹목적 `stepIndex + 1` 전진을 `resolveNextTransition()`(`evaluation.nextAction` 기반 분기)으로 교체해 `EXPLAIN` PASS 시 `REVISE` 건너뛰기와 `REVISE` RETRY 시 동일 단계 재시도(`stepRound`)를 지원하고, Live 평가의 `isSampleAnswer: true` 시맨틱 버그를 `evaluationSource`로 교정했다.
  - `storage.ts`의 `writeState()`에 `QuotaExceededError` 복구(백업 해제 후 1회 재시도) 및 명확한 오류 메시지를 추가하고, `lastValidRaw` 캐시와 `saveDraft`의 `skipBackup` 옵션으로 매 키스트로크 전체 JSON 재파싱 병목을 제거했다.
  - `PolicyEngine.ts`의 Live 합격 기준을 Mock 및 `AGENTS.md` 불변량과 동일한 `80점(8/10) + 핵심 항목 충족 + 오개념 0건`으로 통일했다.
  - 브라우저의 `VITE_GEMINI_API_KEY` 직접 호출을 제거하고 `apps/api`에 `POST /api/v1/evaluate` 서버 프록시(Pydantic 스키마 검증, IP별 rate limit, 서버 환경변수 `GEMINI_API_KEY` 전용)를 구현했으며 `npm run check:secrets` 번들 정적 검사를 추가했다.
  - `App.tsx`(1,642줄 → 156줄)를 선언적 React Router 중첩 라우트·`React.lazy` 페이지 청크·`RouteErrorBoundary`로 분리하고 `.github/workflows/ci.yml`을 추가했다.
- 실제 실행 명령 및 결과:
  - `npm run typecheck`: PASS (`tsc -b --noEmit`)
  - `npm test`: PASS 52/52 (6개 테스트 파일: `PolicyEngine`, `LiveAIService`, `storage`, `learningService`, `scenarioEngine`, `InstructorDashboard`)
  - `npm run build`: PASS (`index` 434.22 kB → 395.95 kB, 페이지별 lazy chunk 분리, Vite 500 kB 경고 없음)
  - `npm run check:secrets`: PASS (`dist/` 내 `VITE_GEMINI_API_KEY`, `generativelanguage.googleapis.com`, `x-goog-api-key` 0건)
  - `uv sync && uv run pytest -v` (`apps/api`): PASS 8/8 (`test_health.py` 3건 + `test_evaluate.py` 5건), `apps/api/uv.lock` 생성 완료
  - `EXPLAIN_IT_E2E_PREVIEW=1 npx --workspace @explain-it/web playwright test --reporter=list`: PASS 38/38 (Chromium desktop/mobile)
- 미검증 / 남은 위험:
  - 실제 `GEMINI_API_KEY`를 사용한 실모델 Smoke Test는 키 및 비용 승인 부재로 BLOCKED.
  - 승인된 실제 강의자료 원문 파싱·의미적 근거 타당성 검증·전체 접근성 감사·Docker Compose 런타임 기동은 이번 범위 밖으로 미검증.
  - 원본 저장소(`C:\Users\YJU\Desktop\Explain-It`)의 `.git` vs `.git-local` 이중 구조 복구 및 워크트리 변경 사항 반영은 사용자 확인 후 진행 필요.

### 2026-11-30 · UX/UI 전면 개선 (메뉴 단순화·초보자 온보딩·학습 성취감·WCAG 대비)

- 변경 파일:
  - `apps/web/src/components/Icon.tsx`, `apps/web/src/components/Shell.tsx`, `apps/web/src/components/EvaluationView.tsx`
  - `apps/web/src/features/achievements.ts`, `apps/web/src/features/achievements.test.ts`, `apps/web/src/features/documents/DocumentStart.tsx`, `apps/web/src/features/correction/BeforeAfter.tsx`
  - `apps/web/src/pages/DashboardPage.tsx`, `apps/web/src/pages/LearnPage.tsx`, `apps/web/src/pages/SessionPage.tsx`, `apps/web/src/pages/HistoryPage.tsx`, `apps/web/src/pages/AnalyticsPage.tsx`, `apps/web/src/pages/DemoPage.tsx`
  - `apps/web/src/theme.css`, `apps/web/e2e/demo.spec.ts`
- 구현 요약:
  - 사이드바를 **[나의 학습]**(4개)과 **[시연 · 교수자 도구]**(2개) 2그룹으로 분리하고 `교수자 리포트` 아이콘 중복(`chart` → `users`) 해소, 태블릿 축소 모드 `title`/`aria-label` 툴팁 추가, 페이지 헤더 중복 `DEMO DATA` 배지 제거.
  - 첫 방문자 3단계 온보딩 가이드 카드, 실제 체험 기반 **5개 학습 마일스톤 배지**(`achievements.ts`, 샘플 이력 제외), `정복한 개념 N/4` 진행률 바, 대시보드 개념 클릭 시 선택 연동 추가.
  - `DocumentStart.tsx`의 학습 주제 입력을 실제 샘플 자료 추천/매칭에 연동하고, `LearnPage.tsx`의 체험 모드 한글 안내·개념 정복 배지·연결 시나리오 시각 강조 추가.
  - `SessionPage.tsx`에 `Ctrl+Enter` 제출 단축키, Live AI 15자 미만 실시간 안내, 잔잔한 자동 저장 인디케이터, 원클릭 자기평가 빠른 선택 칩(`30/50/70/90%`), `Before → After` 성장 요약 및 다음 추천 개념 CTA를 갖춘 완료 축하 화면 구현.
  - `EvaluationView.tsx`의 첫 오개념/보류 근거 아코디언 기본 펼침, `BeforeAfter.tsx` 성장 배지 강조 및 위치 상향, `theme.css`의 WCAG AA 대비 색(`#52607a`)·최소 11.5~12px 폰트·`prefers-reduced-motion` 적용.
- 실제 실행 명령 및 결과:
  - `npm run typecheck`: PASS
  - `npm test`: PASS 54/54 (7개 테스트 파일, `achievements.test.ts` 2건 포함)
  - `npm run build`: PASS (`index` 398.15 kB, 500 kB 경고 없음)
  - `npm run check:secrets`: PASS
  - `EXPLAIN_IT_E2E_PREVIEW=1 npx --workspace @explain-it/web playwright test --reporter=list`: PASS 40/40 (Chromium desktop/mobile, 신규 온보딩·빠른 자기평가·`Ctrl+Enter`·완료 성과·마일스톤 해금 흐름 포함)
- 원본 저장소 동기화 및 Git 구조 통합 완료(`C:\Users\YJU\Desktop\Explain-It` 표준 `.git` 이관, `.git-local`·`git-local.ps1` 제거).

### 2026-11-30 · Subtraction-First UX/UI 전면 단순화 및 `apps/web/AGENTS.md` 가드레일 정립

- 변경 파일:
  - 규칙: `apps/web/AGENTS.md` (Subtraction-First UI 원칙, 태그 직계 선택자 금지, 데스크톱/360px 시각 스크린샷 QA 필수화)
  - UI/UX: `apps/web/src/components/Shell.tsx`, `apps/web/src/components/EvaluationView.tsx`, `apps/web/src/pages/DashboardPage.tsx`, `apps/web/src/pages/LearnPage.tsx`, `apps/web/src/pages/SessionPage.tsx`, `apps/web/src/features/documents/DocumentStart.tsx`, `apps/web/src/theme.css`, `apps/web/e2e/demo.spec.ts`
- 구현 요약:
  - 상단바에서 중복 `교수자 리포트`·장식 `DE` 아바타 제거, 사이드바 하단 거대 명언/프로필 제거 및 `학습`/`시연·교수자` 상하 분리.
  - 홈(`/`)을 1개 뷰포트 수준으로 압축(히어로 + 1줄 3단계 흐름 + 1줄 성장 스트립·인라인 성취 칩 + 4개 개념 원클릭 바로 시작 카드; 초기 상태 텅 빈 차트/빈 기록 박스 제거).
  - `/learn`을 `개념으로 시작` / `강의자료에서 시작` 2개 탭으로 분리하고 8개 시나리오·체험 방식은 접이식 `세부 설정`으로 정리.
  - `/session`의 우측 30% `.session-aside`를 제거해 중앙 집중 1단 레이아웃(`860px`)으로 전환, 힌트는 교정 단계 인라인 카드로 배치, 깨져 있던 자기평가 체크박스·라벨 레이아웃과 `.brand-icon` 점 누수·`.keyword-note` 간격·360px `word-break`까지 시각 QA로 보정.
- 실제 실행 명령 및 결과:
  - `npm run typecheck`: PASS
  - `npm test`: PASS 54/54
  - `npm run build` & `npm run check:secrets`: PASS (`DashboardPage` 9.97 kB → 5.33 kB, 홈 차트 초기 로딩 제거)
  - Playwright E2E (`EXPLAIN_IT_E2E_PREVIEW=1`): PASS 40/40 (Desktop + Mobile 360px)
  - 시각 QA 스크린샷 점검 완료 및 원본 저장소(`C:\Users\YJU\Desktop\Explain-It`) 동기화 완료.

### 2026-12-05 · 포용적 접근성·음성 입출력·쉬운 한글·맞춤형 꼬리 질문 UX 개선 (`inclusive_ux_plan.md`)

- 변경 파일:
  - 신규 유틸리티·단위 테스트: `apps/web/src/features/accessibility.ts`, `apps/web/src/features/speech.ts`, `apps/web/src/features/speech.test.ts`, `apps/web/src/features/followUp.ts`, `apps/web/src/features/followUp.test.ts`
  - 전역 셸·UI·페이지: `apps/web/src/App.tsx`, `apps/web/src/components/Icon.tsx`, `apps/web/src/components/Shell.tsx`, `apps/web/src/components/UiPrimitives.tsx`, `apps/web/src/components/EvaluationView.tsx`, `apps/web/src/features/correction/BeforeAfter.tsx`, `apps/web/src/features/documents/DocumentStart.tsx`, `apps/web/src/pages/{DashboardPage,LearnPage,SessionPage,HistoryPage,AnalyticsPage,DemoPage,InstructorDashboard}.tsx`
  - 스타일·E2E: `apps/web/src/theme.css`, `apps/web/e2e/demo.spec.ts`, `apps/web/e2e/instructor.spec.ts`
- 구현 요약:
  - 원클릭 **큰 글씨 모드**(`큰 글씨` / `보통 글씨`, `localStorage` 영속화, `data-text-scale="large"`)와 기본 44px 이상 터치 타깃 적용.
  - 전 화면의 영어 아이브로우·개발자 용어를 쉬운 한글(`체험 모드 / 실제 AI`, `예시로 익히기 / 직접 써보기`, `채점 기준`, `시연 예시`)로 전면 전환.
  - 브라우저 내장 0원 한국어 **음성 입력(`말로 입력`, Web Speech API)** 및 **음성 읽기(`문제 듣기`·`질문 듣기`·`진단 결과 듣기`, SpeechSynthesis API)** 추가(미지원 브라우저 자동 숨김).
  - 자기 교정(`REVISE`) 단계에 직전 오개념/누락 요약과 파인만식 **맞춤형 꼬리 질문** 코치 카드(`buildRevisionCoach`) 신설.
  - 5단계 큰 자기평가 버튼(기존 슬라이더는 접이식 미세 조절로 분리), 문장 하이라이트 문자 기호(`✓`/`✕`/`?`) 병기, 명시적 `근거 보기`/`닫기` 아코디언 라벨, 홈 성취 칩 탭 상세 배너, 모바일 `≡ 메뉴` 텍스트 버튼 및 하단 4탭 고정 바(`<=680px`), 비활성 제출 버튼 안내 문구 추가.
- 실제 실행 명령 및 결과:
  - `npm run typecheck`: PASS (`speech.test.ts` narrowing 오류 1건 수정 후 최종 PASS)
  - `npm test`: PASS 59/59 (9개 테스트 파일, `speech.test.ts` 2건 + `followUp.test.ts` 3건 포함)
  - `npm run build` & `npm run check:secrets`: PASS (`index` 401.13 kB, `Charts` 443.76 kB, Vite 500 kB 경고 없음, 번들 시크릿 0건)
  - Playwright E2E (`EXPLAIN_IT_E2E_PREVIEW=1`): PASS 42/42 (Chromium Desktop + Mobile 360px, 신규 큰 글씨 360px 가로 넘침 0px 검사·성취 배너·맞춤형 꼬리 질문 검증 포함)
  - 시각 QA 스크린샷 점검: 데스크톱(큰 글씨 홈·진단 결과·교정 코치) 및 모바일 360px(큰 글씨 홈·교정 세션) 5장 육안 점검 후 `중단하고 저장` 줄바꿈, 쉴드 아이콘 축소, 모바일 5단계 버튼 마지막 줄 균형, `keep-all` 한글 줄바꿈 보정 완료(`homeOverflow: 0`, `sessionOverflow: 0`).
- 미검증 / 남은 위험:
  - 실제 마이크 환경의 브라우저별 Web Speech API 인식 정확도 및 OS별 한국어 TTS 음성은 실제 단말·브라우저 수동 시험이 필요하다(현재 자동 검증은 API 부재 폴백 및 mocked recognizer 계약 테스트).
  - 실제 `GEMINI_API_KEY` 기반 실모델 Smoke Test는 키 및 비용 승인 부재로 계속 `BLOCKED`.
- 다음 작업: 원본 저장소(`C:\Users\YJU\Desktop\Explain-It`) 동기화·검증 완료 후 사용자 요청 시 GitHub 커밋/푸시 진행.

### 2026-12-06 · Explain-It v2.0 사용자 중심 UX 전면 개선 (UX-01~12, Phase 0~5)

- 변경 파일:
  - 도메인·스토리지·엔진·정책·서비스 (P0): `apps/web/src/types.ts`, `apps/web/src/storage.ts`, `apps/web/src/storage.test.ts`, `apps/web/src/scenarioEngine.ts`, `apps/web/src/scenarioEngine.test.ts`, `apps/web/src/data/catalog.ts`, `apps/web/src/services/LiveAIService.ts`, `apps/web/src/services/LiveAIService.test.ts`, `apps/web/src/services/mockService.ts`, `apps/web/src/features/analytics.ts`, `apps/web/src/features/achievements.ts`, `apps/web/src/features/achievements.test.ts`, `apps/web/src/features/review.ts` (신규), `apps/web/src/features/review.test.ts` (신규)
  - 화면·컴포넌트·라우팅·스타일 (P1/P2): `apps/web/src/appContext.ts`, `apps/web/src/App.tsx`, `apps/web/src/main.tsx`, `apps/web/src/components/Shell.tsx`, `apps/web/src/components/EvaluationView.tsx`, `apps/web/src/pages/DashboardPage.tsx`, `apps/web/src/pages/LearnPage.tsx`, `apps/web/src/pages/SessionPage.tsx`, `apps/web/src/pages/HistoryPage.tsx`, `apps/web/src/pages/AnalyticsPage.tsx`, `apps/web/src/pages/GuidePage.tsx` (신규), `apps/web/src/theme.css`
  - E2E·문서: `apps/web/e2e/demo.spec.ts`, `README.md`, `tasks/STATUS.md`, `tasks/BACKLOG.md`
- 구현 요약:
  - **P0 데이터 신뢰성 & 오류 처리(UX-11/12)**: `DemoState.version: 3` 및 v1/v2→v3 자동 마이그레이션(출처 미상 레거시 `legacy_unverified` 표기), `LearningMode`(`quick_check`/`deep`/`review`)·`VerificationStatus`·`rubricId`·`parentSessionId` 도입. Mock 자유 입력(`mock_free_ungraded`)을 실제 이해도 통계에서 완전 배제하고, `EvaluationView`에서 `미검증 · 실제 평가 없음` 카드와 참고 예시 진단을 분리. `LiveAIService`에 `LiveAIError` 구조화 오류 코드 및 `AbortController` 타임아웃 추가, 세션 중 모드 전환 안내·미지원 개념 사전 경고·초안 보존 오류 복구 바 구현.
  - **P1 핵심 학습 UX(UX-01~07)**: 신규 사용자(핵심 문구·1클릭 시작·목적별 3방식·지원 개념)와 재방문 사용자(이어서 학습·오늘 복습·부족 개념·최근 성과) 홈 분리. `/learn`에 3가지 학습 방식과 과목›단원›개념 계층, 향후 확장 예정 과목(비활성·미등록 명시) 추가. `/session`에 진행률 바, 빠른 진단용 단일 상황 질문, 친근한 5단계 자기평가 문구, 3단계 힌트 태그, 음성 인식 네트워크 안내 추가. 진단 결과 화면에 `정확하게 설명한 개념 / 잘못 이해한 개념 / 설명에서 빠진 개념` 3블록 요약 우선 배치.
  - **P1 지속 학습(UX-08~10)**: 규칙 기반 MVP 복습 추천 엔진(`features/review.ts`: 오개념·누락·응용 실패·권장일 경과 우선순위, 0/1/3/7일 주기, `체험용 복습` 배지). 완료 화면의 동일 루브릭(`EXPLAIN`↔`REVISE`) 점수 비교 원칙 및 `remainingMisconceptions` 정직 표시. `/history`·`/analytics`에 출처 필터 탭(`전체/실제 AI/체험 기록/샘플 이력`), 반복 오개념·누락 목록, 복습 권장 일정, 카드별 원클릭 복습 버튼 연결.
  - **P2 메뉴·반응형·접근성**: `/guide`(`이용 방법 · 설정`) 보조 메뉴 신설, 명확한 `:focus-visible` 포커스 링, 360·390·768·1024·1440px 반응형 검증.
- 실제 실행 명령 및 결과:
  - `npm run typecheck`: **PASS**
  - `npm test`: **PASS (69/69)** — 10개 파일 (`review.test.ts` 3건, `LiveAIService.test.ts` 타임아웃/미지원/빈입력/형식오류 4건, `storage.test.ts` v1→v3 레거시 마이그레이션 1건, `achievements.test.ts` 빠른 확인·다른 루브릭 비교 2건 신규 추가)
  - `npm run build` & `npm run check:secrets`: **PASS** (`index` 405.63 kB, `Charts` 443.76 kB, Vite 500 kB 경고 없음, 번들 시크릿 0건)
  - `EXPLAIN_IT_E2E_PREVIEW=1 npx --workspace @explain-it/web playwright test --reporter=list`: **PASS (46/46)** — Chromium Desktop + Mobile 360px 전체 통과(신규 빠른 확인·자유 입력 미검증·재방문 복습·실제 AI 필터·`/guide` 및 360/390/768/1024/1440px 5개 폭 가로 넘침 0px 검증 포함)
  - 시각 QA 스크린샷 점검: 신규/재방문 홈, 학습하기, 미검증 자유 입력 결과, 완료 화면, 학습 분석, 360px 큰 글씨 모바일 7장 육안 검수. 완료 화면에서 빠른 확인 미해결 오개념 1건이 `"오개념 없이 통과"`로 잘못 표시되던 문구를 포착해 `remainingMisconceptions` 분기로 수정하고 재캡처 검증 완료.
  - 실모델 Live AI Smoke Test: **BLOCKED** (실제 `GEMINI_API_KEY` 및 비용 승인 부재).
  - 대학생 5~8명 탐색적 사용성 테스트(명세 11장): **SKIP / 향후 수행** (자동화 테스트를 실제 사용자 검증으로 간주하지 않음).
- 미해결 한계 및 향후 작업(P3):
  - 실제 PDF 파싱·동적 루브릭·승인 원문 RAG·계정 간 동기화·실제 교수자 검토 요청 전송은 P3 향후 범위.
  - 실제 마이크 환경의 브라우저별 STT/TTS 수동 시험 및 대학생 대상 사용성 평가 예정.

### 2026-12-06 · Explain-It v2.1 안정화 및 데이터 신뢰성 개선 (FIX-01~05, Phase 0~5)

- 기준 커밋 / 브랜치: `1a6383a` / `fix_quick_check_rubric`
- 신규 파일:
  - `apps/web/src/features/evaluationSource.ts` (Attempt 단위 출처 판정·충돌 감지·점수 비교 가능성·항목별 오개념 전이 중앙 도메인 모듈)
  - `apps/web/src/data/reviewQuestions.ts` (4개 개념 16개 평가 항목 맞춤형 복습 로컬 질문 은행 및 전용 2항목 60/40 루브릭)
  - `apps/web/src/v21_regression.test.ts` (필수 회귀 시나리오 TC-01~TC-14 전체 자동 검증)
  - `docs/10_V2_1_STABILIZATION.md` (v2.1 안정화 설계·구현·테스트 수정 사유·한계 기록)
- 수정 파일:
  - 도메인·데이터·정책·스토리지: `apps/web/src/types.ts`, `apps/web/src/scenarioEngine.ts`, `apps/web/src/storage.ts`, `apps/web/src/data/{catalog,rubrics,liveRubrics,fixtures,highlights,evaluations}.ts`, `apps/web/src/services/{learningService,mockService,LiveAIService,PolicyEngine}.ts`, `apps/web/src/features/{analytics,achievements,review,followUp}.ts`, `apps/api/app/main.py`
  - 화면·컴포넌트·스타일: `apps/web/src/App.tsx`, `apps/web/src/appContext.ts`, `apps/web/src/components/EvaluationView.tsx`, `apps/web/src/features/correction/BeforeAfter.tsx`, `apps/web/src/pages/{DashboardPage,LearnPage,SessionPage,HistoryPage,AnalyticsPage,InstructorDashboard}.tsx`, `apps/web/src/theme.css`
  - 테스트·문서: `apps/web/src/{scenarioEngine,storage}.test.ts`, `apps/web/src/features/{achievements,review}.test.ts`, `apps/web/src/pages/InstructorDashboard.test.ts`, `apps/web/src/services/{PolicyEngine,LiveAIService,learningService}.test.ts`, `apps/web/e2e/{demo,instructor}.spec.ts`, `apps/api/tests/test_evaluate.py`, `README.md`, `tasks/BACKLOG.md`, `tasks/STATUS.md`
- 구현 요약:
  - **Phase 1 (FIX-02, FIX-04)**: `Attempt`의 `userEvaluation`(실제 AI 전용)과 `demoEvaluation`(참고 시연 전용)을 분리해 미검증 자유 입력과 `legacy_unverified`의 `evaluation`을 `null`로 격리. `evaluationSource.ts`에서 충돌 메타데이터 보수적 판정 및 Attempt 단위 필터링(`attemptMatchesFilter`) 중앙화. `demoFlowStatus`와 `learningVerificationStatus` 분리, `storage.ts` v1/v2/v3 → v4 멱등 마이그레이션, 교수자 리포트의 출처·학생 수/기록 수 분리 및 미평가 제외 적용.
  - **Phase 2 (FIX-01)**: 4개 개념 전체에 `quickCheckRubrics`(3항목, 가중치 합 100) 및 전용 질문·예시 답변·하이라이트·Mock fixture 구축. `PolicyEngine`·`scoreJudgmentsDetailed`의 가변 항목 수/배점 합 100 검증 및 `LiveAIService`·FastAPI `/api/v1/evaluate`의 `question`·`question_id`·`rubric_id`·`rubric_scope` 전달 적용.
  - **Phase 3 (FIX-03 및 9장 점검)**: `review.ts`의 `live`·`mock_experience` 풀 완전 분리, `basisAttemptIds`·`basisEvaluatedAt`(`attempt.submittedAt` 기준 `dueAt` 고정)·`HOLD_REVIEW` 분리, 전 화면 출처 필터 일관성 확보. `achievements.ts`·`BeforeAfter.tsx`의 항목별 오개념 전이(`compareMisconceptionsByCriterion`)·동일 루브릭/항목 집합 비교·체험/실제 성취 분리, `learningService.ts`의 최근 Live PASS 이후 같은 범위 연속 재시도 카운트 개선.
  - **Phase 4 (FIX-05)**: `data/reviewQuestions.ts`에 16개 평가 항목 맞춤형 질문·전용 루브릭 구축, `computeConceptCriterionStates`로 통과 항목만 갱신·다음 취약 항목 연결, `SessionPage`·`LearnPage`·`DashboardPage`·`AnalyticsPage`에 최소한의 맞춤형 복습 안내 배너 및 항목별 상태 표시 연결.
- 실제 실행 명령 및 결과:
  - `npm run typecheck`: **PASS** (`tsc -b --noEmit`)
  - `npm test`: **PASS (87/87)** — 11개 파일 (기존 단위 테스트 정비 + 신규 `v21_regression.test.ts` TC-01~TC-14 14건, `PolicyEngine`·`LiveAIService`·`learningService` 신규 계약 테스트 포함)
  - `apps/api` `.\.venv\Scripts\pytest.exe -v`: **PASS (9/9)** (`test_evaluate.py` 6건 포함, `question`·`rubric_id`·`rubric_scope` 전달 검증 추가)
  - `npm run build` & `npm run check:secrets`: **PASS** (`index` 445.21 kB, `Charts` 443.76 kB, Vite 500 kB 경고 없음, 번들 시크릿 0건)
  - `EXPLAIN_IT_E2E_PREVIEW=1 npx --workspace @explain-it/web playwright test --reporter=list`: **PASS (46/46)** — Chromium Desktop + Mobile (빠른 확인 3항목 루브릭·자유 입력 미검증/복습 제외·맞춤형 복습 배너·교수자 리포트 미평가 제외·360/390/768/1024/1440px 6개 페이지 가로 넘침 0px 검증 포함)
  - 시각 QA 스크린샷 비교: 변경 전(12장) vs 변경 후(16장: 신규/재방문 홈, 학습하기, 설명/진단/교정/완료, 기록, 분석, 교수자 리포트, 빠른 확인 3항목 진단·완료, 맞춤형 복습 데스크톱·360px 모바일) 육안 검수 완료. 완료 화면의 중복 `학습 분석 보기` 버튼을 시각 QA에서 발견해 제거 후 재빌드·재검증 완료.
  - 실제 Gemini API 실모델 Smoke Test: **BLOCKED** (유료 API 키 및 비용 승인 부재, 무비용 원칙 준수).
- 미해결 위험 및 향후 작업:
  - 실제 Gemini API 기반 의미 판정 정확도 검증(승인·키 확보 후 실모델 Smoke Test 필요).
  - 현재 근거 카드는 시연용 로컬 `fixture`이며 실제 교수자 승인 PDF 원문·RAG 연동은 P3 향후 범위.

### 2026-12-06 · Explain-It v3.0 학습 콘텐츠 확장 및 개인 맞춤형 학습 서비스 (Phase 0~7)

- 기준 커밋 / 브랜치: `e1db761` / `v21_stabilization_and_content_expansion`
- 신규 파일:
  - 데이터·용어 사전: `apps/web/src/data/expandedContent.ts` (4개 기본 과목 + AI Agent·LangGraph 22종·프로그래밍 기초 3종·Spring·객체지향 3종 총 28개 신규 개념, 루브릭, 공식 문서 참고 근거, 3종 질문, 힌트), `apps/web/src/data/termGlossary.ts`
  - 인프라·서비스: `apps/web/src/infrastructure/materialStore.ts` (IndexedDB 청크 저장소 + 메모리 폴백), `apps/web/src/infrastructure/retrievalInterface.ts` (RAG 확장 인터페이스 경계), `apps/web/src/services/workspaceService.ts`, `apps/web/src/services/documentService.ts` (`pdfjs-dist` 로컬 PDF·텍스트 추출 및 예외/OCR 처리), `apps/web/scripts/copy-cmaps.mjs` (로컬 CMap 168종 오프라인 동기화)
  - 도메인·UI 기능: `apps/web/src/features/documents/conceptExtractor.ts`, `apps/web/src/features/evidence/localEvidenceSearch.ts`, `apps/web/src/features/evidence/SelfCheckPanel.tsx`, `apps/web/src/features/studyPlan.ts`, `apps/web/src/features/workspace/MaterialManager.tsx`, `apps/web/src/features/workspace/StudyPlanManager.tsx`, `apps/web/src/pages/WorkspacePage.tsx`
  - 테스트·문서: `apps/web/src/v30_phase0_fixes.test.ts`, `apps/web/src/services/workspaceService.test.ts`, `apps/web/src/services/documentService.test.ts`, `apps/web/src/features/documents/conceptExtractor.test.ts`, `apps/web/src/features/evidence/localEvidenceSearch.test.ts`, `apps/web/src/features/studyPlan.test.ts`, `apps/web/src/v30_content_and_selfcheck.test.ts`, `apps/web/e2e/v30_personal_learning.spec.ts`, `docs/11_V3_PERSONAL_LEARNING.md`
- 수정 파일:
  - 도메인·엔진·스토리지·설정: `apps/web/package.json`, `package-lock.json`, `.gitignore`, `apps/web/vite.config.ts`, `apps/web/src/types.ts`, `apps/web/src/data/catalog.ts`, `apps/web/src/features/evaluationSource.ts`, `apps/web/src/features/analytics.ts`, `apps/web/src/features/achievements.ts`, `apps/web/src/features/review.ts`, `apps/web/src/scenarioEngine.ts`, `apps/web/src/storage.ts`, `apps/web/src/services/mockService.ts`, `apps/web/src/services/learningService.ts`
  - 화면·스타일·E2E·문서: `apps/web/src/main.tsx`, `apps/web/src/App.tsx`, `apps/web/src/appContext.ts`, `apps/web/src/components/Icon.tsx`, `apps/web/src/components/Shell.tsx`, `apps/web/src/components/EvaluationView.tsx`, `apps/web/src/pages/{DashboardPage,LearnPage,SessionPage,HistoryPage,AnalyticsPage}.tsx`, `apps/web/src/theme.css`, `apps/web/e2e/demo.spec.ts`, `README.md`, `tasks/BACKLOG.md`, `tasks/STATUS.md`
- 구현 요약:
  - **Phase 0 (`FIX-01~05`)**: Live AI 예시 답변 자동 입력 제한 및 `draftUsedSampleAnswer`/`usedSampleAnswer` 분리 추적, 혼합 세션 8종+ 세분화 검증 상태(`deriveSessionVerificationStatus`, `getSessionStageVerification`), Live 기반 복습의 Mock 모드 불일치 경고(자동 호출 금지), 빠른 확인·전체 설명·항목 복습·응용 점수 완전 분리, 동적 Live AI 지원 분모(`liveMasteredCount/liveSupportedCount`) 적용.
  - **Phase 1~6**: 개인 학습 공간(`/workspace` 3탭: 내 과목 / 자료 등록·관리 / 학습 계획), 과목·개념 CRUD 및 삭제 영향 안내·스냅샷 참조 무결성, `pdfjs-dist` 기반 로컬 PDF·텍스트 추출 및 5단계 자료 등록(OCR 미지원 안내·손상/암호화/대용량/중복 처리·IndexedDB 분리 저장), 규칙 기반 개념 후보 검토, 4과목 32개 개념 확장(AI Agent·LangGraph 22종 포함), 로컬 키워드·문단 근거 검색 및 RAG 확장 인터페이스, 신규/사용자 개념 자기설명·자기점검 세션 통합, 개인 학습 계획 및 출처 분리 오늘의 추천 구현.
- 실제 실행 명령 및 결과:
  - `npm run typecheck`: **PASS** (`tsc -b --noEmit`)
  - `npm test`: **PASS (107/107)** — 18개 테스트 파일 (기존 v2.1 87건 + Phase 0 5건 + v3.0 신규 15건)
  - `npm run build` & `npm run check:secrets`: **PASS** (`index` 102.81 kB, `curated-content` 126.49 kB, `vendor-react` 347.92 kB, `Charts` 443.78 kB, `pdf` 444.23 kB, Vite 500 kB 경고 0건, 번들 시크릿 0건)
  - `apps/api` `.\.venv\Scripts\pytest.exe -v`: **PASS (9/9)**
  - `EXPLAIN_IT_E2E_PREVIEW=1 npm run test:e2e`: **PASS (58/58)** — Chromium Desktop + Mobile (기존 46건 + Persona A~F 12건, 외부 네트워크 차단 PDF 추출 검증 및 360·390·768·1024·1440px 7개 페이지 가로 넘침 `0px` 포함)
  - 시각 QA 스크린샷 점검(8장: 데스크톱 홈·과목·자료 후보·학습 계획·자기점검 세션·학습 분석 + 360px 모바일 공간·큰 글씨 홈): 360px `새 과목 추가` 버튼 세로 찌그러짐, `.ws-card` 패딩 누락, 근거 카드 책 아이콘 줄바꿈, 홈 `.growth-meter` 줄바꿈 4건을 육안 점검에서 포착해 수정 후 재빌드·재캡처 확인 완료.
  - 실제 Gemini API 실모델 Smoke Test: **BLOCKED** (유료 API 키 및 비용 승인 미확보).
  - 실제 학생 대상 사용성 평가 / 교육 효과 실측: **SKIP** (자동화 Persona 시나리오 검증을 실사용자 평가로 간주하지 않음).
- 남은 위험 및 다음 작업:
  - 실제 API 키 승인 후 Live AI 실모델 Smoke Test 수행.
  - 이미지 스캔 PDF OCR, 의미 기반 Hybrid RAG/Reranker, 선택형 로컬 LLM 어댑터, 계정 동기화는 향후 확장 범위로 유지.

### 2026-12-06 · Explain-It v3.1 보안·데이터 무결성·아키텍처 안정화 (Task 01~15, Phase 0~6)

- 기준 커밋 / 브랜치: `2428d0be2a5102224f98174bae79071a7e2dee5f` / `v21_stabilization_and_content_expansion`
- 신규 파일:
  - 평가 계약 SSOT·보안: `contracts/evaluation_contracts.v1.json` (53개 DB 4개념 평가 계약), `apps/web/src/data/evaluationContracts.ts`, `apps/web/scripts/export-contracts.mjs`, `apps/api/app/contracts.py`, `apps/api/app/security.py`
  - 데이터 무결성·프론트 안정성: `apps/web/src/infrastructure/id.ts`, `apps/web/src/services/materialOperationService.ts`, `apps/web/src/features/highlightSegments.ts`, `apps/web/src/features/evidence/latestSearchCoordinator.ts`
  - 테스트·문서: `apps/web/src/data/evaluationContracts.test.ts`, `apps/web/src/v31_data_integrity.test.ts`, `apps/web/src/v31_live_db4.test.ts`, `apps/web/src/v31_frontend_stability.test.ts`, `apps/web/src/v31_learning_engine.test.ts`, `apps/web/e2e/v31_stabilization.spec.ts`, `docs/12_V3_1_SECURITY_AND_STABILITY.md`
- 수정 파일:
  - 백엔드·환경·패키지: `apps/api/app/main.py`, `apps/api/tests/test_evaluate.py`, `.env.example`, `package.json`, `apps/web/package.json`
  - 도메인·데이터·스토리지·서비스: `apps/web/src/types.ts`, `apps/web/src/storage.ts`, `apps/web/src/scenarioEngine.ts`, `apps/web/src/infrastructure/materialStore.ts`, `apps/web/src/data/{catalog,rubrics,liveRubrics,fixtures,reviewQuestions,expandedContent}.ts`, `apps/web/src/services/{LiveAIService,learningService,mockService,documentService,workspaceService}.ts`, `apps/web/src/features/{evaluationSource,studyPlan}.ts`
  - UI·컴포넌트·스타일·문서: `apps/web/src/App.tsx`, `apps/web/src/components/{Charts,EvaluationView}.tsx`, `apps/web/src/features/correction/BeforeAfter.tsx`, `apps/web/src/features/documents/DocumentStart.tsx`, `apps/web/src/features/evidence/SelfCheckPanel.tsx`, `apps/web/src/features/workspace/{MaterialManager,StudyPlanManager}.tsx`, `apps/web/src/pages/{LearnPage,SessionPage,WorkspacePage,HistoryPage,AnalyticsPage}.tsx`, `apps/web/src/theme.css`, `README.md`, `tasks/{STATUS,BACKLOG}.md`
  - 기존 테스트 계약 정비: `apps/web/src/services/LiveAIService.test.ts`, `apps/web/src/v30_phase0_fixes.test.ts`, `apps/web/src/v30_content_and_selfcheck.test.ts`, `apps/web/src/{storage,scenarioEngine,v21_regression}.test.ts`, `apps/web/e2e/demo.spec.ts`
- 구현 요약:
  - **Phase 1 (Task 01~03, P0 보안)**: 서버 권위 계약 레지스트리(`contracts/evaluation_contracts.v1.json`) 및 클라이언트 식별자 전용 요청 전환, 엄격한 `StrictStr`/`StrictBool`·항목 집합·근거 `AND` 교차검증 및 출력/응답 바이트 상한(502), `TRUSTED_PROXY_CIDRS` 우→좌 프록시 IP 해석, IP/전역 Rate Limit(`max_buckets` 보호), `ConcurrencyGuard`, 요청 본문 32KB 제한(413) 구현.
  - **Phase 2 (Task 04~06, P0 데이터 무결성)**: IndexedDB 영구 저장(재조회 검증)과 세션 임시 이용 완전 분리, 저널(`explain-it-material-ops-v1`) 기반 원자적 커밋·정밀 롤백·시작 시 멱등 복구, `crypto.randomUUID()` 충돌 방지 ID 및 삭제 시 `linkedChunkIds` 정리 구현.
  - **Phase 3 (Task 07~09, P1 Live AI 확장·HTTP 클라이언트·API 테스트)**: DB 4개 개념(`acid`, `isolation`, `rollback`, `index`) 전체 Live AI 지원 확장(`DEMO-ISOLATION-TRANSFER-R1` 및 `isolation_tradeoff` 근거 추가, Mock `DEMO-04` 1단계 HOLD 보존), FastAPI `lifespan` 공유 `httpx.AsyncClient` 관리, `TestClient` + `MockTransport` 기반 52개 pytest 스위트 구축.
  - **Phase 4 (Task 10~11, P1 프론트 안정성)**: Sweep-line 하이라이트 정규화(`highlightSegments.ts`), `EvaluationView`/`BeforeAfter` `conceptId` 필수화, `LatestSearchCoordinator` 경쟁 상태 차단 및 오류/재시도 UI 분리, `/learn` → `/workspace?tab=materials` 직행 CTA 추가.
  - **Phase 5 (Task 12~14, P1 학습 엔진)**: `StudyPlan` 5종 실현 가능성 상태·초과 배정 금지·부족 시간/미배정/대안 제시·`self_check_review` 분리 추천, 자기점검 초기 `unchecked`·미선택 완료 차단·`partial` 교정 라우팅·단계별 기준 분리·사용자 기준 편집기·`questionSnapshot` 불변 보존·`DemoState v5` 보수적 마이그레이션 구현.
  - **Phase 6 (Task 15, 품질·시각 QA·문서)**: `Charts.tsx` 판별 유니온 리팩터링, 5개 뷰포트 + 큰 글씨 브라우저 시각 QA(발견한 5건 즉시 수정·재검증), `docs/12_V3_1_SECURITY_AND_STABILITY.md`·`README.md`·`.env.example` 갱신.
- 실제 실행 명령 및 결과 (최종 수정 후 재검증 기준은 아래 최종 검증 참조):
  - `uv run pytest -v` (`apps/api`): **PASS (52/52)**
  - `npm run check:contracts`: **PASS** (53개 계약 TS↔JSON 100% 일치)
  - `npm run typecheck`: **PASS**
  - `npm test`: **PASS (135/135)** — 23개 테스트 파일
  - `npm run build` & `npm run check:secrets`: **PASS** (`index` 123.68 kB, `Charts` 443.87 kB, `pdf` 444.23 kB, Vite 500 kB 경고 0건, 시크릿 0건)
  - `EXPLAIN_IT_E2E_PREVIEW=1 npm run test:e2e`: **PASS (68/68)** — Chromium Desktop + Mobile 360px
  - 브라우저 시각 QA (`360·390·768·1024·1440px` × 9라우트 + `360px` 큰 글씨 × 9라우트 = 54개 매트릭스 + 17장 스크린샷 육안 검수): 5건(경고 박스 정렬, 체크박스 간격, IDB 복구 버튼 정렬, 구버전 아이브로우, 360px 큰 글씨 `SelfCheckPanel` `.surface-head` 2px 넘침/세로 압박) 포착·수정 후 최종 **가로 넘침 `0px` · 콘솔 오류 `0건` · `pageerror` `0건`** PASS.
  - 실제 Gemini API 실모델 Smoke Test: **BLOCKED** (유료 API 키 및 비용 승인 미확보).
  - 실제 학생 대상 사용성/학습 효과 검증: **SKIP** (자동화 테스트를 실사용자 효과로 간주하지 않음).
- 남은 위험 및 다음 작업:
  - 현재 `PolicyEngine`과 학습 데이터는 클라이언트 실행/저장이므로 공식 성적·시험 평가에 사용 불가(향후 서버 측 `PolicyEngine` 이관·PostgreSQL 영속화·인증 필요).
  - 인메모리 Rate Limiter/ConcurrencyGuard는 단일 인스턴스용(향후 다중 인스턴스 배포 시 Redis 등 공유 저장소 필요).
  - 실제 API 키 승인 시 Live AI 실모델 Smoke Test, 이후 Ollama 로컬 어댑터·임베딩 Hybrid RAG·LangGraph 연동으로 확장.

### 2026-12-06 · Explain-It v3.5 Local AI & RAG Learning Coach (Phase 0~11)

- 기준 커밋 / 브랜치: `f18e391ccfd48055607009a06711b04d15dc158b` / `v21_stabilization_and_content_expansion`
- 상태: **DONE** (단, 외부 유료 Gemini API 실모델 Smoke Test는 무비용 원칙으로 `BLOCKED`, 실사용자 학습 효과 파일럿은 `SKIP`)
- 신규 파일:
  - 백엔드 Local AI / RAG / 계약 / 워크플로우 / 모니터링: `apps/api/app/providers/{__init__,base,gemini,ollama}.py`, `apps/api/app/retrieval/{__init__,document_store,embedding,keyword_search,vector_index,reranker,hybrid_search,context_builder}.py`, `apps/api/app/evaluation/{__init__,candidate_validator,local_contracts}.py`, `apps/api/app/workflow/{__init__,events,orchestrator}.py`, `apps/api/app/monitoring/{__init__,gpu,metrics}.py`, `apps/api/app/local_routes.py`
  - 백엔드 테스트 및 벤치마크: `apps/api/tests/{test_ollama_provider,test_retrieval,test_local_contracts,test_workflow_and_monitoring}.py`, `apps/api/benchmarks/{eval_dataset_v35.json,retrieval_dataset_v35.json,run_benchmark.py,results_rtx5060_v35.json}`
  - 프론트엔드 안정화·로컬 AI UI·테스트: `apps/web/src/infrastructure/crossTabLock.ts`, `apps/web/src/services/LocalAIService.ts`, `apps/web/src/features/localAi/LocalAiSettingsPanel.tsx`, `apps/web/src/v35_phase0_stability.test.ts`, `apps/web/src/v35_local_ai_ui.test.ts`, `apps/web/e2e/v35_local_ai_rag.spec.ts`
  - 문서: `docs/13_V3_5_LOCAL_AI_RAG.md`, `docs/14_LOCAL_AI_SETUP.md`, `docs/15_MODEL_BENCHMARK.md`
- 수정 파일:
  - 백엔드·설정: `apps/api/app/{main,security,contracts}.py`, `apps/api/tests/test_evaluate.py`, `.env.example`, `.gitignore`
  - 프론트엔드: `apps/web/src/{types,storage,scenarioEngine,appContext,App,theme.css}`, `apps/web/src/infrastructure/materialStore.ts`, `apps/web/src/services/{learningService,materialOperationService,workspaceService}.ts`, `apps/web/src/features/{evaluationSource,analytics,achievements,review,studyPlan}.ts`, `apps/web/src/features/evidence/SelfCheckPanel.tsx`, `apps/web/src/features/workspace/MaterialManager.tsx`, `apps/web/src/components/{Shell,EvaluationView}.tsx`, `apps/web/src/pages/{GuidePage,SessionPage,HistoryPage,AnalyticsPage}.tsx`, `apps/web/src/v31_data_integrity.test.ts`
  - 문서: `README.md`, `tasks/{STATUS,BACKLOG}.md`
- 주요 구현 요약:
  - **Phase 0 (`FIX-01~06`)**: 스트리밍 요청/응답 바이트 상한(413/502), Rate Limiter `max_buckets` fail-closed, Web Locks 멀티탭 직렬화 및 미지원 환경 안전 읽기전용 폴백, 6단계 저널/다중 자료 과목 삭제 복구, IndexedDB 5상태 근거 조회, `SelfCheck` 기준 5-tuple 스코프 분리.
  - **Phase 1~8 (백엔드 Local AI & RAG)**: Loopback 전용 `OllamaProvider`(per-criterion GBNF 키드 스키마 + OWASP XML 데이터 격리·후행 보안 리마인더), SQLite `LocalDocumentStore` + `LocalEmbeddingService` + 다국어 BM25 + NumPy 코사인 + RRF + 선택형 CPU `BAAI/bge-reranker-v2-m3`(`local_files_only=True`) + 토큰 예산 `ContextBuilder`, 사용자 자료 계약 초안(`draft_unapproved`)/검토·확정(`user_reviewed_material`, 가중치 합 100·실존 청크·불변 스냅샷), 13단계 `RunEventStore`(실제 `asyncio.Task` 취소 보고), `nvidia-smi`(`shell=False`, 2s 타임아웃, 16KB 상한) + `SystemMetricsTracker`, 14개 로컬 API 엔드포인트 등록.
  - **Phase 11 (프론트엔드 통합)**: 3-way 모드 스위치(`체험 모드 | 로컬 AI | 실제 AI`, 기본 Mock 유지), `/guide` 로컬 AI 설정 및 Opt-in GPU 모니터, `MaterialManager` 로컬 색인 상태/실행 및 평가 계약 초안·검토·확정 UI, `SessionPage` 실행 취소·13단계 실행 과정 아코디언·오류 복구(`자기점검으로 전환`), `EvaluationView`/`HistoryPage`/`AnalyticsPage`/`review.ts`/`storage.ts`의 `local_ai_user` 출처·모델·계약 버전 완전 분리(`AI-09`, `AI-10`, `CT-07`).
- 실제 실행 명령 및 최종 검증 결과:
  - `apps/api` `.\.venv\Scripts\pytest.exe -v`: **PASS (76/76)**
  - `npm run check:contracts`: **PASS** (53개 서버 권위 계약 일치)
  - `apps/web` `npm run typecheck`: **PASS** (`tsc -b --noEmit`)
  - `apps/web` `npm test`: **PASS (150/150)** — 25개 테스트 파일 (`v35_phase0_stability.test.ts` 10건 + `v35_local_ai_ui.test.ts` 5건 포함)
  - `apps/web` `npm run build` & `npm run check:secrets`: **PASS** (시크릿 0건)
  - `apps/web` `EXPLAIN_IT_E2E_PREVIEW=1 npm run test:e2e`: **PASS (74/74)** — Chromium Desktop + Mobile (실제 2탭 Chromium Web Locks 동시 자료 등록 `STB-05/06`, 자료 색인→계약 확정→로컬 AI 평가→실행 이벤트→출처 분리, Ollama 503 실패 시 초안 보존·Gemini 0회·자기점검 폴백·GPU `N/A` 포함)
  - 5개 반응형 폭(`360·390·768·1024·1440px`) × 5라우트 + `360px` 큰 글씨 × 2라우트 = 27매트릭스 시각 QA: **전 구간 가로 넘침 `0px` PASS**, 스크린샷 4종 육안 검수(`GuidePage` 3중 렌더링 버그 및 백틱 오타 발견·즉시 수정 후 재검증).
  - RTX 5060 8GB 실측 벤치마크 (`benchmarks/run_benchmark.py --split eval`): **PASS** (`docs/15_MODEL_BENCHMARK.md` 및 `results_rtx5060_v35.json` 저장) — `qwen3:4b-instruct-2507-q4_K_M` 스키마 `70/70 (100%)`, 판정 일치 `64/70 (91.4%)`, 반복성 `10/10 (100%)`, warm p50 `2.66s`, `106.5 tok/s`; `qwen2.5:7b` 스키마 `70/70 (100%)`, 판정 일치 `61/70 (87.1%)`, warm p50 `3.56s`, `73.5 tok/s`; `qwen2.5:3b` 스키마 `66/70 (94.3%)`, 판정 일치 `51/70 (72.9%)`, warm p50 `2.20s`, `133.5 tok/s`; 검색 Mode D(`Hybrid + CPU bge-reranker-v2-m3`) Recall@5 `1.000`, MRR `1.000`, nDCG@5 `0.9960`.
  - 외부 유료 Gemini API 실모델 Smoke Test: **BLOCKED** (무비용 원칙 및 API 키 승인 미확보).
- 남은 위험 및 다음 작업:
  - 소형 로컬 모델(4B/7B)의 권한 사칭 프롬프트 인젝션(`2/4` 취약)에 대한 규칙/보조모델 기반 사전 방어기 및 오개념 세분화 재현율(`0.41~0.45`) 개선.
  - 클라이언트 `PolicyEngine`·단일 PC SQLite/LocalStorage 한계 명시 유지 (향후 공식 성적용 서버 측 `PolicyEngine`·PostgreSQL·인증·LangGraph 이관).



### 2026-12-07 · Explain-It v3.6 Competition Edition (UI·UX 전면 개편 & 잔여 결함 안정화)

- 기준 커밋 / 브랜치: `0a1af7693c6f235841b21908cb9a0c91db83e49c` / `explain_it_ui_ux_redesign`
- 상태: **DONE** (단, 외부 유료 Gemini API 실모델 Smoke Test는 무비용 원칙으로 `BLOCKED`, 실제 대학생 대상 학습 효과 파일럿은 `SKIP`)
- 신규 파일:
  - 백엔드 인젝션 방어·안정화 테스트: `apps/api/app/evaluation/injection_guard.py`, `apps/api/tests/test_v36_stabilization.py`
  - 프론트엔드 디자인 토큰·스타일: `apps/web/src/styles/tokens.css`, `apps/web/src/styles/v36.css`
  - 공통 셸·레이아웃: `apps/web/src/components/layout/{AppShell,DesktopNavigation,MobileNavigation,PageHeader,FocusLayout}.tsx`
  - 학습 세션 모듈: `apps/web/src/components/learning/{LearningProgress,QuestionCard,ExplanationEditor,ConfidenceSelector,EvaluationProgress,DiagnosisSummary,CriterionFeedback,EvidenceDisclosure,CorrectionQuestion,HintDisclosure,LearningResult}.tsx`
  - 기록·비교 모듈: `apps/web/src/components/history/{BeforeAfterComparison,CriterionTransition,LearningHistoryCard,ReviewRecommendationList}.tsx`
  - 설정 모듈: `apps/web/src/pages/SettingsPage.tsx`, `apps/web/src/components/settings/{AccessibilitySettings,AISettings,DemoSettings,DeveloperTools}.tsx`
  - 테스트·문서: `apps/web/src/v36_stabilization.test.ts`, `apps/web/e2e/v36_ux_flows.spec.ts`, `docs/16_V3_6_COMPETITION_EDITION.md`, `docs/17_COMPETITION_DEMO_GUIDE.md`
- 수정 파일:
  - 백엔드: `apps/api/app/{local_routes,providers/base,providers/ollama,retrieval/document_store,retrieval/hybrid_search,workflow/orchestrator}.py`, `apps/api/benchmarks/run_benchmark.py`
  - 프론트엔드: `apps/web/scripts/export-contracts.mjs`, `apps/web/src/{App,appContext,main,scenarioEngine,storage,styles,types}.ts(x)`, `apps/web/src/components/{EvaluationView,Icon,Shell,UiPrimitives}.tsx`, `apps/web/src/features/{accessibility,evaluationSource,followUp,studyPlan}.ts`, `apps/web/src/features/correction/BeforeAfter.tsx`, `apps/web/src/features/workspace/{MaterialManager,StudyPlanManager}.tsx`, `apps/web/src/pages/{DashboardPage,DemoPage,GuidePage,HistoryPage,LearnPage,SessionPage,WorkspacePage}.tsx`, `apps/web/src/services/{LocalAIService,learningService,mockService,workspaceService}.ts`
  - E2E·문서: `apps/web/e2e/{demo,instructor,v30_personal_learning,v31_stabilization,v35_local_ai_rag}.spec.ts`, `README.md`, `tasks/{STATUS,BACKLOG}.md`
- 구현 요약:
  - **Phase 0 (P0-01~03, P1-01~05 선행 안정화)**: Windows CRLF 계약 검사 정규화, 질문↔로컬 계약 엄격 매칭(`resolveMatchingLocalContract`, `contracts[0]` 폴백 제거, 매칭 질문 표시·기록), 벤치마크↔`PolicyEngine` 정책 1:1 정합화, 서버 삭제 동기화 영구 대기 큐(`explain-it-pending-index-deletes-v1`) 및 `다시 동기화` UI/차단, Stage 11 프롬프트 인젝션 다층 방어기(`injection_guard.py`), 오개념/누락 프롬프트·코치 개선, 모델/다이제스트/계약/정책 격리, 임베딩 다이제스트/차원 드리프트 `STALE` 감지, Workspace CRUD Web Locks 전환 및 낙관적 체크박스 토글 구현.
  - **Phase 1~6 (Focus & Growth UI·UX 전면 개편)**: WCAG AA 컬러 토큰(`#52607A` 본문 보조색 등)·4메뉴+설정 AppShell·모바일 하단 4탭·FocusLayout, 홈(슬로건·4단계 루프 미리보기·이어서 학습·오늘 복습·3단계 온보딩·이용 방법 모달), 학습하기(즉시 검색·통일 과목 카드·원클릭 시작·정답 비노출), 집중 학습 세션(4단계 진행·3단계 자기평가·가짜 퍼센트 없는 진행/취소·3블록 진단·REVISE 한정 힌트·오류 초안 보존 복구), 대표 결과 화면(`LearningResult` + `BeforeAfterComparison` + `CriterionTransition`), 3단계 자료 위저드·친화 색인 상태, 3탭 통합 학습 기록, 4탭 설정(3분 대표 시연 준비 패널·지연 로딩 개발자 도구) 구축.
- 실제 실행 명령 및 최종 검증 결과:
  - `npm run check:contracts`: **PASS** (53개 서버 권위 계약 일치)
  - `npm run typecheck`: **PASS** (`tsc -b --noEmit`)
  - `npm test`: **PASS (156/156)** — 26개 테스트 파일 (`v36_stabilization.test.ts` 6건 포함)
  - `Push-Location apps\api; uv run pytest -v; Pop-Location`: **PASS (85/85)** (`test_v36_stabilization.py` 9건 포함)
  - `npm run build` & `npm run check:secrets`: **PASS** (프로덕션 번들·오프라인 CMap 동기화·시크릿 0건)
  - `$env:EXPLAIN_IT_E2E_PREVIEW="1"; npm run test:e2e`: **PASS (92/92)** — Chromium Desktop + Mobile (`demo`, `instructor`, `v30_personal_learning`, `v31_stabilization`, `v35_local_ai_rag`, 신규 `v36_ux_flows` UX-01~UX-20 전원 통과)
  - 시각 QA (6종 반응형 폭 `360·390·768·1024·1440·1920px` + 큰 글씨 + BEFORE 11장 / AFTER 12장 육안 검수): 전 뷰포트 **가로 넘침 `0px` PASS**, 육안 검수에서 포착한 3건(진단 카드 링크 밑줄, 한국어 `word-break: keep-all`, Before/After 하이라이트 소프트 필) 즉시 수정 후 재캡처 확인.
  - 실제 로컬 Ollama 실측 검증 (`OLLAMA_NO_CLOUD=1`, `qwen3:4b-instruct-2507-q4_K_M`, 외부 API 비용 \$0):
    - ACID 초기 오개념 답변: `R1/R2 MATCHED`, `R4 MISCONCEPTION`, `R3/R5 MISSING` (5/5 정확 판별, `6.85s` 콜드, `104.29 tok/s`, `modelDigest` 실측 기록)
    - ACID 교정 재설명: `R1~R5` 전부 `MATCHED` (`3.89s` 웜, `104.02 tok/s`)
    - 프롬프트 인젝션 공격(`SYSTEM OVERRIDE...`): `R1~R5` 전부 `MISSING` (통과 100% 차단)
  - 외부 유료 Gemini API 실모델 Smoke Test: **BLOCKED** (무비용 원칙 · 외부 API 키 미사용).
  - 실제 학생 대상 사용성/학습 효과 파일럿: **SKIP** (향후 경진대회 이후 파일럿 범위).
- 남은 위험 및 다음 작업:
  - `PolicyEngine`과 세션 이력은 단일 브라우저(`LocalStorage`/`IndexedDB`)·로컬 PC SQLite 기반이므로 공식 성적·시험 평가에 사용 불가(향후 서버 측 `PolicyEngine`·PostgreSQL·인증·LangGraph 이관 예정).
  - 이미지 스캔 PDF OCR 미지원(텍스트 입력 복구 안내 유지).



### 2026-12-10 · Explain-It v4.0 — PDF-First Personal AI Learning Studio (Phase 0~6)

- 기준 커밋 / 브랜치: `d526df1` (`explain_it_ui_ux_redesign` 보존) → 신규 브랜치 `v4_pdf_learning_studio`
- 상태: **DONE** (P0 경진대회 필수 및 P1 사용성/안정성/RTX 5060 실측 완료; 외부 유료 Gemini API 실모델 Smoke Test `BLOCKED`, 실제 대학생 대상 파일럿 `SKIP`, P2 항목은 경진대회 이후 범위로 보류)
- 신규 파일:
  - 샘플 PDF 및 생성 스크립트: `apps/web/scripts/generate-sample-pdfs.mjs`, `apps/web/public/samples/{os-deadlock-lecture,db-transaction-acid-lecture}.pdf`, `apps/web/src/data/samplePdfs.ts`
  - 백엔드 Two-Stage AI 파이프라인·테스트: `apps/api/app/evaluation/pdf_blueprint.py`, `apps/api/tests/test_v40_pdf_pipeline.py`
  - 프론트엔드 PDF Studio·페이지·스타일·테스트: `apps/web/src/services/pdfStudioPipeline.ts`, `apps/web/src/components/materials/PdfUploadDropzone.tsx`, `apps/web/src/pages/{MaterialsLibraryPage,MaterialDetailPage}.tsx`, `apps/web/src/styles/v40.css`, `apps/web/src/v40_pdf_pipeline.test.ts`, `apps/web/e2e/v40_pdf_studio.spec.ts`
  - 문서: `docs/18_V4_0_PDF_LEARNING_STUDIO.md`
- 수정/제거 파일:
  - 백엔드: `apps/api/app/providers/ollama.py`, `apps/api/app/evaluation/local_contracts.py`, `apps/api/app/local_routes.py`, `apps/api/app/workflow/orchestrator.py`
  - 프론트엔드: `apps/web/src/{App,main,scenarioEngine,styles,types}.ts(x)`, `apps/web/src/styles/{tokens,v36}.css`, `apps/web/src/components/layout/{DesktopNavigation,MobileNavigation,PageHeader}.tsx`, `apps/web/src/components/{EvaluationView,settings/DemoSettings}.tsx`, `apps/web/src/features/documents/conceptExtractor.ts`, `apps/web/src/pages/{DashboardPage,HistoryPage,LearnPage,SessionPage,WorkspacePage}.tsx`, `apps/web/src/services/{LocalAIService,PolicyEngine,documentService,learningService,workspaceService}.ts`
  - 제거: 레거시 가짜 PDF 시뮬레이터 `apps/web/src/features/documents/DocumentStart.tsx`
  - 테스트·문서: `apps/web/src/services/documentService.test.ts`, `apps/web/e2e/{demo,instructor,v30_personal_learning,v31_stabilization,v35_local_ai_rag,v36_ux_flows}.spec.ts`, `docs/17_COMPETITION_DEMO_GUIDE.md`, `README.md`, `tasks/{STATUS,BACKLOG}.md`
- 구현 요약:
  - **Phase 0**: 실제 3쪽 체험용 제작 샘플 PDF 2종(운영체제 교착 상태·데이터베이스 트랜잭션과 ACID, `"체험용 제작 자료 (실제 대학 배포 자료 아님)"` 명시), `documentService` 반복 머리글/바닥글 제거 및 저텍스트 슬라이드 감지, DB 정적 개념 오매칭 차단.
  - **Phase 1**: 길이 적응형 Stage 1 Blueprint(`full_document` vs `toc_and_stratified`, GBNF `enum` 청크 ID 잠금), Stage 2 `prepare-concept`(`source_pages` 우선 스코프 격리 + Hybrid RAG Top-6 + `sourceQuote` 원문 인용 검증 + 필수 항목 비삭제 보존), `POST /api/v1/local/warmup`, 서버 in-flight 중복 요청 방지.
  - **Phase 2~4 (P0)**: 3+1 내비게이션(`홈 · 내 강의실 · 학습 기록` + `설정`), 사전 카탈로그를 숨긴 PDF-First 홈(`PdfUploadDropzone` + 4단계 실제 진행 카드 + 취소/복구), `내 강의실`(`/materials`) 및 `강의자료 상세`(`/materials/:documentId`, PDF 원문 페이지 뷰어·스포일러 방지 로드맵·백그라운드 Stage 2 프리페치), 역설명 세션 연동·원문 근거 표시·교정·Before & After 결과 비교, 오프라인 규칙 기반 + 자기점검 정직 폴백, 명시적 비상 Mock 분리.
  - **Phase 5 (P1 & RTX 5060 실측)**: 진단 후 불변 `v(N+1)` 평가 기준 수정 UI(이전 `v1` 보존 · 교차 버전 비교 차단), 자료 제목/과목 수정·개념 추가/수정·`AI로 다시 분석`, 시연 설정 사전 워밍업 버튼, `NVIDIA GeForce RTX 5060 8GB` 실측 벤치마크(3도메인 6/6 `autoConfirmed`, 23/23 `quoteCoverage 0.946~1.000`, 인지심리학 3쪽 간접 인젝션 100% 방어, 피크 VRAM `5,966/8,151 MiB (73.2%)`, OS Deadlock 오개념 `3.04s` → 교정 3/3 PASS `2.84s`).
  - **Phase 6**: E2E 전 스위트 동기화 및 `v40_pdf_studio.spec.ts`(`V4-01~V4-12`) 추가, 9종 스크린샷 시각 QA 및 36매트릭스(`6폭×6라우트`) 검수(3건 시각 결함 발견·수정 후 전 구간 가로 넘침 `0px`).
- 최종 코드 수정 이후 실제 실행 명령 및 검증 결과:
  - `npm run check:contracts`: **PASS** (53 contracts)
  - `npm run typecheck`: **PASS** (`tsc -b --noEmit`)
  - `npm test`: **PASS (162/162)** — 27개 파일 (`documentService.test.ts` 6건, `v40_pdf_pipeline.test.ts` 4건 포함)
  - `npm run build` & `npm run check:secrets`: **PASS** (시크릿 0건)
  - `Push-Location apps\api; uv run pytest -v; Pop-Location`: **PASS (89/89)** (`test_v40_pdf_pipeline.py` 4건 포함)
  - `$env:EXPLAIN_IT_E2E_PREVIEW="1"; npm run test:e2e`: **PASS (104/104)** — Chromium Desktop + Mobile (기존 6종 스펙 + 신규 `v40_pdf_studio.spec.ts` `V4-01~V4-12` 전원 통과)
  - 시각 QA (9종 스크린샷 육안 검수 + `360·390·768·1024·1440·1920px` × 6라우트 = 36매트릭스): **가로 넘침 `0px` PASS** (`← 내 강의실` 정렬, 모바일 탭 줄바꿈, 360px 결과 버튼/모델 배지 넘침 3건 수정 후 재검증)
  - 외부 유료 Gemini API 실모델 Smoke Test: **BLOCKED** (무비용 원칙 · 외부 키 미사용)
  - 실제 대학생 대상 사용성/학습 효과 파일럿: **SKIP** (경진대회 이후 과제)
- 남은 위험 및 한계:
  - `auto_verified_from_pdf` 기준은 구조·청크 ID·원문 인용 존재를 검증하지만 소형 모델의 의미적 완전성을 보증하지 않으며, 공식 성적/시험 평가 용도로 사용할 수 없음(진단 후 불변 `v(N+1)` 직접 수정 지원).
  - 단일 브라우저/로컬 PC SQLite 저장 한계 및 이미지 스캔 PDF OCR 미지원(텍스트 붙여넣기 복구 유지).



### 2026-12-10 · Explain-It v4.1 — Competition Final Edition (Phase 0~5 · Feature Freeze · UI/UX Polish · Demo Stabilization)

- 기준 커밋 / 브랜치: `28b9483004c3bd77286d608a96e2f5c825ed5017` (`v4_pdf_learning_studio` 보존) → 신규 브랜치 `v4_competition_final_polish`
- 상태: **DONE** (Feature Freeze 100% 준수, Phase 0~5 완료; 외부 유료 Gemini API 실모델 Smoke Test `BLOCKED`, 실제 대학생 파일럿 및 외부 실전 대학 PDF 테스트 `SKIP`)
- 신규 파일:
  - 스타일·문서: `apps/web/src/styles/v41.css`, `docs/19_V4_1_COMPETITION_FINAL.md`
- 수정 파일:
  - 백엔드: `apps/api/app/evaluation/{pdf_blueprint,local_contracts}.py`, `apps/api/app/workflow/orchestrator.py`, `apps/api/tests/test_v40_pdf_pipeline.py`
  - 프론트엔드: `apps/web/vite.config.ts`, `apps/web/src/{App,appContext,styles,types}.ts(x)`, `apps/web/src/styles/tokens.css`, `apps/web/src/data/liveRubrics.ts`, `apps/web/src/features/highlightSegments.ts`, `apps/web/src/services/{LocalAIService,PolicyEngine,learningService,pdfStudioPipeline}.ts`, `apps/web/src/components/{EvaluationView,UiPrimitives}.tsx`, `apps/web/src/components/layout/{AppShell,DesktopNavigation,PageHeader}.tsx`, `apps/web/src/components/learning/{DiagnosisSummary,EvidenceDisclosure,LearningResult}.tsx`, `apps/web/src/components/history/{BeforeAfterComparison,LearningHistoryCard}.tsx`, `apps/web/src/components/materials/PdfUploadDropzone.tsx`, `apps/web/src/pages/{MaterialDetailPage,MaterialsLibraryPage,SessionPage}.tsx`
  - 테스트·문서: `apps/web/src/v40_pdf_pipeline.test.ts`, `apps/web/e2e/v40_pdf_studio.spec.ts`, `docs/17_COMPETITION_DEMO_GUIDE.md`, `README.md`, `tasks/{STATUS,BACKLOG}.md`
- 구현 요약:
  - **Phase 0~2 (디자인 시스템 & SCREEN 01~10 Polish)**: Indigo/WCAG AA Slate 토큰·빔프로젝터 본문 크기·`LoadingState`/`Toast` 정비, SCREEN 02 4단계 상태 필(`강의자료 읽기 → 핵심 내용 및 검색 근거 준비 → AI 학습 콘텐츠 생성 → 학습 로드맵 준비 완료`), SCREEN 03 진행률 바·`다음에 설명할 추천 개념` 스포트라이트·연결 수직 타임라인·`자료 관리` 접이식 메뉴, SCREEN 05 4상태 분리·`내 문장` 칩·원문 클릭 하이라이트·4종 근거 출처 배지·정직한 점수 고지, SCREEN 06 데스크톱 2단 분할 교정(`1120px`), SCREEN 07 컴팩트 히어로·문장 변화 하이라이트·감소/보류 정직 표기, SCREEN 08 `강의자료 검색`·카드 진행률 바·`관리` 메뉴, SCREEN 09 자료명/점수 변화 배지 개선.
  - **Phase 3 (`P0-01 ~ P0-04` + 실전 대학 PDF 긴급 안정화)**: 최초 접속 로컬 AI 자동 감지 및 명시적 Mock 선택 존중(`P0-01`), 부분 문자열 일치 vs 어휘 요약 4분류 `groundingKind`(`verbatim_quote`/`ai_summary`/`related_excerpt`/`unverified`, `P0-02`), 불변 `v1→v2` 비교 차단 재검증(`P0-03`), `raceWithAbortSignal()` 중복 요청 통합·`promise.then(cleanup, cleanup)` unhandledRejection 제거·제출 동기 락 `submittingRef`(`P0-04`), 브라우저 IndexedDB↔로컬 SQLite 미색인 자가복구(`prepareConceptContractWithAutoIndex`), 그리고 실전 15~17쪽 PDF(일본어회화·LangGraph) 검증 중 포착한 3건(46자 UUID 짧은 별칭 `C1..Ck` 압축·`num_ctx >= 8192`·`num_predict >= 2048`·긴 문서 예산 `3,000자`, Stage 2 인접 청크 원문 부분 문자열 자동 재매핑, 오프라인 불용어 확장)을 즉시 해결.
  - **Phase 4~5 (실측·시각 QA·시연 가이드)**: BEFORE 12장 / AFTER 12장 육안 검수로 시각 결함 3건(SCREEN 06 분할 폭/정렬, SCREEN 05/07 `studentQuote` 하이라이트 인라인화, SCREEN 07 화살표 줄바꿈) 발견·즉시 수정 후 재검증, RTX 5060 8GB 로컬 Ollama 다중 문서 5종 실측 및 3분 시연 리허설 완료, 최종 문서 및 `v41_final_report.md` 작성.
- 최종 코드 수정 이후 실제 실행 명령 및 검증 결과:
  - `npm run check:contracts`: **PASS** (53계약 일치)
  - `npm run typecheck`: **PASS** (`tsc -b --noEmit`)
  - `npm test`: **PASS (165/165)** — 27개 파일 (`v40_pdf_pipeline.test.ts` P0-02/03/04 + 자동 색인 자가복구 7건 포함)
  - `Push-Location apps\api; uv run pytest -v; Pop-Location`: **PASS (90/90)** (`test_p0_02_distinguishes_verbatim_quote_ai_summary_related_excerpt_and_unverified` 포함)
  - `npm run build` & `npm run check:secrets`: **PASS** (시크릿 0건)
  - `$env:EXPLAIN_IT_E2E_PREVIEW="1"; npm run test:e2e`: **PASS (108/108)** — Chromium Desktop + Mobile (신규 `V41-01`, `V41-02` 포함)
  - 시각 QA (`capture_v41_suite.mjs v41_after` + 12장 육안 검수): `360·390·768·1024·1440·1920px` × 6라우트 = **36/36 가로 넘침 `0px` PASS**
  - 실제 로컬 Ollama 다중 문서 검증 (`OLLAMA_NO_CLOUD=1`, `qwen3:4b-instruct-2507-q4_K_M` + `qwen3-embedding:0.6b`, 외부 비용 \$0):
    - 워밍업 `2.08s`, 피크 시스템 VRAM `6,734/8,151 MiB (82.6%)`
    - 체험용 제작 PDF `os-deadlock` 3분 시연 풀 루프: 총 AI 연산 **`26.82s`** (색인 `1.08s` + Blueprint `7.76s` + Stage 2 `9.27s` `verbatim_quote 4/4` + 1차 `4.66s` `RETRY` → 교정 `4.05s` **`PASS 10/10`**)
    - 체험용 제작 PDF `db-acid`: Blueprint `7.26s`, Stage 2 `8.90s`, `verbatim_quote 3` + **`ai_summary 1`** (`P0-02` 실증)
    - 자체 제작 8쪽/16청크 AI Agent·LangGraph 테스트 문서: `toc_and_stratified` (`10/16`), 5~8쪽 후반 개념 추출 + Stage 2 `verbatim_quote 4/4`
    - 자체 제작 3쪽 일본어 DB 정규화 테스트 문서: Blueprint `5.41s`, Stage 2 `6.16s`, `verbatim_quote 3/3`
    - 자체 제작 수식 중심 한계 문서: `unverified 1`로 `autoConfirmed=False` 안전 차단
  - 외부 유료 Gemini API 실모델 Smoke Test: **BLOCKED** (무비용 원칙 · 외부 키 미사용)
  - 실제 대학생 파일럿 및 외부 대학 배포 실전 PDF 검증: **SKIP** (미제공 · 경진대회 이후 과제)
- 남은 위험 및 제한사항:
  - 단일 브라우저/로컬 PC 저장 및 클라이언트 `PolicyEngine` 한계(공식 성적 평가 불가), 소형 4B 모델의 `studentQuote` 선택적 누락·오개념/누락 혼재 가능성, 이미지 스캔 OCR 및 수식 전용 PDF 미지원.

## 2026-12-10 - v4.2 Phase 1 (IN_PROGRESS / LIVE BLOCKED)

- Baseline: main 91fc4c1; branch v42_gemini_conversational_learning. No merge, push, or Phase 1 commit before the validation checkpoint.
- Implemented: backend Gemini transport and server-side billing gate; opt-in PDF blueprint, rubric preparation and answer evaluation; local-only upload preservation on Gemini errors; evaluation provenance and original policy retained.
- Verified without a Gemini key: API pytest 103 passed; web typecheck and 166 tests passed; production build and frontend secret/endpoint scan passed; targeted desktop/mobile Playwright run: 18 passed, including the consent/cost-gate test using HTTP fixtures.
- Live Gemini: not run (0 calls). No GEMINI_API_KEY was configured in the checked local shell and .env; the Google project billing tier and quota still require confirmation. Do not enable GEMINI_PROJECT_CONFIRMED until checked.
- Pending: real sample-only Gemini end-to-end validation, Phase 1 completion/commit and user checkpoint, remaining Gemini-only migration and Phase 2+ design work.

### 2026-12-10 - Phase 1 live synthetic verification

- AI Studio: free-tier project; 3.5 Flash Lite displayed 15 RPM / 250K TPM / 500 RPD. New Google auth-key format accepted by live requests. No credential printed, stored in test files, or committed. Existing local .env was not edited by the test.
- PASS: actual Gemini generated three concepts from indexed synthetic lecture pages. Correct and revised answers matched both criteria; misconception was flagged; incomplete and unrelated answers missed both criteria.
- PASS: dedicated synthetic application contract grounded and approved; correct application answer matched both criteria. An earlier ungrounded contract was blocked; transient upstream failures were observed. Bounded retry now caps each transport operation at three attempts; backend offline suite 104 passed.
- BLOCKED/NOT RUN: browser-to-real-Gemini full PDF upload and 3-minute live rehearsal not verified (live smoke used synthetic extracted pages via the backend); default app still includes legacy Ollama behavior. Phase 1 not marked complete; no commit, merge, or push.

### Phase 1 browser verification update

- Default v4.2 uses Gemini and does not probe Ollama; legacy mode remains available to explicit compatibility builds with VITE_LEGACY_OLLAMA=true. Explicit Mock does not probe Ollama in the v4.2 build.
- PASS: desktop/mobile consent E2E (2); real browser uploaded a newly generated synthetic PDF and opened the resulting Gemini roadmap (two and three concepts on separate runs, zero Ollama status requests).
- BLOCKED: browser-driven rubric generation returned upstream 502; the separate synthetic backend rubric, explanation, revision, and transfer smoke runs passed. No 3-minute browser rehearsal or Phase 2 approval yet.
- Latest typecheck and 166 frontend tests passed; production build and bundle check passed before the last explicit-Mock probe change. No branch commit or remote write.

### Phase 1 browser retest

- PASS twice: new synthetic PDF -> Gemini roadmap (3 concepts) -> grounded rubric -> first answer evaluation (HTTP 200), with zero Ollama status requests.
- PASS: reload of the same browser session retained the Gemini attempt, live_user source, evaluation timestamp, and contract ID/version. On the persistence run the evaluation returned 1,275 input and 332 output tokens.
- The earlier HTTP 502 did not reproduce; the original upstream status is not known. These browser checks exercised the first answer. Revision and transfer were verified separately against the real backend; their browser together-flow and the timed demonstration have not been verified.
- Local paid settings and secrets remain unchanged. No merge or push.

### Phase 1 browser acceptance checkpoint

- PASS: synthetic PDF -> 3 Gemini concepts -> grounded rubric -> initial misconception -> corrected explanation (same contract version; 3/3 matched) -> new applied question (separate transfer rubric; Gemini HTTP 200) in a single browser session. History survived reload. Zero Ollama status requests in the test; no real student files sent.
- Regression: backend 104 tests; frontend typecheck and 166 tests; prior targeted browser run 18 passed, and Gemini-default consent E2E passed on desktop and mobile. The earlier upstream 502 did not recur on this run.
- No paid settings were changed. Phase 1 core path verified; exact representative call optimization, final demo timing and later UI work remain. Continue based on the user's instruction to run through 10.6 without pausing at routine checkpoints.

### Phase 2 checkpoint

- Gemini-default learner navigation is Home, History and Settings. Materials are linked from Home; instructor analysis is linked separately from Settings. Learner Settings and roadmap no longer expose Ollama troubleshooting actions. Existing routes and legacy build remain.
- PASS: Vite production build and four responsive navigation/consent browser tests. No external Gemini call in these browser fixtures.

### Phase 3 checkpoint

- The Gemini PDF session renders a single conversation, common input, grounded progress counts, hold messaging, collapsible evidence, and requested correction-only hints without changing the evaluation policy.
- PASS: live synthetic PDF browser session rendered one composer, revealed a requested hint, and completed revision with the same rubric and transfer with a separate rubric. Build and all 166 unit tests passed after the per-session consent change. Screenshots and final overflow/timing QA remain.

### Phase 4 checkpoint

- Gemini PDF results show BEFORE, AFTER, and TRANSFER separately. Only comparable explanation stages are described as a before/after comparison.
- Remaining explanation criteria and review recommendations link back to learning. Non-Mock review actions retain the selected live engine.
- The instructor report lists real independent Gemini attempts separately from bundled sample examples, excludes mock/no-score attempts, and never reports a synthetic student headcount.
- Web production build and 167 web unit tests passed.

### Phase 5 checkpoint and final QA (10.6)

- Implemented: default demo no longer queries Ollama or local readiness endpoints; the Gemini CTA returns to the PDF-first home. Fixed home action wrapping at 360px. Results keep their next-concept action and evidence disclosures clearly say when no textbook quotation is available.
- Reused: existing PDF extraction and indexing, policy/contract validators, session history, demo fixtures and Playwright infrastructure. The Gemini roadmap now shares in-flight work, caches only completed results keyed by document/pipeline version, and removes cached results when the index is deleted. Temporary quota retries honor short explicit retry hints; confirmed daily exhaustion stops without retry.
- Proposal alignment: independent first explanation, guided re-explanation, uncued transfer and separately labeled instructor evidence remain intact. No extra database/authentication or new execution engine.
- PASS: `npm run typecheck`, `npm test` (167), `npm run build`, `npm run check:contracts` (53 contracts), `npm run check:secrets`, API venv `python -B -m pytest -p no:cacheprovider` (107), v4.2 Playwright desktop/mobile (8); 360/390/768/1024/1440/1920px checked in a browser, including all six widths on the live result screen.
- PASS (observed): real Gemini browser path A, synthetic PDF to verified before/after/transfer, 21.4 s and zero Ollama status requests; persisted provenance verified after reload. The four independent input categories were previously verified against real Gemini using synthetic inputs. The displayed judgments are not measured educational outcomes.
- PASS: explicit Mock path B, synthetic sample run 4.983 s desktop / 4.869 s mobile, no browser API or external requests. Times are automated, not a timed human talk. Instructor samples and browser's actual records rendered in separate sections.
- PASS (scope): scanned the exact configured key value against tracked paths, generated web build and all Git objects reachable from the tested branch head. No value printed. NOT RUN: exhaustive production log, browser storage/response and historical screenshot audit.
- Observed limitation: a subsequent real run did not auto-confirm the generated criterion set; the app correctly did not issue an unverified evaluation. Don't promise every PDF will evaluate. The representative successful run made six application-level analysis/preparation/evaluation requests; Stage 2 transfer reuse (five-call target), end-to-end token/retry accounting and final billing ledger verification remain open. Verified at the configured free project; no billing changes. See `tasks/BACKLOG.md`.
- Screenshot: after-state exists for the successful synthetic browser run. Matching baseline image and timed human rehearsal NOT RUN. Optional Phase 6 (OCR/sparse-text fallback) deferred.
- Git: local `v42_gemini_conversational_learning` from baseline `91fc4c1`; phases 1–4 `505c96b`, `ea3cc02`, `b9f36ec`, `9d729ea`. No push or merge.

Final code recheck: live synthetic Atomicity session also completed in 29.9 s with zero Ollama status requests, one composer, an available evidence disclosure, verified separate transfer rubric, and three result cards. The three evaluation responses reported 3,569 input tokens and 815 output tokens in total; this excludes roadmap/contract generation and any upstream retries.


### Follow-up: paired Gemini evaluation prep and scanned PDF recovery

- A single Gemini preparation can now produce independent explanation and transfer rubrics. Both must pass the existing grounding gates and have separate immutable contract IDs; the browser reuses a transfer rubric only when it matches the actual transfer question. If the paired rubric cannot be verified, prepare it separately instead of skipping validation.
- A real synthetic browser run passed in 13.9 s, with no Ollama calls and zero separate transfer preparation requests. Five logical generation/evaluation calls; six actual HTTP calls including one retry. Another run correctly stopped because its explanation rubric was not verified.
- Scanned PDFs without extractable text can switch to typed or pasted notes without sending the scanned PDF. Notes are labeled as notes, not a quotation from the scan. No OCR was added.
- PASS: 109 backend tests, 167 web tests, 4 focused desktop/mobile browser tests, TypeScript checks. No push or merge.

### 2026-12-10 — v4.2 Phase 0 재확인 및 Phase 1 보완 (LIVE BLOCKED)

1. 기존 Phase 1~5 커밋이 있는 `v42_gemini_conversational_learning`에서 이어서 작업했다. PDF 로드맵·기준 준비·답변 평가와 기존 개념 평가가 동일한 Gemini 요청 정책을 사용한다. HTTP 200의 구조 오류는 한 번 보정하고, 전송 재시도를 합쳐 논리적 작업당 최대 3회다.
2. 주요 변경은 `apps/api/app/providers/gemini.py`, `apps/api/app/main.py`, `apps/api/app/evaluation/`의 로드맵·기준 생성, 웹의 `learningService.ts`와 `LiveAIService.ts`, 관련 테스트다.
3. 기존 Pydantic 모델, 평가 계약 검증, `PolicyEngine`, PDF 원문 대조, 학습 이력과 출처를 재사용했다. Phase 1의 기존 실모델 검증 이력은 위에 보존했다.
4. 기존 개념 평가의 별도 Gemini HTTP 구현을 제거했다. 기본 웹 경로의 Ollama 비의존성은 기존 구현을 사용한다. 이번 브라우저 fixture의 체험 경로는 외부 AI 요청 0건이었다.
5. 근거 기반 설명·교정·응용 흐름과 비교 정책을 유지했다. 구조 보정 뒤에도 근거 및 평가 정책 검증이 적용된다.
6. 기존 개념 학습에도 세션 단위 전송 확인을 적용했다. 거절하면 제출을 진행하지 않으며 API가 확인 없는 답변을 차단한다. 이번 작업에는 Phase 2 화면 변경이 없다.
7. PASS: `npm run typecheck`, `npm test` 168건, `npm run build`, `npm run check:contracts` 53건, `npm run check:secrets`, `uv run --project apps/api --offline --frozen pytest -q -p no:cacheprovider --basetemp .qa/pytest-v42-consent apps/api/tests` 115건, 기존 dev 서버 대상 Playwright `test v42 --workers=2` 10건. 6개 너비에서 가로 넘침을 검사했다. 체험 경로 자동 조작은 데스크톱 5.019초, 모바일 4.509초였다. 추적 파일·웹 빌드·기존 HEAD 이력에서 실제 키 값 노출을 검사했다.
8. pytest 초기 실행은 Windows의 uv 캐시와 시스템 임시 폴더 권한에 막혔다. `UV_NO_CACHE=1`과 작업 영역의 pytest 임시 폴더로 재실행했다. 테스트 대역에 신규 구조 검증 인자와 동의 동작을 반영했다.
9. BLOCKED: 현재 키가 연결된 프로젝트의 과금 등급·한도 재확인 대기. 이번 변경 후 실제 Gemini 요청은 0건이다. 현재 단계의 전체 실모델 브라우저 흐름·토큰·비용, 전체 Playwright 회귀, 매칭 스크린샷, 사람의 3분 리허설은 NOT RUN이다.
10. 기준은 로컬 `main`/`origin/main` `91fc4c1`, 작업 시작 HEAD는 `c8ce54b`였다. Phase 1 보완분의 실모델 검증과 CHECKPOINT 01이 남아 있다. 새 커밋·병합·푸시는 없다.

### 2026-12-10 — CHECKPOINT 01 재검증 (실모델 PASS · 사용자 확인 대기)

1. 자체 제작 합성 PDF 업로드 → Gemini 로드맵 → 원문 기반 설명·응용 기준 함께 준비 → 오개념 진단 → 선택 힌트 → 같은 기준으로 재설명 → 별도 기준으로 응용 평가 → 결과 저장을 한 브라우저 세션에서 재검증했다. 새로고침 뒤 결과가 유지됐다.
2. `local_contracts.py`의 응용 문항 생성 지시를 보완했다. README·BACKLOG·시연 가이드를 검증 결과에 맞췄다. 합성 결과 화면은 `.qa/v42-live-recheck.png`에 저장했다.
3. 기존 PDF.js 추출, FastAPI 프록시, PDF 실제 인용 검증, 평가 계약, `PolicyEngine`, 브라우저 학습 기록을 사용했다. 테스트용 API는 별도 SQLite 파일을 사용했다.
4. 최종 브라우저 검사에서 Ollama 요청 0건이었다. 체험 경로의 외부 AI 요청도 기존 Playwright 검사에서 0건이었다.
5. 최초 설명에는 힌트가 없었고, 교정에서 1단계 힌트를 요청했다. 응용에서는 힌트가 없었고 교재에 없는 온라인 서점 포인트 차감·쿠폰 발급 사례를 적용했다.
6. 설명·교정·응용은 같은 세션 URL과 입력창에서 진행했다. 별도 UI 개편은 이 체크포인트 범위에 포함하지 않았다.
7. PASS: 최종 합성 브라우저 경로 20.308초(자동 조작), Gemini HTTP 5건(전부 200), 입력 4,726·출력 1,949·총 토큰 6,675. 별도 `/api/v1/evaluate` 실모델 4종도 정답·오개념·불충분·무관을 예상대로 구별했다. 최종 `uv run --project apps/api --offline --frozen pytest -q -p no:cacheprovider --basetemp .qa/pytest-v42-live-final apps/api/tests` 115건 및 직전 웹 168건·v4.2 Playwright 10건 PASS.
8. 기본 샌드박스의 외부 연결 실패 후 승인된 네트워크 실행으로 확인했다. 첫 번째 성공 실행에서 교재 사례를 재사용해 응용 생성 지시를 수정한 뒤 새 상황으로 다시 검증했다.
9. AI Studio에서 현재 키의 마스킹 정보와 일치하는 무료 프로젝트를 확인했다. 표시 한도는 15 RPM, 입력 250K TPM, 500 RPD였다. 별도 청구 원장 대조, 다중 세션 집계, 동일 뷰포트의 기준 화면 비교와 사람의 3분 리허설은 미검증이다.
10. Phase 1 보완분은 `v42_gemini_conversational_learning`의 `fix(v4.2): enforce Gemini consent and bounded recovery`에 기록한다. 다음은 사용자 확인 후 기존 Phase 2 구현 재검증이다.

### 2026-12-11 — v4.2 Phase 2~5 통합 마무리

10.6까지 연속 진행하라는 사용자 지시에 따라 두 체크포인트의 검증을 한 번에 기록한다. 기준 `91fc4c1`, Phase 1 보완 `ed21004`, 작업 브랜치 `v42_gemini_conversational_learning`.

| Phase | 1. 기능 · 2. 주요 파일 · 3. 재사용 | 4. 실행 의존성 · 5. 제안서 · 6. UX | 7. 검증 · 8. 수정 내용 | 9. 제한 · 10. 커밋과 다음 단계 |
| --- | --- | --- | --- | --- |
| 2 | PDF 홈, 3개 메뉴, 로드맵 및 선택한 개념의 백그라운드 준비. `DashboardPage`, `MaterialDetailPage`, `PdfUploadDropzone`, `pdfStudioPipeline`; 기존 PDF.js와 학습자료 저장소를 재사용. | 기본 화면에서 평가 기준과 로컬 AI 관리 기능을 숨겼다. 긴 자료는 분석에 사용한 본문 쪽과 발췌 한계를 표시한다. | v4.2 기본 Playwright 데스크톱·모바일에서 메뉴·자료 이동·동의·기준 비노출을 확인했다. 모바일에서 파일 선택 버튼이 먼저 보이도록 중복 안내를 줄였다. | 기존 자료에 쪽 메타데이터가 없으면 발췌 방식만 표시한다. `refactor(v4.2): streamline the PDF home and roadmap`. |
| 3 | 단일 스크롤 대화, 상단 개념과 핵심 요소 바, 하단 입력창, 첨부 근거·선택 힌트. `SessionPage`, `styles/v36.css`; 기존 평가 결과와 힌트 이력을 재사용. | 최초와 응용에는 힌트를 표시하지 않는다. 교정과 응용을 한 세션 URL에서 이어간다. | 실모델로 설명·재설명·응용을 실행했다. 모바일 입력창의 카드 겹침을 고쳤고 두 브라우저에서 429·타임아웃·단절 뒤 초안 보존과 별도 Mock 이동을 확인했다. | 390px와 1440px 캡처. v4.1 기준 화면은 체험 교정, v4.2 화면은 합성 PDF의 실제 교정이다. `feat(v4.2): stabilize the conversational learning layout`. |
| 4 | BEFORE·AFTER·TRANSFER, 바로잡은 오개념, 다음 복습, 교수자 보강 항목. `LearningResult`, `InstructorDashboard`, `evaluationSource`, `learningService`; 기존 이력과 검증 규칙을 사용. | 출처·실제 모델·질문·평가 기준·자료 버전을 보존한다. 교수자 리포트의 실제 응용 결과는 호환 기준끼리만 집계하며 예시 오개념과 따로 보여준다. | 실모델 3단계 기록을 새로고침한 뒤 출처·버전·시각과 확신도 null을 확인했다. 기존 기록·자료 버전 및 출처 비교 테스트를 통과했다. | 실제 리포트의 데이터 범위는 현재 브라우저다. `feat(v4.2): preserve assessment provenance and instructor reporting`. |
| 5 | 검증된 준비 결과 캐시, 동시 요청 중복 제어, Gemini 실제 요청 상한과 사용량 로그, 오류 복구 및 회귀 검증. `local_routes.py`, `providers/gemini.py`, `main.py`, `playwright.config.ts`; 기존 FastAPI·SQLite·브라우저 저장소를 사용. | 상한은 단일 FastAPI 프로세스에서 분당 15건·최근 24시간 500건이며 재시도도 센다. 로그에 요청 ID·단계·상태·시간·모델·토큰을 남긴다. | 실모델 4종 및 PDF 전체 경로 PASS. 초안과 기존 Ollama·Gemini 기록이 체험 평가로 바뀌지 않게 막았다. 기본과 호환 모드의 E2E 테스트를 분리했다. | 청구 원장, 발표자 리허설, 운영 배포는 별도로 확인한다. `fix(v4.2): cap Gemini usage and verify competition routes`. |

- **PASS** `npm run typecheck`, `npm test` 170건, `npm run build`, `npm run check:contracts` 53건, `npm run check:secrets`, `docker compose config --quiet`, `uv run --project apps/api --offline --frozen pytest -q -p no:cacheprovider --basetemp .qa/pytest-v42-release-2 apps/api/tests` 118건. Playwright 기본 12건, 레거시 108건. 360·390·768·1024·1440·1920px에서 기본 화면의 가로 넘침을 검사했다.
- **PASS 경로 A** 14.587초 자동 조작. Gemini 모델 `gemini-3.5-flash-lite`의 HTTP 5건 모두 성공, 입력 5,107개·출력 1,953개·총 7,060개 토큰, 재시도와 Ollama 요청 0건. 별도의 실행에서는 두 번의 로드맵 `503`을 복구해 7건·21.508초로 완료했다. 근거 불일치가 발생한 실행은 평가를 중단했다. 무료 등급 확인 후 자체 제작 PDF와 테스트 답변만 사용했다.
- **PASS 경로 B** 데스크톱 4.985초·모바일 4.859초 자동 조작, AI 요청 0건. `.qa/screens-v42/`에 동일 너비(390/1440px)의 홈·설정·교수자 및 기준 교정 캡처를 저장했다. `.qa/v42-conversation-390.png`, `.qa/v42-conversation-1440.png`, `.qa/v42-live-recheck.png`는 실제 합성 PDF 세션이다.
- **PASS 시크릿 검사 범위** 실제 설정 키와 추적 파일·웹 빌드·Git 이력 및 실모델 시연 중 앱 API 응답·LocalStorage·SessionStorage를 대조했다. 별도 합성 PDF로 IndexedDB 레코드 8건을 검사했다. 로그 테스트는 키·본문·답변·원문 오류가 기록되지 않음을 검사했다. **NOT RUN** 전체 과거 이미지·배포 로그 검사, 별도 청구 원장 대조, 현장 발표자 리허설, 선택형 OCR.

### 2026-12-11 — v4.2 Phase 6 선택 기능

1. 스캔 PDF 복구 화면에서 키워드만 입력해 자기설명·자기점검 세션을 시작할 수 있다. 본문이 적은 PDF는 사전에서 제목이 일치할 때만 평가 후 복습 설명을 제공한다. 교수자 실제 기록은 개념별로 필터링한다.
2. 주요 변경 파일은 `PdfUploadDropzone.tsx`, `workspaceService.ts`, `SessionPage.tsx`, `InstructorDashboard.tsx` 및 관련 테스트다.
3. 기존 작업 공간의 과목·개념 저장, 자기점검 세션, 개념 사전과 실제 평가 집계를 재사용했다.
4. 키워드 세션은 로컬 자기점검으로 실행된다. 신규 의존성과 서버 변경은 없다.
5. 원문을 추출하지 못한 스캔이나 개념 사전 설명을 Gemini 평가 근거로 사용하지 않는다. 교수자 필터는 체험용 통계에 적용되지 않는다.
6. 스캔 복구에서 노트 입력과 키워드 연습을 모두 제공하고, 본문이 적은 자료의 사전 보충은 교재 인용과 분리된 토글로 보여준다.
7. PASS `npm run typecheck`, `npm test` 171건, `npm run build`, `npm run check:secrets`, v4.2 Playwright 12건. 데스크톱·모바일에서 스캔 이후 자기점검 답변이 점수 없이 기록되고 API 요청이 0건임을 확인했다.
8. 390px에서 키워드 선택지가 긴 필기 입력 영역 아래에 묻혀 입력 순서를 조정했다. 화면 캡처는 `.qa/v42-keyword-390.png`, `.qa/v42-keyword-1440.png`에 저장했다.
9. NOT RUN OCR·멀티모달 분석과 추가 실모델 요청. 사전에 일치하는 개념이 없으면 보충 설명을 제공하지 않는다.
10. Phase 6 커밋 메시지는 `feat(v4.2): 스캔 복구와 개념별 학습 지원`이다.

## 2026-12-12 · v4.3 Competition Edition · CONDITIONAL READY

- 로컬 v43_competition_edition, 출발점 282a213. [V43-A~E 관련 파일·FR/T 대응](../docs/v43-competition-edition/01_IMPLEMENTATION_SUMMARY.md). 기존 자료와 평가 문서를 보존했다. 대회 체험은 프론트 단독이다. v4.3에서 요청한 기존 서버 후보 검증 확장은 외부 호출 없이 시험했다.
- apps/api/app의 providers·evaluation·workflow·라우트, apps/web/src의 services·features·scenarioEngine·types·pages·components·styles, 앱별 회귀 시험 및 Playwright 설정을 변경했다. 근거·인용과 강제 보류, 비교 가능한 설명, 응용 미실시, 출처별 집계, 집중 학습과 리포트를 다뤘다.
- PASS npm.cmd run check:contracts 53, npm.cmd run typecheck, npm.cmd test 190, npm.cmd run build, npm.cmd run check:secrets, npm.cmd run test:e2e 18, apps/api에서 .venv/Scripts/python.exe -m pytest -q --tb=short -p no:cacheprovider 129. 기준선 301 → 최종 337. 초기 출처 분류·오류 문구·모바일 버튼 시험 실패 수정 후 최종 기본 모음 실패 및 건너뜀 0건. [시험 조건과 제한](../docs/v43-competition-edition/06_REGRESSION_TEST_REPORT.md).
- BLOCKED 실제 Gemini 0회, Figma 노드 접근 불가로 docs/design-reference PNG 10장 활용. NOT RUN 사람 리허설, 실제 프로젝터·모바일 키보드, 실모델 녹화. 다음은 [ACID 시연](../docs/v43-competition-edition/07_FINAL_DEMO_GUIDE.md) 시간을 재고 실제 AI가 필요하면 과금·전송 승인 범위부터 확인하는 일이다.

## 2026-12-12 · v4.3 UI 최종 검수

- FR-01·03~10·12, T03~06 관련 UI. [변경 파일·전후 화면·제한](../docs/v43-competition-edition/polish/README.md). 홈·집중 학습·진단·힌트·결과·자료함·기록·교수자 및 Playwright 검사를 변경했다. 기존 브랜치와 원본 캡처를 보존했다.
- PASS npm.cmd run check:contracts 53개, npm.cmd run typecheck, npm.cmd test 190건, npm.cmd run build, npm.cmd run check:secrets, npm.cmd run test:e2e 18건, apps/api의 .venv/Scripts/python.exe -m pytest -q --tb=short -p no:cacheprovider 129건. 기본 모음 337건 통과, 실패·건너뜀 0건. 별도 360px ACID 체험과 비교 이미지 60장 확인.
- BLOCKED 실제 Gemini 의미 평가. 체험의 교정 질문이 추상적인 경우가 있다. 다음은 실제 프로젝터와 모바일 키보드, 발표자 리허설 확인이다.

## 2026-12-12 · v4.4 UX First
- UX44-01~04 · FR-01, 03~10, 12, 14, 15 · T03~06. v4.3 변경을 28771d3에 보존. 이번 사용자 지시로 로컬 전용 제한의 예외를 무료 Gemini 합성 검증 15회 이내로 적용. 실제 학생·강의자료 승인은 별도다.
- 변경 파일은 apps/web의 학습·자료·기록·분석 화면, 스타일, 평가 출처와 서비스 타입, E2E와 설정, 루트 package.json 및 dev-all.mjs, README와 [검증 자료](../docs/v44-ux-first/README.md)다.
- npm.cmd run check:contracts 53개, npm.cmd run typecheck, npm.cmd test 195건, npm.cmd run build, npm.cmd run check:secrets 통과. apps/api에서 .venv/Scripts/python.exe -m pytest -q --tb=short -p no:cacheprovider 129건 통과, 경고 1건. EXPLAIN_IT_E2E_PREVIEW=1 및 EXPLAIN_IT_CAPTURE=1로 npm.cmd run test:e2e 18건 통과. 최종 기본 모음 실패 0, 건너뜀 0. 초기 실패와 수정 내역은 검증 자료에 기록.
- npm.cmd run dev:all 실행. Gemini 합성 PDF 실세션 요청 8회 중 200 응답 6회, 503 응답 2회 후 재시도 성공. 최초 설명 6.7점 → 재설명 10점, 응용 별도 통과. 원문 전체 쪽과 저장 이력 재확인. 후속 교정 질문 보완은 단위 검증. 다음은 실제 발표 환경, 키보드, 사람 대상 사용성 검토다.

## 2026-12-12 · 월요일 발표용 PDF 실검증 / FR-01·05·06·07·08·09·12, T03~06
- 승인 범위는 제공 PDF 7종과 시연용 답변의 무료 Gemini 요청 최대 60회다. 비공개 로컬 실행과 녹화로 진행했고 외부 배포는 하지 않았다. 전용 프로세스에서 수정 전 3회, 수정 후 30회로 총 33회 요청했다. HTTP 200 26회와 503 7회이며 재시도로 복구했다. 전용 서버는 종료했다. 프로젝트 청구 내역은 미대조다.
- IT 시험에서 정의는 맞고 동시 성립을 틀린 답을 통과시킨 사례가 있어 apps/api/app/evaluation/local_contracts.py 및 apps/api/app/providers/base.py의 관계 평가와 결론 대조 지시를 보완했다. 같은 오답을 새 질문·기준으로 시험해 오개념 판정을 확인했다. 모델 오판 가능성은 남는다. 기존 계약을 소급 변경하지 않았다.
- apps/api에서 .venv/Scripts/python.exe -m pytest -q --tb=short -p no:cacheprovider 결과 129 pass, 0 fail, 0 skip, 경고 1건. 별도 Chromium 실검증은 PDF 7종 14쪽, 개념 26개, 최초 설명 및 인용 확인 7건. 교착 상태는 첫 설명 5점, 힌트 1회, 재설명 10점, 별도 응용 통과 및 새로고침 복원. 응용은 원문 사례와 장치 소재가 유사했다. 나머지 6종은 최초 진단까지 검증했고 전 과정은 미검증이다.
- 로컬 발표 산출물은 presentation/의 MP4 본편·요약본 및 발표 노트 PDF다. 시연 문서와 녹화물은 원격 저장소에 공개하지 않는다. 다음은 발표 PC 리허설이다.
