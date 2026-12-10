import type { Evidence, EvidenceGroundingKind } from "../../types";
import { Icon } from "../Icon";

export const GROUNDING_KIND_META: Record<
  EvidenceGroundingKind,
  { label: string; description: string }
> = {
  verbatim_quote: {
    label: "실제 PDF 원문 인용",
    description: "업로드한 PDF 원문 청크에서 정확히 확인된 문장 발췌",
  },
  ai_summary: {
    label: "AI 원문 요약",
    description: "PDF 원문 어휘를 바탕으로 AI가 재구성한 요약 (직접 인용 아님)",
  },
  related_excerpt: {
    label: "관련 근거",
    description: "해당 개념과 연결된 PDF 원문 발췌 문단",
  },
  unverified: {
    label: "근거 확인 불가",
    description: "원문에서 일치하는 직접 인용을 확인하지 못함",
  },
};

export interface EvidenceDisclosureProps {
  reason: string;
  evidence: Evidence[];
  isLocalAi: boolean;
  isUserMaterialContract: boolean;
}

export function EvidenceDisclosure({
  reason,
  evidence,
  isLocalAi,
  isUserMaterialContract,
}: EvidenceDisclosureProps) {
  return (
    <div className="evidence">
      <p>{reason}</p>
      {evidence.length > 0 ? (
        evidence.map((srcItem) => {
          const gKind: EvidenceGroundingKind | null =
            srcItem.groundingKind ??
            (isLocalAi && isUserMaterialContract ? "related_excerpt" : null);
          const gMeta = gKind ? GROUNDING_KIND_META[gKind] : null;
          return (
            <blockquote key={srcItem.id}>
              <div className="v36-inline-actions" style={{ marginBottom: "6px" }}>
                <small>
                  <Icon name="book" size={14} /> {srcItem.source} · {srcItem.locator}
                </small>
                {gKind && gMeta && (
                  <span
                    className={`v41-grounding-tag ${gKind}`}
                    title={gMeta.description}
                  >
                    {gMeta.label}
                  </span>
                )}
              </div>
              <span>
                {gKind === "ai_summary" ? srcItem.quote : `“${srcItem.quote}”`}
              </span>
              {srcItem.sourceUrl ? (
                <a href={srcItem.sourceUrl} target="_blank" rel="noreferrer">
                  참고 출처 열기
                </a>
              ) : (
                <small>
                  {gMeta ? gMeta.description : "강의자료 · 개념 근거"}
                </small>
              )}
              <em>
                {isLocalAi
                  ? isUserMaterialContract
                    ? "내가 등록한 강의자료 근거(로컬 RAG · 공식/교수자 승인 기준 아님)"
                    : "로컬 서버 승인 근거 · 결정론적 평가 기준 적용"
                  : srcItem.kind === "verified"
                    ? "확인된 개념 근거"
                    : "시연 체험용 개념 근거"}
              </em>
            </blockquote>
          );
        })
      ) : (
        <div className="no-evidence">
          <Icon name="info" size={15} /> 근거 확인 불가 — 충분한 자료 근거가
          없어 이 항목을 보류하거나 추가 확인 대상으로 표시했어요.
        </div>
      )}
    </div>
  );
}
