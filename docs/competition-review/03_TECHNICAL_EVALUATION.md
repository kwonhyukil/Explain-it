# 03 · v4.2 구현 범위와 기술 평가

2026-12-12 · E=qual · main `282a213` · Phase 0, 2, 5, 6 정적 검토

**개인 학습 연습용으로는 일관된 구조다. 공식 성적이나 학급 통계로 해석하기에는 신뢰 경계가 좁다.** 모델이 제시한 후보를 서버가 검사해도 점수와 학습 상태는 브라우저에서 완성한다. 응용 도중 교재 근거와 직전 피드백도 열람할 수 있다.

파일명 앞의 W는 `apps/web/src/`, A는 `apps/api/app/`이다. 위치는 이 커밋의 줄 번호다. 아래 상태는 소스에서 확인한 범위이며, 실행한 세부 경로만 [브라우저 검토](04_UI_UX_EVALUATION.md)와 [시험 기록](06_TEST_AND_SECURITY_REPORT.md)의 결과에 따라 VERIFIED로 읽는다. 동작하는 화면과 실제 모델 품질을 분리한다.

## 1. 무엇이 제출물에 들어 있는가

|영역|상태|근거와 해석|
|---|---|---|
|기본 진입|IMPLEMENTED|W App.tsx 44–54, 172–175, main.tsx 36–45. 새 탭 기본값은 live이며 같은 탭에 저장된 모드가 우선한다. 설정에서 바꾼 뒤 새로고침만으로 live로 돌아온다고 가정하면 안 된다.|
|실행 환경|IMPLEMENTED|루트 package.json의 npm workspace와 apps/web/package.json이 React 19, TS, Vite, PDF.js, Vitest, Playwright를 구성한다. apps/api/pyproject.toml은 Python 3.13 이상 3.15 미만, FastAPI, HTTPX, psycopg, pytest를 사용한다. 패키지 고정은 package-lock.json과 apps/api/uv.lock에서 관리한다.|
|실행 경계|IMPLEMENTED|README.md 118–146의 API 실행은 apps/api에서 `uv run uvicorn app.main:app --port 8000`, 웹은 루트 `npm run dev`다. apps/web/vite.config.ts 5–15에서 /api를 기본 127.0.0.1:8000으로 전달한다. .env.example 6–13, 25–34, 48–50은 서버 설정 예시다. 서버 프로세스가 실제로 읽는 환경과 파일의 존재 여부는 별개다.|
|실제 Gemini|BLOCKED|A local_routes.py 471–494. 동의, 프로젝트 확인, 서버 키가 필요하다. 이번 평가에서는 실모델 정확도와 지연·비용을 판단하지 않는다.|
|경진대회 B 경로|MOCK ONLY|W pages/DemoPage.tsx 8–18, components/settings/DemoSettings.tsx 168–189, services/learningService.ts 129–140. DB ACID 예시로 진행한다. W features/evaluationSource.ts 108–146은 직접 평가와 시연용 진행 결과를 구별한다. 자유 입력에는 참고 시나리오 결과가 있어도 개인 평가로 합산할 수 없다.|
|단일 대화 화면|PARTIAL|W pages/SessionPage.tsx 646–652에서 live이면서 자기점검이 아니고 입력 대기 또는 결과 표시 중일 때만 사용한다. HOLD는 1748–1770의 별도 화면, 완료는 별도 결과 화면이다. 과거 버전의 상세 진단 카드를 그대로 시연하면 v4.2 대화 화면과 달라진다.|
|역할별 계정·학급·검토 큐|NOT IMPLEMENTED|W main.tsx 45, pages/InstructorPage.tsx 4–7, pages/InstructorDashboard.tsx 230–284. 로컬 리포트와 보류 안내는 있다. 로그인한 교수자에게 타 기기의 학생 기록을 모아 검토 의뢰를 전달하는 경로는 확인되지 않는다.|

AGENTS.md의 무비용 데모 원칙과 docs/09의 시뮬레이션은 B 경로 평가에 적용했다. README의 v4.2, docs/17의 시연 설명, docs/18–19의 과거 PDF·Ollama 구현과 tasks/STATUS.md의 종전 기록은 비교 자료다. docs/01–07의 승인 자료, 서버 판정, PostgreSQL·Graph 및 운영 권한 설계는 현재 기본 PDF 흐름의 구현 증거로 채택하지 않았다. apps/web/AGENTS.md의 핵심 행동 1~2개, 1단 집중 배치는 기본 대화 화면에 반영돼 있다.

## 2. 한 학생의 기록을 따라간 7단계

|단계|구현과 실제 분기|제약과 확인할 사항|
|---|---|---|
|1 자료 등록 · PARTIAL|W components/materials/PdfUploadDropzone.tsx 53–88 → services/documentService.ts 340–385, 411–449, 520–533 → services/pdfStudioPipeline.ts 342–420, 474–519, 559–623. PDF.js로 추출한 문단을 색인한 뒤 blueprint를 요청한다. Gemini 실패 시 예외를 전파한다.|확장자, 0바이트, 20 MiB 초과, 헤더, 파싱 실패를 나눈다. 200쪽까지만 추출한다. 스캔은 필기·키워드 대안이 있으며 OCR은 제공하지 않는다. 중복 자료는 로컬에 저장된 개념으로 바로 이동할 수 있다. 서버 색인이 그대로 있는지는 별도 확인이 필요하다.|
|2 역설명 · IMPLEMENTED|W pages/MaterialDetailPage.tsx 121–148, 169–193, pages/SessionPage.tsx 434–465, 743–769. 기본 경로에서는 질문과 빈 입력란을 보여주고 입력마다 초안을 저장한다. 기준 준비는 승인된 자료에서 선행할 수 있다.|첫 제출 전 교정용 힌트·결과는 표시하지 않는다. 자료 자체 열람이나 외부 AI 작성 문장 붙여넣기는 판별하지 못한다. 제출 전 15자 판정 조건도 입력창에서 드러나지 않는다.|
|3 진단 · PARTIAL|W services/learningService.ts 153–265, 339–407 → A local_routes.py 772–843 → workflow/orchestrator.py 517–531, 598–620 → W services/LocalAIService.ts 1041–1077, services/PolicyEngine.ts 9, 156–232. 기준 가중치 합산 80점 이상, 필수 충족, 오개념 없음 및 보류 사유 없음이 통과 조건이다.|15자 미만, 근거 충돌, 일부 부적합 근거 등은 총점·통과 null이다. 자료에 어떤 개념이 정말 필수인지, 답변이 그 개념을 실제 이해했는지는 [AI 검토](05_AI_RELIABILITY_EVALUATION.md)와 별도로 사람 대조가 필요하다.|
|4 힌트 · IMPLEMENTED|W pages/SessionPage.tsx 658–668, 702–731, 748–752. 보완 항목 최대 두 개로 질문하고 REVISE에서 L1 원리·결과 구분, L2 첫 항목 연결, L3 원문 위치와 조건 변화 예시를 순서대로 연다.|정답 전체를 곧장 주지는 않는다. 항목과 인용이 없으면 일반 문구로 돌아간다. 세 단계는 템플릿이다. PolicyEngine.ts 218–224의 통과·재시도 요약은 고정 문구여서 대화 중 오개념과 누락의 차이가 결과 화면보다 덜 선명하다.|
|5 교정 · IMPLEMENTED|W services/learningService.ts 169–213에서 원래 EXPLAIN 계약 ID·버전과 자료를 제한하고 찾지 못하면 중단한다. W scenarioEngine.ts 789–865는 HOLD 전진 금지, 재교정, 첫 통과 시 교정 건너뛰기를 구분한다. W features/evaluationSource.ts 351–403에서 이전 오개념은 같은 항목 MATCH일 때만 해결로 센다.|재시도는 고정 횟수 도달 시 검토 필요로 보류할 수 있다. 교수자에게 자동 전달되지는 않는다. 첫 설명에서 이미 통과했으면 AFTER가 없을 수 있다.|
|6 신규 적용 · PARTIAL|A evaluation/local_contracts.py 950–1006에서 설명 계약을 먼저 확정하고 별도 응용 기준의 근거가 맞으면 추가 계약을 만든다. W services/learningService.ts 195–255, 379–389 및 scenarioEngine.ts 616–654에서 새 질문과 transfer 범위를 사용한다.|문항이 비면 응용 없이 완료할 수 있다. 같은 질문의 단순 문자열 비교만으로 새로운 맥락을 보장할 수 없다. 실패 시 scenarioEngine.ts 827–841은 다음 교정 단계가 없으면 동일 단계로 돌아간다. 별도 교정 후 다른 응용을 자동 출제하는 T06과 다르다. 힌트 버튼은 없어도 앞선 대화와 교재 근거는 남는다.|
|7 기록 · PARTIAL|W scenarioEngine.ts 509–567, storage.ts 501–553, components/learning/LearningResult.tsx 62–67, 112–166. 첫 설명·마지막 교정·최근 응용을 나누고 남은 약점과 해결 항목을 분리한다. W pages/InstructorDashboard.tsx 168–232, 254–276은 세션·단계별 최신 Gemini 비예시 결과를 그룹으로 집계하고 가상 자료를 별도로 표시한다.|세션 수나 시도 수를 학생 수로 읽으면 안 된다. 동일인 장기 추적, 실제 학급의 공통 오개념, 지속 학습 효과는 확인할 수 없다. 보류 분모와 힌트 사용은 아래 D1·D2 참조.|

## 3. 구현 품질과 유지 비용

**프론트엔드.** App.tsx 320–355가 앱 동작을 연결하고 scenarioEngine과 PolicyEngine이 전이와 판정을 분리한다. phase·scope 타입 및 후보 배열 검사는 장점이다. LocalAIService.ts 1041의 타입 단언 자체는 런타임 검증이 아니므로 이후 정책과 서버 검증이 중요하다. SessionPage.tsx는 1,859줄이며 646–790의 대화 렌더링과 791줄 이후의 상세 학습·기준 편집·음성·오류 UI가 공존한다. 같은 결과가 노출되는 방식이 모드별로 달라 변경 시 회귀 비용이 크다. 제출 전에는 모드별 설명만 정확히 맞추고 화면 분리는 대회 이후가 적절하다.

**상태·성능·접근성.** SessionPage.tsx 534–540의 즉시 제출 잠금, learningService.ts 365–376의 응답 직전 상태 재검사는 유용하다. 317–339의 350ms 이벤트 조회는 모델 호출과 별개다. LocalAIService.ts 613–687은 진행 중 blueprint 요청을 공유한다. 반면 초안 한 글자마다 mockService.ts 23–43, 104–122와 storage.ts 530–553을 거쳐 전체 상태를 직렬화한다. 긴 세션은 대화 전체도 다시 순회한다. 대량 기록에서 입력 지연이나 동시 탭의 덮어쓰기는 가능성만 확인했다. 명시적 label, progress, aria-live, role=alert, 키보드 접근 가능한 대화 영역은 장점이다. 응답 추가 시 스크린리더의 실제 낭독과 모바일 가상 키보드는 별도 검증 대상이다.

**백엔드.** A main.py 165–197, 218–276, 279–328에서 소비량·HTTP 클라이언트·요청 크기를 관리한다. local_routes.py 54–160의 Pydantic 입력과 471–494의 공급자 선택, workflow/orchestrator.py의 검색·검증, providers/gemini.py 114–141, 184–233의 제한된 재시도와 예외 처리는 분리되어 있다. HTTP는 비동기이며 연결/읽기/쓰기/풀 대기 기본값은 각각 5/25/10/5초다. 이는 총 대기 상한이 아니다. retrieval/document_store.py 151–173, 245–323의 단일 SQLite 연결과 잠금은 소규모 로컬 사용에 적합하나 동기 저장의 부하 영향은 미측정이다. API 계약, 모델 후보, UI 전이를 나눠 테스트할 수 있지만 실제 모델 오판은 별도 검증해야 한다.

**레거시 비용.** A main.py 496–569의 정적 평가와 local_routes.py 772–843의 자료 평가가 공존한다. 후자에서 Gemini 분기는 임베딩 서비스와 재정렬기를 끄며, W services/pdfStudioPipeline.ts 474–513도 임베딩을 생략한다. 대회 기본 동선에 Ollama나 GPU 설치를 전제할 이유가 없다. 반면 local이라는 이름이 붙은 API와 서비스에 Gemini도 의존하므로 일괄 삭제는 위험하다. 대규모 개편보다 기본 경로의 성공·실패 계약 시험과 안내를 먼저 유지한다.

## 4. 데이터 신뢰성과 방어 설정

아래는 소스상 조건을 따라간 검토다. 실제 정보 노출이나 공격 성공을 보고하지 않는다. 확인법은 합성 기록 또는 코드 대조로 제한한다.

|ID·심각도|조건과 영향|안전한 확인법 및 위치|권장 조치|
|---|---|---|---|
|D1 중간 · 보류 분모|응용 기록은 보류를 제외하기 전에 count가 증가한다. 통과 1건과 보류 1건이면 화면상 1/2로 읽혀 미확정을 실패로 오인할 수 있다.|W pages/InstructorDashboard.tsx 189–197, 255–260의 증가 순서와 표시 문구를 대조한다. 이는 가정 사례다.|확정 건의 통과와 보류 건을 따로 쓰거나 전체 시도 분모임을 명시한다.|
|D2 중간 · 독립성|W features/evaluationSource.ts 159–165는 예시 답변 여부로 독립을 판단한다. 교정 힌트 사용 여부나 외부 작성 여부를 보증하지 않는다. 응용 중 기존 피드백도 볼 수 있다.|W scenarioEngine.ts 536–537의 assisted·hintCount와 pages/InstructorDashboard.tsx 168–175의 필터, pages/SessionPage.tsx 702–751의 렌더 조건을 비교한다.|비예시 기록이라고 설명한다. 독립 평가를 목표로 할 때 도움별 집계와 응용 중 이전 근거 접기를 검토한다.|
|D3 높음 · 공유 PC 사용 시|같은 브라우저 프로필에 초안·답변과 백업이 지속되고 교수자 화면도 앱 상태를 직접 읽는다. 단일 SQLite 색인은 사용자별 계정 경계가 없다. 과목·문서 구분만으로 학생별 접근 제어를 보장할 수 없다.|W pages/InstructorPage.tsx 4–7, storage.ts 501–553, A retrieval/document_store.py 91–95, 171–210의 저장 위치와 소유자 필드를 읽는다.|발표는 전용 프로필과 합성 자료로 한정한다. 다중 사용자 운영 전 소유권·역할·보존 및 삭제 정책을 검증한다.|
|D4 높음 · 공식 성적 사용 시|후보는 서버에서 검증하나 최종 점수와 이동은 클라이언트가 계산한다. 교수자 통계의 독립 인증 자료가 없다.|W services/LocalAIService.ts 1061–1077, services/PolicyEngine.ts 209–233, scenarioEngine.ts 785–881의 책임을 대조한다.|형성적 피드백으로만 소개한다. 성적에 쓰려면 서버 판정·이력과 승인 기준이 선행돼야 한다.|
|D5 중간 · 보관 및 동시성|자료는 작업 저널과 Web Locks를 쓰지만 세션 변경은 전체 상태 읽기·쓰기 방식이다. 분리된 저장소 중 하나만 복원되거나 두 탭이 경합하면 불일치 가능성이 있다.|W services/materialOperationService.ts 376–416, 482–515와 services/mockService.ts 23–43, storage.ts 530–553, services/LocalAIService.ts 488–491의 범위를 비교한다.|발표용 한 탭에서 자료·세션·서버 색인을 함께 점검한다. 후속으로 충돌 감지와 저장 실패 복구를 시험한다.|
|D6 중간 · 공개 운영 시|로컬 접속 가드와 동의 플래그, 프로세스별 할당량은 개별 사용자 인증·프로젝트 전체 과금 통제와 범위가 다르다.|A security.py 231–256, local_routes.py 213–223, 471–494, main.py 256–258, 530–550. 정적 평가의 IP 제한을 모든 자료 API에 적용됐다고 말하지 않는다.|발표 서버를 로컬에 한정하고 실모델 사용 전 프로젝트 한도를 별도 확인한다.|

**확인된 방어와 잔여 위험**

- W components/materials/PdfUploadDropzone.tsx 55–58, services/learningService.ts 106–116은 추출 텍스트와 답변 전송을 구분한다. 세션별 동의가 저장되는 동안 매 답변마다 재확인하지 않는다. 개인정보를 자동 검출·삭제한다고 광고할 근거는 없다.
- A main.py 210–215, 269–276의 기본 CORS는 localhost와 127.0.0.1의 5173·4173으로 제한된다. 기본 요청 크기는 32 KiB, 색인 4 MiB다. PDF 파일 20 MiB 제한과 추출 후 요청 본문 제한은 다른 검사다. A providers/gemini.py 114–141의 사용량 로그에는 요청 ID, 모델, 상태, 지연, 토큰 수 등만 남긴다. 프록시·호스팅 전체 로그 무노출을 입증한 것은 아니다.
- A evaluation/pdf_blueprint.py 277–300의 자료 경계와 workflow/orchestrator.py 598–620의 후보 재검사·인젝션 방어는 단계가 다르다. 자료가 평가 기준 자체에 미치는 의미상 영향까지 차단된다고 볼 수 없다. 학생 문장과 근거는 W pages/SessionPage.tsx 707–730에서 React 텍스트로 렌더링한다. 이 경로에서 직접 HTML 삽입은 확인되지 않았다. 전체 XSS 안전 인증은 수행하지 않았다.
- W services/LocalAIService.ts 326–333의 네트워크·인증·한도별 메시지, pages/SessionPage.tsx 758–780의 재시도와 별도 체험 이동은 합리적이다. 요청 취소나 새로고침이 이미 제공자에게 도달한 호출의 비용을 되돌린다는 보장은 없다.
