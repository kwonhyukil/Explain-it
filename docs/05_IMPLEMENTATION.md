# 구현 및 운영 명세 (STEP06)
원본 [STEP06](reference/STEP06.pdf). Phase별 작업 ID는 tasks/BACKLOG.md.

## 스택 및 구조
React/TS/Vite/Tailwind/TanStack Query/Recharts; Python/FastAPI/Pydantic/LangGraph; PostgreSQL/SQLAlchemy2/Alembic/Postgres Checkpointer; Docker Compose; Pytest/Vitest/Playwright. 호환 가능한 버전 조사 후 lockfile 생성. 모델/인증은 승인 후 확정.

```text
apps/web/src/{components,features,pages,hooks,api,types,styles}
apps/api/app/{routers,services,repositories,models,schemas,workflows/nodes,knowledge,prompts,workers}
apps/api/migrations/
apps/api/tests/
content/seed/
compose.yaml
.env.example
README.md
```
서비스 web/api/worker/db; 단일 worker, DB named volume 및 healthcheck, migration 완료 후 api/worker. /health/live, /health/ready. env: DATABASE_URL, CHECKPOINT_DATABASE_URL, LLM_API_KEY, LLM_MODEL, AUTH_SECRET, CORS_ORIGINS. API 키는 서버 전용. 실행 명령은 구현한 compose 및 README를 실제 검증 후 기록.

## 구현 순서
A 환경+health; B migration/seed/평가 정책; C Graph/LLM adapter/근거 검증/interrupt; D 인증/API/큐/복구; E UI 연결; F 실제 DB + fake LLM E2E, 실제 LLM smoke, 복구. UI는 계약 확정 후 병렬 진행 가능. P0 완료 증거 없으면 파일럿 보류. 일정 부족 시 P1/P2 축소, P0 근거/권한/기록 보존 유지.

## 큐 운영
PENDING claim은 짧은 트랜잭션. RUNNING 복구 시 기존 worker 종료 확인 및 DB/checkpoint 대조. 저장 완료한 평가를 재사용; 신규 평가 버전은 의도적 정정만. 여러 worker 확장은 lease/fencing 별도 검증 전 금지. hint 요청은 대기 질문에서 별도 도움 노출 기록, Graph resume 금지. 힌트 3단계, 최대 교정 5회는 제안 정책. 보류 세션 종료 후 정정/새 세션 검증. 사용자 close는 통과 아님.

## 개발 인계
팀 A AI/backend, 팀 B frontend/integration. PR 단위 변경, 계약 변경 양쪽 검토. 테스트 결과와 변경 사유를 STATUS.md에 기록. STEP07은 실제 작동 및 승인 자료 확보 후 시행.
