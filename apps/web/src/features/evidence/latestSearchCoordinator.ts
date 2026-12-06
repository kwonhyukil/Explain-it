/**
 * Monotonic request-sequence guard preventing stale async evidence searches
 * from overwriting newer search results (Task 11 / UI-04).
 */
export interface LatestSearchOutcome<T> {
  stale: boolean;
  ok: boolean;
  data?: T;
  error?: string;
}

export class LatestSearchCoordinator<T> {
  private seq = 0;

  async run(task: () => Promise<T>): Promise<LatestSearchOutcome<T>> {
    const reqId = ++this.seq;
    try {
      const data = await task();
      if (reqId !== this.seq) {
        return { stale: true, ok: false };
      }
      return { stale: false, ok: true, data };
    } catch (err) {
      if (reqId !== this.seq) {
        return { stale: true, ok: false };
      }
      return {
        stale: false,
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "자료 근거 검색 중 오류가 발생했습니다.",
      };
    }
  }

  invalidate(): void {
    this.seq += 1;
  }
}
