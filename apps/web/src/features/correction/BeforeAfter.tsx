import { BeforeAfterComparison } from "../../components/history/BeforeAfterComparison";
import type { Attempt } from "../../types";

/**
 * Backward-compatible wrapper around v3.6 Flagship `BeforeAfterComparison`.
 * Preserves existing props and unit test contracts while sharing one unified UI.
 */
export function BeforeAfter(props: {
  before: Attempt;
  after: Attempt;
  revisionCount: number;
  conceptId: string;
  beforeConceptId?: string;
  afterConceptId?: string;
}) {
  return <BeforeAfterComparison {...props} />;
}
