/** Runtime builtin documented at developers.cloudflare.com/changelog/post/2025-08-08-add-waituntil-cloudflare-workers/. */
declare module "cloudflare:workers" {
  export function waitUntil(promise: Promise<unknown>): void;
}
