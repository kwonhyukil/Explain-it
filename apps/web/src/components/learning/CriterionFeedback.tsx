import type { Judgment } from "../../types";
import { Icon } from "../Icon";
import { verdictName } from "../UiPrimitives";
import { EvidenceDisclosure } from "./EvidenceDisclosure";

export interface CriterionFeedbackProps {
  judgments: Judgment[];
  openCode: string | null;
  onToggleOpen: (code: string) => void;
  isLocalAi: boolean;
  isUserMaterialContract: boolean;
}

export function CriterionFeedback({
  judgments,
  openCode,
  onToggleOpen,
  isLocalAi,
  isUserMaterialContract,
}: CriterionFeedbackProps) {
  return (
    <div className="judgments">
      {judgments.map((j, index) => {
        const itemMax = j.maxScore ?? 2;
        const isOpen = openCode === j.code;
        return (
          <div className="judgment" key={j.code}>
            <button
              type="button"
              onClick={() => onToggleOpen(j.code)}
              aria-expanded={isOpen}
            >
              <span className="judgment-index">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="judgment-name">
                <strong>{j.title}</strong>
                <small>{j.reason}</small>
                {j.evidence.length > 0 && (
                  <small className="citation-badge">
                    근거: {j.evidence[0].source} ({j.evidence[0].locator})
                  </small>
                )}
              </span>
              <span className={`verdict ${j.verdict.toLowerCase()}`}>
                <Icon
                  name={
                    j.verdict === "MATCH"
                      ? "check"
                      : j.verdict === "HOLD"
                        ? "info"
                        : j.verdict === "MISCONCEPTION"
                          ? "xCircle"
                          : "alert"
                  }
                  size={14}
                />
                {verdictName[j.verdict]}
              </span>
              <b>{j.score === null ? "보류" : `${j.score}/${itemMax}`}</b>
              <span className="judgment-toggle-label">
                {isOpen ? "닫기" : "근거 확인하기"}
                <Icon
                  name="chevron"
                  size={16}
                  className={isOpen ? "rotated" : ""}
                />
              </span>
            </button>
            {isOpen && (
              <EvidenceDisclosure
                reason={j.reason}
                evidence={j.evidence}
                isLocalAi={isLocalAi}
                isUserMaterialContract={isUserMaterialContract}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
