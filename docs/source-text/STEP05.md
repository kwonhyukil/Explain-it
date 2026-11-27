# STEP 05 — 원본 PDF 텍스트 추출

원본: [STEP05.pdf](../reference/STEP05.pdf)

자동 추출본: 표/그림의 배치와 화살표는 원본 PDF가 기준입니다.

## Page 1

```text
EXPLAIN-IT / STEP 05 / 01



UI·UX 및 화면 디자인 설계
UI/UX Design Specification | v1.0 | 2026.11.26 | STEP 02~04 연계




    Explain-It
    Knowledge Lab
    나의 지식을 설명하고, 검증하고, 적용하는 학습 연구실



설계 목표
독립 설명을 먼저 제출하고, 근거 기반 AI 진단을 확인하며, 교정과 응용 검증으로 이어지는 흐름을 명확하게 제공한다. 일반
채팅창보다 학습 상태·평가 기준·다음 행동을 중심으로 화면을 구성한다.

  항목                               설계 결정


  사용자                              IT·AI·소프트웨어 전공 재학생 / 초기 데이터베이스 개념 3~5개


  환경                               React · TypeScript · Tailwind CSS / PC 및 모바일 웹


  핵심 화면                            UI-01~07 / PRD 화면 ID 유지


  기준                               STEP 02 PRD 6~9쪽, STEP 03 그래프·근거·복구, STEP 04 API 7~11쪽


  범위                               P0 학습 루프, P1 자기평가·리포트, P2 지연 인출, P3 음성·교수자 집계 제외



  이 문서는 설계 제안이다. 화면의 사용자 응답과 점수는 가상 데이터이며, 실제 구현·접근성 검사·사용자 테스트는 미수행이다. 공
  식 제출 양식과 인증 방식은 미확정이다.




Explain-It | STEP 05 UI·UX 설계 v1.0 | 내부 개발 기준                                               01
```

## Page 2

```text
EXPLAIN-IT / STEP 05 / 02



디자인 시스템
시각적 일관성을 유지하고 상태를 색상만으로 구별하지 않는다.




Primary #635BFF                          Midnight #101B35                          Teal #0F766E




Background #F4F6FB                       Surface #FFFFFF                           Text #334155



판정 토큰

  판정                                      텍스트 / 배경                              아이콘 및 표현


  일치 / MATCH                              #15803D / #DCFCE7                     체크 / 정확한 원리


  누락 / MISSING                            #92400E / #FEF3C7                     주의 / 부족한 원리


  오개념 / MISCONCEPTION                     #B91C1C / #FEE2E2                     오류 / 교정할 원리


  판정 보류 / HOLD                            #475569 / #E2E8F0                     물음표 / 근거 부족



레이아웃 및 타이포그래피

  토큰                             제안값


  Font                           Pretendard 또는 Noto Sans KR, system fallback / 본문 16px, 1.6 line-height


  Scale                          12 / 14 / 16 / 20 / 24 / 32px; 간격 4 / 8 / 12 / 16 / 24 / 32px


  Layout                         PC 240px 사이드바 + 최대 1200px 콘텐츠; 768px 미만 단일 열, 사이드바 접기


  Control                        버튼 최소 높이 44px, focus ring 2px + offset 2px; 오류는 문장과 연결


  Motion                         150~200ms 상태 전환, reduced-motion 설정 존중



  색상 대비 검증 목표: 일반 텍스트 4.5:1 이상, 큰 텍스트 및 주요 UI 경계 3:1 이상. 실제 브라우저에서 조합별 확인 필요. Primary
  위 흰색 작은 글자가 기준 미달이면 더 어두운 대체 색(#4F46E5)을 사용한다.




Explain-It | STEP 05 UI·UX 설계 v1.0 | 내부 개발 기준                                                             02
```

## Page 3

```text
EXPLAIN-IT / STEP 05 / 03



정보 구조 및 학습 흐름
7개 화면의 역할을 구분하되 학습 중에는 세션 흐름에 집중한다.



  UI-01 홈                               과목·개념 선택 / 시작·재개



  UI-02 자기설명                            질문·예상 점수·독립 답변



  UI-03 진단                              판정·근거·다음 행동



  UI-04 교정                              힌트·재설명 / 반복



  UI-05 응용                              새로운 독립 문항 / 평가



  UI-06 리포트                             개념별 이력 / 복습



  UI-07 자료 관리                           운영자만 접근 / 승인




화면 이동 정책

  조건                                   이동 및 행동


  초기 진입                                홈 → 세션 생성 → 질문 준비 완료 후 UI-02


  설명 제출                                접수 → 처리 상태 조회 → UI-03; 답변·근거 확인


  누락·오개념                               UI-03 → UI-04 → 재제출 → UI-03


  설명 통과                                UI-03 → UI-05; 이전 힌트 및 정답 숨김


  응용 실패                                UI-04 교정 후 새 독립 응용 문항


  보류 / 오류                              보류는 검토 요청, 기술 실패는 재시도; 별도 상태


  응용 완료 / 종료                           UI-06 결과 및 이력; 다음 학습 선택




Explain-It | STEP 05 UI·UX 설계 v1.0 | 내부 개발 기준                            03
```

## Page 4

```text
EXPLAIN-IT / STEP 05 / 04



UI-01 / UI-02 학습 시작
개념 선택과 독립 설명 입력. 평가용 정답은 제출 전에 노출하지 않는다.


  Explain-It / Database / 홈 / 학습 선택



   WORKSPACE               홈 / 학습 선택
                           오늘의 학습 | 데이터베이스
    홈 / 학습 선택

    자기설명                     Transaction
                             교정 필요 · 최근 세션 재개
    진단 결과

    자기 교정                    Atomicity
    응용 검증                    미검증 · 학습 시작

    학습 리포트
                             Isolation
                             응용 검증 완료 · 이력 보기


                                                                       학습 시작 / 재개



  Explain-It / Database / 자기설명



   WORKSPACE               자기설명
                           STEP 1 | 독립적으로 설명해 보세요
    홈 / 학습 선택

    자기설명                     질문
                             트랜잭션이 필요한 이유와 동작 원리는?
    진단 결과

    자기 교정                    예상 점수 (선택 / P1)
    응용 검증                    80 / 100점     ·   건너뛰기

    학습 리포트
                             나의 설명
                             여러 작업을 하나로 묶어 실행합니다. ...


                                                                       설명 제출




  UI-01: GET /courses, /courses/{id}/concepts, /me/progress. 진행 중 세션 ID는 서버 조회 결과에서 제공하도록 확장 필
  요. UI-02: POST /sessions, POST /sessions/{id}/attempts. 초안 저장·빈 입력 안내·제출 중 중복 방지.




Explain-It | STEP 05 UI·UX 설계 v1.0 | 내부 개발 기준                                                    04
```

## Page 5

```text
EXPLAIN-IT / STEP 05 / 05



UI-03 / UI-04 진단과 자기 교정
핵심 경쟁력이 가장 잘 보이는 화면. 진단과 학습자의 수정 과정을 분리한다.


  Explain-It / Database / 진단 결과



   WORKSPACE               진단 결과
                           최초 설명 #1 | 3/10점 (가상 예시)
    홈 / 학습 선택

    자기설명                     일치 · R1 / 2점
                             논리적 작업 단위 설명
    진단 결과

    자기 교정                    누락 · R4 / 1점
    응용 검증                    COMMIT의 역할 설명 부족

    학습 리포트
                             오개념 · R3 / 0점
                             롤백이 동시성 문제를 모두 해결한다고 설명


                                                                       교정 시작



  Explain-It / Database / 자기 교정



   WORKSPACE               자기 교정
                           STEP 2 | 힌트 1 / 3
    홈 / 학습 선택

    자기설명                     힌트 1
                             송금 실패와 동시 접근은 같은 문제일까요?
    진단 결과

    자기 교정                    최초 설명
    응용 검증                    이전 답변 원문 펼치기 (읽기 전용)

    학습 리포트
                             수정 설명
                             원자성과 격리성의 역할을 구분하여 작성


                                                                       재설명 검증




  UI-03: GET /evaluations/{id}; 실제 모든 루브릭 항목 표시. 근거 패널은 문서명·버전·페이지/링크·원문을 표시. UI-04:
  POST /sessions/{id}/hints + attempts. 3단계 후 해설 선택 또는 종료, 도움 이력 기록.




Explain-It | STEP 05 UI·UX 설계 v1.0 | 내부 개발 기준                                          05
```

## Page 6

```text
EXPLAIN-IT / STEP 05 / 06



UI-05 / UI-06 응용과 리포트
힌트 사용 이후의 정답 재현과 독립적인 응용 성공을 구분한다.


  Explain-It / Database / 응용 검증



   WORKSPACE               응용 검증
                           STEP 3 | 새로운 상황에 적용
    홈 / 학습 선택

    자기설명                     상황
                             남은 재고 1개에 두 사용자가 동시에 주문
    진단 결과

    자기 교정                    검증 질문
    응용 검증                    어떤 문제가 발생하며 어떻게 제어할까요?

    학습 리포트
                             독립 답변
                             이전 힌트 없이 개념을 적용해 보세요.


                                                                         응용 검증 제출



  Explain-It / Database / 학습 리포트



   WORKSPACE               학습 리포트
                           개념별 검증 단계 | 예시 데이터
    홈 / 학습 선택

    자기설명                     Transaction
                             재설명 성공 · 응용 검증 필요
    진단 결과

    자기 교정                    Atomicity
    응용 검증                    응용 검증 완료 · 지연 인출 예정

    학습 리포트
                             Isolation
                             판정 보류 · 검토 필요


                                                                         상세 학습 이력




  UI-05: GET /sessions/{id}, POST /sessions/{id}/attempts. 응용 루브릭 별도 적용, 이전 해설 숨김. UI-06: GET
  /me/progress, GET /sessions/{id}/attempts. 점수 추세는 동일 루브릭/단계끼리 비교하며 검증 단계는 숙달 확률이 아니다.




Explain-It | STEP 05 UI·UX 설계 v1.0 | 내부 개발 기준                                                   06
```

## Page 7

```text
EXPLAIN-IT / STEP 05 / 07



UI-07 운영자 관리
P0에서 승인 흐름은 필요하지만 화면 자체는 CLI/seed로 대체 가능하다.


  Explain-It / Database / 자료 관리



   WORKSPACE               자료 관리
                           운영자 전용 | 승인된 근거 및 평가 기준
    홈 / 학습 선택

    자기설명                     자료 v1
                             PDF · 페이지 · 문서 버전 · 출처
    진단 결과

    자기 교정                    루브릭 초안
    응용 검증                    5개 평가 항목 및 승인 근거 연결

    학습 리포트
                             승인 전 검토
                             출처 누락 / 충돌 / 문제·루브릭 정합성 확인


                                                                            검토 후 승인




운영자 정책

  항목                             요구사항


  자료 등록                          POST /admin/sources: 권한 확보 자료, 출처·버전 저장


  평가 기준                          POST /admin/rubrics: 개념·배점·핵심 항목·근거·문제 연결


  승인                             POST /admin/rubrics/{id}/approve: 검토되지 않은 항목 차단


  정정                             기존 평가 삭제 금지; 신규 평가 버전 및 변경 이유 보존


  미확정 계약                         관리자 목록/검토 요청 처리/승인 결과 조회 API는 STEP 06 전 추가 정의



학생 권한 보호
관리자 화면 및 API 모두 서버 역할 검사를 수행한다. 학생 화면에서는 승인 전 문서·정답 루브릭을 노출하지 않는다. 파일럿
참여 동의 및 데이터 삭제 경로를 마련한다.




Explain-It | STEP 05 UI·UX 설계 v1.0 | 내부 개발 기준                                         07
```

## Page 8

```text
EXPLAIN-IT / STEP 05 / 08



반응형 및 공통 컴포넌트
기능을 공유하면서 모바일 360px과 PC 1280px에서 사용성을 검증한다.



   Explain-It 메뉴                        Desktop / 1280px 기준

   설명 미션
   STEP 1 / 3                                            답변 / 질문                       근거 / 진단


   질문
   트랜잭션이란?


   나의 설명
   텍스트 입력 영역


   예상 점수
   선택 / P1


                                        Mobile: 세로 흐름, 근거는 펼침 패널
        설명 제출




컴포넌트 계약

  컴포넌트                                          입력 및 책임


  LearningLayout / StepIndicator                phase, run_status; 완료한 단계와 현재 단계를 분리


  AnswerEditor / ConfidenceInput                질문 ID별 초안, 0~100 선택값, 제출 잠금


  JudgmentCard / EvidencePanel                  verdict, score, reason, evidence; 보류·원문 출처


  HintPanel / AttemptHistory                    힌트 level, assisted, 이전 답변 읽기 전용


  ProgressCard / AsyncStatus                    검증 상태, 다음 행동, 로딩·오류·재시도


  Dialog / Toast                                종료 확인, 비차단 알림; 포커스 복원



  색뿐 아니라 텍스트/아이콘 사용, 키보드 순서·포커스·오류 연결, 화면 읽기 프로그램 안내, 200% 확대 및 360px 가로 잘림 검사
  를 수용 기준으로 설정한다.




Explain-It | STEP 05 UI·UX 설계 v1.0 | 내부 개발 기준                                                    08
```

## Page 9

```text
EXPLAIN-IT / STEP 05 / 09



API 연동 및 상태별 UX
Frontend는 서버가 반환한 현재 질문, version, phase, run_status, next_action을 기준으로 렌더링한다.


  상태 / 조건                                       UI 처리 및 행동


  INITIALIZING / RUNNING                        처리 중 안내, 중복 제출 차단, 세션 조회. 60초 초과 시 지연 안내, 실행 취소로 간
                                                주하지 않음


  WAITING_INPUT                                 서버가 제공한 질문 표시. 질문 ID별 초안 복원; 답변 제출 활성화


  REVIEW_REQUIRED / HOLD                        점수 미확정·검토 필요 표시; 오답 집계 제외, 평가 검토 요청


  FAILED_RETRYABLE                              답안 보존, 재시도 버튼; POST /sessions/{id}/retry


  COMPLETED / CLOSED                            결과·이력 보기, 신규 세션 선택; 기존 질문 제출 차단


  409 STALE_VERSION /                           최신 상태 다시 조회; 이전 초안 보관, 사용자 확인 없이 새 질문으로 전송 금지
  INVALID_QUESTION


  409 SESSION_BUSY /                            기존 실행 상태 확인; 키 재사용 불일치 시 오류 안내
  IDEMPOTENCY_CONFLICT


  401 / 403 / 422 / 429 / 503                   인증 재확인, 접근 금지, 필드 오류, 대기 후 재시도, 서비스 장애 각각 구분



클라이언트 상태 관리
TanStack Query로 서버 상태 조회/캐싱(신규 제안), React 상태로 입력 초안과 패널을 관리한다. POST 제출 전 멱등 키
를 생성하고 동일 요청을 재시도할 때만 같은 키를 유지한다. expected_version은 서버 응답 기준. 재접속 시 서버의 최신
상태를 먼저 조회한다.


  기존 STEP 04는 evidence ID 배열만 예시로 제공한다. UI에 필요한 문서명·버전·페이지·발췌·링크는 평가 응답에 권한 확인 후
  함께 제공하거나 별도 조회 계약을 추가해야 한다. GET 세션에 next_action, evaluation_id, hint level, 질문 및 version을 명시
  적으로 확정할 필요가 있다.




Explain-It | STEP 05 UI·UX 설계 v1.0 | 내부 개발 기준                                                    09
```

## Page 10

```text
EXPLAIN-IT / STEP 05 / 10



검증 기준 및 개발 인계
P0 학습 루프를 먼저 완성하고 화려한 시각화는 P1 이후 진행한다.


  테스트 ID                                  수용 기준


  UX-01 / FR01~04                         개념 선택부터 독립 답변 제출까지 가능; 정답 미노출, 빈 입력 차단


  UX-02 / FR05~06                         모든 평가 항목·근거 표시; 보류 시 총점 미확정, 검토 요청


  UX-03 / FR07~09                         힌트 3단계·재설명·새 응용 문항; 독립/도움받은 시도 구분


  UX-04 / FR10,15                         새로고침/네트워크 오류/중복 클릭 시 원문 보존 및 중복 저장 없음


  UX-05 / FR11~14                         자기평가 선택, 동일 척도 비교, 개념별 상태/복습 표시; 데이터 없음 처리


  UX-06 / NFR06                           360px / 1280px, 키보드 탐색, 대비 및 200% 확대 검증


  UX-07 / NFR01~03                        타인 세션 및 관리자 차단; 개인정보·정답·미승인 출처 미노출



STEP 06 구현 순서
1. 디자인 토큰·레이아웃·API 타입 → 2. UI-01/02 세션 및 답변 → 3. UI-03 진단·근거 → 4. UI-04/05 교정·응용 → 5.
세션 재개 및 장애 테스트 → 6. UI-06 리포트 및 UI-07 승인 기능(또는 CLI).


미결사항
인증 제공사, 초안의 로컬 보관 기간 및 삭제 정책, 근거 조회 응답, 진행 중 세션 조회 계약, 운영자 검토 처리 API, 승인된 실
제 루브릭·자료는 구현 전에 확정한다. 화면 시안은 실제 사용자 테스트 및 접근성 검사를 수행한 결과가 아니다.


  내부 기준 문서: STEP 02 상세 프로젝트 기획서 v1.0 6~9쪽; STEP 03 시스템 및 AI Agent 아키텍처 v1.0 4~10쪽; STEP 04
  데이터베이스 ERD 및 API 설계서 v1.0 6~11쪽. 직접 텍스트 확인 후 화면과 연동 계약을 작성했다.




Explain-It | STEP 05 UI·UX 설계 v1.0 | 내부 개발 기준                                                10
```
