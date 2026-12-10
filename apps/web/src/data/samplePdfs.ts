export interface BundledSamplePdf {
  id: string;
  title: string;
  subjectHint: string;
  fileName: string;
  publicUrl: string;
  pageCountHint: number;
  summary: string;
  originNotice: string;
}

/**
 * Bundled real text-based PDFs processed through the exact same PDF extraction,
 * indexing, blueprint, and evaluation pipeline as user-uploaded files.
 * Explicitly labeled as "체험용 제작 자료" (NOT real university-distributed course files).
 */
export const BUNDLED_SAMPLE_PDFS: BundledSamplePdf[] = [
  {
    id: "sample-os-deadlock",
    title: "운영체제 — 교착 상태(Deadlock) 강의노트",
    subjectHint: "운영체제",
    fileName: "os-deadlock-lecture.pdf",
    publicUrl: "/samples/os-deadlock-lecture.pdf",
    pageCountHint: 3,
    summary: "교착 상태의 4가지 필요조건, 예방·회피(은행원 알고리즘), 탐지·회복과 기아 비교",
    originNotice: "체험용 제작 자료",
  },
  {
    id: "sample-db-acid",
    title: "데이터베이스 — 트랜잭션과 ACID 강의노트",
    subjectHint: "데이터베이스",
    fileName: "db-transaction-acid-lecture.pdf",
    publicUrl: "/samples/db-transaction-acid-lecture.pdf",
    pageCountHint: 3,
    summary: "트랜잭션 원자성·일관성·격리성·지속성, 동시성 이상, COMMIT/ROLLBACK과 WAL 복구",
    originNotice: "체험용 제작 자료",
  },
];
