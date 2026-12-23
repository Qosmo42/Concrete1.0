const assert = require('node:assert/strict');
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:8000');
const seed = 42;
const csv = [
  'text,label',
  'team meeting moved to monday morning notice for everyone,ham',
  'Team meeting moved to Monday morning notice for everyone!,ham',
  'team meeting moved to friday morning notice for everyone,ham',
  'team planning moved to friday morning notice for everyone,ham',
  'library book return reminder for tuesday,ham',
  'library book return reminder for tuesday!,ham',
  'project presentation slides ready on shared drive,ham',
  'project presentation slides ready on shared drive!,ham',
  'flights booked for the april campus trip,ham',
  'flights booked for the april campus trip!,ham',
  'claim the cash prize from this limited offer,spam',
  'claim the cash prize from this limited offer!,spam',
  'urgent click the link to unlock reward points,spam',
  'urgent click the link to unlock reward points!,spam',
  'exclusive lottery promotion reply for a bonus payout,spam',
  'exclusive lottery promotion reply for a bonus payout!,spam',
  'lowest rates offered on instant credit approval,spam',
  'lowest rates offered on instant credit approval!,spam',
  'campus volunteering roster is posted near cafeteria,ham',
  'campus volunteering roster is posted near cafeteria!,ham',
  'unlock lifetime savings with our mystery gift coupon,spam',
  'unlock lifetime savings with our mystery gift coupon!,spam',
].join('\n');

(async()=>{
  const browser = await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH||undefined,
    headless:!process.env.HEADED,
  });
  const outside = [];
  try {
    const makeContext = async viewport => {
      const context = await browser.newContext({
        viewport, deviceScaleFactor:1, isMobile:viewport.width===390,
        hasTouch:viewport.width===390, serviceWorkers:'block',
      });
      await context.route('**/*', route=>{
        const url=new URL(route.request().url());
        if (/^https?:$/.test(url.protocol) && url.origin!==base.origin) {
          outside.push(url.href); return route.abort();
        }
        return route.continue();
      });
      return context;
    };
    const mobile=await makeContext({width:390,height:844});
    const page=await mobile.newPage();
    page.setDefaultTimeout(15000);
    const api=await mobile.request.get(new URL('/api/demo?seed='+seed,base).href);
    assert.equal(api.status(),200);
    const demo=await api.json();
    const verify = result => {
      assert.equal(result.seed,seed);
      for(const split of [result.random,result.grouped]){
        assert.equal(split.train+split.test,result.dataset.rows);
        const [[tn,fp],[fn,tp]]=split.confusion;
        assert.equal(tn+fp+fn+tp,split.test);
        assert(Math.abs(split.accuracy-(tn+tp)/split.test)<.001);
        const f1=(2*tp+fp+fn)?2*tp/(2*tp+fp+fn):0;
        assert(Math.abs(split.spamF1-f1)<.001);
      }
      assert.equal(result.grouped.overlapGroups,0);
      assert.equal(result.grouped.overlapTestRows,0);
      assert.deepEqual(result.grouped.pairs,[]);
    };
    verify(demo);
    assert(demo.random.overlapGroups>0);
    assert(demo.random.overlapTestRows>0);
    assert(demo.random.pairs.length>0);
    assert(demo.random.pairs.every(pair=>pair.trainRow!==pair.testRow&&pair.similarity>=.75));
    const valid=await mobile.request.post(new URL('/api/analyze',base).href,
      {data:{csv,seed}});
    assert.equal(valid.status(),200,await valid.text());
    const custom = await valid.json();
    verify(custom);
    assert.equal(custom.dataset.rows,22);
    assert.equal(custom.dataset.groups,10,
      'the normalized duplicate and two connected near matches make one transitive family');
    const invalidHeader=await mobile.request.post(new URL('/api/analyze',base).href,
      {data:{csv:'message,class\nhi,spam',seed}});
    assert.equal(invalidHeader.status(),400);
    const invalidSeed=await mobile.request.post(new URL('/api/analyze',base).href,
      {data:{csv,seed:'not-a-seed'}});
    assert.equal(invalidSeed.status(),400);

    await page.goto(base.href);
    await page.getByText(/private|sensitive|personal/i).first().waitFor();
    const gate=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/demo');
    await page.getByTestId('demo-run').click();
    assert((await gate).ok());
    await page.getByTestId('compare-results').waitFor();
    await page.getByTestId('evidence-panel').waitFor();
    const random=await page.getByTestId('random-overlap').innerText();
    const grouped=await page.getByTestId('grouped-overlap').innerText();
    assert.equal(random.trim(),String(demo.random.overlapGroups));
    assert.equal(grouped.trim(),'0');
    const resultText = await page.getByTestId('compare-results').innerText();
    const pct = n => (n*100).toFixed(1)+'%';
    for(const split of [demo.random,demo.grouped]){
      assert(resultText.includes(pct(split.accuracy)));
      assert(resultText.includes(pct(split.spamF1)));
    }
    const assertViewport=async()=>assert.deepEqual(await page.evaluate(() => ({
      width:innerWidth, overflow:document.documentElement.scrollWidth>innerWidth,
    })),{width:390,overflow:false});
    await assertViewport();
    const input=page.getByTestId('csv-input');
    await input.fill(csv);
    let analyzed=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/analyze');
    await page.getByTestId('analyze-run').click();
    const res=await analyzed;
    assert(res.ok(),await res.text());
    assert.equal(res.request().postDataJSON().csv.trim(),csv);
    await page.getByText('Your CSV · seed '+seed,{exact:true}).waitFor();
    await assertViewport();

    await input.fill('message,class\nhi,spam');
    analyzed=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/analyze');
    await page.getByTestId('analyze-run').click();
    assert.equal((await analyzed).status(),400);
    await page.waitForFunction(() => /text|label|header/i.test(document.querySelector('#form-status')?.innerText));
    assert.match(await page.locator('#form-status').innerText(), /text|label|header/i);

    if(process.env.SCREENSHOT_DIR){
      const dir=process.env.SCREENSHOT_DIR;
      mkdirSync(dir,{recursive:true});
      const desktop=await makeContext({width:1440,height:1100});
      const view=await desktop.newPage();
      await view.goto(base.href);
      await view.getByTestId('demo-run').click();
      await view.getByTestId('evidence-panel').waitFor();
      await view.screenshot({path:join(dir,'splitlab-desktop.png'),fullPage:true});
      await desktop.close();
    }
    assert.deepEqual(outside,[],'no third-party browser requests');
    console.log('PASS SplitLab API + desktop demo + pasted CSV + validation + 390px + no external requests');
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
