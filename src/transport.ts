import { importJWK, CompactEncrypt, compactDecrypt, base64url } from "jose";
export async function request(action: string, body: unknown = {}) {
  const jwk = await (await fetch("/api/key", { cache: "no-store" })).json();
  const key = await importJWK(jwk, "RSA-OAEP-256");
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const packet = JSON.stringify({
    action,
    body,
    replyKey: base64url.encode(secret),
  });
  const encrypted = await new CompactEncrypt(new TextEncoder().encode(packet))
    .setProtectedHeader({ alg: "RSA-OAEP-256", enc: "A256GCM" })
    .encrypt(key);
  const res = await fetch("/api/data", {
    method: "POST",
    headers: { "Content-Type": "application/jose" },
    body: encrypted,
  });
  if (res.headers.get("content-type") !== "application/jose")
    throw Error("Server unavailable");
  const answer = await compactDecrypt(await res.text(), secret, {
    keyManagementAlgorithms: ["dir"],
    contentEncryptionAlgorithms: ["A256GCM"],
  });
  return new Response(new TextDecoder().decode(answer.plaintext), {
    status: res.status,
  });
}
