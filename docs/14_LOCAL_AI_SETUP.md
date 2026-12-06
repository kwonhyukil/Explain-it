# Explain-It v3.5 로컬 AI & RAG 설치·실행 가이드 (RTX 5060 8GB 기준)

이 문서는 외부 유료 AI API(Gemini/OpenAI) 없이 내 PC에서 **Ollama + 로컬 RAG(BM25 + 벡터 + 선택형 CPU Reranker)**로 Explain-It v3.5를 실행하는 방법을 안내합니다.

> **안내**: 기본 모드인 **체험 모드(Mock)**와 **PDF/텍스트 자기점검**은 백엔드나 Ollama 없이 프론트엔드 단독(`npm run dev`)으로 100% 동작합니다. 아래 설치는 **'로컬 AI' 모드**를 사용할 때만 필요합니다.

---

## 1. 권장 사양 및 검증 환경

| 항목 | 실측 검증 환경 |
| --- | --- |
| OS | Windows 11 (PowerShell 5.1+) |
| GPU | NVIDIA GeForce RTX 5060 (8GB VRAM · Driver 596.71 · CUDA 13.2) |
| RAM | 32GB (가용 ~14GB) |
| Runtime | Node.js 24+, Python 3.14 (`uv`), Ollama 0.40+ |

> **RTX 5060 8GB VRAM 주의사항**: Windows 데스크톱·브라우저·IDE가 이미 약 2.5~3.0GB VRAM을 점유하는 환경에서는 실제 가용 VRAM이 약 5.0GB 내외입니다. 따라서 `qwen2.5:3b` 또는 `qwen3:4b` 계열은 GPU 100% 적재로 쾌적하게 동작하지만, `qwen2.5:7b`(~4.7GB)는 컨텍스트와 함께 적재 시 일부 레이어가 CPU로 오프로딩(partial offload)되거나 응답이 느려질 수 있습니다. 상세 실측 결과는 [15_MODEL_BENCHMARK.md](15_MODEL_BENCHMARK.md)를 참고하세요.

---

## 2. Ollama 설치 및 로컬 전용 실행

1. [Ollama](https://ollama.com)를 설치합니다.
2. **클라우드 모델 라우팅을 완전히 차단(`OLLAMA_NO_CLOUD=1`)**하고 loopback(`127.0.0.1:11434`)으로 실행합니다.

```powershell
$env:OLLAMA_NO_CLOUD = "1"
$env:OLLAMA_HOST = "127.0.0.1:11434"
ollama serve
```

3. 권장 로컬 평가 모델과 임베딩 모델을 다운로드합니다.

```powershell
# 경량 고속 평가 모델 (RTX 5060 8GB 권장 기본값)
ollama pull qwen2.5:3b

# 고정밀 비교용 모델 (가용 VRAM 여유가 충분할 때 선택)
ollama pull qwen2.5:7b

# 다국어(한국어·일본어·영어·코드) 로컬 임베딩 모델
ollama pull bge-m3
```

설치 확인:

```powershell
ollama list
```

---

## 3. FastAPI 로컬 백엔드 실행

```powershell
cd apps/api
uv sync
```

선택적으로 벡터 검색 가속(`numpy`)과 CPU 신경망 Reranker(`BAAI/bge-reranker-v2-m3`)를 활성화하려면 아래 패키지를 추가 설치합니다. (미설치 시에도 서버는 정상 기동하며 `hybrid_only`로 자동 폴백합니다.)

```powershell
# 벡터 코사인 검색 가속
uv pip install numpy

# 선택형 CPU Reranker (RTX 5060 VRAM을 Ollama에 온전히 남기기 위해 CPU wheel 권장)
uv pip install torch --index-url https://download.pytorch.org/whl/cpu
uv pip install sentence-transformers

# 런타임 자동 다운로드는 차단(local_files_only=True)되어 있으므로 필요 시 최초 1회 명시적 사전 캐시
.\.venv\Scripts\python.exe -c "from sentence_transformers import CrossEncoder; CrossEncoder('BAAI/bge-reranker-v2-m3', device='cpu')"
```

백엔드 실행:

```powershell
$env:OLLAMA_NO_CLOUD = "1"
$env:OLLAMA_BASE_URL = "http://127.0.0.1:11434"
$env:LOCAL_AI_MAX_CONCURRENT = "1"
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

> `.env.example`을 참고하여 필요 시 `.env`에 환경 변수를 설정할 수 있습니다. 로컬 전용 API는 기본적으로 `127.0.0.1` / `localhost` 요청만 허용하며, `LOCAL_API_TOKEN`을 설정하면 `X-Explain-It-Local-Token` 헤더 검증이 추가로 활성화됩니다.

---

## 4. 프론트엔드 실행 및 로컬 AI 사용 흐름

```powershell
npm install
npm run dev
```

브라우저에서 `http://localhost:5173`을 열고 다음 순서로 사용합니다.

1. **이용 방법 · 설정 (`/guide`)**:
   - **Ollama 연결됨** 및 **외부 유료 API 미사용** 배지를 확인합니다.
   - 설치된 로컬 평가 모델(예: `qwen2.5:3b`)과 임베딩 모델(예: `bge-m3`)을 선택합니다.
   - 필요 시 **GPU · 시스템 모니터 열기**를 눌러 실측 VRAM·온도·로딩 모델 상태를 확인합니다.
2. **나의 학습 > 자료 등록 · 관리 (`/workspace?tab=materials`)**:
   - PDF 파일을 올리거나 텍스트를 붙여넣어 5단계 등록을 완료합니다.
   - 등록된 자료 카드에서 **로컬 색인** 버튼을 눌러 로컬 SQLite + 임베딩을 생성합니다.
   - 하단 **로컬 AI 평가 계약 구성**에서 **초안 생성 (로컬 AI)** 또는 **직접 기준 작성** 후 가중치 합 100과 필수 항목을 검토하고 **평가 계약 확정**을 누릅니다.
3. **학습 및 교정 (`/session/:id`)**:
   - 상단 모드 스위치를 **로컬 AI**로 전환합니다.
   - 자신의 언어로 설명을 제출하면 Hybrid Search(+Rerank) -> Ollama 구조화 후보 추출 -> 서버 스키마 검증 -> `PolicyEngine` 결정론적 판정 결과를 확인하고, 필요 시 **AI 실행 과정 상세 보기**에서 실제 13단계 실행 로그를 확인할 수 있습니다.

---

## 5. 자주 발생하는 문제 해결 (Troubleshooting)

| 증상 | 원인 | 해결 방법 |
| --- | --- | --- |
| `Ollama 미연결` 또는 HTTP 503 | Ollama 데몬이 실행 중이지 않음 | `$env:OLLAMA_NO_CLOUD="1"; ollama serve` 실행 후 새로고침 |
| 모델 목록이 비어 있음 | 로컬에 모델이 pull되지 않음 | `ollama pull qwen2.5:3b` 및 `ollama pull bge-m3` 실행 |
| Reranker가 `미설치 · hybrid_only 폴백`으로 표시 | `sentence-transformers` 미설치 또는 로컬 캐시 없음 | 정상 폴백 동작이며, 원하면 3절의 사전 캐시 명령을 1회 실행 |
| `qwen2.5:7b` 실행 시 속도가 급격히 느려짐 | 데스크톱 앱 VRAM 점유로 7B 일부 레이어가 CPU로 오프로딩 | 브라우저/IDE GPU 탭 정리, 또는 `qwen2.5:3b` / `qwen3:4b` 모델로 전환 |
| GPU 모니터가 `GPU 미감지 / N/A` 표시 | NVIDIA GPU가 없거나 `nvidia-smi` 미설치 환경 | 정상 동작(CPU 환경 호환). 앱의 모든 학습 기능은 영향 없이 동작 |
| 로컬 AI 실패 시 작성한 답변이 사라질까 걱정됨 | — | 실패·취소 시 답변 초안은 자동 보존되며 **다시 시도 / 자기점검으로 전환 / 체험 모드로 전환** 가능 (외부 Gemini API는 절대 자동 호출되지 않음) |
