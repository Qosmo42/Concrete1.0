export const comparisons = ["至少", "恰好", "至多", "超过", "不足"] as const;
export type CountInput = number | "未知" | "未执行";
export function resolveCount(op: string, threshold: string, input: CountInput) {
  if (input === "未知" || input === "未执行") return input;
  if (!/^(0|[1-9]\d*)$/.test(threshold) || !Number.isSafeInteger(+threshold)) return "未知";
  const n = +threshold;
  switch (op) {
    case "至少": return input >= n;
    case "恰好": return input === n;
    case "至多": return input <= n;
    case "超过": return input > n;
    case "不足": return input < n;
    default: return "未知";
  }
}

export const positive = (s: string) => /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s) && +s > 0 && Number.isFinite(+s);
export const roundCounts = (s: string) => s.trim().split(/\s*[,，、]\s*|\s+/u);
export function validCounts(parts: string[]) {
  return parts.length > 0 && parts.every(s => /^[1-9]\d*$/.test(s) && Number.isSafeInteger(+s));
}
export function schedule(counts: string, step: string) {
  const parts = roundCounts(counts);
  if (!positive(step) || !validCounts(parts)) return;
  // 不把小数秒的二进制尾差带入判读。
  const digits = step.split(".")[1]?.length ?? 0;
  const units = BigInt(step.replace(".", ""));
  function time(i: number) {
    const t = (units * BigInt(i)).toString().padStart(digits + 1, "0");
    return digits ? (t.slice(0, -digits) + "." + t.slice(-digits)).replace(/\.?0+$/, "") : t;
  }
  return parts.map(n => ({ hits: +n, end: time(+n - 1), time }));
}
