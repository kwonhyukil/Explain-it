/**
 * Generates collision-resistant stable identifiers for user-created entities.
 * Never derives IDs from mutable display names so deleting and re-creating a
 * same-named subject/concept can never silently re-attach historical records.
 */
function fallbackUuidV4(): string {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  const timePart = Date.now().toString(16).padStart(12, "0");
  const randA = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, "0");
  const randB = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, "0");
  return `${timePart.slice(0, 8)}-${timePart.slice(8, 12)}-4${randA.slice(0, 3)}-a${randA.slice(3, 6)}-${randB}${randA.slice(4, 8)}`;
}

export function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return fallbackUuidV4();
}

export function generateStableId(prefix: string): string {
  return `${prefix}-${generateUuid()}`;
}
