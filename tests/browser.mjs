import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.MM_URL || 'http://127.0.0.1:5173';
const executablePath = process.env.MM_CHROME;
const browser = await chromium.launch(executablePath ? { executablePath } : {});
const errors = [];
const widths = [320, 359, 360, 390, 599, 600, 768, 959, 960, 1024, 1199, 1200, 1440];
const main = page => page.getByRole('main');
const go = (page, path) => page.goto(base + path);
const section = (page, name) => main(page).getByRole('heading', {name, exact:true});
const action = (page, name) => main(page).getByRole('button', {name, exact:true});
const expectText = async (locator, value) => assert.match(await locator.innerText(), new RegExp(value));
const noOverflow = async page => {
  const dimensions = await page.evaluate(() => [document.documentElement.clientWidth,document.documentElement.scrollWidth]);
  assert.ok(dimensions[1] <= dimensions[0], 'No horizontal overflow at ' + dimensions.join('/'));
};

try {
  const page = await browser.newPage({ viewport:{ width:1440,height:900 }, reducedMotion:'reduce' });
  page.setDefaultTimeout(7000);
  page.on('pageerror',error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await go(page,'/home');
  await section(page,'Home').waitFor();
  await expectText(main(page), '84,500');
  await expectText(main(page), '12,400');
  await expectText(main(page), '246,800');
  await expectText(main(page), '3,200');
  await expectText(main(page), '15 May');

  for (const width of widths) {
    await page.setViewportSize({width,height:844});
    const expected = page.locator(width >= 960 ? '.side-add' : '.mobile-add');
    assert.ok(await expected.isVisible(), 'Add navigation visible at ' + width);
    assert.equal(await page.locator(width >= 960 ? '.mobile-add' : '.side-add').isVisible(), false, 'Only one Add navigation control');
    await noOverflow(page);
    if (width === 390) {
      const first = await page.getByRole('link',{ name:/Credit card bill/ }).boundingBox();
      assert.ok(first.y+first.height < 780, 'First obligation visible above navigation');
    }
  }
  await page.setViewportSize({width:1440,height:900});
  await mkdir('docs/screenshots',{recursive:true});
  for (const [theme,width,height] of [['light',1440,900],['light',390,844],['dark',1440,900],['dark',390,844]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(theme => localStorage.setItem('mm-preferences',JSON.stringify({theme,hidden:false})),theme);
    await go(page,'/home');
    await section(page,'Home').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({path:'docs/screenshots/home-'+theme+'-'+width+'.png'});
  }

  await page.setViewportSize({width:1440,height:900});
  await page.getByRole('link',{name:'Add transaction',exact:true}).click();
  await page.getByLabel('Amount · BDT',{exact:true}).fill('125.50');
  await action(page,'New category').click();
  await page.getByLabel('Category name',{exact:true}).fill('Pet care');
  await page.getByRole('dialog').getByRole('button',{name:'Save category'}).click();
  assert.equal(await page.getByLabel('Amount · BDT',{exact:true}).inputValue(),'125.50');
  await page.getByLabel('Payment source',{exact:true}).selectOption('a-3');
  await action(page,'Save expense').dblclick({force:true}).catch(() => {});
  await section(page,'Transaction details').waitFor();
  await expectText(main(page), '125.50');
  await action(page,'Edit').count().then(async count => {
    if (count) await action(page,'Edit').click();
    else await main(page).getByRole('link',{name:'Edit',exact:true}).click();
  });
  await page.getByLabel('Note · optional',{exact:true}).fill('Draft text');
  await page.getByRole('banner').getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Keep editing'}).click();
  await page.evaluate(() => history.back());
  await page.getByRole('dialog').getByRole('button',{name:'Keep editing'}).click();
  assert.equal(await page.getByLabel('Note · optional',{exact:true}).inputValue(),'Draft text');
  await page.getByRole('banner').getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Discard changes'}).click();

  await page.getByRole('navigation').getByRole('link',{name:'Activity',exact:true}).click();
  await page.getByRole('searchbox').count().then(async count => {
    const search = count ? page.getByRole('searchbox') : page.getByLabel('Search transactions');
    await search.fill('Pet care');
  });
  assert.equal(await main(page).getByRole('link',{name:/Pet care/}).count(),1);
  await action(page,'Filters').click();
  await page.getByRole('dialog').getByLabel('Entry type').selectOption('Income');
  await page.getByRole('dialog').getByRole('button',{name:'Apply filters'}).click();
  await expectText(main(page),'No matches');
  await action(page,'Clear all').click();

  await page.getByRole('link',{name:'Add transaction',exact:true}).click();
  await page.getByRole('radio',{name:'Transfer',exact:true}).check();
  await page.getByLabel('Amount · BDT',{exact:true}).fill('1000');
  await page.getByLabel('From',{exact:true}).selectOption('a-2');
  await page.getByLabel('To',{exact:true}).selectOption('a-2');
  await action(page,'Save transfer').click();
  await expectText(page.getByRole('alert'),'different destination');
  await page.getByLabel('To',{exact:true}).selectOption('a-1');
  await action(page,'Save transfer').click();
  await section(page,'Transaction details').waitFor();

  await page.getByRole('navigation').getByRole('link',{name:'Home',exact:true}).click();
  await expectText(main(page),'84,374.50');
  await page.getByRole('link',{name:/Credit card bill/}).click();
  await action(page,'Record payment').first().click();
  await page.getByLabel('Funding account',{exact:true}).selectOption('a-2');
  await page.getByLabel('Amount · BDT',{exact:true}).fill('1000');
  await action(page,'Record payment').click();
  await expectText(main(page),'7,400');
  await main(page).getByRole('link',{name:'View entry'}).click();
  await main(page).getByText('More',{exact:true}).click();
  await action(page,'Reverse entry').click();
  await page.getByRole('dialog').getByRole('button',{name:'Reverse entry'}).click();
  await expectText(main(page),'Reversed');

  await page.getByRole('navigation').getByRole('link',{name:'Insights',exact:true}).click();
  await action(page,'View as table').click();
  assert.ok(await page.getByRole('table').isVisible());
  await page.getByRole('button',{name:'Hide amounts',exact:true}).click();
  await expectText(main(page),'Amounts are hidden');
  assert.doesNotMatch(await main(page).innerText(),/৳[\d−]/);
  assert.equal(await page.locator('.chart-hits').count(),0);
  assert.doesNotMatch(await main(page).ariaSnapshot(),/৳[\d−]/);
  await page.getByRole('button',{name:'Reveal amounts',exact:true}).click();
  await page.getByRole('link',{name:'Settings',exact:true}).click();
  await action(page,'Light').click();
  await action(page,'Dark').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await go(page,'/insights?ad=rejected');
  assert.equal(await page.getByText('Advertisement · Demo',{exact:true}).count(),0);
  await go(page,'/insights?ad=demo');
  assert.ok(await page.getByText('Advertisement · Demo',{exact:true}).isVisible());

  for (const path of ['/activity','/add','/accounts','/cards/a-4','/savings/a-5','/loans','/loans/a-7','/investments/a-8','/insights','/settings/categories']) {
    await go(page,path);
    await main(page).waitFor();
    for (const width of [320,390,768,1024,1440]) { await page.setViewportSize({width,height:844}); await noOverflow(page); }
  }
  await page.setViewportSize({width:1440,height:900});
  await go(page,'/insights');
  await page.screenshot({path:'docs/screenshots/insights-dark-1440.png'});
  await go(page,'/accounts/new');
  await page.getByRole('radio', {name:'Credit card', exact:true}).check();
  await page.getByLabel('Credit limit', {exact:true}).waitFor();
  await page.getByRole('radio', {name:'Bank', exact:true}).check();
  assert.equal(await page.getByLabel('Credit limit', {exact:true}).count(), 0);
  await page.screenshot({path:'docs/screenshots/add-account-dark-1440.png'});
  const bengali = 'ঢাকার পরিবারের দৈনন্দিন খরচের জন্য সঞ্চয় ব্যাংক হিসাব';
  await page.getByLabel('Nickname',{exact:true}).fill(bengali);
  await page.getByLabel('Opening balance',{exact:true}).fill('999999999999.99');
  await action(page,'Add account').click();
  await section(page,bengali).waitFor();
  await expectText(main(page),'999,999,999,999\\.99');
  for (const width of [320,390,720,1440]) {
    await page.setViewportSize({width,height:900});
    await noOverflow(page);
  }
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(() => localStorage.setItem('mm-preferences', JSON.stringify({theme:'light',hidden:false})));
  await go(page,'/add');
  await page.getByRole('radio',{name:'Expense',exact:true}).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path:'docs/screenshots/add-transaction-light-390.png'});
  assert.deepEqual(errors,[]);
  console.log('Browser checks passed for Home, forms, Activity, card payment reversal, Insights, privacy, preferences, ads and responsive routes.');
} finally {
  await browser.close();
}

