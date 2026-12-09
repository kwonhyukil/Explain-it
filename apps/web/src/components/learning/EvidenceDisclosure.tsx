import type { Evidence } from "../../types";
import { Icon } from "../Icon";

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
        evidence.map((srcItem) => (
          <blockquote key={srcItem.id}>
            <small>
              <Icon name="book" size={14} /> {srcItem.source} · {srcItem.locator}
            </small>
            <span>“{srcItem.quote}”</span>
            {srcItem.sourceUrl ? (
              <a href={srcItem.sourceUrl} target="_blank" rel="noreferrer">
                참고 출처 열기
              </a>
            ) : (
              <small>강의자료 · 개념 근거</small>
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
        ))
      ) : (
        <div className="no-evidence">
          <Icon name="info" size={15} /> 충분한 자료 근거가 없어 이 항목의 판정을
          보류했어요.
        </div>
      )}
    </div>
  );
}
