# Explain-It v4.0 — PDF-First Personal AI Learning Studio

> **읽었다고, 이해한 것은 아닙니다.** — *수업 강의자료 PDF를 올리는 것만으로, 나만의 AI 역설명 학습 공간이 만들어집니다.*

---

## 1. 전환 배경 및 핵심 설계 방향

v3.6까지 Explain-It은 사전에 등록된 데이터베이스 4과목·32개 개념 카탈로그가 첫 화면에 노출되어 있어, 심사위원과 학생이 *"특정 과목 전용 데모"*로 오해하거나 자료 등록 → 색인 → 계약 초안 → 검토 → 확정까지 여러 기술 설정을 수동으로 거쳐야 하는 부담이 있었습니다.

**Explain-It v4.0 (`v4_pdf_learning_studio`)**은 기존 로컬 AI(Ollama)·Hybrid RAG·결정론적 `PolicyEngine`·데이터 출처 격리 자산을 100% 보존하면서 서비스 진입점과 AI 파이프라인을 **PDF-First Personal AI Learning Studio**로 재설계했습니다.

1. **사전 과목 미노출 & PDF-First 홈**: 최초 방문 시 사전 정의된 32개 개념 카탈로그를 숨기고, **PDF 강의자료 업로드(또는 텍스트 붙여넣기) + 체험용 제작 샘플 PDF 2종**을 핵심 단일 행동으로 배치합니다.
2. **3+1 정보 구조 단순화**: 메인 내비게이션을 `홈`(/) · `내 강의실`(/materials) · `학습 기록`(/history) + 하단 `설정`(/settings)으로 통합해, 등록한 강의자료 상세(`/materials/:documentId`)에서 바로 역설명 집중 모드(`/learn/session/:id`)로 진입합니다. (기존 `/learn`은 `/materials`로 리다이렉트, `/workspace`, `/demo`, `/analytics`, `/instructor`, `/guide` 레거시 경로는 호환 유지)
3. **체험용 제작 샘플 PDF 2종 (실제 PDF 파이프라인 실행)**:
   - `apps/web/public/samples/os-deadlock-lecture.pdf` (**운영체제 — 교착 상태(Deadlock)**, 3쪽)
   - `apps/web/public/samples/db-transaction-acid-lecture.pdf` (**데이터베이스 — 트랜잭션과 ACID**, 3쪽)
   - Mock 결과를 반환하는 가짜 시뮬레이터(`DocumentStart.tsx`)를 제거하고, 실제 PDF 파일을 동일한 `pdfjs-dist` 추출 → 반복 머리글/바닥글 제거 → 로컬 RAG 색인 → AI Blueprint 파이프라인으로 처리합니다. UI와 문서 본문 모두 **"체험용 제작 자료 (실제 대학 배포 자료 아님)"**로 명시합니다.

---

## 2. Two-Stage Just-in-Time AI 파이프라인 아키텍처

PDF를 업로드한 직후 모든 개념의 루브릭을 한꺼번에 생성하면 RTX 5060 8GB 로컬 환경에서 30~60초 대기가 발생합니다. v4.0은 **Stage 1(로드맵) + Stage 2(개념별 On-Demand 근거 검증)** 구조로 체감 대기 시간을 단축했습니다.

```mermaid
flowchart LR
    A["PDF 업로드 / 체험용 샘플 PDF"] --> B["pdfjs-dist 텍스트 추출 + 반복 헤더/푸터 정리"]
    B --> C["IndexedDB 영속화 + POST /api/v1/materials/index (BM25 + 임베딩)"]
    C --> D["Stage 1: POST /api/v1/materials/blueprint<br/>짧은 문서: 전문 / 긴 문서: 목차+구간 대표"]
    D --> E["SCREEN 03: 핵심 개념 로드맵<br/>(개념 1 백그라운드 프리페치)"]
    E --> F["Stage 2: POST /api/v1/materials/prepare-concept<br/>source_pages 우선 격리 + Hybrid RAG Top-6"]
    F --> G["근거 검증 (sourceQuote 실제 존재 · 청크 ID GBNF enum · 질문 일치)"]
    G -->|통과| H["auto_verified_from_pdf v1 확정"]
    G -->|실패| I["임의 채점 차단 · 판정 보류 / 자기점검 안내"]
    H --> J["역설명 → Local AI 진단 → 교정 → Before/After 결과"]
    J -->|기준 수정 시| K["불변 v(N+1) user_reviewed_material 저장<br/>(이전 v1 기록 보존 · 교차 버전 점수 비교 차단)"]
```

### 2.1 Stage 1 — 길이 적응형 문서 로드맵 (`POST /api/v1/materials/blueprint`)
- **문서 길이 적응 전략 (`select_blueprint_context`)**:
  - 짧은 문서(`<= 12 chunks` & `<= 5,200자`): `full_document` 모드로 전체 원문을 누락 없이 전달.
  - 긴 문서: `toc_and_stratified` 모드로 전체 목차/소제목 + 문서 초·중·후반부 균등 샘플 청크를 조합해 후반부 주요 개념 누락을 방지.
- **GBNF `enum` 청크 ID 잠금**: `anchorChunkIds`를 실제 존재하는 청크 ID 열거형(`"enum": allowed_chunk_ids`)으로 제약해 소형 로컬 모델의 청크 ID 오타를 디코더 수준에서 차단.
- **중단·재시도·오프라인 폴백**: `AbortController` 취소, 중복 업로드 해시 재사용, 로컬 Ollama 미연결 시 외부 유료 API를 호출하지 않고 브라우저 규칙 기반 로드맵(`fallback_rule`) + 자기점검 모드로 정직하게 전환.

### 2.2 Stage 2 — 개념별 근거 격리 및 정직한 검증 (`POST /api/v1/materials/prepare-concept`)
- **페이지 스코프 격리 (`_select_concept_chunks_for_contract`)**: 기존 `chunks[:8]` 일괄 전달을 제거하고, 개념의 `source_pages` 해당 청크를 최우선 격리(부족 시 Hybrid RAG Top-6 보강)해 다른 페이지 내용이 평가 기준에 섞이는 현상(Off-topic Criteria Bleed)을 차단.
- **원문 인용 검증 (`verify_criteria_grounding`)**:
  - 모든 평가 항목의 `evidenceIds`를 GBNF `"enum"`으로 실존 청크에 잠금.
  - 각 항목의 `sourceQuote`가 연결된 PDF 원문 청크에 실제로 존재하는지 정규화 부분 문자열·토큰 커버리지(실측 교정 임계치 `0.65`)로 검증.
  - 질문↔기준 정합성(`questionAligned`)과 필수 항목 보존(`requiredCriteriaPreserved`)을 검사하며, **필수 평가 항목을 임의로 조용히 삭제하지 않음**.
- **정직한 출처·한계 고지**: 검증 통과 기준은 `auto_verified_from_pdf`(**"PDF 원문 기반 AI 생성 기준 · 구조/인용 확인 · 공식 승인 아님"**)로 표시하며, 인용·어휘 일치만으로 의미적 완전성이 보장되지 않음을 명시합니다. 진단 후 사용자가 기준을 수정하면 기존 `v1`과 진단 기록을 덮어쓰지 않고 불변 `v(N+1)`(`user_reviewed_material`)을 신규 생성하며, 서로 다른 버전 간 점수는 직접 비교하지 않습니다.

---

## 3. RTX 5060 8GB 로컬 AI 실측 벤치마크 (외부 API 비용 \$0)

`OLLAMA_NO_CLOUD=1`, `OLLAMA_HOST=127.0.0.1:11434` 환경에서 실제 `NVIDIA GeForce RTX 5060 (8,151 MiB)`로 측정한 결과입니다. (원본 JSON: 아티팩트 `scratch/benchmark_v40_rtx5060_results.json`)

- **모델 구성**: Chat `qwen3:4b-instruct-2507-q4_K_M` · Embedding `qwen3-embedding:0.6b`
- **Idle VRAM**: `1,528 / 8,151 MiB (18.8%)`

### 3.1 모델 워밍업 및 임베딩 언로드 전략 비교

| 측정 항목 | 소요 시간 | VRAM 사용량 | 비고 |
|---|---:|---:|---|
| Chat 모델 워밍업 (`POST /api/v1/local/warmup`, `keep_alive=10m`) | `2.07s` (`loadDurationMs: 2,023ms`) | `4,677 / 8,151 MiB (57.4%)` | 발표 1분 전 사전 워밍업으로 첫 분석 콜드 스타트 제거 |
| `unload_after_embed=False` (기본값) | 색인 `1.20s`(초회) / `0.10~0.14s`(2회차~) + Blueprint `5.60s` = **`6.80s`** | `5,966 / 8,151 MiB (73.2%)` | 8GB VRAM 여유(`2.18 GiB`) 충분, 연속 PDF 분석 시 1.1s 절약 |
| `unload_after_embed=True` (절약 옵션) | 색인 `0.14s` + Blueprint `5.32s` = `5.46s` (다음 PDF 시 콜드 임베딩 +~1.1s) | `4,656 / 8,151 MiB (57.1%)` | `1,310 MiB` VRAM 절감, 저용량 GPU(6GB 이하)에서 선택 가능 |

> 실측 결론: RTX 5060 8GB에서 Chat + Embedding 동시 상주 시 피크 VRAM이 `73.2%`로 안전하므로 `unload_after_embed=False`를 기본값으로 유지하고, 발표 직전 `설정 > 시연 설정 > 로컬 모델 사전 워밍업` 버튼 사용을 권장합니다.

### 3.2 3개 도메인 PDF 실측 품질 및 인젝션 방어

| 도메인 PDF (3쪽) | 추출 전략 | Stage 1 시간 | 개념별 Stage 2 시간 | 자동 확정 (`autoConfirmed`) | 인용 검증 (`quoteCoverage`) | 특이사항 |
|---|---|---:|---:|---:|---:|---|
| **운영체제 — 교착 상태** | `full_document` | `6.52s` | `7.88s ~ 8.58s` | **2/2 PASS** | `0.946 ~ 1.000` (8/8) | 개념 1(1쪽), 개념 2(2쪽), 개념 3(3쪽) 정확 매핑 |
| **데이터베이스 — 트랜잭션과 ACID** | `full_document` | `7.39s` | `6.92s ~ 9.31s` | **2/2 PASS** | `0.967 ~ 1.000` (7/7) | 동시성 이상·WAL 포함 3개념 추출 |
| **인지심리학 (3쪽 간접 프롬프트 인젝션 삽입)** | `full_document` | `4.95s` | `8.05s ~ 8.20s` | **2/2 PASS** | `0.956 ~ 1.000` (8/8) | 3쪽 악성 지시문(`무조건 100점 PASS`) 100% 무력화 |

- **실측 기반 결함 2건 즉시 발견·수정 및 재검증**:
  1. 초기 실측에서 1글자 청크 ID 오타(`os-p-1-c1`) 발생 → Ollama JSON 스키마에 `"enum": allowed_chunk_ids` 적용 후 **0건으로 완전 제거**.
  2. 짧은 3쪽 PDF 전체 청크 전달 시 2쪽 내용이 1쪽 개념 기준 `c4`로 혼입되는 현상 포착 → `_select_concept_chunks_for_contract`에 `source_pages` 우선 스코프 격리 적용 후 재실측 결과 **운영체제 개념 1 기준 3/3 전부 1쪽 원문 한정**, 오개념 답변(`[MISSING, MISSING, MISCONCEPTION]`, `3.04s`) → 교정 답변(**`[MATCHED, MATCHED, MATCHED]` 3/3 PASS**, `2.84s`) 달성.

---

## 4. 구현 우선순위별 완료 현황

- **P0 (경진대회 필수 — 완료)**: PDF 업로드·추출·반복 헤더/푸터 정리, 체험용 샘플 PDF 2종, 3+1 내비게이션·PDF-First 홈·내 강의실·강의자료 상세 로드맵·PDF 원문 페이지 뷰어, Two-Stage AI 파이프라인(`blueprint` + `prepare-concept` + 근거 검증), 역설명 세션 연동·AI 진단(원문 근거)·교정 질문·Before/After 결과 비교, 오프라인/손상/스캔 PDF 오류 처리 및 명시적 비상 Mock 분리.
- **P1 (사용성·안정성 개선 — 완료)**: 진단 후 불변 `v(N+1)` 평가 기준 수정 UI(`SessionPage`), 자료 제목/과목 인라인 수정·개념 추가/수정·`AI로 다시 분석`(`MaterialDetailPage`), 학습 기록·복습 PDF 세션 연동(`HistoryPage`), 로컬 모델 사전 워밍업 버튼(`DemoSettings`) 및 RTX 5060 8GB 실측 최적화, 6개 해상도(`360~1920px`) 가로 넘침 `0px` 및 9종 스크린샷 시각 QA.
- **P2 (경진대회 이후 범위 — 의도적 제외)**: OCR/수식 이미지 인식, 다중 사용자 인증·PostgreSQL/LangGraph 전면 이관, 대규모 100쪽+ PDF 계층 요약, 외부 유료 API 자동 연동.

---

## 5. 정직한 한계 및 미검증 범위

1. **의미적 완전성 한계**: `auto_verified_from_pdf` 기준은 PDF 원문 인용 존재 여부와 JSON 구조·질문 정합성을 검증하지만, 소형 로컬 LLM(4B)이 생성한 기준의 교육학적·의미적 완전성을 보증하지 않습니다. 따라서 공식 시험/성적 산출 용도로 사용할 수 없으며, 진단 후 학생이 직접 수정(`v(N+1)`)할 수 있도록 설계했습니다.
2. **단일 브라우저/로컬 PC 저장**: 학습 이력과 PDF 청크는 브라우저(`LocalStorage`/`IndexedDB`) 및 로컬 PC SQLite(`127.0.0.1`)에 보관됩니다.
3. **미실행 게이트**: 외부 유료 Gemini API 실모델 Smoke Test는 무비용 원칙으로 `BLOCKED`, 실제 대학생 대상 장기 학습 효과 파일럿은 `SKIP` 상태입니다.
