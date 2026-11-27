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
