import type { Judgment, Verdict } from "../types";

export interface HighlightSegment {
  start: number;
  end: number;
  text: string;
  judgments: Judgment[];
  primaryVerdict: Verdict | null;
}

const VERDICT_PRIORITY: Record<Verdict, number> = {
  MISCONCEPTION: 4,
  HOLD: 3,
  MISSING: 2,
  MATCH: 1,
};

interface NormalizedSpan {
  start: number;
  end: number;
  judgment: Judgment;
}

/**
 * Normalizes and partitions highlight ranges across `text` so overlapping, identical,
 * nested, out-of-bounds, inverted, or empty ranges NEVER drop or duplicate original text
 * and ALWAYS preserve every criterion attached to an overlapping span (Task 10).
 */
export function buildHighlightSegments(
  text: string,
  judgments: Judgment[],
): HighlightSegment[] {
  if (!text) return [];

  const len = text.length;
  const spans: NormalizedSpan[] = [];

  for (const j of judgments) {
    let range = j.highlightRange;
    if (!range && j.highlight && j.verdict !== "MISSING") {
      const quote = j.highlight.trim();
      if (quote.length >= 2) {
        const idx = text.indexOf(quote);
        if (idx >= 0 && idx === text.lastIndexOf(quote)) {
          range = { start: idx, end: idx + quote.length };
        }
      }
    }
    if (!range) continue;
    if (!Number.isFinite(range.start) || !Number.isFinite(range.end)) continue;
    if (range.start >= range.end) continue;

    const start = Math.max(0, Math.min(len, Math.floor(range.start)));
    const end = Math.max(0, Math.min(len, Math.floor(range.end)));
    if (start >= end) continue;

    spans.push({ start, end, judgment: j });
  }

  if (spans.length === 0) {
    return [
      {
        start: 0,
        end: len,
        text,
        judgments: [],
        primaryVerdict: null,
      },
    ];
  }

  const boundarySet = new Set<number>([0, len]);
  for (const span of spans) {
    boundarySet.add(span.start);
    boundarySet.add(span.end);
  }
  const boundaries = [...boundarySet].sort((a, b) => a - b);

  const rawSegments: HighlightSegment[] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const segStart = boundaries[i];
    const segEnd = boundaries[i + 1];
    if (segStart >= segEnd) continue;

    // Collect all judgments covering [segStart, segEnd), deduplicated by code, sorted by verdict priority
    const seen = new Set<string>();
    const active: Judgment[] = [];
    for (const span of spans) {
      if (span.start <= segStart && span.end >= segEnd) {
        if (!seen.has(span.judgment.code)) {
          seen.add(span.judgment.code);
          active.push(span.judgment);
        }
      }
    }

    active.sort(
      (a, b) =>
        VERDICT_PRIORITY[b.verdict] - VERDICT_PRIORITY[a.verdict] ||
        a.code.localeCompare(b.code),
    );

    const primaryVerdict = active.length > 0 ? active[0].verdict : null;
    const prev = rawSegments[rawSegments.length - 1];
    const currentKey = active.map((j) => j.code).join("|");
    const prevKey = prev ? prev.judgments.map((j) => j.code).join("|") : null;

    if (prev && prevKey === currentKey && prev.end === segStart) {
      prev.end = segEnd;
      prev.text = text.slice(prev.start, segEnd);
    } else {
      rawSegments.push({
        start: segStart,
        end: segEnd,
        text: text.slice(segStart, segEnd),
        judgments: active,
        primaryVerdict,
      });
    }
  }

  return rawSegments;
}
