'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium,devices} = require('playwright-core');

const lab = process.env.WTE_QA_LAB;
assert.match(lab,/^\/tmp\/wte-community-qa\.[a-zA-Z0-9]+$/);
const origin='http://127.0.0.1:8954';
const rest=origin+'/wp-json/webtecnologie-pay-community/v1/account/mainnet-history';
const portal=origin+'/my-account/webtecnologie-pay-community/?wte_section=transactions';
const wallet='0x'+'1'.repeat(40);
const password=fs.readFileSync(lab+'/browser-password','utf8').trim();
let count=0;
const errors=[];
const check=(value,label)=>{assert.ok(value,label); ++count; console.log('OK '+label);};
const launch={executablePath:process.env.WTE_QA_CHROMIUM || undefined,args:['--no-sandbox']};

(async()=>{
    const browser=await chromium.launch(launch);
    try {
        async function session(desktop=true) {
            const profile=desktop ? {viewport:{width:1366,height:900}} : devices['Pixel 7'];
            const context=await browser.newContext(profile);
            await context.route('**/*',route=>{
                const target=new URL(route.request().url());
                if (target.origin!==origin || /\/wc\/store\/v\d+\/checkout/.test(target.pathname)) return route.abort();
                return route.continue();
            });
            return context;
        }
        async function pageFrom(context) {
            const page=await context.newPage();
            page.setDefaultTimeout(9500);
            page.setDefaultNavigationTimeout(40000);
            page.on('pageerror',error=>errors.push(error.message));
            return page;
        }
        async function login(page,role) {
            await page.goto(origin+'/wp-login.php');
            await page.locator('#user_login').fill('community_'+role);
            await page.locator('#user_pass').fill(password);
            await page.locator('#wp-submit').click();
            await page.waitForURL(u=>!u.pathname.endsWith('/wp-login.php'));
        }
        const guest=await session();
        const anonymous=await guest.request.post(rest,{data:{wallet}});
        check(anonymous.status()===401 && /no-store/.test(anonymous.headers()['cache-control']??''),
            'REST anonima respinta e risposta non memorizzabile');
        const guestPage=await pageFrom(guest);
        const publicPage=await guestPage.goto(origin+'/wallet-qa/');
        check(publicPage.ok() && await guestPage.locator('[data-wte-community-wallet]').isVisible(),'shortcode su WordPress pulito');
        check(await guestPage.evaluate(()=>!window.WtePayCommunityWalletConfig.projectId),'installazione pulita senza Project ID');
        await guest.close();

        const desktop=await session();
        await desktop.addInitScript(()=>{
            const account='0x'+'1'.repeat(40);
            window.ceCalls=[];
            const provider={
                on(){},off(){},
                async request({method,params}){
                    window.ceCalls.push(method);
                    if(method==='eth_requestAccounts'){localStorage.setItem('ce-qa-wallet','yes');return [account];}
                    if(method==='eth_accounts')return localStorage.getItem('ce-qa-wallet')==='yes'?[account]:[];
                    if(method==='eth_chainId')return '0x2105';
                    if(method==='eth_call'){
                        if(params[0].to!=='0xff08527f44d1a5ae349191896e9b8bc3e594dd3b')throw Error('Token inatteso');
                        return '0x'+(1000000000000000000n).toString(16).padStart(64,'0');
                    }
                    throw Error('Metodo inatteso');
                },
            };
            window.addEventListener('eip6963:requestProvider',()=>window.dispatchEvent(new CustomEvent('eip6963:announceProvider',{
                detail:{provider,info:{uuid:'bb60933d-270b-49fa-9a7f-d7ccd2ad955e',name:'Wallet fixture',rdns:'qa.wte',icon:''}},
            })));
        });
        const page=await pageFrom(desktop);
        await login(page,'customer');
        await page.goto(portal);
        check(await page.locator('[data-wte-community-account]').isVisible(),'portale nel My Account WooCommerce');
        check(await page.locator('[data-wte-community-account] nav [aria-current=page]').innerText()==='Storico','scheda corrente accessibile');
        const nonce=await page.locator('[data-wte-history-panel]').getAttribute('data-nonce');
        check((await desktop.request.post(rest,{headers:{'X-WP-Nonce':'invalid'},data:{wallet}})).status()===403,'nonce errato respinto');
        check((await desktop.request.post(rest,{headers:{'X-WP-Nonce':nonce},data:{wallet,chainId:84532}})).status()===400,
            'route rifiuta rete scelta dal client');
        await desktop.route('**/account/mainnet-history',async route=>{
            assert.ok(route.request().headers()['x-wp-nonce']);
            assert.equal(route.request().postDataJSON().wallet,wallet);
            return route.fulfill({json:{chainId:8453,fromBlock:1,toBlock:2,nextBlock:null,transfers:[{
                from:'0x'+'2'.repeat(40),to:wallet,amount:'1000000000000000000',block:2,hash:'0x'+'a'.repeat(64),
            }]}});
        });
        const box=page.locator('[data-wte-community-wallet]');
        const connect = box.getByRole('button',{name:'Collega wallet'});
        await connect.focus();
        await page.keyboard.press('Enter');
        const dialog = page.getByRole('dialog',{name:'Scegli un wallet'});
        await dialog.waitFor();
        check(await dialog.getByRole('button',{name:'Wallet fixture',exact:true}).isVisible(),'dialog nominato e raggiungibile da tastiera');
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'detached'});
        await connect.click();
        await dialog.getByRole('button',{name:'Wallet fixture',exact:true}).click();
        await box.getByText('1 WTE',{exact:true}).waitFor();
        check(await box.getByRole('button',{name:'Disconnetti'}).isVisible() && !await box.getByRole('button',{name:'Collega wallet'}).isVisible(),
            'saldo Base 8453 e singolo pulsante di connessione');
        await box.getByText('Ricevuto · 1 WTE · Blocco 2',{exact:true}).waitFor();
        check(await box.getByRole('link',{name:/Transazione .* su BaseScan/}).count()===1,'movimento finalizzato simulato e link BaseScan');
        check(!(await page.evaluate(()=>window.ceCalls)).some(method=>/sign|sendTransaction/i.test(method)),'wallet in sola lettura');
        await page.reload();
        await box.getByText('1 WTE',{exact:true}).waitFor();
        check(!(await page.evaluate(()=>window.ceCalls)).includes('eth_requestAccounts'),'ripristino dopo refresh senza autorizzazione nuova');
        await box.getByRole('button',{name:'Disconnetti'}).click();
        await connect.waitFor();
        await page.reload();
        await connect.waitFor();
        check(!await box.getByRole('button',{name:'Disconnetti'}).isVisible(),'disconnessione esplicita persistente dopo refresh');
        await desktop.close();

        const adminContext=await session();
        const admin=await pageFrom(adminContext);
        await login(admin,'admin');
        await admin.goto(origin+'/wp-admin/options-general.php?page=wtepay-community');
        await admin.locator('#wte-community-reown').fill('f'.repeat(32));
        await admin.locator('#submit').click();
        await admin.getByText('Adattatore locale WalletConnect rilevato.',{exact:true}).waitFor();
        check(await admin.locator('#wte-community-reown').inputValue()==='f'.repeat(32),'Project ID di test persistito in WordPress');
        await adminContext.close();

        const mobile=await session(false);
        await mobile.route('**/wte-community-reown/connector.js*',route=>route.fulfill({
            contentType:'text/javascript',
            body:String.raw`
                const provider={on(){},off(){},disconnect:async()=>{},async request({method}) {
                    if(method==='eth_accounts')return ['0x'+'1'.repeat(40)];
                    if(method==='eth_chainId')return '0x2105';
                    if(method==='eth_call')return '0x'+'0'.repeat(64);
                    throw Error('Metodo inatteso');
                }};
                export async function open(id,show,abort,replace,chain) {
                    if(id!=='f'.repeat(32)||chain!==8453)throw Error('Profilo Reown errato');
                    sessionStorage.setItem('reown-qa','yes');
                    await show('wc:'+'0'.repeat(64)+'@2?example=1');
                    await new Promise(resolve=>setTimeout(resolve,300));
                    return provider;
                }
                export async function restore() {return sessionStorage.getItem('reown-qa')==='yes'?provider:null;}
                export async function qr() {return 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';}
            `,
        }));
        const phone=await pageFrom(mobile);
        await phone.goto(origin+'/wallet-qa/');
        const phoneWallet=phone.locator('[data-wte-community-wallet]');
        await phoneWallet.getByRole('button',{name:'Collega wallet'}).click();
        await phone.getByRole('button',{name:'WalletConnect',exact:true}).click();
        await phone.getByAltText('Codice QR WalletConnect').waitFor();
        await phoneWallet.getByText('0 WTE',{exact:true}).waitFor();
        check(await phoneWallet.getByRole('button',{name:'Disconnetti'}).isVisible(),'WalletConnect simulato con QR e profilo Base Mainnet');
        const bounds=await phoneWallet.boundingBox();
        check(bounds.x>=0 && bounds.x+bounds.width<=phone.viewportSize().width,'portale entro il viewport mobile');
        await phone.reload();
        await phoneWallet.getByText('0 WTE',{exact:true}).waitFor();
        check(await phoneWallet.getByRole('button',{name:'Disconnetti'}).isVisible(),'ripristino WalletConnect simulato senza pairing');
        await mobile.close();
        check(errors.length===0,'nessun errore JavaScript: '+errors.join('; '));
        console.log(count+' verifiche browser Community');
    } finally {await browser.close();}
})().catch(error=>{console.error(error.stack || error.message);process.exitCode=1;});
