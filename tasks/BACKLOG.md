# 작업 목록

모든 작업 초기 상태: TODO. 게이트를 통과한 경우만 STATUS 및 체크박스 갱신.

| ID | Phase | 우선 | 작업 | 의존 | 완료 기준 |
|---|---|---|---|---|---|
| A01 | A | P0 | 프로젝트/Git/환경 조사 | - | 기존 변경 보존, 버전 및 실행환경 기록 |
| A02 | A | P0 | Monorepo 및 lockfile, Compose, env, health | A01 | 빈 환경 시작, health 확인 |
| B01 | B | P0 | 19개 업무 테이블/migration | A02 | 실제 DB upgrade, 제약 테스트 |
| B02 | B | P0 | 루브릭 정책 및 평가 도메인 | B01 | T02/T03, 점수와 분기 단위 테스트 |
| B03 | B | P0 | 자료/질문/루브릭 버전 및 승인 seed | B01 | T01, 승인 없는 fixture 격리 |
| C01 | C | P0 | LLM adapter/fake 및 근거 검증 | B02,B03 | T04, 잘못된 출력 및 근거 차단 |
| C02 | C | P0 | Graph/interrupt/checkpointer/routing | C01 | T05/T06, 재개 통합 테스트 |
| D01 | D | P0 | 인증, 권한, OpenAPI 동결 | B01 | T09, 계약·권한 테스트 |
| D02 | D | P0 | 세션/attempt/queue/worker | C02,D01 | T07/T08, 중복·복구 |
| D03 | D | P0 | 힌트/평가/정정/close/retry API | D02 | T03/T05/T10 |
| E01 | E | P0 | UI shell 및 홈/설명 | D01 | UI01/02, 360px 및 API 연동 |
| E02 | E | P0 | 진단/교정/응용/오류 상태 | D03,E01 | UI03~05, T05/T06/T10/T11 |
| F01 | F | P0 | 실제 DB + fake LLM E2E | D03,E02 | T01~T11, 로그 확보 |
| F02 | F | P0 | 실제 LLM 및 사람 검토 smoke | F01 | T12, 승인·비용·정책 확인 |
| F03 | F | P0 | README/릴리스 게이트 | F01,F02 | 실행 절차 및 증거 기록 |
| P101 | P1 | P1 | 자기평가/리포트 | F03 | FR11/12 실제 데이터 |
| P102 | P1 | P1 | 파일럿 및 결과 분석 | P101 | 동의/실측, 한계 보고 |
| P201 | P2 | P2 | 지연 인출/복습/발표 안정화 | P102 | FR13/14, 실제 경과 시간 |

## 체크리스트
- [x] A01 — 프로젝트/Git/환경 조사
- [ ] A02 — Monorepo 및 lockfile, Compose, env, health
- [ ] B01 — 19개 업무 테이블/migration
- [ ] B02 — 루브릭 정책 및 평가 도메인
- [ ] B03 — 자료/질문/루브릭 버전 및 승인 seed
- [ ] C01 — LLM adapter/fake 및 근거 검증
- [ ] C02 — Graph/interrupt/checkpointer/routing
- [ ] D01 — 인증, 권한, OpenAPI 동결
- [ ] D02 — 세션/attempt/queue/worker
- [ ] D03 — 힌트/평가/정정/close/retry API
- [ ] E01 — UI shell 및 홈/설명
- [ ] E02 — 진단/교정/응용/오류 상태
- [ ] F01 — 실제 DB + fake LLM E2E
- [ ] F02 — 실제 LLM 및 사람 검토 smoke
- [ ] F03 — README/릴리스 게이트
- [ ] P101 — 자기평가/리포트
- [ ] P102 — 파일럿 및 결과 분석
- [ ] P201 — 지연 인출/복습/발표 안정화

기존 풀스택 게이트: A02 BLOCKED. 웹 빌드와 로컬 HTTP 응답은 통과했으나 API lockfile·테스트와 DB/Compose health가 검증되지 않았다. B01 의존성은 미충족이다. 이 게이트는 아래 Demo First 작업의 선행 조건이 아니다. 세부 결과는 STATUS.md를 따른다.

## Demo First 우선 작업 (2026-11-26 사용자 지시)

위의 원래 풀스택 A01~F03은 향후 실제 서비스 개발 목록으로 보존한다. 현재 시연 목표에는 아래 목록을 우선 적용한다. 완료 표시는 실제 증거가 확보된 경우에만 갱신한다.

| ID | Phase | 작업 | 상태 | 남은 게이트 |
|---|---|---|---|---|
| DA | A | 프론트엔드 환경·Knowledge Lab 디자인 시스템 | DONE | 빌드·1280px/360px 화면 확인 |
| DB | B | 데이터 모델·Mock Service·8개 시나리오 | DONE | 단위 테스트 14개 및 빌드 증거는 STATUS 참조 |
| DC | C | 홈·개념 선택·자기설명 | DONE | 데스크톱·모바일 E2E 확인 |
| DD | D | 진단·근거·힌트·교정·응용 | DONE | 8개 시나리오 E2E 확인 |
| DE | E | 기록·LocalStorage·분석·초기화 | DONE | 새로고침·재개·초기화 E2E 확인 |
| DF | F | 시연 품질·Playwright·접근성·콘솔 | IN_PROGRESS | 전체 접근성·정적 호스팅·빈 환경 설치 미검증 |

### Demo First 체크리스트

- [x] DA — 프론트엔드 환경·Knowledge Lab 디자인 시스템
- [x] DB — 데이터 모델·Mock Service·8개 시나리오
- [x] DC — 홈·개념 선택·자기설명
- [x] DD — 진단·근거·힌트·교정·응용
- [x] DE — 기록·LocalStorage·분석·초기화
- [ ] DF — 시연 품질·Playwright·접근성·콘솔
  - [x] Chromium 데스크톱·모바일 E2E 22개 통과
  - [x] 1280px·360px 대시보드 시각 확인
  - [ ] 빈 환경 `npm ci` 검증
  - [ ] 전체 접근성 감사
  - [ ] 실제 정적 호스팅 검증

데모에서 실제 백엔드·LLM·인증·DB를 구현하지 않는 것은 사용자 지정 범위다. 이전 A02 BLOCKED는 실제 서비스 개발 게이트로 남기며 데모 진행의 의존성으로 사용하지 않는다.
