// @vitest-environment node
import { it, expect } from "vitest";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { dailyMixDay } from "@/lib/daily-mix";
it.skipIf(!process.env["SUPABASE_SERVICE_ROLE_KEY"])("atomically claims sources and refreshes a private 20-minute drive using actual speed-adjusted durations",async () => {
 const owner=await db.from("user_roles").select("user_id").eq("role","source_owner").single();
 if(owner.error)throw owner.error;
 const user=owner.data.user_id,day=dailyMixDay();
 const existing=await db.from("morning_programs").select("day").eq("user_id",user).eq("day",day).maybeSingle();
 if(existing.data) return; // Never alter an existing real preparation.
 const a=crypto.randomUUID(),b=crypto.randomUUID(),lease=crypto.randomUUID();
 try {
  const denied=await db.rpc("morning_claim",{p_owner:crypto.randomUUID(),p_day:day,p_source:"calendar",p_lease:lease});expect(denied.error).not.toBeNull();
  const claim=()=>db.rpc("morning_claim",{p_owner:user,p_day:day,p_source:"calendar",p_lease:lease});
  const claims=await Promise.all([claim(),claim()]);
  expect(claims.filter(c=>c.data===true)).toHaveLength(1);
  const program=await db.from("morning_programs").update({playback_speed:1}).eq("user_id",user).eq("day",day);if(program.error)throw program.error;
  const inserted=await db.from("episodes").insert([
   {id:a,user_id:user,station_id:"morning",title:"General morning development fixture A",duration_seconds:700,audio_url:"https://example.com/fixture.wav",privacy:"personal",is_sample:false,script_final:false},
   {id:b,user_id:user,station_id:"morning",title:"General morning development fixture B",duration_seconds:600,audio_url:"https://example.com/fixture.wav",privacy:"personal",is_sample:false,script_final:false},
  ]);if(inserted.error)throw inserted.error;
  const finished=await db.rpc("morning_finish",{p_owner:user,p_day:day,p_source:"calendar",p_lease:lease,p_episode:a});if(finished.error)throw finished.error;
  const weatherLease=crypto.randomUUID();await db.rpc("morning_claim",{p_owner:user,p_day:day,p_source:"weather",p_lease:weatherLease});
  await db.rpc("morning_finish",{p_owner:user,p_day:day,p_source:"weather",p_lease:weatherLease,p_episode:b});
  const first=await db.from("morning_programs").select("daily_ids,drive_ids,drive_seconds").eq("user_id",user).eq("day",day).single();if(first.error)throw first.error;
  expect(first.data.daily_ids).toEqual([a,b]);expect(first.data.drive_ids).toContain(a);expect(first.data.drive_ids).not.toContain(b);expect(first.data.drive_seconds).toBeLessThanOrEqual(1200);
  await db.from("morning_programs").update({playback_speed:1.5}).eq("user_id",user).eq("day",day);
  await db.rpc("morning_refresh",{p_owner:user,p_day:day});
  const faster=await db.from("morning_programs").select("drive_ids,drive_seconds").eq("user_id",user).eq("day",day).single();if(faster.error)throw faster.error;
  expect(faster.data.drive_ids.slice(0,2)).toEqual([a,b]);expect(faster.data.drive_seconds).toBeLessThanOrEqual(1200);
  const replay=await claim();expect(replay.data).toBe(false);
  // Audio completion trigger fills the drive only after a recording's actual duration is known.
  await db.from("episodes").update({duration_seconds:1801}).eq("id",a).eq("user_id",user);
  const changed=await db.from("morning_programs").select("drive_ids").eq("user_id",user).eq("day",day).single();expect(changed.data?.drive_ids).not.toContain(a);
 }finally {
  await db.from("morning_programs").delete().eq("user_id",user).eq("day",day);
  await db.from("episodes").delete().eq("user_id",user).in("id",[a,b]);
 }
},30000);
