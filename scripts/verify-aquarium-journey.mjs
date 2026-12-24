import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { withLocalServer } from './lib/localFixture.mjs';
import { captureVenue, launchVenueBrowser, openVenuePlayer } from './lib/playVenue.mjs';
import { specimen } from '../src/game/fishing/FishCollection.js';

const properties = ['apt_1802','diwang_72f','qingyun_studio','yaobu_duplex','fengqing_yacht_cabin'];
const names = ['fish_crucian','fish_mandarin','fish_red_eye','fish_grass_carp','fish_yellow_catfish','boss_neon_koi'];
const fish = (i) => specimen({ id: names[i % names.length], catchId:'tanktest:' + i, weightKg: .5 + i * .01 + i % 6 });
const tank = Array.from({length:24}, (_,i) => fish(i));
const bag = [fish(24)];
const ids = list => list.map(f=>f.catchId);
const hud = '[data-role=aquarium-viewer-hud]';

// 仅在 withLocalServer 创建的临时库内预置老玩家的存档。游戏运行中只用正式交互移动鱼。
function savedHome(dataDir, actor) {
  const db = new DatabaseSync(join(dataDir,'liuzhou.db'));
  try {
    const row=db.prepare('SELECT progress_json FROM player_saves WHERE user_id=?').get(actor.user.id);
    const profile=JSON.parse(row.progress_json);
    Object.assign(profile.properties,{ owned:properties, aquariumTier:'tank_24', openForVisit:true });
    Object.assign(profile,{ aquariumFish:tank, fishCreel:bag });
    db.prepare('UPDATE player_saves SET progress_json=? WHERE user_id=?').run(JSON.stringify(profile),actor.user.id);
  } finally {
    db.close();
  }
}

async function verify(fixture) {
  const errors=[];
  const browser=await launchVenueBrowser();
  const opened=[];
  try {
    const owner=await openVenuePlayer(browser,fixture,'tankKeeper',{errors,beforeLoad:actor=>savedHome(fixture.dataDir,actor)});
    const { page:a,actor }=owner;
    opened.push(a);
    const guest=await openVenuePlayer(browser,fixture,'tankVisitor',{errors,mobile:true});
    const b=guest.page;
    opened.push(b);
    const uid=actor.user.id;
    let photoLoads=0;
    a.on('response', response=>{
      if (response.ok() && new URL(response.url()).pathname==='/public/data/fish-studio.json') photoLoads++;
    });
    const compareCloud = async pid=>{
      assert.ok((await a.evaluate(()=>window.__MAP_STUDIO__.progressStore.flushPendingCloudSave())).ok);
      const data=await fixture.api('/api/properties/'+uid+'/'+pid,guest.actor);
      assert.ok(data.ok,data.error);
      assert.deepEqual(ids(data.property.aquariumFish),ids(tank));
      assert.equal(data.property.fishCreel,undefined);
      const {profile}=await fixture.api('/api/auth/me',actor);
      assert.deepEqual(ids(profile.aquariumFish),ids(tank));
      assert.deepEqual(ids(profile.fishCreel),ids(bag));
    };
    const atHome=async (page,pid,hostUserId)=> {
      const ok=await page.evaluate(([propertyId,hostUserId])=>{
        const e=window.__MAP_STUDIO__.realEstate;
        return (hostUserId?e.visitFriendHome({hostUserId,propertyId,hostNick:'tankKeeper'}):e.teleportToHome(propertyId)).ok;
      },[pid,hostUserId]);
      assert.ok(ok,'门牌 '+pid);
      await page.waitForFunction(key=>window.__MAP_STUDIO__.realEstate.getActiveHomeKey()===key,(hostUserId||(page===a?uid:guest.actor.user.id))+':'+pid);
    };
    const actors = async (page,pid,expected=tank)=>{
      const name=pid==='apt_1802'?'Apt1802_AquariumFishSwarm':'Residence_'+pid+'_AquariumFishSwarm';
      await page.waitForFunction(([name,ids])=>{
        const node=window.__MAP_STUDIO__.engine.scene.getObjectByName(name);
        if(!node||node.children.length!==ids.length) return false;
        for(let p=node;p;p=p.parent) if (!p.visible) return false;
        return node.children.every((child,i)=>child.visible&&child.userData.catchId===ids[i]);
      },[name,ids(expected)],{timeout:15000});
    };
    async function viewer(page, guest=false) {
      assert.ok(await page.evaluate(()=>window.__MAP_STUDIO__.aquariumViewer.enter()));
      await page.waitForSelector(hud);
      await page.waitForTimeout(490);
      assert.equal(await page.locator('[data-aqua-act=manage]').count(),guest?0:1);
    }
    async function displays(page,expected,capacity){
      // 同种交换时长度始终是 24，需等访客接收最新一帧，再核对每一尾的名称和重量。
      const rows=expected.map(f=>[f.name,(f.weightKg*2).toFixed(2)+' 斤']);
      await page.waitForFunction(([rows,capacity])=>{
        const el=document.querySelector('[data-role=aquarium-viewer-hud]');
        if (!el?.querySelector('.lz-fish-num')?.textContent.includes(rows.length+' / '+capacity+' 尾')) return false;
        const labels=[...el.querySelectorAll('.lz-aqua-fish-chip')];
        return labels.length===rows.length && rows.every(([name,weight],i)=>
          labels[i].textContent.includes(name) && labels[i].textContent.includes(weight));
      },[rows,capacity]);
      const labels=await page.locator('.lz-aqua-fish-chip').allTextContents();
      assert.equal(labels.length,rows.length);
      assert.ok(labels.every((label,i)=>rows[i].every(s=>label.includes(s))));
    }
    const close=page=>page.click('[data-aqua-act=close]');
    const click=selector=>a.click('.lz-creel '+selector);
    const select=(key,n)=>click('[data-choice='+key+'][data-index="'+n+'"]');
    const manage=async ()=>{
      await a.click('[data-aqua-act=manage]');
      await a.waitForSelector('.lz-creel [data-choice=tank]');
      assert.equal(await a.locator('.lz-creel [data-choice=tank]').count(),tank.length);
      assert.equal(await a.locator('.lz-creel [data-choice=creel]').count(),bag.length);
      await a.waitForFunction(n=>{
        const pics=[...document.querySelectorAll('.lz-creel img')];
        return pics.length===n && pics.every(img=>img.naturalWidth===280 && img.naturalHeight===168);
      },tank.length+bag.length);
      assert.equal(photoLoads,1,'换房与同种鱼共享一份缩略图缓存');
    };
    const move=async target=>{
      await click('[data-move='+target+']');
      await a.waitForSelector('.lz-creel [data-move]',{state:'detached'});
      await a.keyboard.press('Escape');
      await a.waitForSelector('.lz-creel',{state:'hidden'});
    };

    for(const [index,pid] of properties.entries()){
      await atHome(a,pid);
      await actors(a,pid);
      await compareCloud(pid);
      if(index>1) continue;
      await atHome(b,pid,uid);
      await actors(b,pid);
      await Promise.all([viewer(a),viewer(b,true)]);
      await Promise.all([displays(a,tank,24),displays(b,tank,24)]);
      await b.locator('[data-aqua-act=prev]').tap();
      await b.waitForSelector('.aq-flag:visible');
      assert.equal(await b.locator('.aq-flag').textContent(),'24');
      await a.click('[data-aqua-act=list]');
      await a.click('[data-see="11"]');
      await a.waitForSelector('.aq-flag:visible');
      assert.equal(await a.locator('.aq-flag').textContent(),'12');
      await captureVenue(a,'鱼缸-'+pid+'-房主');
      await captureVenue(b,'鱼缸-'+pid+'-访客');
      if(index===0){
        await b.setViewportSize({width:390,height:844});
        await b.waitForTimeout(1000);
        await captureVenue(b,'鱼缸-手机竖屏');
        await b.setViewportSize({width:844,height:390});
      }
      await b.tap('[data-aqua-act=next]');
      await manage();
      if(index===0){
        // 同种同数，只交换 1 号位。以往只比长度，房客一直看到旧鱼。
        assert.equal(tank[0].id,bag[0].id);
        await select('tank',0);
        await select('creel',0);
        await captureVenue(a,'鱼缸-同种交换');
        await move('tank');
        [tank[0],bag[0]]=[bag[0],tank[0]];
      }else{
        await select('tank',23);
        await move('creel');
        bag.push(tank.pop());
      }
      const syncStart=performance.now();
      await Promise.all([actors(a,pid),actors(b,pid),displays(b,tank,24),compareCloud(pid)]);
      console.log('访客收到换鱼后完整名单',pid,Math.round(performance.now()-syncStart),'ms');
      await close(b);
      assert.equal(await b.evaluate(()=>window.__MAP_STUDIO__.progressStore.getAquariumFish().length),0);
      console.log('PASS',pid,'双账号房间 · 动态交换/移鱼，场景、界面、访客、本人存档、房产快照一致，访客无管理按钮');
    }
    await atHome(b,'apt_1802');
    await actors(b,'apt_1802',[]);
    await viewer(b);
    await displays(b,[],8);
    await close(b);
    await owner.load();
    await atHome(a,'apt_1802');
    await actors(a,'apt_1802');
    await compareCloud('apt_1802');
    await viewer(a);
    await displays(a,tank,24);
    assert.deepEqual(errors,[]);
    console.log('PASS 五套住宅共享同一缸，换房和重新登录保留 23 尾在缸、2 尾鱼护');
  }catch(e){
    for(const [i,p] of opened.entries()){
      await captureVenue(p,'鱼缸-异常'+i).catch(()=>{});
      console.log('房间状态',await p.evaluate(()=>{
        const m=window.__MAP_STUDIO__;
        const states=[];
        m.engine.scene.traverse(o=>{ if(o.name?.endsWith('AquariumFishSwarm')) {
          const hidden=[];for(let x=o;x;x=x.parent) if(!x.visible)hidden.push(x.name);
          states.push([o.name,o.children.length,o.children[0]?.userData.catchId,hidden]);
        }});
        return [m.realEstate.getActiveHomeKey(),m.progressStore.getAquariumFish().length,states,
          document.querySelector('[data-role=aquarium-viewer-hud] .lz-fish-num')?.textContent];
      }).catch(()=>[]));
    }
    throw e;
  }finally{await browser.close()}
}
await withLocalServer(verify);

