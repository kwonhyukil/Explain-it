# Explain-It v4.4 · 내 설명과 강의자료를 대조하는 학습

## 직접 실행하기

저장소 루트에서 `npm run dev:all`을 실행한 뒤 터미널의 웹 주소를 연다. 기본값은 http://127.0.0.1:5173 이며, 이미 사용 중인 포트는 건너뛴다. 이 PC에서 검증할 때는 웹 5174, API 8001을 사용했다. 브라우저 저장소는 주소와 포트별로 나뉜다. 이전 기록은 해당 주소와 브라우저 프로필에서 확인한다.

새 PC에서는 Node 22.12 이상에서 `npm ci`, apps/api에서 `uv sync`를 먼저 실행한다. 루트 .env에 서버용 GEMINI_API_KEY를 설정하고 무료 프로젝트와 한도를 확인한 뒤 GEMINI_PROJECT_CONFIRMED=true를 적용한다. 이 PC에서는 일일 요청 설정을 15로 제한했다. 서버 프로세스별 최근 24시간 한도이며 재시작하면 초기화된다. 프로젝트 전체 한도는 Google AI Studio에서 확인한다. 키는 커밋하지 않는다.

## 3분 시연 안내

시간은 발표 구성 목표다. 결과와 생성 질문은 실행마다 달라질 수 있다.

1. **0:00–0:35** 홈에서 새 학습을 시작해 [데이터베이스 샘플 PDF](../../apps/web/public/samples/db-transaction-acid-lecture.pdf)를 선택한다. 전송에 동의하면 실제 Gemini가 개념을 뽑는다. 네트워크가 불안하면 별도로 /demo의 B. 비상용 Mock 시연을 선택하고 체험임을 밝힌다.
2. **0:35–1:10** 원자성과 지속성에 대한 질문이 나오면 다음 오개념 예시를 입력한다. “원자성은 이체에서 출금과 입금이 전부 성공하거나 실패하면 모두 취소되도록 합니다. 지속성은 두 거래가 서로의 변경을 볼 수 없게 해서 간섭을 막습니다.”
3. **1:10–1:50** 상세 진단 → 참고한 원문과 근거 보기 → 해당 쪽 원문 보기 순으로 확인한다. 혼동한 두 개념을 찾고 다시 설명한다. 필요할 때만 힌트를 연다.
4. **1:50–2:25** 정상 설명 예시를 확인한다. “이체에서 입금에 실패하면 출금도 롤백해 일부만 반영되는 것을 막는 것이 원자성입니다. 지속성은 커밋한 이체 내역을 정전 후에도 복구해 유지하는 성질입니다.” 응용은 새로 제시된 상황에 맞춰 독립적으로 답한다.
5. **2:25–3:00** 성장 리포트의 최초·교정 문장을 비교한다. 응용 결과는 별도로 확인하고 학습 기록에서 다시 연다.

## 실제 Gemini 검증 · 2026-12-12

합성 강의노트 3쪽과 개인정보 없는 예시 답변으로 Chromium에서 FastAPI를 거쳐 gemini-3.5-flash-lite를 호출했다. 준비된 샘플 PDF도 실제 추출 경로를 거쳤다. 5개 문단에서 원자성과 지속성, 일관성과 격리성, COMMIT / ROLLBACK과 WAL 복구의 세 주제가 생성됐다.

| 단계 | HTTP 요청 | 확인한 결과 |
|---|---:|---|
| 로드맵 | 1 | 개념 3개 |
| 개념별 기준 및 응용 준비 | 3 | 200 두 건, 503 한 건 |
| 최초·교정·응용 평가 | 4 | 200 세 건, 503 한 건 |
| 합계 | 8 / 승인 15 | 일시 오류 2건은 기존 재시도로 복구 |

- **처음 설명**에서 지속성을 동시성 격리와 혼동한 문장을 찾아냈다. 설명 기준 3개 중 2개를 충족해 6.7/10이었다.
- **참고한 원문**은 db-transaction-acid-lecture.pdf 1쪽이다. 구간 1과 2에 걸친 전부 반영 또는 전부 취소 원리, 구간 2의 커밋 후 장애가 발생해도 변경 결과가 보존된다는 설명을 확인했다. PDF 추출 시 문장이 구간 경계에서 나뉘거나 띄어쓰기가 달라질 수 있어 전체 쪽도 펼칠 수 있다.
- **다시 설명**에서 이체 실패 시 롤백과 커밋 후 복구를 구분해 10/10이었다. **신규 응용**에서는 주문 직후 서버 장애가 난 재고 관리 상황을 설명해 별도 기준 2개를 충족했다. 한 세션의 변화로 학습 효과를 일반화할 수 없다.
- 새로고침 뒤 평가와 8개 항목별 인용이 복원됐다. [실제 리포트](live/growth.png) · [원문과 판단 이유](live/sources.png) · [1쪽 전체](live/page.png) · [학습 기록](live/history.png)
- 실호출에서 진단 이유는 구체적이었지만 교정 질문이 추상적이었다. 이후 검증된 판정 이유에서 혼동한 두 개념을 찾아 비교하도록 수정하고 같은 문구를 단위 테스트로 검증했다. 수정 후 추가 실호출은 하지 않았다. 문자열 일치는 의미적 타당성을 보증하지 않는다.

## 시안과 구현 비교

Figma 노드에 직접 접근할 수 없어 [제공된 PNG 10장](../design-reference/README.md)을 기준으로 삼았다. 음성 시안 09·10은 브랜드 참고용으로만 사용했다. 아래 screens 폴더는 외부 호출을 가로채 합성 응답으로 실행한 UI 검증이다. 화면 안의 Gemini 표시는 테스트 대상 UI의 상태다. 실호출 증거는 위 live 폴더에 구분했다.

| 시안 | v4.3 | v4.4 | 달라진 점 |
|---|---|---|---|
| 01·02 | [홈](../v43-competition-edition/polish/after/01-home-desktop.png) | [홈](screens/01-home-desktop.png) · [모바일](screens/01-home-mobile.png) | 등록 중복 제거, 이어가기와 최근 기록 우선 |
| 03 | [준비](../v43-competition-edition/polish/after/02-setup-desktop.png) | [입력 방식](screens/02-setup-desktop.png) · [개념](screens/03-fixture-roadmap-desktop.png) | 자료 선택과 개념 선택 분리 |
| 04·05 | [최초 설명](../v43-competition-edition/polish/after/04-fixture-explain-desktop.png) | [집중 화면](screens/04-fixture-explain-desktop.png) · [모바일](screens/04-fixture-explain-mobile.png) | 질문과 입력창 간격 데스크톱 20px, 모바일 19px |
| 06 | [진단](../v43-competition-edition/polish/after/06-fixture-report-desktop.png) | [교정 질문](screens/05-fixture-diagnosis-mobile.png) · [근거 패널](screens/06-fixture-report-desktop.png) | 핵심 오류 하나를 우선 제시하고 원문 선택 공개 |
| 07 | [힌트](../v43-competition-edition/polish/after/07-fixture-hints-mobile.png) | [단계별 힌트](screens/07-fixture-hints-mobile.png) | 현재 힌트만 펼치고 이전 힌트 보존 |
| 08 | [결과](../v43-competition-edition/polish/after/10-fixture-growth-desktop.png) | [성장 리포트](screens/10-fixture-growth-desktop.png) | 설명 변화와 별도 응용 결과, 항목별 원문 연결 |

## 회귀 검증

- 기준선은 웹 190, API 129, E2E 18건이다. 최종 웹 195, API 129, Chromium E2E 18건으로 총 342건 통과했다. API에 Starlette TestClient 의존성 경고 1건이 있다. 계약 53개, 타입, 빌드, 번들 비밀값 검사도 통과했다.
- 최초 E2E는 이전 5173 서버를 재사용해 홈 검사 2건이 실패했다. 이후 중첩된 원문 펼치기 선택자와 다중 화면 검사 시간 초과를 수정했다. 별도 포트에서 빌드 결과를 검증했다.
- 신규 학습자·재방문·오개념·심사위원·오류 시나리오를 자동 동선과 화면으로 검토했다. [재방문](screens/14-fixture-return-desktop.png), [자료함](screens/17-fixture-multiple-desktop.png), [기록](screens/12-fixture-history-desktop.png), [교수자 분석](screens/13-fixture-instructor-desktop.png), [오류 복구](screens/15-fixture-error-mobile.png)를 확인했다. 429·시간 초과·통신 단절·보류는 합성 시험이다.
- 360·390·768·1024·1280·1440·1920px에서 주요 경로 가로 넘침을 검사했다. 최초 설명과 응용 힌트 차단, 교정 힌트 3단계, 키보드 조작, 초안 보존 및 리포트 재진입을 검사했다.
- 실제 사용자 조사, 물리 모바일 키보드, 발표자 리허설, 전후 클릭 수 정량 비교, Google 청구 내역 대조는 수행하지 않았다. 이전 버전 전용 legacy 테스트 모음은 이번 기본 회귀 집계에서 제외했다.