import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin as admin } from "@/integrations/supabase/client.server";
import { handleWorker, handleWorkerUpload, mintWorkerToken, tokenHash } from "@/lib/worker.server";

// Opt-in live checks run only against the explicitly supplied temporary test listener.
const owner = process.env["RMW_TEST_OWNER_ID"], jwt = process.env["RMW_TEST_USER_JWT"];
describe.skipIf(!owner || !jwt || !process.env["RMW_TEST_MP3"])("Worker transactional lifecycle in Cloud", () => {
  let db: SupabaseClient<Database>, token: string;
  const episodes: string[] = [], uploads: string[] = [];
  async function call(action: "heartbeat" | "claim" | "renew" | "release" | "complete" | "fail", body: object, credential = token) {
    const response = await handleWorker(new Request(`http://localhost:8080/api/public/ai-worker/v1/${action}`, {
      method: "POST", headers: { Authorization: `Bearer ${credential}`, "Content-Type": "application/json" },
      body: JSON.stringify({ version: "v1", ...body }),
    }), action);
    expect(response.status).toBe(200);
    return response.json();
  }
  async function seed(priority?: "now" | "preload") {
    const e = await db.from("episodes").insert({ user_id: owner!, title: "Worker test fixture", transcript: "This is a general synthetic worker test script, not personal content.", station_id: "curiosity", privacy: "general", audio_status: "waiting", script_final: true }).select("id").single();
    expect(e.error).toBeNull(); if (!e.data) throw new Error("Fixture missing");
    episodes.push(e.data.id);
    if (priority) { const j = await db.rpc("worker_enqueue", { p_episode: e.data.id, p_priority: priority }); expect(j.error).toBeNull(); }
    return e.data.id;
  }
  async function claim(priorities = ["now", "preload"], max = 10) {
    return (await call("claim", { max, kinds: ["tts"], priorities })).jobs;
  }
  beforeAll(async () => {
    db = createClient<Database>(process.env["SUPABASE_URL"]!, process.env["SUPABASE_PUBLISHABLE_KEY"]!, {
      auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${jwt}` } },
    });
    token = mintWorkerToken();
    const issued = await db.rpc("worker_token_manage", { p_action: "create", p_hash: tokenHash(token) });
    expect(issued.error).toBeNull();
  });
  afterEach(async () => {
    if (episodes.length) {
      const cleared = await admin.from("episodes").delete().eq("user_id", owner!).in("id", episodes.splice(0));
      expect(cleared.error).toBeNull();
    }
    await db.from("listening_states").delete().eq("user_id", owner!);
    await db.from("profiles").update({ worker_preload_count: 3, worker_paused: false }).eq("id", owner!);
  });
  afterAll(async () => {
    await db.rpc("worker_token_manage", { p_action: "revoke" });
    if (uploads.length) await admin.storage.from("radio-audio").remove(uploads);
  });
  it("prioritizes now, uses requested lanes, and sets exact lease/deadline/upload durations", async () => {
    const preload = await seed("preload"), now = await seed("now");
    const fast = await claim(["now"]);
    expect(fast.map((j: { episode_id: string }) => j.episode_id)).toEqual([now]);
    const slow = await claim(["preload"]);
    expect(slow.map((j: { episode_id: string }) => j.episode_id)).toEqual([preload]);
    for (const [j, leaseMs, deadlineMs] of [[fast[0],120000,900000],[slow[0],300000,10800000]]) {
      const row = await admin.from("audio_jobs").select("claimed_at").eq("id", j.job_id).single();
      const start = Date.parse(row.data!.claimed_at!);
      expect(Date.parse(j.lease_expires_at)-start).toBe(leaseMs);
      expect(Date.parse(j.deadline_at)-start).toBe(deadlineMs);
      expect(Date.parse(j.upload.expires_at)-Date.parse(j.deadline_at)).toBeGreaterThanOrEqual(1799000);
      expect(Date.parse(j.upload.expires_at)-Date.parse(j.deadline_at)).toBeLessThanOrEqual(1800000);
      expect(j.input).toMatchObject({ voice: "af_heart", speed: 1, format: "mp3", bitrate_kbps: 64 });
    }
    await call("release", { leases: fast.concat(slow).map((j: { job_id: string; lease_token: string }) => ({ job_id: j.job_id, lease_token: j.lease_token })) });
    const mixed = await claim();
    expect(mixed.map((j: { priority: string })=>j.priority)).toEqual(["now","preload"]);
  });
  it("concurrent claimers never lease the same job", async () => {
    await seed("now");
    const claims = await Promise.all([claim(["now"], 1), claim(["now"], 1)]);
    expect(claims.flat()).toHaveLength(1);
  });
  it("upgrades a leased preload in place and rejects the old attempt", async () => {
    const eid = await seed("preload"), old = (await claim(["preload"]))[0];
    const upgrade = await db.rpc("worker_enqueue", { p_episode: eid, p_priority: "now" });
    expect(upgrade.data).toBe(old.job_id);
    const upgraded = (await claim(["now"]))[0];
    expect(upgraded.job_id).toBe(old.job_id); expect(upgraded.attempt_id).not.toBe(old.attempt_id);
    expect((await call("renew", { leases: [{ job_id: old.job_id, lease_token: old.lease_token }] })).results[0]).toMatchObject({ renewed: false, reason: "stale" });
  });
  it("renewal is capped by deadline and release preserves priority", async () => {
    await seed("now"); const job = (await claim(["now"]))[0];
    const deadline = new Date(Date.now()+60000).toISOString();
    await admin.from("audio_jobs").update({ deadline_at: deadline }).eq("id", job.job_id).eq("user_id",owner!);
    const renewed = await call("renew", { leases: [{ job_id: job.job_id, lease_token: job.lease_token }] });
    expect(Date.parse(renewed.results[0].lease_expires_at)).toBe(Date.parse(deadline));
    expect((await call("release", { leases: [{ job_id: job.job_id, lease_token: job.lease_token }] })).results[0].status).toBe("ok");
    expect((await claim(["now"]))[0].priority).toBe("now");
  });
  it("expired attempts retry, and four retryable failures are terminal without duplicate penalties", async () => {
    const eid = await seed("now"); let job = (await claim(["now"]))[0];
    await admin.from("audio_jobs").update({ lease_expires_at: new Date(Date.now()-1000).toISOString() }).eq("id", job.job_id).eq("user_id",owner!);
    const original = job;
    job = (await claim(["now"]))[0]; expect(job.attempt_id).not.toBe(original.attempt_id);
    for (let n=1;n<=3;n++) {
      const item = { job_id: job.job_id, lease_token: job.lease_token, idempotency_key: `retry-${n}-${eid}`, error: "Synthetic retryable test failure", retryable: true };
      expect((await call("fail", { items: [item] })).results[0].status).toBe("ok");
      expect((await call("fail", { items: [item] })).results[0].status).toBe("duplicate");
      if (n<3) job=(await claim(["now"]))[0];
    }
    expect(await claim(["now"])).toHaveLength(0);
    const e=await db.from("episodes").select("audio_status,audio_error").eq("id",eid).single();
    expect(e.data).toMatchObject({ audio_status: "failed", audio_error: "Synthetic retryable test failure" });
    const j=await admin.from("audio_jobs").select("failures,attempt_count").eq("id",job.job_id).single();
    expect(j.data).toMatchObject({ failures: 4, attempt_count: 4 });
  });
  it("non-retryable failures stop immediately", async () => {
    await seed("preload");const job=(await claim(["preload"]))[0];
    await call("fail", { items: [{ job_id: job.job_id, lease_token: job.lease_token, idempotency_key: job.attempt_id, error: "Synthetic terminal failure", retryable: false }] });
    expect(await claim()).toHaveLength(0);
  });
  it("checks uploaded bytes, attaches once, and ignores late failure or completion", async () => {
    const eid=await seed("now"), job=(await claim(["now"]))[0];
    const bytes=readFileSync(process.env["RMW_TEST_MP3"]!);
    const item={job_id:job.job_id,lease_token:job.lease_token,idempotency_key:job.attempt_id,storage_path:job.upload.storage_path,duration_seconds:3.25,bytes:bytes.length,voice:"af_heart"};
    expect((await call("complete",{items:[item]})).results[0].status).toBe("invalid");
    const uploaded=await handleWorkerUpload(new Request(job.upload.url,{method:"PUT",headers:{Authorization:`Bearer ${token}`,"Content-Type":"audio/mpeg"},body:bytes}),job.job_id,job.attempt_id);
    expect(uploaded.status).toBe(200);uploads.push(job.upload.storage_path);
    expect((await call("complete",{items:[{...item,bytes:bytes.length+1}]})).results[0].status).toBe("invalid");
    expect((await call("complete",{items:[item]})).results[0].status).toBe("ok");
    expect((await call("complete",{items:[item]})).results[0].status).toBe("duplicate");
    expect((await call("fail",{items:[{job_id:job.job_id,lease_token:job.lease_token,idempotency_key:`late-${job.attempt_id}`,error:"Late test error",retryable:false}]})).results[0].status).toBe("stale");
    const e=await db.from("episodes").select("audio_status,duration_seconds,audio_path").eq("id",eid).single();
    expect(e.data).toMatchObject({audio_status:"ready",duration_seconds:4,audio_path:job.upload.storage_path});
  });
  it("preloads exactly the configured upcoming slots and excludes another owner's episodes", async () => {
    const ids=[];for(let n=0;n<4;n++)ids.push(await seed());
    const saved=await db.from("listening_states").upsert({user_id:owner!,episode_id:null,queue_ids:ids});expect(saved.error).toBeNull();
    const jobs=await admin.from("audio_jobs").select("episode_id,priority").eq("user_id",owner!).in("episode_id",ids).order("created_at");
    expect(jobs.data?.map(j=>j.episode_id)).toEqual(ids.slice(0,3));
    expect(jobs.data?.every(j=>j.priority==="preload")).toBe(true);
    const forbidden=await db.rpc("worker_enqueue",{p_episode:"00000000-0000-4000-8000-000000000099",p_priority:"now"});expect(forbidden.error).not.toBeNull();
  });
  it("pause blocks claims and revoke blocks every worker endpoint", async () => {
    await seed("now");await db.from("profiles").update({worker_paused:true}).eq("id",owner!);
    expect((await call("heartbeat",{model:"kokoro",app_version:"test"})).paused).toBe(true);
    expect(await claim()).toHaveLength(0);
    await db.rpc("worker_token_manage",{p_action:"revoke"});
    for(const action of ["heartbeat","claim","renew","release","complete","fail"] as const){
      const response=await handleWorker(new Request(`http://localhost/${action}`,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:'{"version":"v1"}'}),action);
      expect(response.status).toBe(401);
    }
    const denied=await db.from("worker_tokens").select("token_hash");expect(denied.error).not.toBeNull();
  });
});