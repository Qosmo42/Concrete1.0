// A simulated payroll import, so timeouts, retries and the fallback can be shown without a real partner.
// The service is fake; the retry and timeout logic around it is the real code under test.
export type Network = "good" | "slow" | "down";

export interface Attempt {
  n: number;
  result: "ok" | "timeout" | "error";
  ms: number;
}

export const TIMEOUT_MS = 2500;
export const MAX_ATTEMPTS = 3;
export const backoff = (n: number) => 600 * 2 ** (n - 1); // 600 ms, 1.2 s

/** How the fake service answers attempt n under each network setting. */
export function fakeService(network: Network, n: number): { ms: number; ok: boolean } {
  if (network === "good") return { ms: 700, ok: true };
  if (network === "slow") return n === 1 ? { ms: 4000, ok: true } : { ms: 900, ok: true };
  return { ms: 450, ok: false };
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((res, rej) => {
    const id = setTimeout(res, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(id);
      rej(new DOMException("aborted", "AbortError"));
    });
  });

/** Calls the service with a timeout per attempt and exponential backoff between attempts. */
export async function withRetry<T>(
  call: (n: number, signal: AbortSignal) => Promise<T>,
  onAttempt: (a: Attempt) => void,
  onWait: (ms: number, next: number) => void,
  outer?: AbortSignal,
): Promise<{ ok: true; value: T; attempts: number } | { ok: false; attempts: number }> {
  for (let n = 1; n <= MAX_ATTEMPTS; n++) {
    const ctl = new AbortController();
    const started = performance.now();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const value = await Promise.race([
        call(n, ctl.signal),
        new Promise<never>((_, rej) => ctl.signal.addEventListener("abort", () => rej(new Error("timeout")))),
      ]);
      clearTimeout(timer);
      onAttempt({ n, result: "ok", ms: Math.round(performance.now() - started) });
      return { ok: true, value, attempts: n };
    } catch (e) {
      clearTimeout(timer);
      const timedOut = ctl.signal.aborted;
      onAttempt({ n, result: timedOut ? "timeout" : "error", ms: Math.round(performance.now() - started) });
      if (outer?.aborted) return { ok: false, attempts: n };
      if (n < MAX_ATTEMPTS) {
        onWait(backoff(n), n + 1);
        await sleep(backoff(n), outer);
      }
      void e;
    }
  }
  return { ok: false, attempts: MAX_ATTEMPTS };
}

export async function callFake(network: Network, n: number, signal: AbortSignal) {
  const { ms, ok } = fakeService(network, n);
  await sleep(ms, signal);
  if (!ok) throw new Error("503 from payroll service");
  return true;
}
