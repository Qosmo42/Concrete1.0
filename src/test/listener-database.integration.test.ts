// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { listenerHash, mintListenerCode, mintListenerToken, handleListener } from "@/lib/listener.server";
const owner = process.env["LISTENER_TEST_OWNER_ID"];
describe.skipIf(!owner)("Listener Cloud transactions (synthetic fixtures only)", () => {
  const devices: string[] = [], codes: string[] = [], notes: string[] = [], episodes: string[] = []; const ipHash = listenerHash(randomUUID());
  async function code(expires = new Date(Date.now() + 600000).toISOString()) {
    const hash = listenerHash(mintListenerCode()); codes.push(hash);
    const r = await db.from("listener_link_codes").insert({ code_hash: hash, user_id: owner!, expires_at: expires }); expect(r.error).toBeNull(); return hash;
  }
  async function device() {
    const hash = await code(), token = mintListenerToken();
    const r = await db.rpc("listener_exchange_code", { p_hash: hash, p_token_hash: listenerHash(token), p_name: "Listener development fixture" });
    expect(r.error).toBeNull(); expect(r.data).toBeTruthy(); devices.push(r.data!); return { id: r.data!, token, hash };
  }
  beforeAll(async () => { const role = await db.from("user_roles").select("user_id").eq("user_id", owner!).eq("role", "source_owner").single(); expect(role.error).toBeNull(); });
  afterAll(async () => {
    if (devices.length) expect((await db.from("listener_devices").delete().in("id", devices)).error).toBeNull();
    if (codes.length) expect((await db.from("listener_link_codes").delete().in("code_hash", codes)).error).toBeNull();
    if (notes.length) expect((await db.from("voice_note_drafts").delete().in("id", notes)).error).toBeNull();
    if (episodes.length) { expect((await db.from("playback_progress").delete().eq("user_id", owner!).in("episode_id", episodes)).error).toBeNull(); expect((await db.from("episodes").delete().in("id", episodes)).error).toBeNull(); }
    expect((await db.from("listener_link_limits").delete().eq("ip_hash", ipHash)).error).toBeNull();
  });
  it("burns codes atomically, including two simultaneous exchanges", async () => {
    const hash = await code(); const results = await Promise.all([1,2].map(() => db.rpc("listener_exchange_code", { p_hash: hash, p_token_hash: listenerHash(mintListenerToken()), p_name: "Concurrent development fixture" })));
    expect(results.every(r => !r.error)).toBe(true); const valid = results.flatMap(r => r.data ? [r.data] : []); devices.push(...valid); expect(valid).toHaveLength(1);
    expect((await db.rpc("listener_exchange_code", { p_hash: hash, p_token_hash: listenerHash(mintListenerToken()), p_name: "Reused" })).data).toBeNull();
  });
  it("refuses expired codes without creating a device", async () => {
    const hash = await code(new Date(Date.now() - 1000).toISOString()); const r = await db.rpc("listener_exchange_code", { p_hash: hash, p_token_hash: listenerHash(mintListenerToken()), p_name: "Expired" }); expect(r.error).toBeNull(); expect(r.data).toBeNull();
  });
  it("authenticates a linked token and refuses it immediately after unlink", async () => {
    const d = await device(); const authenticated = await db.rpc("listener_authenticate", { p_hash: listenerHash(d.token) }); expect(authenticated.error).toBeNull(); expect(authenticated.data).toMatchObject({ user_id: owner, id: d.id });
    expect((await db.from("listener_devices").update({ revoked_at: new Date().toISOString() }).eq("id", d.id)).error).toBeNull();
    const response = await handleListener(new Request("http://localhost:8080/api/public/listener/v1/whoami", { headers: { Authorization: `Bearer ${d.token}` } }), "whoami"); expect(response.status).toBe(401); expect(await response.json()).toEqual({ ok: false, error: "Unauthorized" });
  });
  it("rejects a device not belonging to the pinned owner", async () => {
    const id = randomUUID(), token = mintListenerToken(); devices.push(id);
    expect((await db.from("listener_devices").insert({ id, user_id: randomUUID(), name: "Non-owner development fixture", token_hash: listenerHash(token) })).error).toBeNull();
    const r = await db.rpc("listener_authenticate", { p_hash: listenerHash(token) }); expect(r.error).toBeNull(); expect(r.data).toBeNull();
  });
  it("enforces ten linking attempts per ten-minute IP window", async () => {
    for (let i=1;i<=11;i++) { const r = await db.rpc("listener_link_limit", { p_ip_hash: ipHash }); expect(r.error).toBeNull(); expect(r.data).toBe(i<=10); }
  });
  it("serializes capture leases and refuses another owner's claim", async () => {
    const id = randomUUID(); notes.push(id); const lease = randomUUID();
    expect((await db.rpc("listener_claim_capture", { p_id:id,p_user:owner!,p_lease:lease })).data).toBe(true);
    expect((await db.rpc("listener_claim_capture", { p_id:id,p_user:owner!,p_lease:randomUUID() })).data).toBe(false);
    expect((await db.rpc("listener_claim_capture", { p_id:id,p_user:randomUUID(),p_lease:randomUUID() })).data).toBe(false);
    expect((await db.from("listener_capture_claims").delete().eq("capture_id",id)).error).toBeNull();
  });
  it("serializes delivery, freezes text, honors backoff and stops after 24 hours", async () => {
    const id = randomUUID(); notes.push(id);
    expect((await db.from("voice_note_drafts").insert({ id,user_id:owner!,transcript:"Listener delivery development fixture. No real note sent." })).error).toBeNull();
    const first = await db.rpc("voice_note_delivery_claim",{p_id:id,p_user:owner!}); expect(first.error).toBeNull(); expect(first.data).toMatchObject({delivery_attempts:1});
    expect((await db.rpc("voice_note_delivery_claim",{p_id:id,p_user:owner!})).data).toBeNull();
    expect((await db.from("voice_note_drafts").update({transcript:"Edited"}).eq("id",id)).error).not.toBeNull();
    expect((await db.from("voice_note_drafts").update({delivery_lease_until:null,next_delivery_at:new Date(Date.now()+600000).toISOString()}).eq("id",id)).error).toBeNull();
    expect((await db.rpc("voice_note_delivery_claim",{p_id:id,p_user:owner!})).data).toBeNull();
    expect((await db.from("voice_note_drafts").update({next_delivery_at:new Date(Date.now()-1000).toISOString(),delivery_started_at:new Date(Date.now()-86401000).toISOString()}).eq("id",id)).error).toBeNull();
    expect((await db.rpc("voice_note_delivery_claim",{p_id:id,p_user:owner!})).data).toBeNull();
    const row = await db.from("voice_note_drafts").select("delivery_status,last_delivery_error").eq("id",id).single(); expect(row.data).toEqual({delivery_status:"failed",last_delivery_error:"retry_window_expired"});
    expect((await db.rpc("voice_note_delivery_claim",{p_id:id,p_user:owner!,p_manual:true})).data).toMatchObject({delivery_attempts:2,delivery_status:"pending"});
    expect((await db.from("voice_note_drafts").update({delivery_status:"sent",delivery_lease_until:null}).eq("id",id)).error).toBeNull();
    expect((await db.rpc("voice_note_delivery_claim",{p_id:id,p_user:owner!,p_manual:true})).data).toBeNull();
  });
});
