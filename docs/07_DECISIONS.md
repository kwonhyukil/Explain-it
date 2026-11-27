# 결정 및 미결 사항
상태: `PROPOSED`(설계 제안), `OPEN`(팀 확인 필요). 기존 대화와 PDF의 통합 기준은 확정된 제품 구현 또는 사용자 승인으로 간주하지 않는다.

| ID | 결정/문제 | 상태 | 근거/처리 |
|---|---|---|---|
| D01 | STEP06 통합 계약 우선 | PROPOSED | 원본 STEP06 p2, 이후 변경 기록 |
| D02 | 승인 문제 풀, 범용 생성 제외 | PROPOSED | STEP06 p2 |
| D03 | Resume은 attempt_id만 | PROPOSED | STEP06 p2; STEP03 답변 원문 예시 대체 |
| D04 | 힌트는 Graph 재개 없이 별도 노출 | PROPOSED | STEP06 p2/5; generate_hint Node와 별도 API 역할 구분 |
| D05 | REVISE + correction_target | PROPOSED | STEP06 p2; 응용 실패 시 다른 문제 |
| D06 | 단일 worker, DB 큐 | PROPOSED | STEP06 p3/5; checkpoint와 업무 DB 비원자성 |
| D07 | 보류 정정은 새 평가 버전, 새 세션 | PROPOSED | STEP06 p2 |
| D08 | 최대 교정 5회, 개념별 활성 세션 1개 | OPEN | STEP06 제안, 팀 결정 |
| D09 | 파일럿 계정, 토큰, 비밀번호 해시 | OPEN | 인증/만료/역할/삭제/개인정보 정책 필요 |
| D10 | 모델·버전·비용/시간·데이터 처리 | OPEN | 외부 API 전송 승인, lockfile |
| D11 | 실제 강의자료/공식 DBMS 버전/루브릭/문제 승인 | OPEN | 권한 확보 및 승인 담당자 필요; fixture는 별도 |
| D12 | 19개 테이블 중 review_requests | PROPOSED | STEP04 p11 추가 제안까지 포함하여 19개 |
| D13 | schema 보완: correction_target, 종료 사유, 자격정보, 큐 claim 정보 | OPEN | STEP06 계약에 맞춰 migration 및 OpenAPI 전 동결 |
| D14 | 새로고침 시 브라우저 초안 영속화 | OPEN | 메모리 기본, 개인정보 정책 후 적용 |
| D15 | 공식 대회 양식/심사기준 및 파일럿 참가자 | OPEN | 확인 필요 |

추가 개발 판단: `prepare_correction` 역할명과 Phase별 작업 ID는 Codex 인계를 위해 이번 패키지에서 제안했다. 실제 Graph node/API 변경은 구현 전 기록. 모호한 부분은 원문 확인 후 결정 로그에 추가하고 보안·개인정보·평가 승인 등 중요한 미결 사항은 사용자/팀 승인 전 실데이터 실행하지 않는다.
