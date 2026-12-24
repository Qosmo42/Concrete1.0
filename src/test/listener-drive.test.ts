// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() }, sign: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: mock }));
import { handleListener } from "@/lib/listener.server";
import { buildOwnerDrive } from "@/lib/drive.server";
import { buildDrive, type Episode } from "@/lib/radio";
import { dailyMixDay } from "@/lib/daily-mix";
import { selectOwnerDrive } from "@/lib/drive";
const owner = "00000000-0000-4000-8000-000000000001", device = "00000000-0000-4000-8000-000000000002";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const fixture = (n: number, station_id = "curiosity", duration_seconds = 60) => ({ id: id(n), user_id: owner, is_sample: false, title: "Drive fixture", description: "Fixture", station_id, publisher: null as string | null, artwork_url: null, duration_seconds, created_at: new Date(Date.UTC(2026,11,7,0,0,n)).toISOString(), published_at: null, audio_status: "ready", audio_url: "https://example.com/audio.mp3" as string | null, audio_path: null as string | null, privacy: "general", inbox_state: "queued" });
let rows: ReturnType<typeof fixture>[], state: { queue_ids: string[]; episode_id: string | null; updated_at: string; playback_writer: string }, program: { user_id: string; day: string; drive_ids: string[] } | null;
let progress: { episode_id: string; position_seconds: number; completed: boolean }[], revoked: boolean;
const read = (table: string) => {
  const filters: [string, unknown][] = []; let ids: string[] | null = null, cap: number | null = null; let descending = false;
  const q = {
    select: () => q, eq: (key: string,value: unknown) => { filters.push([key,value]); return q; },
    in: (_key: string,value: string[]) => { ids=value; return q; },
    order: (_key: string, options: { ascending: boolean }) => { descending=!options.ascending; return q; },
    limit: (n: number) => { cap=n; return q; }, maybeSingle: () => q, single: () => q,
    then: (resolve: (v: unknown) => unknown) => {
      let data: unknown;
      if (table === "episodes") {
        let list = rows.filter(e => (!ids || ids.includes(e.id)) && filters.every(([key,value]) => e[key as keyof typeof e] === value));
        if (descending) list=list.sort((a,b) => b.created_at.localeCompare(a.created_at));
        if (cap !== null) list=list.slice(0,cap); data=list;
      } else if (table === "profiles") data={ playback_speed: 1.3, podcast_playback_speed: 1.5 };
      else if (table === "listening_states") data=state;
      else if (table === "morning_programs") data=program && filters.every(([key,value]) => program?.[key as keyof typeof program] === value) ? program : null;
      else if (table === "playback_progress") data=progress;
      else data=[];
      return Promise.resolve({ data,error:null }).then(resolve);
    },
  }; return q;
};
function request(body: unknown = { minutes: 20,mode:"Daily Mix" }, token = true, type = "application/json") {
  return new Request("http://localhost:8080/api/public/listener/v1/drive", { method:"POST",headers:{ "Content-Type":type,...(token ? { Authorization:`Bearer rml_${"a".repeat(64)}` } : {}) },body: typeof body === "string" ? body : JSON.stringify(body) });
}
const asEpisodes = (): Episode[] => rows.filter(e => e.user_id === owner && !e.is_sample).sort((a,b) => b.created_at.localeCompare(a.created_at)).map(e => ({ id:e.id,stationId:e.station_id,title:e.title,description:e.description,duration:e.duration_seconds,audio:e.audio_url,transcript:"",sample:e.is_sample,privacy:"general",inboxState:e.inbox_state,...(e.publisher ? {publisher:e.publisher} : {}) }));
beforeEach(() => {
  vi.clearAllMocks(); revoked=false;
  rows=[fixture(10,"morning"),fixture(11,"chapter"),fixture(12,"brain"),fixture(13,"curiosity",120),fixture(14,"curiosity",180),fixture(15,"spanish")];
  state={ queue_ids:[id(11),id(10)],episode_id:id(11),updated_at:"2026-12-07T00:00:00Z",playback_writer:id(90) };
  program=null; progress=[{episode_id:id(11),position_seconds:12.345,completed:false}];
  mock.from.mockImplementation(read); mock.storage.from.mockReturnValue({createSignedUrls:mock.sign});
  mock.sign.mockImplementation(async (paths: string[]) => ({data:paths.map(path=>({path,signedUrl:`https://example.com/${path}`,error:null})),error:null}));
  mock.rpc.mockImplementation(async (name: string,args: {p_ids?: string[]}) => {
    if (name === "listener_authenticate") return { data:revoked ? null : {id:device,user_id:owner,name:"Fixture car"},error:null };
    if (name === "drive_queue_prepend") {
      if (args.p_ids?.length) state={...state,queue_ids:[...new Set([...args.p_ids,...state.queue_ids])].slice(0,500),episode_id:args.p_ids[0]!,updated_at:"2026-12-07T01:00:00Z"};
      return {data:state.queue_ids,error:null};
    } throw new Error("Unexpected RPC");
  });
});
describe("Shared web / Android drive", () => {
  it.each([{minutes:15,mode:"Daily Mix"},{minutes:"20",mode:"Daily Mix"},{minutes:20,mode:"daily mix"},{minutes:20,mode:"Daily Mix",user_id:owner},{minutes:20},{mode:"Daily Mix"}])("rejects invalid or unknown fields: %j",async body=>{
    const response=await handleListener(request(body),"drive"); expect(response.status).toBe(400); expect(await response.json()).toEqual({ok:false,error:"Invalid request."});
    expect(mock.rpc).toHaveBeenCalledTimes(1);
  });
  it("refuses missing and revoked tokens before any private reads",async()=>{
    expect((await handleListener(request(undefined,false),"drive")).status).toBe(401); revoked=true;
    expect((await handleListener(request(),"drive")).status).toBe(401); expect(mock.from).not.toHaveBeenCalled();
  });
  it("retains JSON 400, size 413 and content-type 415 handling",async()=>{
    expect((await handleListener(request("{"),"drive")).status).toBe(400);
    expect((await handleListener(request("x".repeat(40001)),"drive")).status).toBe(413);
    expect((await handleListener(request({},true,"text/plain"),"drive")).status).toBe(415);
  });
  it("filters today's prepared Daily Mix drive in original order",async()=>{
    rows.push({...fixture(20),user_id:id(99)},{...fixture(21),is_sample:true},{...fixture(22),audio_url:null});
    program={user_id:owner,day:dailyMixDay(),drive_ids:[id(12),id(20),id(21),id(22),id(999),id(10)]};
    const response=await handleListener(request({minutes:20,mode:"Daily Mix"}),"drive"); const body=await response.json();
    expect(response.status).toBe(200); expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(body).toMatchObject({drive_ids:[id(12),id(10)],prepared:true,drive_seconds:93,current_episode_id:id(11),current_queue_index:0,queue_ids:[id(11),id(10)]});
    expect(body.episodes[0]).toMatchObject({position_seconds:12.345,completed:false});
    expect(body).toEqual({...await (await handleListener(new Request("http://localhost:8080/api/public/listener/v1/queue",{headers:{Authorization:`Bearer rml_${"a".repeat(64)}`}}),"queue")).json(),drive_ids:[id(12),id(10)],prepared:true,drive_seconds:93,segment_ids:[id(12),id(10)],program_episode_id:null,program_status:"unavailable"});
  });
  it("does not substitute the Daily Mix playlist for a 20-minute Deep Dive",async()=>{
    program={user_id:owner,day:dailyMixDay(),drive_ids:[id(10),id(12)]};
    const body=await (await handleListener(request({minutes:20,mode:"Deep Dive"}),"drive")).json();
    expect(body.prepared).toBe(false);
    expect(body.drive_ids).toEqual(buildDrive(asEpisodes(),20,1.3,false,"Deep Dive").map(e=>e.id));
  });
  it("falls back when all prepared IDs are unusable or belong to yesterday/another owner",async()=>{
    for (const p of [{user_id:owner,day:dailyMixDay(),drive_ids:[id(999)]},{user_id:id(99),day:dailyMixDay(),drive_ids:[id(10)]},{user_id:owner,day:"2020-01-01",drive_ids:[id(10)]}]) {
      program=p; const body=await (await handleListener(request(),"drive")).json();
      expect(body.prepared).toBe(false); expect(body.drive_ids).toEqual(buildDrive(asEpisodes(),20,1.3,false,"Daily Mix").map(e=>e.id));
    }
  });
  it.each(["Daily Mix","Learning Drive","Morning Drive","Deep Dive"] as const)("uses unchanged buildDrive for %s and matches the helper used by web",async mode=>{
    const input={minutes:10 as const,mode}; const expected=buildDrive(asEpisodes(),10,1.3,false,mode).map(e=>e.id);
    const initial=structuredClone(state);
    const web=await buildOwnerDrive(mock as never,owner,input); state=initial;
    const android=await (await handleListener(request(input),"drive")).json();
    expect(web.drive_ids).toEqual(expected); expect(android.drive_ids).toEqual(web.drive_ids); expect(android.prepared).toBe(false);
  });
  it("prepares a drive without changing the manual queue, cursor, progress or writer",async()=>{
    program={user_id:owner,day:dailyMixDay(),drive_ids:[id(10),id(12),id(10)]}; const saved=structuredClone(progress),before=structuredClone(state);
    const body=await (await handleListener(request(),"drive")).json();
    expect(body.queue_ids).toEqual(before.queue_ids); expect(state).toEqual(before); expect(progress).toEqual(saved);
    expect(mock.rpc.mock.calls.some(([name]) => name === "drive_queue_prepend")).toBe(false);
  });
  it("does nothing for an empty drive",async()=>{
    rows=rows.map(e=>({...e,audio_url:null})); const before=structuredClone(state);
    const body=await (await handleListener(request(),"drive")).json();
    expect(body).toMatchObject({drive_ids:[],prepared:false,drive_seconds:0}); expect(state).toEqual(before);
  });
  it.each([10,20,30,45,60,90] as const)("repeated %s-minute drive preparation never edits the manual queue or current track", async minutes => {
    const before = structuredClone(state), saved = structuredClone(progress);
    for (let attempt = 0; attempt < 2; attempt++) await buildOwnerDrive(mock as never, owner, { minutes, mode: "Daily Mix" });
    expect(state).toEqual(before); expect(progress).toEqual(saved);
    expect(mock.rpc.mock.calls.some(([name]) => name === "drive_queue_prepend")).toBe(false);
  });
  it("excludes foreign and sample episodes from ordinary selection",async()=>{
    rows.push({...fixture(20),user_id:id(99)},{...fixture(21),is_sample:true});
    const body=await (await handleListener(request(),"drive")).json(); expect(body.drive_ids).not.toContain(id(20)); expect(body.drive_ids).not.toContain(id(21));
  });
  it("signs private queue audio once, with six-hour expiry",async()=>{
    rows[0]={...rows[0]!,audio_url:null,audio_path:`${owner}/fixture.mp3`};
    program={user_id:owner,day:dailyMixDay(),drive_ids:[id(10)]};
    const body=await (await handleListener(request(),"drive")).json();
    expect(body.drive_ids).toEqual([id(10)]); expect(mock.sign).toHaveBeenCalledExactlyOnceWith([`${owner}/fixture.mp3`],21600); expect(body.episodes.find((e: {id:string}) => e.id === id(10)).audio_url).toBe(`https://example.com/${owner}/fixture.mp3`);
  });
  it("keeps drive selection within the 500-ID queue cap",()=>{
    rows=Array.from({length:501},(_,n)=>fixture(n+100,"curiosity",1));
    const selected=selectOwnerDrive(asEpisodes(),{minutes:90,mode:"Daily Mix"},1.3,[]);
    expect(selected.selected).toHaveLength(500);
    expect(selected.drive_seconds).toBe(Math.ceil(500/1.3));
  });
  it("uses the web's 500 newest episodes plus older queue references in fallback order",async()=>{
    rows=Array.from({length:501},(_,n)=>fixture(n+100,"curiosity",1));
    state.queue_ids=[id(100)]; state.episode_id=id(100);
    const selected=await buildOwnerDrive(mock as never,owner,{minutes:10,mode:"Daily Mix"});
    expect(selected.drive_ids).toEqual(asEpisodes().slice(0,500).map(e=>e.id));
    expect(selected.drive_ids).not.toContain(id(100));
  });
  it("normal selection includes only curated podcasts and uses saved other-content speed",async()=>{
    rows=[{...fixture(10,"curiosity",700),publisher:"Queued show"},{...fixture(11,"curiosity",1),publisher:"New show",inbox_state:"new"}];
    const body=await (await handleListener(request({minutes:10,mode:"Daily Mix"}),"drive")).json();
    expect(body.drive_ids).toEqual([id(10)]); expect(body.drive_seconds).toBe(539);
  });
});
