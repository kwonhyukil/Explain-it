# Explain-It v1.1 · Zero-Cost Demo First

2026-11-27 사용자 지시가 현재 구현의 우선 계약이다. 실제 서비스용 STEP 01~06, `docs/01~07`, PDF는 보존한다. 브라우저 앱은 외부 AI API, 임베딩, RAG, LangGraph, FastAPI, DB 서버 없이 실행한다. 이 문서의 모든 점수와 판정은 시연 fixture이며 실제 학습 효과나 평가 정확성을 입증하지 않는다.

## 구현과 데이터 계약

- 8개 시나리오의 질문·예시 답변·평가 fixture는 `data/catalog.ts`, `data/fixtures.ts`, `data/evaluations.ts`에 둔다. 대표 흐름은 `misconception`(DEMO-02)이다.
- ACID 설명 루브릭은 트랜잭션 정의와 필요성, 원자성, 일관성, 격리성, 지속성 각 2점이다. 각 criterion은 ID, 설명, 배점, 핵심 여부, 근거 ID, 부분 점수 규칙을 가진다. 근거 ID는 `data/rubrics.ts`에서 직접 연결한다.
- MATCH 2, MISSING 0/1, MISCONCEPTION 0, HOLD null이다. TypeScript의 `scoreJudgments`가 합계와 통과를 계산한다. HOLD가 있으면 합계와 통과가 null이다. 8점 이상, 핵심 항목 전부 2점, 오개념 없음이 설명·응용 fixture의 통과 조건이다.
- 근거 문구는 **로컬 가상 강의자료 fixture**다. 공식 문서 인용이나 승인 자료로 표시하지 않으며 확인되지 않은 URL을 만들지 않는다. 근거 ID 존재는 의미적 타당성 검증이 아니다.
- 최초 EXPLAIN과 TRANSFER에는 힌트가 없고 REVISE에서만 최대 3단계 힌트를 제공한다. 응용 실패 후에는 쇼핑몰 주문·재고 문제를 교정하고 공연 좌석 예약 문제로 재검증한다.
- Guided Demo는 단계별 예시 답변 자동 입력을 제공한다. Free Experience의 자유 답변은 저장하지만 의미 분석하지 않는다. 화면은 별도의 평가 대상 예시 답변과 사용자의 실제 입력을 분리해 표시한다. 예시를 수정해도 평가는 원래 fixture의 결과로 남는다.
- 자료 선택은 두 로컬 SVG 미리보기를 보여주며 샘플에 연결된 개념만 추출 시뮬레이션한다. 임의 PDF는 분석하지 않는다. 로컬 PDF 원문 파싱은 구현 범위 밖이다.
- LocalStorage 상태 형식은 v2다. v1 기록을 읽을 때 답변 원문을 보존하고 시연 평가 대상을 분리한다. 유효한 이전 상태를 백업 키에 보존하며 손상된 기본 상태는 백업에서 읽는다. 즉시 입력 저장, 명시적 초안 저장, 세션 재개, 중복 제출 차단, 초기화 확인을 제공한다.
- 자기평가는 선택 입력이며 미입력 또는 HOLD일 때 격차를 계산하지 않는다. 분석에서는 최초 독립 설명, 수정 설명, 응용 점수를 분리한다. 미학습 개념에는 점수를 표시하지 않는다. ACID 항목별 검증 매트릭스는 각 단계 fixture의 판정을 보여준다. 샘플 이력은 실제 체험 기록과 별도로 표시하고 따로 삭제할 수 있다.

## 발표 경로 (2~3분 목표, 시간 계측 미수행)

1. `학습 시작` → `데이터베이스_07주차.pdf` → `샘플 개념 추출 시뮬레이션` → 학습 미션 시작.
2. 자기평가를 90으로 설정하고, 첫 단계의 예시 답변을 자동 입력해 제출한다.
3. 붉게 표시된 오개념 문장을 눌러 항목과 근거 fixture를 본다.
4. 다음 단계로 이동해 힌트를 확인한 뒤 교정 예시를 자동 입력하고 제출한다.
5. Before/After 비교를 확인하고 공연 좌석 예약 응용 예시를 제출한다.
6. 학습 분석에서 독립 설명 점수와 ACID 검증 매트릭스를 본다.
7. `데모 시나리오`에서 샘플 학습 이력을 불러오거나 초기화한다. 전체 화면 버튼은 브라우저의 지원 여부에 따른다.

## Phase별 결과와 한계

| Phase | 목표·완료 기능 | 주요 파일 | 검증·발견 문제·다음 작업 | 외부 API |
|---|---|---|---|---|
| 1 | ACID 5항목, 근거 ID 직접 매핑, 점수·HOLD 정책, 힌트 제한, 새 응용 문제 | `data/rubrics.ts`, `data/evaluations.ts`, `data/catalog.ts`, `scenarioEngine.ts` | 단위 테스트에 루브릭·근거·범위·분기 추가. 실제 자료 승인과 의미 검증은 미수행 | 0 |
| 2 | Guided/Free 구분, 고정 예시 답변과 자유 입력 분리, 8개 시나리오 유지 | `data/fixtures.ts`, `App.tsx`, `types.ts` | 자유 입력이 고정 진단 대상이 아님을 UI에 표시. 자동 입력은 단계별 제공 | 0 |
| 3 | 샘플 강의자료 목록·로컬 미리보기·주제 입력·개념 추출 시뮬레이션 | `data/documents.ts`, `features/documents/DocumentStart.tsx`, `public/samples/` | 임의 PDF에 결과 없음. 실제 PDF 파일 생성·파싱은 미수행 | 0 |
| 4 | 문장 범위 클릭·누락 카드·근거 패널·Before/After·상황 SVG | `App.tsx`, `features/transfer/SituationDiagram.tsx`, `theme.css` | 한 시나리오의 오개념 문장 하이라이트 구현. 모든 fixture의 문장 범위 표시는 미완료 | 0 |
| 5 | 점수 분리·미검증 표시·자기평가 격차·ACID 매트릭스·샘플 이력 | `features/analytics.ts`, `App.tsx`, `mockService.ts` | 추천 우선순위는 일부 조건만 반영. 지연 인출과 실제 복습 기록은 없음 | 0 |
| 6 | 기존 Knowledge Lab 유지, 문서 UI·카드·반응형 CSS 보강 | `App.tsx`, `theme.css` | 360px E2E 가로 넘침 검증. 전체 접근성 감사와 시각 QA는 미완료 | 0 |
| 7 | 대표 시나리오 시작, 전체 화면, 샘플 이력, 초기화 | `App.tsx` | 단계 안내는 기존 질문·진단 UI 활용. 실제 2~3분 발표 리허설은 미수행 | 0 |
| 8 | 루브릭·fixture·자료 UI 분리, v2 저장·v1 호환·백업, 차트 지연 로딩 | `data/`, `storage.ts`, `services/mockService.ts`, `components/Charts.tsx` | 첫 JS 청크 약 434 kB로 감소. 저장 공간 부족과 브라우저 강제 종료 등 추가 실패 상황 검증 필요 | 0 |
| 9 | Vitest·Playwright 확장 | `scenarioEngine.test.ts`, `e2e/demo.spec.ts`, `playwright.config.ts` | `npm test` 26/26, 정적 preview E2E 34/34. 실제 모델 정확성 검증이 아님 | 0 |
| 10 | 실행·발표 문서와 상태 갱신 | `AGENTS.md`, `README.md`, `docs/08~09`, `tasks/` | 미검증 게이트를 완료로 표시하지 않음 | 0 |

## 남은 게이트

- 빈 환경 `npm ci`, 정적 빌드 preview, 브라우저 네트워크 차단 상태, 전체 키보드·색 대비 감사의 최종 결과는 `tasks/STATUS.md`에 따라 판단한다.
- 검증된 공식 자료 URL, 승인 루브릭, 실제 PDF 분석, 외부 AI 의미 판정은 구현하지 않았다.
- 샘플 이력의 별도 저장 영역, 전체 문장 범위 하이라이트, 실제 복습 주기, 조건별 복습 추천은 추가 개선이 필요하다.
