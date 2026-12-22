import { apiUrl } from "@/api/client";
import type * as AltchaLib from "altcha/lib";

let libPromise: Promise<typeof AltchaLib> | null = null;

function loadAltchaLib() {
  if (!libPromise) {
    libPromise = import("altcha/lib").catch((err: unknown) => {
      libPromise = null;
      throw err;
    });
  }
  return libPromise;
}

export function preloadChallengeSolver(): void {
  void loadAltchaLib().catch(() => {});
}

function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export async function solveCastChallenge(controller?: AbortController): Promise<string> {
  const [lib, response] = await Promise.all([
    loadAltchaLib(),
    fetch(apiUrl("/api/cast/challenge"), {
      method: "GET",
      credentials: "same-origin",
      signal: controller?.signal,
    }),
  ]);

  if (!response.ok) {
    throw new Error("获取人机校验挑战失败，请重试");
  }

  const challenge = (await response.json()) as AltchaLib.Challenge;
  if (!challenge?.parameters?.algorithm) {
    throw new Error("人机校验挑战格式无效");
  }

  const solution = await lib.solveChallenge({
    challenge,
    deriveKey: lib.pbkdf2.deriveKey,
    controller,
  });

  if (controller?.signal.aborted) {
    throw new DOMException("已取消", "AbortError");
  }
  if (!solution) {
    throw new Error("人机校验未通过，请重试");
  }

  return encodeBase64(JSON.stringify({ challenge, solution }));
}
