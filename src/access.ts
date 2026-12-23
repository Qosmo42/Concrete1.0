import type { Plan } from "./model";
export type Version = { p: Plan; v: number; note: string; time: string };
export type Reply = {
  id: string;
  name: string;
  status: string;
  wheel: boolean;
  warm: boolean;
};
export type Card = Pick<Plan, "title" | "venue" | "event" | "date" | "mode"> & {
  id: string;
};
export type Session = {
  id: string;
  code: string;
  versions: Version[];
  inbox: Reply[];
  demo?: boolean;
  tour?: boolean;
};
export const api = (window as any).SHAADI_API as string;
const base = "baithak.4.";
const enc = new TextEncoder(),
  dec = new TextDecoder();
function b64(a: ArrayBuffer) {
  let out = "";
  const v = new Uint8Array(a);
  for (let i = 0; i < v.length; i += 4096)
    out += String.fromCharCode(...v.subarray(i, i + 4096));
  return btoa(out);
}
const bytes = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
function random(n = 16) {
  return crypto.getRandomValues(new Uint8Array(n));
}
async function derive(code: string, salt: string) {
  const material = await crypto.subtle.importKey(
    "raw",
    enc.encode(code),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: bytes(salt), iterations: 600000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
async function seal(key: CryptoKey, doc: any) {
  const iv = random(12);
  const stream = new Blob([JSON.stringify(doc)])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  return {
    iv: b64(iv.buffer),
    body: b64(
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        await new Response(stream).arrayBuffer(),
      ),
    ),
  };
}
async function open(key: CryptoKey, v: any) {
  const raw = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes(v.iv) },
    key,
    bytes(v.body),
  );
  return JSON.parse(
    await new Response(
      new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).text(),
  );
}
const card = (id: string, { title, venue, date, event, mode }: Plan): Card => ({
  id,
  title,
  venue,
  date,
  event,
  mode,
});
const rsa = { name: "RSA-OAEP", hash: "SHA-256" };
const keys = () =>
  Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!);
async function standalone(op: string, d: any) {
  if (op === "events")
    return keys()
      .filter((k) => k.startsWith(base + "event."))
      .map((k) => JSON.parse(localStorage.getItem(k)!).card);
  if (!crypto.subtle || !window.CompressionStream)
    throw Error(
      "Open the downloaded file in a current browser or run the local server.",
    );
  const id = d.id || crypto.randomUUID(),
    path = base + "event." + id;
  if (op === "create") {
    const salt = b64(random().buffer),
      key = await derive(d.code, salt);
    const pair = await crypto.subtle.generateKey(
      {
        ...rsa,
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
      },
      true,
      ["encrypt", "decrypt"],
    );
    const priv = await crypto.subtle.exportKey("jwk", pair.privateKey),
      pub = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const versions = [
      { v: 1, note: "Event created", time: new Date().toISOString(), p: d.p },
    ];
    localStorage.setItem(
      path,
      JSON.stringify({
        pub,
        salt,
        card: card(id, d.p),
        ...(await seal(key, { priv, versions })),
      }),
    );
    return { id, versions, inbox: [] };
  }
  const stored = localStorage.getItem(path);
  if (!stored) throw Error("Event unavailable in this browser.");
  const entry = JSON.parse(stored),
    prefix = base + "reply." + id + ".";
  if (op === "rsvp") {
    const pub = await crypto.subtle.importKey("jwk", entry.pub, rsa, false, [
      "encrypt",
    ]);
    const raw = random(32),
      key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
        "encrypt",
      ]);
    const wrap = b64(await crypto.subtle.encrypt({ name: rsa.name }, pub, raw));
    const rid = crypto.randomUUID();
    localStorage.setItem(
      prefix + rid,
      JSON.stringify({ wrap, ...(await seal(key, { ...d, id: rid })) }),
    );
    return { received: true };
  }
  const key = await derive(d.code, entry.salt);
  const saved = await open(key, entry).catch(() => {
    throw Error("Incorrect event passcode.");
  });
  if (op === "commit") {
    if (saved.versions.at(-1).v !== d.v)
      throw Error("Plan changed. Reopen the event to load the latest version.");
    const next = {
      p: d.p,
      v: d.v + 1,
      note: d.note,
      time: new Date().toISOString(),
    };
    saved.versions.push(next);
    const doc = JSON.stringify({
      ...entry,
      card: card(id, d.p),
      ...(await seal(key, saved)),
    });
    const write = () => {
      if (localStorage.getItem(path) !== stored)
        throw Error("A newer version exists. Reopen the event.");
      localStorage.setItem(path, doc);
    };
    if (navigator.locks) await navigator.locks.request(path, write);
    else write();
    return next;
  }
  const priv = await crypto.subtle.importKey("jwk", saved.priv, rsa, false, [
    "decrypt",
  ]);
  const inbox = await Promise.all(
    keys()
      .filter((k) => k.startsWith(prefix))
      .map(async (k) => {
        const record = JSON.parse(localStorage.getItem(k)!);
        const raw = await crypto.subtle.decrypt(
          { name: rsa.name },
          priv,
          bytes(record.wrap),
        );
        return open(
          await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
            "decrypt",
          ]),
          record,
        );
      }),
  );
  return op === "inbox" ? inbox : { id, versions: saved.versions, inbox };
}
export async function request(path: string, body: any = {}) {
  if (!api) return standalone(path, body);
  const res = await fetch(api + "/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok)
    throw Error(data.error || data.message || "Unable to complete request.");
  return data;
}
