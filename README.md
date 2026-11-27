# Explain-It · Knowledge Lab

2026 X+AI 융합 아이디어 창의경진대회 시연용 **Demo First 프론트엔드 프로토타입**입니다. 학생이 전공 개념을 스스로 설명하고, 근거 기반 진단을 확인하고, 교정한 뒤 새로운 상황에 적용하는 학습 흐름을 보여줍니다.

이 데모는 **실제 AI 평가가 아닙니다.** 답변은 자유롭게 입력하지만 판정·점수·근거·분기는 선택한 시나리오에 사전 정의된 가상 데이터입니다. 답변과 학습 기록은 브라우저 LocalStorage에만 저장되며 외부 AI API나 백엔드로 전송하지 않습니다.

## 실행

Node.js 22.12 이상과 npm이 필요합니다.

```powershell
npm install
npm run dev
```

브라우저에서 `http://localhost:5173/`을 엽니다. API Key, Docker, DB가 필요하지 않습니다.

개발 서버가 5174 등 다른 포트를 표시하면 이전 5173 서버가 남아 있을 수 있습니다. 이전 서버를 실행한 터미널에서 `Ctrl+C`로 종료한 뒤 `npm run dev`를 다시 실행하고, 터미널에 표시된 주소를 엽니다. `tsc` 또는 `vite` 명령을 찾지 못하면 루트 폴더에서 `npm install`을 다시 실행한 뒤 `npm ls --depth=0`으로 의존성을 확인합니다.

```powershell
npm run build
npm test
npm run test:e2e
```

현재 작업 환경에서 `npm run build`, `npm test`(14개), `npm run test:e2e`(데스크톱·모바일 22개)가 통과했습니다. 로컬 브라우저에서 외부 요청과 콘솔 오류가 없는지도 주요 학습 흐름에서 확인했습니다. 빈 환경 `npm ci`와 실제 호스팅 배포는 아직 검증하지 않았습니다. 실행 명령과 결과는 [tasks/STATUS.md](tasks/STATUS.md)에 기록했습니다.

## 시연 흐름

1. **대시보드**에서 학습 개념과 가상 현황을 확인합니다.
2. **학습 시작**에서 개념과 시나리오를 선택합니다. 시나리오를 바꾸면 해당 개념이 함께 선택됩니다.
3. 질문에 자신의 설명을 작성하고 이해도를 0~100으로 예상합니다.
4. 사전 정의된 진단에서 일치·누락·오개념·판정 보류와 데모용 근거 예시를 확인합니다.
5. 교정 시나리오에서는 단계별 힌트 후 재설명합니다. 응용 단계는 힌트 없이 별도 데모 루브릭으로 진행합니다.
6. **학습 기록**에서 답변과 진단을 다시 보고, **학습 분석**에서 자기평가 격차와 개념별 상태를 확인합니다.
7. **데모 시나리오**에서 다른 흐름을 시작하거나 로컬 데이터를 초기화합니다.

8개 시나리오: 첫 설명 성공, 오개념 탐지·교정, 설명 누락·재설명, 근거 부족·판정 보류, 응용 실패·재교정, 중단·재개, 자기평가 격차, 취약 개념 분석.

## 구조

```text
apps/web/src/
  components/       UI 아이콘
  data/             개념·질문·루브릭·근거 시연 fixture
  features/         분석 계산
  services/         LearningService 인터페이스의 LocalStorage Mock 구현
  App.tsx           화면과 상호작용
  scenarioEngine.ts 상태 전이와 시나리오 분기
  storage.ts        로컬 저장·복원
  types.ts          추후 REST 서비스 교체를 위한 데이터 모델
```

React, TypeScript, Vite, Tailwind CSS, TanStack Query, React Router, Recharts, Lucide React, LocalStorage, Vitest, Playwright를 사용합니다. [Playwright 시나리오](apps/web/e2e/demo.spec.ts)는 8개 학습 흐름, 보류, 저장·재개·초기화, 360px 가로 넘침, 초기화 대화상자 키보드 조작, 주요 흐름의 콘솔 오류·외부 요청을 확인합니다. 자세한 한계는 [Demo First 계약](docs/08_DEMO_FIRST.md)에 기록했습니다.

## 설계 자료

- [작업 지침](AGENTS.md)
- [제품 요구사항](docs/01_PRODUCT.md)
- [AI 아키텍처](docs/02_ARCHITECTURE.md)
- [DB/API 계약](docs/03_DATABASE_API.md)
- [UI·UX](docs/04_UIUX.md)
- [구현 및 운영](docs/05_IMPLEMENTATION.md)
- [테스트 계획](docs/06_TEST_PLAN.md)
- [결정 기록](docs/07_DECISIONS.md)
- [Demo First 범위와 검증](docs/08_DEMO_FIRST.md)

STEP 01~06의 실제 서비스 설계는 삭제하지 않고 보존합니다. 현재 데모의 구현 결정은 기존 풀스택 일정에 대한 사용자 지시의 우선 변경이며, 실제 서비스 설계를 승인·완료한 것으로 간주하지 않습니다.
