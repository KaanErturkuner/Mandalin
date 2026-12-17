/** Sequential batch runner with live progress and cooperative cancellation. */

export interface Progress {
  done: number;
  total: number;
  /** 0…1 including the fractional progress of the current item. */
  fraction: number;
  label?: string;
}

export class CancelledError extends Error {
  constructor() {
    super('Cancelled');
    this.name = 'CancelledError';
  }
}

export interface CancelToken {
  readonly cancelled: boolean;
  cancel(): void;
  throwIfCancelled(): void;
}

export function createCancelToken(): CancelToken {
  let cancelled = false;
  return {
    get cancelled() {
      return cancelled;
    },
    cancel() {
      cancelled = true;
    },
    throwIfCancelled() {
      if (cancelled) throw new CancelledError();
    },
  };
}

export interface BatchResult<R> {
  results: R[];
  errors: { index: number; error: unknown }[];
  cancelled: boolean;
}

/**
 * Runs `work` for each item in order. A failing item is recorded and the
 * batch continues (like Nashi, one bad file does not abort the rest).
 */
export async function runBatch<T, R>(
  items: readonly T[],
  work: (item: T, index: number, report: (fraction: number) => void) => Promise<R>,
  options: { token?: CancelToken; onProgress?: (p: Progress) => void; label?: (item: T, index: number) => string } = {},
): Promise<BatchResult<R>> {
  const { token, onProgress, label } = options;
  const results: R[] = [];
  const errors: { index: number; error: unknown }[] = [];
  const total = items.length;
  onProgress?.({ done: 0, total, fraction: 0, label: total ? label?.(items[0], 0) : undefined });
  for (let i = 0; i < total; i++) {
    if (token?.cancelled) return { results, errors, cancelled: true };
    const report = (f: number) =>
      onProgress?.({ done: i, total, fraction: (i + Math.min(1, Math.max(0, f))) / total, label: label?.(items[i], i) });
    report(0);
    try {
      results.push(await work(items[i], i, report));
    } catch (error) {
      if (error instanceof CancelledError) return { results, errors, cancelled: true };
      errors.push({ index: i, error });
    }
    onProgress?.({ done: i + 1, total, fraction: (i + 1) / total, label: label?.(items[i], i) });
  }
  return { results, errors, cancelled: false };
}
