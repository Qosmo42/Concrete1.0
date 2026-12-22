(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const a of document.querySelectorAll('link[rel="modulepreload"]'))i(a);new MutationObserver(a=>{for(const s of a)if(s.type==="childList")for(const r of s.addedNodes)r.tagName==="LINK"&&r.rel==="modulepreload"&&i(r)}).observe(document,{childList:!0,subtree:!0});function e(a){const s={};return a.integrity&&(s.integrity=a.integrity),a.referrerPolicy&&(s.referrerPolicy=a.referrerPolicy),a.crossOrigin==="use-credentials"?s.credentials="include":a.crossOrigin==="anonymous"?s.credentials="omit":s.credentials="same-origin",s}function i(a){if(a.ep)return;a.ep=!0;const s=e(a);fetch(a.href,s)}})();const $n={running:{label:"Çalışıyor",color:"#22c55e"},idle:{label:"Duruyor",color:"#f59e0b"},maintenance:{label:"Bakımda",color:"#3b82f6"},fault:{label:"Arızalı",color:"#ef4444"}},Hf={Hammadde:"#6b8bb0",Komponent:"#e08a2e",Ambalaj:"#c49a6c",Mamul:"#2bb3a3","Yedek Parça":"#a855f7"},Ys=["A","B","C","D"],va=6,Gl=4,us=90,hh=new Date(2026,11,19),Gf={metal:"Metal işleme · Demo Makina",gida:"Gıda · Demo Gıda"},Li=sessionStorage.getItem("erp:template")||"metal",Bc=["stok","tedarikci","urun","rota","recete","is_emri","makine","bakim","satinalma_gecmisi","musteri","ariza_gecmisi","sensor_esik","sensor"];let Ua=20261219;const fn=()=>{Ua|=0,Ua=Ua+1831565813|0;let n=Math.imul(Ua^Ua>>>15,1|Ua);return n=n+Math.imul(n^n>>>7,61|n)^n,((n^n>>>14)>>>0)/4294967296},Vf=(n,t)=>n+fn()*(t-n),fh=n=>n[Math.floor(fn()*n.length)],Wf={ç:"c",ğ:"g",ı:"i",i̇:"i",ö:"o",ş:"s",ü:"u"},qf=n=>n.trim().replace(/^"|"$/g,"").toLocaleLowerCase("tr-TR").replace(/[çğıöşü]/g,t=>Wf[t]).replace(/\u0307/g,"").replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"");function qo(n,t){const e=[];let i="",a=!1;for(let s=0;s<n.length;s++){const r=n[s];r==='"'?a&&n[s+1]==='"'?(i+='"',s++):a=!a:r===t&&!a?(e.push(i),i=""):i+=r}return e.push(i),e.map(s=>s.trim())}function Xf(n){const t=n.replace(/^\uFEFF/,"").split(/\r?\n/).filter(a=>a.trim());if(!t.length)return[];const e=[";","	",","].map(a=>[a,qo(t[0],a).length]).sort((a,s)=>s[1]-a[1])[0][0],i=qo(t[0],e).map(qf);return t.slice(1).map((a,s)=>{const r=qo(a,e);return Object.defineProperty(Object.fromEntries(i.map((o,c)=>[o,r[c]??""])),"_row",{value:s+2})})}function ph(n){try{return new TextDecoder("utf-8",{fatal:!0}).decode(n)}catch{return new TextDecoder("windows-1254").decode(n)}}function re(n){let t=String(n??"").trim().replace(/\s|₺|TL/gi,"");if(!t)return 0;t.includes(",")?t=t.replace(/\./g,"").replace(",","."):/^-?\d{1,3}(\.\d{3})+$/.test(t)&&(t=t.replace(/\./g,""));const e=Number(t);return Number.isFinite(e)?e:0}function Oa(n){const t=String(n??"").trim();let e=t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/),i,a,s,r=0,o=0;if(e)[,s,a,i,r=0,o=0]=e;else if(e=t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/))[,i,a,s,r=0,o=0]=e;else return NaN;return Math.round((new Date(+i,+a-1,+s,+r,+o)-hh)/6e4)}const Cn=[],He=(n,t,e,i)=>Cn.push({level:n,file:t,row:e,text:i}),Xo={stok:["stok_kodu","stok_adi","lokasyon","miktar"],urun:["urun_kodu","urun_adi"],rota:["urun_kodu","istasyon","sure_dk"],recete:["urun_kodu","stok_kodu","miktar"],is_emri:["is_emri_no","urun_kodu","miktar","termin"],makine:["makine_kodu","makine_adi"]},jf={sensor_esik:["makine_kodu","titresim_uyari","titresim_alarm","sicaklik_uyari","sicaklik_alarm","akim_uyari","akim_alarm"],sensor:["makine_kodu","zaman","titresim_mm_s","sicaklik_c","akim_a"]},ba={files:[],custom:!1},jo=()=>`/data/${Li}/`,Hc=n=>`erp:${Li}:${n}`;async function Yf(){const n={config:await(await fetch(`${jo()}fabrika.json`)).json()};for(const t of Bc){const e=sessionStorage.getItem(Hc(t)),i=e?null:await fetch(`${jo()}${t}.csv`),a=e??(i.ok?ph(await i.arrayBuffer()):"");if(!a.trim()){n[t]=[],Xo[t]&&He("error",t,null,`${t}.csv boş ya da yok`);continue}n[t]=Xf(a);const s=(Xo[t]??jf[t]??[]).filter(r=>n[t].length&&!(r in n[t][0]));s.length&&He(Xo[t]?"error":"warn",t,1,`${t}.csv içinde beklenen sütun yok: ${s.join(", ")} (bulunan: ${Object.keys(n[t][0]??{}).join(", ")})`),e&&(ba.custom=!0),ba.files.push({name:`${t}.csv`,rows:n[t].length,custom:!!e,url:`${jo()}${t}.csv`})}return n}function Kf(n){return Promise.all([...n].map(async t=>{const e=Bc.find(i=>t.name.toLocaleLowerCase("tr-TR").startsWith(i));return e&&sessionStorage.setItem(Hc(e),ph(await t.arrayBuffer())),e}))}function Zf(){Bc.forEach(n=>sessionStorage.removeItem(Hc(n)))}function mh(n){sessionStorage.setItem("erp:template",n)}const gh={};function Gn(n,t){(gh[n]||=[]).push(t)}function Kt(n,t){(gh[n]||[]).forEach(e=>e(t))}const h={config:{},minute:630,shiftStart:630,materials:{},cells:{},suppliers:{},products:{},workOrders:{},sequence:[],machines:{},line:{product:null,setupLeft:0,runMin:0,stopMin:0,stops:{}},purchaseOrders:[],shipments:{},log:[],poHistory:[],depts:{},customers:{},faultHistory:[],messages:[],sensorLimit:{},sensorHist:{},sensorNow:{},incidentLog:{},producedToday:0,stats:{delays:0,stops:0,savedMin:0,layoutM:0,maint:0,failed:0},claims:[],people:[],day:0,dayReports:[]},Eu=n=>{const[t,e]=String(n).split(":").map(Number);return t*60+(e||0)},jn=()=>h.config.vardiya?{s:Eu(h.config.vardiya.baslangic),e:Eu(h.config.vardiya.bitis),name:h.config.vardiya.ad||"Vardiya"}:null,gi=n=>(n%1440+1440)%1440,Ji=(n=h.minute)=>{const t=jn();return!t||gi(n)>=t.s&&gi(n)<t.e};function ro(n){const t=jn();if(!t)return n;const e=n-gi(n);return gi(n)<t.s?e+t.s:gi(n)>=t.e?e+1440+t.s:n}function Yo(n,t){const e=jn();if(!e)return n+t;for(n=ro(n);t>0;){const i=n-gi(n)+e.e-n;if(t<i)return n+t;t-=i,n=n-gi(n)+1440+e.s}return n}const wu=(n=h.minute)=>{const t=jn();return t?n-gi(n)+t.e:n-gi(n)+1440},Ea=()=>h.config.ayar_suresi_dk??20,Jf=["Paz","Pzt","Sal","Çar","Per","Cum","Cmt"],Vl=n=>new Date(+hh+n*6e4),ds=n=>`${Jf[Vl(n).getDay()]} ${Vl(n).toLocaleDateString("tr-TR",{day:"numeric",month:"short"})}`;function lt(n=h.minute){const t=(a,s)=>(a%s+s)%s,e=`${String(t(Math.floor(n/60),24)).padStart(2,"0")}:${String(t(Math.floor(n),60)).padStart(2,"0")}`,i=Math.floor(n/1440)-Math.floor(h.minute/1440);return i===0?e:i===1?`yarın ${e}`:i===-1?`dün ${e}`:`${ds(n)} ${e}`}const ka=()=>ds(h.minute),Qf=["da","de","de","te","te","te","da","de","de","da"],tp=["","da","de","da","ta","de"];function an(n){const t=(Math.floor(n)%60+60)%60,e=(Math.floor(n/60)%24+24)%24,i=t||e,a=i===0?"da":i%10?Qf[i%10]:tp[Math.floor(i/10)%10]||"de";return`${lt(n)}'${a}`}function ep(n){h.config=n.config,Ys.forEach(i=>{for(let a=1;a<=va;a++)for(let s=1;s<=Gl;s++){const r=`${i}-${String(a).padStart(2,"0")}-${s}`;h.cells[r]={id:r,rack:i,bay:a,level:s,material:null,qty:0,cap:0}}}),n.tedarikci.forEach(i=>{h.suppliers[i.tedarikci]={name:i.tedarikci,promisedDays:re(i.soz_verilen_teslim_gun)||re(i.teslim_suresi_saat)/24||3,priceDelta:re(i.fiyat_farki_yuzde)}}),(h.config.departmanlar||[{kod:"satis",ad:"Satış"},{kod:"uretim",ad:"Üretim & Planlama"},{kod:"satinalma",ad:"Satınalma"},{kod:"bakim",ad:"Bakım"},{kod:"depo",ad:"Depo"},{kod:"sevkiyat",ad:"Sevkiyat"},{kod:"yonetim",ad:"Yönetim"}]).forEach(i=>h.depts[i.kod]={code:i.kod,name:i.ad,owner:i.sorumlu||i.ad,icon:i.ikon||"•"}),h.people=(h.config.calisanlar||[]).map((i,a)=>({id:`p${a+1}`,name:i.ad,role:i.rol||"personel",dept:i.departman||"uretim",title:i.unvan||"",machine:null})),n.musteri.forEach(i=>h.customers[i.musteri]={name:i.musteri,priority:i.oncelik||"B",rep:i.satis_temsilcisi||""}),n.ariza_gecmisi.forEach(i=>h.faultHistory.push({machine:i.makine_kodu,at:Oa(i.baslangic),dur:re(i.sure_dk),reason:i.neden})),(n.sensor_esik||[]).forEach(i=>{if(!i.makine_kodu)return He("warn","sensor_esik",i._row,"Makine kodu boş, satır atlandı");h.sensorLimit[i.makine_kodu]={vibBase:re(i.titresim_baz),vibWarn:re(i.titresim_uyari),vibAlarm:re(i.titresim_alarm),tempBase:re(i.sicaklik_baz),tempWarn:re(i.sicaklik_uyari),tempAlarm:re(i.sicaklik_alarm),ampBase:re(i.akim_baz),ampWarn:re(i.akim_uyari),ampAlarm:re(i.akim_alarm)}}),(n.sensor||[]).forEach(i=>{const a=Oa(i.zaman);if(!i.makine_kodu)return He("warn","sensor",i._row,"Makine kodu boş, satır atlandı");if(!h.sensorLimit[i.makine_kodu])return He("warn","sensor",i._row,`${i.makine_kodu}: eşik kaydı yok, okuma atlandı`);if(!Number.isFinite(a))return He("warn","sensor",i._row,`${i.makine_kodu}: zaman okunamadı ("${i.zaman}")`);(h.sensorHist[i.makine_kodu]||=[]).push({at:a,vib:re(i.titresim_mm_s),temp:re(i.sicaklik_c),amp:re(i.akim_a)})}),Object.keys(h.sensorHist).forEach(i=>{h.sensorHist[i].sort((a,s)=>a.at-s.at),h.sensorNow[i]={...h.sensorHist[i].at(-1)}}),n.satinalma_gecmisi.forEach(i=>{const a=Oa(i.siparis_tarihi),s=Oa(i.teslim_tarihi);h.poHistory.push({id:i.siparis_no,code:i.stok_kodu,supplier:i.tedarikci,ordered:a,delivered:s,days:(s-a)/1440,qty:re(i.miktar)})}),n.stok.forEach(i=>{const a=h.materials[i.stok_kodu]||={code:i.stok_kodu,name:i.stok_adi,unit:i.birim,cat:i.kategori,cap:re(i.palet_kapasitesi),min:re(i.min_stok),price:re(i.birim_fiyat),idleDays:re(i.son_hareket_gun),supplier:i.tedarikci,cellIds:[]},s=h.cells[i.lokasyon];if(!i.stok_kodu)return He("warn","stok",i._row,"Stok kodu boş, satır atlandı");if(!s)return He("warn","stok",i._row,`${i.stok_kodu}: depoda "${i.lokasyon}" diye bir raf gözü yok; ${i.miktar} ${i.birim} stok rafa yerleşmedi`);let r=re(i.miktar);r<0&&(He("warn","stok",i._row,`${i.stok_kodu}: negatif stok (${i.miktar}) 0 kabul edildi`),r=0),Object.assign(s,{material:a.code,qty:r,cap:a.cap}),a.cellIds.push(s.id)}),n.urun.forEach(i=>{h.products[i.urun_kodu]={code:i.urun_kodu,name:i.urun_adi,price:re(i.satis_fiyati),cost:re(i.birim_maliyet),demand:re(i.aylik_talep),route:[],bom:[]}}),n.rota.sort((i,a)=>re(i.sira)-re(a.sira)).forEach(i=>h.products[i.urun_kodu]?.route.push({station:i.istasyon,time:re(i.sure_dk)})),n.recete.forEach(i=>h.products[i.urun_kodu]?.bom.push({code:i.stok_kodu,qty:re(i.miktar),station:i.istasyon})),Object.values(h.products).forEach(i=>i.rate=pn(i.code)),n.is_emri.forEach(i=>{if(h.workOrders[i.is_emri_no])return He("warn","is_emri",i._row,`${i.is_emri_no} iki kez geçiyor; ilki kullanıldı`);h.workOrders[i.is_emri_no]={id:i.is_emri_no,customer:i.musteri,product:i.urun_kodu,qty:re(i.miktar),done:re(i.tamamlanan),unit:0,due:Oa(i.termin),order:re(i.sira),penalty:re(i.gecikme_cezasi_yuzde_gun)||1,informed:!1,_row:i._row,_raw:i.termin}}),h.producedToday=0;const t=Object.fromEntries(n.bakim.map(i=>[i.makine_kodu,{last:Oa(i.son_bakim),period:re(i.periyot_gun),dur:re(i.bakim_suresi_dk),part:i.yedek_parca,qty:re(i.adet)||1}]));n.makine.forEach((i,a)=>{h.machines[i.makine_kodu]={id:i.makine_kodu,name:i.makine_adi,type:i.tip,operator:i.operator,power:re(i.guc_kw),index:a,status:"running",stopReason:null,waitingFor:null,waitingSpare:null,maintenanceLeft:0,maintKind:null,plannedMaint:!1,maint:t[i.makine_kodu]||null,produced:20+Math.floor(fn()*25),runMin:140,downMin:0,downs:{}}}),np(),Object.values(h.machines).forEach(i=>{if(!i.operator)return;let a=h.people.find(s=>s.name===i.operator);a?a.machine=i.id:h.people.push(a={id:`op-${i.id}`,name:i.operator,role:"personel",dept:"uretim",title:"Operatör",machine:i.id})}),h.people.some(i=>i.role==="patron")||h.people.unshift({id:"p0",name:h.depts.yonetim?.owner||"Fabrika Müdürü",role:"patron",dept:"yonetim",title:"Genel Müdür",machine:null}),Object.values(h.depts).forEach(i=>{i.code!=="yonetim"&&!h.people.some(a=>a.role==="yonetici"&&a.dept===i.code)&&h.people.push({id:`m-${i.code}`,name:i.owner,role:"yonetici",dept:i.code,title:`${i.name} sorumlusu`,machine:null})});try{JSON.parse(sessionStorage.getItem(`erp:${Li}:people`)||"[]").forEach(i=>{h.people.some(a=>a.id===i.id)||h.people.push(i),i.machine&&h.machines[i.machine]&&(h.people.forEach(a=>{a!==i&&a.machine===i.machine&&(a.machine=null)}),h.machines[i.machine].operator=i.name)})}catch{}h.shiftStart=h.minute;const e=h.config.baslangic_bosta;e&&h.machines[e.makine]&&Object.assign(h.machines[e.makine],{status:"idle",stopReason:e.neden}),h.line.product=h.workOrders[h.sequence[0]]?.product;for(let i=1;i<=3;i++)vh(i,i===1?.65:i===2?.2:1,i===3?"ready":"loading");Yt("info","Sistem",`${h.config.ad}: ERP verisi yüklendi (${ba.files.length} dosya).`)}function np(){Object.values(h.products).forEach(n=>{n.route.filter(e=>!h.machines[e.station]).forEach(e=>He("warn","rota",null,`${n.code} rotasında makine listesinde olmayan istasyon "${e.station}" atlandı`)),n.route.filter(e=>h.machines[e.station]&&!(e.time>0)).forEach(e=>He("warn","rota",null,`${n.code} rotasında ${e.station} süresi 0 ya da okunamadı; istasyon atlandı`)),n.route=n.route.filter(e=>h.machines[e.station]&&e.time>0),n.bom.filter(e=>!h.materials[e.code]).forEach(e=>He("warn","recete",null,`${n.code} reçetesindeki ${e.code} stok listesinde yok`)),n.bom=n.bom.filter(e=>h.materials[e.code]),n.route.length||He("error","rota",null,`${n.code} (${n.name}) için geçerli rota yok; bu ürünün iş emirleri planlanamaz`),n.rate=n.route.length?pn(n.code):0}),Object.values(h.workOrders).forEach(n=>{const t=h.products[n.product]?h.products[n.product].route.length?Number.isFinite(n.due)?n.qty>0?null:"miktar 0 ya da okunamadı":`termin okunamadı ("${n._raw}"; beklenen 19.12.2026 18:00)`:`${n.product} ürününün rotası yok`:`ürün listesinde olmayan "${n.product}" ürününü istiyor`;if(t){He("error","is_emri",n._row,`${n.id} atlandı: ${t}`),delete h.workOrders[n.id];return}n.done>n.qty&&(He("warn","is_emri",n._row,`${n.id}: tamamlanan (${n.done}) miktardan (${n.qty}) fazla; ${n.qty} kabul edildi`),n.done=n.qty)}),h.sequence=Object.values(h.workOrders).sort((n,t)=>n.order-t.order).map(n=>n.id),Object.keys(h.machines).length||He("error","makine",null,"Makine listesi boş: üretim hattı çizilemez"),h.sequence.length||He("error","is_emri",null,"Planlanabilir iş emri yok"),Object.keys(h.sensorLimit).forEach(n=>{h.machines[n]||He("warn","sensor_esik",null,`Makine listesinde olmayan "${n}" eşiği yok sayıldı`)}),Object.keys(h.sensorHist).forEach(n=>{h.machines[n]||(He("warn","sensor",null,`Makine listesinde olmayan "${n}" okumaları yok sayıldı`),delete h.sensorHist[n],delete h.sensorNow[n])})}function vh(n,t=0,e="loading"){const i=Object.values(h.shipments),a=["34 KLM 482","41 TR 2210","16 AFB 907","06 ZRT 114","35 YNC 63","59 BD 7751"],s=Object.values(h.workOrders).filter(c=>!i.some(u=>u.wo===c.id)),r=s.find(c=>c.done>0)??s[0];if(!r)return;const o=h.config.palet_basina_adet??Math.max(1,Math.round(r.qty/8));h.shipments[n]={id:`SVK-${8800+Math.floor(fn()*199)}`,dock:n,wo:r.id,customer:r.customer,plate:fh(a.filter(c=>!i.some(u=>u.plate===c))),product:h.products[r.product]?.name??r.product,qty:Math.max(1,Math.ceil(Math.max(r.done,1)/o)),progress:t,status:e}}function Yt(n,t,e){const i={time:lt(),at:h.minute,level:n,source:t,text:e};h.log.unshift(i),h.log.length=Math.min(h.log.length,60),Kt("log",i)}function on(n){const t=h.materials[n];return t?t.cellIds.reduce((e,i)=>e+h.cells[i].qty,0):0}function pn(n,t={}){const e=h.products[n];return e?.route.length?60/Math.max(...e.route.map(i=>i.time*(t[i.station]??1))):0}function Qi(n,t={}){const e=h.products[n];return e?.route.length?e.route.reduce((i,a)=>a.time*(t[a.station]??1)>i.time*(t[i.station]??1)?a:i).station:Object.keys(h.machines)[0]}const $e=()=>h.sequence.map(n=>h.workOrders[n]).find(n=>n.done<n.qty),Ce=n=>(h.products[n]?.route??[]).map(t=>t.station),_h=n=>{const t=$e();return t?Ce(t.product).includes(n):!1},Ko=()=>{const n=$e();return!!n&&h.line.setupLeft===0&&Ce(n.product).every(t=>h.machines[t]?.status==="running")};function nr(){if(h.line.setupLeft>0)return"Ayar / ürün değişimi";const n=$e();if(!n)return null;const t=Ce(n.product).map(e=>h.machines[e]).find(e=>e&&e.status!=="running");return t?t.status==="fault"?t.waitingSpare?"Yedek parça bekleme":"Arıza":t.status==="maintenance"?"Bakım":t.waitingFor?"Malzeme bekleme":"Makine başlatılmadı":null}function Mn(n,t){t??=h.materials[n]?.supplier;const e=h.suppliers[t]||{name:t,promisedDays:3,priceDelta:0};let i=h.poHistory.filter(c=>c.code===n&&c.supplier===t),a="malzeme";if(i.length<2&&(i=h.poHistory.filter(c=>c.supplier===t),a="tedarikçi"),!i.length)return{supplier:t,sup:e,n:0,avg:e.promisedDays,sd:0,p80:e.promisedDays*1.2,min:e.promisedDays,max:e.promisedDays,onTime:null,promised:e.promisedDays,priceDelta:e.priceDelta,scope:"söz",last:[]};const s=i.map(c=>c.days).sort((c,u)=>c-u),r=s.reduce((c,u)=>c+u,0)/s.length,o=Math.sqrt(s.reduce((c,u)=>c+(u-r)**2,0)/s.length);return{supplier:t,sup:e,n:i.length,avg:r,sd:o,p80:s[Math.min(s.length-1,Math.floor(s.length*.8))],min:s[0],max:s.at(-1),onTime:Math.round(i.filter(c=>c.days<=e.promisedDays+.01).length/i.length*100),promised:e.promisedDays,priceDelta:e.priceDelta,scope:a,last:[...i].sort((c,u)=>u.ordered-c.ordered).slice(0,5)}}function ip(n){return[...new Set([h.materials[n]?.supplier,...h.poHistory.filter(e=>e.code===n).map(e=>e.supplier)])].filter(e=>e&&e!=="-").map(e=>Mn(n,e))}let ap=0;const sp=()=>Math.sqrt(-2*Math.log(1-fn()))*Math.cos(2*Math.PI*fn()),wn=n=>!!n.maint&&on(n.maint.part)>=n.maint.qty,Ro=n=>n.maint?n.maint.last+n.maint.period*1440:1/0;function yh(n,t){const e=h.materials[n];if(!e)return;let i=t;for(const a of e.cellIds.map(s=>h.cells[s]).filter(s=>s.qty>0).sort((s,r)=>s.qty-r.qty)){const s=Math.min(a.qty,i);if(a.qty=+(a.qty-s).toFixed(2),i-=s,Kt("cell",a),i<=0)break}e.idleDays=0}function rp(n,t){const e=h.materials[n];let i=t;for(const s of e.cellIds.map(r=>h.cells[r]).sort((r,o)=>r.qty-o.qty)){const r=Math.min(s.cap-s.qty,i);if(s.qty+=r,i-=r,Kt("cell",s),i<=0)break}const a=Object.values(h.cells).filter(s=>!s.material).sort((s,r)=>r.bay-s.bay||s.level-r.level);for(;i>0&&a.length;){const s=a.shift(),r=Math.min(e.cap,i);Object.assign(s,{material:n,qty:r,cap:e.cap}),e.cellIds.push(s.id),i-=r,Kt("cell",s)}return t-i}function Sn(n){const t=h.sensorLimit[n],e=h.sensorNow[n],i=h.sensorHist[n]||[];if(!t||!e)return null;const a=i.filter(g=>g.at>=h.minute-360),s=a[0]||i[0]||e,r=Math.max(.5,(e.at-s.at)/60),o=(e.vib-s.vib)/r,c=(e.temp-s.temp)/r,u=[{key:"titreşim",value:e.vib,warn:t.vibWarn,alarm:t.vibAlarm,slope:o,unit:"mm/s",base:t.vibBase},{key:"sıcaklık",value:e.temp,warn:t.tempWarn,alarm:t.tempAlarm,slope:c,unit:"°C",base:t.tempBase},{key:"akım",value:e.amp,warn:t.ampWarn,alarm:t.ampAlarm,slope:0,unit:"A",base:t.ampBase}],l=u.filter(g=>g.value>=g.warn),d=(l.length?l:u).sort((g,_)=>_.value/_.warn-g.value/g.warn||_.slope-g.slope)[0],m=d.value>=d.alarm?"alarm":d.value>=d.warn||d.slope>.15&&d.value>=d.base*1.35?"warn":d.value>=d.base*1.2?"watch":"ok",f=d.slope>.05?Math.max(0,(d.alarm-d.value)/d.slope):null;return{id:n,now:e,lim:t,hist:i,recent:a,worst:d,level:m,hoursToAlarm:f,vibSlope:o,tempSlope:c}}function op(n){const t=h.sensorLimit[n];if(!t)return;const e={at:h.minute,vib:t.vibBase,temp:t.tempBase,amp:t.ampBase};h.sensorNow[n]=e,(h.sensorHist[n]||=[]).push(e)}let Zo=7331;const Jo=()=>(Zo=Zo*16807%2147483647,Zo/2147483647);function lp(){Object.values(h.machines).forEach(n=>{const t=h.sensorLimit[n.id],e=h.sensorNow[n.id];if(!t||!e||n.status==="maintenance")return;const i=Sn(n.id),a=i&&(i.level==="warn"||i.level==="alarm"||i.vibSlope>.12),s=n.status==="running"?1:.25,r={at:h.minute,vib:Math.max(.2,e.vib+(a?.012:(t.vibBase-e.vib)*.02)*s+(Jo()-.5)*.03),temp:Math.max(15,e.temp+(a?.04:(t.tempBase-e.temp)*.02)*s+(Jo()-.5)*.08),amp:Math.max(.4,e.amp+(a?.008:(t.ampBase-e.amp)*.02)*s+(Jo()-.5)*.04)};h.sensorNow[n.id]=r,h.minute%15===0&&h.sensorHist[n.id].push({...r});const o=Sn(n.id);o?.level==="alarm"&&n.status==="running"&&(n.prevAt==null||n.prevAt>h.minute)&&(Object.assign(n,{status:"fault",stopReason:`${o.worst.key} alarm eşiğini aştı`,faultAt:h.minute,repairAt:null}),Yt("error",n.name,`Sensör alarmı: ${o.worst.key} ${o.worst.value.toFixed(1)} ${o.worst.unit}`),Kt("alert",{level:"error",title:`${n.name} durdu`,text:`Sensör alarmı: ${o.worst.key} eşiği aşıldı.`,machine:n.id}),Kt("machine",n))})}function Js(n,t,e){n.maint&&on(n.maint.part)>=n.maint.qty&&yh(n.maint.part,n.maint.qty),Object.assign(n,{status:"maintenance",maintenanceLeft:t,maintKind:e,waitingSpare:null,plannedMaint:!1}),Kt("machine",n)}const kt={start(n){const t=h.machines[n];Object.assign(t,{status:"running",stopReason:null}),Yt("info",t.name,"Makine başlatıldı."),Kt("machine",t)},report(n,t){const e=h.machines[n];Object.assign(e,{status:"fault",stopReason:t,faultAt:h.minute,repairAt:null}),Yt("error",e.name,`Operatör bildirdi: ${t}`),Kt("alert",{level:"error",title:`${e.name} durdu`,text:`Operatör bildirimi: ${t}`,machine:e.id}),Kt("machine",e)},planPreventive(n,t=h.minute,e=null){const i=h.machines[n];!i||i.status==="maintenance"||(i.prevAt=Math.max(h.minute,t),i.prevBy=e,i.maint&&!wn(i)&&!h.purchaseOrders.some(a=>a.code===i.maint.part&&a.status!=="Teslim alındı")&&kt.order(i.maint.part,Math.max(2,i.maint.qty*2),"ahead"),Yt("info",i.name,`${e??"Bakım"} önleyici bakımı ${lt(i.prevAt)} için planladı.`),Kt("machine",i))},resolveFault(n){const t=h.machines[n];if(t.repairAt??=h.minute,!wn(t))return kt.orderSpare(n);Yt("info",t.name,`Bakım ekibi müdahale ediyor, ${h.materials[t.maint.part].name} depodan alındı.`),Js(t,30,"repair")},orderSpare(n){const t=h.machines[n],e=h.materials[t.maint.part];kt.order(e.code,Math.max(t.maint.qty*2,2)),t.waitingSpare=e.code,t.stopReason=`${t.stopReason} · yedek parça bekleniyor`,Kt("machine",t)},planMaintAtSetup(n){const t=h.machines[n];t.plannedMaint=!0,h.stats.maint++,Yt("info",t.name,"Periyodik bakım bir sonraki ürün değişim ayarına planlandı.")},maintainNow(n){const t=h.machines[n];Yt("info",t.name,"Periyodik bakım başlatıldı."),Js(t,t.maint?.dur??30,"periodic")},order(n,t,e,i){const a=h.materials[n];i||=a.supplier;const s=Mn(n,i),r=Math.max(.03,s.avg+sp()*(s.sd||s.avg*.1)),o=Math.max(5,Math.round(r*1440)),c={id:`SAS-${5101+h.purchaseOrders.length}`,code:n,qty:t,status:"Yolda",eta:o,supplier:i,orderedAt:h.minute,expected:h.minute+Math.round(s.avg*1440)};return h.purchaseOrders.push(c),e==="stop"&&h.claims.push({kind:"stop",ref:n,po:c.id,label:`${a.name} siparişi (${c.id})`,at:h.minute,done:!1}),e==="ahead"&&(h.stats.ahead=(h.stats.ahead||0)+1),Yt("info","Satınalma",`${c.id}: ${i} firmasına ${t} ${a.unit} ${a.name}. Bu tedarikçi geçmişte ortalama ${s.avg<1?`${(s.avg*24).toLocaleString("tr-TR",{maximumFractionDigits:1})} saatte`:`${s.avg.toLocaleString("tr-TR",{maximumFractionDigits:1})} günde`} getirdi, beklenen varış ${lt(c.expected)}.`),Kt("purchase",c),c},expedite(n){const t=h.purchaseOrders.find(e=>e.id===n);t.eta=Math.max(5,Math.round(t.eta*.5)),t.expected=h.minute+Math.round((t.expected-h.minute)*.5),t.expedited=!0,Yt("info","Satınalma",`${t.id} için acil teslim istendi (${lt(h.minute+t.eta)}).`)},receive(n){const t=h.purchaseOrders.find(u=>u.id===n);if(!t||t.status==="Teslim alındı")return;t.status="Teslim alındı";const e=h.materials[t.code],i=rp(t.code,t.qty),a=Mn(t.code,t.supplier),s=t.arrivedAt??h.minute,r=(s-t.orderedAt)/1440;h.poHistory.push({id:t.id,code:t.code,supplier:t.supplier,ordered:t.orderedAt,delivered:s,days:r,qty:t.qty,live:!0});const o=Mn(t.code,t.supplier),c=u=>u<1?`${(u*24).toLocaleString("tr-TR",{maximumFractionDigits:1})} saat`:`${u.toLocaleString("tr-TR",{maximumFractionDigits:1})} gün`;Yt("success","Mal Kabul",`${t.id} teslim alındı (${c(r)}), ${i} ${e.unit} ${e.name} rafa yerleşti. ${t.supplier} ortalaması: ${c(a.avg)} → ${c(o.avg)}.`),Kt("alert",{level:"success",title:"Malzeme geldi",text:`${e.name} +${i} ${e.unit}. ${t.supplier} bu sefer ${c(r)} sürdü; ortalama ${c(a.avg)} → ${c(o.avg)} olarak güncellendi.`}),Object.values(h.machines).forEach(u=>{u.waitingFor===t.code&&(Object.assign(u,{status:"running",stopReason:null,waitingFor:null}),Yt("success",u.name,"Malzeme geldi, üretim devam ediyor."),Kt("machine",u)),u.waitingSpare===t.code&&(Yt("success",u.name,"Yedek parça geldi, onarım başladı."),Js(u,30,"repair"))})},notify(n,t,e,i,a,s="info"){const r=[];return[].concat(t).forEach(o=>{if(a&&h.messages.some(u=>u.ref===a&&u.to===o))return;const c={id:++ap,at:h.minute,from:n,to:o,title:e,text:i,ref:a,level:s,ack:!1,escalated:!1};h.messages.unshift(c),r.push(c.id)}),r.length&&(Yt("info","İletişim",`${h.depts[n]?.name??"Sistem"} → ${[].concat(t).map(o=>h.depts[o]?.name).join(", ")}: ${e}`),Kt("message",r)),r},ack(n){const t=h.messages.find(e=>e.id===n);!t||t.ack||(t.ack=!0,t.ackAt=h.minute,Yt("success",h.depts[t.to]?.name??"Departman",`"${t.title}" uyarısını üstlendi (${h.minute-t.at} dk sonra).`),Kt("message",[n]))},addOrder({customer:n,product:t,qty:e,due:i,position:a}){const r=`IE-${Math.max(...Object.keys(h.workOrders).map(c=>Number(c.replace(/\D/g,"").slice(0,5))||0))+1}`,o=h.customers[n]?.priority;return h.workOrders[r]={id:r,customer:n,product:t,qty:e,done:0,unit:0,due:i,order:99,penalty:o==="A"?2:1,informed:!1,source:"satis",createdAt:h.minute},a==null||a>=h.sequence.length?h.sequence.push(r):h.sequence.splice(a,0,r),h.customers[n]||={name:n,priority:"B",rep:h.depts.satis?.owner},Yt("success","Satış",`${r}: ${n} için ${e} ${h.products[t].name} siparişi onaylandı, termin ${lt(i)}.`),r},splitOrder(n,t,e){const i=h.workOrders[n],a=Math.max(Math.ceil(i.done),Math.floor(t)),s=i.qty-a;if(s<=0)return null;i.qty=a,i.split=!0;const r=`${n}-B`;return h.workOrders[r]={...i,id:r,qty:s,done:0,unit:0,due:e,informed:!0,split:!0},h.sequence.splice(h.sequence.indexOf(n)+1,0,r),Yt("success","Satış",`${i.customer} kısmi teslimi kabul etti: ${a} adet ${lt(i.due)}, kalan ${s} adet ${lt(e)}.`),r},resequence(n,t,e){const i=h.sequence;h.sequence=n,h.stats.savedMin+=t,e??=n.reduce((s,r,o)=>i.indexOf(r)-o>i.indexOf(s)-n.indexOf(s)?r:s,n[0]);const a=h.workOrders[e];a&&!h.claims.some(s=>s.kind==="delay"&&s.ref===e&&!s.done)&&h.claims.push({kind:"delay",ref:e,label:`${a.customer} siparişi`,at:h.minute,done:!1}),Yt("success","Planlama",`Üretim sırası güncellendi: ${n.filter(s=>h.workOrders[s].done<h.workOrders[s].qty).join(" → ")}`)},informCustomer(n,t){const e=h.workOrders[n];e.due=t,e.informed=!0,Yt("info","Satış",`${e.customer} bilgilendirildi, yeni termin ${lt(t)}.`)},swapCells(n,t,e){const i=h.cells[n],a=h.cells[t],s=u=>{if(!u.material)return;const l=h.materials[u.material];l.cellIds=l.cellIds.filter(d=>d!==n&&d!==t),l.cellIds.push(u.id)},[r,o,c]=[i.material,i.qty,i.cap];Object.assign(i,{material:a.material,qty:a.qty,cap:a.cap}),Object.assign(a,{material:r,qty:o,cap:c}),s(i),s(a),h.stats.layoutM+=e,Yt("success","Depo",`Taşıma emri: ${n} ↔ ${t}. Forklift yolu günde ~${Math.round(e)} m kısalır.`),Kt("cell",i),Kt("cell",a)},stockIn(n,t){const e=h.cells[n],i=Math.min(t,e.cap-e.qty);e.qty+=i,Yt("info","Depo",`${e.id}: +${i} giriş.`),Kt("cell",e)},stockOut(n,t){const e=h.cells[n],i=Math.min(t,e.qty);e.qty-=i,Yt("info","Depo",`${e.id}: −${i} çıkış.`),Kt("cell",e)},dispatch(n){const t=h.shipments[n];!t||t.status!=="ready"||(t.status="departed",Yt("success","Sevkiyat",`${t.customer} sevkiyatı yola çıktı (${t.plate}), irsaliye kesildi.`),Kt("shipment",t))}};function cp(n){h.shipments[n].status="empty",Kt("shipment",h.shipments[n]),setTimeout(()=>{vh(n,0,"loading"),Yt("info","Sevkiyat",`Rampa ${n}: yeni araç yanaştı.`),Kt("shipment-new",h.shipments[n]),Kt("shipment",h.shipments[n])},6e3)}const up={laser:["Nozul hasarı","Lens kirlendi"],press:["Hidrolik kaçak","Conta patladı"],cnc:["Kesici uç kırıldı"],robot:["Torç çarpması","Tel besleme sıkıştı"],paint:["Tabanca tıkandı"],assembly:["Tornavida arızası"],pack:["Streç film koptu"],tank:["Mil keçesi kaçırıyor"],tunnel:["Conta kaçağı"],carousel:["Nozul tıkandı","Başlık aşındı"]};function bh(n=!0){if(h.minute++,!Ji(h.minute-1)||!Ji()){Tu(),Au(),jn()&&gi(h.minute)===jn().e&&(Yt("info","Vardiya",`${jn().name} bitti (${lt()}). Hat durdu.`),Kt("dayEnd")),Kt("minute"),n&&Kt("tick");return}const t=Object.values(h.machines),e=Ko();t.forEach(s=>{if(s.waitingFor){const r=h.products[$e()?.product]?.bom.find(o=>o.code===s.waitingFor)?.qty??1;on(s.waitingFor)>=r&&(Object.assign(s,{status:"running",stopReason:null,waitingFor:null}),Yt("success",s.name,"Malzeme hazır, üretim devam ediyor."))}if(s.status==="maintenance"&&--s.maintenanceLeft<=0){s.maintKind==="periodic"&&s.maint&&(s.maint.last=h.minute),s.maintKind==="repair"&&s.faultAt!=null&&(h.faultHistory.push({machine:s.id,at:s.faultAt,dur:h.minute-s.faultAt,reason:(s.stopReason||"Arıza").split(" · ")[0],live:!0}),s.faultAt=null);const r=s.maintKind==="preventive";Object.assign(s,{status:"running",stopReason:null,maintKind:null}),op(s.id),Yt("success",s.name,r?"Önleyici bakım bitti; sensör değerleri normale döndü, arıza önlendi.":"Bakım bitti, üretime döndü."),r&&(h.stats.prevented=(h.stats.prevented||0)+1)}else if(s.status==="running"&&s.prevAt!=null&&h.minute>=s.prevAt)(!s.maint||wn(s))&&(s.prevAt=null,Yt("info",s.name,`Önleyici bakım başladı (${s.prevBy??"Bakım"} planladı).`),Js(s,20,"preventive"));else if(s.status==="running"&&e&&_h(s.id)&&fn()<15e-5){Object.assign(s,{status:"fault",stopReason:fh(up[s.type]||["Arıza"]),faultAt:h.minute,repairAt:null});const r=s.maint&&h.materials[s.maint.part];Yt("error",s.name,`Operatör bildirdi: ${s.stopReason}`),Kt("alert",{level:"error",title:`${s.name} durdu`,text:`${s.stopReason}. ${r?wn(s)?"Yedek parça depoda var.":"Yedek parça depoda YOK!":""}`,machine:s.id})}if(s.status==="running")s.runMin++;else{s.downMin++;const r=s.status==="fault"?s.waitingSpare?"Yedek parça bekleme":"Arıza":s.status==="maintenance"?"Bakım":s.waitingFor?"Malzeme bekleme":"Başlatılmadı";s.downs[r]=(s.downs[r]||0)+1}Kt("machine",s)}),lp();const i=$e();if(h.line.setupLeft>0)--h.line.setupLeft===0&&Yt("info","Üretim",`Ayar bitti, ${h.products[h.line.product].name} üretimi başladı.`);else if(i&&Ko()){const s=h.products[i.product];if(i.product!==h.line.product)h.line.product=i.product,h.line.setupLeft=Ea(),Yt("info","Üretim",`Ürün değişimi: ${s.name} için ${Ea()} dk ayar.`),t.filter(r=>r.plannedMaint).forEach(r=>{Yt("success",r.name,`Periyodik bakım ayar süresinde yapılıyor (ek duruş: ${Math.max(0,r.maint.dur-Ea())} dk).`),Js(r,r.maint.dur,"periodic")});else{if(i.unit===0){const r=s.bom.find(o=>on(o.code)<o.qty);if(r){const o=h.machines[r.station],c=h.materials[r.code];Object.assign(o,{status:"idle",stopReason:`Malzeme yok: ${c.name}`,waitingFor:c.code}),Yt("error",o.name,`Malzeme bitti (${c.name}), hat durdu.`),Kt("alert",{level:"error",title:"Hat malzeme bekliyor",text:`${c.name} bitti, ${o.name} durdu.`,machine:o.id}),Kt("machine",o)}else s.bom.forEach(o=>yh(o.code,o.qty))}Ko()&&(i.unit+=s.rate/60,i.unit>=1&&(i.unit=0,i.done++,h.producedToday++,Ce(i.product).forEach(r=>h.machines[r]&&h.machines[r].produced++),Kt("unit",{wo:i,n:i.done}),i.done>=i.qty&&(Yt("success","Üretim",`${i.id} (${i.customer}) tamamlandı.`),Kt("alert",{level:"success",title:"İş emri tamamlandı",text:`${i.id} · ${i.customer}`}))))}}const a=nr();a?(h.line.stopMin++,h.line.stops[a]=(h.line.stops[a]||0)+1):h.line.runMin++,Object.values(h.shipments).forEach(s=>{s.status==="loading"&&(s.progress=Math.min(1,s.progress+Vf(.004,.012)),s.progress>=1&&(s.status="ready",Yt("info","Sevkiyat",`Rampa ${s.dock}: ${s.customer} yüklemesi bitti.`)),Kt("shipment",s))}),Tu(),dp(),Au(),Kt("minute"),n&&Kt("tick")}function Tu(){h.purchaseOrders.forEach(n=>{n.status==="Boşaltılıyor"&&h.minute-n.arrivedAt>=15&&kt.receive(n.id),n.status==="Yolda"&&--n.eta<=0&&(n.status="Boşaltılıyor",n.arrivedAt=h.minute,Kt("purchase-arrived",n))})}function dp(){const n=h.config.yanitsiz_uyari_dk??90,t=h.messages.filter(i=>!i.ack&&!i.escalated&&i.to!=="yonetim"&&!i.ref?.startsWith("req")&&Ji()&&h.minute-i.at>=n&&(i.level==="error"||i.from!=="sistem"));t.forEach(i=>i.escalated=!0);const e=t.reduce((i,a)=>((i[a.to]||=[]).push(a),i),{});Object.entries(e).forEach(([i,a])=>{const s=h.depts[i];kt.notify("sistem","yonetim",`Yanıtsız uyarı: ${s?.name}`,`${a.length} uyarı ${n}+ dakikadır ${s?.name} tarafından üstlenilmedi: ${a.map(r=>`"${r.title}"`).join(", ")}. Sorumlu: ${s?.owner}.`,`esc-${i}-${h.minute}`,"error")}),Object.entries(e).forEach(([i,a])=>Yt("warn","Hatırlatma",`${h.depts[i]?.owner} (${h.depts[i]?.name}): ${a.length} uyarı ${n} dk'dır bekliyor, hatırlatma gönderildi.`)),t.length&&Kt("alert",{level:"warn",title:"Hatırlatma gönderildi",text:`${Object.keys(e).map(i=>h.depts[i]?.name).join(", ")}: ${t.length} uyarı ${n} dakikadır üstlenilmedi; sorumlulara hatırlatıldı.`})}function Au(){h.claims.filter(n=>!n.done).forEach(n=>{if(n.kind==="delay"){const t=h.workOrders[n.ref];if(!t)return Object.assign(n,{done:!0,ok:null});t.done>=t.qty?Cr(n,h.minute<=t.due+1,`${n.label} termininde bitti`,`${n.label} yine de ${Math.round((h.minute-t.due)/6)/10} saat geç bitti`):h.minute>t.due&&Cr(n,!1,"",`${n.label} termini geçti, henüz bitmedi`)}else n.kind==="stop"&&(Object.values(h.machines).some(e=>e.waitingFor===n.ref)&&(n.waited=!0),h.purchaseOrders.find(e=>e.id===n.po)?.status==="Teslim alındı"?Cr(n,!n.waited,`${n.label} hat durmadan geldi`,`${n.label} geldi ama hat bu malzemeyi bekleyerek durdu`):n.waited&&h.minute-n.at>1440&&Cr(n,!1,"",`${n.label} gelmeden hat durdu`))})}function Cr(n,t,e,i){Object.assign(n,{done:!0,ok:t,endedAt:h.minute}),t?(h.stats[n.kind==="delay"?"delays":"stops"]++,Yt("success","Takip",`Önlem tuttu: ${e}.`)):(h.stats.failed++,Yt("warn","Takip",`Önlem yetmedi: ${i}.`),Kt("alert",{level:"warn",title:"Önlem yetmedi",text:`${i}. Yeni öneriler Yapılacaklar listesinde.`}))}let ir=null;function hp(){let n=0;for(;!Ji()&&n++<2e3;)bh(!1);h.producedToday=0,h.shiftStart=h.minute,h.day++,Object.assign(h.line,{runMin:0,stopMin:0,stops:{}}),Object.values(h.machines).forEach(t=>Object.assign(t,{runMin:0,downMin:0,downs:{}})),Yt("info","Vardiya",`${jn()?.name??"Vardiya"} başladı (${lt()}).`),Kt("dayStart"),Kt("tick")}let hs=1;function fp(n){hs=n}function hr(){ir||=setInterval(()=>{for(let n=0;n<hs&&ir;n++)bh(n===hs-1||!Ji())},1e3)}function Co(){clearInterval(ir),ir=null}const Po=()=>!!ir,qt=(n,t=0)=>Number(n).toLocaleString("tr-TR",{maximumFractionDigits:t,minimumFractionDigits:t}),De=n=>{const t=Math.abs(n),e=n<0?"−":"";return t>=1e6?`${e}₺${qt(t/1e6,2)} milyon`:t>=1e3?`${e}₺${qt(t/1e3,0)} bin`:`${e}₺${qt(t)}`};function he(n){if(n=Math.max(0,n),n<60)return`${Math.max(5,Math.round(n/5)*5)} dk`;if(n>=2880)return`${qt(n/1440,1)} gün`;const t=Math.round(n/10)*10,e=Math.floor(t/60),i=t%60;return i?`${e} sa ${i} dk`:`${e} saat`}const yo=()=>h.config.gunluk_calisma_saati??24,Lo=n=>h.purchaseOrders.find(t=>t.code===n&&t.status!=="Teslim alındı");function rn(n=h.sequence,t={}){const{ovr:e={},downs:i={},extra:a={},risk:s=!1,ignoreDown:r=!1,ignoreMaterial:o=!1,shift:c={}}=t,u=h.minute,l={};Object.values(h.machines).forEach(M=>{let b=u;if(!r)if(M.status==="fault")if(wn(M)||!M.maint)b=u+40;else{const U=Lo(M.maint.part);b=(U?Math.max(u+30,U.expected):u+Mn(M.maint.part).avg*1440)+30}else M.status==="maintenance"&&(b=u+M.maintenanceLeft);i[M.id]&&(b=Math.max(b,i[M.id])),c[M.id]&&(b=Math.max(u,b-c[M.id])),l[M.id]=b});const d=Object.fromEntries(Object.keys(h.materials).map(M=>[M,on(M)])),m=h.purchaseOrders.filter(M=>M.status!=="Teslim alındı").map(M=>({...M,arrive:M.status==="Yolda"?Math.max(u+30,M.expected??u+M.eta):u+10})).sort((M,b)=>M.arrive-b.arrive),f=M=>{for(;m.length&&m[0].arrive<=M;){const b=m.shift();d[b.code]+=b.qty}};let g=Yo(u,h.line.setupLeft),_=h.line.product;const v=[],p=[],T={};for(const M of n){const b=a[M]??h.workOrders[M];if(b.done>=b.qty)continue;const U=h.products[b.product],R=Ce(b.product);_&&_!==b.product&&(g=ro(g),p.push({at:g,from:_,to:b.product}),g=Yo(g,Ea())),_=b.product;const L=60/pn(U.code,e)/(s?ql(b.product):1),D=g;let k=b.done;for(let E=0;E<b.qty-b.done;E++){if(g=ro(Math.max(g,...R.map(w=>l[w]??u))),f(g),!o&&!(E===0&&b.unit>0))for(const w of U.bom){if(d[w.code]<w.qty){const z=T[w.code]||={code:w.code,at:g,wo:M,station:w.station,wait:0},V=m.find(j=>j.code===w.code);V&&(z.wait+=V.arrive-g,z.po=V.id,g=ro(V.arrive),f(g))}d[w.code]-=w.qty}g=Yo(g,L*(E===0?1-b.unit:1)),g<=b.due+.01&&k++}v.push({id:M,start:D,end:g,due:b.due,late:g-b.due,byDue:Math.floor(k),qty:b.qty})}return f(1/0),Object.values(T).forEach(M=>M.deficit=Math.max(0,-d[M.code])),{orders:v,setups:p,shortages:Object.values(T).sort((M,b)=>M.at-b.at),end:g,stockAfter:d}}function pp(n,t){const e=h.sequence,i=e.indexOf(n),a=new Set(t.orders.filter(s=>s.late>0).map(s=>s.id));for(let s=i-1;s>=Math.max(0,i-8);s--){const r=[...e];r.splice(i,1),r.splice(s,0,n);const o=rn(r).orders;if(o.find(c=>c.id===n)?.late<=0&&o.every(c=>c.late<=0||a.has(c.id)))return{seq:r,before:e[s]}}return null}let Pr=null,ku="";function ji(){const n=`${h.minute}|${h.sequence.join()}|${Object.values(h.machines).map(s=>s.status).join()}|${h.purchaseOrders.map(s=>s.status+s.eta).join()}|${Object.values(h.workOrders).map(s=>s.done+":"+s.due).join()}|${Object.values(h.cells).reduce((s,r)=>s+r.qty,0)}`;if(Pr&&n===ku)return Pr;const t=rn(),e=t.orders.filter(s=>s.late>0),i=new Set([...e].sort((s,r)=>s.due-r.due).slice(0,3).map(s=>s.id)),a=e.map(s=>({...s,fix:i.has(s.id)?pp(s.id,t):null}));return Pr={plan:t,late:a,shortages:t.shortages.map(mp),maint:_p(t)},ku=n,Pr}function ta(n,t){const e=h.minute,i=h.materials[n].supplier;return ip(n).map(a=>({...a,main:a.supplier===i,arrive:e+a.avg*1440,arriveP80:e+a.p80*1440,inTime:t==null||e+a.avg*1440<=t,safe:t==null||e+a.p80*1440<=t})).sort((a,s)=>s.main-a.main||a.avg-s.avg)}function fr(n){const t=n.find(a=>a.main)||n[0],e=[...n].sort((a,s)=>a.avg-s.avg);if(t.safe)return{main:t,best:t,alt:null,why:null};if(t.inTime){const a=e.find(s=>s.safe&&s!==t);return{main:t,best:a||t,alt:a||null,why:a?"güvenli":"riskli"}}const i=e.find(a=>a.inTime)||e[0];return{main:t,best:i,alt:i!==t?i:null,why:"geç"}}function mp(n){const t=h.materials[n.code],e=ta(n.code,n.at),{main:i,best:a,alt:s}=fr(e),{qty:r}=ps(n.code,n.deficit,a.supplier),o=n.at-i.avg*1440;return{...n,m:t,qty:r,opts:e,main:i,best:a,alt:s,sup:{name:i.supplier,leadHours:i.avg*24},orderBy:o,due:o-h.minute<240||!i.inTime,inTime:a.inTime,lateBy:a.arrive-n.at,openPO:Lo(n.code)}}function fs(n={}){const t=Object.values(h.products).filter(r=>pn(r.code,n)>0);if(!t.length)return{avail:yo()*30,hours:0,util:0,unitsAtMix:0,units:0,marginPerUnit:0,marginPerHour:0};const e=yo()*30,i=t.reduce((r,o)=>r+o.demand/pn(o.code,n),0)+t.length*30*Ea()/60,a=t.reduce((r,o)=>r+o.demand,0),s=t.reduce((r,o)=>r+o.demand*(o.price-o.cost),0);return{avail:e,hours:i,util:i/e,unitsAtMix:a*e/i,units:a,marginPerUnit:s/a,marginPerHour:s/i}}function ks(n,t){const e=h.minute,i=rn(),a=rn(h.sequence,{downs:{[n]:e+t*60}}),s=a.orders.map(g=>{const _=i.orders.find(M=>M.id===g.id),v=h.workOrders[g.id],p=Math.max(0,g.late)-Math.max(0,_.late),T=v.qty*h.products[v.product].price;return{id:g.id,w:v,delta:g.end-_.end,late:g.late,wasLate:_.late,extraLate:p,penalty:p/1440*(v.penalty/100)*T,end:g.end}}),r=Math.max(0,(a.end-i.end)/60),o=fs(),c=r*(h.config.hat_saatlik_maliyet??1e4),u=s.reduce((g,_)=>g+_.penalty,0),l=o.util>.85?r*o.marginPerHour*Math.min(1,(o.util-.85)/.15):0,d=h.machines[n],m=Object.values(h.products).filter(g=>Ce(g.code).includes(n)).map(g=>g.name),f=d.maint?h.materials[d.maint.part]:null;return{m:d,hours:t,rows:s,affected:s.filter(g=>g.delta>1),newlyLate:s.filter(g=>g.late>0&&g.wasLate<=0),lostHours:r,lineCost:c,penalty:u,lostMargin:l,total:c+u+l,util:o.util,uses:m,part:f,partStock:f?on(f.code):0,partLead:f?Mn(f.code).avg*24:null}}function Do(n,t=h.config.talep_buyume??.1){const e=n.etki==="paralel"?{[n.istasyon]:.5}:{[n.istasyon]:n.sure_carpani??.7},a=Object.values(h.products).map(v=>({p:v,before:{rate:pn(v.code),neck:Qi(v.code)},after:{rate:pn(v.code,e),neck:Qi(v.code,e)},uses:Ce(v.code).includes(n.istasyon)})),s=fs(),r=fs(e),o=r.unitsAtMix-s.unitsAtMix,c=s.units*(1+t),u=Math.max(0,Math.min(o,c-s.unitsAtMix)),l=u*s.marginPerUnit,d=(n.guc_kw??0)*r.avail*Math.min(1,r.util)*(h.config.elektrik_kwh_tl??3)*(n.etki==="paralel"?.5:.3),m=l-d,f=rn().orders.filter(v=>v.late>0).length,g=rn(h.sequence,{ovr:e}).orders.filter(v=>v.late>0).length,_=a.some(v=>v.uses&&v.before.neck===n.istasyon);return{cand:n,ovr:e,products:a,capB:s,capA:r,extraUnits:o,sellable:u,demandAhead:c,growth:t,gain:l,energy:d,net:m,payback:m>1e3?n.fiyat/m:1/0,lateB:f,lateA:g,wasNeck:_}}let Wl=1;const Fs=()=>(Wl=Wl*16807%2147483647)/2147483647;let Qo=null,Ru=-1;function Gc(){if(Qo&&Ru===h.minute)return Qo;const n=fs(),t=Object.values(h.products).reduce((a,s)=>a+(s.rate>0?s.demand:0),0),e=t?Math.min(1,n.unitsAtMix/t):0,i={};return Object.values(h.products).forEach(a=>{a.rate>0&&a.bom.forEach(s=>i[s.code]=(i[s.code]||0)+s.qty*a.demand*e/30)}),Qo=i,Ru=h.minute,i}const pr=Gc;function ps(n,t=0,e){const i=h.materials[n],a=Gc()[n]||0,s=Mn(n,e),r=i.cap||1,o=Math.max(t+(i.min||0),a*((s.p80??s.avg)+3)),c=Math.max(r,Math.ceil(o/r)*r);return{qty:c,days:a>0?c/a:null,use:a}}function xh(){const n=h.minute,t=Math.floor(n/1440)*1440,e=yo(),i=pr(),a=Object.fromEntries(Object.keys(h.materials).map(f=>[f,on(f)])),s=f=>h.materials[f].cap*Math.max(1,h.materials[f].cellIds.length),r=Object.values(h.products),o=r.reduce((f,g)=>f+g.demand,0)/r.reduce((f,g)=>f+g.demand/pn(g.code),0),c=[];Wl=97+Object.keys(h.machines).length;for(let f=-7;f<0;f++){const g={};Object.keys(a).forEach(M=>{let b=a[M]+(i[M]||0)*-f*(.9+Fs()*.2);b>s(M)&&(b=s(M)*(.55+Fs()*.4)),g[M]=b});const _={},v=[];let p=0;Object.values(h.machines).forEach(M=>{const b=Fs()<.3?Math.round(20+Fs()*110):0,U=["Arıza","Malzeme bekleme","Ayar uzadı","Operatör yok"][Math.floor(Fs()*4)];p+=b,_[M.id]={color:b>90?"#ef4444":b>0?"#f59e0b":"#22c55e",text:b?`${b} dk duruş · ${U}`:"Duruş yok"},b>60&&v.push(`${M.name}: ${b} dk ${U.toLocaleLowerCase("tr-TR")}`)});const T=Math.max(.7,1-p/(e*60*2.5));c.push({d:f,start:t+f*1440,kind:"past",stock:g,machines:_,events:v,produced:Math.round(e*o*T),availPct:T})}const u=bo("smart"),l=bo("erp");c.push(...u.days);const d=u.days.filter(f=>f.d>0).reduce((f,g)=>f+g.freeHours,0),m=r.reduce((f,g)=>(g.price-g.cost)*pn(g.code)>(f.price-f.cost)*pn(f.code)?g:f);return{days:c,free30:d,freeUnits:d*pn(m.code),bestP:m,util:fs().util,backlog30:c.at(-1).backlog,stockedOut:u.everOut,erpStockouts:l.everOut,erpLostUnits:Math.max(0,u.producedTotal-l.producedTotal)}}function Mh(n){const t=pr()[n]||0;h.materials[n];const e=Mn(n).p80;return Math.ceil(t*e+t)}function gp(){return Object.keys(pr()).map(n=>({m:h.materials[n],rop:Mh(n)})).filter(n=>n.m&&n.rop>n.m.min*1.15)}function bo(n){const t=h.minute,e=Math.floor(t/1440)*1440,i=yo(),a=pr(),s=Object.values(h.products),r=Object.fromEntries(Object.keys(h.materials).map(p=>[p,on(p)])),o=h.sequence.map(p=>h.workOrders[p]).filter(p=>p.done<p.qty).map(p=>({product:p.product,rem:p.qty-p.done,wo:p.id})),c=h.purchaseOrders.filter(p=>p.status!=="Teslim alındı").map(p=>({code:p.code,qty:p.qty,at:Math.max(t,p.expected??t+p.eta)})),u=new Set,l=new Set,d=new Set(c.map(p=>p.code)),m={},f=[];let g=h.line.product,_=0;const v=(p,T,M)=>Object.keys(a).forEach(b=>{const U=h.materials[b];if(n==="none")return;const R=n==="erp"?U.min:Mh(b);if(d.has(b)||r[b]>=R)return;const L=Mn(b).avg*1440,D=Math.ceil((a[b]*7+R-Math.max(0,r[b]))/U.cap)*U.cap;c.push({code:b,qty:D,at:T+L}),d.add(b),p>0&&M.push(`Sipariş: ${U.name} (${he(L)} sonra gelir)`)});for(let p=0;p<=30;p++){const T=e+p*1440,M=T+1440,b=[],U=new Set;p>=1&&s.forEach(w=>o.push({product:w.code,rem:w.demand/30,forecast:!0})),v(p,p===0?t:T,b),c.filter(w=>w.at<M&&!w.done).forEach(w=>{r[w.code]+=w.qty,w.done=!0,d.delete(w.code),u.delete(w.code)});let R=p===0?i*(M-t)/1440:i,L=0;for(;R>.01&&o.length;){const w=o[0],z=h.products[w.product];g!==w.product&&(R-=Ea()/60,g=w.product);const V=pn(z.code);let j=Math.min(w.rem,R*V),Q=null;if(z.bom.forEach(Y=>{const ut=Math.max(0,r[Y.code])/Y.qty;ut<j&&(j=ut,Q=Y)}),z.bom.forEach(Y=>r[Y.code]-=Y.qty*j),w.rem-=j,R-=j/V,L+=j,Q){if(m[Q.code]??=T+(p===0?t-T:0)+((p===0?i*(M-t)/1440:i)-R)*60,n==="none"){r[Q.code]=1e12;continue}u.has(Q.code)||(u.add(Q.code),l.add(Q.code),b.push(`Biter: ${h.materials[Q.code].name} biter, ${z.name} üretimi durur`)),U.add(Q.station);break}w.rem<=.01&&o.shift()}_+=L;const D=o.length?0:Math.max(0,R),k=o.reduce((w,z)=>w+z.rem,0),E={};Object.values(h.machines).forEach(w=>{const z=Ro(w),V=z>=T&&z<M;V&&b.push(`Bakım: ${w.name} periyodik bakımı${wn(w)?"":" (yedek parça yok!)"}`),E[w.id]=U.has(w.id)?{color:"#ef4444",text:"Malzeme yok, duruyor"}:V?{color:"#3b82f6",text:"Periyodik bakım günü"}:p===0?{color:$n[w.status].color,text:$n[w.status].label}:{color:"#22c55e",text:"Planlı üretim"}}),h.sequence.forEach(w=>{const z=h.workOrders[w];z.due>=T&&z.due<M&&p>0&&b.push(`Termin: ${z.customer}`)}),f.push({d:p,start:T,kind:p===0?"today":"future",stock:{...r},machines:E,events:b,produced:Math.round(L),freeHours:D,backlog:Math.round(k)})}return{days:f,everOut:[...l],producedTotal:_,runOut:m}}let tl=null,Cu=-1;function Sh(n){(!tl||h.minute-Cu>=5)&&(tl=bo("none").runOut,Cu=h.minute);const t=tl[n];return t==null?null:Math.max(0,Math.floor((t-h.minute)/1440))}let oo=null,Pu=-1;function ea(){if(oo&&h.minute-Pu<5)return oo;const n=h.minute,t=bo("none");pr();const e=Object.entries(t.runOut).map(([i,a])=>{const s=h.materials[i],r=ta(i,a),{main:o,best:c,alt:u,why:l}=fr(r),d=a-o.p80*1440,m=a-o.avg*1440,f=o.inTime?d-n<1440?"now":d-n<3*1440?"soon":"ok":"late",{qty:g}=ps(i);return{code:i,m:s,needAt:a,opts:r,main:o,best:c,alt:u,why:l,latest:d,latestAvg:m,status:f,qty:g,coverDays:(a-n)/1440,openPO:Lo(i)}}).filter(i=>!i.openPO&&i.m.cat!=="Mamul").sort((i,a)=>i.latest-a.latest);return oo=e,Pu=n,e}const wa=()=>oo=null;function vp(){return Object.values(h.suppliers).map(n=>{const t=h.poHistory.filter(s=>s.supplier===n.name);if(!t.length)return null;const e=t.reduce((s,r)=>s+r.days,0)/t.length,i=Math.round(t.filter(s=>s.days<=n.promisedDays+.01).length/t.length*100),a=[...new Set(t.map(s=>h.materials[s.code]?.name).filter(Boolean))];return{s:n,n:t.length,avg:e,onTime:i,delay:e-n.promisedDays,mats:a,live:t.filter(s=>s.live).length}}).filter(Boolean).sort((n,t)=>t.delay-n.delay)}function _p(n){const t=h.minute,e=[];return Object.values(h.machines).forEach(i=>{if(!i.maint||i.status==="maintenance"||i.plannedMaint)return;const a=Ro(i),s=a-t;if(s>3*1440)return;const r=h.materials[i.maint.part],o=r?Mn(r.code):null,c=o&&{name:o.supplier,leadHours:o.avg*24,avg:o.avg,n:o.n},u=r&&Lo(r.code),l=wn(i),d=n.setups.find(g=>g.at>t&&g.at<a+360),m=d?Ce(d.to).includes(i.id):!0,f=d?m?Math.max(0,i.maint.dur-Ea()):0:i.maint.dur;e.push({m:i,due:a,left:s,part:r,sup:c,po:u,ok:l,nextSetup:d,extra:f,arrivesAfterDue:o?t+o.avg*1440>a:!1})}),e.sort((i,a)=>i.left-a.left)}function Vc(){const n=new Set(Object.values(h.products).flatMap(e=>e.bom.map(i=>i.code))),t=Object.values(h.materials).filter(e=>e.idleDays>=us&&!n.has(e.code)&&!["Mamul","Yedek Parça"].includes(e.cat)).map(e=>({m:e,total:on(e.code),value:on(e.code)*e.price}));return{list:t,value:t.reduce((e,i)=>e+i.value,0)}}const Lu=n=>Math.abs(-32.1+(n.bay-.5)*2.7+11)+(n.level-1)*4;function Eh(){return Gc()}function yp(){const n=Eh(),t=a=>a?(n[a]||0)/h.materials[a].cap:0,e=Object.values(h.cells).filter(a=>a.material&&a.qty>0);let i=null;return e.forEach(a=>{const s=t(a.material);s<3||e.forEach(r=>{if(r.material===a.material||h.materials[r.material].cat==="Yedek Parça")return;const o=t(r.material);if(o>.5)return;const c=Lu(a)-Lu(r),u=(s-o)*2*c;c>5&&u>150&&(!i||u>i.saving)&&(i={far:a,near:r,saving:u,tf:s})})}),i}function Ra(){const n=h.line.runMin+h.line.stopMin||1,t=$e();return{running:!nr(),reason:nr(),availability:(h.line.runMin+140)/(n+140),stopMin:h.line.stopMin,stops:h.line.stops,wo:t,rate:t?pn(t.product):0}}const wh=n=>n.toLocaleLowerCase("tr-TR").replace(/[?!.,'’]/g," "),bp=new Set("nerede hangi kaç var mı mi ne zaman durumu nasıl bana göster stok stoğu sipariş siparişi siparişim malzeme makine makinesi biter bitecek bitiyor gecikecek gecikir yetişir yetişecek bugün durursa olur saat saatlik".split(" ")),Du=n=>wh(n).split(/\s+/).filter(t=>t.length>=3&&!bp.has(t));function xp(n){const t=Du(n);let e=null;const i=s=>t.reduce((r,o)=>r+(Du(s).some(c=>c.startsWith(o)||o.startsWith(c))?1:0),0),a=(s,r,o)=>{const c=i(o);c&&(!e||c>e.score)&&(e={kind:s,id:r,score:c})};return Object.values(h.materials).forEach(s=>a("material",s.code,`${s.name} ${s.code}`)),Object.values(h.machines).forEach(s=>a("machine",s.id,`${s.name} ${s.id}`)),Object.values(h.workOrders).forEach(s=>a("wo",s.id,`${s.customer} ${s.id}`)),e}function Mp(n){const t=h.machines[n],e=Sn(n);if(!t||!e)return null;const i=t.maint?wn(t):!0,a=i?.7:t.maint?Mn(t.maint.part).avg*24+.5:4,s=Math.max(2,a),r=ks(n,s),o=Ce($e()?.product).includes(n),c=h.config.hat_saatlik_maliyet??1e4,u=20/60*(o?c:(h.config.iscilik_saat_tl??450)*2);return{m:t,sh:e,wi:r,spare:i,faultHours:s,nowCost:u,faultCost:r.total,saved:Math.max(0,r.total-u),customers:[...new Set(r.affected.map(l=>l.w.customer))]}}function ar(n){const t=Sn(n);if(!t)return null;const e=h.minute,i=h.machines[n],s=t.hoursToAlarm!=null?Math.max(e+20,Math.round(e+t.hoursToAlarm*60-30)):e+240,o=rn().setups.find(l=>l.at>e+10&&l.at+20<=s),c=!i.maint||wn(i),u=o?{at:o.at,why:"ürün değişim ayarı sırasında hat zaten duruyor, ek duruş olmaz"}:{at:e,why:"yakın zamanda ürün değişimi yok; 20 dk planlı duruş, plansız arızadan ucuz"};return{deadline:s,slot:u,partOk:c,part:i.maint&&h.materials[i.maint.part]}}function Sp(n){const t=wh(n),e=(...r)=>r.some(o=>t.includes(o)),i=ji(),a=xp(n);if(e("sensör","sensor","titreşim","sıcaklık","kestirim","önleyici")){const r=Object.keys(h.sensorNow).map(Sn).filter(Boolean).sort((u,l)=>(l.level==="alarm")-(u.level==="alarm")||(l.level==="warn")-(u.level==="warn")||l.worst.value/l.worst.alarm-u.worst.value/u.worst.alarm);if(!r.length)return{text:"Bu fabrikada makine sensör kaydı yok. Durumlar ERP ve operatör bildirimiyle izleniyor.",focus:null};const o=r.filter(u=>u.level==="warn"||u.level==="alarm"),c=o[0]||r[0];return{text:o.length?o.map(u=>{const l=ar(u.id);return`<b>${h.machines[u.id].name}</b>: ${u.worst.key} ${qt(u.worst.value,1)} ${u.worst.unit} (uyarı ${qt(u.worst.warn,1)}). Bakımı en geç <b>${lt(l.deadline)}</b>'e kadar yaptırın${h.machines[u.id].prevAt!=null?`; ${lt(h.machines[u.id].prevAt)} için planlandı`:""}.`}).join("<br>"):`Tüm makinelerin titreşim, sıcaklık ve akımı eşiklerin altında. En yüksek: <b>${h.machines[c.id].name}</b> ${c.worst.key} ${qt(c.worst.value,1)} ${c.worst.unit}.`,focus:{type:"machine",id:c.id}}}if(e("ne zaman sipariş","sipariş vermeli","sipariş zamanı","tedarikçi","kaç günde","satınalma","satın alma")){if(a?.kind==="material"){const o=h.materials[a.id],c=ea().find(l=>l.code===o.code),u=ta(o.code);return{text:`<b>${o.name}</b> tedarikçileri: `+u.map(l=>`${l.supplier} ort. <b>${qt(l.avg,1)} gün</b> (${l.n} sipariş, söz ${qt(l.promised,1)} gün)`).join("; ")+". "+(c?`Yeni sipariş verilmezse <b>${he(c.needAt-h.minute)}</b> sonra biter; en geç <b>${lt(c.latest)}</b> sipariş verilmeli.`:"Önümüzdeki 30 gün için yeterli."),buttons:c&&c.status!=="ok"?[{label:`${qt(c.qty)} ${o.unit} sipariş ver (${c.best.supplier})`,do:"order",code:o.code,qty:c.qty,supplier:c.best.supplier}]:[],focus:{type:"material",code:o.code}}}const r=ea().filter(o=>o.status!=="ok");return{text:r.length?r.map(o=>`<b>${o.m.name}</b>: ${he(o.needAt-h.minute)} sonra lazım, ${o.main.supplier} ort. ${qt(o.main.avg,1)} günde getiriyor → ${o.status==="late"?`<b style="color:var(--red)">geç kalındı</b>${o.alt?`, ${o.alt.supplier} ${qt(o.alt.avg,1)} günde yetiştirir`:""}`:o.status==="now"?"<b>şimdi sipariş ver</b>":`en geç ${lt(o.latest)}`}`).join("<br>"):"Önümüzdeki 3 günde sipariş verilmesi gereken malzeme yok.",buttons:r.filter(o=>o.status!=="soon").slice(0,3).map(o=>({label:`${o.m.name}: ${qt(o.qty)} ${o.m.unit} (${o.best.supplier})`,do:"order",code:o.code,qty:o.qty,supplier:o.best.supplier})),focus:{purchasing:!0}}}if(e("durursa","dursa","arızalanırsa","bozulursa")){const r=a?.kind==="machine"?a.id:Qi($e()?.product??Object.keys(h.products)[0]),o=Number((t.match(/(\d+)\s*(saat|sa)/)||[])[1])||(e("gün")?24:4),c=ks(r,o);return{text:`<b>${c.m.name}</b> ${o} saat durursa: ${c.affected.length?`${c.affected.length} sipariş gecikir (${c.affected.map(u=>u.w.customer).join(", ")})`:"açık siparişler etkilenmez"}. Tahmini etki <b>${De(c.total)}</b>.`,focus:{whatIf:r,hours:o}}}if(e("yatırım","alsak","eklesek","alırsak","eklersek"))return{text:(h.config.yatirim_adaylari||[]).map(Do).map(o=>`<b>${o.cand.ad}</b>: ${o.extraUnits>1?`+${qt(o.extraUnits)} ${h.config.birim_adi}/ay, geri ödeme ${isFinite(o.payback)?`${qt(o.payback,1)} ay`:"yok"}`:"darboğaz değişmediği için kapasite artmaz"}`).join("<br>"),focus:{invest:!0}};if(e("boş kapasite","satılabilir","ek sipariş","kapasite")){const r=xh();return{text:r.free30>1?`Önümüzdeki 30 günde talep tahminine göre ~<b>${qt(r.free30)} saat</b> boş kapasite var: yaklaşık <b>${qt(r.freeUnits)} ${h.config.birim_adi} ${r.bestP.name}</b> daha satılabilir.`:"Önümüzdeki 30 günde hat tam dolu; ek sipariş için kapasite yok.",focus:{time:14}}}if(a?.kind==="wo"){const r=h.workOrders[a.id],o=i.plan.orders.find(u=>u.id===r.id);if(!o)return{text:`<b>${r.customer}</b> siparişi (${r.id}) tamamlandı.`};const c=i.late.find(u=>u.id===r.id);return{text:`<b>${r.customer}</b> (${r.id}): ${r.done}/${r.qty} hazır. Plana göre <b>${an(o.end)}</b> biter, termin ${lt(r.due)}. `+(c?`<b style="color:var(--red)">${he(c.late)} gecikme riski.</b> ${c.fix?`Çözüm: ${c.fix.before} siparişinin önüne alınırsa ikisi de yetişir.`:""}`:'<b style="color:var(--green)">Zamanında yetişir.</b>'),buttons:c?.fix?[{label:"Sırayı değiştir",do:"reseq",seq:c.fix.seq,saved:c.late}]:[],focus:{plan:!0}}}if(a?.kind==="material"){const r=h.materials[a.id],o=r.cellIds.filter(l=>h.cells[l].qty>0),c=i.shortages.find(l=>l.code===r.code),u=Sh(r.code);return{text:`<b>${r.name}</b> depoda <b>${o.length} gözde</b> (${o.join(", ")}), toplam <b>${qt(on(r.code),1)} ${r.unit}</b>. `+(c?`Mevcut plana göre <b>${an(c.at)}</b> ${c.wo} için yetmeyecek.`:u!=null?`Yeni sipariş verilmezse ~${u} gün yeter.`:"Önümüzdeki 30 gün için yeterli.")+" Raflarını işaretledim.",buttons:c&&!c.openPO?[{label:`${qt(c.qty)} ${r.unit} sipariş ver (${c.best?.supplier??r.supplier})`,do:"order",code:r.code,qty:c.qty,supplier:c.best?.supplier}]:[],focus:{type:"material",code:r.code}}}if(a?.kind==="machine"){const r=h.machines[a.id],o=Object.entries(r.downs).map(([c,u])=>`${c} ${u} dk`).join(", ");return{text:`<b>${r.name}</b>: ${$n[r.status].label.toLocaleLowerCase("tr-TR")}${r.stopReason?` (${r.stopReason})`:""}. Bugünkü duruşları: ${o||"yok"}. Sonraki periyodik bakım: ${r.maint?lt(Ro(r)):"—"}.`,focus:{type:"machine",id:r.id}}}if(e("gecik","termin","yetiş","teslim")){const r=i.plan.orders.map(c=>`${h.workOrders[c.id].customer}: ${lt(c.end)} ${c.late>0?`<b style="color:var(--red)">(${he(c.late)} geç)</b>`:"✓"}`),o=i.late.find(c=>c.fix);return{text:(i.late.length?`<b>${i.late.length} sipariş</b> gecikme riski taşıyor.`:"Tüm siparişler zamanında yetişiyor.")+"<br>"+r.join("<br>"),buttons:o?[{label:`Sırayı değiştir (${h.workOrders[o.id].customer} yetişsin)`,do:"reseq",seq:o.fix.seq,saved:o.late}]:[],focus:{plan:!0}}}if(e("bakım","yedek","parça"))return{text:i.maint.length?i.maint.map(r=>`<b>${r.m.name}</b>: bakım ${lt(r.due)}, ${r.part.name} ${r.ok?"depoda var ✓":r.po?"siparişte":'<b style="color:var(--red)">depoda yok</b>'}`).join("<br>"):"Önümüzdeki 3 günde periyodik bakım yok.",focus:{view:"uretim"}};if(e("eksik","bit","yeter","malzeme","stok"))return i.shortages.length?{text:i.shortages.map(r=>`<b>${r.m.name}</b>: ${an(r.at)} ${r.wo} için bitecek${r.openPO?" (sipariş yolda)":""}.`).join("<br>"),buttons:i.shortages.filter(r=>!r.openPO).map(r=>({label:`${r.m.name}: ${qt(r.qty)} ${r.m.unit} sipariş`,do:"order",code:r.code,qty:r.qty})),focus:{type:"material",code:i.shortages[0].code}}:{text:"Mevcut üretim planı için tüm malzemeler yeterli.",focus:{view:"depo"}};if(e("ölü","hareketsiz","sermaye","bağlı","atıl")){const r=Vc();return{text:`${us}+ gündür hareket görmeyen <b>${r.list.length} malzemede ${De(r.value)}</b> bağlı: ${r.list.map(o=>`${o.m.name} (${o.m.idleDays} gün)`).join(", ")}.`,focus:{cells:r.list.flatMap(o=>o.m.cellIds)}}}if(e("dur","arıza","duruş","neden")){const r=Ra(),o=Object.entries(r.stops).map(([c,u])=>`${c} ${u} dk`).join(", ");return{text:`Hat şu an ${r.running?"<b>çalışıyor</b>":`<b>duruyor</b> (${r.reason})`}. Bu vardiya duruş: ${r.stopMin} dk${o?` (${o})`:""}.`,focus:{view:"uretim"}}}if(e("üretim","üretti","ürün","kaç","adet","koli")){const r=Ra();return{text:`Bugün <b>${h.producedToday} ${h.config.birim_adi}</b> üretildi. Şu an ${r.wo?`${r.wo.id} (${r.wo.customer}) üretiliyor, saatte ${qt(r.rate,1)}`:"açık iş emri yok"}.`,focus:{view:"uretim"}}}return e("sevk","kamyon","tır","rampa")?{text:Object.values(h.shipments).map(r=>`Rampa ${r.dock}: ${r.status==="empty"?"boş":`${r.customer} — ${r.status==="ready"?"<b>sevke hazır</b>":r.status==="loading"?`%${Math.round(r.progress*100)} yüklendi`:"yolda"}`}`).join("<br>"),focus:{view:"sevkiyat"}}:{text:`Bunu henüz cevaplayamıyorum. Makine, malzeme ya da müşteri adı yazarsan aramada bulurum. Şunları da sorabilirsin:<div class="qx">${["Geciken sipariş var mı?","Bugün kaç ürün çıktı?","Boş kapasite var mı?","Bakımlar ne durumda?","Ne zaman sipariş vermeliyim?"].map(r=>`<button class="q" data-q="${r}">${r}</button>`).join("")}</div>`}}function sr(n){const t=h.machines[n],e=h.minute-90*1440,i=h.faultHistory.filter(o=>o.machine===n&&o.at>e),a=i.reduce((o,c)=>o+c.dur,0),s=Object.entries(i.reduce((o,c)=>(o[c.reason]=(o[c.reason]||0)+1,o),{})).sort((o,c)=>c[1]-o[1]),r=t?.maint?h.materials[t.maint.part]:null;return{m:t,count:i.length,mttr:i.length?a/i.length:0,avail:Math.max(.5,1-a/(90*1440)),topReason:s[0]?.[0],spare:t&&t.maint?wn(t):!0,part:r,spareLead:r?Mn(r.code).avg:0}}function ql(n){return Ce(n).reduce((t,e)=>t*sr(e).avail,1)}function Th({customer:n,product:t,qty:e,due:i}){const a=h.minute,s="__YENI__",r=h.products[t];if(!r||!(pn(t)>0))return{error:`${r?.name??t} için geçerli rota yok; teslim tarihi hesaplanamaz.`};const o={id:s,customer:n,product:t,qty:e,done:0,unit:0,due:i,penalty:1},c={[s]:o},u=rn(),l=B=>B.orders.find(ft=>ft.id===s),d=[...h.sequence,s],m=l(rn(d,{extra:c})),f=l(rn(d,{extra:c,risk:!0})),g=Ce(t).map(B=>sr(B)),_=Math.max(0,...g.filter(B=>B.count>=2).map(B=>B.mttr)),v=g.filter(B=>B.count>=3).sort((B,ft)=>ft.count-B.count),p=g.filter(B=>B.count>=2&&!B.spare),T=60/pn(t)/ql(t),M=Math.min(e,...r.bom.map(B=>Math.floor(Math.max(0,u.stockAfter[B.code]??0)/B.qty))),b=i-_-(e-M)*T,U=r.bom.map(B=>{const ft=B.qty*e,Et=Math.max(0,u.stockAfter[B.code]??0),Dt=Math.max(0,ft-Et),Ht=ta(B.code,b).sort((et,dt)=>et.p80-dt.p80),Zt=Ht.find(et=>et.main&&et.safe)||Ht.find(et=>et.safe)||Ht[0]||Mn(B.code);return{b:B,m:h.materials[B.code],need:ft,left:Et,short:Dt,st:Zt,ready:a+Zt.p80*1440}}),R=U.filter(B=>B.short>.001),L=R.length?Math.max(...R.map(B=>B.ready)):a;let D=f.end+(f.end-a>600?_:0);R.length&&(D=Math.max(D,L+(e-M)*T));let k=Math.max(0,Math.min(e,Math.floor((i-_-f.start)/T)));R.length&&(k=Math.min(k,M+Math.max(0,Math.floor((i-_-L)/T))));let E=h.sequence.findIndex(B=>h.workOrders[B].done<h.workOrders[B].qty&&h.workOrders[B].due>i);E<0&&(E=h.sequence.length);const w=[...h.sequence];w.splice(E,0,s);const z=rn(w,{extra:c,risk:!0}),V=l(z),j=V.end+(V.end-a>600?_:0),Q=z.orders.filter(B=>B.id!==s).map(B=>{const ft=u.orders.find(Et=>Et.id===B.id);return{...B,w:h.workOrders[B.id],delta:B.end-ft.end,newlyLate:B.late>0&&ft.late<=0,cust:h.customers[h.workOrders[B.id].customer]}}).filter(B=>B.delta>1),Y=E<h.sequence.length&&j<=i&&(!R.length||L<=i),ut=D<=i?"ok":m.end<=i&&(!R.length||L<=i)?"risky":"no";return{wo:o,verdict:ut,optEnd:m.end,safeEnd:D,buffer:_,unitsSafe:k,weak:v,spareRisks:p,mats:U,matIssues:R,matReady:L,prio:{pos:E,end:j,ok:Y,impact:Q,newlyLate:Q.filter(B=>B.newlyLate)},routeAvail:ql(t)}}let el=null,$u="";function Ep(n=ji()){const t=`${h.minute}|${h.sequence.join()}|${Object.values(h.machines).map(d=>d.status).join()}|${h.purchaseOrders.length}`;if(el&&t===$u)return el;h.minute;const e=n.plan,i=rn(h.sequence,{ignoreDown:!0}),a=rn(h.sequence,{ignoreMaterial:!0}),s=fs(),r=h.config.hat_saatlik_maliyet??1e4,o=d=>d.qty*h.products[d.product].price,c=(d,m)=>Math.max(0,m)/1440*(d.penalty/100)*o(d),u={};e.orders.forEach(d=>{if(d.late<=0)return;const m=h.workOrders[d.id],f=i.orders.find(D=>D.id===d.id),g=a.orders.find(D=>D.id===d.id),_=Ce(m.product),v=Object.values(h.machines).filter(D=>_.includes(D.id)&&(D.status==="fault"||D.status==="maintenance"||D.status==="idle"&&!D.waitingFor));let p;const T=n.late.some(D=>D.id===d.id&&D.fix),M=_.some(D=>h.machines[D]?.waitingFor);v.length&&(v.some(D=>D.status==="idle")||f&&f.late<=0)?p="ariza":M||g&&g.late<=0?p="malzeme":p=T?"siralama":"kapasite";const b=p==="ariza"?`ariza-${Object.values(h.machines).filter(D=>D.status!=="running").map(D=>D.id).join("-")}`:p==="malzeme"?`malzeme-${n.shortages.map(D=>D.code).join("-")}`:p,U=u[b]||={key:b,cause:p,down:[],orders:[]};v.forEach(D=>{U.down.includes(D)||U.down.push(D)});const R=p==="ariza"?f?.end:p==="malzeme"?g?.end:null,L=R!=null&&R<d.end-1?R:Math.min(d.end,m.due);U.orders.push({...d,w:m,cust:h.customers[m.customer],short:Math.max(0,m.qty-d.byDue),cleanEnd:L})});const l=Object.values(u).map(d=>{const m=d.cause==="ariza"?i:d.cause==="malzeme"?a:e,f=h.config.birim_adi||"adet",g=Math.max(0,e.end-m.end),_=Math.round(g/60*(Ra().rate||0)),v=e.orders.filter(w=>!d.orders.some(z=>z.id===w.id)).map(w=>({o:w,w:h.workOrders[w.id],delta:w.end-(m.orders.find(z=>z.id===w.id)?.end??w.end)})).filter(w=>w.delta>30),p=d.orders.reduce((w,z)=>w+c(z.w,z.late)-c(z.w,z.cleanEnd-z.w.due),0),T=g/60*r+p,M=[...d.orders].sort((w,z)=>"ABC".indexOf(w.cust?.priority??"B")-"ABC".indexOf(z.cust?.priority??"B")||z.short-w.short)[0],b=[],U=[];if(d.cause==="ariza")d.down.forEach(w=>{const z=sr(w.id),V=z.part&&h.purchaseOrders.find(Q=>Q.code===z.part.code&&Q.status!=="Teslim alındı"),j=w.status==="fault"?`arızalı (${w.stopReason})`:w.status==="maintenance"?`bakımda (${w.maintenanceLeft} dk)`:"başlatılmamış";b.push({dept:w.status==="idle"?"uretim":"bakim",text:`${w.name} ${j}.${w.status==="fault"&&z.part?z.spare?" Yedek parça depoda var.":V?` Yedek parça siparişte (${lt(V.expected)}).`:` <b>Yedek parça yok</b>, ${z.part.supplier} ort. ${qt(z.spareLead,1)} günde getiriyor.`:""}`}),w.status==="fault"&&!w.waitingSpare&&U.push({dept:"bakim",text:z.spare||!z.part?`${w.name} onarımını hemen başlat (parça depoda).`:`${z.part.name} için acil parça siparişi ver; gelir gelmez onarım.`,label:z.spare||!z.part?"Onarımı başlat":"Acil parça siparişi",run:{do:"resolve",id:w.id}}),w.status==="fault"&&V&&!V.expedited&&U.push({dept:"satinalma",text:`${z.part.name} siparişi (${V.id}) için tedarikçiden acil teslim iste.`,label:"Acil teslim iste",run:{do:"expedite",id:V.id}}),w.status==="idle"&&U.push({dept:"uretim",text:`${w.name} makinesini başlat.`,label:"Makineyi başlat",run:{do:"start",id:w.id}})});else if(d.cause==="malzeme")n.shortages.forEach(w=>{b.push({dept:"satinalma",text:`${w.m.name} ${an(w.at)} bitiyor${w.openPO?`; sipariş yolda ama ${w.wait>0?`${he(w.wait)} geç geliyor`:"yetişiyor"}`:"; sipariş verilmedi"}.`}),w.openPO?w.openPO.expedited||U.push({dept:"satinalma",text:`${w.m.name} siparişi için acil teslim iste.`,label:"Acil teslim iste",run:{do:"expedite",id:w.openPO.id}}):U.push({dept:"satinalma",text:`${w.m.name}: ${qt(w.qty)} ${w.m.unit} sipariş ver (${w.best.supplier}, ort. ${qt(w.best.avg*24,1)} saat).`,label:"Sipariş ver",run:{do:"order",code:w.code,qty:w.qty,supplier:w.best.supplier}})});else if(d.cause==="siralama")b.push({dept:"uretim",text:"Mevcut üretim sırasıyla bu sipariş geç kalıyor; kapasite yeterli, sıra değişikliği çözüyor."});else{const w=e.orders.reduce((z,V)=>z+(V.end-V.start),0)/60;b.push({dept:"satis",text:`Taahhüt edilen siparişler kapasiteyi aşıyor: açık işler ~${qt(w)} saat, hat doluluğu %${qt(s.util*100)}. Kaybedilen süre ve mevcut taahhütlerle bu termin artık yetişmiyor; müşteriyle yeni termin veya kısmi teslim konuşulmalı.`})}g>1&&b.push({dept:"uretim",text:`Hat yaklaşık <b>${he(g)}</b> kayıp yaşayacak → ~${qt(_)} ${h.config.birim_adi||"adet"} daha az üretim.`}),d.orders.forEach(w=>b.push({dept:"satis",text:`<b>${w.w.customer}</b>${w.cust?.priority==="A"?" (A müşteri)":""}: termine kadar ${qt(w.w.qty)} ${f} yerine ${w.byDue>0?`<b>yalnızca ${qt(w.byDue)} ${f}</b> hazır olur`:"<b>hiçbiri hazır olmaz</b>"}; tamamı ${he(w.late)} geç (${lt(w.end)}).`})),v.length&&b.push({dept:"uretim",text:`Diğer müşteriler de kayıyor: ${v.map(w=>`${w.w.customer} +${he(w.delta)}`).join(", ")}.`}),b.push({dept:"sevkiyat",text:`Araç randevuları kaydırılmalı: ${d.orders.map(w=>`${w.w.customer} → ${lt(w.end)}`).join(", ")}.`}),b.push({dept:"yonetim",text:`Tahmini maliyet: <b>${fa(T)}</b> (duruş + sözleşme cezası).`});const R=n.late.find(w=>d.orders.some(z=>z.id===w.id)&&w.fix);R&&U.push({dept:"uretim",text:`Sırayı değiştir: ${R.fix.before} önüne alınırsa ${h.workOrders[R.id].customer} yetişir.`,label:"Sırayı değiştir",run:{do:"reseq",seq:R.fix.seq,saved:R.late}});const L=M&&M.short>0&&M.byDue-M.w.done>=Math.max(1,M.w.qty*.1);if(L){const w=Math.ceil((M.end+60)/60)*60;U.push({dept:"satis",text:`${M.w.customer} için kısmi teslim öner: <b>${qt(M.byDue)} adet ${lt(M.w.due)}</b>, kalan ${qt(M.w.qty-M.byDue)} adet ${lt(w)}.`,label:"Kısmi teslimle güncelle",run:{do:"split",id:M.id,first:M.byDue,due:w}})}(!R||d.cause!=="siralama")&&d.orders.filter(w=>w!==M||!L).forEach(w=>{const z=Math.ceil((w.end+60)/60)*60;U.push({dept:"satis",text:`${w.w.customer} için yeni termin bildir: ${lt(z)}.`,label:"Yeni termini bildir",run:{do:"inform",id:w.id,due:z}})}),U.push({dept:"sevkiyat",text:"Etkilenen siparişlerin araç randevularını yeni bitiş saatlerine göre kaydır.",label:null}),d.cause==="kapasite"&&U.push({dept:"yonetim",text:"Ek vardiya / fason üretim değerlendir; satışa kapasite tablosunu paylaş.",label:null});const D=d.orders.length>1?` (+${d.orders.length-1} sipariş)`:"",k=M?M.byDue>0?`${M.w.customer}: ${qt(M.w.qty)} ${f} yerine ${qt(M.byDue)} ${f} yetişecek${D}`:`${M.w.customer}: ${qt(M.w.qty)} ${f} termine yetişmeyecek${D}`:"Siparişler gecikecek",E=d.cause==="ariza"?`${d.down.map(w=>w.name).join(", ")} ${d.down.some(w=>w.status==="fault")?"arızası":d.down.every(w=>w.status==="idle")?"başlatılmadı":"duruşu"}`:d.cause==="malzeme"?"malzeme eksikliği":d.cause==="siralama"?"üretim sıralaması":"kapasite yetmiyor";return{key:d.key,cause:d.cause,down:d.down.map(w=>w.id),causeTxt:E,title:k,orders:d.orders,others:v,chain:b,acts:U,money:T,lostMin:g,depts:[...new Set([...b.map(w=>w.dept),...U.map(w=>w.dept)])]}});return el=l,$u=t,l}function wp(n=ji()){h.minute;const t=[],e=new Set(n.late.map(a=>a.id)),i=n.plan.orders.filter(a=>!e.has(a.id));return Object.values(h.machines).forEach(a=>{if(a.status!=="running")return;const s=Sn(a.id);if(s&&(s.level==="warn"||s.level==="alarm")){const c=Mp(a.id),u=ar(a.id),l=a.prevAt!=null,d=`${s.worst.key} ${qt(s.worst.value,1)} ${s.worst.unit}`;t.push({key:`risk-sensor-${a.id}`,m:a,kind:"sensor",health:s,impact:c,plan:u,planned:l,title:l?`${a.name}: önleyici bakım ${lt(a.prevAt)} için planlandı`:`${a.name}: ${s.worst.key} artıyor, bakım zamanı`,sum:l?`${a.prevBy??"Bakım şefi"} planladı${u.partOk?"":" · parça bekleniyor"} · arıza olursa ${fa(c.faultCost)}`:`Bakımı en geç ${lt(u.deadline)}'e kadar yaptırın · şimdi ${fa(c.nowCost)}, arıza olursa ${fa(c.faultCost)}`,text:`Reybex sensörü: ${d} (normali ${qt(s.worst.base,1)}, uyarı eşiği ${qt(s.worst.warn,1)}). ${s.hoursToAlarm!=null?`Bu eğilimle yaklaşık <b>${qt(s.hoursToAlarm,1)} saat</b> içinde alarm eşiğine gelir.`:""}<br><br><b>Öneri:</b> önleyici bakımı en geç <b>${lt(u.deadline)}</b>'e kadar yaptırın. En uygun zaman <b>${u.slot.at<=h.minute+5?"şimdi":lt(u.slot.at)}</b>: ${u.slot.why}. ${u.partOk?"Gereken parça depoda.":`${u.part?.name} depoda yok; parça siparişi de bakım şefine iletilir.`}<br><br>Şimdi 20 dk bakım ≈ <b>${fa(c.nowCost)}</b>. Arıza olursa hat ~${qt(c.faultHours,1)} saat durur, tahmini etki <b>${fa(c.faultCost)}</b>${c.customers.length?` (${c.customers.join(", ")})`:""}. Makineye merkezden müdahale edilmez: öneri bakım şefine iletilir, şef planlar, sistem takip eder.`,acts:[{dept:"bakim",text:`${a.name}: ${d}. Önleyici bakımı ${u.slot.at<=h.minute+5?"hemen":lt(u.slot.at)} planla (en geç ${lt(u.deadline)}).`,label:l?null:"Bakımı planla",run:{do:"preventive",id:a.id,at:u.slot.at,deadline:u.deadline}}]})}const r=sr(a.id);if(r.count<2)return;const o=i.filter(c=>Ce(h.workOrders[c.id].product).includes(a.id));if(o.length&&!r.spare&&r.part){if(h.purchaseOrders.find(l=>l.code===r.part.code&&l.status!=="Teslim alındı"))return;const u=ks(a.id,r.spareLead*24+.5);if(!u.affected.length)return;t.push({key:`risk-spare-${a.id}`,m:a,r,kind:"spare",title:`${a.name} arızalanırsa ${qt(r.spareLead,1)} gün durur`,sum:`Yedek parça depoda yok · ${u.affected.length} sipariş etkilenir`,text:`Son 90 günde ${r.count} kez arızalandı (ort. ${qt(r.mttr)} dk, en sık: ${r.topReason}). ${r.part.name} depoda yok; arıza olursa parça ${qt(r.spareLead,1)} günde gelir → ${u.affected.length} sipariş gecikir (${u.newlyLate.map(l=>l.w.customer).join(", ")||"tampon eriyor"}), etki ~${fa(u.total)}.`,acts:[{dept:"satinalma",text:`${r.part.name}: yedek olarak şimdi sipariş ver.`,label:"Yedek parçayı sipariş et",run:{do:"order",code:r.part.code,qty:Math.max(2,(a.maint?.qty??1)*2)}},{dept:"bakim",text:`${a.name}: önleyici kontrol (${r.topReason}).`,label:null},{dept:"satis",text:`${o.map(l=>h.workOrders[l.id].customer).join(", ")} siparişleri ${a.name}'den geçiyor; risk bilgisi.`,label:null}]})}}),i.forEach(a=>{const s=h.workOrders[a.id],r=a.due-a.end;if(r<0)return;const o=Ce(s.product).map(u=>sr(u)).filter(u=>u.count>=2&&u.m.status==="running"&&r<u.mttr*1.5).sort((u,l)=>l.count-u.count);if(!o.length)return;const c=o[0];t.push({key:`risk-slack-${a.id}`,kind:"slack",order:a,m:c.m,r:c,title:`${s.customer} siparişi tek arızada gecikebilir`,sum:`Sadece ${he(r)} pay var · ${c.m.name} sık arızalanıyor`,text:`Termin ${lt(s.due)}, tahmini bitiş ${lt(a.end)}. Rotasındaki makineler son 90 günde sık arızalandı: ${o.map(u=>`${u.m.name} ${u.count} kez (ort. ${qt(u.mttr)} dk)`).join(", ")}. Tek bir arıza termini kaçırır.`,acts:[{dept:"bakim",text:`${o.map(u=>u.m.name).join(", ")}: vardiya başında önleyici kontrol${c.part?`, ${c.part.name} hazır tut`:""}.`,label:null},{dept:"satis",text:`${s.customer} için olası gecikme senaryosu hazırla (kısmi teslim seçeneği).`,label:null},{dept:"uretim",text:`${s.id} üretimini yakından izle; arıza olursa sıra değişikliği hazır.`,label:null}]})}),t}const fa=n=>De(n);/**
 * @license
 * Copyright 2010-2024 Three.js Authors
 * SPDX-License-Identifier: MIT
 */const Wc="170",as={ROTATE:0,DOLLY:1,PAN:2},ns={ROTATE:0,PAN:1,DOLLY_PAN:2,DOLLY_ROTATE:3},Tp=0,Iu=1,Ap=2,Ah=1,kh=2,Ti=3,na=0,En=1,si=2,Yi=0,ss=1,Xl=2,Uu=3,Ou=4,kp=5,_a=100,Rp=101,Cp=102,Pp=103,Lp=104,Dp=200,$p=201,Ip=202,Up=203,jl=204,Yl=205,Op=206,Np=207,Fp=208,zp=209,Bp=210,Hp=211,Gp=212,Vp=213,Wp=214,Kl=0,Zl=1,Jl=2,ms=3,Ql=4,tc=5,ec=6,nc=7,Rh=0,qp=1,Xp=2,Ki=0,jp=1,Yp=2,Kp=3,Ch=4,Zp=5,Jp=6,Qp=7,Ph=300,gs=301,vs=302,ic=303,ac=304,$o=306,xo=1e3,xa=1001,sc=1002,Hn=1003,tm=1004,Lr=1005,fi=1006,nl=1007,Ma=1008,Di=1009,Lh=1010,Dh=1011,rr=1012,qc=1013,Ca=1014,pi=1015,mr=1016,Xc=1017,jc=1018,_s=1020,$h=35902,Ih=1021,Uh=1022,oi=1023,Oh=1024,Nh=1025,rs=1026,ys=1027,Yc=1028,Kc=1029,Fh=1030,Zc=1031,Jc=1033,lo=33776,co=33777,uo=33778,ho=33779,rc=35840,oc=35841,lc=35842,cc=35843,uc=36196,dc=37492,hc=37496,fc=37808,pc=37809,mc=37810,gc=37811,vc=37812,_c=37813,yc=37814,bc=37815,xc=37816,Mc=37817,Sc=37818,Ec=37819,wc=37820,Tc=37821,fo=36492,Ac=36494,kc=36495,zh=36283,Rc=36284,Cc=36285,Pc=36286,em=3200,nm=3201,Bh=0,im=1,Wi="",Pn="srgb",Rs="srgb-linear",Io="linear",Me="srgb",Na=7680,Nu=519,am=512,sm=513,rm=514,Hh=515,om=516,lm=517,cm=518,um=519,Fu=35044,zu="300 es",Ri=2e3,Mo=2001;class $a{addEventListener(t,e){this._listeners===void 0&&(this._listeners={});const i=this._listeners;i[t]===void 0&&(i[t]=[]),i[t].indexOf(e)===-1&&i[t].push(e)}hasEventListener(t,e){if(this._listeners===void 0)return!1;const i=this._listeners;return i[t]!==void 0&&i[t].indexOf(e)!==-1}removeEventListener(t,e){if(this._listeners===void 0)return;const a=this._listeners[t];if(a!==void 0){const s=a.indexOf(e);s!==-1&&a.splice(s,1)}}dispatchEvent(t){if(this._listeners===void 0)return;const i=this._listeners[t.type];if(i!==void 0){t.target=this;const a=i.slice(0);for(let s=0,r=a.length;s<r;s++)a[s].call(this,t);t.target=null}}}const cn=["00","01","02","03","04","05","06","07","08","09","0a","0b","0c","0d","0e","0f","10","11","12","13","14","15","16","17","18","19","1a","1b","1c","1d","1e","1f","20","21","22","23","24","25","26","27","28","29","2a","2b","2c","2d","2e","2f","30","31","32","33","34","35","36","37","38","39","3a","3b","3c","3d","3e","3f","40","41","42","43","44","45","46","47","48","49","4a","4b","4c","4d","4e","4f","50","51","52","53","54","55","56","57","58","59","5a","5b","5c","5d","5e","5f","60","61","62","63","64","65","66","67","68","69","6a","6b","6c","6d","6e","6f","70","71","72","73","74","75","76","77","78","79","7a","7b","7c","7d","7e","7f","80","81","82","83","84","85","86","87","88","89","8a","8b","8c","8d","8e","8f","90","91","92","93","94","95","96","97","98","99","9a","9b","9c","9d","9e","9f","a0","a1","a2","a3","a4","a5","a6","a7","a8","a9","aa","ab","ac","ad","ae","af","b0","b1","b2","b3","b4","b5","b6","b7","b8","b9","ba","bb","bc","bd","be","bf","c0","c1","c2","c3","c4","c5","c6","c7","c8","c9","ca","cb","cc","cd","ce","cf","d0","d1","d2","d3","d4","d5","d6","d7","d8","d9","da","db","dc","dd","de","df","e0","e1","e2","e3","e4","e5","e6","e7","e8","e9","ea","eb","ec","ed","ee","ef","f0","f1","f2","f3","f4","f5","f6","f7","f8","f9","fa","fb","fc","fd","fe","ff"],po=Math.PI/180,Lc=180/Math.PI;function gr(){const n=Math.random()*4294967295|0,t=Math.random()*4294967295|0,e=Math.random()*4294967295|0,i=Math.random()*4294967295|0;return(cn[n&255]+cn[n>>8&255]+cn[n>>16&255]+cn[n>>24&255]+"-"+cn[t&255]+cn[t>>8&255]+"-"+cn[t>>16&15|64]+cn[t>>24&255]+"-"+cn[e&63|128]+cn[e>>8&255]+"-"+cn[e>>16&255]+cn[e>>24&255]+cn[i&255]+cn[i>>8&255]+cn[i>>16&255]+cn[i>>24&255]).toLowerCase()}function Qe(n,t,e){return Math.max(t,Math.min(e,n))}function dm(n,t){return(n%t+t)%t}function il(n,t,e){return(1-e)*n+e*t}function zs(n,t){switch(t.constructor){case Float32Array:return n;case Uint32Array:return n/4294967295;case Uint16Array:return n/65535;case Uint8Array:return n/255;case Int32Array:return Math.max(n/2147483647,-1);case Int16Array:return Math.max(n/32767,-1);case Int8Array:return Math.max(n/127,-1);default:throw new Error("Invalid component type.")}}function kn(n,t){switch(t.constructor){case Float32Array:return n;case Uint32Array:return Math.round(n*4294967295);case Uint16Array:return Math.round(n*65535);case Uint8Array:return Math.round(n*255);case Int32Array:return Math.round(n*2147483647);case Int16Array:return Math.round(n*32767);case Int8Array:return Math.round(n*127);default:throw new Error("Invalid component type.")}}const hm={DEG2RAD:po};class yt{constructor(t=0,e=0){yt.prototype.isVector2=!0,this.x=t,this.y=e}get width(){return this.x}set width(t){this.x=t}get height(){return this.y}set height(t){this.y=t}set(t,e){return this.x=t,this.y=e,this}setScalar(t){return this.x=t,this.y=t,this}setX(t){return this.x=t,this}setY(t){return this.y=t,this}setComponent(t,e){switch(t){case 0:this.x=e;break;case 1:this.y=e;break;default:throw new Error("index is out of range: "+t)}return this}getComponent(t){switch(t){case 0:return this.x;case 1:return this.y;default:throw new Error("index is out of range: "+t)}}clone(){return new this.constructor(this.x,this.y)}copy(t){return this.x=t.x,this.y=t.y,this}add(t){return this.x+=t.x,this.y+=t.y,this}addScalar(t){return this.x+=t,this.y+=t,this}addVectors(t,e){return this.x=t.x+e.x,this.y=t.y+e.y,this}addScaledVector(t,e){return this.x+=t.x*e,this.y+=t.y*e,this}sub(t){return this.x-=t.x,this.y-=t.y,this}subScalar(t){return this.x-=t,this.y-=t,this}subVectors(t,e){return this.x=t.x-e.x,this.y=t.y-e.y,this}multiply(t){return this.x*=t.x,this.y*=t.y,this}multiplyScalar(t){return this.x*=t,this.y*=t,this}divide(t){return this.x/=t.x,this.y/=t.y,this}divideScalar(t){return this.multiplyScalar(1/t)}applyMatrix3(t){const e=this.x,i=this.y,a=t.elements;return this.x=a[0]*e+a[3]*i+a[6],this.y=a[1]*e+a[4]*i+a[7],this}min(t){return this.x=Math.min(this.x,t.x),this.y=Math.min(this.y,t.y),this}max(t){return this.x=Math.max(this.x,t.x),this.y=Math.max(this.y,t.y),this}clamp(t,e){return this.x=Math.max(t.x,Math.min(e.x,this.x)),this.y=Math.max(t.y,Math.min(e.y,this.y)),this}clampScalar(t,e){return this.x=Math.max(t,Math.min(e,this.x)),this.y=Math.max(t,Math.min(e,this.y)),this}clampLength(t,e){const i=this.length();return this.divideScalar(i||1).multiplyScalar(Math.max(t,Math.min(e,i)))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this}negate(){return this.x=-this.x,this.y=-this.y,this}dot(t){return this.x*t.x+this.y*t.y}cross(t){return this.x*t.y-this.y*t.x}lengthSq(){return this.x*this.x+this.y*this.y}length(){return Math.sqrt(this.x*this.x+this.y*this.y)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)}normalize(){return this.divideScalar(this.length()||1)}angle(){return Math.atan2(-this.y,-this.x)+Math.PI}angleTo(t){const e=Math.sqrt(this.lengthSq()*t.lengthSq());if(e===0)return Math.PI/2;const i=this.dot(t)/e;return Math.acos(Qe(i,-1,1))}distanceTo(t){return Math.sqrt(this.distanceToSquared(t))}distanceToSquared(t){const e=this.x-t.x,i=this.y-t.y;return e*e+i*i}manhattanDistanceTo(t){return Math.abs(this.x-t.x)+Math.abs(this.y-t.y)}setLength(t){return this.normalize().multiplyScalar(t)}lerp(t,e){return this.x+=(t.x-this.x)*e,this.y+=(t.y-this.y)*e,this}lerpVectors(t,e,i){return this.x=t.x+(e.x-t.x)*i,this.y=t.y+(e.y-t.y)*i,this}equals(t){return t.x===this.x&&t.y===this.y}fromArray(t,e=0){return this.x=t[e],this.y=t[e+1],this}toArray(t=[],e=0){return t[e]=this.x,t[e+1]=this.y,t}fromBufferAttribute(t,e){return this.x=t.getX(e),this.y=t.getY(e),this}rotateAround(t,e){const i=Math.cos(e),a=Math.sin(e),s=this.x-t.x,r=this.y-t.y;return this.x=s*i-r*a+t.x,this.y=s*a+r*i+t.y,this}random(){return this.x=Math.random(),this.y=Math.random(),this}*[Symbol.iterator](){yield this.x,yield this.y}}class Jt{constructor(t,e,i,a,s,r,o,c,u){Jt.prototype.isMatrix3=!0,this.elements=[1,0,0,0,1,0,0,0,1],t!==void 0&&this.set(t,e,i,a,s,r,o,c,u)}set(t,e,i,a,s,r,o,c,u){const l=this.elements;return l[0]=t,l[1]=a,l[2]=o,l[3]=e,l[4]=s,l[5]=c,l[6]=i,l[7]=r,l[8]=u,this}identity(){return this.set(1,0,0,0,1,0,0,0,1),this}copy(t){const e=this.elements,i=t.elements;return e[0]=i[0],e[1]=i[1],e[2]=i[2],e[3]=i[3],e[4]=i[4],e[5]=i[5],e[6]=i[6],e[7]=i[7],e[8]=i[8],this}extractBasis(t,e,i){return t.setFromMatrix3Column(this,0),e.setFromMatrix3Column(this,1),i.setFromMatrix3Column(this,2),this}setFromMatrix4(t){const e=t.elements;return this.set(e[0],e[4],e[8],e[1],e[5],e[9],e[2],e[6],e[10]),this}multiply(t){return this.multiplyMatrices(this,t)}premultiply(t){return this.multiplyMatrices(t,this)}multiplyMatrices(t,e){const i=t.elements,a=e.elements,s=this.elements,r=i[0],o=i[3],c=i[6],u=i[1],l=i[4],d=i[7],m=i[2],f=i[5],g=i[8],_=a[0],v=a[3],p=a[6],T=a[1],M=a[4],b=a[7],U=a[2],R=a[5],L=a[8];return s[0]=r*_+o*T+c*U,s[3]=r*v+o*M+c*R,s[6]=r*p+o*b+c*L,s[1]=u*_+l*T+d*U,s[4]=u*v+l*M+d*R,s[7]=u*p+l*b+d*L,s[2]=m*_+f*T+g*U,s[5]=m*v+f*M+g*R,s[8]=m*p+f*b+g*L,this}multiplyScalar(t){const e=this.elements;return e[0]*=t,e[3]*=t,e[6]*=t,e[1]*=t,e[4]*=t,e[7]*=t,e[2]*=t,e[5]*=t,e[8]*=t,this}determinant(){const t=this.elements,e=t[0],i=t[1],a=t[2],s=t[3],r=t[4],o=t[5],c=t[6],u=t[7],l=t[8];return e*r*l-e*o*u-i*s*l+i*o*c+a*s*u-a*r*c}invert(){const t=this.elements,e=t[0],i=t[1],a=t[2],s=t[3],r=t[4],o=t[5],c=t[6],u=t[7],l=t[8],d=l*r-o*u,m=o*c-l*s,f=u*s-r*c,g=e*d+i*m+a*f;if(g===0)return this.set(0,0,0,0,0,0,0,0,0);const _=1/g;return t[0]=d*_,t[1]=(a*u-l*i)*_,t[2]=(o*i-a*r)*_,t[3]=m*_,t[4]=(l*e-a*c)*_,t[5]=(a*s-o*e)*_,t[6]=f*_,t[7]=(i*c-u*e)*_,t[8]=(r*e-i*s)*_,this}transpose(){let t;const e=this.elements;return t=e[1],e[1]=e[3],e[3]=t,t=e[2],e[2]=e[6],e[6]=t,t=e[5],e[5]=e[7],e[7]=t,this}getNormalMatrix(t){return this.setFromMatrix4(t).invert().transpose()}transposeIntoArray(t){const e=this.elements;return t[0]=e[0],t[1]=e[3],t[2]=e[6],t[3]=e[1],t[4]=e[4],t[5]=e[7],t[6]=e[2],t[7]=e[5],t[8]=e[8],this}setUvTransform(t,e,i,a,s,r,o){const c=Math.cos(s),u=Math.sin(s);return this.set(i*c,i*u,-i*(c*r+u*o)+r+t,-a*u,a*c,-a*(-u*r+c*o)+o+e,0,0,1),this}scale(t,e){return this.premultiply(al.makeScale(t,e)),this}rotate(t){return this.premultiply(al.makeRotation(-t)),this}translate(t,e){return this.premultiply(al.makeTranslation(t,e)),this}makeTranslation(t,e){return t.isVector2?this.set(1,0,t.x,0,1,t.y,0,0,1):this.set(1,0,t,0,1,e,0,0,1),this}makeRotation(t){const e=Math.cos(t),i=Math.sin(t);return this.set(e,-i,0,i,e,0,0,0,1),this}makeScale(t,e){return this.set(t,0,0,0,e,0,0,0,1),this}equals(t){const e=this.elements,i=t.elements;for(let a=0;a<9;a++)if(e[a]!==i[a])return!1;return!0}fromArray(t,e=0){for(let i=0;i<9;i++)this.elements[i]=t[i+e];return this}toArray(t=[],e=0){const i=this.elements;return t[e]=i[0],t[e+1]=i[1],t[e+2]=i[2],t[e+3]=i[3],t[e+4]=i[4],t[e+5]=i[5],t[e+6]=i[6],t[e+7]=i[7],t[e+8]=i[8],t}clone(){return new this.constructor().fromArray(this.elements)}}const al=new Jt;function Gh(n){for(let t=n.length-1;t>=0;--t)if(n[t]>=65535)return!0;return!1}function So(n){return document.createElementNS("http://www.w3.org/1999/xhtml",n)}function fm(){const n=So("canvas");return n.style.display="block",n}const Bu={};function Ks(n){n in Bu||(Bu[n]=!0,console.warn(n))}function pm(n,t,e){return new Promise(function(i,a){function s(){switch(n.clientWaitSync(t,n.SYNC_FLUSH_COMMANDS_BIT,0)){case n.WAIT_FAILED:a();break;case n.TIMEOUT_EXPIRED:setTimeout(s,e);break;default:i()}}setTimeout(s,e)})}function mm(n){const t=n.elements;t[2]=.5*t[2]+.5*t[3],t[6]=.5*t[6]+.5*t[7],t[10]=.5*t[10]+.5*t[11],t[14]=.5*t[14]+.5*t[15]}function gm(n){const t=n.elements;t[11]===-1?(t[10]=-t[10]-1,t[14]=-t[14]):(t[10]=-t[10],t[14]=-t[14]+1)}const de={enabled:!0,workingColorSpace:Rs,spaces:{},convert:function(n,t,e){return this.enabled===!1||t===e||!t||!e||(this.spaces[t].transfer===Me&&(n.r=Pi(n.r),n.g=Pi(n.g),n.b=Pi(n.b)),this.spaces[t].primaries!==this.spaces[e].primaries&&(n.applyMatrix3(this.spaces[t].toXYZ),n.applyMatrix3(this.spaces[e].fromXYZ)),this.spaces[e].transfer===Me&&(n.r=os(n.r),n.g=os(n.g),n.b=os(n.b))),n},fromWorkingColorSpace:function(n,t){return this.convert(n,this.workingColorSpace,t)},toWorkingColorSpace:function(n,t){return this.convert(n,t,this.workingColorSpace)},getPrimaries:function(n){return this.spaces[n].primaries},getTransfer:function(n){return n===Wi?Io:this.spaces[n].transfer},getLuminanceCoefficients:function(n,t=this.workingColorSpace){return n.fromArray(this.spaces[t].luminanceCoefficients)},define:function(n){Object.assign(this.spaces,n)},_getMatrix:function(n,t,e){return n.copy(this.spaces[t].toXYZ).multiply(this.spaces[e].fromXYZ)},_getDrawingBufferColorSpace:function(n){return this.spaces[n].outputColorSpaceConfig.drawingBufferColorSpace},_getUnpackColorSpace:function(n=this.workingColorSpace){return this.spaces[n].workingColorSpaceConfig.unpackColorSpace}};function Pi(n){return n<.04045?n*.0773993808:Math.pow(n*.9478672986+.0521327014,2.4)}function os(n){return n<.0031308?n*12.92:1.055*Math.pow(n,.41666)-.055}const Hu=[.64,.33,.3,.6,.15,.06],Gu=[.2126,.7152,.0722],Vu=[.3127,.329],Wu=new Jt().set(.4123908,.3575843,.1804808,.212639,.7151687,.0721923,.0193308,.1191948,.9505322),qu=new Jt().set(3.2409699,-1.5373832,-.4986108,-.9692436,1.8759675,.0415551,.0556301,-.203977,1.0569715);de.define({[Rs]:{primaries:Hu,whitePoint:Vu,transfer:Io,toXYZ:Wu,fromXYZ:qu,luminanceCoefficients:Gu,workingColorSpaceConfig:{unpackColorSpace:Pn},outputColorSpaceConfig:{drawingBufferColorSpace:Pn}},[Pn]:{primaries:Hu,whitePoint:Vu,transfer:Me,toXYZ:Wu,fromXYZ:qu,luminanceCoefficients:Gu,outputColorSpaceConfig:{drawingBufferColorSpace:Pn}}});let Fa;class vm{static getDataURL(t){if(/^data:/i.test(t.src)||typeof HTMLCanvasElement>"u")return t.src;let e;if(t instanceof HTMLCanvasElement)e=t;else{Fa===void 0&&(Fa=So("canvas")),Fa.width=t.width,Fa.height=t.height;const i=Fa.getContext("2d");t instanceof ImageData?i.putImageData(t,0,0):i.drawImage(t,0,0,t.width,t.height),e=Fa}return e.width>2048||e.height>2048?(console.warn("THREE.ImageUtils.getDataURL: Image converted to jpg for performance reasons",t),e.toDataURL("image/jpeg",.6)):e.toDataURL("image/png")}static sRGBToLinear(t){if(typeof HTMLImageElement<"u"&&t instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&t instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&t instanceof ImageBitmap){const e=So("canvas");e.width=t.width,e.height=t.height;const i=e.getContext("2d");i.drawImage(t,0,0,t.width,t.height);const a=i.getImageData(0,0,t.width,t.height),s=a.data;for(let r=0;r<s.length;r++)s[r]=Pi(s[r]/255)*255;return i.putImageData(a,0,0),e}else if(t.data){const e=t.data.slice(0);for(let i=0;i<e.length;i++)e instanceof Uint8Array||e instanceof Uint8ClampedArray?e[i]=Math.floor(Pi(e[i]/255)*255):e[i]=Pi(e[i]);return{data:e,width:t.width,height:t.height}}else return console.warn("THREE.ImageUtils.sRGBToLinear(): Unsupported image type. No color space conversion applied."),t}}let _m=0;class Vh{constructor(t=null){this.isSource=!0,Object.defineProperty(this,"id",{value:_m++}),this.uuid=gr(),this.data=t,this.dataReady=!0,this.version=0}set needsUpdate(t){t===!0&&this.version++}toJSON(t){const e=t===void 0||typeof t=="string";if(!e&&t.images[this.uuid]!==void 0)return t.images[this.uuid];const i={uuid:this.uuid,url:""},a=this.data;if(a!==null){let s;if(Array.isArray(a)){s=[];for(let r=0,o=a.length;r<o;r++)a[r].isDataTexture?s.push(sl(a[r].image)):s.push(sl(a[r]))}else s=sl(a);i.url=s}return e||(t.images[this.uuid]=i),i}}function sl(n){return typeof HTMLImageElement<"u"&&n instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&n instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&n instanceof ImageBitmap?vm.getDataURL(n):n.data?{data:Array.from(n.data),width:n.width,height:n.height,type:n.data.constructor.name}:(console.warn("THREE.Texture: Unable to serialize Texture."),{})}let ym=0;class mn extends $a{constructor(t=mn.DEFAULT_IMAGE,e=mn.DEFAULT_MAPPING,i=xa,a=xa,s=fi,r=Ma,o=oi,c=Di,u=mn.DEFAULT_ANISOTROPY,l=Wi){super(),this.isTexture=!0,Object.defineProperty(this,"id",{value:ym++}),this.uuid=gr(),this.name="",this.source=new Vh(t),this.mipmaps=[],this.mapping=e,this.channel=0,this.wrapS=i,this.wrapT=a,this.magFilter=s,this.minFilter=r,this.anisotropy=u,this.format=o,this.internalFormat=null,this.type=c,this.offset=new yt(0,0),this.repeat=new yt(1,1),this.center=new yt(0,0),this.rotation=0,this.matrixAutoUpdate=!0,this.matrix=new Jt,this.generateMipmaps=!0,this.premultiplyAlpha=!1,this.flipY=!0,this.unpackAlignment=4,this.colorSpace=l,this.userData={},this.version=0,this.onUpdate=null,this.isRenderTargetTexture=!1,this.pmremVersion=0}get image(){return this.source.data}set image(t=null){this.source.data=t}updateMatrix(){this.matrix.setUvTransform(this.offset.x,this.offset.y,this.repeat.x,this.repeat.y,this.rotation,this.center.x,this.center.y)}clone(){return new this.constructor().copy(this)}copy(t){return this.name=t.name,this.source=t.source,this.mipmaps=t.mipmaps.slice(0),this.mapping=t.mapping,this.channel=t.channel,this.wrapS=t.wrapS,this.wrapT=t.wrapT,this.magFilter=t.magFilter,this.minFilter=t.minFilter,this.anisotropy=t.anisotropy,this.format=t.format,this.internalFormat=t.internalFormat,this.type=t.type,this.offset.copy(t.offset),this.repeat.copy(t.repeat),this.center.copy(t.center),this.rotation=t.rotation,this.matrixAutoUpdate=t.matrixAutoUpdate,this.matrix.copy(t.matrix),this.generateMipmaps=t.generateMipmaps,this.premultiplyAlpha=t.premultiplyAlpha,this.flipY=t.flipY,this.unpackAlignment=t.unpackAlignment,this.colorSpace=t.colorSpace,this.userData=JSON.parse(JSON.stringify(t.userData)),this.needsUpdate=!0,this}toJSON(t){const e=t===void 0||typeof t=="string";if(!e&&t.textures[this.uuid]!==void 0)return t.textures[this.uuid];const i={metadata:{version:4.6,type:"Texture",generator:"Texture.toJSON"},uuid:this.uuid,name:this.name,image:this.source.toJSON(t).uuid,mapping:this.mapping,channel:this.channel,repeat:[this.repeat.x,this.repeat.y],offset:[this.offset.x,this.offset.y],center:[this.center.x,this.center.y],rotation:this.rotation,wrap:[this.wrapS,this.wrapT],format:this.format,internalFormat:this.internalFormat,type:this.type,colorSpace:this.colorSpace,minFilter:this.minFilter,magFilter:this.magFilter,anisotropy:this.anisotropy,flipY:this.flipY,generateMipmaps:this.generateMipmaps,premultiplyAlpha:this.premultiplyAlpha,unpackAlignment:this.unpackAlignment};return Object.keys(this.userData).length>0&&(i.userData=this.userData),e||(t.textures[this.uuid]=i),i}dispose(){this.dispatchEvent({type:"dispose"})}transformUv(t){if(this.mapping!==Ph)return t;if(t.applyMatrix3(this.matrix),t.x<0||t.x>1)switch(this.wrapS){case xo:t.x=t.x-Math.floor(t.x);break;case xa:t.x=t.x<0?0:1;break;case sc:Math.abs(Math.floor(t.x)%2)===1?t.x=Math.ceil(t.x)-t.x:t.x=t.x-Math.floor(t.x);break}if(t.y<0||t.y>1)switch(this.wrapT){case xo:t.y=t.y-Math.floor(t.y);break;case xa:t.y=t.y<0?0:1;break;case sc:Math.abs(Math.floor(t.y)%2)===1?t.y=Math.ceil(t.y)-t.y:t.y=t.y-Math.floor(t.y);break}return this.flipY&&(t.y=1-t.y),t}set needsUpdate(t){t===!0&&(this.version++,this.source.needsUpdate=!0)}set needsPMREMUpdate(t){t===!0&&this.pmremVersion++}}mn.DEFAULT_IMAGE=null;mn.DEFAULT_MAPPING=Ph;mn.DEFAULT_ANISOTROPY=1;class Ee{constructor(t=0,e=0,i=0,a=1){Ee.prototype.isVector4=!0,this.x=t,this.y=e,this.z=i,this.w=a}get width(){return this.z}set width(t){this.z=t}get height(){return this.w}set height(t){this.w=t}set(t,e,i,a){return this.x=t,this.y=e,this.z=i,this.w=a,this}setScalar(t){return this.x=t,this.y=t,this.z=t,this.w=t,this}setX(t){return this.x=t,this}setY(t){return this.y=t,this}setZ(t){return this.z=t,this}setW(t){return this.w=t,this}setComponent(t,e){switch(t){case 0:this.x=e;break;case 1:this.y=e;break;case 2:this.z=e;break;case 3:this.w=e;break;default:throw new Error("index is out of range: "+t)}return this}getComponent(t){switch(t){case 0:return this.x;case 1:return this.y;case 2:return this.z;case 3:return this.w;default:throw new Error("index is out of range: "+t)}}clone(){return new this.constructor(this.x,this.y,this.z,this.w)}copy(t){return this.x=t.x,this.y=t.y,this.z=t.z,this.w=t.w!==void 0?t.w:1,this}add(t){return this.x+=t.x,this.y+=t.y,this.z+=t.z,this.w+=t.w,this}addScalar(t){return this.x+=t,this.y+=t,this.z+=t,this.w+=t,this}addVectors(t,e){return this.x=t.x+e.x,this.y=t.y+e.y,this.z=t.z+e.z,this.w=t.w+e.w,this}addScaledVector(t,e){return this.x+=t.x*e,this.y+=t.y*e,this.z+=t.z*e,this.w+=t.w*e,this}sub(t){return this.x-=t.x,this.y-=t.y,this.z-=t.z,this.w-=t.w,this}subScalar(t){return this.x-=t,this.y-=t,this.z-=t,this.w-=t,this}subVectors(t,e){return this.x=t.x-e.x,this.y=t.y-e.y,this.z=t.z-e.z,this.w=t.w-e.w,this}multiply(t){return this.x*=t.x,this.y*=t.y,this.z*=t.z,this.w*=t.w,this}multiplyScalar(t){return this.x*=t,this.y*=t,this.z*=t,this.w*=t,this}applyMatrix4(t){const e=this.x,i=this.y,a=this.z,s=this.w,r=t.elements;return this.x=r[0]*e+r[4]*i+r[8]*a+r[12]*s,this.y=r[1]*e+r[5]*i+r[9]*a+r[13]*s,this.z=r[2]*e+r[6]*i+r[10]*a+r[14]*s,this.w=r[3]*e+r[7]*i+r[11]*a+r[15]*s,this}divide(t){return this.x/=t.x,this.y/=t.y,this.z/=t.z,this.w/=t.w,this}divideScalar(t){return this.multiplyScalar(1/t)}setAxisAngleFromQuaternion(t){this.w=2*Math.acos(t.w);const e=Math.sqrt(1-t.w*t.w);return e<1e-4?(this.x=1,this.y=0,this.z=0):(this.x=t.x/e,this.y=t.y/e,this.z=t.z/e),this}setAxisAngleFromRotationMatrix(t){let e,i,a,s;const c=t.elements,u=c[0],l=c[4],d=c[8],m=c[1],f=c[5],g=c[9],_=c[2],v=c[6],p=c[10];if(Math.abs(l-m)<.01&&Math.abs(d-_)<.01&&Math.abs(g-v)<.01){if(Math.abs(l+m)<.1&&Math.abs(d+_)<.1&&Math.abs(g+v)<.1&&Math.abs(u+f+p-3)<.1)return this.set(1,0,0,0),this;e=Math.PI;const M=(u+1)/2,b=(f+1)/2,U=(p+1)/2,R=(l+m)/4,L=(d+_)/4,D=(g+v)/4;return M>b&&M>U?M<.01?(i=0,a=.707106781,s=.707106781):(i=Math.sqrt(M),a=R/i,s=L/i):b>U?b<.01?(i=.707106781,a=0,s=.707106781):(a=Math.sqrt(b),i=R/a,s=D/a):U<.01?(i=.707106781,a=.707106781,s=0):(s=Math.sqrt(U),i=L/s,a=D/s),this.set(i,a,s,e),this}let T=Math.sqrt((v-g)*(v-g)+(d-_)*(d-_)+(m-l)*(m-l));return Math.abs(T)<.001&&(T=1),this.x=(v-g)/T,this.y=(d-_)/T,this.z=(m-l)/T,this.w=Math.acos((u+f+p-1)/2),this}setFromMatrixPosition(t){const e=t.elements;return this.x=e[12],this.y=e[13],this.z=e[14],this.w=e[15],this}min(t){return this.x=Math.min(this.x,t.x),this.y=Math.min(this.y,t.y),this.z=Math.min(this.z,t.z),this.w=Math.min(this.w,t.w),this}max(t){return this.x=Math.max(this.x,t.x),this.y=Math.max(this.y,t.y),this.z=Math.max(this.z,t.z),this.w=Math.max(this.w,t.w),this}clamp(t,e){return this.x=Math.max(t.x,Math.min(e.x,this.x)),this.y=Math.max(t.y,Math.min(e.y,this.y)),this.z=Math.max(t.z,Math.min(e.z,this.z)),this.w=Math.max(t.w,Math.min(e.w,this.w)),this}clampScalar(t,e){return this.x=Math.max(t,Math.min(e,this.x)),this.y=Math.max(t,Math.min(e,this.y)),this.z=Math.max(t,Math.min(e,this.z)),this.w=Math.max(t,Math.min(e,this.w)),this}clampLength(t,e){const i=this.length();return this.divideScalar(i||1).multiplyScalar(Math.max(t,Math.min(e,i)))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this.z=Math.floor(this.z),this.w=Math.floor(this.w),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this.z=Math.ceil(this.z),this.w=Math.ceil(this.w),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this.z=Math.round(this.z),this.w=Math.round(this.w),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this.z=Math.trunc(this.z),this.w=Math.trunc(this.w),this}negate(){return this.x=-this.x,this.y=-this.y,this.z=-this.z,this.w=-this.w,this}dot(t){return this.x*t.x+this.y*t.y+this.z*t.z+this.w*t.w}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w}length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)+Math.abs(this.z)+Math.abs(this.w)}normalize(){return this.divideScalar(this.length()||1)}setLength(t){return this.normalize().multiplyScalar(t)}lerp(t,e){return this.x+=(t.x-this.x)*e,this.y+=(t.y-this.y)*e,this.z+=(t.z-this.z)*e,this.w+=(t.w-this.w)*e,this}lerpVectors(t,e,i){return this.x=t.x+(e.x-t.x)*i,this.y=t.y+(e.y-t.y)*i,this.z=t.z+(e.z-t.z)*i,this.w=t.w+(e.w-t.w)*i,this}equals(t){return t.x===this.x&&t.y===this.y&&t.z===this.z&&t.w===this.w}fromArray(t,e=0){return this.x=t[e],this.y=t[e+1],this.z=t[e+2],this.w=t[e+3],this}toArray(t=[],e=0){return t[e]=this.x,t[e+1]=this.y,t[e+2]=this.z,t[e+3]=this.w,t}fromBufferAttribute(t,e){return this.x=t.getX(e),this.y=t.getY(e),this.z=t.getZ(e),this.w=t.getW(e),this}random(){return this.x=Math.random(),this.y=Math.random(),this.z=Math.random(),this.w=Math.random(),this}*[Symbol.iterator](){yield this.x,yield this.y,yield this.z,yield this.w}}class bm extends $a{constructor(t=1,e=1,i={}){super(),this.isRenderTarget=!0,this.width=t,this.height=e,this.depth=1,this.scissor=new Ee(0,0,t,e),this.scissorTest=!1,this.viewport=new Ee(0,0,t,e);const a={width:t,height:e,depth:1};i=Object.assign({generateMipmaps:!1,internalFormat:null,minFilter:fi,depthBuffer:!0,stencilBuffer:!1,resolveDepthBuffer:!0,resolveStencilBuffer:!0,depthTexture:null,samples:0,count:1},i);const s=new mn(a,i.mapping,i.wrapS,i.wrapT,i.magFilter,i.minFilter,i.format,i.type,i.anisotropy,i.colorSpace);s.flipY=!1,s.generateMipmaps=i.generateMipmaps,s.internalFormat=i.internalFormat,this.textures=[];const r=i.count;for(let o=0;o<r;o++)this.textures[o]=s.clone(),this.textures[o].isRenderTargetTexture=!0;this.depthBuffer=i.depthBuffer,this.stencilBuffer=i.stencilBuffer,this.resolveDepthBuffer=i.resolveDepthBuffer,this.resolveStencilBuffer=i.resolveStencilBuffer,this.depthTexture=i.depthTexture,this.samples=i.samples}get texture(){return this.textures[0]}set texture(t){this.textures[0]=t}setSize(t,e,i=1){if(this.width!==t||this.height!==e||this.depth!==i){this.width=t,this.height=e,this.depth=i;for(let a=0,s=this.textures.length;a<s;a++)this.textures[a].image.width=t,this.textures[a].image.height=e,this.textures[a].image.depth=i;this.dispose()}this.viewport.set(0,0,t,e),this.scissor.set(0,0,t,e)}clone(){return new this.constructor().copy(this)}copy(t){this.width=t.width,this.height=t.height,this.depth=t.depth,this.scissor.copy(t.scissor),this.scissorTest=t.scissorTest,this.viewport.copy(t.viewport),this.textures.length=0;for(let i=0,a=t.textures.length;i<a;i++)this.textures[i]=t.textures[i].clone(),this.textures[i].isRenderTargetTexture=!0;const e=Object.assign({},t.texture.image);return this.texture.source=new Vh(e),this.depthBuffer=t.depthBuffer,this.stencilBuffer=t.stencilBuffer,this.resolveDepthBuffer=t.resolveDepthBuffer,this.resolveStencilBuffer=t.resolveStencilBuffer,t.depthTexture!==null&&(this.depthTexture=t.depthTexture.clone()),this.samples=t.samples,this}dispose(){this.dispatchEvent({type:"dispose"})}}class Pa extends bm{constructor(t=1,e=1,i={}){super(t,e,i),this.isWebGLRenderTarget=!0}}class Wh extends mn{constructor(t=null,e=1,i=1,a=1){super(null),this.isDataArrayTexture=!0,this.image={data:t,width:e,height:i,depth:a},this.magFilter=Hn,this.minFilter=Hn,this.wrapR=xa,this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1,this.layerUpdates=new Set}addLayerUpdate(t){this.layerUpdates.add(t)}clearLayerUpdates(){this.layerUpdates.clear()}}class xm extends mn{constructor(t=null,e=1,i=1,a=1){super(null),this.isData3DTexture=!0,this.image={data:t,width:e,height:i,depth:a},this.magFilter=Hn,this.minFilter=Hn,this.wrapR=xa,this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1}}class La{constructor(t=0,e=0,i=0,a=1){this.isQuaternion=!0,this._x=t,this._y=e,this._z=i,this._w=a}static slerpFlat(t,e,i,a,s,r,o){let c=i[a+0],u=i[a+1],l=i[a+2],d=i[a+3];const m=s[r+0],f=s[r+1],g=s[r+2],_=s[r+3];if(o===0){t[e+0]=c,t[e+1]=u,t[e+2]=l,t[e+3]=d;return}if(o===1){t[e+0]=m,t[e+1]=f,t[e+2]=g,t[e+3]=_;return}if(d!==_||c!==m||u!==f||l!==g){let v=1-o;const p=c*m+u*f+l*g+d*_,T=p>=0?1:-1,M=1-p*p;if(M>Number.EPSILON){const U=Math.sqrt(M),R=Math.atan2(U,p*T);v=Math.sin(v*R)/U,o=Math.sin(o*R)/U}const b=o*T;if(c=c*v+m*b,u=u*v+f*b,l=l*v+g*b,d=d*v+_*b,v===1-o){const U=1/Math.sqrt(c*c+u*u+l*l+d*d);c*=U,u*=U,l*=U,d*=U}}t[e]=c,t[e+1]=u,t[e+2]=l,t[e+3]=d}static multiplyQuaternionsFlat(t,e,i,a,s,r){const o=i[a],c=i[a+1],u=i[a+2],l=i[a+3],d=s[r],m=s[r+1],f=s[r+2],g=s[r+3];return t[e]=o*g+l*d+c*f-u*m,t[e+1]=c*g+l*m+u*d-o*f,t[e+2]=u*g+l*f+o*m-c*d,t[e+3]=l*g-o*d-c*m-u*f,t}get x(){return this._x}set x(t){this._x=t,this._onChangeCallback()}get y(){return this._y}set y(t){this._y=t,this._onChangeCallback()}get z(){return this._z}set z(t){this._z=t,this._onChangeCallback()}get w(){return this._w}set w(t){this._w=t,this._onChangeCallback()}set(t,e,i,a){return this._x=t,this._y=e,this._z=i,this._w=a,this._onChangeCallback(),this}clone(){return new this.constructor(this._x,this._y,this._z,this._w)}copy(t){return this._x=t.x,this._y=t.y,this._z=t.z,this._w=t.w,this._onChangeCallback(),this}setFromEuler(t,e=!0){const i=t._x,a=t._y,s=t._z,r=t._order,o=Math.cos,c=Math.sin,u=o(i/2),l=o(a/2),d=o(s/2),m=c(i/2),f=c(a/2),g=c(s/2);switch(r){case"XYZ":this._x=m*l*d+u*f*g,this._y=u*f*d-m*l*g,this._z=u*l*g+m*f*d,this._w=u*l*d-m*f*g;break;case"YXZ":this._x=m*l*d+u*f*g,this._y=u*f*d-m*l*g,this._z=u*l*g-m*f*d,this._w=u*l*d+m*f*g;break;case"ZXY":this._x=m*l*d-u*f*g,this._y=u*f*d+m*l*g,this._z=u*l*g+m*f*d,this._w=u*l*d-m*f*g;break;case"ZYX":this._x=m*l*d-u*f*g,this._y=u*f*d+m*l*g,this._z=u*l*g-m*f*d,this._w=u*l*d+m*f*g;break;case"YZX":this._x=m*l*d+u*f*g,this._y=u*f*d+m*l*g,this._z=u*l*g-m*f*d,this._w=u*l*d-m*f*g;break;case"XZY":this._x=m*l*d-u*f*g,this._y=u*f*d-m*l*g,this._z=u*l*g+m*f*d,this._w=u*l*d+m*f*g;break;default:console.warn("THREE.Quaternion: .setFromEuler() encountered an unknown order: "+r)}return e===!0&&this._onChangeCallback(),this}setFromAxisAngle(t,e){const i=e/2,a=Math.sin(i);return this._x=t.x*a,this._y=t.y*a,this._z=t.z*a,this._w=Math.cos(i),this._onChangeCallback(),this}setFromRotationMatrix(t){const e=t.elements,i=e[0],a=e[4],s=e[8],r=e[1],o=e[5],c=e[9],u=e[2],l=e[6],d=e[10],m=i+o+d;if(m>0){const f=.5/Math.sqrt(m+1);this._w=.25/f,this._x=(l-c)*f,this._y=(s-u)*f,this._z=(r-a)*f}else if(i>o&&i>d){const f=2*Math.sqrt(1+i-o-d);this._w=(l-c)/f,this._x=.25*f,this._y=(a+r)/f,this._z=(s+u)/f}else if(o>d){const f=2*Math.sqrt(1+o-i-d);this._w=(s-u)/f,this._x=(a+r)/f,this._y=.25*f,this._z=(c+l)/f}else{const f=2*Math.sqrt(1+d-i-o);this._w=(r-a)/f,this._x=(s+u)/f,this._y=(c+l)/f,this._z=.25*f}return this._onChangeCallback(),this}setFromUnitVectors(t,e){let i=t.dot(e)+1;return i<Number.EPSILON?(i=0,Math.abs(t.x)>Math.abs(t.z)?(this._x=-t.y,this._y=t.x,this._z=0,this._w=i):(this._x=0,this._y=-t.z,this._z=t.y,this._w=i)):(this._x=t.y*e.z-t.z*e.y,this._y=t.z*e.x-t.x*e.z,this._z=t.x*e.y-t.y*e.x,this._w=i),this.normalize()}angleTo(t){return 2*Math.acos(Math.abs(Qe(this.dot(t),-1,1)))}rotateTowards(t,e){const i=this.angleTo(t);if(i===0)return this;const a=Math.min(1,e/i);return this.slerp(t,a),this}identity(){return this.set(0,0,0,1)}invert(){return this.conjugate()}conjugate(){return this._x*=-1,this._y*=-1,this._z*=-1,this._onChangeCallback(),this}dot(t){return this._x*t._x+this._y*t._y+this._z*t._z+this._w*t._w}lengthSq(){return this._x*this._x+this._y*this._y+this._z*this._z+this._w*this._w}length(){return Math.sqrt(this._x*this._x+this._y*this._y+this._z*this._z+this._w*this._w)}normalize(){let t=this.length();return t===0?(this._x=0,this._y=0,this._z=0,this._w=1):(t=1/t,this._x=this._x*t,this._y=this._y*t,this._z=this._z*t,this._w=this._w*t),this._onChangeCallback(),this}multiply(t){return this.multiplyQuaternions(this,t)}premultiply(t){return this.multiplyQuaternions(t,this)}multiplyQuaternions(t,e){const i=t._x,a=t._y,s=t._z,r=t._w,o=e._x,c=e._y,u=e._z,l=e._w;return this._x=i*l+r*o+a*u-s*c,this._y=a*l+r*c+s*o-i*u,this._z=s*l+r*u+i*c-a*o,this._w=r*l-i*o-a*c-s*u,this._onChangeCallback(),this}slerp(t,e){if(e===0)return this;if(e===1)return this.copy(t);const i=this._x,a=this._y,s=this._z,r=this._w;let o=r*t._w+i*t._x+a*t._y+s*t._z;if(o<0?(this._w=-t._w,this._x=-t._x,this._y=-t._y,this._z=-t._z,o=-o):this.copy(t),o>=1)return this._w=r,this._x=i,this._y=a,this._z=s,this;const c=1-o*o;if(c<=Number.EPSILON){const f=1-e;return this._w=f*r+e*this._w,this._x=f*i+e*this._x,this._y=f*a+e*this._y,this._z=f*s+e*this._z,this.normalize(),this}const u=Math.sqrt(c),l=Math.atan2(u,o),d=Math.sin((1-e)*l)/u,m=Math.sin(e*l)/u;return this._w=r*d+this._w*m,this._x=i*d+this._x*m,this._y=a*d+this._y*m,this._z=s*d+this._z*m,this._onChangeCallback(),this}slerpQuaternions(t,e,i){return this.copy(t).slerp(e,i)}random(){const t=2*Math.PI*Math.random(),e=2*Math.PI*Math.random(),i=Math.random(),a=Math.sqrt(1-i),s=Math.sqrt(i);return this.set(a*Math.sin(t),a*Math.cos(t),s*Math.sin(e),s*Math.cos(e))}equals(t){return t._x===this._x&&t._y===this._y&&t._z===this._z&&t._w===this._w}fromArray(t,e=0){return this._x=t[e],this._y=t[e+1],this._z=t[e+2],this._w=t[e+3],this._onChangeCallback(),this}toArray(t=[],e=0){return t[e]=this._x,t[e+1]=this._y,t[e+2]=this._z,t[e+3]=this._w,t}fromBufferAttribute(t,e){return this._x=t.getX(e),this._y=t.getY(e),this._z=t.getZ(e),this._w=t.getW(e),this._onChangeCallback(),this}toJSON(){return this.toArray()}_onChange(t){return this._onChangeCallback=t,this}_onChangeCallback(){}*[Symbol.iterator](){yield this._x,yield this._y,yield this._z,yield this._w}}class ${constructor(t=0,e=0,i=0){$.prototype.isVector3=!0,this.x=t,this.y=e,this.z=i}set(t,e,i){return i===void 0&&(i=this.z),this.x=t,this.y=e,this.z=i,this}setScalar(t){return this.x=t,this.y=t,this.z=t,this}setX(t){return this.x=t,this}setY(t){return this.y=t,this}setZ(t){return this.z=t,this}setComponent(t,e){switch(t){case 0:this.x=e;break;case 1:this.y=e;break;case 2:this.z=e;break;default:throw new Error("index is out of range: "+t)}return this}getComponent(t){switch(t){case 0:return this.x;case 1:return this.y;case 2:return this.z;default:throw new Error("index is out of range: "+t)}}clone(){return new this.constructor(this.x,this.y,this.z)}copy(t){return this.x=t.x,this.y=t.y,this.z=t.z,this}add(t){return this.x+=t.x,this.y+=t.y,this.z+=t.z,this}addScalar(t){return this.x+=t,this.y+=t,this.z+=t,this}addVectors(t,e){return this.x=t.x+e.x,this.y=t.y+e.y,this.z=t.z+e.z,this}addScaledVector(t,e){return this.x+=t.x*e,this.y+=t.y*e,this.z+=t.z*e,this}sub(t){return this.x-=t.x,this.y-=t.y,this.z-=t.z,this}subScalar(t){return this.x-=t,this.y-=t,this.z-=t,this}subVectors(t,e){return this.x=t.x-e.x,this.y=t.y-e.y,this.z=t.z-e.z,this}multiply(t){return this.x*=t.x,this.y*=t.y,this.z*=t.z,this}multiplyScalar(t){return this.x*=t,this.y*=t,this.z*=t,this}multiplyVectors(t,e){return this.x=t.x*e.x,this.y=t.y*e.y,this.z=t.z*e.z,this}applyEuler(t){return this.applyQuaternion(Xu.setFromEuler(t))}applyAxisAngle(t,e){return this.applyQuaternion(Xu.setFromAxisAngle(t,e))}applyMatrix3(t){const e=this.x,i=this.y,a=this.z,s=t.elements;return this.x=s[0]*e+s[3]*i+s[6]*a,this.y=s[1]*e+s[4]*i+s[7]*a,this.z=s[2]*e+s[5]*i+s[8]*a,this}applyNormalMatrix(t){return this.applyMatrix3(t).normalize()}applyMatrix4(t){const e=this.x,i=this.y,a=this.z,s=t.elements,r=1/(s[3]*e+s[7]*i+s[11]*a+s[15]);return this.x=(s[0]*e+s[4]*i+s[8]*a+s[12])*r,this.y=(s[1]*e+s[5]*i+s[9]*a+s[13])*r,this.z=(s[2]*e+s[6]*i+s[10]*a+s[14])*r,this}applyQuaternion(t){const e=this.x,i=this.y,a=this.z,s=t.x,r=t.y,o=t.z,c=t.w,u=2*(r*a-o*i),l=2*(o*e-s*a),d=2*(s*i-r*e);return this.x=e+c*u+r*d-o*l,this.y=i+c*l+o*u-s*d,this.z=a+c*d+s*l-r*u,this}project(t){return this.applyMatrix4(t.matrixWorldInverse).applyMatrix4(t.projectionMatrix)}unproject(t){return this.applyMatrix4(t.projectionMatrixInverse).applyMatrix4(t.matrixWorld)}transformDirection(t){const e=this.x,i=this.y,a=this.z,s=t.elements;return this.x=s[0]*e+s[4]*i+s[8]*a,this.y=s[1]*e+s[5]*i+s[9]*a,this.z=s[2]*e+s[6]*i+s[10]*a,this.normalize()}divide(t){return this.x/=t.x,this.y/=t.y,this.z/=t.z,this}divideScalar(t){return this.multiplyScalar(1/t)}min(t){return this.x=Math.min(this.x,t.x),this.y=Math.min(this.y,t.y),this.z=Math.min(this.z,t.z),this}max(t){return this.x=Math.max(this.x,t.x),this.y=Math.max(this.y,t.y),this.z=Math.max(this.z,t.z),this}clamp(t,e){return this.x=Math.max(t.x,Math.min(e.x,this.x)),this.y=Math.max(t.y,Math.min(e.y,this.y)),this.z=Math.max(t.z,Math.min(e.z,this.z)),this}clampScalar(t,e){return this.x=Math.max(t,Math.min(e,this.x)),this.y=Math.max(t,Math.min(e,this.y)),this.z=Math.max(t,Math.min(e,this.z)),this}clampLength(t,e){const i=this.length();return this.divideScalar(i||1).multiplyScalar(Math.max(t,Math.min(e,i)))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this.z=Math.floor(this.z),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this.z=Math.ceil(this.z),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this.z=Math.round(this.z),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this.z=Math.trunc(this.z),this}negate(){return this.x=-this.x,this.y=-this.y,this.z=-this.z,this}dot(t){return this.x*t.x+this.y*t.y+this.z*t.z}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z}length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)+Math.abs(this.z)}normalize(){return this.divideScalar(this.length()||1)}setLength(t){return this.normalize().multiplyScalar(t)}lerp(t,e){return this.x+=(t.x-this.x)*e,this.y+=(t.y-this.y)*e,this.z+=(t.z-this.z)*e,this}lerpVectors(t,e,i){return this.x=t.x+(e.x-t.x)*i,this.y=t.y+(e.y-t.y)*i,this.z=t.z+(e.z-t.z)*i,this}cross(t){return this.crossVectors(this,t)}crossVectors(t,e){const i=t.x,a=t.y,s=t.z,r=e.x,o=e.y,c=e.z;return this.x=a*c-s*o,this.y=s*r-i*c,this.z=i*o-a*r,this}projectOnVector(t){const e=t.lengthSq();if(e===0)return this.set(0,0,0);const i=t.dot(this)/e;return this.copy(t).multiplyScalar(i)}projectOnPlane(t){return rl.copy(this).projectOnVector(t),this.sub(rl)}reflect(t){return this.sub(rl.copy(t).multiplyScalar(2*this.dot(t)))}angleTo(t){const e=Math.sqrt(this.lengthSq()*t.lengthSq());if(e===0)return Math.PI/2;const i=this.dot(t)/e;return Math.acos(Qe(i,-1,1))}distanceTo(t){return Math.sqrt(this.distanceToSquared(t))}distanceToSquared(t){const e=this.x-t.x,i=this.y-t.y,a=this.z-t.z;return e*e+i*i+a*a}manhattanDistanceTo(t){return Math.abs(this.x-t.x)+Math.abs(this.y-t.y)+Math.abs(this.z-t.z)}setFromSpherical(t){return this.setFromSphericalCoords(t.radius,t.phi,t.theta)}setFromSphericalCoords(t,e,i){const a=Math.sin(e)*t;return this.x=a*Math.sin(i),this.y=Math.cos(e)*t,this.z=a*Math.cos(i),this}setFromCylindrical(t){return this.setFromCylindricalCoords(t.radius,t.theta,t.y)}setFromCylindricalCoords(t,e,i){return this.x=t*Math.sin(e),this.y=i,this.z=t*Math.cos(e),this}setFromMatrixPosition(t){const e=t.elements;return this.x=e[12],this.y=e[13],this.z=e[14],this}setFromMatrixScale(t){const e=this.setFromMatrixColumn(t,0).length(),i=this.setFromMatrixColumn(t,1).length(),a=this.setFromMatrixColumn(t,2).length();return this.x=e,this.y=i,this.z=a,this}setFromMatrixColumn(t,e){return this.fromArray(t.elements,e*4)}setFromMatrix3Column(t,e){return this.fromArray(t.elements,e*3)}setFromEuler(t){return this.x=t._x,this.y=t._y,this.z=t._z,this}setFromColor(t){return this.x=t.r,this.y=t.g,this.z=t.b,this}equals(t){return t.x===this.x&&t.y===this.y&&t.z===this.z}fromArray(t,e=0){return this.x=t[e],this.y=t[e+1],this.z=t[e+2],this}toArray(t=[],e=0){return t[e]=this.x,t[e+1]=this.y,t[e+2]=this.z,t}fromBufferAttribute(t,e){return this.x=t.getX(e),this.y=t.getY(e),this.z=t.getZ(e),this}random(){return this.x=Math.random(),this.y=Math.random(),this.z=Math.random(),this}randomDirection(){const t=Math.random()*Math.PI*2,e=Math.random()*2-1,i=Math.sqrt(1-e*e);return this.x=i*Math.cos(t),this.y=e,this.z=i*Math.sin(t),this}*[Symbol.iterator](){yield this.x,yield this.y,yield this.z}}const rl=new $,Xu=new La;class li{constructor(t=new $(1/0,1/0,1/0),e=new $(-1/0,-1/0,-1/0)){this.isBox3=!0,this.min=t,this.max=e}set(t,e){return this.min.copy(t),this.max.copy(e),this}setFromArray(t){this.makeEmpty();for(let e=0,i=t.length;e<i;e+=3)this.expandByPoint(Jn.fromArray(t,e));return this}setFromBufferAttribute(t){this.makeEmpty();for(let e=0,i=t.count;e<i;e++)this.expandByPoint(Jn.fromBufferAttribute(t,e));return this}setFromPoints(t){this.makeEmpty();for(let e=0,i=t.length;e<i;e++)this.expandByPoint(t[e]);return this}setFromCenterAndSize(t,e){const i=Jn.copy(e).multiplyScalar(.5);return this.min.copy(t).sub(i),this.max.copy(t).add(i),this}setFromObject(t,e=!1){return this.makeEmpty(),this.expandByObject(t,e)}clone(){return new this.constructor().copy(this)}copy(t){return this.min.copy(t.min),this.max.copy(t.max),this}makeEmpty(){return this.min.x=this.min.y=this.min.z=1/0,this.max.x=this.max.y=this.max.z=-1/0,this}isEmpty(){return this.max.x<this.min.x||this.max.y<this.min.y||this.max.z<this.min.z}getCenter(t){return this.isEmpty()?t.set(0,0,0):t.addVectors(this.min,this.max).multiplyScalar(.5)}getSize(t){return this.isEmpty()?t.set(0,0,0):t.subVectors(this.max,this.min)}expandByPoint(t){return this.min.min(t),this.max.max(t),this}expandByVector(t){return this.min.sub(t),this.max.add(t),this}expandByScalar(t){return this.min.addScalar(-t),this.max.addScalar(t),this}expandByObject(t,e=!1){t.updateWorldMatrix(!1,!1);const i=t.geometry;if(i!==void 0){const s=i.getAttribute("position");if(e===!0&&s!==void 0&&t.isInstancedMesh!==!0)for(let r=0,o=s.count;r<o;r++)t.isMesh===!0?t.getVertexPosition(r,Jn):Jn.fromBufferAttribute(s,r),Jn.applyMatrix4(t.matrixWorld),this.expandByPoint(Jn);else t.boundingBox!==void 0?(t.boundingBox===null&&t.computeBoundingBox(),Dr.copy(t.boundingBox)):(i.boundingBox===null&&i.computeBoundingBox(),Dr.copy(i.boundingBox)),Dr.applyMatrix4(t.matrixWorld),this.union(Dr)}const a=t.children;for(let s=0,r=a.length;s<r;s++)this.expandByObject(a[s],e);return this}containsPoint(t){return t.x>=this.min.x&&t.x<=this.max.x&&t.y>=this.min.y&&t.y<=this.max.y&&t.z>=this.min.z&&t.z<=this.max.z}containsBox(t){return this.min.x<=t.min.x&&t.max.x<=this.max.x&&this.min.y<=t.min.y&&t.max.y<=this.max.y&&this.min.z<=t.min.z&&t.max.z<=this.max.z}getParameter(t,e){return e.set((t.x-this.min.x)/(this.max.x-this.min.x),(t.y-this.min.y)/(this.max.y-this.min.y),(t.z-this.min.z)/(this.max.z-this.min.z))}intersectsBox(t){return t.max.x>=this.min.x&&t.min.x<=this.max.x&&t.max.y>=this.min.y&&t.min.y<=this.max.y&&t.max.z>=this.min.z&&t.min.z<=this.max.z}intersectsSphere(t){return this.clampPoint(t.center,Jn),Jn.distanceToSquared(t.center)<=t.radius*t.radius}intersectsPlane(t){let e,i;return t.normal.x>0?(e=t.normal.x*this.min.x,i=t.normal.x*this.max.x):(e=t.normal.x*this.max.x,i=t.normal.x*this.min.x),t.normal.y>0?(e+=t.normal.y*this.min.y,i+=t.normal.y*this.max.y):(e+=t.normal.y*this.max.y,i+=t.normal.y*this.min.y),t.normal.z>0?(e+=t.normal.z*this.min.z,i+=t.normal.z*this.max.z):(e+=t.normal.z*this.max.z,i+=t.normal.z*this.min.z),e<=-t.constant&&i>=-t.constant}intersectsTriangle(t){if(this.isEmpty())return!1;this.getCenter(Bs),$r.subVectors(this.max,Bs),za.subVectors(t.a,Bs),Ba.subVectors(t.b,Bs),Ha.subVectors(t.c,Bs),Oi.subVectors(Ba,za),Ni.subVectors(Ha,Ba),ra.subVectors(za,Ha);let e=[0,-Oi.z,Oi.y,0,-Ni.z,Ni.y,0,-ra.z,ra.y,Oi.z,0,-Oi.x,Ni.z,0,-Ni.x,ra.z,0,-ra.x,-Oi.y,Oi.x,0,-Ni.y,Ni.x,0,-ra.y,ra.x,0];return!ol(e,za,Ba,Ha,$r)||(e=[1,0,0,0,1,0,0,0,1],!ol(e,za,Ba,Ha,$r))?!1:(Ir.crossVectors(Oi,Ni),e=[Ir.x,Ir.y,Ir.z],ol(e,za,Ba,Ha,$r))}clampPoint(t,e){return e.copy(t).clamp(this.min,this.max)}distanceToPoint(t){return this.clampPoint(t,Jn).distanceTo(t)}getBoundingSphere(t){return this.isEmpty()?t.makeEmpty():(this.getCenter(t.center),t.radius=this.getSize(Jn).length()*.5),t}intersect(t){return this.min.max(t.min),this.max.min(t.max),this.isEmpty()&&this.makeEmpty(),this}union(t){return this.min.min(t.min),this.max.max(t.max),this}applyMatrix4(t){return this.isEmpty()?this:(xi[0].set(this.min.x,this.min.y,this.min.z).applyMatrix4(t),xi[1].set(this.min.x,this.min.y,this.max.z).applyMatrix4(t),xi[2].set(this.min.x,this.max.y,this.min.z).applyMatrix4(t),xi[3].set(this.min.x,this.max.y,this.max.z).applyMatrix4(t),xi[4].set(this.max.x,this.min.y,this.min.z).applyMatrix4(t),xi[5].set(this.max.x,this.min.y,this.max.z).applyMatrix4(t),xi[6].set(this.max.x,this.max.y,this.min.z).applyMatrix4(t),xi[7].set(this.max.x,this.max.y,this.max.z).applyMatrix4(t),this.setFromPoints(xi),this)}translate(t){return this.min.add(t),this.max.add(t),this}equals(t){return t.min.equals(this.min)&&t.max.equals(this.max)}}const xi=[new $,new $,new $,new $,new $,new $,new $,new $],Jn=new $,Dr=new li,za=new $,Ba=new $,Ha=new $,Oi=new $,Ni=new $,ra=new $,Bs=new $,$r=new $,Ir=new $,oa=new $;function ol(n,t,e,i,a){for(let s=0,r=n.length-3;s<=r;s+=3){oa.fromArray(n,s);const o=a.x*Math.abs(oa.x)+a.y*Math.abs(oa.y)+a.z*Math.abs(oa.z),c=t.dot(oa),u=e.dot(oa),l=i.dot(oa);if(Math.max(-Math.max(c,u,l),Math.min(c,u,l))>o)return!1}return!0}const Mm=new li,Hs=new $,ll=new $;class Cs{constructor(t=new $,e=-1){this.isSphere=!0,this.center=t,this.radius=e}set(t,e){return this.center.copy(t),this.radius=e,this}setFromPoints(t,e){const i=this.center;e!==void 0?i.copy(e):Mm.setFromPoints(t).getCenter(i);let a=0;for(let s=0,r=t.length;s<r;s++)a=Math.max(a,i.distanceToSquared(t[s]));return this.radius=Math.sqrt(a),this}copy(t){return this.center.copy(t.center),this.radius=t.radius,this}isEmpty(){return this.radius<0}makeEmpty(){return this.center.set(0,0,0),this.radius=-1,this}containsPoint(t){return t.distanceToSquared(this.center)<=this.radius*this.radius}distanceToPoint(t){return t.distanceTo(this.center)-this.radius}intersectsSphere(t){const e=this.radius+t.radius;return t.center.distanceToSquared(this.center)<=e*e}intersectsBox(t){return t.intersectsSphere(this)}intersectsPlane(t){return Math.abs(t.distanceToPoint(this.center))<=this.radius}clampPoint(t,e){const i=this.center.distanceToSquared(t);return e.copy(t),i>this.radius*this.radius&&(e.sub(this.center).normalize(),e.multiplyScalar(this.radius).add(this.center)),e}getBoundingBox(t){return this.isEmpty()?(t.makeEmpty(),t):(t.set(this.center,this.center),t.expandByScalar(this.radius),t)}applyMatrix4(t){return this.center.applyMatrix4(t),this.radius=this.radius*t.getMaxScaleOnAxis(),this}translate(t){return this.center.add(t),this}expandByPoint(t){if(this.isEmpty())return this.center.copy(t),this.radius=0,this;Hs.subVectors(t,this.center);const e=Hs.lengthSq();if(e>this.radius*this.radius){const i=Math.sqrt(e),a=(i-this.radius)*.5;this.center.addScaledVector(Hs,a/i),this.radius+=a}return this}union(t){return t.isEmpty()?this:this.isEmpty()?(this.copy(t),this):(this.center.equals(t.center)===!0?this.radius=Math.max(this.radius,t.radius):(ll.subVectors(t.center,this.center).setLength(t.radius),this.expandByPoint(Hs.copy(t.center).add(ll)),this.expandByPoint(Hs.copy(t.center).sub(ll))),this)}equals(t){return t.center.equals(this.center)&&t.radius===this.radius}clone(){return new this.constructor().copy(this)}}const Mi=new $,cl=new $,Ur=new $,Fi=new $,ul=new $,Or=new $,dl=new $;class Uo{constructor(t=new $,e=new $(0,0,-1)){this.origin=t,this.direction=e}set(t,e){return this.origin.copy(t),this.direction.copy(e),this}copy(t){return this.origin.copy(t.origin),this.direction.copy(t.direction),this}at(t,e){return e.copy(this.origin).addScaledVector(this.direction,t)}lookAt(t){return this.direction.copy(t).sub(this.origin).normalize(),this}recast(t){return this.origin.copy(this.at(t,Mi)),this}closestPointToPoint(t,e){e.subVectors(t,this.origin);const i=e.dot(this.direction);return i<0?e.copy(this.origin):e.copy(this.origin).addScaledVector(this.direction,i)}distanceToPoint(t){return Math.sqrt(this.distanceSqToPoint(t))}distanceSqToPoint(t){const e=Mi.subVectors(t,this.origin).dot(this.direction);return e<0?this.origin.distanceToSquared(t):(Mi.copy(this.origin).addScaledVector(this.direction,e),Mi.distanceToSquared(t))}distanceSqToSegment(t,e,i,a){cl.copy(t).add(e).multiplyScalar(.5),Ur.copy(e).sub(t).normalize(),Fi.copy(this.origin).sub(cl);const s=t.distanceTo(e)*.5,r=-this.direction.dot(Ur),o=Fi.dot(this.direction),c=-Fi.dot(Ur),u=Fi.lengthSq(),l=Math.abs(1-r*r);let d,m,f,g;if(l>0)if(d=r*c-o,m=r*o-c,g=s*l,d>=0)if(m>=-g)if(m<=g){const _=1/l;d*=_,m*=_,f=d*(d+r*m+2*o)+m*(r*d+m+2*c)+u}else m=s,d=Math.max(0,-(r*m+o)),f=-d*d+m*(m+2*c)+u;else m=-s,d=Math.max(0,-(r*m+o)),f=-d*d+m*(m+2*c)+u;else m<=-g?(d=Math.max(0,-(-r*s+o)),m=d>0?-s:Math.min(Math.max(-s,-c),s),f=-d*d+m*(m+2*c)+u):m<=g?(d=0,m=Math.min(Math.max(-s,-c),s),f=m*(m+2*c)+u):(d=Math.max(0,-(r*s+o)),m=d>0?s:Math.min(Math.max(-s,-c),s),f=-d*d+m*(m+2*c)+u);else m=r>0?-s:s,d=Math.max(0,-(r*m+o)),f=-d*d+m*(m+2*c)+u;return i&&i.copy(this.origin).addScaledVector(this.direction,d),a&&a.copy(cl).addScaledVector(Ur,m),f}intersectSphere(t,e){Mi.subVectors(t.center,this.origin);const i=Mi.dot(this.direction),a=Mi.dot(Mi)-i*i,s=t.radius*t.radius;if(a>s)return null;const r=Math.sqrt(s-a),o=i-r,c=i+r;return c<0?null:o<0?this.at(c,e):this.at(o,e)}intersectsSphere(t){return this.distanceSqToPoint(t.center)<=t.radius*t.radius}distanceToPlane(t){const e=t.normal.dot(this.direction);if(e===0)return t.distanceToPoint(this.origin)===0?0:null;const i=-(this.origin.dot(t.normal)+t.constant)/e;return i>=0?i:null}intersectPlane(t,e){const i=this.distanceToPlane(t);return i===null?null:this.at(i,e)}intersectsPlane(t){const e=t.distanceToPoint(this.origin);return e===0||t.normal.dot(this.direction)*e<0}intersectBox(t,e){let i,a,s,r,o,c;const u=1/this.direction.x,l=1/this.direction.y,d=1/this.direction.z,m=this.origin;return u>=0?(i=(t.min.x-m.x)*u,a=(t.max.x-m.x)*u):(i=(t.max.x-m.x)*u,a=(t.min.x-m.x)*u),l>=0?(s=(t.min.y-m.y)*l,r=(t.max.y-m.y)*l):(s=(t.max.y-m.y)*l,r=(t.min.y-m.y)*l),i>r||s>a||((s>i||isNaN(i))&&(i=s),(r<a||isNaN(a))&&(a=r),d>=0?(o=(t.min.z-m.z)*d,c=(t.max.z-m.z)*d):(o=(t.max.z-m.z)*d,c=(t.min.z-m.z)*d),i>c||o>a)||((o>i||i!==i)&&(i=o),(c<a||a!==a)&&(a=c),a<0)?null:this.at(i>=0?i:a,e)}intersectsBox(t){return this.intersectBox(t,Mi)!==null}intersectTriangle(t,e,i,a,s){ul.subVectors(e,t),Or.subVectors(i,t),dl.crossVectors(ul,Or);let r=this.direction.dot(dl),o;if(r>0){if(a)return null;o=1}else if(r<0)o=-1,r=-r;else return null;Fi.subVectors(this.origin,t);const c=o*this.direction.dot(Or.crossVectors(Fi,Or));if(c<0)return null;const u=o*this.direction.dot(ul.cross(Fi));if(u<0||c+u>r)return null;const l=-o*Fi.dot(dl);return l<0?null:this.at(l/r,s)}applyMatrix4(t){return this.origin.applyMatrix4(t),this.direction.transformDirection(t),this}equals(t){return t.origin.equals(this.origin)&&t.direction.equals(this.direction)}clone(){return new this.constructor().copy(this)}}class fe{constructor(t,e,i,a,s,r,o,c,u,l,d,m,f,g,_,v){fe.prototype.isMatrix4=!0,this.elements=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],t!==void 0&&this.set(t,e,i,a,s,r,o,c,u,l,d,m,f,g,_,v)}set(t,e,i,a,s,r,o,c,u,l,d,m,f,g,_,v){const p=this.elements;return p[0]=t,p[4]=e,p[8]=i,p[12]=a,p[1]=s,p[5]=r,p[9]=o,p[13]=c,p[2]=u,p[6]=l,p[10]=d,p[14]=m,p[3]=f,p[7]=g,p[11]=_,p[15]=v,this}identity(){return this.set(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1),this}clone(){return new fe().fromArray(this.elements)}copy(t){const e=this.elements,i=t.elements;return e[0]=i[0],e[1]=i[1],e[2]=i[2],e[3]=i[3],e[4]=i[4],e[5]=i[5],e[6]=i[6],e[7]=i[7],e[8]=i[8],e[9]=i[9],e[10]=i[10],e[11]=i[11],e[12]=i[12],e[13]=i[13],e[14]=i[14],e[15]=i[15],this}copyPosition(t){const e=this.elements,i=t.elements;return e[12]=i[12],e[13]=i[13],e[14]=i[14],this}setFromMatrix3(t){const e=t.elements;return this.set(e[0],e[3],e[6],0,e[1],e[4],e[7],0,e[2],e[5],e[8],0,0,0,0,1),this}extractBasis(t,e,i){return t.setFromMatrixColumn(this,0),e.setFromMatrixColumn(this,1),i.setFromMatrixColumn(this,2),this}makeBasis(t,e,i){return this.set(t.x,e.x,i.x,0,t.y,e.y,i.y,0,t.z,e.z,i.z,0,0,0,0,1),this}extractRotation(t){const e=this.elements,i=t.elements,a=1/Ga.setFromMatrixColumn(t,0).length(),s=1/Ga.setFromMatrixColumn(t,1).length(),r=1/Ga.setFromMatrixColumn(t,2).length();return e[0]=i[0]*a,e[1]=i[1]*a,e[2]=i[2]*a,e[3]=0,e[4]=i[4]*s,e[5]=i[5]*s,e[6]=i[6]*s,e[7]=0,e[8]=i[8]*r,e[9]=i[9]*r,e[10]=i[10]*r,e[11]=0,e[12]=0,e[13]=0,e[14]=0,e[15]=1,this}makeRotationFromEuler(t){const e=this.elements,i=t.x,a=t.y,s=t.z,r=Math.cos(i),o=Math.sin(i),c=Math.cos(a),u=Math.sin(a),l=Math.cos(s),d=Math.sin(s);if(t.order==="XYZ"){const m=r*l,f=r*d,g=o*l,_=o*d;e[0]=c*l,e[4]=-c*d,e[8]=u,e[1]=f+g*u,e[5]=m-_*u,e[9]=-o*c,e[2]=_-m*u,e[6]=g+f*u,e[10]=r*c}else if(t.order==="YXZ"){const m=c*l,f=c*d,g=u*l,_=u*d;e[0]=m+_*o,e[4]=g*o-f,e[8]=r*u,e[1]=r*d,e[5]=r*l,e[9]=-o,e[2]=f*o-g,e[6]=_+m*o,e[10]=r*c}else if(t.order==="ZXY"){const m=c*l,f=c*d,g=u*l,_=u*d;e[0]=m-_*o,e[4]=-r*d,e[8]=g+f*o,e[1]=f+g*o,e[5]=r*l,e[9]=_-m*o,e[2]=-r*u,e[6]=o,e[10]=r*c}else if(t.order==="ZYX"){const m=r*l,f=r*d,g=o*l,_=o*d;e[0]=c*l,e[4]=g*u-f,e[8]=m*u+_,e[1]=c*d,e[5]=_*u+m,e[9]=f*u-g,e[2]=-u,e[6]=o*c,e[10]=r*c}else if(t.order==="YZX"){const m=r*c,f=r*u,g=o*c,_=o*u;e[0]=c*l,e[4]=_-m*d,e[8]=g*d+f,e[1]=d,e[5]=r*l,e[9]=-o*l,e[2]=-u*l,e[6]=f*d+g,e[10]=m-_*d}else if(t.order==="XZY"){const m=r*c,f=r*u,g=o*c,_=o*u;e[0]=c*l,e[4]=-d,e[8]=u*l,e[1]=m*d+_,e[5]=r*l,e[9]=f*d-g,e[2]=g*d-f,e[6]=o*l,e[10]=_*d+m}return e[3]=0,e[7]=0,e[11]=0,e[12]=0,e[13]=0,e[14]=0,e[15]=1,this}makeRotationFromQuaternion(t){return this.compose(Sm,t,Em)}lookAt(t,e,i){const a=this.elements;return Nn.subVectors(t,e),Nn.lengthSq()===0&&(Nn.z=1),Nn.normalize(),zi.crossVectors(i,Nn),zi.lengthSq()===0&&(Math.abs(i.z)===1?Nn.x+=1e-4:Nn.z+=1e-4,Nn.normalize(),zi.crossVectors(i,Nn)),zi.normalize(),Nr.crossVectors(Nn,zi),a[0]=zi.x,a[4]=Nr.x,a[8]=Nn.x,a[1]=zi.y,a[5]=Nr.y,a[9]=Nn.y,a[2]=zi.z,a[6]=Nr.z,a[10]=Nn.z,this}multiply(t){return this.multiplyMatrices(this,t)}premultiply(t){return this.multiplyMatrices(t,this)}multiplyMatrices(t,e){const i=t.elements,a=e.elements,s=this.elements,r=i[0],o=i[4],c=i[8],u=i[12],l=i[1],d=i[5],m=i[9],f=i[13],g=i[2],_=i[6],v=i[10],p=i[14],T=i[3],M=i[7],b=i[11],U=i[15],R=a[0],L=a[4],D=a[8],k=a[12],E=a[1],w=a[5],z=a[9],V=a[13],j=a[2],Q=a[6],Y=a[10],ut=a[14],B=a[3],ft=a[7],Et=a[11],Dt=a[15];return s[0]=r*R+o*E+c*j+u*B,s[4]=r*L+o*w+c*Q+u*ft,s[8]=r*D+o*z+c*Y+u*Et,s[12]=r*k+o*V+c*ut+u*Dt,s[1]=l*R+d*E+m*j+f*B,s[5]=l*L+d*w+m*Q+f*ft,s[9]=l*D+d*z+m*Y+f*Et,s[13]=l*k+d*V+m*ut+f*Dt,s[2]=g*R+_*E+v*j+p*B,s[6]=g*L+_*w+v*Q+p*ft,s[10]=g*D+_*z+v*Y+p*Et,s[14]=g*k+_*V+v*ut+p*Dt,s[3]=T*R+M*E+b*j+U*B,s[7]=T*L+M*w+b*Q+U*ft,s[11]=T*D+M*z+b*Y+U*Et,s[15]=T*k+M*V+b*ut+U*Dt,this}multiplyScalar(t){const e=this.elements;return e[0]*=t,e[4]*=t,e[8]*=t,e[12]*=t,e[1]*=t,e[5]*=t,e[9]*=t,e[13]*=t,e[2]*=t,e[6]*=t,e[10]*=t,e[14]*=t,e[3]*=t,e[7]*=t,e[11]*=t,e[15]*=t,this}determinant(){const t=this.elements,e=t[0],i=t[4],a=t[8],s=t[12],r=t[1],o=t[5],c=t[9],u=t[13],l=t[2],d=t[6],m=t[10],f=t[14],g=t[3],_=t[7],v=t[11],p=t[15];return g*(+s*c*d-a*u*d-s*o*m+i*u*m+a*o*f-i*c*f)+_*(+e*c*f-e*u*m+s*r*m-a*r*f+a*u*l-s*c*l)+v*(+e*u*d-e*o*f-s*r*d+i*r*f+s*o*l-i*u*l)+p*(-a*o*l-e*c*d+e*o*m+a*r*d-i*r*m+i*c*l)}transpose(){const t=this.elements;let e;return e=t[1],t[1]=t[4],t[4]=e,e=t[2],t[2]=t[8],t[8]=e,e=t[6],t[6]=t[9],t[9]=e,e=t[3],t[3]=t[12],t[12]=e,e=t[7],t[7]=t[13],t[13]=e,e=t[11],t[11]=t[14],t[14]=e,this}setPosition(t,e,i){const a=this.elements;return t.isVector3?(a[12]=t.x,a[13]=t.y,a[14]=t.z):(a[12]=t,a[13]=e,a[14]=i),this}invert(){const t=this.elements,e=t[0],i=t[1],a=t[2],s=t[3],r=t[4],o=t[5],c=t[6],u=t[7],l=t[8],d=t[9],m=t[10],f=t[11],g=t[12],_=t[13],v=t[14],p=t[15],T=d*v*u-_*m*u+_*c*f-o*v*f-d*c*p+o*m*p,M=g*m*u-l*v*u-g*c*f+r*v*f+l*c*p-r*m*p,b=l*_*u-g*d*u+g*o*f-r*_*f-l*o*p+r*d*p,U=g*d*c-l*_*c-g*o*m+r*_*m+l*o*v-r*d*v,R=e*T+i*M+a*b+s*U;if(R===0)return this.set(0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0);const L=1/R;return t[0]=T*L,t[1]=(_*m*s-d*v*s-_*a*f+i*v*f+d*a*p-i*m*p)*L,t[2]=(o*v*s-_*c*s+_*a*u-i*v*u-o*a*p+i*c*p)*L,t[3]=(d*c*s-o*m*s-d*a*u+i*m*u+o*a*f-i*c*f)*L,t[4]=M*L,t[5]=(l*v*s-g*m*s+g*a*f-e*v*f-l*a*p+e*m*p)*L,t[6]=(g*c*s-r*v*s-g*a*u+e*v*u+r*a*p-e*c*p)*L,t[7]=(r*m*s-l*c*s+l*a*u-e*m*u-r*a*f+e*c*f)*L,t[8]=b*L,t[9]=(g*d*s-l*_*s-g*i*f+e*_*f+l*i*p-e*d*p)*L,t[10]=(r*_*s-g*o*s+g*i*u-e*_*u-r*i*p+e*o*p)*L,t[11]=(l*o*s-r*d*s-l*i*u+e*d*u+r*i*f-e*o*f)*L,t[12]=U*L,t[13]=(l*_*a-g*d*a+g*i*m-e*_*m-l*i*v+e*d*v)*L,t[14]=(g*o*a-r*_*a-g*i*c+e*_*c+r*i*v-e*o*v)*L,t[15]=(r*d*a-l*o*a+l*i*c-e*d*c-r*i*m+e*o*m)*L,this}scale(t){const e=this.elements,i=t.x,a=t.y,s=t.z;return e[0]*=i,e[4]*=a,e[8]*=s,e[1]*=i,e[5]*=a,e[9]*=s,e[2]*=i,e[6]*=a,e[10]*=s,e[3]*=i,e[7]*=a,e[11]*=s,this}getMaxScaleOnAxis(){const t=this.elements,e=t[0]*t[0]+t[1]*t[1]+t[2]*t[2],i=t[4]*t[4]+t[5]*t[5]+t[6]*t[6],a=t[8]*t[8]+t[9]*t[9]+t[10]*t[10];return Math.sqrt(Math.max(e,i,a))}makeTranslation(t,e,i){return t.isVector3?this.set(1,0,0,t.x,0,1,0,t.y,0,0,1,t.z,0,0,0,1):this.set(1,0,0,t,0,1,0,e,0,0,1,i,0,0,0,1),this}makeRotationX(t){const e=Math.cos(t),i=Math.sin(t);return this.set(1,0,0,0,0,e,-i,0,0,i,e,0,0,0,0,1),this}makeRotationY(t){const e=Math.cos(t),i=Math.sin(t);return this.set(e,0,i,0,0,1,0,0,-i,0,e,0,0,0,0,1),this}makeRotationZ(t){const e=Math.cos(t),i=Math.sin(t);return this.set(e,-i,0,0,i,e,0,0,0,0,1,0,0,0,0,1),this}makeRotationAxis(t,e){const i=Math.cos(e),a=Math.sin(e),s=1-i,r=t.x,o=t.y,c=t.z,u=s*r,l=s*o;return this.set(u*r+i,u*o-a*c,u*c+a*o,0,u*o+a*c,l*o+i,l*c-a*r,0,u*c-a*o,l*c+a*r,s*c*c+i,0,0,0,0,1),this}makeScale(t,e,i){return this.set(t,0,0,0,0,e,0,0,0,0,i,0,0,0,0,1),this}makeShear(t,e,i,a,s,r){return this.set(1,i,s,0,t,1,r,0,e,a,1,0,0,0,0,1),this}compose(t,e,i){const a=this.elements,s=e._x,r=e._y,o=e._z,c=e._w,u=s+s,l=r+r,d=o+o,m=s*u,f=s*l,g=s*d,_=r*l,v=r*d,p=o*d,T=c*u,M=c*l,b=c*d,U=i.x,R=i.y,L=i.z;return a[0]=(1-(_+p))*U,a[1]=(f+b)*U,a[2]=(g-M)*U,a[3]=0,a[4]=(f-b)*R,a[5]=(1-(m+p))*R,a[6]=(v+T)*R,a[7]=0,a[8]=(g+M)*L,a[9]=(v-T)*L,a[10]=(1-(m+_))*L,a[11]=0,a[12]=t.x,a[13]=t.y,a[14]=t.z,a[15]=1,this}decompose(t,e,i){const a=this.elements;let s=Ga.set(a[0],a[1],a[2]).length();const r=Ga.set(a[4],a[5],a[6]).length(),o=Ga.set(a[8],a[9],a[10]).length();this.determinant()<0&&(s=-s),t.x=a[12],t.y=a[13],t.z=a[14],Qn.copy(this);const u=1/s,l=1/r,d=1/o;return Qn.elements[0]*=u,Qn.elements[1]*=u,Qn.elements[2]*=u,Qn.elements[4]*=l,Qn.elements[5]*=l,Qn.elements[6]*=l,Qn.elements[8]*=d,Qn.elements[9]*=d,Qn.elements[10]*=d,e.setFromRotationMatrix(Qn),i.x=s,i.y=r,i.z=o,this}makePerspective(t,e,i,a,s,r,o=Ri){const c=this.elements,u=2*s/(e-t),l=2*s/(i-a),d=(e+t)/(e-t),m=(i+a)/(i-a);let f,g;if(o===Ri)f=-(r+s)/(r-s),g=-2*r*s/(r-s);else if(o===Mo)f=-r/(r-s),g=-r*s/(r-s);else throw new Error("THREE.Matrix4.makePerspective(): Invalid coordinate system: "+o);return c[0]=u,c[4]=0,c[8]=d,c[12]=0,c[1]=0,c[5]=l,c[9]=m,c[13]=0,c[2]=0,c[6]=0,c[10]=f,c[14]=g,c[3]=0,c[7]=0,c[11]=-1,c[15]=0,this}makeOrthographic(t,e,i,a,s,r,o=Ri){const c=this.elements,u=1/(e-t),l=1/(i-a),d=1/(r-s),m=(e+t)*u,f=(i+a)*l;let g,_;if(o===Ri)g=(r+s)*d,_=-2*d;else if(o===Mo)g=s*d,_=-1*d;else throw new Error("THREE.Matrix4.makeOrthographic(): Invalid coordinate system: "+o);return c[0]=2*u,c[4]=0,c[8]=0,c[12]=-m,c[1]=0,c[5]=2*l,c[9]=0,c[13]=-f,c[2]=0,c[6]=0,c[10]=_,c[14]=-g,c[3]=0,c[7]=0,c[11]=0,c[15]=1,this}equals(t){const e=this.elements,i=t.elements;for(let a=0;a<16;a++)if(e[a]!==i[a])return!1;return!0}fromArray(t,e=0){for(let i=0;i<16;i++)this.elements[i]=t[i+e];return this}toArray(t=[],e=0){const i=this.elements;return t[e]=i[0],t[e+1]=i[1],t[e+2]=i[2],t[e+3]=i[3],t[e+4]=i[4],t[e+5]=i[5],t[e+6]=i[6],t[e+7]=i[7],t[e+8]=i[8],t[e+9]=i[9],t[e+10]=i[10],t[e+11]=i[11],t[e+12]=i[12],t[e+13]=i[13],t[e+14]=i[14],t[e+15]=i[15],t}}const Ga=new $,Qn=new fe,Sm=new $(0,0,0),Em=new $(1,1,1),zi=new $,Nr=new $,Nn=new $,ju=new fe,Yu=new La;class _i{constructor(t=0,e=0,i=0,a=_i.DEFAULT_ORDER){this.isEuler=!0,this._x=t,this._y=e,this._z=i,this._order=a}get x(){return this._x}set x(t){this._x=t,this._onChangeCallback()}get y(){return this._y}set y(t){this._y=t,this._onChangeCallback()}get z(){return this._z}set z(t){this._z=t,this._onChangeCallback()}get order(){return this._order}set order(t){this._order=t,this._onChangeCallback()}set(t,e,i,a=this._order){return this._x=t,this._y=e,this._z=i,this._order=a,this._onChangeCallback(),this}clone(){return new this.constructor(this._x,this._y,this._z,this._order)}copy(t){return this._x=t._x,this._y=t._y,this._z=t._z,this._order=t._order,this._onChangeCallback(),this}setFromRotationMatrix(t,e=this._order,i=!0){const a=t.elements,s=a[0],r=a[4],o=a[8],c=a[1],u=a[5],l=a[9],d=a[2],m=a[6],f=a[10];switch(e){case"XYZ":this._y=Math.asin(Qe(o,-1,1)),Math.abs(o)<.9999999?(this._x=Math.atan2(-l,f),this._z=Math.atan2(-r,s)):(this._x=Math.atan2(m,u),this._z=0);break;case"YXZ":this._x=Math.asin(-Qe(l,-1,1)),Math.abs(l)<.9999999?(this._y=Math.atan2(o,f),this._z=Math.atan2(c,u)):(this._y=Math.atan2(-d,s),this._z=0);break;case"ZXY":this._x=Math.asin(Qe(m,-1,1)),Math.abs(m)<.9999999?(this._y=Math.atan2(-d,f),this._z=Math.atan2(-r,u)):(this._y=0,this._z=Math.atan2(c,s));break;case"ZYX":this._y=Math.asin(-Qe(d,-1,1)),Math.abs(d)<.9999999?(this._x=Math.atan2(m,f),this._z=Math.atan2(c,s)):(this._x=0,this._z=Math.atan2(-r,u));break;case"YZX":this._z=Math.asin(Qe(c,-1,1)),Math.abs(c)<.9999999?(this._x=Math.atan2(-l,u),this._y=Math.atan2(-d,s)):(this._x=0,this._y=Math.atan2(o,f));break;case"XZY":this._z=Math.asin(-Qe(r,-1,1)),Math.abs(r)<.9999999?(this._x=Math.atan2(m,u),this._y=Math.atan2(o,s)):(this._x=Math.atan2(-l,f),this._y=0);break;default:console.warn("THREE.Euler: .setFromRotationMatrix() encountered an unknown order: "+e)}return this._order=e,i===!0&&this._onChangeCallback(),this}setFromQuaternion(t,e,i){return ju.makeRotationFromQuaternion(t),this.setFromRotationMatrix(ju,e,i)}setFromVector3(t,e=this._order){return this.set(t.x,t.y,t.z,e)}reorder(t){return Yu.setFromEuler(this),this.setFromQuaternion(Yu,t)}equals(t){return t._x===this._x&&t._y===this._y&&t._z===this._z&&t._order===this._order}fromArray(t){return this._x=t[0],this._y=t[1],this._z=t[2],t[3]!==void 0&&(this._order=t[3]),this._onChangeCallback(),this}toArray(t=[],e=0){return t[e]=this._x,t[e+1]=this._y,t[e+2]=this._z,t[e+3]=this._order,t}_onChange(t){return this._onChangeCallback=t,this}_onChangeCallback(){}*[Symbol.iterator](){yield this._x,yield this._y,yield this._z,yield this._order}}_i.DEFAULT_ORDER="XYZ";class Qc{constructor(){this.mask=1}set(t){this.mask=(1<<t|0)>>>0}enable(t){this.mask|=1<<t|0}enableAll(){this.mask=-1}toggle(t){this.mask^=1<<t|0}disable(t){this.mask&=~(1<<t|0)}disableAll(){this.mask=0}test(t){return(this.mask&t.mask)!==0}isEnabled(t){return(this.mask&(1<<t|0))!==0}}let wm=0;const Ku=new $,Va=new La,Si=new fe,Fr=new $,Gs=new $,Tm=new $,Am=new La,Zu=new $(1,0,0),Ju=new $(0,1,0),Qu=new $(0,0,1),td={type:"added"},km={type:"removed"},Wa={type:"childadded",child:null},hl={type:"childremoved",child:null};class je extends $a{constructor(){super(),this.isObject3D=!0,Object.defineProperty(this,"id",{value:wm++}),this.uuid=gr(),this.name="",this.type="Object3D",this.parent=null,this.children=[],this.up=je.DEFAULT_UP.clone();const t=new $,e=new _i,i=new La,a=new $(1,1,1);function s(){i.setFromEuler(e,!1)}function r(){e.setFromQuaternion(i,void 0,!1)}e._onChange(s),i._onChange(r),Object.defineProperties(this,{position:{configurable:!0,enumerable:!0,value:t},rotation:{configurable:!0,enumerable:!0,value:e},quaternion:{configurable:!0,enumerable:!0,value:i},scale:{configurable:!0,enumerable:!0,value:a},modelViewMatrix:{value:new fe},normalMatrix:{value:new Jt}}),this.matrix=new fe,this.matrixWorld=new fe,this.matrixAutoUpdate=je.DEFAULT_MATRIX_AUTO_UPDATE,this.matrixWorldAutoUpdate=je.DEFAULT_MATRIX_WORLD_AUTO_UPDATE,this.matrixWorldNeedsUpdate=!1,this.layers=new Qc,this.visible=!0,this.castShadow=!1,this.receiveShadow=!1,this.frustumCulled=!0,this.renderOrder=0,this.animations=[],this.userData={}}onBeforeShadow(){}onAfterShadow(){}onBeforeRender(){}onAfterRender(){}applyMatrix4(t){this.matrixAutoUpdate&&this.updateMatrix(),this.matrix.premultiply(t),this.matrix.decompose(this.position,this.quaternion,this.scale)}applyQuaternion(t){return this.quaternion.premultiply(t),this}setRotationFromAxisAngle(t,e){this.quaternion.setFromAxisAngle(t,e)}setRotationFromEuler(t){this.quaternion.setFromEuler(t,!0)}setRotationFromMatrix(t){this.quaternion.setFromRotationMatrix(t)}setRotationFromQuaternion(t){this.quaternion.copy(t)}rotateOnAxis(t,e){return Va.setFromAxisAngle(t,e),this.quaternion.multiply(Va),this}rotateOnWorldAxis(t,e){return Va.setFromAxisAngle(t,e),this.quaternion.premultiply(Va),this}rotateX(t){return this.rotateOnAxis(Zu,t)}rotateY(t){return this.rotateOnAxis(Ju,t)}rotateZ(t){return this.rotateOnAxis(Qu,t)}translateOnAxis(t,e){return Ku.copy(t).applyQuaternion(this.quaternion),this.position.add(Ku.multiplyScalar(e)),this}translateX(t){return this.translateOnAxis(Zu,t)}translateY(t){return this.translateOnAxis(Ju,t)}translateZ(t){return this.translateOnAxis(Qu,t)}localToWorld(t){return this.updateWorldMatrix(!0,!1),t.applyMatrix4(this.matrixWorld)}worldToLocal(t){return this.updateWorldMatrix(!0,!1),t.applyMatrix4(Si.copy(this.matrixWorld).invert())}lookAt(t,e,i){t.isVector3?Fr.copy(t):Fr.set(t,e,i);const a=this.parent;this.updateWorldMatrix(!0,!1),Gs.setFromMatrixPosition(this.matrixWorld),this.isCamera||this.isLight?Si.lookAt(Gs,Fr,this.up):Si.lookAt(Fr,Gs,this.up),this.quaternion.setFromRotationMatrix(Si),a&&(Si.extractRotation(a.matrixWorld),Va.setFromRotationMatrix(Si),this.quaternion.premultiply(Va.invert()))}add(t){if(arguments.length>1){for(let e=0;e<arguments.length;e++)this.add(arguments[e]);return this}return t===this?(console.error("THREE.Object3D.add: object can't be added as a child of itself.",t),this):(t&&t.isObject3D?(t.removeFromParent(),t.parent=this,this.children.push(t),t.dispatchEvent(td),Wa.child=t,this.dispatchEvent(Wa),Wa.child=null):console.error("THREE.Object3D.add: object not an instance of THREE.Object3D.",t),this)}remove(t){if(arguments.length>1){for(let i=0;i<arguments.length;i++)this.remove(arguments[i]);return this}const e=this.children.indexOf(t);return e!==-1&&(t.parent=null,this.children.splice(e,1),t.dispatchEvent(km),hl.child=t,this.dispatchEvent(hl),hl.child=null),this}removeFromParent(){const t=this.parent;return t!==null&&t.remove(this),this}clear(){return this.remove(...this.children)}attach(t){return this.updateWorldMatrix(!0,!1),Si.copy(this.matrixWorld).invert(),t.parent!==null&&(t.parent.updateWorldMatrix(!0,!1),Si.multiply(t.parent.matrixWorld)),t.applyMatrix4(Si),t.removeFromParent(),t.parent=this,this.children.push(t),t.updateWorldMatrix(!1,!0),t.dispatchEvent(td),Wa.child=t,this.dispatchEvent(Wa),Wa.child=null,this}getObjectById(t){return this.getObjectByProperty("id",t)}getObjectByName(t){return this.getObjectByProperty("name",t)}getObjectByProperty(t,e){if(this[t]===e)return this;for(let i=0,a=this.children.length;i<a;i++){const r=this.children[i].getObjectByProperty(t,e);if(r!==void 0)return r}}getObjectsByProperty(t,e,i=[]){this[t]===e&&i.push(this);const a=this.children;for(let s=0,r=a.length;s<r;s++)a[s].getObjectsByProperty(t,e,i);return i}getWorldPosition(t){return this.updateWorldMatrix(!0,!1),t.setFromMatrixPosition(this.matrixWorld)}getWorldQuaternion(t){return this.updateWorldMatrix(!0,!1),this.matrixWorld.decompose(Gs,t,Tm),t}getWorldScale(t){return this.updateWorldMatrix(!0,!1),this.matrixWorld.decompose(Gs,Am,t),t}getWorldDirection(t){this.updateWorldMatrix(!0,!1);const e=this.matrixWorld.elements;return t.set(e[8],e[9],e[10]).normalize()}raycast(){}traverse(t){t(this);const e=this.children;for(let i=0,a=e.length;i<a;i++)e[i].traverse(t)}traverseVisible(t){if(this.visible===!1)return;t(this);const e=this.children;for(let i=0,a=e.length;i<a;i++)e[i].traverseVisible(t)}traverseAncestors(t){const e=this.parent;e!==null&&(t(e),e.traverseAncestors(t))}updateMatrix(){this.matrix.compose(this.position,this.quaternion,this.scale),this.matrixWorldNeedsUpdate=!0}updateMatrixWorld(t){this.matrixAutoUpdate&&this.updateMatrix(),(this.matrixWorldNeedsUpdate||t)&&(this.matrixWorldAutoUpdate===!0&&(this.parent===null?this.matrixWorld.copy(this.matrix):this.matrixWorld.multiplyMatrices(this.parent.matrixWorld,this.matrix)),this.matrixWorldNeedsUpdate=!1,t=!0);const e=this.children;for(let i=0,a=e.length;i<a;i++)e[i].updateMatrixWorld(t)}updateWorldMatrix(t,e){const i=this.parent;if(t===!0&&i!==null&&i.updateWorldMatrix(!0,!1),this.matrixAutoUpdate&&this.updateMatrix(),this.matrixWorldAutoUpdate===!0&&(this.parent===null?this.matrixWorld.copy(this.matrix):this.matrixWorld.multiplyMatrices(this.parent.matrixWorld,this.matrix)),e===!0){const a=this.children;for(let s=0,r=a.length;s<r;s++)a[s].updateWorldMatrix(!1,!0)}}toJSON(t){const e=t===void 0||typeof t=="string",i={};e&&(t={geometries:{},materials:{},textures:{},images:{},shapes:{},skeletons:{},animations:{},nodes:{}},i.metadata={version:4.6,type:"Object",generator:"Object3D.toJSON"});const a={};a.uuid=this.uuid,a.type=this.type,this.name!==""&&(a.name=this.name),this.castShadow===!0&&(a.castShadow=!0),this.receiveShadow===!0&&(a.receiveShadow=!0),this.visible===!1&&(a.visible=!1),this.frustumCulled===!1&&(a.frustumCulled=!1),this.renderOrder!==0&&(a.renderOrder=this.renderOrder),Object.keys(this.userData).length>0&&(a.userData=this.userData),a.layers=this.layers.mask,a.matrix=this.matrix.toArray(),a.up=this.up.toArray(),this.matrixAutoUpdate===!1&&(a.matrixAutoUpdate=!1),this.isInstancedMesh&&(a.type="InstancedMesh",a.count=this.count,a.instanceMatrix=this.instanceMatrix.toJSON(),this.instanceColor!==null&&(a.instanceColor=this.instanceColor.toJSON())),this.isBatchedMesh&&(a.type="BatchedMesh",a.perObjectFrustumCulled=this.perObjectFrustumCulled,a.sortObjects=this.sortObjects,a.drawRanges=this._drawRanges,a.reservedRanges=this._reservedRanges,a.visibility=this._visibility,a.active=this._active,a.bounds=this._bounds.map(o=>({boxInitialized:o.boxInitialized,boxMin:o.box.min.toArray(),boxMax:o.box.max.toArray(),sphereInitialized:o.sphereInitialized,sphereRadius:o.sphere.radius,sphereCenter:o.sphere.center.toArray()})),a.maxInstanceCount=this._maxInstanceCount,a.maxVertexCount=this._maxVertexCount,a.maxIndexCount=this._maxIndexCount,a.geometryInitialized=this._geometryInitialized,a.geometryCount=this._geometryCount,a.matricesTexture=this._matricesTexture.toJSON(t),this._colorsTexture!==null&&(a.colorsTexture=this._colorsTexture.toJSON(t)),this.boundingSphere!==null&&(a.boundingSphere={center:a.boundingSphere.center.toArray(),radius:a.boundingSphere.radius}),this.boundingBox!==null&&(a.boundingBox={min:a.boundingBox.min.toArray(),max:a.boundingBox.max.toArray()}));function s(o,c){return o[c.uuid]===void 0&&(o[c.uuid]=c.toJSON(t)),c.uuid}if(this.isScene)this.background&&(this.background.isColor?a.background=this.background.toJSON():this.background.isTexture&&(a.background=this.background.toJSON(t).uuid)),this.environment&&this.environment.isTexture&&this.environment.isRenderTargetTexture!==!0&&(a.environment=this.environment.toJSON(t).uuid);else if(this.isMesh||this.isLine||this.isPoints){a.geometry=s(t.geometries,this.geometry);const o=this.geometry.parameters;if(o!==void 0&&o.shapes!==void 0){const c=o.shapes;if(Array.isArray(c))for(let u=0,l=c.length;u<l;u++){const d=c[u];s(t.shapes,d)}else s(t.shapes,c)}}if(this.isSkinnedMesh&&(a.bindMode=this.bindMode,a.bindMatrix=this.bindMatrix.toArray(),this.skeleton!==void 0&&(s(t.skeletons,this.skeleton),a.skeleton=this.skeleton.uuid)),this.material!==void 0)if(Array.isArray(this.material)){const o=[];for(let c=0,u=this.material.length;c<u;c++)o.push(s(t.materials,this.material[c]));a.material=o}else a.material=s(t.materials,this.material);if(this.children.length>0){a.children=[];for(let o=0;o<this.children.length;o++)a.children.push(this.children[o].toJSON(t).object)}if(this.animations.length>0){a.animations=[];for(let o=0;o<this.animations.length;o++){const c=this.animations[o];a.animations.push(s(t.animations,c))}}if(e){const o=r(t.geometries),c=r(t.materials),u=r(t.textures),l=r(t.images),d=r(t.shapes),m=r(t.skeletons),f=r(t.animations),g=r(t.nodes);o.length>0&&(i.geometries=o),c.length>0&&(i.materials=c),u.length>0&&(i.textures=u),l.length>0&&(i.images=l),d.length>0&&(i.shapes=d),m.length>0&&(i.skeletons=m),f.length>0&&(i.animations=f),g.length>0&&(i.nodes=g)}return i.object=a,i;function r(o){const c=[];for(const u in o){const l=o[u];delete l.metadata,c.push(l)}return c}}clone(t){return new this.constructor().copy(this,t)}copy(t,e=!0){if(this.name=t.name,this.up.copy(t.up),this.position.copy(t.position),this.rotation.order=t.rotation.order,this.quaternion.copy(t.quaternion),this.scale.copy(t.scale),this.matrix.copy(t.matrix),this.matrixWorld.copy(t.matrixWorld),this.matrixAutoUpdate=t.matrixAutoUpdate,this.matrixWorldAutoUpdate=t.matrixWorldAutoUpdate,this.matrixWorldNeedsUpdate=t.matrixWorldNeedsUpdate,this.layers.mask=t.layers.mask,this.visible=t.visible,this.castShadow=t.castShadow,this.receiveShadow=t.receiveShadow,this.frustumCulled=t.frustumCulled,this.renderOrder=t.renderOrder,this.animations=t.animations.slice(),this.userData=JSON.parse(JSON.stringify(t.userData)),e===!0)for(let i=0;i<t.children.length;i++){const a=t.children[i];this.add(a.clone())}return this}}je.DEFAULT_UP=new $(0,1,0);je.DEFAULT_MATRIX_AUTO_UPDATE=!0;je.DEFAULT_MATRIX_WORLD_AUTO_UPDATE=!0;const ti=new $,Ei=new $,fl=new $,wi=new $,qa=new $,Xa=new $,ed=new $,pl=new $,ml=new $,gl=new $,vl=new Ee,_l=new Ee,yl=new Ee;class ri{constructor(t=new $,e=new $,i=new $){this.a=t,this.b=e,this.c=i}static getNormal(t,e,i,a){a.subVectors(i,e),ti.subVectors(t,e),a.cross(ti);const s=a.lengthSq();return s>0?a.multiplyScalar(1/Math.sqrt(s)):a.set(0,0,0)}static getBarycoord(t,e,i,a,s){ti.subVectors(a,e),Ei.subVectors(i,e),fl.subVectors(t,e);const r=ti.dot(ti),o=ti.dot(Ei),c=ti.dot(fl),u=Ei.dot(Ei),l=Ei.dot(fl),d=r*u-o*o;if(d===0)return s.set(0,0,0),null;const m=1/d,f=(u*c-o*l)*m,g=(r*l-o*c)*m;return s.set(1-f-g,g,f)}static containsPoint(t,e,i,a){return this.getBarycoord(t,e,i,a,wi)===null?!1:wi.x>=0&&wi.y>=0&&wi.x+wi.y<=1}static getInterpolation(t,e,i,a,s,r,o,c){return this.getBarycoord(t,e,i,a,wi)===null?(c.x=0,c.y=0,"z"in c&&(c.z=0),"w"in c&&(c.w=0),null):(c.setScalar(0),c.addScaledVector(s,wi.x),c.addScaledVector(r,wi.y),c.addScaledVector(o,wi.z),c)}static getInterpolatedAttribute(t,e,i,a,s,r){return vl.setScalar(0),_l.setScalar(0),yl.setScalar(0),vl.fromBufferAttribute(t,e),_l.fromBufferAttribute(t,i),yl.fromBufferAttribute(t,a),r.setScalar(0),r.addScaledVector(vl,s.x),r.addScaledVector(_l,s.y),r.addScaledVector(yl,s.z),r}static isFrontFacing(t,e,i,a){return ti.subVectors(i,e),Ei.subVectors(t,e),ti.cross(Ei).dot(a)<0}set(t,e,i){return this.a.copy(t),this.b.copy(e),this.c.copy(i),this}setFromPointsAndIndices(t,e,i,a){return this.a.copy(t[e]),this.b.copy(t[i]),this.c.copy(t[a]),this}setFromAttributeAndIndices(t,e,i,a){return this.a.fromBufferAttribute(t,e),this.b.fromBufferAttribute(t,i),this.c.fromBufferAttribute(t,a),this}clone(){return new this.constructor().copy(this)}copy(t){return this.a.copy(t.a),this.b.copy(t.b),this.c.copy(t.c),this}getArea(){return ti.subVectors(this.c,this.b),Ei.subVectors(this.a,this.b),ti.cross(Ei).length()*.5}getMidpoint(t){return t.addVectors(this.a,this.b).add(this.c).multiplyScalar(1/3)}getNormal(t){return ri.getNormal(this.a,this.b,this.c,t)}getPlane(t){return t.setFromCoplanarPoints(this.a,this.b,this.c)}getBarycoord(t,e){return ri.getBarycoord(t,this.a,this.b,this.c,e)}getInterpolation(t,e,i,a,s){return ri.getInterpolation(t,this.a,this.b,this.c,e,i,a,s)}containsPoint(t){return ri.containsPoint(t,this.a,this.b,this.c)}isFrontFacing(t){return ri.isFrontFacing(this.a,this.b,this.c,t)}intersectsBox(t){return t.intersectsTriangle(this)}closestPointToPoint(t,e){const i=this.a,a=this.b,s=this.c;let r,o;qa.subVectors(a,i),Xa.subVectors(s,i),pl.subVectors(t,i);const c=qa.dot(pl),u=Xa.dot(pl);if(c<=0&&u<=0)return e.copy(i);ml.subVectors(t,a);const l=qa.dot(ml),d=Xa.dot(ml);if(l>=0&&d<=l)return e.copy(a);const m=c*d-l*u;if(m<=0&&c>=0&&l<=0)return r=c/(c-l),e.copy(i).addScaledVector(qa,r);gl.subVectors(t,s);const f=qa.dot(gl),g=Xa.dot(gl);if(g>=0&&f<=g)return e.copy(s);const _=f*u-c*g;if(_<=0&&u>=0&&g<=0)return o=u/(u-g),e.copy(i).addScaledVector(Xa,o);const v=l*g-f*d;if(v<=0&&d-l>=0&&f-g>=0)return ed.subVectors(s,a),o=(d-l)/(d-l+(f-g)),e.copy(a).addScaledVector(ed,o);const p=1/(v+_+m);return r=_*p,o=m*p,e.copy(i).addScaledVector(qa,r).addScaledVector(Xa,o)}equals(t){return t.a.equals(this.a)&&t.b.equals(this.b)&&t.c.equals(this.c)}}const qh={aliceblue:15792383,antiquewhite:16444375,aqua:65535,aquamarine:8388564,azure:15794175,beige:16119260,bisque:16770244,black:0,blanchedalmond:16772045,blue:255,blueviolet:9055202,brown:10824234,burlywood:14596231,cadetblue:6266528,chartreuse:8388352,chocolate:13789470,coral:16744272,cornflowerblue:6591981,cornsilk:16775388,crimson:14423100,cyan:65535,darkblue:139,darkcyan:35723,darkgoldenrod:12092939,darkgray:11119017,darkgreen:25600,darkgrey:11119017,darkkhaki:12433259,darkmagenta:9109643,darkolivegreen:5597999,darkorange:16747520,darkorchid:10040012,darkred:9109504,darksalmon:15308410,darkseagreen:9419919,darkslateblue:4734347,darkslategray:3100495,darkslategrey:3100495,darkturquoise:52945,darkviolet:9699539,deeppink:16716947,deepskyblue:49151,dimgray:6908265,dimgrey:6908265,dodgerblue:2003199,firebrick:11674146,floralwhite:16775920,forestgreen:2263842,fuchsia:16711935,gainsboro:14474460,ghostwhite:16316671,gold:16766720,goldenrod:14329120,gray:8421504,green:32768,greenyellow:11403055,grey:8421504,honeydew:15794160,hotpink:16738740,indianred:13458524,indigo:4915330,ivory:16777200,khaki:15787660,lavender:15132410,lavenderblush:16773365,lawngreen:8190976,lemonchiffon:16775885,lightblue:11393254,lightcoral:15761536,lightcyan:14745599,lightgoldenrodyellow:16448210,lightgray:13882323,lightgreen:9498256,lightgrey:13882323,lightpink:16758465,lightsalmon:16752762,lightseagreen:2142890,lightskyblue:8900346,lightslategray:7833753,lightslategrey:7833753,lightsteelblue:11584734,lightyellow:16777184,lime:65280,limegreen:3329330,linen:16445670,magenta:16711935,maroon:8388608,mediumaquamarine:6737322,mediumblue:205,mediumorchid:12211667,mediumpurple:9662683,mediumseagreen:3978097,mediumslateblue:8087790,mediumspringgreen:64154,mediumturquoise:4772300,mediumvioletred:13047173,midnightblue:1644912,mintcream:16121850,mistyrose:16770273,moccasin:16770229,navajowhite:16768685,navy:128,oldlace:16643558,olive:8421376,olivedrab:7048739,orange:16753920,orangered:16729344,orchid:14315734,palegoldenrod:15657130,palegreen:10025880,paleturquoise:11529966,palevioletred:14381203,papayawhip:16773077,peachpuff:16767673,peru:13468991,pink:16761035,plum:14524637,powderblue:11591910,purple:8388736,rebeccapurple:6697881,red:16711680,rosybrown:12357519,royalblue:4286945,saddlebrown:9127187,salmon:16416882,sandybrown:16032864,seagreen:3050327,seashell:16774638,sienna:10506797,silver:12632256,skyblue:8900331,slateblue:6970061,slategray:7372944,slategrey:7372944,snow:16775930,springgreen:65407,steelblue:4620980,tan:13808780,teal:32896,thistle:14204888,tomato:16737095,turquoise:4251856,violet:15631086,wheat:16113331,white:16777215,whitesmoke:16119285,yellow:16776960,yellowgreen:10145074},Bi={h:0,s:0,l:0},zr={h:0,s:0,l:0};function bl(n,t,e){return e<0&&(e+=1),e>1&&(e-=1),e<1/6?n+(t-n)*6*e:e<1/2?t:e<2/3?n+(t-n)*6*(2/3-e):n}class le{constructor(t,e,i){return this.isColor=!0,this.r=1,this.g=1,this.b=1,this.set(t,e,i)}set(t,e,i){if(e===void 0&&i===void 0){const a=t;a&&a.isColor?this.copy(a):typeof a=="number"?this.setHex(a):typeof a=="string"&&this.setStyle(a)}else this.setRGB(t,e,i);return this}setScalar(t){return this.r=t,this.g=t,this.b=t,this}setHex(t,e=Pn){return t=Math.floor(t),this.r=(t>>16&255)/255,this.g=(t>>8&255)/255,this.b=(t&255)/255,de.toWorkingColorSpace(this,e),this}setRGB(t,e,i,a=de.workingColorSpace){return this.r=t,this.g=e,this.b=i,de.toWorkingColorSpace(this,a),this}setHSL(t,e,i,a=de.workingColorSpace){if(t=dm(t,1),e=Qe(e,0,1),i=Qe(i,0,1),e===0)this.r=this.g=this.b=i;else{const s=i<=.5?i*(1+e):i+e-i*e,r=2*i-s;this.r=bl(r,s,t+1/3),this.g=bl(r,s,t),this.b=bl(r,s,t-1/3)}return de.toWorkingColorSpace(this,a),this}setStyle(t,e=Pn){function i(s){s!==void 0&&parseFloat(s)<1&&console.warn("THREE.Color: Alpha component of "+t+" will be ignored.")}let a;if(a=/^(\w+)\(([^\)]*)\)/.exec(t)){let s;const r=a[1],o=a[2];switch(r){case"rgb":case"rgba":if(s=/^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return i(s[4]),this.setRGB(Math.min(255,parseInt(s[1],10))/255,Math.min(255,parseInt(s[2],10))/255,Math.min(255,parseInt(s[3],10))/255,e);if(s=/^\s*(\d+)\%\s*,\s*(\d+)\%\s*,\s*(\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return i(s[4]),this.setRGB(Math.min(100,parseInt(s[1],10))/100,Math.min(100,parseInt(s[2],10))/100,Math.min(100,parseInt(s[3],10))/100,e);break;case"hsl":case"hsla":if(s=/^\s*(\d*\.?\d+)\s*,\s*(\d*\.?\d+)\%\s*,\s*(\d*\.?\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return i(s[4]),this.setHSL(parseFloat(s[1])/360,parseFloat(s[2])/100,parseFloat(s[3])/100,e);break;default:console.warn("THREE.Color: Unknown color model "+t)}}else if(a=/^\#([A-Fa-f\d]+)$/.exec(t)){const s=a[1],r=s.length;if(r===3)return this.setRGB(parseInt(s.charAt(0),16)/15,parseInt(s.charAt(1),16)/15,parseInt(s.charAt(2),16)/15,e);if(r===6)return this.setHex(parseInt(s,16),e);console.warn("THREE.Color: Invalid hex color "+t)}else if(t&&t.length>0)return this.setColorName(t,e);return this}setColorName(t,e=Pn){const i=qh[t.toLowerCase()];return i!==void 0?this.setHex(i,e):console.warn("THREE.Color: Unknown color "+t),this}clone(){return new this.constructor(this.r,this.g,this.b)}copy(t){return this.r=t.r,this.g=t.g,this.b=t.b,this}copySRGBToLinear(t){return this.r=Pi(t.r),this.g=Pi(t.g),this.b=Pi(t.b),this}copyLinearToSRGB(t){return this.r=os(t.r),this.g=os(t.g),this.b=os(t.b),this}convertSRGBToLinear(){return this.copySRGBToLinear(this),this}convertLinearToSRGB(){return this.copyLinearToSRGB(this),this}getHex(t=Pn){return de.fromWorkingColorSpace(un.copy(this),t),Math.round(Qe(un.r*255,0,255))*65536+Math.round(Qe(un.g*255,0,255))*256+Math.round(Qe(un.b*255,0,255))}getHexString(t=Pn){return("000000"+this.getHex(t).toString(16)).slice(-6)}getHSL(t,e=de.workingColorSpace){de.fromWorkingColorSpace(un.copy(this),e);const i=un.r,a=un.g,s=un.b,r=Math.max(i,a,s),o=Math.min(i,a,s);let c,u;const l=(o+r)/2;if(o===r)c=0,u=0;else{const d=r-o;switch(u=l<=.5?d/(r+o):d/(2-r-o),r){case i:c=(a-s)/d+(a<s?6:0);break;case a:c=(s-i)/d+2;break;case s:c=(i-a)/d+4;break}c/=6}return t.h=c,t.s=u,t.l=l,t}getRGB(t,e=de.workingColorSpace){return de.fromWorkingColorSpace(un.copy(this),e),t.r=un.r,t.g=un.g,t.b=un.b,t}getStyle(t=Pn){de.fromWorkingColorSpace(un.copy(this),t);const e=un.r,i=un.g,a=un.b;return t!==Pn?`color(${t} ${e.toFixed(3)} ${i.toFixed(3)} ${a.toFixed(3)})`:`rgb(${Math.round(e*255)},${Math.round(i*255)},${Math.round(a*255)})`}offsetHSL(t,e,i){return this.getHSL(Bi),this.setHSL(Bi.h+t,Bi.s+e,Bi.l+i)}add(t){return this.r+=t.r,this.g+=t.g,this.b+=t.b,this}addColors(t,e){return this.r=t.r+e.r,this.g=t.g+e.g,this.b=t.b+e.b,this}addScalar(t){return this.r+=t,this.g+=t,this.b+=t,this}sub(t){return this.r=Math.max(0,this.r-t.r),this.g=Math.max(0,this.g-t.g),this.b=Math.max(0,this.b-t.b),this}multiply(t){return this.r*=t.r,this.g*=t.g,this.b*=t.b,this}multiplyScalar(t){return this.r*=t,this.g*=t,this.b*=t,this}lerp(t,e){return this.r+=(t.r-this.r)*e,this.g+=(t.g-this.g)*e,this.b+=(t.b-this.b)*e,this}lerpColors(t,e,i){return this.r=t.r+(e.r-t.r)*i,this.g=t.g+(e.g-t.g)*i,this.b=t.b+(e.b-t.b)*i,this}lerpHSL(t,e){this.getHSL(Bi),t.getHSL(zr);const i=il(Bi.h,zr.h,e),a=il(Bi.s,zr.s,e),s=il(Bi.l,zr.l,e);return this.setHSL(i,a,s),this}setFromVector3(t){return this.r=t.x,this.g=t.y,this.b=t.z,this}applyMatrix3(t){const e=this.r,i=this.g,a=this.b,s=t.elements;return this.r=s[0]*e+s[3]*i+s[6]*a,this.g=s[1]*e+s[4]*i+s[7]*a,this.b=s[2]*e+s[5]*i+s[8]*a,this}equals(t){return t.r===this.r&&t.g===this.g&&t.b===this.b}fromArray(t,e=0){return this.r=t[e],this.g=t[e+1],this.b=t[e+2],this}toArray(t=[],e=0){return t[e]=this.r,t[e+1]=this.g,t[e+2]=this.b,t}fromBufferAttribute(t,e){return this.r=t.getX(e),this.g=t.getY(e),this.b=t.getZ(e),this}toJSON(){return this.getHex()}*[Symbol.iterator](){yield this.r,yield this.g,yield this.b}}const un=new le;le.NAMES=qh;let Rm=0;class Ps extends $a{static get type(){return"Material"}get type(){return this.constructor.type}set type(t){}constructor(){super(),this.isMaterial=!0,Object.defineProperty(this,"id",{value:Rm++}),this.uuid=gr(),this.name="",this.blending=ss,this.side=na,this.vertexColors=!1,this.opacity=1,this.transparent=!1,this.alphaHash=!1,this.blendSrc=jl,this.blendDst=Yl,this.blendEquation=_a,this.blendSrcAlpha=null,this.blendDstAlpha=null,this.blendEquationAlpha=null,this.blendColor=new le(0,0,0),this.blendAlpha=0,this.depthFunc=ms,this.depthTest=!0,this.depthWrite=!0,this.stencilWriteMask=255,this.stencilFunc=Nu,this.stencilRef=0,this.stencilFuncMask=255,this.stencilFail=Na,this.stencilZFail=Na,this.stencilZPass=Na,this.stencilWrite=!1,this.clippingPlanes=null,this.clipIntersection=!1,this.clipShadows=!1,this.shadowSide=null,this.colorWrite=!0,this.precision=null,this.polygonOffset=!1,this.polygonOffsetFactor=0,this.polygonOffsetUnits=0,this.dithering=!1,this.alphaToCoverage=!1,this.premultipliedAlpha=!1,this.forceSinglePass=!1,this.visible=!0,this.toneMapped=!0,this.userData={},this.version=0,this._alphaTest=0}get alphaTest(){return this._alphaTest}set alphaTest(t){this._alphaTest>0!=t>0&&this.version++,this._alphaTest=t}onBeforeRender(){}onBeforeCompile(){}customProgramCacheKey(){return this.onBeforeCompile.toString()}setValues(t){if(t!==void 0)for(const e in t){const i=t[e];if(i===void 0){console.warn(`THREE.Material: parameter '${e}' has value of undefined.`);continue}const a=this[e];if(a===void 0){console.warn(`THREE.Material: '${e}' is not a property of THREE.${this.type}.`);continue}a&&a.isColor?a.set(i):a&&a.isVector3&&i&&i.isVector3?a.copy(i):this[e]=i}}toJSON(t){const e=t===void 0||typeof t=="string";e&&(t={textures:{},images:{}});const i={metadata:{version:4.6,type:"Material",generator:"Material.toJSON"}};i.uuid=this.uuid,i.type=this.type,this.name!==""&&(i.name=this.name),this.color&&this.color.isColor&&(i.color=this.color.getHex()),this.roughness!==void 0&&(i.roughness=this.roughness),this.metalness!==void 0&&(i.metalness=this.metalness),this.sheen!==void 0&&(i.sheen=this.sheen),this.sheenColor&&this.sheenColor.isColor&&(i.sheenColor=this.sheenColor.getHex()),this.sheenRoughness!==void 0&&(i.sheenRoughness=this.sheenRoughness),this.emissive&&this.emissive.isColor&&(i.emissive=this.emissive.getHex()),this.emissiveIntensity!==void 0&&this.emissiveIntensity!==1&&(i.emissiveIntensity=this.emissiveIntensity),this.specular&&this.specular.isColor&&(i.specular=this.specular.getHex()),this.specularIntensity!==void 0&&(i.specularIntensity=this.specularIntensity),this.specularColor&&this.specularColor.isColor&&(i.specularColor=this.specularColor.getHex()),this.shininess!==void 0&&(i.shininess=this.shininess),this.clearcoat!==void 0&&(i.clearcoat=this.clearcoat),this.clearcoatRoughness!==void 0&&(i.clearcoatRoughness=this.clearcoatRoughness),this.clearcoatMap&&this.clearcoatMap.isTexture&&(i.clearcoatMap=this.clearcoatMap.toJSON(t).uuid),this.clearcoatRoughnessMap&&this.clearcoatRoughnessMap.isTexture&&(i.clearcoatRoughnessMap=this.clearcoatRoughnessMap.toJSON(t).uuid),this.clearcoatNormalMap&&this.clearcoatNormalMap.isTexture&&(i.clearcoatNormalMap=this.clearcoatNormalMap.toJSON(t).uuid,i.clearcoatNormalScale=this.clearcoatNormalScale.toArray()),this.dispersion!==void 0&&(i.dispersion=this.dispersion),this.iridescence!==void 0&&(i.iridescence=this.iridescence),this.iridescenceIOR!==void 0&&(i.iridescenceIOR=this.iridescenceIOR),this.iridescenceThicknessRange!==void 0&&(i.iridescenceThicknessRange=this.iridescenceThicknessRange),this.iridescenceMap&&this.iridescenceMap.isTexture&&(i.iridescenceMap=this.iridescenceMap.toJSON(t).uuid),this.iridescenceThicknessMap&&this.iridescenceThicknessMap.isTexture&&(i.iridescenceThicknessMap=this.iridescenceThicknessMap.toJSON(t).uuid),this.anisotropy!==void 0&&(i.anisotropy=this.anisotropy),this.anisotropyRotation!==void 0&&(i.anisotropyRotation=this.anisotropyRotation),this.anisotropyMap&&this.anisotropyMap.isTexture&&(i.anisotropyMap=this.anisotropyMap.toJSON(t).uuid),this.map&&this.map.isTexture&&(i.map=this.map.toJSON(t).uuid),this.matcap&&this.matcap.isTexture&&(i.matcap=this.matcap.toJSON(t).uuid),this.alphaMap&&this.alphaMap.isTexture&&(i.alphaMap=this.alphaMap.toJSON(t).uuid),this.lightMap&&this.lightMap.isTexture&&(i.lightMap=this.lightMap.toJSON(t).uuid,i.lightMapIntensity=this.lightMapIntensity),this.aoMap&&this.aoMap.isTexture&&(i.aoMap=this.aoMap.toJSON(t).uuid,i.aoMapIntensity=this.aoMapIntensity),this.bumpMap&&this.bumpMap.isTexture&&(i.bumpMap=this.bumpMap.toJSON(t).uuid,i.bumpScale=this.bumpScale),this.normalMap&&this.normalMap.isTexture&&(i.normalMap=this.normalMap.toJSON(t).uuid,i.normalMapType=this.normalMapType,i.normalScale=this.normalScale.toArray()),this.displacementMap&&this.displacementMap.isTexture&&(i.displacementMap=this.displacementMap.toJSON(t).uuid,i.displacementScale=this.displacementScale,i.displacementBias=this.displacementBias),this.roughnessMap&&this.roughnessMap.isTexture&&(i.roughnessMap=this.roughnessMap.toJSON(t).uuid),this.metalnessMap&&this.metalnessMap.isTexture&&(i.metalnessMap=this.metalnessMap.toJSON(t).uuid),this.emissiveMap&&this.emissiveMap.isTexture&&(i.emissiveMap=this.emissiveMap.toJSON(t).uuid),this.specularMap&&this.specularMap.isTexture&&(i.specularMap=this.specularMap.toJSON(t).uuid),this.specularIntensityMap&&this.specularIntensityMap.isTexture&&(i.specularIntensityMap=this.specularIntensityMap.toJSON(t).uuid),this.specularColorMap&&this.specularColorMap.isTexture&&(i.specularColorMap=this.specularColorMap.toJSON(t).uuid),this.envMap&&this.envMap.isTexture&&(i.envMap=this.envMap.toJSON(t).uuid,this.combine!==void 0&&(i.combine=this.combine)),this.envMapRotation!==void 0&&(i.envMapRotation=this.envMapRotation.toArray()),this.envMapIntensity!==void 0&&(i.envMapIntensity=this.envMapIntensity),this.reflectivity!==void 0&&(i.reflectivity=this.reflectivity),this.refractionRatio!==void 0&&(i.refractionRatio=this.refractionRatio),this.gradientMap&&this.gradientMap.isTexture&&(i.gradientMap=this.gradientMap.toJSON(t).uuid),this.transmission!==void 0&&(i.transmission=this.transmission),this.transmissionMap&&this.transmissionMap.isTexture&&(i.transmissionMap=this.transmissionMap.toJSON(t).uuid),this.thickness!==void 0&&(i.thickness=this.thickness),this.thicknessMap&&this.thicknessMap.isTexture&&(i.thicknessMap=this.thicknessMap.toJSON(t).uuid),this.attenuationDistance!==void 0&&this.attenuationDistance!==1/0&&(i.attenuationDistance=this.attenuationDistance),this.attenuationColor!==void 0&&(i.attenuationColor=this.attenuationColor.getHex()),this.size!==void 0&&(i.size=this.size),this.shadowSide!==null&&(i.shadowSide=this.shadowSide),this.sizeAttenuation!==void 0&&(i.sizeAttenuation=this.sizeAttenuation),this.blending!==ss&&(i.blending=this.blending),this.side!==na&&(i.side=this.side),this.vertexColors===!0&&(i.vertexColors=!0),this.opacity<1&&(i.opacity=this.opacity),this.transparent===!0&&(i.transparent=!0),this.blendSrc!==jl&&(i.blendSrc=this.blendSrc),this.blendDst!==Yl&&(i.blendDst=this.blendDst),this.blendEquation!==_a&&(i.blendEquation=this.blendEquation),this.blendSrcAlpha!==null&&(i.blendSrcAlpha=this.blendSrcAlpha),this.blendDstAlpha!==null&&(i.blendDstAlpha=this.blendDstAlpha),this.blendEquationAlpha!==null&&(i.blendEquationAlpha=this.blendEquationAlpha),this.blendColor&&this.blendColor.isColor&&(i.blendColor=this.blendColor.getHex()),this.blendAlpha!==0&&(i.blendAlpha=this.blendAlpha),this.depthFunc!==ms&&(i.depthFunc=this.depthFunc),this.depthTest===!1&&(i.depthTest=this.depthTest),this.depthWrite===!1&&(i.depthWrite=this.depthWrite),this.colorWrite===!1&&(i.colorWrite=this.colorWrite),this.stencilWriteMask!==255&&(i.stencilWriteMask=this.stencilWriteMask),this.stencilFunc!==Nu&&(i.stencilFunc=this.stencilFunc),this.stencilRef!==0&&(i.stencilRef=this.stencilRef),this.stencilFuncMask!==255&&(i.stencilFuncMask=this.stencilFuncMask),this.stencilFail!==Na&&(i.stencilFail=this.stencilFail),this.stencilZFail!==Na&&(i.stencilZFail=this.stencilZFail),this.stencilZPass!==Na&&(i.stencilZPass=this.stencilZPass),this.stencilWrite===!0&&(i.stencilWrite=this.stencilWrite),this.rotation!==void 0&&this.rotation!==0&&(i.rotation=this.rotation),this.polygonOffset===!0&&(i.polygonOffset=!0),this.polygonOffsetFactor!==0&&(i.polygonOffsetFactor=this.polygonOffsetFactor),this.polygonOffsetUnits!==0&&(i.polygonOffsetUnits=this.polygonOffsetUnits),this.linewidth!==void 0&&this.linewidth!==1&&(i.linewidth=this.linewidth),this.dashSize!==void 0&&(i.dashSize=this.dashSize),this.gapSize!==void 0&&(i.gapSize=this.gapSize),this.scale!==void 0&&(i.scale=this.scale),this.dithering===!0&&(i.dithering=!0),this.alphaTest>0&&(i.alphaTest=this.alphaTest),this.alphaHash===!0&&(i.alphaHash=!0),this.alphaToCoverage===!0&&(i.alphaToCoverage=!0),this.premultipliedAlpha===!0&&(i.premultipliedAlpha=!0),this.forceSinglePass===!0&&(i.forceSinglePass=!0),this.wireframe===!0&&(i.wireframe=!0),this.wireframeLinewidth>1&&(i.wireframeLinewidth=this.wireframeLinewidth),this.wireframeLinecap!=="round"&&(i.wireframeLinecap=this.wireframeLinecap),this.wireframeLinejoin!=="round"&&(i.wireframeLinejoin=this.wireframeLinejoin),this.flatShading===!0&&(i.flatShading=!0),this.visible===!1&&(i.visible=!1),this.toneMapped===!1&&(i.toneMapped=!1),this.fog===!1&&(i.fog=!1),Object.keys(this.userData).length>0&&(i.userData=this.userData);function a(s){const r=[];for(const o in s){const c=s[o];delete c.metadata,r.push(c)}return r}if(e){const s=a(t.textures),r=a(t.images);s.length>0&&(i.textures=s),r.length>0&&(i.images=r)}return i}clone(){return new this.constructor().copy(this)}copy(t){this.name=t.name,this.blending=t.blending,this.side=t.side,this.vertexColors=t.vertexColors,this.opacity=t.opacity,this.transparent=t.transparent,this.blendSrc=t.blendSrc,this.blendDst=t.blendDst,this.blendEquation=t.blendEquation,this.blendSrcAlpha=t.blendSrcAlpha,this.blendDstAlpha=t.blendDstAlpha,this.blendEquationAlpha=t.blendEquationAlpha,this.blendColor.copy(t.blendColor),this.blendAlpha=t.blendAlpha,this.depthFunc=t.depthFunc,this.depthTest=t.depthTest,this.depthWrite=t.depthWrite,this.stencilWriteMask=t.stencilWriteMask,this.stencilFunc=t.stencilFunc,this.stencilRef=t.stencilRef,this.stencilFuncMask=t.stencilFuncMask,this.stencilFail=t.stencilFail,this.stencilZFail=t.stencilZFail,this.stencilZPass=t.stencilZPass,this.stencilWrite=t.stencilWrite;const e=t.clippingPlanes;let i=null;if(e!==null){const a=e.length;i=new Array(a);for(let s=0;s!==a;++s)i[s]=e[s].clone()}return this.clippingPlanes=i,this.clipIntersection=t.clipIntersection,this.clipShadows=t.clipShadows,this.shadowSide=t.shadowSide,this.colorWrite=t.colorWrite,this.precision=t.precision,this.polygonOffset=t.polygonOffset,this.polygonOffsetFactor=t.polygonOffsetFactor,this.polygonOffsetUnits=t.polygonOffsetUnits,this.dithering=t.dithering,this.alphaTest=t.alphaTest,this.alphaHash=t.alphaHash,this.alphaToCoverage=t.alphaToCoverage,this.premultipliedAlpha=t.premultipliedAlpha,this.forceSinglePass=t.forceSinglePass,this.visible=t.visible,this.toneMapped=t.toneMapped,this.userData=JSON.parse(JSON.stringify(t.userData)),this}dispose(){this.dispatchEvent({type:"dispose"})}set needsUpdate(t){t===!0&&this.version++}onBuild(){console.warn("Material: onBuild() has been removed.")}}class _n extends Ps{static get type(){return"MeshBasicMaterial"}constructor(t){super(),this.isMeshBasicMaterial=!0,this.color=new le(16777215),this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.specularMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new _i,this.combine=Rh,this.reflectivity=1,this.refractionRatio=.98,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.fog=!0,this.setValues(t)}copy(t){return super.copy(t),this.color.copy(t.color),this.map=t.map,this.lightMap=t.lightMap,this.lightMapIntensity=t.lightMapIntensity,this.aoMap=t.aoMap,this.aoMapIntensity=t.aoMapIntensity,this.specularMap=t.specularMap,this.alphaMap=t.alphaMap,this.envMap=t.envMap,this.envMapRotation.copy(t.envMapRotation),this.combine=t.combine,this.reflectivity=t.reflectivity,this.refractionRatio=t.refractionRatio,this.wireframe=t.wireframe,this.wireframeLinewidth=t.wireframeLinewidth,this.wireframeLinecap=t.wireframeLinecap,this.wireframeLinejoin=t.wireframeLinejoin,this.fog=t.fog,this}}const Be=new $,Br=new yt;class Yn{constructor(t,e,i=!1){if(Array.isArray(t))throw new TypeError("THREE.BufferAttribute: array should be a Typed Array.");this.isBufferAttribute=!0,this.name="",this.array=t,this.itemSize=e,this.count=t!==void 0?t.length/e:0,this.normalized=i,this.usage=Fu,this.updateRanges=[],this.gpuType=pi,this.version=0}onUploadCallback(){}set needsUpdate(t){t===!0&&this.version++}setUsage(t){return this.usage=t,this}addUpdateRange(t,e){this.updateRanges.push({start:t,count:e})}clearUpdateRanges(){this.updateRanges.length=0}copy(t){return this.name=t.name,this.array=new t.array.constructor(t.array),this.itemSize=t.itemSize,this.count=t.count,this.normalized=t.normalized,this.usage=t.usage,this.gpuType=t.gpuType,this}copyAt(t,e,i){t*=this.itemSize,i*=e.itemSize;for(let a=0,s=this.itemSize;a<s;a++)this.array[t+a]=e.array[i+a];return this}copyArray(t){return this.array.set(t),this}applyMatrix3(t){if(this.itemSize===2)for(let e=0,i=this.count;e<i;e++)Br.fromBufferAttribute(this,e),Br.applyMatrix3(t),this.setXY(e,Br.x,Br.y);else if(this.itemSize===3)for(let e=0,i=this.count;e<i;e++)Be.fromBufferAttribute(this,e),Be.applyMatrix3(t),this.setXYZ(e,Be.x,Be.y,Be.z);return this}applyMatrix4(t){for(let e=0,i=this.count;e<i;e++)Be.fromBufferAttribute(this,e),Be.applyMatrix4(t),this.setXYZ(e,Be.x,Be.y,Be.z);return this}applyNormalMatrix(t){for(let e=0,i=this.count;e<i;e++)Be.fromBufferAttribute(this,e),Be.applyNormalMatrix(t),this.setXYZ(e,Be.x,Be.y,Be.z);return this}transformDirection(t){for(let e=0,i=this.count;e<i;e++)Be.fromBufferAttribute(this,e),Be.transformDirection(t),this.setXYZ(e,Be.x,Be.y,Be.z);return this}set(t,e=0){return this.array.set(t,e),this}getComponent(t,e){let i=this.array[t*this.itemSize+e];return this.normalized&&(i=zs(i,this.array)),i}setComponent(t,e,i){return this.normalized&&(i=kn(i,this.array)),this.array[t*this.itemSize+e]=i,this}getX(t){let e=this.array[t*this.itemSize];return this.normalized&&(e=zs(e,this.array)),e}setX(t,e){return this.normalized&&(e=kn(e,this.array)),this.array[t*this.itemSize]=e,this}getY(t){let e=this.array[t*this.itemSize+1];return this.normalized&&(e=zs(e,this.array)),e}setY(t,e){return this.normalized&&(e=kn(e,this.array)),this.array[t*this.itemSize+1]=e,this}getZ(t){let e=this.array[t*this.itemSize+2];return this.normalized&&(e=zs(e,this.array)),e}setZ(t,e){return this.normalized&&(e=kn(e,this.array)),this.array[t*this.itemSize+2]=e,this}getW(t){let e=this.array[t*this.itemSize+3];return this.normalized&&(e=zs(e,this.array)),e}setW(t,e){return this.normalized&&(e=kn(e,this.array)),this.array[t*this.itemSize+3]=e,this}setXY(t,e,i){return t*=this.itemSize,this.normalized&&(e=kn(e,this.array),i=kn(i,this.array)),this.array[t+0]=e,this.array[t+1]=i,this}setXYZ(t,e,i,a){return t*=this.itemSize,this.normalized&&(e=kn(e,this.array),i=kn(i,this.array),a=kn(a,this.array)),this.array[t+0]=e,this.array[t+1]=i,this.array[t+2]=a,this}setXYZW(t,e,i,a,s){return t*=this.itemSize,this.normalized&&(e=kn(e,this.array),i=kn(i,this.array),a=kn(a,this.array),s=kn(s,this.array)),this.array[t+0]=e,this.array[t+1]=i,this.array[t+2]=a,this.array[t+3]=s,this}onUpload(t){return this.onUploadCallback=t,this}clone(){return new this.constructor(this.array,this.itemSize).copy(this)}toJSON(){const t={itemSize:this.itemSize,type:this.array.constructor.name,array:Array.from(this.array),normalized:this.normalized};return this.name!==""&&(t.name=this.name),this.usage!==Fu&&(t.usage=this.usage),t}}class Xh extends Yn{constructor(t,e,i){super(new Uint16Array(t),e,i)}}class jh extends Yn{constructor(t,e,i){super(new Uint32Array(t),e,i)}}class Oe extends Yn{constructor(t,e,i){super(new Float32Array(t),e,i)}}let Cm=0;const Wn=new fe,xl=new je,ja=new $,Fn=new li,Vs=new li,Je=new $;class Vn extends $a{constructor(){super(),this.isBufferGeometry=!0,Object.defineProperty(this,"id",{value:Cm++}),this.uuid=gr(),this.name="",this.type="BufferGeometry",this.index=null,this.indirect=null,this.attributes={},this.morphAttributes={},this.morphTargetsRelative=!1,this.groups=[],this.boundingBox=null,this.boundingSphere=null,this.drawRange={start:0,count:1/0},this.userData={}}getIndex(){return this.index}setIndex(t){return Array.isArray(t)?this.index=new(Gh(t)?jh:Xh)(t,1):this.index=t,this}setIndirect(t){return this.indirect=t,this}getIndirect(){return this.indirect}getAttribute(t){return this.attributes[t]}setAttribute(t,e){return this.attributes[t]=e,this}deleteAttribute(t){return delete this.attributes[t],this}hasAttribute(t){return this.attributes[t]!==void 0}addGroup(t,e,i=0){this.groups.push({start:t,count:e,materialIndex:i})}clearGroups(){this.groups=[]}setDrawRange(t,e){this.drawRange.start=t,this.drawRange.count=e}applyMatrix4(t){const e=this.attributes.position;e!==void 0&&(e.applyMatrix4(t),e.needsUpdate=!0);const i=this.attributes.normal;if(i!==void 0){const s=new Jt().getNormalMatrix(t);i.applyNormalMatrix(s),i.needsUpdate=!0}const a=this.attributes.tangent;return a!==void 0&&(a.transformDirection(t),a.needsUpdate=!0),this.boundingBox!==null&&this.computeBoundingBox(),this.boundingSphere!==null&&this.computeBoundingSphere(),this}applyQuaternion(t){return Wn.makeRotationFromQuaternion(t),this.applyMatrix4(Wn),this}rotateX(t){return Wn.makeRotationX(t),this.applyMatrix4(Wn),this}rotateY(t){return Wn.makeRotationY(t),this.applyMatrix4(Wn),this}rotateZ(t){return Wn.makeRotationZ(t),this.applyMatrix4(Wn),this}translate(t,e,i){return Wn.makeTranslation(t,e,i),this.applyMatrix4(Wn),this}scale(t,e,i){return Wn.makeScale(t,e,i),this.applyMatrix4(Wn),this}lookAt(t){return xl.lookAt(t),xl.updateMatrix(),this.applyMatrix4(xl.matrix),this}center(){return this.computeBoundingBox(),this.boundingBox.getCenter(ja).negate(),this.translate(ja.x,ja.y,ja.z),this}setFromPoints(t){const e=this.getAttribute("position");if(e===void 0){const i=[];for(let a=0,s=t.length;a<s;a++){const r=t[a];i.push(r.x,r.y,r.z||0)}this.setAttribute("position",new Oe(i,3))}else{for(let i=0,a=e.count;i<a;i++){const s=t[i];e.setXYZ(i,s.x,s.y,s.z||0)}t.length>e.count&&console.warn("THREE.BufferGeometry: Buffer size too small for points data. Use .dispose() and create a new geometry."),e.needsUpdate=!0}return this}computeBoundingBox(){this.boundingBox===null&&(this.boundingBox=new li);const t=this.attributes.position,e=this.morphAttributes.position;if(t&&t.isGLBufferAttribute){console.error("THREE.BufferGeometry.computeBoundingBox(): GLBufferAttribute requires a manual bounding box.",this),this.boundingBox.set(new $(-1/0,-1/0,-1/0),new $(1/0,1/0,1/0));return}if(t!==void 0){if(this.boundingBox.setFromBufferAttribute(t),e)for(let i=0,a=e.length;i<a;i++){const s=e[i];Fn.setFromBufferAttribute(s),this.morphTargetsRelative?(Je.addVectors(this.boundingBox.min,Fn.min),this.boundingBox.expandByPoint(Je),Je.addVectors(this.boundingBox.max,Fn.max),this.boundingBox.expandByPoint(Je)):(this.boundingBox.expandByPoint(Fn.min),this.boundingBox.expandByPoint(Fn.max))}}else this.boundingBox.makeEmpty();(isNaN(this.boundingBox.min.x)||isNaN(this.boundingBox.min.y)||isNaN(this.boundingBox.min.z))&&console.error('THREE.BufferGeometry.computeBoundingBox(): Computed min/max have NaN values. The "position" attribute is likely to have NaN values.',this)}computeBoundingSphere(){this.boundingSphere===null&&(this.boundingSphere=new Cs);const t=this.attributes.position,e=this.morphAttributes.position;if(t&&t.isGLBufferAttribute){console.error("THREE.BufferGeometry.computeBoundingSphere(): GLBufferAttribute requires a manual bounding sphere.",this),this.boundingSphere.set(new $,1/0);return}if(t){const i=this.boundingSphere.center;if(Fn.setFromBufferAttribute(t),e)for(let s=0,r=e.length;s<r;s++){const o=e[s];Vs.setFromBufferAttribute(o),this.morphTargetsRelative?(Je.addVectors(Fn.min,Vs.min),Fn.expandByPoint(Je),Je.addVectors(Fn.max,Vs.max),Fn.expandByPoint(Je)):(Fn.expandByPoint(Vs.min),Fn.expandByPoint(Vs.max))}Fn.getCenter(i);let a=0;for(let s=0,r=t.count;s<r;s++)Je.fromBufferAttribute(t,s),a=Math.max(a,i.distanceToSquared(Je));if(e)for(let s=0,r=e.length;s<r;s++){const o=e[s],c=this.morphTargetsRelative;for(let u=0,l=o.count;u<l;u++)Je.fromBufferAttribute(o,u),c&&(ja.fromBufferAttribute(t,u),Je.add(ja)),a=Math.max(a,i.distanceToSquared(Je))}this.boundingSphere.radius=Math.sqrt(a),isNaN(this.boundingSphere.radius)&&console.error('THREE.BufferGeometry.computeBoundingSphere(): Computed radius is NaN. The "position" attribute is likely to have NaN values.',this)}}computeTangents(){const t=this.index,e=this.attributes;if(t===null||e.position===void 0||e.normal===void 0||e.uv===void 0){console.error("THREE.BufferGeometry: .computeTangents() failed. Missing required attributes (index, position, normal or uv)");return}const i=e.position,a=e.normal,s=e.uv;this.hasAttribute("tangent")===!1&&this.setAttribute("tangent",new Yn(new Float32Array(4*i.count),4));const r=this.getAttribute("tangent"),o=[],c=[];for(let D=0;D<i.count;D++)o[D]=new $,c[D]=new $;const u=new $,l=new $,d=new $,m=new yt,f=new yt,g=new yt,_=new $,v=new $;function p(D,k,E){u.fromBufferAttribute(i,D),l.fromBufferAttribute(i,k),d.fromBufferAttribute(i,E),m.fromBufferAttribute(s,D),f.fromBufferAttribute(s,k),g.fromBufferAttribute(s,E),l.sub(u),d.sub(u),f.sub(m),g.sub(m);const w=1/(f.x*g.y-g.x*f.y);isFinite(w)&&(_.copy(l).multiplyScalar(g.y).addScaledVector(d,-f.y).multiplyScalar(w),v.copy(d).multiplyScalar(f.x).addScaledVector(l,-g.x).multiplyScalar(w),o[D].add(_),o[k].add(_),o[E].add(_),c[D].add(v),c[k].add(v),c[E].add(v))}let T=this.groups;T.length===0&&(T=[{start:0,count:t.count}]);for(let D=0,k=T.length;D<k;++D){const E=T[D],w=E.start,z=E.count;for(let V=w,j=w+z;V<j;V+=3)p(t.getX(V+0),t.getX(V+1),t.getX(V+2))}const M=new $,b=new $,U=new $,R=new $;function L(D){U.fromBufferAttribute(a,D),R.copy(U);const k=o[D];M.copy(k),M.sub(U.multiplyScalar(U.dot(k))).normalize(),b.crossVectors(R,k);const w=b.dot(c[D])<0?-1:1;r.setXYZW(D,M.x,M.y,M.z,w)}for(let D=0,k=T.length;D<k;++D){const E=T[D],w=E.start,z=E.count;for(let V=w,j=w+z;V<j;V+=3)L(t.getX(V+0)),L(t.getX(V+1)),L(t.getX(V+2))}}computeVertexNormals(){const t=this.index,e=this.getAttribute("position");if(e!==void 0){let i=this.getAttribute("normal");if(i===void 0)i=new Yn(new Float32Array(e.count*3),3),this.setAttribute("normal",i);else for(let m=0,f=i.count;m<f;m++)i.setXYZ(m,0,0,0);const a=new $,s=new $,r=new $,o=new $,c=new $,u=new $,l=new $,d=new $;if(t)for(let m=0,f=t.count;m<f;m+=3){const g=t.getX(m+0),_=t.getX(m+1),v=t.getX(m+2);a.fromBufferAttribute(e,g),s.fromBufferAttribute(e,_),r.fromBufferAttribute(e,v),l.subVectors(r,s),d.subVectors(a,s),l.cross(d),o.fromBufferAttribute(i,g),c.fromBufferAttribute(i,_),u.fromBufferAttribute(i,v),o.add(l),c.add(l),u.add(l),i.setXYZ(g,o.x,o.y,o.z),i.setXYZ(_,c.x,c.y,c.z),i.setXYZ(v,u.x,u.y,u.z)}else for(let m=0,f=e.count;m<f;m+=3)a.fromBufferAttribute(e,m+0),s.fromBufferAttribute(e,m+1),r.fromBufferAttribute(e,m+2),l.subVectors(r,s),d.subVectors(a,s),l.cross(d),i.setXYZ(m+0,l.x,l.y,l.z),i.setXYZ(m+1,l.x,l.y,l.z),i.setXYZ(m+2,l.x,l.y,l.z);this.normalizeNormals(),i.needsUpdate=!0}}normalizeNormals(){const t=this.attributes.normal;for(let e=0,i=t.count;e<i;e++)Je.fromBufferAttribute(t,e),Je.normalize(),t.setXYZ(e,Je.x,Je.y,Je.z)}toNonIndexed(){function t(o,c){const u=o.array,l=o.itemSize,d=o.normalized,m=new u.constructor(c.length*l);let f=0,g=0;for(let _=0,v=c.length;_<v;_++){o.isInterleavedBufferAttribute?f=c[_]*o.data.stride+o.offset:f=c[_]*l;for(let p=0;p<l;p++)m[g++]=u[f++]}return new Yn(m,l,d)}if(this.index===null)return console.warn("THREE.BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed."),this;const e=new Vn,i=this.index.array,a=this.attributes;for(const o in a){const c=a[o],u=t(c,i);e.setAttribute(o,u)}const s=this.morphAttributes;for(const o in s){const c=[],u=s[o];for(let l=0,d=u.length;l<d;l++){const m=u[l],f=t(m,i);c.push(f)}e.morphAttributes[o]=c}e.morphTargetsRelative=this.morphTargetsRelative;const r=this.groups;for(let o=0,c=r.length;o<c;o++){const u=r[o];e.addGroup(u.start,u.count,u.materialIndex)}return e}toJSON(){const t={metadata:{version:4.6,type:"BufferGeometry",generator:"BufferGeometry.toJSON"}};if(t.uuid=this.uuid,t.type=this.type,this.name!==""&&(t.name=this.name),Object.keys(this.userData).length>0&&(t.userData=this.userData),this.parameters!==void 0){const c=this.parameters;for(const u in c)c[u]!==void 0&&(t[u]=c[u]);return t}t.data={attributes:{}};const e=this.index;e!==null&&(t.data.index={type:e.array.constructor.name,array:Array.prototype.slice.call(e.array)});const i=this.attributes;for(const c in i){const u=i[c];t.data.attributes[c]=u.toJSON(t.data)}const a={};let s=!1;for(const c in this.morphAttributes){const u=this.morphAttributes[c],l=[];for(let d=0,m=u.length;d<m;d++){const f=u[d];l.push(f.toJSON(t.data))}l.length>0&&(a[c]=l,s=!0)}s&&(t.data.morphAttributes=a,t.data.morphTargetsRelative=this.morphTargetsRelative);const r=this.groups;r.length>0&&(t.data.groups=JSON.parse(JSON.stringify(r)));const o=this.boundingSphere;return o!==null&&(t.data.boundingSphere={center:o.center.toArray(),radius:o.radius}),t}clone(){return new this.constructor().copy(this)}copy(t){this.index=null,this.attributes={},this.morphAttributes={},this.groups=[],this.boundingBox=null,this.boundingSphere=null;const e={};this.name=t.name;const i=t.index;i!==null&&this.setIndex(i.clone(e));const a=t.attributes;for(const u in a){const l=a[u];this.setAttribute(u,l.clone(e))}const s=t.morphAttributes;for(const u in s){const l=[],d=s[u];for(let m=0,f=d.length;m<f;m++)l.push(d[m].clone(e));this.morphAttributes[u]=l}this.morphTargetsRelative=t.morphTargetsRelative;const r=t.groups;for(let u=0,l=r.length;u<l;u++){const d=r[u];this.addGroup(d.start,d.count,d.materialIndex)}const o=t.boundingBox;o!==null&&(this.boundingBox=o.clone());const c=t.boundingSphere;return c!==null&&(this.boundingSphere=c.clone()),this.drawRange.start=t.drawRange.start,this.drawRange.count=t.drawRange.count,this.userData=t.userData,this}dispose(){this.dispatchEvent({type:"dispose"})}}const nd=new fe,la=new Uo,Hr=new Cs,id=new $,Gr=new $,Vr=new $,Wr=new $,Ml=new $,qr=new $,ad=new $,Xr=new $;class Ft extends je{constructor(t=new Vn,e=new _n){super(),this.isMesh=!0,this.type="Mesh",this.geometry=t,this.material=e,this.updateMorphTargets()}copy(t,e){return super.copy(t,e),t.morphTargetInfluences!==void 0&&(this.morphTargetInfluences=t.morphTargetInfluences.slice()),t.morphTargetDictionary!==void 0&&(this.morphTargetDictionary=Object.assign({},t.morphTargetDictionary)),this.material=Array.isArray(t.material)?t.material.slice():t.material,this.geometry=t.geometry,this}updateMorphTargets(){const e=this.geometry.morphAttributes,i=Object.keys(e);if(i.length>0){const a=e[i[0]];if(a!==void 0){this.morphTargetInfluences=[],this.morphTargetDictionary={};for(let s=0,r=a.length;s<r;s++){const o=a[s].name||String(s);this.morphTargetInfluences.push(0),this.morphTargetDictionary[o]=s}}}}getVertexPosition(t,e){const i=this.geometry,a=i.attributes.position,s=i.morphAttributes.position,r=i.morphTargetsRelative;e.fromBufferAttribute(a,t);const o=this.morphTargetInfluences;if(s&&o){qr.set(0,0,0);for(let c=0,u=s.length;c<u;c++){const l=o[c],d=s[c];l!==0&&(Ml.fromBufferAttribute(d,t),r?qr.addScaledVector(Ml,l):qr.addScaledVector(Ml.sub(e),l))}e.add(qr)}return e}raycast(t,e){const i=this.geometry,a=this.material,s=this.matrixWorld;a!==void 0&&(i.boundingSphere===null&&i.computeBoundingSphere(),Hr.copy(i.boundingSphere),Hr.applyMatrix4(s),la.copy(t.ray).recast(t.near),!(Hr.containsPoint(la.origin)===!1&&(la.intersectSphere(Hr,id)===null||la.origin.distanceToSquared(id)>(t.far-t.near)**2))&&(nd.copy(s).invert(),la.copy(t.ray).applyMatrix4(nd),!(i.boundingBox!==null&&la.intersectsBox(i.boundingBox)===!1)&&this._computeIntersections(t,e,la)))}_computeIntersections(t,e,i){let a;const s=this.geometry,r=this.material,o=s.index,c=s.attributes.position,u=s.attributes.uv,l=s.attributes.uv1,d=s.attributes.normal,m=s.groups,f=s.drawRange;if(o!==null)if(Array.isArray(r))for(let g=0,_=m.length;g<_;g++){const v=m[g],p=r[v.materialIndex],T=Math.max(v.start,f.start),M=Math.min(o.count,Math.min(v.start+v.count,f.start+f.count));for(let b=T,U=M;b<U;b+=3){const R=o.getX(b),L=o.getX(b+1),D=o.getX(b+2);a=jr(this,p,t,i,u,l,d,R,L,D),a&&(a.faceIndex=Math.floor(b/3),a.face.materialIndex=v.materialIndex,e.push(a))}}else{const g=Math.max(0,f.start),_=Math.min(o.count,f.start+f.count);for(let v=g,p=_;v<p;v+=3){const T=o.getX(v),M=o.getX(v+1),b=o.getX(v+2);a=jr(this,r,t,i,u,l,d,T,M,b),a&&(a.faceIndex=Math.floor(v/3),e.push(a))}}else if(c!==void 0)if(Array.isArray(r))for(let g=0,_=m.length;g<_;g++){const v=m[g],p=r[v.materialIndex],T=Math.max(v.start,f.start),M=Math.min(c.count,Math.min(v.start+v.count,f.start+f.count));for(let b=T,U=M;b<U;b+=3){const R=b,L=b+1,D=b+2;a=jr(this,p,t,i,u,l,d,R,L,D),a&&(a.faceIndex=Math.floor(b/3),a.face.materialIndex=v.materialIndex,e.push(a))}}else{const g=Math.max(0,f.start),_=Math.min(c.count,f.start+f.count);for(let v=g,p=_;v<p;v+=3){const T=v,M=v+1,b=v+2;a=jr(this,r,t,i,u,l,d,T,M,b),a&&(a.faceIndex=Math.floor(v/3),e.push(a))}}}}function Pm(n,t,e,i,a,s,r,o){let c;if(t.side===En?c=i.intersectTriangle(r,s,a,!0,o):c=i.intersectTriangle(a,s,r,t.side===na,o),c===null)return null;Xr.copy(o),Xr.applyMatrix4(n.matrixWorld);const u=e.ray.origin.distanceTo(Xr);return u<e.near||u>e.far?null:{distance:u,point:Xr.clone(),object:n}}function jr(n,t,e,i,a,s,r,o,c,u){n.getVertexPosition(o,Gr),n.getVertexPosition(c,Vr),n.getVertexPosition(u,Wr);const l=Pm(n,t,e,i,Gr,Vr,Wr,ad);if(l){const d=new $;ri.getBarycoord(ad,Gr,Vr,Wr,d),a&&(l.uv=ri.getInterpolatedAttribute(a,o,c,u,d,new yt)),s&&(l.uv1=ri.getInterpolatedAttribute(s,o,c,u,d,new yt)),r&&(l.normal=ri.getInterpolatedAttribute(r,o,c,u,d,new $),l.normal.dot(i.direction)>0&&l.normal.multiplyScalar(-1));const m={a:o,b:c,c:u,normal:new $,materialIndex:0};ri.getNormal(Gr,Vr,Wr,m.normal),l.face=m,l.barycoord=d}return l}class dn extends Vn{constructor(t=1,e=1,i=1,a=1,s=1,r=1){super(),this.type="BoxGeometry",this.parameters={width:t,height:e,depth:i,widthSegments:a,heightSegments:s,depthSegments:r};const o=this;a=Math.floor(a),s=Math.floor(s),r=Math.floor(r);const c=[],u=[],l=[],d=[];let m=0,f=0;g("z","y","x",-1,-1,i,e,t,r,s,0),g("z","y","x",1,-1,i,e,-t,r,s,1),g("x","z","y",1,1,t,i,e,a,r,2),g("x","z","y",1,-1,t,i,-e,a,r,3),g("x","y","z",1,-1,t,e,i,a,s,4),g("x","y","z",-1,-1,t,e,-i,a,s,5),this.setIndex(c),this.setAttribute("position",new Oe(u,3)),this.setAttribute("normal",new Oe(l,3)),this.setAttribute("uv",new Oe(d,2));function g(_,v,p,T,M,b,U,R,L,D,k){const E=b/L,w=U/D,z=b/2,V=U/2,j=R/2,Q=L+1,Y=D+1;let ut=0,B=0;const ft=new $;for(let Et=0;Et<Y;Et++){const Dt=Et*w-V;for(let Ht=0;Ht<Q;Ht++){const Zt=Ht*E-z;ft[_]=Zt*T,ft[v]=Dt*M,ft[p]=j,u.push(ft.x,ft.y,ft.z),ft[_]=0,ft[v]=0,ft[p]=R>0?1:-1,l.push(ft.x,ft.y,ft.z),d.push(Ht/L),d.push(1-Et/D),ut+=1}}for(let Et=0;Et<D;Et++)for(let Dt=0;Dt<L;Dt++){const Ht=m+Dt+Q*Et,Zt=m+Dt+Q*(Et+1),et=m+(Dt+1)+Q*(Et+1),dt=m+(Dt+1)+Q*Et;c.push(Ht,Zt,dt),c.push(Zt,et,dt),B+=6}o.addGroup(f,B,k),f+=B,m+=ut}}copy(t){return super.copy(t),this.parameters=Object.assign({},t.parameters),this}static fromJSON(t){return new dn(t.width,t.height,t.depth,t.widthSegments,t.heightSegments,t.depthSegments)}}function bs(n){const t={};for(const e in n){t[e]={};for(const i in n[e]){const a=n[e][i];a&&(a.isColor||a.isMatrix3||a.isMatrix4||a.isVector2||a.isVector3||a.isVector4||a.isTexture||a.isQuaternion)?a.isRenderTargetTexture?(console.warn("UniformsUtils: Textures of render targets cannot be cloned via cloneUniforms() or mergeUniforms()."),t[e][i]=null):t[e][i]=a.clone():Array.isArray(a)?t[e][i]=a.slice():t[e][i]=a}}return t}function vn(n){const t={};for(let e=0;e<n.length;e++){const i=bs(n[e]);for(const a in i)t[a]=i[a]}return t}function Lm(n){const t=[];for(let e=0;e<n.length;e++)t.push(n[e].clone());return t}function Yh(n){const t=n.getRenderTarget();return t===null?n.outputColorSpace:t.isXRRenderTarget===!0?t.texture.colorSpace:de.workingColorSpace}const Dm={clone:bs,merge:vn};var $m=`void main() {
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,Im=`void main() {
	gl_FragColor = vec4( 1.0, 0.0, 0.0, 1.0 );
}`;class ia extends Ps{static get type(){return"ShaderMaterial"}constructor(t){super(),this.isShaderMaterial=!0,this.defines={},this.uniforms={},this.uniformsGroups=[],this.vertexShader=$m,this.fragmentShader=Im,this.linewidth=1,this.wireframe=!1,this.wireframeLinewidth=1,this.fog=!1,this.lights=!1,this.clipping=!1,this.forceSinglePass=!0,this.extensions={clipCullDistance:!1,multiDraw:!1},this.defaultAttributeValues={color:[1,1,1],uv:[0,0],uv1:[0,0]},this.index0AttributeName=void 0,this.uniformsNeedUpdate=!1,this.glslVersion=null,t!==void 0&&this.setValues(t)}copy(t){return super.copy(t),this.fragmentShader=t.fragmentShader,this.vertexShader=t.vertexShader,this.uniforms=bs(t.uniforms),this.uniformsGroups=Lm(t.uniformsGroups),this.defines=Object.assign({},t.defines),this.wireframe=t.wireframe,this.wireframeLinewidth=t.wireframeLinewidth,this.fog=t.fog,this.lights=t.lights,this.clipping=t.clipping,this.extensions=Object.assign({},t.extensions),this.glslVersion=t.glslVersion,this}toJSON(t){const e=super.toJSON(t);e.glslVersion=this.glslVersion,e.uniforms={};for(const a in this.uniforms){const r=this.uniforms[a].value;r&&r.isTexture?e.uniforms[a]={type:"t",value:r.toJSON(t).uuid}:r&&r.isColor?e.uniforms[a]={type:"c",value:r.getHex()}:r&&r.isVector2?e.uniforms[a]={type:"v2",value:r.toArray()}:r&&r.isVector3?e.uniforms[a]={type:"v3",value:r.toArray()}:r&&r.isVector4?e.uniforms[a]={type:"v4",value:r.toArray()}:r&&r.isMatrix3?e.uniforms[a]={type:"m3",value:r.toArray()}:r&&r.isMatrix4?e.uniforms[a]={type:"m4",value:r.toArray()}:e.uniforms[a]={value:r}}Object.keys(this.defines).length>0&&(e.defines=this.defines),e.vertexShader=this.vertexShader,e.fragmentShader=this.fragmentShader,e.lights=this.lights,e.clipping=this.clipping;const i={};for(const a in this.extensions)this.extensions[a]===!0&&(i[a]=!0);return Object.keys(i).length>0&&(e.extensions=i),e}}class Kh extends je{constructor(){super(),this.isCamera=!0,this.type="Camera",this.matrixWorldInverse=new fe,this.projectionMatrix=new fe,this.projectionMatrixInverse=new fe,this.coordinateSystem=Ri}copy(t,e){return super.copy(t,e),this.matrixWorldInverse.copy(t.matrixWorldInverse),this.projectionMatrix.copy(t.projectionMatrix),this.projectionMatrixInverse.copy(t.projectionMatrixInverse),this.coordinateSystem=t.coordinateSystem,this}getWorldDirection(t){return super.getWorldDirection(t).negate()}updateMatrixWorld(t){super.updateMatrixWorld(t),this.matrixWorldInverse.copy(this.matrixWorld).invert()}updateWorldMatrix(t,e){super.updateWorldMatrix(t,e),this.matrixWorldInverse.copy(this.matrixWorld).invert()}clone(){return new this.constructor().copy(this)}}const Hi=new $,sd=new yt,rd=new yt;class zn extends Kh{constructor(t=50,e=1,i=.1,a=2e3){super(),this.isPerspectiveCamera=!0,this.type="PerspectiveCamera",this.fov=t,this.zoom=1,this.near=i,this.far=a,this.focus=10,this.aspect=e,this.view=null,this.filmGauge=35,this.filmOffset=0,this.updateProjectionMatrix()}copy(t,e){return super.copy(t,e),this.fov=t.fov,this.zoom=t.zoom,this.near=t.near,this.far=t.far,this.focus=t.focus,this.aspect=t.aspect,this.view=t.view===null?null:Object.assign({},t.view),this.filmGauge=t.filmGauge,this.filmOffset=t.filmOffset,this}setFocalLength(t){const e=.5*this.getFilmHeight()/t;this.fov=Lc*2*Math.atan(e),this.updateProjectionMatrix()}getFocalLength(){const t=Math.tan(po*.5*this.fov);return .5*this.getFilmHeight()/t}getEffectiveFOV(){return Lc*2*Math.atan(Math.tan(po*.5*this.fov)/this.zoom)}getFilmWidth(){return this.filmGauge*Math.min(this.aspect,1)}getFilmHeight(){return this.filmGauge/Math.max(this.aspect,1)}getViewBounds(t,e,i){Hi.set(-1,-1,.5).applyMatrix4(this.projectionMatrixInverse),e.set(Hi.x,Hi.y).multiplyScalar(-t/Hi.z),Hi.set(1,1,.5).applyMatrix4(this.projectionMatrixInverse),i.set(Hi.x,Hi.y).multiplyScalar(-t/Hi.z)}getViewSize(t,e){return this.getViewBounds(t,sd,rd),e.subVectors(rd,sd)}setViewOffset(t,e,i,a,s,r){this.aspect=t/e,this.view===null&&(this.view={enabled:!0,fullWidth:1,fullHeight:1,offsetX:0,offsetY:0,width:1,height:1}),this.view.enabled=!0,this.view.fullWidth=t,this.view.fullHeight=e,this.view.offsetX=i,this.view.offsetY=a,this.view.width=s,this.view.height=r,this.updateProjectionMatrix()}clearViewOffset(){this.view!==null&&(this.view.enabled=!1),this.updateProjectionMatrix()}updateProjectionMatrix(){const t=this.near;let e=t*Math.tan(po*.5*this.fov)/this.zoom,i=2*e,a=this.aspect*i,s=-.5*a;const r=this.view;if(this.view!==null&&this.view.enabled){const c=r.fullWidth,u=r.fullHeight;s+=r.offsetX*a/c,e-=r.offsetY*i/u,a*=r.width/c,i*=r.height/u}const o=this.filmOffset;o!==0&&(s+=t*o/this.getFilmWidth()),this.projectionMatrix.makePerspective(s,s+a,e,e-i,t,this.far,this.coordinateSystem),this.projectionMatrixInverse.copy(this.projectionMatrix).invert()}toJSON(t){const e=super.toJSON(t);return e.object.fov=this.fov,e.object.zoom=this.zoom,e.object.near=this.near,e.object.far=this.far,e.object.focus=this.focus,e.object.aspect=this.aspect,this.view!==null&&(e.object.view=Object.assign({},this.view)),e.object.filmGauge=this.filmGauge,e.object.filmOffset=this.filmOffset,e}}const Ya=-90,Ka=1;class Um extends je{constructor(t,e,i){super(),this.type="CubeCamera",this.renderTarget=i,this.coordinateSystem=null,this.activeMipmapLevel=0;const a=new zn(Ya,Ka,t,e);a.layers=this.layers,this.add(a);const s=new zn(Ya,Ka,t,e);s.layers=this.layers,this.add(s);const r=new zn(Ya,Ka,t,e);r.layers=this.layers,this.add(r);const o=new zn(Ya,Ka,t,e);o.layers=this.layers,this.add(o);const c=new zn(Ya,Ka,t,e);c.layers=this.layers,this.add(c);const u=new zn(Ya,Ka,t,e);u.layers=this.layers,this.add(u)}updateCoordinateSystem(){const t=this.coordinateSystem,e=this.children.concat(),[i,a,s,r,o,c]=e;for(const u of e)this.remove(u);if(t===Ri)i.up.set(0,1,0),i.lookAt(1,0,0),a.up.set(0,1,0),a.lookAt(-1,0,0),s.up.set(0,0,-1),s.lookAt(0,1,0),r.up.set(0,0,1),r.lookAt(0,-1,0),o.up.set(0,1,0),o.lookAt(0,0,1),c.up.set(0,1,0),c.lookAt(0,0,-1);else if(t===Mo)i.up.set(0,-1,0),i.lookAt(-1,0,0),a.up.set(0,-1,0),a.lookAt(1,0,0),s.up.set(0,0,1),s.lookAt(0,1,0),r.up.set(0,0,-1),r.lookAt(0,-1,0),o.up.set(0,-1,0),o.lookAt(0,0,1),c.up.set(0,-1,0),c.lookAt(0,0,-1);else throw new Error("THREE.CubeCamera.updateCoordinateSystem(): Invalid coordinate system: "+t);for(const u of e)this.add(u),u.updateMatrixWorld()}update(t,e){this.parent===null&&this.updateMatrixWorld();const{renderTarget:i,activeMipmapLevel:a}=this;this.coordinateSystem!==t.coordinateSystem&&(this.coordinateSystem=t.coordinateSystem,this.updateCoordinateSystem());const[s,r,o,c,u,l]=this.children,d=t.getRenderTarget(),m=t.getActiveCubeFace(),f=t.getActiveMipmapLevel(),g=t.xr.enabled;t.xr.enabled=!1;const _=i.texture.generateMipmaps;i.texture.generateMipmaps=!1,t.setRenderTarget(i,0,a),t.render(e,s),t.setRenderTarget(i,1,a),t.render(e,r),t.setRenderTarget(i,2,a),t.render(e,o),t.setRenderTarget(i,3,a),t.render(e,c),t.setRenderTarget(i,4,a),t.render(e,u),i.texture.generateMipmaps=_,t.setRenderTarget(i,5,a),t.render(e,l),t.setRenderTarget(d,m,f),t.xr.enabled=g,i.texture.needsPMREMUpdate=!0}}class Zh extends mn{constructor(t,e,i,a,s,r,o,c,u,l){t=t!==void 0?t:[],e=e!==void 0?e:gs,super(t,e,i,a,s,r,o,c,u,l),this.isCubeTexture=!0,this.flipY=!1}get images(){return this.image}set images(t){this.image=t}}class Om extends Pa{constructor(t=1,e={}){super(t,t,e),this.isWebGLCubeRenderTarget=!0;const i={width:t,height:t,depth:1},a=[i,i,i,i,i,i];this.texture=new Zh(a,e.mapping,e.wrapS,e.wrapT,e.magFilter,e.minFilter,e.format,e.type,e.anisotropy,e.colorSpace),this.texture.isRenderTargetTexture=!0,this.texture.generateMipmaps=e.generateMipmaps!==void 0?e.generateMipmaps:!1,this.texture.minFilter=e.minFilter!==void 0?e.minFilter:fi}fromEquirectangularTexture(t,e){this.texture.type=e.type,this.texture.colorSpace=e.colorSpace,this.texture.generateMipmaps=e.generateMipmaps,this.texture.minFilter=e.minFilter,this.texture.magFilter=e.magFilter;const i={uniforms:{tEquirect:{value:null}},vertexShader:`

				varying vec3 vWorldDirection;

				vec3 transformDirection( in vec3 dir, in mat4 matrix ) {

					return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );

				}

				void main() {

					vWorldDirection = transformDirection( position, modelMatrix );

					#include <begin_vertex>
					#include <project_vertex>

				}
			`,fragmentShader:`

				uniform sampler2D tEquirect;

				varying vec3 vWorldDirection;

				#include <common>

				void main() {

					vec3 direction = normalize( vWorldDirection );

					vec2 sampleUV = equirectUv( direction );

					gl_FragColor = texture2D( tEquirect, sampleUV );

				}
			`},a=new dn(5,5,5),s=new ia({name:"CubemapFromEquirect",uniforms:bs(i.uniforms),vertexShader:i.vertexShader,fragmentShader:i.fragmentShader,side:En,blending:Yi});s.uniforms.tEquirect.value=e;const r=new Ft(a,s),o=e.minFilter;return e.minFilter===Ma&&(e.minFilter=fi),new Um(1,10,this).update(t,r),e.minFilter=o,r.geometry.dispose(),r.material.dispose(),this}clear(t,e,i,a){const s=t.getRenderTarget();for(let r=0;r<6;r++)t.setRenderTarget(this,r),t.clear(e,i,a);t.setRenderTarget(s)}}const Sl=new $,Nm=new $,Fm=new Jt;class Vi{constructor(t=new $(1,0,0),e=0){this.isPlane=!0,this.normal=t,this.constant=e}set(t,e){return this.normal.copy(t),this.constant=e,this}setComponents(t,e,i,a){return this.normal.set(t,e,i),this.constant=a,this}setFromNormalAndCoplanarPoint(t,e){return this.normal.copy(t),this.constant=-e.dot(this.normal),this}setFromCoplanarPoints(t,e,i){const a=Sl.subVectors(i,e).cross(Nm.subVectors(t,e)).normalize();return this.setFromNormalAndCoplanarPoint(a,t),this}copy(t){return this.normal.copy(t.normal),this.constant=t.constant,this}normalize(){const t=1/this.normal.length();return this.normal.multiplyScalar(t),this.constant*=t,this}negate(){return this.constant*=-1,this.normal.negate(),this}distanceToPoint(t){return this.normal.dot(t)+this.constant}distanceToSphere(t){return this.distanceToPoint(t.center)-t.radius}projectPoint(t,e){return e.copy(t).addScaledVector(this.normal,-this.distanceToPoint(t))}intersectLine(t,e){const i=t.delta(Sl),a=this.normal.dot(i);if(a===0)return this.distanceToPoint(t.start)===0?e.copy(t.start):null;const s=-(t.start.dot(this.normal)+this.constant)/a;return s<0||s>1?null:e.copy(t.start).addScaledVector(i,s)}intersectsLine(t){const e=this.distanceToPoint(t.start),i=this.distanceToPoint(t.end);return e<0&&i>0||i<0&&e>0}intersectsBox(t){return t.intersectsPlane(this)}intersectsSphere(t){return t.intersectsPlane(this)}coplanarPoint(t){return t.copy(this.normal).multiplyScalar(-this.constant)}applyMatrix4(t,e){const i=e||Fm.getNormalMatrix(t),a=this.coplanarPoint(Sl).applyMatrix4(t),s=this.normal.applyMatrix3(i).normalize();return this.constant=-a.dot(s),this}translate(t){return this.constant-=t.dot(this.normal),this}equals(t){return t.normal.equals(this.normal)&&t.constant===this.constant}clone(){return new this.constructor().copy(this)}}const ca=new Cs,Yr=new $;class tu{constructor(t=new Vi,e=new Vi,i=new Vi,a=new Vi,s=new Vi,r=new Vi){this.planes=[t,e,i,a,s,r]}set(t,e,i,a,s,r){const o=this.planes;return o[0].copy(t),o[1].copy(e),o[2].copy(i),o[3].copy(a),o[4].copy(s),o[5].copy(r),this}copy(t){const e=this.planes;for(let i=0;i<6;i++)e[i].copy(t.planes[i]);return this}setFromProjectionMatrix(t,e=Ri){const i=this.planes,a=t.elements,s=a[0],r=a[1],o=a[2],c=a[3],u=a[4],l=a[5],d=a[6],m=a[7],f=a[8],g=a[9],_=a[10],v=a[11],p=a[12],T=a[13],M=a[14],b=a[15];if(i[0].setComponents(c-s,m-u,v-f,b-p).normalize(),i[1].setComponents(c+s,m+u,v+f,b+p).normalize(),i[2].setComponents(c+r,m+l,v+g,b+T).normalize(),i[3].setComponents(c-r,m-l,v-g,b-T).normalize(),i[4].setComponents(c-o,m-d,v-_,b-M).normalize(),e===Ri)i[5].setComponents(c+o,m+d,v+_,b+M).normalize();else if(e===Mo)i[5].setComponents(o,d,_,M).normalize();else throw new Error("THREE.Frustum.setFromProjectionMatrix(): Invalid coordinate system: "+e);return this}intersectsObject(t){if(t.boundingSphere!==void 0)t.boundingSphere===null&&t.computeBoundingSphere(),ca.copy(t.boundingSphere).applyMatrix4(t.matrixWorld);else{const e=t.geometry;e.boundingSphere===null&&e.computeBoundingSphere(),ca.copy(e.boundingSphere).applyMatrix4(t.matrixWorld)}return this.intersectsSphere(ca)}intersectsSprite(t){return ca.center.set(0,0,0),ca.radius=.7071067811865476,ca.applyMatrix4(t.matrixWorld),this.intersectsSphere(ca)}intersectsSphere(t){const e=this.planes,i=t.center,a=-t.radius;for(let s=0;s<6;s++)if(e[s].distanceToPoint(i)<a)return!1;return!0}intersectsBox(t){const e=this.planes;for(let i=0;i<6;i++){const a=e[i];if(Yr.x=a.normal.x>0?t.max.x:t.min.x,Yr.y=a.normal.y>0?t.max.y:t.min.y,Yr.z=a.normal.z>0?t.max.z:t.min.z,a.distanceToPoint(Yr)<0)return!1}return!0}containsPoint(t){const e=this.planes;for(let i=0;i<6;i++)if(e[i].distanceToPoint(t)<0)return!1;return!0}clone(){return new this.constructor().copy(this)}}function Jh(){let n=null,t=!1,e=null,i=null;function a(s,r){e(s,r),i=n.requestAnimationFrame(a)}return{start:function(){t!==!0&&e!==null&&(i=n.requestAnimationFrame(a),t=!0)},stop:function(){n.cancelAnimationFrame(i),t=!1},setAnimationLoop:function(s){e=s},setContext:function(s){n=s}}}function zm(n){const t=new WeakMap;function e(o,c){const u=o.array,l=o.usage,d=u.byteLength,m=n.createBuffer();n.bindBuffer(c,m),n.bufferData(c,u,l),o.onUploadCallback();let f;if(u instanceof Float32Array)f=n.FLOAT;else if(u instanceof Uint16Array)o.isFloat16BufferAttribute?f=n.HALF_FLOAT:f=n.UNSIGNED_SHORT;else if(u instanceof Int16Array)f=n.SHORT;else if(u instanceof Uint32Array)f=n.UNSIGNED_INT;else if(u instanceof Int32Array)f=n.INT;else if(u instanceof Int8Array)f=n.BYTE;else if(u instanceof Uint8Array)f=n.UNSIGNED_BYTE;else if(u instanceof Uint8ClampedArray)f=n.UNSIGNED_BYTE;else throw new Error("THREE.WebGLAttributes: Unsupported buffer data format: "+u);return{buffer:m,type:f,bytesPerElement:u.BYTES_PER_ELEMENT,version:o.version,size:d}}function i(o,c,u){const l=c.array,d=c.updateRanges;if(n.bindBuffer(u,o),d.length===0)n.bufferSubData(u,0,l);else{d.sort((f,g)=>f.start-g.start);let m=0;for(let f=1;f<d.length;f++){const g=d[m],_=d[f];_.start<=g.start+g.count+1?g.count=Math.max(g.count,_.start+_.count-g.start):(++m,d[m]=_)}d.length=m+1;for(let f=0,g=d.length;f<g;f++){const _=d[f];n.bufferSubData(u,_.start*l.BYTES_PER_ELEMENT,l,_.start,_.count)}c.clearUpdateRanges()}c.onUploadCallback()}function a(o){return o.isInterleavedBufferAttribute&&(o=o.data),t.get(o)}function s(o){o.isInterleavedBufferAttribute&&(o=o.data);const c=t.get(o);c&&(n.deleteBuffer(c.buffer),t.delete(o))}function r(o,c){if(o.isInterleavedBufferAttribute&&(o=o.data),o.isGLBufferAttribute){const l=t.get(o);(!l||l.version<o.version)&&t.set(o,{buffer:o.buffer,type:o.type,bytesPerElement:o.elementSize,version:o.version});return}const u=t.get(o);if(u===void 0)t.set(o,e(o,c));else if(u.version<o.version){if(u.size!==o.array.byteLength)throw new Error("THREE.WebGLAttributes: The size of the buffer attribute's array buffer does not match the original size. Resizing buffer attributes is not supported.");i(u.buffer,o,c),u.version=o.version}}return{get:a,remove:s,update:r}}class Ta extends Vn{constructor(t=1,e=1,i=1,a=1){super(),this.type="PlaneGeometry",this.parameters={width:t,height:e,widthSegments:i,heightSegments:a};const s=t/2,r=e/2,o=Math.floor(i),c=Math.floor(a),u=o+1,l=c+1,d=t/o,m=e/c,f=[],g=[],_=[],v=[];for(let p=0;p<l;p++){const T=p*m-r;for(let M=0;M<u;M++){const b=M*d-s;g.push(b,-T,0),_.push(0,0,1),v.push(M/o),v.push(1-p/c)}}for(let p=0;p<c;p++)for(let T=0;T<o;T++){const M=T+u*p,b=T+u*(p+1),U=T+1+u*(p+1),R=T+1+u*p;f.push(M,b,R),f.push(b,U,R)}this.setIndex(f),this.setAttribute("position",new Oe(g,3)),this.setAttribute("normal",new Oe(_,3)),this.setAttribute("uv",new Oe(v,2))}copy(t){return super.copy(t),this.parameters=Object.assign({},t.parameters),this}static fromJSON(t){return new Ta(t.width,t.height,t.widthSegments,t.heightSegments)}}var Bm=`#ifdef USE_ALPHAHASH
	if ( diffuseColor.a < getAlphaHashThreshold( vPosition ) ) discard;
#endif`,Hm=`#ifdef USE_ALPHAHASH
	const float ALPHA_HASH_SCALE = 0.05;
	float hash2D( vec2 value ) {
		return fract( 1.0e4 * sin( 17.0 * value.x + 0.1 * value.y ) * ( 0.1 + abs( sin( 13.0 * value.y + value.x ) ) ) );
	}
	float hash3D( vec3 value ) {
		return hash2D( vec2( hash2D( value.xy ), value.z ) );
	}
	float getAlphaHashThreshold( vec3 position ) {
		float maxDeriv = max(
			length( dFdx( position.xyz ) ),
			length( dFdy( position.xyz ) )
		);
		float pixScale = 1.0 / ( ALPHA_HASH_SCALE * maxDeriv );
		vec2 pixScales = vec2(
			exp2( floor( log2( pixScale ) ) ),
			exp2( ceil( log2( pixScale ) ) )
		);
		vec2 alpha = vec2(
			hash3D( floor( pixScales.x * position.xyz ) ),
			hash3D( floor( pixScales.y * position.xyz ) )
		);
		float lerpFactor = fract( log2( pixScale ) );
		float x = ( 1.0 - lerpFactor ) * alpha.x + lerpFactor * alpha.y;
		float a = min( lerpFactor, 1.0 - lerpFactor );
		vec3 cases = vec3(
			x * x / ( 2.0 * a * ( 1.0 - a ) ),
			( x - 0.5 * a ) / ( 1.0 - a ),
			1.0 - ( ( 1.0 - x ) * ( 1.0 - x ) / ( 2.0 * a * ( 1.0 - a ) ) )
		);
		float threshold = ( x < ( 1.0 - a ) )
			? ( ( x < a ) ? cases.x : cases.y )
			: cases.z;
		return clamp( threshold , 1.0e-6, 1.0 );
	}
#endif`,Gm=`#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).g;
#endif`,Vm=`#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`,Wm=`#ifdef USE_ALPHATEST
	#ifdef ALPHA_TO_COVERAGE
	diffuseColor.a = smoothstep( alphaTest, alphaTest + fwidth( diffuseColor.a ), diffuseColor.a );
	if ( diffuseColor.a == 0.0 ) discard;
	#else
	if ( diffuseColor.a < alphaTest ) discard;
	#endif
#endif`,qm=`#ifdef USE_ALPHATEST
	uniform float alphaTest;
#endif`,Xm=`#ifdef USE_AOMAP
	float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;
	reflectedLight.indirectDiffuse *= ambientOcclusion;
	#if defined( USE_CLEARCOAT ) 
		clearcoatSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( USE_SHEEN ) 
		sheenSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( USE_ENVMAP ) && defined( STANDARD )
		float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
		reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNV, ambientOcclusion, material.roughness );
	#endif
#endif`,jm=`#ifdef USE_AOMAP
	uniform sampler2D aoMap;
	uniform float aoMapIntensity;
#endif`,Ym=`#ifdef USE_BATCHING
	#if ! defined( GL_ANGLE_multi_draw )
	#define gl_DrawID _gl_DrawID
	uniform int _gl_DrawID;
	#endif
	uniform highp sampler2D batchingTexture;
	uniform highp usampler2D batchingIdTexture;
	mat4 getBatchingMatrix( const in float i ) {
		int size = textureSize( batchingTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( batchingTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( batchingTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( batchingTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( batchingTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
	float getIndirectIndex( const in int i ) {
		int size = textureSize( batchingIdTexture, 0 ).x;
		int x = i % size;
		int y = i / size;
		return float( texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r );
	}
#endif
#ifdef USE_BATCHING_COLOR
	uniform sampler2D batchingColorTexture;
	vec3 getBatchingColor( const in float i ) {
		int size = textureSize( batchingColorTexture, 0 ).x;
		int j = int( i );
		int x = j % size;
		int y = j / size;
		return texelFetch( batchingColorTexture, ivec2( x, y ), 0 ).rgb;
	}
#endif`,Km=`#ifdef USE_BATCHING
	mat4 batchingMatrix = getBatchingMatrix( getIndirectIndex( gl_DrawID ) );
#endif`,Zm=`vec3 transformed = vec3( position );
#ifdef USE_ALPHAHASH
	vPosition = vec3( position );
#endif`,Jm=`vec3 objectNormal = vec3( normal );
#ifdef USE_TANGENT
	vec3 objectTangent = vec3( tangent.xyz );
#endif`,Qm=`float G_BlinnPhong_Implicit( ) {
	return 0.25;
}
float D_BlinnPhong( const in float shininess, const in float dotNH ) {
	return RECIPROCAL_PI * ( shininess * 0.5 + 1.0 ) * pow( dotNH, shininess );
}
vec3 BRDF_BlinnPhong( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in vec3 specularColor, const in float shininess ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( specularColor, 1.0, dotVH );
	float G = G_BlinnPhong_Implicit( );
	float D = D_BlinnPhong( shininess, dotNH );
	return F * ( G * D );
} // validated`,tg=`#ifdef USE_IRIDESCENCE
	const mat3 XYZ_TO_REC709 = mat3(
		 3.2404542, -0.9692660,  0.0556434,
		-1.5371385,  1.8760108, -0.2040259,
		-0.4985314,  0.0415560,  1.0572252
	);
	vec3 Fresnel0ToIor( vec3 fresnel0 ) {
		vec3 sqrtF0 = sqrt( fresnel0 );
		return ( vec3( 1.0 ) + sqrtF0 ) / ( vec3( 1.0 ) - sqrtF0 );
	}
	vec3 IorToFresnel0( vec3 transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - vec3( incidentIor ) ) / ( transmittedIor + vec3( incidentIor ) ) );
	}
	float IorToFresnel0( float transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - incidentIor ) / ( transmittedIor + incidentIor ));
	}
	vec3 evalSensitivity( float OPD, vec3 shift ) {
		float phase = 2.0 * PI * OPD * 1.0e-9;
		vec3 val = vec3( 5.4856e-13, 4.4201e-13, 5.2481e-13 );
		vec3 pos = vec3( 1.6810e+06, 1.7953e+06, 2.2084e+06 );
		vec3 var = vec3( 4.3278e+09, 9.3046e+09, 6.6121e+09 );
		vec3 xyz = val * sqrt( 2.0 * PI * var ) * cos( pos * phase + shift ) * exp( - pow2( phase ) * var );
		xyz.x += 9.7470e-14 * sqrt( 2.0 * PI * 4.5282e+09 ) * cos( 2.2399e+06 * phase + shift[ 0 ] ) * exp( - 4.5282e+09 * pow2( phase ) );
		xyz /= 1.0685e-7;
		vec3 rgb = XYZ_TO_REC709 * xyz;
		return rgb;
	}
	vec3 evalIridescence( float outsideIOR, float eta2, float cosTheta1, float thinFilmThickness, vec3 baseF0 ) {
		vec3 I;
		float iridescenceIOR = mix( outsideIOR, eta2, smoothstep( 0.0, 0.03, thinFilmThickness ) );
		float sinTheta2Sq = pow2( outsideIOR / iridescenceIOR ) * ( 1.0 - pow2( cosTheta1 ) );
		float cosTheta2Sq = 1.0 - sinTheta2Sq;
		if ( cosTheta2Sq < 0.0 ) {
			return vec3( 1.0 );
		}
		float cosTheta2 = sqrt( cosTheta2Sq );
		float R0 = IorToFresnel0( iridescenceIOR, outsideIOR );
		float R12 = F_Schlick( R0, 1.0, cosTheta1 );
		float T121 = 1.0 - R12;
		float phi12 = 0.0;
		if ( iridescenceIOR < outsideIOR ) phi12 = PI;
		float phi21 = PI - phi12;
		vec3 baseIOR = Fresnel0ToIor( clamp( baseF0, 0.0, 0.9999 ) );		vec3 R1 = IorToFresnel0( baseIOR, iridescenceIOR );
		vec3 R23 = F_Schlick( R1, 1.0, cosTheta2 );
		vec3 phi23 = vec3( 0.0 );
		if ( baseIOR[ 0 ] < iridescenceIOR ) phi23[ 0 ] = PI;
		if ( baseIOR[ 1 ] < iridescenceIOR ) phi23[ 1 ] = PI;
		if ( baseIOR[ 2 ] < iridescenceIOR ) phi23[ 2 ] = PI;
		float OPD = 2.0 * iridescenceIOR * thinFilmThickness * cosTheta2;
		vec3 phi = vec3( phi21 ) + phi23;
		vec3 R123 = clamp( R12 * R23, 1e-5, 0.9999 );
		vec3 r123 = sqrt( R123 );
		vec3 Rs = pow2( T121 ) * R23 / ( vec3( 1.0 ) - R123 );
		vec3 C0 = R12 + Rs;
		I = C0;
		vec3 Cm = Rs - T121;
		for ( int m = 1; m <= 2; ++ m ) {
			Cm *= r123;
			vec3 Sm = 2.0 * evalSensitivity( float( m ) * OPD, float( m ) * phi );
			I += Cm * Sm;
		}
		return max( I, vec3( 0.0 ) );
	}
#endif`,eg=`#ifdef USE_BUMPMAP
	uniform sampler2D bumpMap;
	uniform float bumpScale;
	vec2 dHdxy_fwd() {
		vec2 dSTdx = dFdx( vBumpMapUv );
		vec2 dSTdy = dFdy( vBumpMapUv );
		float Hll = bumpScale * texture2D( bumpMap, vBumpMapUv ).x;
		float dBx = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdx ).x - Hll;
		float dBy = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdy ).x - Hll;
		return vec2( dBx, dBy );
	}
	vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {
		vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) );
		vec3 vSigmaY = normalize( dFdy( surf_pos.xyz ) );
		vec3 vN = surf_norm;
		vec3 R1 = cross( vSigmaY, vN );
		vec3 R2 = cross( vN, vSigmaX );
		float fDet = dot( vSigmaX, R1 ) * faceDirection;
		vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
		return normalize( abs( fDet ) * surf_norm - vGrad );
	}
#endif`,ng=`#if NUM_CLIPPING_PLANES > 0
	vec4 plane;
	#ifdef ALPHA_TO_COVERAGE
		float distanceToPlane, distanceGradient;
		float clipOpacity = 1.0;
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
			distanceGradient = fwidth( distanceToPlane ) / 2.0;
			clipOpacity *= smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			if ( clipOpacity == 0.0 ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			float unionClipOpacity = 1.0;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
				distanceGradient = fwidth( distanceToPlane ) / 2.0;
				unionClipOpacity *= 1.0 - smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			}
			#pragma unroll_loop_end
			clipOpacity *= 1.0 - unionClipOpacity;
		#endif
		diffuseColor.a *= clipOpacity;
		if ( diffuseColor.a == 0.0 ) discard;
	#else
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			if ( dot( vClipPosition, plane.xyz ) > plane.w ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			bool clipped = true;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				clipped = ( dot( vClipPosition, plane.xyz ) > plane.w ) && clipped;
			}
			#pragma unroll_loop_end
			if ( clipped ) discard;
		#endif
	#endif
#endif`,ig=`#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
	uniform vec4 clippingPlanes[ NUM_CLIPPING_PLANES ];
#endif`,ag=`#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
#endif`,sg=`#if NUM_CLIPPING_PLANES > 0
	vClipPosition = - mvPosition.xyz;
#endif`,rg=`#if defined( USE_COLOR_ALPHA )
	diffuseColor *= vColor;
#elif defined( USE_COLOR )
	diffuseColor.rgb *= vColor;
#endif`,og=`#if defined( USE_COLOR_ALPHA )
	varying vec4 vColor;
#elif defined( USE_COLOR )
	varying vec3 vColor;
#endif`,lg=`#if defined( USE_COLOR_ALPHA )
	varying vec4 vColor;
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	varying vec3 vColor;
#endif`,cg=`#if defined( USE_COLOR_ALPHA )
	vColor = vec4( 1.0 );
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	vColor = vec3( 1.0 );
#endif
#ifdef USE_COLOR
	vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
	vColor.xyz *= instanceColor.xyz;
#endif
#ifdef USE_BATCHING_COLOR
	vec3 batchingColor = getBatchingColor( getIndirectIndex( gl_DrawID ) );
	vColor.xyz *= batchingColor.xyz;
#endif`,ug=`#define PI 3.141592653589793
#define PI2 6.283185307179586
#define PI_HALF 1.5707963267948966
#define RECIPROCAL_PI 0.3183098861837907
#define RECIPROCAL_PI2 0.15915494309189535
#define EPSILON 1e-6
#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
#define whiteComplement( a ) ( 1.0 - saturate( a ) )
float pow2( const in float x ) { return x*x; }
vec3 pow2( const in vec3 x ) { return x*x; }
float pow3( const in float x ) { return x*x*x; }
float pow4( const in float x ) { float x2 = x*x; return x2*x2; }
float max3( const in vec3 v ) { return max( max( v.x, v.y ), v.z ); }
float average( const in vec3 v ) { return dot( v, vec3( 0.3333333 ) ); }
highp float rand( const in vec2 uv ) {
	const highp float a = 12.9898, b = 78.233, c = 43758.5453;
	highp float dt = dot( uv.xy, vec2( a,b ) ), sn = mod( dt, PI );
	return fract( sin( sn ) * c );
}
#ifdef HIGH_PRECISION
	float precisionSafeLength( vec3 v ) { return length( v ); }
#else
	float precisionSafeLength( vec3 v ) {
		float maxComponent = max3( abs( v ) );
		return length( v / maxComponent ) * maxComponent;
	}
#endif
struct IncidentLight {
	vec3 color;
	vec3 direction;
	bool visible;
};
struct ReflectedLight {
	vec3 directDiffuse;
	vec3 directSpecular;
	vec3 indirectDiffuse;
	vec3 indirectSpecular;
};
#ifdef USE_ALPHAHASH
	varying vec3 vPosition;
#endif
vec3 transformDirection( in vec3 dir, in mat4 matrix ) {
	return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );
}
vec3 inverseTransformDirection( in vec3 dir, in mat4 matrix ) {
	return normalize( ( vec4( dir, 0.0 ) * matrix ).xyz );
}
mat3 transposeMat3( const in mat3 m ) {
	mat3 tmp;
	tmp[ 0 ] = vec3( m[ 0 ].x, m[ 1 ].x, m[ 2 ].x );
	tmp[ 1 ] = vec3( m[ 0 ].y, m[ 1 ].y, m[ 2 ].y );
	tmp[ 2 ] = vec3( m[ 0 ].z, m[ 1 ].z, m[ 2 ].z );
	return tmp;
}
bool isPerspectiveMatrix( mat4 m ) {
	return m[ 2 ][ 3 ] == - 1.0;
}
vec2 equirectUv( in vec3 dir ) {
	float u = atan( dir.z, dir.x ) * RECIPROCAL_PI2 + 0.5;
	float v = asin( clamp( dir.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5;
	return vec2( u, v );
}
vec3 BRDF_Lambert( const in vec3 diffuseColor ) {
	return RECIPROCAL_PI * diffuseColor;
}
vec3 F_Schlick( const in vec3 f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
}
float F_Schlick( const in float f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
} // validated`,dg=`#ifdef ENVMAP_TYPE_CUBE_UV
	#define cubeUV_minMipLevel 4.0
	#define cubeUV_minTileSize 16.0
	float getFace( vec3 direction ) {
		vec3 absDirection = abs( direction );
		float face = - 1.0;
		if ( absDirection.x > absDirection.z ) {
			if ( absDirection.x > absDirection.y )
				face = direction.x > 0.0 ? 0.0 : 3.0;
			else
				face = direction.y > 0.0 ? 1.0 : 4.0;
		} else {
			if ( absDirection.z > absDirection.y )
				face = direction.z > 0.0 ? 2.0 : 5.0;
			else
				face = direction.y > 0.0 ? 1.0 : 4.0;
		}
		return face;
	}
	vec2 getUV( vec3 direction, float face ) {
		vec2 uv;
		if ( face == 0.0 ) {
			uv = vec2( direction.z, direction.y ) / abs( direction.x );
		} else if ( face == 1.0 ) {
			uv = vec2( - direction.x, - direction.z ) / abs( direction.y );
		} else if ( face == 2.0 ) {
			uv = vec2( - direction.x, direction.y ) / abs( direction.z );
		} else if ( face == 3.0 ) {
			uv = vec2( - direction.z, direction.y ) / abs( direction.x );
		} else if ( face == 4.0 ) {
			uv = vec2( - direction.x, direction.z ) / abs( direction.y );
		} else {
			uv = vec2( direction.x, direction.y ) / abs( direction.z );
		}
		return 0.5 * ( uv + 1.0 );
	}
	vec3 bilinearCubeUV( sampler2D envMap, vec3 direction, float mipInt ) {
		float face = getFace( direction );
		float filterInt = max( cubeUV_minMipLevel - mipInt, 0.0 );
		mipInt = max( mipInt, cubeUV_minMipLevel );
		float faceSize = exp2( mipInt );
		highp vec2 uv = getUV( direction, face ) * ( faceSize - 2.0 ) + 1.0;
		if ( face > 2.0 ) {
			uv.y += faceSize;
			face -= 3.0;
		}
		uv.x += face * faceSize;
		uv.x += filterInt * 3.0 * cubeUV_minTileSize;
		uv.y += 4.0 * ( exp2( CUBEUV_MAX_MIP ) - faceSize );
		uv.x *= CUBEUV_TEXEL_WIDTH;
		uv.y *= CUBEUV_TEXEL_HEIGHT;
		#ifdef texture2DGradEXT
			return texture2DGradEXT( envMap, uv, vec2( 0.0 ), vec2( 0.0 ) ).rgb;
		#else
			return texture2D( envMap, uv ).rgb;
		#endif
	}
	#define cubeUV_r0 1.0
	#define cubeUV_m0 - 2.0
	#define cubeUV_r1 0.8
	#define cubeUV_m1 - 1.0
	#define cubeUV_r4 0.4
	#define cubeUV_m4 2.0
	#define cubeUV_r5 0.305
	#define cubeUV_m5 3.0
	#define cubeUV_r6 0.21
	#define cubeUV_m6 4.0
	float roughnessToMip( float roughness ) {
		float mip = 0.0;
		if ( roughness >= cubeUV_r1 ) {
			mip = ( cubeUV_r0 - roughness ) * ( cubeUV_m1 - cubeUV_m0 ) / ( cubeUV_r0 - cubeUV_r1 ) + cubeUV_m0;
		} else if ( roughness >= cubeUV_r4 ) {
			mip = ( cubeUV_r1 - roughness ) * ( cubeUV_m4 - cubeUV_m1 ) / ( cubeUV_r1 - cubeUV_r4 ) + cubeUV_m1;
		} else if ( roughness >= cubeUV_r5 ) {
			mip = ( cubeUV_r4 - roughness ) * ( cubeUV_m5 - cubeUV_m4 ) / ( cubeUV_r4 - cubeUV_r5 ) + cubeUV_m4;
		} else if ( roughness >= cubeUV_r6 ) {
			mip = ( cubeUV_r5 - roughness ) * ( cubeUV_m6 - cubeUV_m5 ) / ( cubeUV_r5 - cubeUV_r6 ) + cubeUV_m5;
		} else {
			mip = - 2.0 * log2( 1.16 * roughness );		}
		return mip;
	}
	vec4 textureCubeUV( sampler2D envMap, vec3 sampleDir, float roughness ) {
		float mip = clamp( roughnessToMip( roughness ), cubeUV_m0, CUBEUV_MAX_MIP );
		float mipF = fract( mip );
		float mipInt = floor( mip );
		vec3 color0 = bilinearCubeUV( envMap, sampleDir, mipInt );
		if ( mipF == 0.0 ) {
			return vec4( color0, 1.0 );
		} else {
			vec3 color1 = bilinearCubeUV( envMap, sampleDir, mipInt + 1.0 );
			return vec4( mix( color0, color1, mipF ), 1.0 );
		}
	}
#endif`,hg=`vec3 transformedNormal = objectNormal;
#ifdef USE_TANGENT
	vec3 transformedTangent = objectTangent;
#endif
#ifdef USE_BATCHING
	mat3 bm = mat3( batchingMatrix );
	transformedNormal /= vec3( dot( bm[ 0 ], bm[ 0 ] ), dot( bm[ 1 ], bm[ 1 ] ), dot( bm[ 2 ], bm[ 2 ] ) );
	transformedNormal = bm * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = bm * transformedTangent;
	#endif
#endif
#ifdef USE_INSTANCING
	mat3 im = mat3( instanceMatrix );
	transformedNormal /= vec3( dot( im[ 0 ], im[ 0 ] ), dot( im[ 1 ], im[ 1 ] ), dot( im[ 2 ], im[ 2 ] ) );
	transformedNormal = im * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = im * transformedTangent;
	#endif
#endif
transformedNormal = normalMatrix * transformedNormal;
#ifdef FLIP_SIDED
	transformedNormal = - transformedNormal;
#endif
#ifdef USE_TANGENT
	transformedTangent = ( modelViewMatrix * vec4( transformedTangent, 0.0 ) ).xyz;
	#ifdef FLIP_SIDED
		transformedTangent = - transformedTangent;
	#endif
#endif`,fg=`#ifdef USE_DISPLACEMENTMAP
	uniform sampler2D displacementMap;
	uniform float displacementScale;
	uniform float displacementBias;
#endif`,pg=`#ifdef USE_DISPLACEMENTMAP
	transformed += normalize( objectNormal ) * ( texture2D( displacementMap, vDisplacementMapUv ).x * displacementScale + displacementBias );
#endif`,mg=`#ifdef USE_EMISSIVEMAP
	vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
	#ifdef DECODE_VIDEO_TEXTURE_EMISSIVE
		emissiveColor = sRGBTransferEOTF( emissiveColor );
	#endif
	totalEmissiveRadiance *= emissiveColor.rgb;
#endif`,gg=`#ifdef USE_EMISSIVEMAP
	uniform sampler2D emissiveMap;
#endif`,vg="gl_FragColor = linearToOutputTexel( gl_FragColor );",_g=`vec4 LinearTransferOETF( in vec4 value ) {
	return value;
}
vec4 sRGBTransferEOTF( in vec4 value ) {
	return vec4( mix( pow( value.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), value.rgb * 0.0773993808, vec3( lessThanEqual( value.rgb, vec3( 0.04045 ) ) ) ), value.a );
}
vec4 sRGBTransferOETF( in vec4 value ) {
	return vec4( mix( pow( value.rgb, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), value.rgb * 12.92, vec3( lessThanEqual( value.rgb, vec3( 0.0031308 ) ) ) ), value.a );
}`,yg=`#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vec3 cameraToFrag;
		if ( isOrthographic ) {
			cameraToFrag = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToFrag = normalize( vWorldPosition - cameraPosition );
		}
		vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vec3 reflectVec = reflect( cameraToFrag, worldNormal );
		#else
			vec3 reflectVec = refract( cameraToFrag, worldNormal, refractionRatio );
		#endif
	#else
		vec3 reflectVec = vReflect;
	#endif
	#ifdef ENVMAP_TYPE_CUBE
		vec4 envColor = textureCube( envMap, envMapRotation * vec3( flipEnvMap * reflectVec.x, reflectVec.yz ) );
	#else
		vec4 envColor = vec4( 0.0 );
	#endif
	#ifdef ENVMAP_BLENDING_MULTIPLY
		outgoingLight = mix( outgoingLight, outgoingLight * envColor.xyz, specularStrength * reflectivity );
	#elif defined( ENVMAP_BLENDING_MIX )
		outgoingLight = mix( outgoingLight, envColor.xyz, specularStrength * reflectivity );
	#elif defined( ENVMAP_BLENDING_ADD )
		outgoingLight += envColor.xyz * specularStrength * reflectivity;
	#endif
#endif`,bg=`#ifdef USE_ENVMAP
	uniform float envMapIntensity;
	uniform float flipEnvMap;
	uniform mat3 envMapRotation;
	#ifdef ENVMAP_TYPE_CUBE
		uniform samplerCube envMap;
	#else
		uniform sampler2D envMap;
	#endif
	
#endif`,xg=`#ifdef USE_ENVMAP
	uniform float reflectivity;
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		varying vec3 vWorldPosition;
		uniform float refractionRatio;
	#else
		varying vec3 vReflect;
	#endif
#endif`,Mg=`#ifdef USE_ENVMAP
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		
		varying vec3 vWorldPosition;
	#else
		varying vec3 vReflect;
		uniform float refractionRatio;
	#endif
#endif`,Sg=`#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vWorldPosition = worldPosition.xyz;
	#else
		vec3 cameraToVertex;
		if ( isOrthographic ) {
			cameraToVertex = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToVertex = normalize( worldPosition.xyz - cameraPosition );
		}
		vec3 worldNormal = inverseTransformDirection( transformedNormal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vReflect = reflect( cameraToVertex, worldNormal );
		#else
			vReflect = refract( cameraToVertex, worldNormal, refractionRatio );
		#endif
	#endif
#endif`,Eg=`#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
#endif`,wg=`#ifdef USE_FOG
	varying float vFogDepth;
#endif`,Tg=`#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`,Ag=`#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`,kg=`#ifdef USE_GRADIENTMAP
	uniform sampler2D gradientMap;
#endif
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
	float dotNL = dot( normal, lightDirection );
	vec2 coord = vec2( dotNL * 0.5 + 0.5, 0.0 );
	#ifdef USE_GRADIENTMAP
		return vec3( texture2D( gradientMap, coord ).r );
	#else
		vec2 fw = fwidth( coord ) * 0.5;
		return mix( vec3( 0.7 ), vec3( 1.0 ), smoothstep( 0.7 - fw.x, 0.7 + fw.x, coord.x ) );
	#endif
}`,Rg=`#ifdef USE_LIGHTMAP
	uniform sampler2D lightMap;
	uniform float lightMapIntensity;
#endif`,Cg=`LambertMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularStrength = specularStrength;`,Pg=`varying vec3 vViewPosition;
struct LambertMaterial {
	vec3 diffuseColor;
	float specularStrength;
};
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Lambert
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Lambert`,Lg=`uniform bool receiveShadow;
uniform vec3 ambientLightColor;
#if defined( USE_LIGHT_PROBES )
	uniform vec3 lightProbe[ 9 ];
#endif
vec3 shGetIrradianceAt( in vec3 normal, in vec3 shCoefficients[ 9 ] ) {
	float x = normal.x, y = normal.y, z = normal.z;
	vec3 result = shCoefficients[ 0 ] * 0.886227;
	result += shCoefficients[ 1 ] * 2.0 * 0.511664 * y;
	result += shCoefficients[ 2 ] * 2.0 * 0.511664 * z;
	result += shCoefficients[ 3 ] * 2.0 * 0.511664 * x;
	result += shCoefficients[ 4 ] * 2.0 * 0.429043 * x * y;
	result += shCoefficients[ 5 ] * 2.0 * 0.429043 * y * z;
	result += shCoefficients[ 6 ] * ( 0.743125 * z * z - 0.247708 );
	result += shCoefficients[ 7 ] * 2.0 * 0.429043 * x * z;
	result += shCoefficients[ 8 ] * 0.429043 * ( x * x - y * y );
	return result;
}
vec3 getLightProbeIrradiance( const in vec3 lightProbe[ 9 ], const in vec3 normal ) {
	vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
	vec3 irradiance = shGetIrradianceAt( worldNormal, lightProbe );
	return irradiance;
}
vec3 getAmbientLightIrradiance( const in vec3 ambientLightColor ) {
	vec3 irradiance = ambientLightColor;
	return irradiance;
}
float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {
	float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );
	if ( cutoffDistance > 0.0 ) {
		distanceFalloff *= pow2( saturate( 1.0 - pow4( lightDistance / cutoffDistance ) ) );
	}
	return distanceFalloff;
}
float getSpotAttenuation( const in float coneCosine, const in float penumbraCosine, const in float angleCosine ) {
	return smoothstep( coneCosine, penumbraCosine, angleCosine );
}
#if NUM_DIR_LIGHTS > 0
	struct DirectionalLight {
		vec3 direction;
		vec3 color;
	};
	uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ];
	void getDirectionalLightInfo( const in DirectionalLight directionalLight, out IncidentLight light ) {
		light.color = directionalLight.color;
		light.direction = directionalLight.direction;
		light.visible = true;
	}
#endif
#if NUM_POINT_LIGHTS > 0
	struct PointLight {
		vec3 position;
		vec3 color;
		float distance;
		float decay;
	};
	uniform PointLight pointLights[ NUM_POINT_LIGHTS ];
	void getPointLightInfo( const in PointLight pointLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = pointLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float lightDistance = length( lVector );
		light.color = pointLight.color;
		light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );
		light.visible = ( light.color != vec3( 0.0 ) );
	}
#endif
#if NUM_SPOT_LIGHTS > 0
	struct SpotLight {
		vec3 position;
		vec3 direction;
		vec3 color;
		float distance;
		float decay;
		float coneCos;
		float penumbraCos;
	};
	uniform SpotLight spotLights[ NUM_SPOT_LIGHTS ];
	void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = spotLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float angleCos = dot( light.direction, spotLight.direction );
		float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );
		if ( spotAttenuation > 0.0 ) {
			float lightDistance = length( lVector );
			light.color = spotLight.color * spotAttenuation;
			light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );
			light.visible = ( light.color != vec3( 0.0 ) );
		} else {
			light.color = vec3( 0.0 );
			light.visible = false;
		}
	}
#endif
#if NUM_RECT_AREA_LIGHTS > 0
	struct RectAreaLight {
		vec3 color;
		vec3 position;
		vec3 halfWidth;
		vec3 halfHeight;
	};
	uniform sampler2D ltc_1;	uniform sampler2D ltc_2;
	uniform RectAreaLight rectAreaLights[ NUM_RECT_AREA_LIGHTS ];
#endif
#if NUM_HEMI_LIGHTS > 0
	struct HemisphereLight {
		vec3 direction;
		vec3 skyColor;
		vec3 groundColor;
	};
	uniform HemisphereLight hemisphereLights[ NUM_HEMI_LIGHTS ];
	vec3 getHemisphereLightIrradiance( const in HemisphereLight hemiLight, const in vec3 normal ) {
		float dotNL = dot( normal, hemiLight.direction );
		float hemiDiffuseWeight = 0.5 * dotNL + 0.5;
		vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight );
		return irradiance;
	}
#endif`,Dg=`#ifdef USE_ENVMAP
	vec3 getIBLIrradiance( const in vec3 normal ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 );
			return PI * envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 reflectVec = reflect( - viewDir, normal );
			reflectVec = normalize( mix( reflectVec, normal, roughness * roughness) );
			reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );
			return envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	#ifdef USE_ANISOTROPY
		vec3 getIBLAnisotropyRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
			#ifdef ENVMAP_TYPE_CUBE_UV
				vec3 bentNormal = cross( bitangent, viewDir );
				bentNormal = normalize( cross( bentNormal, bitangent ) );
				bentNormal = normalize( mix( bentNormal, normal, pow2( pow2( 1.0 - anisotropy * ( 1.0 - roughness ) ) ) ) );
				return getIBLRadiance( viewDir, bentNormal, roughness );
			#else
				return vec3( 0.0 );
			#endif
		}
	#endif
#endif`,$g=`ToonMaterial material;
material.diffuseColor = diffuseColor.rgb;`,Ig=`varying vec3 vViewPosition;
struct ToonMaterial {
	vec3 diffuseColor;
};
void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 irradiance = getGradientIrradiance( geometryNormal, directLight.direction ) * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Toon
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Toon`,Ug=`BlinnPhongMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularColor = specular;
material.specularShininess = shininess;
material.specularStrength = specularStrength;`,Og=`varying vec3 vViewPosition;
struct BlinnPhongMaterial {
	vec3 diffuseColor;
	vec3 specularColor;
	float specularShininess;
	float specularStrength;
};
void RE_Direct_BlinnPhong( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
	reflectedLight.directSpecular += irradiance * BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;
}
void RE_IndirectDiffuse_BlinnPhong( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_BlinnPhong
#define RE_IndirectDiffuse		RE_IndirectDiffuse_BlinnPhong`,Ng=`PhysicalMaterial material;
material.diffuseColor = diffuseColor.rgb * ( 1.0 - metalnessFactor );
vec3 dxy = max( abs( dFdx( nonPerturbedNormal ) ), abs( dFdy( nonPerturbedNormal ) ) );
float geometryRoughness = max( max( dxy.x, dxy.y ), dxy.z );
material.roughness = max( roughnessFactor, 0.0525 );material.roughness += geometryRoughness;
material.roughness = min( material.roughness, 1.0 );
#ifdef IOR
	material.ior = ior;
	#ifdef USE_SPECULAR
		float specularIntensityFactor = specularIntensity;
		vec3 specularColorFactor = specularColor;
		#ifdef USE_SPECULAR_COLORMAP
			specularColorFactor *= texture2D( specularColorMap, vSpecularColorMapUv ).rgb;
		#endif
		#ifdef USE_SPECULAR_INTENSITYMAP
			specularIntensityFactor *= texture2D( specularIntensityMap, vSpecularIntensityMapUv ).a;
		#endif
		material.specularF90 = mix( specularIntensityFactor, 1.0, metalnessFactor );
	#else
		float specularIntensityFactor = 1.0;
		vec3 specularColorFactor = vec3( 1.0 );
		material.specularF90 = 1.0;
	#endif
	material.specularColor = mix( min( pow2( ( material.ior - 1.0 ) / ( material.ior + 1.0 ) ) * specularColorFactor, vec3( 1.0 ) ) * specularIntensityFactor, diffuseColor.rgb, metalnessFactor );
#else
	material.specularColor = mix( vec3( 0.04 ), diffuseColor.rgb, metalnessFactor );
	material.specularF90 = 1.0;
#endif
#ifdef USE_CLEARCOAT
	material.clearcoat = clearcoat;
	material.clearcoatRoughness = clearcoatRoughness;
	material.clearcoatF0 = vec3( 0.04 );
	material.clearcoatF90 = 1.0;
	#ifdef USE_CLEARCOATMAP
		material.clearcoat *= texture2D( clearcoatMap, vClearcoatMapUv ).x;
	#endif
	#ifdef USE_CLEARCOAT_ROUGHNESSMAP
		material.clearcoatRoughness *= texture2D( clearcoatRoughnessMap, vClearcoatRoughnessMapUv ).y;
	#endif
	material.clearcoat = saturate( material.clearcoat );	material.clearcoatRoughness = max( material.clearcoatRoughness, 0.0525 );
	material.clearcoatRoughness += geometryRoughness;
	material.clearcoatRoughness = min( material.clearcoatRoughness, 1.0 );
#endif
#ifdef USE_DISPERSION
	material.dispersion = dispersion;
#endif
#ifdef USE_IRIDESCENCE
	material.iridescence = iridescence;
	material.iridescenceIOR = iridescenceIOR;
	#ifdef USE_IRIDESCENCEMAP
		material.iridescence *= texture2D( iridescenceMap, vIridescenceMapUv ).r;
	#endif
	#ifdef USE_IRIDESCENCE_THICKNESSMAP
		material.iridescenceThickness = (iridescenceThicknessMaximum - iridescenceThicknessMinimum) * texture2D( iridescenceThicknessMap, vIridescenceThicknessMapUv ).g + iridescenceThicknessMinimum;
	#else
		material.iridescenceThickness = iridescenceThicknessMaximum;
	#endif
#endif
#ifdef USE_SHEEN
	material.sheenColor = sheenColor;
	#ifdef USE_SHEEN_COLORMAP
		material.sheenColor *= texture2D( sheenColorMap, vSheenColorMapUv ).rgb;
	#endif
	material.sheenRoughness = clamp( sheenRoughness, 0.07, 1.0 );
	#ifdef USE_SHEEN_ROUGHNESSMAP
		material.sheenRoughness *= texture2D( sheenRoughnessMap, vSheenRoughnessMapUv ).a;
	#endif
#endif
#ifdef USE_ANISOTROPY
	#ifdef USE_ANISOTROPYMAP
		mat2 anisotropyMat = mat2( anisotropyVector.x, anisotropyVector.y, - anisotropyVector.y, anisotropyVector.x );
		vec3 anisotropyPolar = texture2D( anisotropyMap, vAnisotropyMapUv ).rgb;
		vec2 anisotropyV = anisotropyMat * normalize( 2.0 * anisotropyPolar.rg - vec2( 1.0 ) ) * anisotropyPolar.b;
	#else
		vec2 anisotropyV = anisotropyVector;
	#endif
	material.anisotropy = length( anisotropyV );
	if( material.anisotropy == 0.0 ) {
		anisotropyV = vec2( 1.0, 0.0 );
	} else {
		anisotropyV /= material.anisotropy;
		material.anisotropy = saturate( material.anisotropy );
	}
	material.alphaT = mix( pow2( material.roughness ), 1.0, pow2( material.anisotropy ) );
	material.anisotropyT = tbn[ 0 ] * anisotropyV.x + tbn[ 1 ] * anisotropyV.y;
	material.anisotropyB = tbn[ 1 ] * anisotropyV.x - tbn[ 0 ] * anisotropyV.y;
#endif`,Fg=`struct PhysicalMaterial {
	vec3 diffuseColor;
	float roughness;
	vec3 specularColor;
	float specularF90;
	float dispersion;
	#ifdef USE_CLEARCOAT
		float clearcoat;
		float clearcoatRoughness;
		vec3 clearcoatF0;
		float clearcoatF90;
	#endif
	#ifdef USE_IRIDESCENCE
		float iridescence;
		float iridescenceIOR;
		float iridescenceThickness;
		vec3 iridescenceFresnel;
		vec3 iridescenceF0;
	#endif
	#ifdef USE_SHEEN
		vec3 sheenColor;
		float sheenRoughness;
	#endif
	#ifdef IOR
		float ior;
	#endif
	#ifdef USE_TRANSMISSION
		float transmission;
		float transmissionAlpha;
		float thickness;
		float attenuationDistance;
		vec3 attenuationColor;
	#endif
	#ifdef USE_ANISOTROPY
		float anisotropy;
		float alphaT;
		vec3 anisotropyT;
		vec3 anisotropyB;
	#endif
};
vec3 clearcoatSpecularDirect = vec3( 0.0 );
vec3 clearcoatSpecularIndirect = vec3( 0.0 );
vec3 sheenSpecularDirect = vec3( 0.0 );
vec3 sheenSpecularIndirect = vec3(0.0 );
vec3 Schlick_to_F0( const in vec3 f, const in float f90, const in float dotVH ) {
    float x = clamp( 1.0 - dotVH, 0.0, 1.0 );
    float x2 = x * x;
    float x5 = clamp( x * x2 * x2, 0.0, 0.9999 );
    return ( f - vec3( f90 ) * x5 ) / ( 1.0 - x5 );
}
float V_GGX_SmithCorrelated( const in float alpha, const in float dotNL, const in float dotNV ) {
	float a2 = pow2( alpha );
	float gv = dotNL * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNV ) );
	float gl = dotNV * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNL ) );
	return 0.5 / max( gv + gl, EPSILON );
}
float D_GGX( const in float alpha, const in float dotNH ) {
	float a2 = pow2( alpha );
	float denom = pow2( dotNH ) * ( a2 - 1.0 ) + 1.0;
	return RECIPROCAL_PI * a2 / pow2( denom );
}
#ifdef USE_ANISOTROPY
	float V_GGX_SmithCorrelated_Anisotropic( const in float alphaT, const in float alphaB, const in float dotTV, const in float dotBV, const in float dotTL, const in float dotBL, const in float dotNV, const in float dotNL ) {
		float gv = dotNL * length( vec3( alphaT * dotTV, alphaB * dotBV, dotNV ) );
		float gl = dotNV * length( vec3( alphaT * dotTL, alphaB * dotBL, dotNL ) );
		float v = 0.5 / ( gv + gl );
		return saturate(v);
	}
	float D_GGX_Anisotropic( const in float alphaT, const in float alphaB, const in float dotNH, const in float dotTH, const in float dotBH ) {
		float a2 = alphaT * alphaB;
		highp vec3 v = vec3( alphaB * dotTH, alphaT * dotBH, a2 * dotNH );
		highp float v2 = dot( v, v );
		float w2 = a2 / v2;
		return RECIPROCAL_PI * a2 * pow2 ( w2 );
	}
#endif
#ifdef USE_CLEARCOAT
	vec3 BRDF_GGX_Clearcoat( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material) {
		vec3 f0 = material.clearcoatF0;
		float f90 = material.clearcoatF90;
		float roughness = material.clearcoatRoughness;
		float alpha = pow2( roughness );
		vec3 halfDir = normalize( lightDir + viewDir );
		float dotNL = saturate( dot( normal, lightDir ) );
		float dotNV = saturate( dot( normal, viewDir ) );
		float dotNH = saturate( dot( normal, halfDir ) );
		float dotVH = saturate( dot( viewDir, halfDir ) );
		vec3 F = F_Schlick( f0, f90, dotVH );
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
		return F * ( V * D );
	}
#endif
vec3 BRDF_GGX( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material ) {
	vec3 f0 = material.specularColor;
	float f90 = material.specularF90;
	float roughness = material.roughness;
	float alpha = pow2( roughness );
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( f0, f90, dotVH );
	#ifdef USE_IRIDESCENCE
		F = mix( F, material.iridescenceFresnel, material.iridescence );
	#endif
	#ifdef USE_ANISOTROPY
		float dotTL = dot( material.anisotropyT, lightDir );
		float dotTV = dot( material.anisotropyT, viewDir );
		float dotTH = dot( material.anisotropyT, halfDir );
		float dotBL = dot( material.anisotropyB, lightDir );
		float dotBV = dot( material.anisotropyB, viewDir );
		float dotBH = dot( material.anisotropyB, halfDir );
		float V = V_GGX_SmithCorrelated_Anisotropic( material.alphaT, alpha, dotTV, dotBV, dotTL, dotBL, dotNV, dotNL );
		float D = D_GGX_Anisotropic( material.alphaT, alpha, dotNH, dotTH, dotBH );
	#else
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
	#endif
	return F * ( V * D );
}
vec2 LTC_Uv( const in vec3 N, const in vec3 V, const in float roughness ) {
	const float LUT_SIZE = 64.0;
	const float LUT_SCALE = ( LUT_SIZE - 1.0 ) / LUT_SIZE;
	const float LUT_BIAS = 0.5 / LUT_SIZE;
	float dotNV = saturate( dot( N, V ) );
	vec2 uv = vec2( roughness, sqrt( 1.0 - dotNV ) );
	uv = uv * LUT_SCALE + LUT_BIAS;
	return uv;
}
float LTC_ClippedSphereFormFactor( const in vec3 f ) {
	float l = length( f );
	return max( ( l * l + f.z ) / ( l + 1.0 ), 0.0 );
}
vec3 LTC_EdgeVectorFormFactor( const in vec3 v1, const in vec3 v2 ) {
	float x = dot( v1, v2 );
	float y = abs( x );
	float a = 0.8543985 + ( 0.4965155 + 0.0145206 * y ) * y;
	float b = 3.4175940 + ( 4.1616724 + y ) * y;
	float v = a / b;
	float theta_sintheta = ( x > 0.0 ) ? v : 0.5 * inversesqrt( max( 1.0 - x * x, 1e-7 ) ) - v;
	return cross( v1, v2 ) * theta_sintheta;
}
vec3 LTC_Evaluate( const in vec3 N, const in vec3 V, const in vec3 P, const in mat3 mInv, const in vec3 rectCoords[ 4 ] ) {
	vec3 v1 = rectCoords[ 1 ] - rectCoords[ 0 ];
	vec3 v2 = rectCoords[ 3 ] - rectCoords[ 0 ];
	vec3 lightNormal = cross( v1, v2 );
	if( dot( lightNormal, P - rectCoords[ 0 ] ) < 0.0 ) return vec3( 0.0 );
	vec3 T1, T2;
	T1 = normalize( V - N * dot( V, N ) );
	T2 = - cross( N, T1 );
	mat3 mat = mInv * transposeMat3( mat3( T1, T2, N ) );
	vec3 coords[ 4 ];
	coords[ 0 ] = mat * ( rectCoords[ 0 ] - P );
	coords[ 1 ] = mat * ( rectCoords[ 1 ] - P );
	coords[ 2 ] = mat * ( rectCoords[ 2 ] - P );
	coords[ 3 ] = mat * ( rectCoords[ 3 ] - P );
	coords[ 0 ] = normalize( coords[ 0 ] );
	coords[ 1 ] = normalize( coords[ 1 ] );
	coords[ 2 ] = normalize( coords[ 2 ] );
	coords[ 3 ] = normalize( coords[ 3 ] );
	vec3 vectorFormFactor = vec3( 0.0 );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 0 ], coords[ 1 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 1 ], coords[ 2 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 2 ], coords[ 3 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 3 ], coords[ 0 ] );
	float result = LTC_ClippedSphereFormFactor( vectorFormFactor );
	return vec3( result );
}
#if defined( USE_SHEEN )
float D_Charlie( float roughness, float dotNH ) {
	float alpha = pow2( roughness );
	float invAlpha = 1.0 / alpha;
	float cos2h = dotNH * dotNH;
	float sin2h = max( 1.0 - cos2h, 0.0078125 );
	return ( 2.0 + invAlpha ) * pow( sin2h, invAlpha * 0.5 ) / ( 2.0 * PI );
}
float V_Neubelt( float dotNV, float dotNL ) {
	return saturate( 1.0 / ( 4.0 * ( dotNL + dotNV - dotNL * dotNV ) ) );
}
vec3 BRDF_Sheen( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, vec3 sheenColor, const in float sheenRoughness ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float D = D_Charlie( sheenRoughness, dotNH );
	float V = V_Neubelt( dotNV, dotNL );
	return sheenColor * ( D * V );
}
#endif
float IBLSheenBRDF( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	float r2 = roughness * roughness;
	float a = roughness < 0.25 ? -339.2 * r2 + 161.4 * roughness - 25.9 : -8.48 * r2 + 14.3 * roughness - 9.95;
	float b = roughness < 0.25 ? 44.0 * r2 - 23.7 * roughness + 3.26 : 1.97 * r2 - 3.27 * roughness + 0.72;
	float DG = exp( a * dotNV + b ) + ( roughness < 0.25 ? 0.0 : 0.1 * ( roughness - 0.25 ) );
	return saturate( DG * RECIPROCAL_PI );
}
vec2 DFGApprox( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	const vec4 c0 = vec4( - 1, - 0.0275, - 0.572, 0.022 );
	const vec4 c1 = vec4( 1, 0.0425, 1.04, - 0.04 );
	vec4 r = roughness * c0 + c1;
	float a004 = min( r.x * r.x, exp2( - 9.28 * dotNV ) ) * r.x + r.y;
	vec2 fab = vec2( - 1.04, 1.04 ) * a004 + r.zw;
	return fab;
}
vec3 EnvironmentBRDF( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness ) {
	vec2 fab = DFGApprox( normal, viewDir, roughness );
	return specularColor * fab.x + specularF90 * fab.y;
}
#ifdef USE_IRIDESCENCE
void computeMultiscatteringIridescence( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float iridescence, const in vec3 iridescenceF0, const in float roughness, inout vec3 singleScatter, inout vec3 multiScatter ) {
#else
void computeMultiscattering( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness, inout vec3 singleScatter, inout vec3 multiScatter ) {
#endif
	vec2 fab = DFGApprox( normal, viewDir, roughness );
	#ifdef USE_IRIDESCENCE
		vec3 Fr = mix( specularColor, iridescenceF0, iridescence );
	#else
		vec3 Fr = specularColor;
	#endif
	vec3 FssEss = Fr * fab.x + specularF90 * fab.y;
	float Ess = fab.x + fab.y;
	float Ems = 1.0 - Ess;
	vec3 Favg = Fr + ( 1.0 - Fr ) * 0.047619;	vec3 Fms = FssEss * Favg / ( 1.0 - Ems * Favg );
	singleScatter += FssEss;
	multiScatter += Fms * Ems;
}
#if NUM_RECT_AREA_LIGHTS > 0
	void RE_Direct_RectArea_Physical( const in RectAreaLight rectAreaLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
		vec3 normal = geometryNormal;
		vec3 viewDir = geometryViewDir;
		vec3 position = geometryPosition;
		vec3 lightPos = rectAreaLight.position;
		vec3 halfWidth = rectAreaLight.halfWidth;
		vec3 halfHeight = rectAreaLight.halfHeight;
		vec3 lightColor = rectAreaLight.color;
		float roughness = material.roughness;
		vec3 rectCoords[ 4 ];
		rectCoords[ 0 ] = lightPos + halfWidth - halfHeight;		rectCoords[ 1 ] = lightPos - halfWidth - halfHeight;
		rectCoords[ 2 ] = lightPos - halfWidth + halfHeight;
		rectCoords[ 3 ] = lightPos + halfWidth + halfHeight;
		vec2 uv = LTC_Uv( normal, viewDir, roughness );
		vec4 t1 = texture2D( ltc_1, uv );
		vec4 t2 = texture2D( ltc_2, uv );
		mat3 mInv = mat3(
			vec3( t1.x, 0, t1.y ),
			vec3(    0, 1,    0 ),
			vec3( t1.z, 0, t1.w )
		);
		vec3 fresnel = ( material.specularColor * t2.x + ( vec3( 1.0 ) - material.specularColor ) * t2.y );
		reflectedLight.directSpecular += lightColor * fresnel * LTC_Evaluate( normal, viewDir, position, mInv, rectCoords );
		reflectedLight.directDiffuse += lightColor * material.diffuseColor * LTC_Evaluate( normal, viewDir, position, mat3( 1.0 ), rectCoords );
	}
#endif
void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	#ifdef USE_CLEARCOAT
		float dotNLcc = saturate( dot( geometryClearcoatNormal, directLight.direction ) );
		vec3 ccIrradiance = dotNLcc * directLight.color;
		clearcoatSpecularDirect += ccIrradiance * BRDF_GGX_Clearcoat( directLight.direction, geometryViewDir, geometryClearcoatNormal, material );
	#endif
	#ifdef USE_SHEEN
		sheenSpecularDirect += irradiance * BRDF_Sheen( directLight.direction, geometryViewDir, geometryNormal, material.sheenColor, material.sheenRoughness );
	#endif
	reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Physical( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectSpecular_Physical( const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
	#ifdef USE_CLEARCOAT
		clearcoatSpecularIndirect += clearcoatRadiance * EnvironmentBRDF( geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness );
	#endif
	#ifdef USE_SHEEN
		sheenSpecularIndirect += irradiance * material.sheenColor * IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
	#endif
	vec3 singleScattering = vec3( 0.0 );
	vec3 multiScattering = vec3( 0.0 );
	vec3 cosineWeightedIrradiance = irradiance * RECIPROCAL_PI;
	#ifdef USE_IRIDESCENCE
		computeMultiscatteringIridescence( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.iridescence, material.iridescenceFresnel, material.roughness, singleScattering, multiScattering );
	#else
		computeMultiscattering( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.roughness, singleScattering, multiScattering );
	#endif
	vec3 totalScattering = singleScattering + multiScattering;
	vec3 diffuse = material.diffuseColor * ( 1.0 - max( max( totalScattering.r, totalScattering.g ), totalScattering.b ) );
	reflectedLight.indirectSpecular += radiance * singleScattering;
	reflectedLight.indirectSpecular += multiScattering * cosineWeightedIrradiance;
	reflectedLight.indirectDiffuse += diffuse * cosineWeightedIrradiance;
}
#define RE_Direct				RE_Direct_Physical
#define RE_Direct_RectArea		RE_Direct_RectArea_Physical
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Physical
#define RE_IndirectSpecular		RE_IndirectSpecular_Physical
float computeSpecularOcclusion( const in float dotNV, const in float ambientOcclusion, const in float roughness ) {
	return saturate( pow( dotNV + ambientOcclusion, exp2( - 16.0 * roughness - 1.0 ) ) - 1.0 + ambientOcclusion );
}`,zg=`
vec3 geometryPosition = - vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );
vec3 geometryClearcoatNormal = vec3( 0.0 );
#ifdef USE_CLEARCOAT
	geometryClearcoatNormal = clearcoatNormal;
#endif
#ifdef USE_IRIDESCENCE
	float dotNVi = saturate( dot( normal, geometryViewDir ) );
	if ( material.iridescenceThickness == 0.0 ) {
		material.iridescence = 0.0;
	} else {
		material.iridescence = saturate( material.iridescence );
	}
	if ( material.iridescence > 0.0 ) {
		material.iridescenceFresnel = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.specularColor );
		material.iridescenceF0 = Schlick_to_F0( material.iridescenceFresnel, 1.0, dotNVi );
	}
#endif
IncidentLight directLight;
#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )
	PointLight pointLight;
	#if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
		pointLight = pointLights[ i ];
		getPointLightInfo( pointLight, geometryPosition, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS )
		pointLightShadow = pointLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
	SpotLight spotLight;
	vec4 spotColor;
	vec3 spotLightCoord;
	bool inSpotLightMap;
	#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
		spotLight = spotLights[ i ];
		getSpotLightInfo( spotLight, geometryPosition, directLight );
		#if ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#define SPOT_LIGHT_MAP_INDEX UNROLLED_LOOP_INDEX
		#elif ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		#define SPOT_LIGHT_MAP_INDEX NUM_SPOT_LIGHT_MAPS
		#else
		#define SPOT_LIGHT_MAP_INDEX ( UNROLLED_LOOP_INDEX - NUM_SPOT_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#endif
		#if ( SPOT_LIGHT_MAP_INDEX < NUM_SPOT_LIGHT_MAPS )
			spotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;
			inSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );
			spotColor = texture2D( spotLightMap[ SPOT_LIGHT_MAP_INDEX ], spotLightCoord.xy );
			directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;
		#endif
		#undef SPOT_LIGHT_MAP_INDEX
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		spotLightShadow = spotLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	DirectionalLight directionalLight;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		directionalLightShadow = directionalLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )
	RectAreaLight rectAreaLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_RECT_AREA_LIGHTS; i ++ ) {
		rectAreaLight = rectAreaLights[ i ];
		RE_Direct_RectArea( rectAreaLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if defined( RE_IndirectDiffuse )
	vec3 iblIrradiance = vec3( 0.0 );
	vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );
	#if defined( USE_LIGHT_PROBES )
		irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );
	#endif
	#if ( NUM_HEMI_LIGHTS > 0 )
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
			irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );
		}
		#pragma unroll_loop_end
	#endif
#endif
#if defined( RE_IndirectSpecular )
	vec3 radiance = vec3( 0.0 );
	vec3 clearcoatRadiance = vec3( 0.0 );
#endif`,Bg=`#if defined( RE_IndirectDiffuse )
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;
		irradiance += lightMapIrradiance;
	#endif
	#if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
		iblIrradiance += getIBLIrradiance( geometryNormal );
	#endif
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	#ifdef USE_ANISOTROPY
		radiance += getIBLAnisotropyRadiance( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy );
	#else
		radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
	#endif
	#ifdef USE_CLEARCOAT
		clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
	#endif
#endif`,Hg=`#if defined( RE_IndirectDiffuse )
	RE_IndirectDiffuse( irradiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
#if defined( RE_IndirectSpecular )
	RE_IndirectSpecular( radiance, iblIrradiance, clearcoatRadiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif`,Gg=`#if defined( USE_LOGDEPTHBUF )
	gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth ) * logDepthBufFC * 0.5;
#endif`,Vg=`#if defined( USE_LOGDEPTHBUF )
	uniform float logDepthBufFC;
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`,Wg=`#ifdef USE_LOGDEPTHBUF
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`,qg=`#ifdef USE_LOGDEPTHBUF
	vFragDepth = 1.0 + gl_Position.w;
	vIsPerspective = float( isPerspectiveMatrix( projectionMatrix ) );
#endif`,Xg=`#ifdef USE_MAP
	vec4 sampledDiffuseColor = texture2D( map, vMapUv );
	#ifdef DECODE_VIDEO_TEXTURE
		sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
	#endif
	diffuseColor *= sampledDiffuseColor;
#endif`,jg=`#ifdef USE_MAP
	uniform sampler2D map;
#endif`,Yg=`#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
	#if defined( USE_POINTS_UV )
		vec2 uv = vUv;
	#else
		vec2 uv = ( uvTransform * vec3( gl_PointCoord.x, 1.0 - gl_PointCoord.y, 1 ) ).xy;
	#endif
#endif
#ifdef USE_MAP
	diffuseColor *= texture2D( map, uv );
#endif
#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, uv ).g;
#endif`,Kg=`#if defined( USE_POINTS_UV )
	varying vec2 vUv;
#else
	#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
		uniform mat3 uvTransform;
	#endif
#endif
#ifdef USE_MAP
	uniform sampler2D map;
#endif
#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`,Zg=`float metalnessFactor = metalness;
#ifdef USE_METALNESSMAP
	vec4 texelMetalness = texture2D( metalnessMap, vMetalnessMapUv );
	metalnessFactor *= texelMetalness.b;
#endif`,Jg=`#ifdef USE_METALNESSMAP
	uniform sampler2D metalnessMap;
#endif`,Qg=`#ifdef USE_INSTANCING_MORPH
	float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	float morphTargetBaseInfluence = texelFetch( morphTexture, ivec2( 0, gl_InstanceID ), 0 ).r;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		morphTargetInfluences[i] =  texelFetch( morphTexture, ivec2( i + 1, gl_InstanceID ), 0 ).r;
	}
#endif`,t0=`#if defined( USE_MORPHCOLORS )
	vColor *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		#if defined( USE_COLOR_ALPHA )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ) * morphTargetInfluences[ i ];
		#elif defined( USE_COLOR )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ).rgb * morphTargetInfluences[ i ];
		#endif
	}
#endif`,e0=`#ifdef USE_MORPHNORMALS
	objectNormal *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) objectNormal += getMorph( gl_VertexID, i, 1 ).xyz * morphTargetInfluences[ i ];
	}
#endif`,n0=`#ifdef USE_MORPHTARGETS
	#ifndef USE_INSTANCING_MORPH
		uniform float morphTargetBaseInfluence;
		uniform float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	#endif
	uniform sampler2DArray morphTargetsTexture;
	uniform ivec2 morphTargetsTextureSize;
	vec4 getMorph( const in int vertexIndex, const in int morphTargetIndex, const in int offset ) {
		int texelIndex = vertexIndex * MORPHTARGETS_TEXTURE_STRIDE + offset;
		int y = texelIndex / morphTargetsTextureSize.x;
		int x = texelIndex - y * morphTargetsTextureSize.x;
		ivec3 morphUV = ivec3( x, y, morphTargetIndex );
		return texelFetch( morphTargetsTexture, morphUV, 0 );
	}
#endif`,i0=`#ifdef USE_MORPHTARGETS
	transformed *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) transformed += getMorph( gl_VertexID, i, 0 ).xyz * morphTargetInfluences[ i ];
	}
#endif`,a0=`float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
#ifdef FLAT_SHADED
	vec3 fdx = dFdx( vViewPosition );
	vec3 fdy = dFdy( vViewPosition );
	vec3 normal = normalize( cross( fdx, fdy ) );
#else
	vec3 normal = normalize( vNormal );
	#ifdef DOUBLE_SIDED
		normal *= faceDirection;
	#endif
#endif
#if defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY )
	#ifdef USE_TANGENT
		mat3 tbn = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn = getTangentFrame( - vViewPosition, normal,
		#if defined( USE_NORMALMAP )
			vNormalMapUv
		#elif defined( USE_CLEARCOAT_NORMALMAP )
			vClearcoatNormalMapUv
		#else
			vUv
		#endif
		);
	#endif
	#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
		tbn[0] *= faceDirection;
		tbn[1] *= faceDirection;
	#endif
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	#ifdef USE_TANGENT
		mat3 tbn2 = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn2 = getTangentFrame( - vViewPosition, normal, vClearcoatNormalMapUv );
	#endif
	#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
		tbn2[0] *= faceDirection;
		tbn2[1] *= faceDirection;
	#endif
#endif
vec3 nonPerturbedNormal = normal;`,s0=`#ifdef USE_NORMALMAP_OBJECTSPACE
	normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	#ifdef FLIP_SIDED
		normal = - normal;
	#endif
	#ifdef DOUBLE_SIDED
		normal = normal * faceDirection;
	#endif
	normal = normalize( normalMatrix * normal );
#elif defined( USE_NORMALMAP_TANGENTSPACE )
	vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	mapN.xy *= normalScale;
	normal = normalize( tbn * mapN );
#elif defined( USE_BUMPMAP )
	normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
#endif`,r0=`#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`,o0=`#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`,l0=`#ifndef FLAT_SHADED
	vNormal = normalize( transformedNormal );
	#ifdef USE_TANGENT
		vTangent = normalize( transformedTangent );
		vBitangent = normalize( cross( vNormal, vTangent ) * tangent.w );
	#endif
#endif`,c0=`#ifdef USE_NORMALMAP
	uniform sampler2D normalMap;
	uniform vec2 normalScale;
#endif
#ifdef USE_NORMALMAP_OBJECTSPACE
	uniform mat3 normalMatrix;
#endif
#if ! defined ( USE_TANGENT ) && ( defined ( USE_NORMALMAP_TANGENTSPACE ) || defined ( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY ) )
	mat3 getTangentFrame( vec3 eye_pos, vec3 surf_norm, vec2 uv ) {
		vec3 q0 = dFdx( eye_pos.xyz );
		vec3 q1 = dFdy( eye_pos.xyz );
		vec2 st0 = dFdx( uv.st );
		vec2 st1 = dFdy( uv.st );
		vec3 N = surf_norm;
		vec3 q1perp = cross( q1, N );
		vec3 q0perp = cross( N, q0 );
		vec3 T = q1perp * st0.x + q0perp * st1.x;
		vec3 B = q1perp * st0.y + q0perp * st1.y;
		float det = max( dot( T, T ), dot( B, B ) );
		float scale = ( det == 0.0 ) ? 0.0 : inversesqrt( det );
		return mat3( T * scale, B * scale, N );
	}
#endif`,u0=`#ifdef USE_CLEARCOAT
	vec3 clearcoatNormal = nonPerturbedNormal;
#endif`,d0=`#ifdef USE_CLEARCOAT_NORMALMAP
	vec3 clearcoatMapN = texture2D( clearcoatNormalMap, vClearcoatNormalMapUv ).xyz * 2.0 - 1.0;
	clearcoatMapN.xy *= clearcoatNormalScale;
	clearcoatNormal = normalize( tbn2 * clearcoatMapN );
#endif`,h0=`#ifdef USE_CLEARCOATMAP
	uniform sampler2D clearcoatMap;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform sampler2D clearcoatNormalMap;
	uniform vec2 clearcoatNormalScale;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform sampler2D clearcoatRoughnessMap;
#endif`,f0=`#ifdef USE_IRIDESCENCEMAP
	uniform sampler2D iridescenceMap;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform sampler2D iridescenceThicknessMap;
#endif`,p0=`#ifdef OPAQUE
diffuseColor.a = 1.0;
#endif
#ifdef USE_TRANSMISSION
diffuseColor.a *= material.transmissionAlpha;
#endif
gl_FragColor = vec4( outgoingLight, diffuseColor.a );`,m0=`vec3 packNormalToRGB( const in vec3 normal ) {
	return normalize( normal ) * 0.5 + 0.5;
}
vec3 unpackRGBToNormal( const in vec3 rgb ) {
	return 2.0 * rgb.xyz - 1.0;
}
const float PackUpscale = 256. / 255.;const float UnpackDownscale = 255. / 256.;const float ShiftRight8 = 1. / 256.;
const float Inv255 = 1. / 255.;
const vec4 PackFactors = vec4( 1.0, 256.0, 256.0 * 256.0, 256.0 * 256.0 * 256.0 );
const vec2 UnpackFactors2 = vec2( UnpackDownscale, 1.0 / PackFactors.g );
const vec3 UnpackFactors3 = vec3( UnpackDownscale / PackFactors.rg, 1.0 / PackFactors.b );
const vec4 UnpackFactors4 = vec4( UnpackDownscale / PackFactors.rgb, 1.0 / PackFactors.a );
vec4 packDepthToRGBA( const in float v ) {
	if( v <= 0.0 )
		return vec4( 0., 0., 0., 0. );
	if( v >= 1.0 )
		return vec4( 1., 1., 1., 1. );
	float vuf;
	float af = modf( v * PackFactors.a, vuf );
	float bf = modf( vuf * ShiftRight8, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec4( vuf * Inv255, gf * PackUpscale, bf * PackUpscale, af );
}
vec3 packDepthToRGB( const in float v ) {
	if( v <= 0.0 )
		return vec3( 0., 0., 0. );
	if( v >= 1.0 )
		return vec3( 1., 1., 1. );
	float vuf;
	float bf = modf( v * PackFactors.b, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec3( vuf * Inv255, gf * PackUpscale, bf );
}
vec2 packDepthToRG( const in float v ) {
	if( v <= 0.0 )
		return vec2( 0., 0. );
	if( v >= 1.0 )
		return vec2( 1., 1. );
	float vuf;
	float gf = modf( v * 256., vuf );
	return vec2( vuf * Inv255, gf );
}
float unpackRGBAToDepth( const in vec4 v ) {
	return dot( v, UnpackFactors4 );
}
float unpackRGBToDepth( const in vec3 v ) {
	return dot( v, UnpackFactors3 );
}
float unpackRGToDepth( const in vec2 v ) {
	return v.r * UnpackFactors2.r + v.g * UnpackFactors2.g;
}
vec4 pack2HalfToRGBA( const in vec2 v ) {
	vec4 r = vec4( v.x, fract( v.x * 255.0 ), v.y, fract( v.y * 255.0 ) );
	return vec4( r.x - r.y / 255.0, r.y, r.z - r.w / 255.0, r.w );
}
vec2 unpackRGBATo2Half( const in vec4 v ) {
	return vec2( v.x + ( v.y / 255.0 ), v.z + ( v.w / 255.0 ) );
}
float viewZToOrthographicDepth( const in float viewZ, const in float near, const in float far ) {
	return ( viewZ + near ) / ( near - far );
}
float orthographicDepthToViewZ( const in float depth, const in float near, const in float far ) {
	return depth * ( near - far ) - near;
}
float viewZToPerspectiveDepth( const in float viewZ, const in float near, const in float far ) {
	return ( ( near + viewZ ) * far ) / ( ( far - near ) * viewZ );
}
float perspectiveDepthToViewZ( const in float depth, const in float near, const in float far ) {
	return ( near * far ) / ( ( far - near ) * depth - far );
}`,g0=`#ifdef PREMULTIPLIED_ALPHA
	gl_FragColor.rgb *= gl_FragColor.a;
#endif`,v0=`vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`,_0=`#ifdef DITHERING
	gl_FragColor.rgb = dithering( gl_FragColor.rgb );
#endif`,y0=`#ifdef DITHERING
	vec3 dithering( vec3 color ) {
		float grid_position = rand( gl_FragCoord.xy );
		vec3 dither_shift_RGB = vec3( 0.25 / 255.0, -0.25 / 255.0, 0.25 / 255.0 );
		dither_shift_RGB = mix( 2.0 * dither_shift_RGB, -2.0 * dither_shift_RGB, grid_position );
		return color + dither_shift_RGB;
	}
#endif`,b0=`float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
	vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
	roughnessFactor *= texelRoughness.g;
#endif`,x0=`#ifdef USE_ROUGHNESSMAP
	uniform sampler2D roughnessMap;
#endif`,M0=`#if NUM_SPOT_LIGHT_COORDS > 0
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#if NUM_SPOT_LIGHT_MAPS > 0
	uniform sampler2D spotLightMap[ NUM_SPOT_LIGHT_MAPS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
		uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		uniform sampler2D spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ];
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		uniform sampler2D pointShadowMap[ NUM_POINT_LIGHT_SHADOWS ];
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
	float texture2DCompare( sampler2D depths, vec2 uv, float compare ) {
		return step( compare, unpackRGBAToDepth( texture2D( depths, uv ) ) );
	}
	vec2 texture2DDistribution( sampler2D shadow, vec2 uv ) {
		return unpackRGBATo2Half( texture2D( shadow, uv ) );
	}
	float VSMShadow (sampler2D shadow, vec2 uv, float compare ){
		float occlusion = 1.0;
		vec2 distribution = texture2DDistribution( shadow, uv );
		float hard_shadow = step( compare , distribution.x );
		if (hard_shadow != 1.0 ) {
			float distance = compare - distribution.x ;
			float variance = max( 0.00000, distribution.y * distribution.y );
			float softness_probability = variance / (variance + distance * distance );			softness_probability = clamp( ( softness_probability - 0.3 ) / ( 0.95 - 0.3 ), 0.0, 1.0 );			occlusion = clamp( max( hard_shadow, softness_probability ), 0.0, 1.0 );
		}
		return occlusion;
	}
	float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
		float shadow = 1.0;
		shadowCoord.xyz /= shadowCoord.w;
		shadowCoord.z += shadowBias;
		bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
		bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
		if ( frustumTest ) {
		#if defined( SHADOWMAP_TYPE_PCF )
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			float dx0 = - texelSize.x * shadowRadius;
			float dy0 = - texelSize.y * shadowRadius;
			float dx1 = + texelSize.x * shadowRadius;
			float dy1 = + texelSize.y * shadowRadius;
			float dx2 = dx0 / 2.0;
			float dy2 = dy0 / 2.0;
			float dx3 = dx1 / 2.0;
			float dy3 = dy1 / 2.0;
			shadow = (
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy1 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy1 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy1 ), shadowCoord.z )
			) * ( 1.0 / 17.0 );
		#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			float dx = texelSize.x;
			float dy = texelSize.y;
			vec2 uv = shadowCoord.xy;
			vec2 f = fract( uv * shadowMapSize + 0.5 );
			uv -= f * texelSize;
			shadow = (
				texture2DCompare( shadowMap, uv, shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + vec2( dx, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + vec2( 0.0, dy ), shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + texelSize, shadowCoord.z ) +
				mix( texture2DCompare( shadowMap, uv + vec2( -dx, 0.0 ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, 0.0 ), shadowCoord.z ),
					 f.x ) +
				mix( texture2DCompare( shadowMap, uv + vec2( -dx, dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, dy ), shadowCoord.z ),
					 f.x ) +
				mix( texture2DCompare( shadowMap, uv + vec2( 0.0, -dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 0.0, 2.0 * dy ), shadowCoord.z ),
					 f.y ) +
				mix( texture2DCompare( shadowMap, uv + vec2( dx, -dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( dx, 2.0 * dy ), shadowCoord.z ),
					 f.y ) +
				mix( mix( texture2DCompare( shadowMap, uv + vec2( -dx, -dy ), shadowCoord.z ),
						  texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, -dy ), shadowCoord.z ),
						  f.x ),
					 mix( texture2DCompare( shadowMap, uv + vec2( -dx, 2.0 * dy ), shadowCoord.z ),
						  texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, 2.0 * dy ), shadowCoord.z ),
						  f.x ),
					 f.y )
			) * ( 1.0 / 9.0 );
		#elif defined( SHADOWMAP_TYPE_VSM )
			shadow = VSMShadow( shadowMap, shadowCoord.xy, shadowCoord.z );
		#else
			shadow = texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );
		#endif
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
	vec2 cubeToUV( vec3 v, float texelSizeY ) {
		vec3 absV = abs( v );
		float scaleToCube = 1.0 / max( absV.x, max( absV.y, absV.z ) );
		absV *= scaleToCube;
		v *= scaleToCube * ( 1.0 - 2.0 * texelSizeY );
		vec2 planar = v.xy;
		float almostATexel = 1.5 * texelSizeY;
		float almostOne = 1.0 - almostATexel;
		if ( absV.z >= almostOne ) {
			if ( v.z > 0.0 )
				planar.x = 4.0 - v.x;
		} else if ( absV.x >= almostOne ) {
			float signX = sign( v.x );
			planar.x = v.z * signX + 2.0 * signX;
		} else if ( absV.y >= almostOne ) {
			float signY = sign( v.y );
			planar.x = v.x + 2.0 * signY + 2.0;
			planar.y = v.z * signY - 2.0;
		}
		return vec2( 0.125, 0.25 ) * planar + vec2( 0.375, 0.75 );
	}
	float getPointShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord, float shadowCameraNear, float shadowCameraFar ) {
		float shadow = 1.0;
		vec3 lightToPosition = shadowCoord.xyz;
		
		float lightToPositionLength = length( lightToPosition );
		if ( lightToPositionLength - shadowCameraFar <= 0.0 && lightToPositionLength - shadowCameraNear >= 0.0 ) {
			float dp = ( lightToPositionLength - shadowCameraNear ) / ( shadowCameraFar - shadowCameraNear );			dp += shadowBias;
			vec3 bd3D = normalize( lightToPosition );
			vec2 texelSize = vec2( 1.0 ) / ( shadowMapSize * vec2( 4.0, 2.0 ) );
			#if defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_PCF_SOFT ) || defined( SHADOWMAP_TYPE_VSM )
				vec2 offset = vec2( - 1, 1 ) * shadowRadius * texelSize.y;
				shadow = (
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xyy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yyy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xyx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yyx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xxy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yxy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xxx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yxx, texelSize.y ), dp )
				) * ( 1.0 / 9.0 );
			#else
				shadow = texture2DCompare( shadowMap, cubeToUV( bd3D, texelSize.y ), dp );
			#endif
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
#endif`,S0=`#if NUM_SPOT_LIGHT_COORDS > 0
	uniform mat4 spotLightMatrix[ NUM_SPOT_LIGHT_COORDS ];
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
		uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		uniform mat4 pointShadowMatrix[ NUM_POINT_LIGHT_SHADOWS ];
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
#endif`,E0=`#if ( defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 || NUM_POINT_LIGHT_SHADOWS > 0 ) ) || ( NUM_SPOT_LIGHT_COORDS > 0 )
	vec3 shadowWorldNormal = inverseTransformDirection( transformedNormal, viewMatrix );
	vec4 shadowWorldPosition;
#endif
#if defined( USE_SHADOWMAP )
	#if NUM_DIR_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );
			vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * pointLightShadows[ i ].shadowNormalBias, 0 );
			vPointShadowCoord[ i ] = pointShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
#endif
#if NUM_SPOT_LIGHT_COORDS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_COORDS; i ++ ) {
		shadowWorldPosition = worldPosition;
		#if ( defined( USE_SHADOWMAP ) && UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
			shadowWorldPosition.xyz += shadowWorldNormal * spotLightShadows[ i ].shadowNormalBias;
		#endif
		vSpotLightCoord[ i ] = spotLightMatrix[ i ] * shadowWorldPosition;
	}
	#pragma unroll_loop_end
#endif`,w0=`float getShadowMask() {
	float shadow = 1.0;
	#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
		directionalLight = directionalLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( directionalShadowMap[ i ], directionalLight.shadowMapSize, directionalLight.shadowIntensity, directionalLight.shadowBias, directionalLight.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
		spotLight = spotLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( spotShadowMap[ i ], spotLight.shadowMapSize, spotLight.shadowIntensity, spotLight.shadowBias, spotLight.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
		pointLight = pointLightShadows[ i ];
		shadow *= receiveShadow ? getPointShadow( pointShadowMap[ i ], pointLight.shadowMapSize, pointLight.shadowIntensity, pointLight.shadowBias, pointLight.shadowRadius, vPointShadowCoord[ i ], pointLight.shadowCameraNear, pointLight.shadowCameraFar ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#endif
	return shadow;
}`,T0=`#ifdef USE_SKINNING
	mat4 boneMatX = getBoneMatrix( skinIndex.x );
	mat4 boneMatY = getBoneMatrix( skinIndex.y );
	mat4 boneMatZ = getBoneMatrix( skinIndex.z );
	mat4 boneMatW = getBoneMatrix( skinIndex.w );
#endif`,A0=`#ifdef USE_SKINNING
	uniform mat4 bindMatrix;
	uniform mat4 bindMatrixInverse;
	uniform highp sampler2D boneTexture;
	mat4 getBoneMatrix( const in float i ) {
		int size = textureSize( boneTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( boneTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( boneTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( boneTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( boneTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
#endif`,k0=`#ifdef USE_SKINNING
	vec4 skinVertex = bindMatrix * vec4( transformed, 1.0 );
	vec4 skinned = vec4( 0.0 );
	skinned += boneMatX * skinVertex * skinWeight.x;
	skinned += boneMatY * skinVertex * skinWeight.y;
	skinned += boneMatZ * skinVertex * skinWeight.z;
	skinned += boneMatW * skinVertex * skinWeight.w;
	transformed = ( bindMatrixInverse * skinned ).xyz;
#endif`,R0=`#ifdef USE_SKINNING
	mat4 skinMatrix = mat4( 0.0 );
	skinMatrix += skinWeight.x * boneMatX;
	skinMatrix += skinWeight.y * boneMatY;
	skinMatrix += skinWeight.z * boneMatZ;
	skinMatrix += skinWeight.w * boneMatW;
	skinMatrix = bindMatrixInverse * skinMatrix * bindMatrix;
	objectNormal = vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;
	#ifdef USE_TANGENT
		objectTangent = vec4( skinMatrix * vec4( objectTangent, 0.0 ) ).xyz;
	#endif
#endif`,C0=`float specularStrength;
#ifdef USE_SPECULARMAP
	vec4 texelSpecular = texture2D( specularMap, vSpecularMapUv );
	specularStrength = texelSpecular.r;
#else
	specularStrength = 1.0;
#endif`,P0=`#ifdef USE_SPECULARMAP
	uniform sampler2D specularMap;
#endif`,L0=`#if defined( TONE_MAPPING )
	gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
#endif`,D0=`#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
uniform float toneMappingExposure;
vec3 LinearToneMapping( vec3 color ) {
	return saturate( toneMappingExposure * color );
}
vec3 ReinhardToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	return saturate( color / ( vec3( 1.0 ) + color ) );
}
vec3 CineonToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	color = max( vec3( 0.0 ), color - 0.004 );
	return pow( ( color * ( 6.2 * color + 0.5 ) ) / ( color * ( 6.2 * color + 1.7 ) + 0.06 ), vec3( 2.2 ) );
}
vec3 RRTAndODTFit( vec3 v ) {
	vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
	vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
	return a / b;
}
vec3 ACESFilmicToneMapping( vec3 color ) {
	const mat3 ACESInputMat = mat3(
		vec3( 0.59719, 0.07600, 0.02840 ),		vec3( 0.35458, 0.90834, 0.13383 ),
		vec3( 0.04823, 0.01566, 0.83777 )
	);
	const mat3 ACESOutputMat = mat3(
		vec3(  1.60475, -0.10208, -0.00327 ),		vec3( -0.53108,  1.10813, -0.07276 ),
		vec3( -0.07367, -0.00605,  1.07602 )
	);
	color *= toneMappingExposure / 0.6;
	color = ACESInputMat * color;
	color = RRTAndODTFit( color );
	color = ACESOutputMat * color;
	return saturate( color );
}
const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(
	vec3( 1.6605, - 0.1246, - 0.0182 ),
	vec3( - 0.5876, 1.1329, - 0.1006 ),
	vec3( - 0.0728, - 0.0083, 1.1187 )
);
const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(
	vec3( 0.6274, 0.0691, 0.0164 ),
	vec3( 0.3293, 0.9195, 0.0880 ),
	vec3( 0.0433, 0.0113, 0.8956 )
);
vec3 agxDefaultContrastApprox( vec3 x ) {
	vec3 x2 = x * x;
	vec3 x4 = x2 * x2;
	return + 15.5 * x4 * x2
		- 40.14 * x4 * x
		+ 31.96 * x4
		- 6.868 * x2 * x
		+ 0.4298 * x2
		+ 0.1191 * x
		- 0.00232;
}
vec3 AgXToneMapping( vec3 color ) {
	const mat3 AgXInsetMatrix = mat3(
		vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ),
		vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ),
		vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 )
	);
	const mat3 AgXOutsetMatrix = mat3(
		vec3( 1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826 ),
		vec3( - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294 ),
		vec3( - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405 )
	);
	const float AgxMinEv = - 12.47393;	const float AgxMaxEv = 4.026069;
	color *= toneMappingExposure;
	color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
	color = AgXInsetMatrix * color;
	color = max( color, 1e-10 );	color = log2( color );
	color = ( color - AgxMinEv ) / ( AgxMaxEv - AgxMinEv );
	color = clamp( color, 0.0, 1.0 );
	color = agxDefaultContrastApprox( color );
	color = AgXOutsetMatrix * color;
	color = pow( max( vec3( 0.0 ), color ), vec3( 2.2 ) );
	color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
	color = clamp( color, 0.0, 1.0 );
	return color;
}
vec3 NeutralToneMapping( vec3 color ) {
	const float StartCompression = 0.8 - 0.04;
	const float Desaturation = 0.15;
	color *= toneMappingExposure;
	float x = min( color.r, min( color.g, color.b ) );
	float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
	color -= offset;
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak < StartCompression ) return color;
	float d = 1. - StartCompression;
	float newPeak = 1. - d * d / ( peak + d - StartCompression );
	color *= newPeak / peak;
	float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
	return mix( color, vec3( newPeak ), g );
}
vec3 CustomToneMapping( vec3 color ) { return color; }`,$0=`#ifdef USE_TRANSMISSION
	material.transmission = transmission;
	material.transmissionAlpha = 1.0;
	material.thickness = thickness;
	material.attenuationDistance = attenuationDistance;
	material.attenuationColor = attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		material.transmission *= texture2D( transmissionMap, vTransmissionMapUv ).r;
	#endif
	#ifdef USE_THICKNESSMAP
		material.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;
	#endif
	vec3 pos = vWorldPosition;
	vec3 v = normalize( cameraPosition - pos );
	vec3 n = inverseTransformDirection( normal, viewMatrix );
	vec4 transmitted = getIBLVolumeRefraction(
		n, v, material.roughness, material.diffuseColor, material.specularColor, material.specularF90,
		pos, modelMatrix, viewMatrix, projectionMatrix, material.dispersion, material.ior, material.thickness,
		material.attenuationColor, material.attenuationDistance );
	material.transmissionAlpha = mix( material.transmissionAlpha, transmitted.a, material.transmission );
	totalDiffuse = mix( totalDiffuse, transmitted.rgb, material.transmission );
#endif`,I0=`#ifdef USE_TRANSMISSION
	uniform float transmission;
	uniform float thickness;
	uniform float attenuationDistance;
	uniform vec3 attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		uniform sampler2D transmissionMap;
	#endif
	#ifdef USE_THICKNESSMAP
		uniform sampler2D thicknessMap;
	#endif
	uniform vec2 transmissionSamplerSize;
	uniform sampler2D transmissionSamplerMap;
	uniform mat4 modelMatrix;
	uniform mat4 projectionMatrix;
	varying vec3 vWorldPosition;
	float w0( float a ) {
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - a + 3.0 ) - 3.0 ) + 1.0 );
	}
	float w1( float a ) {
		return ( 1.0 / 6.0 ) * ( a *  a * ( 3.0 * a - 6.0 ) + 4.0 );
	}
	float w2( float a ){
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - 3.0 * a + 3.0 ) + 3.0 ) + 1.0 );
	}
	float w3( float a ) {
		return ( 1.0 / 6.0 ) * ( a * a * a );
	}
	float g0( float a ) {
		return w0( a ) + w1( a );
	}
	float g1( float a ) {
		return w2( a ) + w3( a );
	}
	float h0( float a ) {
		return - 1.0 + w1( a ) / ( w0( a ) + w1( a ) );
	}
	float h1( float a ) {
		return 1.0 + w3( a ) / ( w2( a ) + w3( a ) );
	}
	vec4 bicubic( sampler2D tex, vec2 uv, vec4 texelSize, float lod ) {
		uv = uv * texelSize.zw + 0.5;
		vec2 iuv = floor( uv );
		vec2 fuv = fract( uv );
		float g0x = g0( fuv.x );
		float g1x = g1( fuv.x );
		float h0x = h0( fuv.x );
		float h1x = h1( fuv.x );
		float h0y = h0( fuv.y );
		float h1y = h1( fuv.y );
		vec2 p0 = ( vec2( iuv.x + h0x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p1 = ( vec2( iuv.x + h1x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p2 = ( vec2( iuv.x + h0x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		vec2 p3 = ( vec2( iuv.x + h1x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		return g0( fuv.y ) * ( g0x * textureLod( tex, p0, lod ) + g1x * textureLod( tex, p1, lod ) ) +
			g1( fuv.y ) * ( g0x * textureLod( tex, p2, lod ) + g1x * textureLod( tex, p3, lod ) );
	}
	vec4 textureBicubic( sampler2D sampler, vec2 uv, float lod ) {
		vec2 fLodSize = vec2( textureSize( sampler, int( lod ) ) );
		vec2 cLodSize = vec2( textureSize( sampler, int( lod + 1.0 ) ) );
		vec2 fLodSizeInv = 1.0 / fLodSize;
		vec2 cLodSizeInv = 1.0 / cLodSize;
		vec4 fSample = bicubic( sampler, uv, vec4( fLodSizeInv, fLodSize ), floor( lod ) );
		vec4 cSample = bicubic( sampler, uv, vec4( cLodSizeInv, cLodSize ), ceil( lod ) );
		return mix( fSample, cSample, fract( lod ) );
	}
	vec3 getVolumeTransmissionRay( const in vec3 n, const in vec3 v, const in float thickness, const in float ior, const in mat4 modelMatrix ) {
		vec3 refractionVector = refract( - v, normalize( n ), 1.0 / ior );
		vec3 modelScale;
		modelScale.x = length( vec3( modelMatrix[ 0 ].xyz ) );
		modelScale.y = length( vec3( modelMatrix[ 1 ].xyz ) );
		modelScale.z = length( vec3( modelMatrix[ 2 ].xyz ) );
		return normalize( refractionVector ) * thickness * modelScale;
	}
	float applyIorToRoughness( const in float roughness, const in float ior ) {
		return roughness * clamp( ior * 2.0 - 2.0, 0.0, 1.0 );
	}
	vec4 getTransmissionSample( const in vec2 fragCoord, const in float roughness, const in float ior ) {
		float lod = log2( transmissionSamplerSize.x ) * applyIorToRoughness( roughness, ior );
		return textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );
	}
	vec3 volumeAttenuation( const in float transmissionDistance, const in vec3 attenuationColor, const in float attenuationDistance ) {
		if ( isinf( attenuationDistance ) ) {
			return vec3( 1.0 );
		} else {
			vec3 attenuationCoefficient = -log( attenuationColor ) / attenuationDistance;
			vec3 transmittance = exp( - attenuationCoefficient * transmissionDistance );			return transmittance;
		}
	}
	vec4 getIBLVolumeRefraction( const in vec3 n, const in vec3 v, const in float roughness, const in vec3 diffuseColor,
		const in vec3 specularColor, const in float specularF90, const in vec3 position, const in mat4 modelMatrix,
		const in mat4 viewMatrix, const in mat4 projMatrix, const in float dispersion, const in float ior, const in float thickness,
		const in vec3 attenuationColor, const in float attenuationDistance ) {
		vec4 transmittedLight;
		vec3 transmittance;
		#ifdef USE_DISPERSION
			float halfSpread = ( ior - 1.0 ) * 0.025 * dispersion;
			vec3 iors = vec3( ior - halfSpread, ior, ior + halfSpread );
			for ( int i = 0; i < 3; i ++ ) {
				vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, iors[ i ], modelMatrix );
				vec3 refractedRayExit = position + transmissionRay;
		
				vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
				vec2 refractionCoords = ndcPos.xy / ndcPos.w;
				refractionCoords += 1.0;
				refractionCoords /= 2.0;
		
				vec4 transmissionSample = getTransmissionSample( refractionCoords, roughness, iors[ i ] );
				transmittedLight[ i ] = transmissionSample[ i ];
				transmittedLight.a += transmissionSample.a;
				transmittance[ i ] = diffuseColor[ i ] * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance )[ i ];
			}
			transmittedLight.a /= 3.0;
		
		#else
		
			vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, ior, modelMatrix );
			vec3 refractedRayExit = position + transmissionRay;
			vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
			vec2 refractionCoords = ndcPos.xy / ndcPos.w;
			refractionCoords += 1.0;
			refractionCoords /= 2.0;
			transmittedLight = getTransmissionSample( refractionCoords, roughness, ior );
			transmittance = diffuseColor * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance );
		
		#endif
		vec3 attenuatedColor = transmittance * transmittedLight.rgb;
		vec3 F = EnvironmentBRDF( n, v, specularColor, specularF90, roughness );
		float transmittanceFactor = ( transmittance.r + transmittance.g + transmittance.b ) / 3.0;
		return vec4( ( 1.0 - F ) * attenuatedColor, 1.0 - ( 1.0 - transmittedLight.a ) * transmittanceFactor );
	}
#endif`,U0=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_SPECULARMAP
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`,O0=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	uniform mat3 mapTransform;
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	uniform mat3 alphaMapTransform;
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	uniform mat3 lightMapTransform;
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	uniform mat3 aoMapTransform;
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	uniform mat3 bumpMapTransform;
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	uniform mat3 normalMapTransform;
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_DISPLACEMENTMAP
	uniform mat3 displacementMapTransform;
	varying vec2 vDisplacementMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	uniform mat3 emissiveMapTransform;
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	uniform mat3 metalnessMapTransform;
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	uniform mat3 roughnessMapTransform;
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	uniform mat3 anisotropyMapTransform;
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	uniform mat3 clearcoatMapTransform;
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform mat3 clearcoatNormalMapTransform;
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform mat3 clearcoatRoughnessMapTransform;
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	uniform mat3 sheenColorMapTransform;
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	uniform mat3 sheenRoughnessMapTransform;
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	uniform mat3 iridescenceMapTransform;
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform mat3 iridescenceThicknessMapTransform;
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SPECULARMAP
	uniform mat3 specularMapTransform;
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	uniform mat3 specularColorMapTransform;
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	uniform mat3 specularIntensityMapTransform;
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`,N0=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	vUv = vec3( uv, 1 ).xy;
#endif
#ifdef USE_MAP
	vMapUv = ( mapTransform * vec3( MAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ALPHAMAP
	vAlphaMapUv = ( alphaMapTransform * vec3( ALPHAMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_LIGHTMAP
	vLightMapUv = ( lightMapTransform * vec3( LIGHTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_AOMAP
	vAoMapUv = ( aoMapTransform * vec3( AOMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_BUMPMAP
	vBumpMapUv = ( bumpMapTransform * vec3( BUMPMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_NORMALMAP
	vNormalMapUv = ( normalMapTransform * vec3( NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_DISPLACEMENTMAP
	vDisplacementMapUv = ( displacementMapTransform * vec3( DISPLACEMENTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_EMISSIVEMAP
	vEmissiveMapUv = ( emissiveMapTransform * vec3( EMISSIVEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_METALNESSMAP
	vMetalnessMapUv = ( metalnessMapTransform * vec3( METALNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ROUGHNESSMAP
	vRoughnessMapUv = ( roughnessMapTransform * vec3( ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ANISOTROPYMAP
	vAnisotropyMapUv = ( anisotropyMapTransform * vec3( ANISOTROPYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOATMAP
	vClearcoatMapUv = ( clearcoatMapTransform * vec3( CLEARCOATMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	vClearcoatNormalMapUv = ( clearcoatNormalMapTransform * vec3( CLEARCOAT_NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	vClearcoatRoughnessMapUv = ( clearcoatRoughnessMapTransform * vec3( CLEARCOAT_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCEMAP
	vIridescenceMapUv = ( iridescenceMapTransform * vec3( IRIDESCENCEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	vIridescenceThicknessMapUv = ( iridescenceThicknessMapTransform * vec3( IRIDESCENCE_THICKNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_COLORMAP
	vSheenColorMapUv = ( sheenColorMapTransform * vec3( SHEEN_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	vSheenRoughnessMapUv = ( sheenRoughnessMapTransform * vec3( SHEEN_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULARMAP
	vSpecularMapUv = ( specularMapTransform * vec3( SPECULARMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_COLORMAP
	vSpecularColorMapUv = ( specularColorMapTransform * vec3( SPECULAR_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	vSpecularIntensityMapUv = ( specularIntensityMapTransform * vec3( SPECULAR_INTENSITYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_TRANSMISSIONMAP
	vTransmissionMapUv = ( transmissionMapTransform * vec3( TRANSMISSIONMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_THICKNESSMAP
	vThicknessMapUv = ( thicknessMapTransform * vec3( THICKNESSMAP_UV, 1 ) ).xy;
#endif`,F0=`#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
	vec4 worldPosition = vec4( transformed, 1.0 );
	#ifdef USE_BATCHING
		worldPosition = batchingMatrix * worldPosition;
	#endif
	#ifdef USE_INSTANCING
		worldPosition = instanceMatrix * worldPosition;
	#endif
	worldPosition = modelMatrix * worldPosition;
#endif`;const z0=`varying vec2 vUv;
uniform mat3 uvTransform;
void main() {
	vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	gl_Position = vec4( position.xy, 1.0, 1.0 );
}`,B0=`uniform sampler2D t2D;
uniform float backgroundIntensity;
varying vec2 vUv;
void main() {
	vec4 texColor = texture2D( t2D, vUv );
	#ifdef DECODE_VIDEO_TEXTURE
		texColor = vec4( mix( pow( texColor.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), texColor.rgb * 0.0773993808, vec3( lessThanEqual( texColor.rgb, vec3( 0.04045 ) ) ) ), texColor.w );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,H0=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`,G0=`#ifdef ENVMAP_TYPE_CUBE
	uniform samplerCube envMap;
#elif defined( ENVMAP_TYPE_CUBE_UV )
	uniform sampler2D envMap;
#endif
uniform float flipEnvMap;
uniform float backgroundBlurriness;
uniform float backgroundIntensity;
uniform mat3 backgroundRotation;
varying vec3 vWorldDirection;
#include <cube_uv_reflection_fragment>
void main() {
	#ifdef ENVMAP_TYPE_CUBE
		vec4 texColor = textureCube( envMap, backgroundRotation * vec3( flipEnvMap * vWorldDirection.x, vWorldDirection.yz ) );
	#elif defined( ENVMAP_TYPE_CUBE_UV )
		vec4 texColor = textureCubeUV( envMap, backgroundRotation * vWorldDirection, backgroundBlurriness );
	#else
		vec4 texColor = vec4( 0.0, 0.0, 0.0, 1.0 );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,V0=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`,W0=`uniform samplerCube tCube;
uniform float tFlip;
uniform float opacity;
varying vec3 vWorldDirection;
void main() {
	vec4 texColor = textureCube( tCube, vec3( tFlip * vWorldDirection.x, vWorldDirection.yz ) );
	gl_FragColor = texColor;
	gl_FragColor.a *= opacity;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,q0=`#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
varying vec2 vHighPrecisionZW;
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vHighPrecisionZW = gl_Position.zw;
}`,X0=`#if DEPTH_PACKING == 3200
	uniform float opacity;
#endif
#include <common>
#include <packing>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
varying vec2 vHighPrecisionZW;
void main() {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#if DEPTH_PACKING == 3200
		diffuseColor.a = opacity;
	#endif
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <logdepthbuf_fragment>
	float fragCoordZ = 0.5 * vHighPrecisionZW[0] / vHighPrecisionZW[1] + 0.5;
	#if DEPTH_PACKING == 3200
		gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );
	#elif DEPTH_PACKING == 3201
		gl_FragColor = packDepthToRGBA( fragCoordZ );
	#elif DEPTH_PACKING == 3202
		gl_FragColor = vec4( packDepthToRGB( fragCoordZ ), 1.0 );
	#elif DEPTH_PACKING == 3203
		gl_FragColor = vec4( packDepthToRG( fragCoordZ ), 0.0, 1.0 );
	#endif
}`,j0=`#define DISTANCE
varying vec3 vWorldPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <worldpos_vertex>
	#include <clipping_planes_vertex>
	vWorldPosition = worldPosition.xyz;
}`,Y0=`#define DISTANCE
uniform vec3 referencePosition;
uniform float nearDistance;
uniform float farDistance;
varying vec3 vWorldPosition;
#include <common>
#include <packing>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <clipping_planes_pars_fragment>
void main () {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	float dist = length( vWorldPosition - referencePosition );
	dist = ( dist - nearDistance ) / ( farDistance - nearDistance );
	dist = saturate( dist );
	gl_FragColor = packDepthToRGBA( dist );
}`,K0=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
}`,Z0=`uniform sampler2D tEquirect;
varying vec3 vWorldDirection;
#include <common>
void main() {
	vec3 direction = normalize( vWorldDirection );
	vec2 sampleUV = equirectUv( direction );
	gl_FragColor = texture2D( tEquirect, sampleUV );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,J0=`uniform float scale;
attribute float lineDistance;
varying float vLineDistance;
#include <common>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	vLineDistance = scale * lineDistance;
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`,Q0=`uniform vec3 diffuse;
uniform float opacity;
uniform float dashSize;
uniform float totalSize;
varying float vLineDistance;
#include <common>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	if ( mod( vLineDistance, totalSize ) > dashSize ) {
		discard;
	}
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,tv=`#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinbase_vertex>
		#include <skinnormal_vertex>
		#include <defaultnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <fog_vertex>
}`,ev=`uniform vec3 diffuse;
uniform float opacity;
#ifndef FLAT_SHADED
	varying vec3 vNormal;
#endif
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;
	#else
		reflectedLight.indirectDiffuse += vec3( 1.0 );
	#endif
	#include <aomap_fragment>
	reflectedLight.indirectDiffuse *= diffuseColor.rgb;
	vec3 outgoingLight = reflectedLight.indirectDiffuse;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,nv=`#define LAMBERT
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,iv=`#define LAMBERT
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_lambert_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_lambert_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,av=`#define MATCAP
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <displacementmap_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
	vViewPosition = - mvPosition.xyz;
}`,sv=`#define MATCAP
uniform vec3 diffuse;
uniform float opacity;
uniform sampler2D matcap;
varying vec3 vViewPosition;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	vec3 viewDir = normalize( vViewPosition );
	vec3 x = normalize( vec3( viewDir.z, 0.0, - viewDir.x ) );
	vec3 y = cross( viewDir, x );
	vec2 uv = vec2( dot( x, normal ), dot( y, normal ) ) * 0.495 + 0.5;
	#ifdef USE_MATCAP
		vec4 matcapColor = texture2D( matcap, uv );
	#else
		vec4 matcapColor = vec4( vec3( mix( 0.2, 0.8, uv.y ) ), 1.0 );
	#endif
	vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,rv=`#define NORMAL
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	vViewPosition = - mvPosition.xyz;
#endif
}`,ov=`#define NORMAL
uniform float opacity;
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <packing>
#include <uv_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( 0.0, 0.0, 0.0, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	gl_FragColor = vec4( packNormalToRGB( normal ), diffuseColor.a );
	#ifdef OPAQUE
		gl_FragColor.a = 1.0;
	#endif
}`,lv=`#define PHONG
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,cv=`#define PHONG
uniform vec3 diffuse;
uniform vec3 emissive;
uniform vec3 specular;
uniform float shininess;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_phong_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_phong_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,uv=`#define STANDARD
varying vec3 vViewPosition;
#ifdef USE_TRANSMISSION
	varying vec3 vWorldPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
#ifdef USE_TRANSMISSION
	vWorldPosition = worldPosition.xyz;
#endif
}`,dv=`#define STANDARD
#ifdef PHYSICAL
	#define IOR
	#define USE_SPECULAR
#endif
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float roughness;
uniform float metalness;
uniform float opacity;
#ifdef IOR
	uniform float ior;
#endif
#ifdef USE_SPECULAR
	uniform float specularIntensity;
	uniform vec3 specularColor;
	#ifdef USE_SPECULAR_COLORMAP
		uniform sampler2D specularColorMap;
	#endif
	#ifdef USE_SPECULAR_INTENSITYMAP
		uniform sampler2D specularIntensityMap;
	#endif
#endif
#ifdef USE_CLEARCOAT
	uniform float clearcoat;
	uniform float clearcoatRoughness;
#endif
#ifdef USE_DISPERSION
	uniform float dispersion;
#endif
#ifdef USE_IRIDESCENCE
	uniform float iridescence;
	uniform float iridescenceIOR;
	uniform float iridescenceThicknessMinimum;
	uniform float iridescenceThicknessMaximum;
#endif
#ifdef USE_SHEEN
	uniform vec3 sheenColor;
	uniform float sheenRoughness;
	#ifdef USE_SHEEN_COLORMAP
		uniform sampler2D sheenColorMap;
	#endif
	#ifdef USE_SHEEN_ROUGHNESSMAP
		uniform sampler2D sheenRoughnessMap;
	#endif
#endif
#ifdef USE_ANISOTROPY
	uniform vec2 anisotropyVector;
	#ifdef USE_ANISOTROPYMAP
		uniform sampler2D anisotropyMap;
	#endif
#endif
varying vec3 vViewPosition;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <iridescence_fragment>
#include <cube_uv_reflection_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_physical_pars_fragment>
#include <transmission_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <clearcoat_pars_fragment>
#include <iridescence_pars_fragment>
#include <roughnessmap_pars_fragment>
#include <metalnessmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <roughnessmap_fragment>
	#include <metalnessmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <clearcoat_normal_fragment_begin>
	#include <clearcoat_normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_physical_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
	vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
	#include <transmission_fragment>
	vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
	#ifdef USE_SHEEN
		float sheenEnergyComp = 1.0 - 0.157 * max3( material.sheenColor );
		outgoingLight = outgoingLight * sheenEnergyComp + sheenSpecularDirect + sheenSpecularIndirect;
	#endif
	#ifdef USE_CLEARCOAT
		float dotNVcc = saturate( dot( geometryClearcoatNormal, geometryViewDir ) );
		vec3 Fcc = F_Schlick( material.clearcoatF0, material.clearcoatF90, dotNVcc );
		outgoingLight = outgoingLight * ( 1.0 - material.clearcoat * Fcc ) + ( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat;
	#endif
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,hv=`#define TOON
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,fv=`#define TOON
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <gradientmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_toon_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_toon_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,pv=`uniform float size;
uniform float scale;
#include <common>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
#ifdef USE_POINTS_UV
	varying vec2 vUv;
	uniform mat3 uvTransform;
#endif
void main() {
	#ifdef USE_POINTS_UV
		vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	#endif
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	gl_PointSize = size;
	#ifdef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) gl_PointSize *= ( scale / - mvPosition.z );
	#endif
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <fog_vertex>
}`,mv=`uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <color_pars_fragment>
#include <map_particle_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_particle_fragment>
	#include <color_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,gv=`#include <common>
#include <batching_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <shadowmap_pars_vertex>
void main() {
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,vv=`uniform vec3 color;
uniform float opacity;
#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <logdepthbuf_pars_fragment>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
void main() {
	#include <logdepthbuf_fragment>
	gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`,_v=`uniform float rotation;
uniform vec2 center;
#include <common>
#include <uv_pars_vertex>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	vec4 mvPosition = modelViewMatrix[ 3 ];
	vec2 scale = vec2( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ) );
	#ifndef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) scale *= - mvPosition.z;
	#endif
	vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale;
	vec2 rotatedPosition;
	rotatedPosition.x = cos( rotation ) * alignedPosition.x - sin( rotation ) * alignedPosition.y;
	rotatedPosition.y = sin( rotation ) * alignedPosition.x + cos( rotation ) * alignedPosition.y;
	mvPosition.xy += rotatedPosition;
	gl_Position = projectionMatrix * mvPosition;
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`,yv=`uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`,ee={alphahash_fragment:Bm,alphahash_pars_fragment:Hm,alphamap_fragment:Gm,alphamap_pars_fragment:Vm,alphatest_fragment:Wm,alphatest_pars_fragment:qm,aomap_fragment:Xm,aomap_pars_fragment:jm,batching_pars_vertex:Ym,batching_vertex:Km,begin_vertex:Zm,beginnormal_vertex:Jm,bsdfs:Qm,iridescence_fragment:tg,bumpmap_pars_fragment:eg,clipping_planes_fragment:ng,clipping_planes_pars_fragment:ig,clipping_planes_pars_vertex:ag,clipping_planes_vertex:sg,color_fragment:rg,color_pars_fragment:og,color_pars_vertex:lg,color_vertex:cg,common:ug,cube_uv_reflection_fragment:dg,defaultnormal_vertex:hg,displacementmap_pars_vertex:fg,displacementmap_vertex:pg,emissivemap_fragment:mg,emissivemap_pars_fragment:gg,colorspace_fragment:vg,colorspace_pars_fragment:_g,envmap_fragment:yg,envmap_common_pars_fragment:bg,envmap_pars_fragment:xg,envmap_pars_vertex:Mg,envmap_physical_pars_fragment:Dg,envmap_vertex:Sg,fog_vertex:Eg,fog_pars_vertex:wg,fog_fragment:Tg,fog_pars_fragment:Ag,gradientmap_pars_fragment:kg,lightmap_pars_fragment:Rg,lights_lambert_fragment:Cg,lights_lambert_pars_fragment:Pg,lights_pars_begin:Lg,lights_toon_fragment:$g,lights_toon_pars_fragment:Ig,lights_phong_fragment:Ug,lights_phong_pars_fragment:Og,lights_physical_fragment:Ng,lights_physical_pars_fragment:Fg,lights_fragment_begin:zg,lights_fragment_maps:Bg,lights_fragment_end:Hg,logdepthbuf_fragment:Gg,logdepthbuf_pars_fragment:Vg,logdepthbuf_pars_vertex:Wg,logdepthbuf_vertex:qg,map_fragment:Xg,map_pars_fragment:jg,map_particle_fragment:Yg,map_particle_pars_fragment:Kg,metalnessmap_fragment:Zg,metalnessmap_pars_fragment:Jg,morphinstance_vertex:Qg,morphcolor_vertex:t0,morphnormal_vertex:e0,morphtarget_pars_vertex:n0,morphtarget_vertex:i0,normal_fragment_begin:a0,normal_fragment_maps:s0,normal_pars_fragment:r0,normal_pars_vertex:o0,normal_vertex:l0,normalmap_pars_fragment:c0,clearcoat_normal_fragment_begin:u0,clearcoat_normal_fragment_maps:d0,clearcoat_pars_fragment:h0,iridescence_pars_fragment:f0,opaque_fragment:p0,packing:m0,premultiplied_alpha_fragment:g0,project_vertex:v0,dithering_fragment:_0,dithering_pars_fragment:y0,roughnessmap_fragment:b0,roughnessmap_pars_fragment:x0,shadowmap_pars_fragment:M0,shadowmap_pars_vertex:S0,shadowmap_vertex:E0,shadowmask_pars_fragment:w0,skinbase_vertex:T0,skinning_pars_vertex:A0,skinning_vertex:k0,skinnormal_vertex:R0,specularmap_fragment:C0,specularmap_pars_fragment:P0,tonemapping_fragment:L0,tonemapping_pars_fragment:D0,transmission_fragment:$0,transmission_pars_fragment:I0,uv_pars_fragment:U0,uv_pars_vertex:O0,uv_vertex:N0,worldpos_vertex:F0,background_vert:z0,background_frag:B0,backgroundCube_vert:H0,backgroundCube_frag:G0,cube_vert:V0,cube_frag:W0,depth_vert:q0,depth_frag:X0,distanceRGBA_vert:j0,distanceRGBA_frag:Y0,equirect_vert:K0,equirect_frag:Z0,linedashed_vert:J0,linedashed_frag:Q0,meshbasic_vert:tv,meshbasic_frag:ev,meshlambert_vert:nv,meshlambert_frag:iv,meshmatcap_vert:av,meshmatcap_frag:sv,meshnormal_vert:rv,meshnormal_frag:ov,meshphong_vert:lv,meshphong_frag:cv,meshphysical_vert:uv,meshphysical_frag:dv,meshtoon_vert:hv,meshtoon_frag:fv,points_vert:pv,points_frag:mv,shadow_vert:gv,shadow_frag:vv,sprite_vert:_v,sprite_frag:yv},_t={common:{diffuse:{value:new le(16777215)},opacity:{value:1},map:{value:null},mapTransform:{value:new Jt},alphaMap:{value:null},alphaMapTransform:{value:new Jt},alphaTest:{value:0}},specularmap:{specularMap:{value:null},specularMapTransform:{value:new Jt}},envmap:{envMap:{value:null},envMapRotation:{value:new Jt},flipEnvMap:{value:-1},reflectivity:{value:1},ior:{value:1.5},refractionRatio:{value:.98}},aomap:{aoMap:{value:null},aoMapIntensity:{value:1},aoMapTransform:{value:new Jt}},lightmap:{lightMap:{value:null},lightMapIntensity:{value:1},lightMapTransform:{value:new Jt}},bumpmap:{bumpMap:{value:null},bumpMapTransform:{value:new Jt},bumpScale:{value:1}},normalmap:{normalMap:{value:null},normalMapTransform:{value:new Jt},normalScale:{value:new yt(1,1)}},displacementmap:{displacementMap:{value:null},displacementMapTransform:{value:new Jt},displacementScale:{value:1},displacementBias:{value:0}},emissivemap:{emissiveMap:{value:null},emissiveMapTransform:{value:new Jt}},metalnessmap:{metalnessMap:{value:null},metalnessMapTransform:{value:new Jt}},roughnessmap:{roughnessMap:{value:null},roughnessMapTransform:{value:new Jt}},gradientmap:{gradientMap:{value:null}},fog:{fogDensity:{value:25e-5},fogNear:{value:1},fogFar:{value:2e3},fogColor:{value:new le(16777215)}},lights:{ambientLightColor:{value:[]},lightProbe:{value:[]},directionalLights:{value:[],properties:{direction:{},color:{}}},directionalLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},directionalShadowMap:{value:[]},directionalShadowMatrix:{value:[]},spotLights:{value:[],properties:{color:{},position:{},direction:{},distance:{},coneCos:{},penumbraCos:{},decay:{}}},spotLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},spotLightMap:{value:[]},spotShadowMap:{value:[]},spotLightMatrix:{value:[]},pointLights:{value:[],properties:{color:{},position:{},decay:{},distance:{}}},pointLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{},shadowCameraNear:{},shadowCameraFar:{}}},pointShadowMap:{value:[]},pointShadowMatrix:{value:[]},hemisphereLights:{value:[],properties:{direction:{},skyColor:{},groundColor:{}}},rectAreaLights:{value:[],properties:{color:{},position:{},width:{},height:{}}},ltc_1:{value:null},ltc_2:{value:null}},points:{diffuse:{value:new le(16777215)},opacity:{value:1},size:{value:1},scale:{value:1},map:{value:null},alphaMap:{value:null},alphaMapTransform:{value:new Jt},alphaTest:{value:0},uvTransform:{value:new Jt}},sprite:{diffuse:{value:new le(16777215)},opacity:{value:1},center:{value:new yt(.5,.5)},rotation:{value:0},map:{value:null},mapTransform:{value:new Jt},alphaMap:{value:null},alphaMapTransform:{value:new Jt},alphaTest:{value:0}}},di={basic:{uniforms:vn([_t.common,_t.specularmap,_t.envmap,_t.aomap,_t.lightmap,_t.fog]),vertexShader:ee.meshbasic_vert,fragmentShader:ee.meshbasic_frag},lambert:{uniforms:vn([_t.common,_t.specularmap,_t.envmap,_t.aomap,_t.lightmap,_t.emissivemap,_t.bumpmap,_t.normalmap,_t.displacementmap,_t.fog,_t.lights,{emissive:{value:new le(0)}}]),vertexShader:ee.meshlambert_vert,fragmentShader:ee.meshlambert_frag},phong:{uniforms:vn([_t.common,_t.specularmap,_t.envmap,_t.aomap,_t.lightmap,_t.emissivemap,_t.bumpmap,_t.normalmap,_t.displacementmap,_t.fog,_t.lights,{emissive:{value:new le(0)},specular:{value:new le(1118481)},shininess:{value:30}}]),vertexShader:ee.meshphong_vert,fragmentShader:ee.meshphong_frag},standard:{uniforms:vn([_t.common,_t.envmap,_t.aomap,_t.lightmap,_t.emissivemap,_t.bumpmap,_t.normalmap,_t.displacementmap,_t.roughnessmap,_t.metalnessmap,_t.fog,_t.lights,{emissive:{value:new le(0)},roughness:{value:1},metalness:{value:0},envMapIntensity:{value:1}}]),vertexShader:ee.meshphysical_vert,fragmentShader:ee.meshphysical_frag},toon:{uniforms:vn([_t.common,_t.aomap,_t.lightmap,_t.emissivemap,_t.bumpmap,_t.normalmap,_t.displacementmap,_t.gradientmap,_t.fog,_t.lights,{emissive:{value:new le(0)}}]),vertexShader:ee.meshtoon_vert,fragmentShader:ee.meshtoon_frag},matcap:{uniforms:vn([_t.common,_t.bumpmap,_t.normalmap,_t.displacementmap,_t.fog,{matcap:{value:null}}]),vertexShader:ee.meshmatcap_vert,fragmentShader:ee.meshmatcap_frag},points:{uniforms:vn([_t.points,_t.fog]),vertexShader:ee.points_vert,fragmentShader:ee.points_frag},dashed:{uniforms:vn([_t.common,_t.fog,{scale:{value:1},dashSize:{value:1},totalSize:{value:2}}]),vertexShader:ee.linedashed_vert,fragmentShader:ee.linedashed_frag},depth:{uniforms:vn([_t.common,_t.displacementmap]),vertexShader:ee.depth_vert,fragmentShader:ee.depth_frag},normal:{uniforms:vn([_t.common,_t.bumpmap,_t.normalmap,_t.displacementmap,{opacity:{value:1}}]),vertexShader:ee.meshnormal_vert,fragmentShader:ee.meshnormal_frag},sprite:{uniforms:vn([_t.sprite,_t.fog]),vertexShader:ee.sprite_vert,fragmentShader:ee.sprite_frag},background:{uniforms:{uvTransform:{value:new Jt},t2D:{value:null},backgroundIntensity:{value:1}},vertexShader:ee.background_vert,fragmentShader:ee.background_frag},backgroundCube:{uniforms:{envMap:{value:null},flipEnvMap:{value:-1},backgroundBlurriness:{value:0},backgroundIntensity:{value:1},backgroundRotation:{value:new Jt}},vertexShader:ee.backgroundCube_vert,fragmentShader:ee.backgroundCube_frag},cube:{uniforms:{tCube:{value:null},tFlip:{value:-1},opacity:{value:1}},vertexShader:ee.cube_vert,fragmentShader:ee.cube_frag},equirect:{uniforms:{tEquirect:{value:null}},vertexShader:ee.equirect_vert,fragmentShader:ee.equirect_frag},distanceRGBA:{uniforms:vn([_t.common,_t.displacementmap,{referencePosition:{value:new $},nearDistance:{value:1},farDistance:{value:1e3}}]),vertexShader:ee.distanceRGBA_vert,fragmentShader:ee.distanceRGBA_frag},shadow:{uniforms:vn([_t.lights,_t.fog,{color:{value:new le(0)},opacity:{value:1}}]),vertexShader:ee.shadow_vert,fragmentShader:ee.shadow_frag}};di.physical={uniforms:vn([di.standard.uniforms,{clearcoat:{value:0},clearcoatMap:{value:null},clearcoatMapTransform:{value:new Jt},clearcoatNormalMap:{value:null},clearcoatNormalMapTransform:{value:new Jt},clearcoatNormalScale:{value:new yt(1,1)},clearcoatRoughness:{value:0},clearcoatRoughnessMap:{value:null},clearcoatRoughnessMapTransform:{value:new Jt},dispersion:{value:0},iridescence:{value:0},iridescenceMap:{value:null},iridescenceMapTransform:{value:new Jt},iridescenceIOR:{value:1.3},iridescenceThicknessMinimum:{value:100},iridescenceThicknessMaximum:{value:400},iridescenceThicknessMap:{value:null},iridescenceThicknessMapTransform:{value:new Jt},sheen:{value:0},sheenColor:{value:new le(0)},sheenColorMap:{value:null},sheenColorMapTransform:{value:new Jt},sheenRoughness:{value:1},sheenRoughnessMap:{value:null},sheenRoughnessMapTransform:{value:new Jt},transmission:{value:0},transmissionMap:{value:null},transmissionMapTransform:{value:new Jt},transmissionSamplerSize:{value:new yt},transmissionSamplerMap:{value:null},thickness:{value:0},thicknessMap:{value:null},thicknessMapTransform:{value:new Jt},attenuationDistance:{value:0},attenuationColor:{value:new le(0)},specularColor:{value:new le(1,1,1)},specularColorMap:{value:null},specularColorMapTransform:{value:new Jt},specularIntensity:{value:1},specularIntensityMap:{value:null},specularIntensityMapTransform:{value:new Jt},anisotropyVector:{value:new yt},anisotropyMap:{value:null},anisotropyMapTransform:{value:new Jt}}]),vertexShader:ee.meshphysical_vert,fragmentShader:ee.meshphysical_frag};const Kr={r:0,b:0,g:0},ua=new _i,bv=new fe;function xv(n,t,e,i,a,s,r){const o=new le(0);let c=s===!0?0:1,u,l,d=null,m=0,f=null;function g(T){let M=T.isScene===!0?T.background:null;return M&&M.isTexture&&(M=(T.backgroundBlurriness>0?e:t).get(M)),M}function _(T){let M=!1;const b=g(T);b===null?p(o,c):b&&b.isColor&&(p(b,1),M=!0);const U=n.xr.getEnvironmentBlendMode();U==="additive"?i.buffers.color.setClear(0,0,0,1,r):U==="alpha-blend"&&i.buffers.color.setClear(0,0,0,0,r),(n.autoClear||M)&&(i.buffers.depth.setTest(!0),i.buffers.depth.setMask(!0),i.buffers.color.setMask(!0),n.clear(n.autoClearColor,n.autoClearDepth,n.autoClearStencil))}function v(T,M){const b=g(M);b&&(b.isCubeTexture||b.mapping===$o)?(l===void 0&&(l=new Ft(new dn(1,1,1),new ia({name:"BackgroundCubeMaterial",uniforms:bs(di.backgroundCube.uniforms),vertexShader:di.backgroundCube.vertexShader,fragmentShader:di.backgroundCube.fragmentShader,side:En,depthTest:!1,depthWrite:!1,fog:!1})),l.geometry.deleteAttribute("normal"),l.geometry.deleteAttribute("uv"),l.onBeforeRender=function(U,R,L){this.matrixWorld.copyPosition(L.matrixWorld)},Object.defineProperty(l.material,"envMap",{get:function(){return this.uniforms.envMap.value}}),a.update(l)),ua.copy(M.backgroundRotation),ua.x*=-1,ua.y*=-1,ua.z*=-1,b.isCubeTexture&&b.isRenderTargetTexture===!1&&(ua.y*=-1,ua.z*=-1),l.material.uniforms.envMap.value=b,l.material.uniforms.flipEnvMap.value=b.isCubeTexture&&b.isRenderTargetTexture===!1?-1:1,l.material.uniforms.backgroundBlurriness.value=M.backgroundBlurriness,l.material.uniforms.backgroundIntensity.value=M.backgroundIntensity,l.material.uniforms.backgroundRotation.value.setFromMatrix4(bv.makeRotationFromEuler(ua)),l.material.toneMapped=de.getTransfer(b.colorSpace)!==Me,(d!==b||m!==b.version||f!==n.toneMapping)&&(l.material.needsUpdate=!0,d=b,m=b.version,f=n.toneMapping),l.layers.enableAll(),T.unshift(l,l.geometry,l.material,0,0,null)):b&&b.isTexture&&(u===void 0&&(u=new Ft(new Ta(2,2),new ia({name:"BackgroundMaterial",uniforms:bs(di.background.uniforms),vertexShader:di.background.vertexShader,fragmentShader:di.background.fragmentShader,side:na,depthTest:!1,depthWrite:!1,fog:!1})),u.geometry.deleteAttribute("normal"),Object.defineProperty(u.material,"map",{get:function(){return this.uniforms.t2D.value}}),a.update(u)),u.material.uniforms.t2D.value=b,u.material.uniforms.backgroundIntensity.value=M.backgroundIntensity,u.material.toneMapped=de.getTransfer(b.colorSpace)!==Me,b.matrixAutoUpdate===!0&&b.updateMatrix(),u.material.uniforms.uvTransform.value.copy(b.matrix),(d!==b||m!==b.version||f!==n.toneMapping)&&(u.material.needsUpdate=!0,d=b,m=b.version,f=n.toneMapping),u.layers.enableAll(),T.unshift(u,u.geometry,u.material,0,0,null))}function p(T,M){T.getRGB(Kr,Yh(n)),i.buffers.color.setClear(Kr.r,Kr.g,Kr.b,M,r)}return{getClearColor:function(){return o},setClearColor:function(T,M=1){o.set(T),c=M,p(o,c)},getClearAlpha:function(){return c},setClearAlpha:function(T){c=T,p(o,c)},render:_,addToRenderList:v}}function Mv(n,t){const e=n.getParameter(n.MAX_VERTEX_ATTRIBS),i={},a=m(null);let s=a,r=!1;function o(E,w,z,V,j){let Q=!1;const Y=d(V,z,w);s!==Y&&(s=Y,u(s.object)),Q=f(E,V,z,j),Q&&g(E,V,z,j),j!==null&&t.update(j,n.ELEMENT_ARRAY_BUFFER),(Q||r)&&(r=!1,b(E,w,z,V),j!==null&&n.bindBuffer(n.ELEMENT_ARRAY_BUFFER,t.get(j).buffer))}function c(){return n.createVertexArray()}function u(E){return n.bindVertexArray(E)}function l(E){return n.deleteVertexArray(E)}function d(E,w,z){const V=z.wireframe===!0;let j=i[E.id];j===void 0&&(j={},i[E.id]=j);let Q=j[w.id];Q===void 0&&(Q={},j[w.id]=Q);let Y=Q[V];return Y===void 0&&(Y=m(c()),Q[V]=Y),Y}function m(E){const w=[],z=[],V=[];for(let j=0;j<e;j++)w[j]=0,z[j]=0,V[j]=0;return{geometry:null,program:null,wireframe:!1,newAttributes:w,enabledAttributes:z,attributeDivisors:V,object:E,attributes:{},index:null}}function f(E,w,z,V){const j=s.attributes,Q=w.attributes;let Y=0;const ut=z.getAttributes();for(const B in ut)if(ut[B].location>=0){const Et=j[B];let Dt=Q[B];if(Dt===void 0&&(B==="instanceMatrix"&&E.instanceMatrix&&(Dt=E.instanceMatrix),B==="instanceColor"&&E.instanceColor&&(Dt=E.instanceColor)),Et===void 0||Et.attribute!==Dt||Dt&&Et.data!==Dt.data)return!0;Y++}return s.attributesNum!==Y||s.index!==V}function g(E,w,z,V){const j={},Q=w.attributes;let Y=0;const ut=z.getAttributes();for(const B in ut)if(ut[B].location>=0){let Et=Q[B];Et===void 0&&(B==="instanceMatrix"&&E.instanceMatrix&&(Et=E.instanceMatrix),B==="instanceColor"&&E.instanceColor&&(Et=E.instanceColor));const Dt={};Dt.attribute=Et,Et&&Et.data&&(Dt.data=Et.data),j[B]=Dt,Y++}s.attributes=j,s.attributesNum=Y,s.index=V}function _(){const E=s.newAttributes;for(let w=0,z=E.length;w<z;w++)E[w]=0}function v(E){p(E,0)}function p(E,w){const z=s.newAttributes,V=s.enabledAttributes,j=s.attributeDivisors;z[E]=1,V[E]===0&&(n.enableVertexAttribArray(E),V[E]=1),j[E]!==w&&(n.vertexAttribDivisor(E,w),j[E]=w)}function T(){const E=s.newAttributes,w=s.enabledAttributes;for(let z=0,V=w.length;z<V;z++)w[z]!==E[z]&&(n.disableVertexAttribArray(z),w[z]=0)}function M(E,w,z,V,j,Q,Y){Y===!0?n.vertexAttribIPointer(E,w,z,j,Q):n.vertexAttribPointer(E,w,z,V,j,Q)}function b(E,w,z,V){_();const j=V.attributes,Q=z.getAttributes(),Y=w.defaultAttributeValues;for(const ut in Q){const B=Q[ut];if(B.location>=0){let ft=j[ut];if(ft===void 0&&(ut==="instanceMatrix"&&E.instanceMatrix&&(ft=E.instanceMatrix),ut==="instanceColor"&&E.instanceColor&&(ft=E.instanceColor)),ft!==void 0){const Et=ft.normalized,Dt=ft.itemSize,Ht=t.get(ft);if(Ht===void 0)continue;const Zt=Ht.buffer,et=Ht.type,dt=Ht.bytesPerElement,Pt=et===n.INT||et===n.UNSIGNED_INT||ft.gpuType===qc;if(ft.isInterleavedBufferAttribute){const vt=ft.data,Nt=vt.stride,Gt=ft.offset;if(vt.isInstancedInterleavedBuffer){for(let jt=0;jt<B.locationSize;jt++)p(B.location+jt,vt.meshPerAttribute);E.isInstancedMesh!==!0&&V._maxInstanceCount===void 0&&(V._maxInstanceCount=vt.meshPerAttribute*vt.count)}else for(let jt=0;jt<B.locationSize;jt++)v(B.location+jt);n.bindBuffer(n.ARRAY_BUFFER,Zt);for(let jt=0;jt<B.locationSize;jt++)M(B.location+jt,Dt/B.locationSize,et,Et,Nt*dt,(Gt+Dt/B.locationSize*jt)*dt,Pt)}else{if(ft.isInstancedBufferAttribute){for(let vt=0;vt<B.locationSize;vt++)p(B.location+vt,ft.meshPerAttribute);E.isInstancedMesh!==!0&&V._maxInstanceCount===void 0&&(V._maxInstanceCount=ft.meshPerAttribute*ft.count)}else for(let vt=0;vt<B.locationSize;vt++)v(B.location+vt);n.bindBuffer(n.ARRAY_BUFFER,Zt);for(let vt=0;vt<B.locationSize;vt++)M(B.location+vt,Dt/B.locationSize,et,Et,Dt*dt,Dt/B.locationSize*vt*dt,Pt)}}else if(Y!==void 0){const Et=Y[ut];if(Et!==void 0)switch(Et.length){case 2:n.vertexAttrib2fv(B.location,Et);break;case 3:n.vertexAttrib3fv(B.location,Et);break;case 4:n.vertexAttrib4fv(B.location,Et);break;default:n.vertexAttrib1fv(B.location,Et)}}}}T()}function U(){D();for(const E in i){const w=i[E];for(const z in w){const V=w[z];for(const j in V)l(V[j].object),delete V[j];delete w[z]}delete i[E]}}function R(E){if(i[E.id]===void 0)return;const w=i[E.id];for(const z in w){const V=w[z];for(const j in V)l(V[j].object),delete V[j];delete w[z]}delete i[E.id]}function L(E){for(const w in i){const z=i[w];if(z[E.id]===void 0)continue;const V=z[E.id];for(const j in V)l(V[j].object),delete V[j];delete z[E.id]}}function D(){k(),r=!0,s!==a&&(s=a,u(s.object))}function k(){a.geometry=null,a.program=null,a.wireframe=!1}return{setup:o,reset:D,resetDefaultState:k,dispose:U,releaseStatesOfGeometry:R,releaseStatesOfProgram:L,initAttributes:_,enableAttribute:v,disableUnusedAttributes:T}}function Sv(n,t,e){let i;function a(u){i=u}function s(u,l){n.drawArrays(i,u,l),e.update(l,i,1)}function r(u,l,d){d!==0&&(n.drawArraysInstanced(i,u,l,d),e.update(l,i,d))}function o(u,l,d){if(d===0)return;t.get("WEBGL_multi_draw").multiDrawArraysWEBGL(i,u,0,l,0,d);let f=0;for(let g=0;g<d;g++)f+=l[g];e.update(f,i,1)}function c(u,l,d,m){if(d===0)return;const f=t.get("WEBGL_multi_draw");if(f===null)for(let g=0;g<u.length;g++)r(u[g],l[g],m[g]);else{f.multiDrawArraysInstancedWEBGL(i,u,0,l,0,m,0,d);let g=0;for(let _=0;_<d;_++)g+=l[_]*m[_];e.update(g,i,1)}}this.setMode=a,this.render=s,this.renderInstances=r,this.renderMultiDraw=o,this.renderMultiDrawInstances=c}function Ev(n,t,e,i){let a;function s(){if(a!==void 0)return a;if(t.has("EXT_texture_filter_anisotropic")===!0){const L=t.get("EXT_texture_filter_anisotropic");a=n.getParameter(L.MAX_TEXTURE_MAX_ANISOTROPY_EXT)}else a=0;return a}function r(L){return!(L!==oi&&i.convert(L)!==n.getParameter(n.IMPLEMENTATION_COLOR_READ_FORMAT))}function o(L){const D=L===mr&&(t.has("EXT_color_buffer_half_float")||t.has("EXT_color_buffer_float"));return!(L!==Di&&i.convert(L)!==n.getParameter(n.IMPLEMENTATION_COLOR_READ_TYPE)&&L!==pi&&!D)}function c(L){if(L==="highp"){if(n.getShaderPrecisionFormat(n.VERTEX_SHADER,n.HIGH_FLOAT).precision>0&&n.getShaderPrecisionFormat(n.FRAGMENT_SHADER,n.HIGH_FLOAT).precision>0)return"highp";L="mediump"}return L==="mediump"&&n.getShaderPrecisionFormat(n.VERTEX_SHADER,n.MEDIUM_FLOAT).precision>0&&n.getShaderPrecisionFormat(n.FRAGMENT_SHADER,n.MEDIUM_FLOAT).precision>0?"mediump":"lowp"}let u=e.precision!==void 0?e.precision:"highp";const l=c(u);l!==u&&(console.warn("THREE.WebGLRenderer:",u,"not supported, using",l,"instead."),u=l);const d=e.logarithmicDepthBuffer===!0,m=e.reverseDepthBuffer===!0&&t.has("EXT_clip_control"),f=n.getParameter(n.MAX_TEXTURE_IMAGE_UNITS),g=n.getParameter(n.MAX_VERTEX_TEXTURE_IMAGE_UNITS),_=n.getParameter(n.MAX_TEXTURE_SIZE),v=n.getParameter(n.MAX_CUBE_MAP_TEXTURE_SIZE),p=n.getParameter(n.MAX_VERTEX_ATTRIBS),T=n.getParameter(n.MAX_VERTEX_UNIFORM_VECTORS),M=n.getParameter(n.MAX_VARYING_VECTORS),b=n.getParameter(n.MAX_FRAGMENT_UNIFORM_VECTORS),U=g>0,R=n.getParameter(n.MAX_SAMPLES);return{isWebGL2:!0,getMaxAnisotropy:s,getMaxPrecision:c,textureFormatReadable:r,textureTypeReadable:o,precision:u,logarithmicDepthBuffer:d,reverseDepthBuffer:m,maxTextures:f,maxVertexTextures:g,maxTextureSize:_,maxCubemapSize:v,maxAttributes:p,maxVertexUniforms:T,maxVaryings:M,maxFragmentUniforms:b,vertexTextures:U,maxSamples:R}}function wv(n){const t=this;let e=null,i=0,a=!1,s=!1;const r=new Vi,o=new Jt,c={value:null,needsUpdate:!1};this.uniform=c,this.numPlanes=0,this.numIntersection=0,this.init=function(d,m){const f=d.length!==0||m||i!==0||a;return a=m,i=d.length,f},this.beginShadows=function(){s=!0,l(null)},this.endShadows=function(){s=!1},this.setGlobalState=function(d,m){e=l(d,m,0)},this.setState=function(d,m,f){const g=d.clippingPlanes,_=d.clipIntersection,v=d.clipShadows,p=n.get(d);if(!a||g===null||g.length===0||s&&!v)s?l(null):u();else{const T=s?0:i,M=T*4;let b=p.clippingState||null;c.value=b,b=l(g,m,M,f);for(let U=0;U!==M;++U)b[U]=e[U];p.clippingState=b,this.numIntersection=_?this.numPlanes:0,this.numPlanes+=T}};function u(){c.value!==e&&(c.value=e,c.needsUpdate=i>0),t.numPlanes=i,t.numIntersection=0}function l(d,m,f,g){const _=d!==null?d.length:0;let v=null;if(_!==0){if(v=c.value,g!==!0||v===null){const p=f+_*4,T=m.matrixWorldInverse;o.getNormalMatrix(T),(v===null||v.length<p)&&(v=new Float32Array(p));for(let M=0,b=f;M!==_;++M,b+=4)r.copy(d[M]).applyMatrix4(T,o),r.normal.toArray(v,b),v[b+3]=r.constant}c.value=v,c.needsUpdate=!0}return t.numPlanes=_,t.numIntersection=0,v}}function Tv(n){let t=new WeakMap;function e(r,o){return o===ic?r.mapping=gs:o===ac&&(r.mapping=vs),r}function i(r){if(r&&r.isTexture){const o=r.mapping;if(o===ic||o===ac)if(t.has(r)){const c=t.get(r).texture;return e(c,r.mapping)}else{const c=r.image;if(c&&c.height>0){const u=new Om(c.height);return u.fromEquirectangularTexture(n,r),t.set(r,u),r.addEventListener("dispose",a),e(u.texture,r.mapping)}else return null}}return r}function a(r){const o=r.target;o.removeEventListener("dispose",a);const c=t.get(o);c!==void 0&&(t.delete(o),c.dispose())}function s(){t=new WeakMap}return{get:i,dispose:s}}class Qh extends Kh{constructor(t=-1,e=1,i=1,a=-1,s=.1,r=2e3){super(),this.isOrthographicCamera=!0,this.type="OrthographicCamera",this.zoom=1,this.view=null,this.left=t,this.right=e,this.top=i,this.bottom=a,this.near=s,this.far=r,this.updateProjectionMatrix()}copy(t,e){return super.copy(t,e),this.left=t.left,this.right=t.right,this.top=t.top,this.bottom=t.bottom,this.near=t.near,this.far=t.far,this.zoom=t.zoom,this.view=t.view===null?null:Object.assign({},t.view),this}setViewOffset(t,e,i,a,s,r){this.view===null&&(this.view={enabled:!0,fullWidth:1,fullHeight:1,offsetX:0,offsetY:0,width:1,height:1}),this.view.enabled=!0,this.view.fullWidth=t,this.view.fullHeight=e,this.view.offsetX=i,this.view.offsetY=a,this.view.width=s,this.view.height=r,this.updateProjectionMatrix()}clearViewOffset(){this.view!==null&&(this.view.enabled=!1),this.updateProjectionMatrix()}updateProjectionMatrix(){const t=(this.right-this.left)/(2*this.zoom),e=(this.top-this.bottom)/(2*this.zoom),i=(this.right+this.left)/2,a=(this.top+this.bottom)/2;let s=i-t,r=i+t,o=a+e,c=a-e;if(this.view!==null&&this.view.enabled){const u=(this.right-this.left)/this.view.fullWidth/this.zoom,l=(this.top-this.bottom)/this.view.fullHeight/this.zoom;s+=u*this.view.offsetX,r=s+u*this.view.width,o-=l*this.view.offsetY,c=o-l*this.view.height}this.projectionMatrix.makeOrthographic(s,r,o,c,this.near,this.far,this.coordinateSystem),this.projectionMatrixInverse.copy(this.projectionMatrix).invert()}toJSON(t){const e=super.toJSON(t);return e.object.zoom=this.zoom,e.object.left=this.left,e.object.right=this.right,e.object.top=this.top,e.object.bottom=this.bottom,e.object.near=this.near,e.object.far=this.far,this.view!==null&&(e.object.view=Object.assign({},this.view)),e}}const is=4,od=[.125,.215,.35,.446,.526,.582],ya=20,El=new Qh,ld=new le;let wl=null,Tl=0,Al=0,kl=!1;const pa=(1+Math.sqrt(5))/2,Za=1/pa,cd=[new $(-pa,Za,0),new $(pa,Za,0),new $(-Za,0,pa),new $(Za,0,pa),new $(0,pa,-Za),new $(0,pa,Za),new $(-1,1,-1),new $(1,1,-1),new $(-1,1,1),new $(1,1,1)];class Dc{constructor(t){this._renderer=t,this._pingPongRenderTarget=null,this._lodMax=0,this._cubeSize=0,this._lodPlanes=[],this._sizeLods=[],this._sigmas=[],this._blurMaterial=null,this._cubemapMaterial=null,this._equirectMaterial=null,this._compileMaterial(this._blurMaterial)}fromScene(t,e=0,i=.1,a=100){wl=this._renderer.getRenderTarget(),Tl=this._renderer.getActiveCubeFace(),Al=this._renderer.getActiveMipmapLevel(),kl=this._renderer.xr.enabled,this._renderer.xr.enabled=!1,this._setSize(256);const s=this._allocateTargets();return s.depthBuffer=!0,this._sceneToCubeUV(t,i,a,s),e>0&&this._blur(s,0,0,e),this._applyPMREM(s),this._cleanup(s),s}fromEquirectangular(t,e=null){return this._fromTexture(t,e)}fromCubemap(t,e=null){return this._fromTexture(t,e)}compileCubemapShader(){this._cubemapMaterial===null&&(this._cubemapMaterial=hd(),this._compileMaterial(this._cubemapMaterial))}compileEquirectangularShader(){this._equirectMaterial===null&&(this._equirectMaterial=dd(),this._compileMaterial(this._equirectMaterial))}dispose(){this._dispose(),this._cubemapMaterial!==null&&this._cubemapMaterial.dispose(),this._equirectMaterial!==null&&this._equirectMaterial.dispose()}_setSize(t){this._lodMax=Math.floor(Math.log2(t)),this._cubeSize=Math.pow(2,this._lodMax)}_dispose(){this._blurMaterial!==null&&this._blurMaterial.dispose(),this._pingPongRenderTarget!==null&&this._pingPongRenderTarget.dispose();for(let t=0;t<this._lodPlanes.length;t++)this._lodPlanes[t].dispose()}_cleanup(t){this._renderer.setRenderTarget(wl,Tl,Al),this._renderer.xr.enabled=kl,t.scissorTest=!1,Zr(t,0,0,t.width,t.height)}_fromTexture(t,e){t.mapping===gs||t.mapping===vs?this._setSize(t.image.length===0?16:t.image[0].width||t.image[0].image.width):this._setSize(t.image.width/4),wl=this._renderer.getRenderTarget(),Tl=this._renderer.getActiveCubeFace(),Al=this._renderer.getActiveMipmapLevel(),kl=this._renderer.xr.enabled,this._renderer.xr.enabled=!1;const i=e||this._allocateTargets();return this._textureToCubeUV(t,i),this._applyPMREM(i),this._cleanup(i),i}_allocateTargets(){const t=3*Math.max(this._cubeSize,112),e=4*this._cubeSize,i={magFilter:fi,minFilter:fi,generateMipmaps:!1,type:mr,format:oi,colorSpace:Rs,depthBuffer:!1},a=ud(t,e,i);if(this._pingPongRenderTarget===null||this._pingPongRenderTarget.width!==t||this._pingPongRenderTarget.height!==e){this._pingPongRenderTarget!==null&&this._dispose(),this._pingPongRenderTarget=ud(t,e,i);const{_lodMax:s}=this;({sizeLods:this._sizeLods,lodPlanes:this._lodPlanes,sigmas:this._sigmas}=Av(s)),this._blurMaterial=kv(s,t,e)}return a}_compileMaterial(t){const e=new Ft(this._lodPlanes[0],t);this._renderer.compile(e,El)}_sceneToCubeUV(t,e,i,a){const o=new zn(90,1,e,i),c=[1,-1,1,1,1,1],u=[1,1,1,-1,-1,-1],l=this._renderer,d=l.autoClear,m=l.toneMapping;l.getClearColor(ld),l.toneMapping=Ki,l.autoClear=!1;const f=new _n({name:"PMREM.Background",side:En,depthWrite:!1,depthTest:!1}),g=new Ft(new dn,f);let _=!1;const v=t.background;v?v.isColor&&(f.color.copy(v),t.background=null,_=!0):(f.color.copy(ld),_=!0);for(let p=0;p<6;p++){const T=p%3;T===0?(o.up.set(0,c[p],0),o.lookAt(u[p],0,0)):T===1?(o.up.set(0,0,c[p]),o.lookAt(0,u[p],0)):(o.up.set(0,c[p],0),o.lookAt(0,0,u[p]));const M=this._cubeSize;Zr(a,T*M,p>2?M:0,M,M),l.setRenderTarget(a),_&&l.render(g,o),l.render(t,o)}g.geometry.dispose(),g.material.dispose(),l.toneMapping=m,l.autoClear=d,t.background=v}_textureToCubeUV(t,e){const i=this._renderer,a=t.mapping===gs||t.mapping===vs;a?(this._cubemapMaterial===null&&(this._cubemapMaterial=hd()),this._cubemapMaterial.uniforms.flipEnvMap.value=t.isRenderTargetTexture===!1?-1:1):this._equirectMaterial===null&&(this._equirectMaterial=dd());const s=a?this._cubemapMaterial:this._equirectMaterial,r=new Ft(this._lodPlanes[0],s),o=s.uniforms;o.envMap.value=t;const c=this._cubeSize;Zr(e,0,0,3*c,2*c),i.setRenderTarget(e),i.render(r,El)}_applyPMREM(t){const e=this._renderer,i=e.autoClear;e.autoClear=!1;const a=this._lodPlanes.length;for(let s=1;s<a;s++){const r=Math.sqrt(this._sigmas[s]*this._sigmas[s]-this._sigmas[s-1]*this._sigmas[s-1]),o=cd[(a-s-1)%cd.length];this._blur(t,s-1,s,r,o)}e.autoClear=i}_blur(t,e,i,a,s){const r=this._pingPongRenderTarget;this._halfBlur(t,r,e,i,a,"latitudinal",s),this._halfBlur(r,t,i,i,a,"longitudinal",s)}_halfBlur(t,e,i,a,s,r,o){const c=this._renderer,u=this._blurMaterial;r!=="latitudinal"&&r!=="longitudinal"&&console.error("blur direction must be either latitudinal or longitudinal!");const l=3,d=new Ft(this._lodPlanes[a],u),m=u.uniforms,f=this._sizeLods[i]-1,g=isFinite(s)?Math.PI/(2*f):2*Math.PI/(2*ya-1),_=s/g,v=isFinite(s)?1+Math.floor(l*_):ya;v>ya&&console.warn(`sigmaRadians, ${s}, is too large and will clip, as it requested ${v} samples when the maximum is set to ${ya}`);const p=[];let T=0;for(let L=0;L<ya;++L){const D=L/_,k=Math.exp(-D*D/2);p.push(k),L===0?T+=k:L<v&&(T+=2*k)}for(let L=0;L<p.length;L++)p[L]=p[L]/T;m.envMap.value=t.texture,m.samples.value=v,m.weights.value=p,m.latitudinal.value=r==="latitudinal",o&&(m.poleAxis.value=o);const{_lodMax:M}=this;m.dTheta.value=g,m.mipInt.value=M-i;const b=this._sizeLods[a],U=3*b*(a>M-is?a-M+is:0),R=4*(this._cubeSize-b);Zr(e,U,R,3*b,2*b),c.setRenderTarget(e),c.render(d,El)}}function Av(n){const t=[],e=[],i=[];let a=n;const s=n-is+1+od.length;for(let r=0;r<s;r++){const o=Math.pow(2,a);e.push(o);let c=1/o;r>n-is?c=od[r-n+is-1]:r===0&&(c=0),i.push(c);const u=1/(o-2),l=-u,d=1+u,m=[l,l,d,l,d,d,l,l,d,d,l,d],f=6,g=6,_=3,v=2,p=1,T=new Float32Array(_*g*f),M=new Float32Array(v*g*f),b=new Float32Array(p*g*f);for(let R=0;R<f;R++){const L=R%3*2/3-1,D=R>2?0:-1,k=[L,D,0,L+2/3,D,0,L+2/3,D+1,0,L,D,0,L+2/3,D+1,0,L,D+1,0];T.set(k,_*g*R),M.set(m,v*g*R);const E=[R,R,R,R,R,R];b.set(E,p*g*R)}const U=new Vn;U.setAttribute("position",new Yn(T,_)),U.setAttribute("uv",new Yn(M,v)),U.setAttribute("faceIndex",new Yn(b,p)),t.push(U),a>is&&a--}return{lodPlanes:t,sizeLods:e,sigmas:i}}function ud(n,t,e){const i=new Pa(n,t,e);return i.texture.mapping=$o,i.texture.name="PMREM.cubeUv",i.scissorTest=!0,i}function Zr(n,t,e,i,a){n.viewport.set(t,e,i,a),n.scissor.set(t,e,i,a)}function kv(n,t,e){const i=new Float32Array(ya),a=new $(0,1,0);return new ia({name:"SphericalGaussianBlur",defines:{n:ya,CUBEUV_TEXEL_WIDTH:1/t,CUBEUV_TEXEL_HEIGHT:1/e,CUBEUV_MAX_MIP:`${n}.0`},uniforms:{envMap:{value:null},samples:{value:1},weights:{value:i},latitudinal:{value:!1},dTheta:{value:0},mipInt:{value:0},poleAxis:{value:a}},vertexShader:eu(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			varying vec3 vOutputDirection;

			uniform sampler2D envMap;
			uniform int samples;
			uniform float weights[ n ];
			uniform bool latitudinal;
			uniform float dTheta;
			uniform float mipInt;
			uniform vec3 poleAxis;

			#define ENVMAP_TYPE_CUBE_UV
			#include <cube_uv_reflection_fragment>

			vec3 getSample( float theta, vec3 axis ) {

				float cosTheta = cos( theta );
				// Rodrigues' axis-angle rotation
				vec3 sampleDirection = vOutputDirection * cosTheta
					+ cross( axis, vOutputDirection ) * sin( theta )
					+ axis * dot( axis, vOutputDirection ) * ( 1.0 - cosTheta );

				return bilinearCubeUV( envMap, sampleDirection, mipInt );

			}

			void main() {

				vec3 axis = latitudinal ? poleAxis : cross( poleAxis, vOutputDirection );

				if ( all( equal( axis, vec3( 0.0 ) ) ) ) {

					axis = vec3( vOutputDirection.z, 0.0, - vOutputDirection.x );

				}

				axis = normalize( axis );

				gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 );
				gl_FragColor.rgb += weights[ 0 ] * getSample( 0.0, axis );

				for ( int i = 1; i < n; i++ ) {

					if ( i >= samples ) {

						break;

					}

					float theta = dTheta * float( i );
					gl_FragColor.rgb += weights[ i ] * getSample( -1.0 * theta, axis );
					gl_FragColor.rgb += weights[ i ] * getSample( theta, axis );

				}

			}
		`,blending:Yi,depthTest:!1,depthWrite:!1})}function dd(){return new ia({name:"EquirectangularToCubeUV",uniforms:{envMap:{value:null}},vertexShader:eu(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			varying vec3 vOutputDirection;

			uniform sampler2D envMap;

			#include <common>

			void main() {

				vec3 outputDirection = normalize( vOutputDirection );
				vec2 uv = equirectUv( outputDirection );

				gl_FragColor = vec4( texture2D ( envMap, uv ).rgb, 1.0 );

			}
		`,blending:Yi,depthTest:!1,depthWrite:!1})}function hd(){return new ia({name:"CubemapToCubeUV",uniforms:{envMap:{value:null},flipEnvMap:{value:-1}},vertexShader:eu(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			uniform float flipEnvMap;

			varying vec3 vOutputDirection;

			uniform samplerCube envMap;

			void main() {

				gl_FragColor = textureCube( envMap, vec3( flipEnvMap * vOutputDirection.x, vOutputDirection.yz ) );

			}
		`,blending:Yi,depthTest:!1,depthWrite:!1})}function eu(){return`

		precision mediump float;
		precision mediump int;

		attribute float faceIndex;

		varying vec3 vOutputDirection;

		// RH coordinate system; PMREM face-indexing convention
		vec3 getDirection( vec2 uv, float face ) {

			uv = 2.0 * uv - 1.0;

			vec3 direction = vec3( uv, 1.0 );

			if ( face == 0.0 ) {

				direction = direction.zyx; // ( 1, v, u ) pos x

			} else if ( face == 1.0 ) {

				direction = direction.xzy;
				direction.xz *= -1.0; // ( -u, 1, -v ) pos y

			} else if ( face == 2.0 ) {

				direction.x *= -1.0; // ( -u, v, 1 ) pos z

			} else if ( face == 3.0 ) {

				direction = direction.zyx;
				direction.xz *= -1.0; // ( -1, v, -u ) neg x

			} else if ( face == 4.0 ) {

				direction = direction.xzy;
				direction.xy *= -1.0; // ( -u, -1, v ) neg y

			} else if ( face == 5.0 ) {

				direction.z *= -1.0; // ( u, v, -1 ) neg z

			}

			return direction;

		}

		void main() {

			vOutputDirection = getDirection( uv, faceIndex );
			gl_Position = vec4( position, 1.0 );

		}
	`}function Rv(n){let t=new WeakMap,e=null;function i(o){if(o&&o.isTexture){const c=o.mapping,u=c===ic||c===ac,l=c===gs||c===vs;if(u||l){let d=t.get(o);const m=d!==void 0?d.texture.pmremVersion:0;if(o.isRenderTargetTexture&&o.pmremVersion!==m)return e===null&&(e=new Dc(n)),d=u?e.fromEquirectangular(o,d):e.fromCubemap(o,d),d.texture.pmremVersion=o.pmremVersion,t.set(o,d),d.texture;if(d!==void 0)return d.texture;{const f=o.image;return u&&f&&f.height>0||l&&f&&a(f)?(e===null&&(e=new Dc(n)),d=u?e.fromEquirectangular(o):e.fromCubemap(o),d.texture.pmremVersion=o.pmremVersion,t.set(o,d),o.addEventListener("dispose",s),d.texture):null}}}return o}function a(o){let c=0;const u=6;for(let l=0;l<u;l++)o[l]!==void 0&&c++;return c===u}function s(o){const c=o.target;c.removeEventListener("dispose",s);const u=t.get(c);u!==void 0&&(t.delete(c),u.dispose())}function r(){t=new WeakMap,e!==null&&(e.dispose(),e=null)}return{get:i,dispose:r}}function Cv(n){const t={};function e(i){if(t[i]!==void 0)return t[i];let a;switch(i){case"WEBGL_depth_texture":a=n.getExtension("WEBGL_depth_texture")||n.getExtension("MOZ_WEBGL_depth_texture")||n.getExtension("WEBKIT_WEBGL_depth_texture");break;case"EXT_texture_filter_anisotropic":a=n.getExtension("EXT_texture_filter_anisotropic")||n.getExtension("MOZ_EXT_texture_filter_anisotropic")||n.getExtension("WEBKIT_EXT_texture_filter_anisotropic");break;case"WEBGL_compressed_texture_s3tc":a=n.getExtension("WEBGL_compressed_texture_s3tc")||n.getExtension("MOZ_WEBGL_compressed_texture_s3tc")||n.getExtension("WEBKIT_WEBGL_compressed_texture_s3tc");break;case"WEBGL_compressed_texture_pvrtc":a=n.getExtension("WEBGL_compressed_texture_pvrtc")||n.getExtension("WEBKIT_WEBGL_compressed_texture_pvrtc");break;default:a=n.getExtension(i)}return t[i]=a,a}return{has:function(i){return e(i)!==null},init:function(){e("EXT_color_buffer_float"),e("WEBGL_clip_cull_distance"),e("OES_texture_float_linear"),e("EXT_color_buffer_half_float"),e("WEBGL_multisampled_render_to_texture"),e("WEBGL_render_shared_exponent")},get:function(i){const a=e(i);return a===null&&Ks("THREE.WebGLRenderer: "+i+" extension not supported."),a}}}function Pv(n,t,e,i){const a={},s=new WeakMap;function r(d){const m=d.target;m.index!==null&&t.remove(m.index);for(const g in m.attributes)t.remove(m.attributes[g]);for(const g in m.morphAttributes){const _=m.morphAttributes[g];for(let v=0,p=_.length;v<p;v++)t.remove(_[v])}m.removeEventListener("dispose",r),delete a[m.id];const f=s.get(m);f&&(t.remove(f),s.delete(m)),i.releaseStatesOfGeometry(m),m.isInstancedBufferGeometry===!0&&delete m._maxInstanceCount,e.memory.geometries--}function o(d,m){return a[m.id]===!0||(m.addEventListener("dispose",r),a[m.id]=!0,e.memory.geometries++),m}function c(d){const m=d.attributes;for(const g in m)t.update(m[g],n.ARRAY_BUFFER);const f=d.morphAttributes;for(const g in f){const _=f[g];for(let v=0,p=_.length;v<p;v++)t.update(_[v],n.ARRAY_BUFFER)}}function u(d){const m=[],f=d.index,g=d.attributes.position;let _=0;if(f!==null){const T=f.array;_=f.version;for(let M=0,b=T.length;M<b;M+=3){const U=T[M+0],R=T[M+1],L=T[M+2];m.push(U,R,R,L,L,U)}}else if(g!==void 0){const T=g.array;_=g.version;for(let M=0,b=T.length/3-1;M<b;M+=3){const U=M+0,R=M+1,L=M+2;m.push(U,R,R,L,L,U)}}else return;const v=new(Gh(m)?jh:Xh)(m,1);v.version=_;const p=s.get(d);p&&t.remove(p),s.set(d,v)}function l(d){const m=s.get(d);if(m){const f=d.index;f!==null&&m.version<f.version&&u(d)}else u(d);return s.get(d)}return{get:o,update:c,getWireframeAttribute:l}}function Lv(n,t,e){let i;function a(m){i=m}let s,r;function o(m){s=m.type,r=m.bytesPerElement}function c(m,f){n.drawElements(i,f,s,m*r),e.update(f,i,1)}function u(m,f,g){g!==0&&(n.drawElementsInstanced(i,f,s,m*r,g),e.update(f,i,g))}function l(m,f,g){if(g===0)return;t.get("WEBGL_multi_draw").multiDrawElementsWEBGL(i,f,0,s,m,0,g);let v=0;for(let p=0;p<g;p++)v+=f[p];e.update(v,i,1)}function d(m,f,g,_){if(g===0)return;const v=t.get("WEBGL_multi_draw");if(v===null)for(let p=0;p<m.length;p++)u(m[p]/r,f[p],_[p]);else{v.multiDrawElementsInstancedWEBGL(i,f,0,s,m,0,_,0,g);let p=0;for(let T=0;T<g;T++)p+=f[T]*_[T];e.update(p,i,1)}}this.setMode=a,this.setIndex=o,this.render=c,this.renderInstances=u,this.renderMultiDraw=l,this.renderMultiDrawInstances=d}function Dv(n){const t={geometries:0,textures:0},e={frame:0,calls:0,triangles:0,points:0,lines:0};function i(s,r,o){switch(e.calls++,r){case n.TRIANGLES:e.triangles+=o*(s/3);break;case n.LINES:e.lines+=o*(s/2);break;case n.LINE_STRIP:e.lines+=o*(s-1);break;case n.LINE_LOOP:e.lines+=o*s;break;case n.POINTS:e.points+=o*s;break;default:console.error("THREE.WebGLInfo: Unknown draw mode:",r);break}}function a(){e.calls=0,e.triangles=0,e.points=0,e.lines=0}return{memory:t,render:e,programs:null,autoReset:!0,reset:a,update:i}}function $v(n,t,e){const i=new WeakMap,a=new Ee;function s(r,o,c){const u=r.morphTargetInfluences,l=o.morphAttributes.position||o.morphAttributes.normal||o.morphAttributes.color,d=l!==void 0?l.length:0;let m=i.get(o);if(m===void 0||m.count!==d){let k=function(){L.dispose(),i.delete(o),o.removeEventListener("dispose",k)};m!==void 0&&m.texture.dispose();const f=o.morphAttributes.position!==void 0,g=o.morphAttributes.normal!==void 0,_=o.morphAttributes.color!==void 0,v=o.morphAttributes.position||[],p=o.morphAttributes.normal||[],T=o.morphAttributes.color||[];let M=0;f===!0&&(M=1),g===!0&&(M=2),_===!0&&(M=3);let b=o.attributes.position.count*M,U=1;b>t.maxTextureSize&&(U=Math.ceil(b/t.maxTextureSize),b=t.maxTextureSize);const R=new Float32Array(b*U*4*d),L=new Wh(R,b,U,d);L.type=pi,L.needsUpdate=!0;const D=M*4;for(let E=0;E<d;E++){const w=v[E],z=p[E],V=T[E],j=b*U*4*E;for(let Q=0;Q<w.count;Q++){const Y=Q*D;f===!0&&(a.fromBufferAttribute(w,Q),R[j+Y+0]=a.x,R[j+Y+1]=a.y,R[j+Y+2]=a.z,R[j+Y+3]=0),g===!0&&(a.fromBufferAttribute(z,Q),R[j+Y+4]=a.x,R[j+Y+5]=a.y,R[j+Y+6]=a.z,R[j+Y+7]=0),_===!0&&(a.fromBufferAttribute(V,Q),R[j+Y+8]=a.x,R[j+Y+9]=a.y,R[j+Y+10]=a.z,R[j+Y+11]=V.itemSize===4?a.w:1)}}m={count:d,texture:L,size:new yt(b,U)},i.set(o,m),o.addEventListener("dispose",k)}if(r.isInstancedMesh===!0&&r.morphTexture!==null)c.getUniforms().setValue(n,"morphTexture",r.morphTexture,e);else{let f=0;for(let _=0;_<u.length;_++)f+=u[_];const g=o.morphTargetsRelative?1:1-f;c.getUniforms().setValue(n,"morphTargetBaseInfluence",g),c.getUniforms().setValue(n,"morphTargetInfluences",u)}c.getUniforms().setValue(n,"morphTargetsTexture",m.texture,e),c.getUniforms().setValue(n,"morphTargetsTextureSize",m.size)}return{update:s}}function Iv(n,t,e,i){let a=new WeakMap;function s(c){const u=i.render.frame,l=c.geometry,d=t.get(c,l);if(a.get(d)!==u&&(t.update(d),a.set(d,u)),c.isInstancedMesh&&(c.hasEventListener("dispose",o)===!1&&c.addEventListener("dispose",o),a.get(c)!==u&&(e.update(c.instanceMatrix,n.ARRAY_BUFFER),c.instanceColor!==null&&e.update(c.instanceColor,n.ARRAY_BUFFER),a.set(c,u))),c.isSkinnedMesh){const m=c.skeleton;a.get(m)!==u&&(m.update(),a.set(m,u))}return d}function r(){a=new WeakMap}function o(c){const u=c.target;u.removeEventListener("dispose",o),e.remove(u.instanceMatrix),u.instanceColor!==null&&e.remove(u.instanceColor)}return{update:s,dispose:r}}class tf extends mn{constructor(t,e,i,a,s,r,o,c,u,l=rs){if(l!==rs&&l!==ys)throw new Error("DepthTexture format must be either THREE.DepthFormat or THREE.DepthStencilFormat");i===void 0&&l===rs&&(i=Ca),i===void 0&&l===ys&&(i=_s),super(null,a,s,r,o,c,l,i,u),this.isDepthTexture=!0,this.image={width:t,height:e},this.magFilter=o!==void 0?o:Hn,this.minFilter=c!==void 0?c:Hn,this.flipY=!1,this.generateMipmaps=!1,this.compareFunction=null}copy(t){return super.copy(t),this.compareFunction=t.compareFunction,this}toJSON(t){const e=super.toJSON(t);return this.compareFunction!==null&&(e.compareFunction=this.compareFunction),e}}const ef=new mn,fd=new tf(1,1),nf=new Wh,af=new xm,sf=new Zh,pd=[],md=[],gd=new Float32Array(16),vd=new Float32Array(9),_d=new Float32Array(4);function Ls(n,t,e){const i=n[0];if(i<=0||i>0)return n;const a=t*e;let s=pd[a];if(s===void 0&&(s=new Float32Array(a),pd[a]=s),t!==0){i.toArray(s,0);for(let r=1,o=0;r!==t;++r)o+=e,n[r].toArray(s,o)}return s}function Ye(n,t){if(n.length!==t.length)return!1;for(let e=0,i=n.length;e<i;e++)if(n[e]!==t[e])return!1;return!0}function Ke(n,t){for(let e=0,i=t.length;e<i;e++)n[e]=t[e]}function Oo(n,t){let e=md[t];e===void 0&&(e=new Int32Array(t),md[t]=e);for(let i=0;i!==t;++i)e[i]=n.allocateTextureUnit();return e}function Uv(n,t){const e=this.cache;e[0]!==t&&(n.uniform1f(this.addr,t),e[0]=t)}function Ov(n,t){const e=this.cache;if(t.x!==void 0)(e[0]!==t.x||e[1]!==t.y)&&(n.uniform2f(this.addr,t.x,t.y),e[0]=t.x,e[1]=t.y);else{if(Ye(e,t))return;n.uniform2fv(this.addr,t),Ke(e,t)}}function Nv(n,t){const e=this.cache;if(t.x!==void 0)(e[0]!==t.x||e[1]!==t.y||e[2]!==t.z)&&(n.uniform3f(this.addr,t.x,t.y,t.z),e[0]=t.x,e[1]=t.y,e[2]=t.z);else if(t.r!==void 0)(e[0]!==t.r||e[1]!==t.g||e[2]!==t.b)&&(n.uniform3f(this.addr,t.r,t.g,t.b),e[0]=t.r,e[1]=t.g,e[2]=t.b);else{if(Ye(e,t))return;n.uniform3fv(this.addr,t),Ke(e,t)}}function Fv(n,t){const e=this.cache;if(t.x!==void 0)(e[0]!==t.x||e[1]!==t.y||e[2]!==t.z||e[3]!==t.w)&&(n.uniform4f(this.addr,t.x,t.y,t.z,t.w),e[0]=t.x,e[1]=t.y,e[2]=t.z,e[3]=t.w);else{if(Ye(e,t))return;n.uniform4fv(this.addr,t),Ke(e,t)}}function zv(n,t){const e=this.cache,i=t.elements;if(i===void 0){if(Ye(e,t))return;n.uniformMatrix2fv(this.addr,!1,t),Ke(e,t)}else{if(Ye(e,i))return;_d.set(i),n.uniformMatrix2fv(this.addr,!1,_d),Ke(e,i)}}function Bv(n,t){const e=this.cache,i=t.elements;if(i===void 0){if(Ye(e,t))return;n.uniformMatrix3fv(this.addr,!1,t),Ke(e,t)}else{if(Ye(e,i))return;vd.set(i),n.uniformMatrix3fv(this.addr,!1,vd),Ke(e,i)}}function Hv(n,t){const e=this.cache,i=t.elements;if(i===void 0){if(Ye(e,t))return;n.uniformMatrix4fv(this.addr,!1,t),Ke(e,t)}else{if(Ye(e,i))return;gd.set(i),n.uniformMatrix4fv(this.addr,!1,gd),Ke(e,i)}}function Gv(n,t){const e=this.cache;e[0]!==t&&(n.uniform1i(this.addr,t),e[0]=t)}function Vv(n,t){const e=this.cache;if(t.x!==void 0)(e[0]!==t.x||e[1]!==t.y)&&(n.uniform2i(this.addr,t.x,t.y),e[0]=t.x,e[1]=t.y);else{if(Ye(e,t))return;n.uniform2iv(this.addr,t),Ke(e,t)}}function Wv(n,t){const e=this.cache;if(t.x!==void 0)(e[0]!==t.x||e[1]!==t.y||e[2]!==t.z)&&(n.uniform3i(this.addr,t.x,t.y,t.z),e[0]=t.x,e[1]=t.y,e[2]=t.z);else{if(Ye(e,t))return;n.uniform3iv(this.addr,t),Ke(e,t)}}function qv(n,t){const e=this.cache;if(t.x!==void 0)(e[0]!==t.x||e[1]!==t.y||e[2]!==t.z||e[3]!==t.w)&&(n.uniform4i(this.addr,t.x,t.y,t.z,t.w),e[0]=t.x,e[1]=t.y,e[2]=t.z,e[3]=t.w);else{if(Ye(e,t))return;n.uniform4iv(this.addr,t),Ke(e,t)}}function Xv(n,t){const e=this.cache;e[0]!==t&&(n.uniform1ui(this.addr,t),e[0]=t)}function jv(n,t){const e=this.cache;if(t.x!==void 0)(e[0]!==t.x||e[1]!==t.y)&&(n.uniform2ui(this.addr,t.x,t.y),e[0]=t.x,e[1]=t.y);else{if(Ye(e,t))return;n.uniform2uiv(this.addr,t),Ke(e,t)}}function Yv(n,t){const e=this.cache;if(t.x!==void 0)(e[0]!==t.x||e[1]!==t.y||e[2]!==t.z)&&(n.uniform3ui(this.addr,t.x,t.y,t.z),e[0]=t.x,e[1]=t.y,e[2]=t.z);else{if(Ye(e,t))return;n.uniform3uiv(this.addr,t),Ke(e,t)}}function Kv(n,t){const e=this.cache;if(t.x!==void 0)(e[0]!==t.x||e[1]!==t.y||e[2]!==t.z||e[3]!==t.w)&&(n.uniform4ui(this.addr,t.x,t.y,t.z,t.w),e[0]=t.x,e[1]=t.y,e[2]=t.z,e[3]=t.w);else{if(Ye(e,t))return;n.uniform4uiv(this.addr,t),Ke(e,t)}}function Zv(n,t,e){const i=this.cache,a=e.allocateTextureUnit();i[0]!==a&&(n.uniform1i(this.addr,a),i[0]=a);let s;this.type===n.SAMPLER_2D_SHADOW?(fd.compareFunction=Hh,s=fd):s=ef,e.setTexture2D(t||s,a)}function Jv(n,t,e){const i=this.cache,a=e.allocateTextureUnit();i[0]!==a&&(n.uniform1i(this.addr,a),i[0]=a),e.setTexture3D(t||af,a)}function Qv(n,t,e){const i=this.cache,a=e.allocateTextureUnit();i[0]!==a&&(n.uniform1i(this.addr,a),i[0]=a),e.setTextureCube(t||sf,a)}function t_(n,t,e){const i=this.cache,a=e.allocateTextureUnit();i[0]!==a&&(n.uniform1i(this.addr,a),i[0]=a),e.setTexture2DArray(t||nf,a)}function e_(n){switch(n){case 5126:return Uv;case 35664:return Ov;case 35665:return Nv;case 35666:return Fv;case 35674:return zv;case 35675:return Bv;case 35676:return Hv;case 5124:case 35670:return Gv;case 35667:case 35671:return Vv;case 35668:case 35672:return Wv;case 35669:case 35673:return qv;case 5125:return Xv;case 36294:return jv;case 36295:return Yv;case 36296:return Kv;case 35678:case 36198:case 36298:case 36306:case 35682:return Zv;case 35679:case 36299:case 36307:return Jv;case 35680:case 36300:case 36308:case 36293:return Qv;case 36289:case 36303:case 36311:case 36292:return t_}}function n_(n,t){n.uniform1fv(this.addr,t)}function i_(n,t){const e=Ls(t,this.size,2);n.uniform2fv(this.addr,e)}function a_(n,t){const e=Ls(t,this.size,3);n.uniform3fv(this.addr,e)}function s_(n,t){const e=Ls(t,this.size,4);n.uniform4fv(this.addr,e)}function r_(n,t){const e=Ls(t,this.size,4);n.uniformMatrix2fv(this.addr,!1,e)}function o_(n,t){const e=Ls(t,this.size,9);n.uniformMatrix3fv(this.addr,!1,e)}function l_(n,t){const e=Ls(t,this.size,16);n.uniformMatrix4fv(this.addr,!1,e)}function c_(n,t){n.uniform1iv(this.addr,t)}function u_(n,t){n.uniform2iv(this.addr,t)}function d_(n,t){n.uniform3iv(this.addr,t)}function h_(n,t){n.uniform4iv(this.addr,t)}function f_(n,t){n.uniform1uiv(this.addr,t)}function p_(n,t){n.uniform2uiv(this.addr,t)}function m_(n,t){n.uniform3uiv(this.addr,t)}function g_(n,t){n.uniform4uiv(this.addr,t)}function v_(n,t,e){const i=this.cache,a=t.length,s=Oo(e,a);Ye(i,s)||(n.uniform1iv(this.addr,s),Ke(i,s));for(let r=0;r!==a;++r)e.setTexture2D(t[r]||ef,s[r])}function __(n,t,e){const i=this.cache,a=t.length,s=Oo(e,a);Ye(i,s)||(n.uniform1iv(this.addr,s),Ke(i,s));for(let r=0;r!==a;++r)e.setTexture3D(t[r]||af,s[r])}function y_(n,t,e){const i=this.cache,a=t.length,s=Oo(e,a);Ye(i,s)||(n.uniform1iv(this.addr,s),Ke(i,s));for(let r=0;r!==a;++r)e.setTextureCube(t[r]||sf,s[r])}function b_(n,t,e){const i=this.cache,a=t.length,s=Oo(e,a);Ye(i,s)||(n.uniform1iv(this.addr,s),Ke(i,s));for(let r=0;r!==a;++r)e.setTexture2DArray(t[r]||nf,s[r])}function x_(n){switch(n){case 5126:return n_;case 35664:return i_;case 35665:return a_;case 35666:return s_;case 35674:return r_;case 35675:return o_;case 35676:return l_;case 5124:case 35670:return c_;case 35667:case 35671:return u_;case 35668:case 35672:return d_;case 35669:case 35673:return h_;case 5125:return f_;case 36294:return p_;case 36295:return m_;case 36296:return g_;case 35678:case 36198:case 36298:case 36306:case 35682:return v_;case 35679:case 36299:case 36307:return __;case 35680:case 36300:case 36308:case 36293:return y_;case 36289:case 36303:case 36311:case 36292:return b_}}class M_{constructor(t,e,i){this.id=t,this.addr=i,this.cache=[],this.type=e.type,this.setValue=e_(e.type)}}class S_{constructor(t,e,i){this.id=t,this.addr=i,this.cache=[],this.type=e.type,this.size=e.size,this.setValue=x_(e.type)}}class E_{constructor(t){this.id=t,this.seq=[],this.map={}}setValue(t,e,i){const a=this.seq;for(let s=0,r=a.length;s!==r;++s){const o=a[s];o.setValue(t,e[o.id],i)}}}const Rl=/(\w+)(\])?(\[|\.)?/g;function yd(n,t){n.seq.push(t),n.map[t.id]=t}function w_(n,t,e){const i=n.name,a=i.length;for(Rl.lastIndex=0;;){const s=Rl.exec(i),r=Rl.lastIndex;let o=s[1];const c=s[2]==="]",u=s[3];if(c&&(o=o|0),u===void 0||u==="["&&r+2===a){yd(e,u===void 0?new M_(o,n,t):new S_(o,n,t));break}else{let d=e.map[o];d===void 0&&(d=new E_(o),yd(e,d)),e=d}}}class mo{constructor(t,e){this.seq=[],this.map={};const i=t.getProgramParameter(e,t.ACTIVE_UNIFORMS);for(let a=0;a<i;++a){const s=t.getActiveUniform(e,a),r=t.getUniformLocation(e,s.name);w_(s,r,this)}}setValue(t,e,i,a){const s=this.map[e];s!==void 0&&s.setValue(t,i,a)}setOptional(t,e,i){const a=e[i];a!==void 0&&this.setValue(t,i,a)}static upload(t,e,i,a){for(let s=0,r=e.length;s!==r;++s){const o=e[s],c=i[o.id];c.needsUpdate!==!1&&o.setValue(t,c.value,a)}}static seqWithValue(t,e){const i=[];for(let a=0,s=t.length;a!==s;++a){const r=t[a];r.id in e&&i.push(r)}return i}}function bd(n,t,e){const i=n.createShader(t);return n.shaderSource(i,e),n.compileShader(i),i}const T_=37297;let A_=0;function k_(n,t){const e=n.split(`
`),i=[],a=Math.max(t-6,0),s=Math.min(t+6,e.length);for(let r=a;r<s;r++){const o=r+1;i.push(`${o===t?">":" "} ${o}: ${e[r]}`)}return i.join(`
`)}const xd=new Jt;function R_(n){de._getMatrix(xd,de.workingColorSpace,n);const t=`mat3( ${xd.elements.map(e=>e.toFixed(4))} )`;switch(de.getTransfer(n)){case Io:return[t,"LinearTransferOETF"];case Me:return[t,"sRGBTransferOETF"];default:return console.warn("THREE.WebGLProgram: Unsupported color space: ",n),[t,"LinearTransferOETF"]}}function Md(n,t,e){const i=n.getShaderParameter(t,n.COMPILE_STATUS),a=n.getShaderInfoLog(t).trim();if(i&&a==="")return"";const s=/ERROR: 0:(\d+)/.exec(a);if(s){const r=parseInt(s[1]);return e.toUpperCase()+`

`+a+`

`+k_(n.getShaderSource(t),r)}else return a}function C_(n,t){const e=R_(t);return[`vec4 ${n}( vec4 value ) {`,`	return ${e[1]}( vec4( value.rgb * ${e[0]}, value.a ) );`,"}"].join(`
`)}function P_(n,t){let e;switch(t){case jp:e="Linear";break;case Yp:e="Reinhard";break;case Kp:e="Cineon";break;case Ch:e="ACESFilmic";break;case Jp:e="AgX";break;case Qp:e="Neutral";break;case Zp:e="Custom";break;default:console.warn("THREE.WebGLProgram: Unsupported toneMapping:",t),e="Linear"}return"vec3 "+n+"( vec3 color ) { return "+e+"ToneMapping( color ); }"}const Jr=new $;function L_(){de.getLuminanceCoefficients(Jr);const n=Jr.x.toFixed(4),t=Jr.y.toFixed(4),e=Jr.z.toFixed(4);return["float luminance( const in vec3 rgb ) {",`	const vec3 weights = vec3( ${n}, ${t}, ${e} );`,"	return dot( weights, rgb );","}"].join(`
`)}function D_(n){return[n.extensionClipCullDistance?"#extension GL_ANGLE_clip_cull_distance : require":"",n.extensionMultiDraw?"#extension GL_ANGLE_multi_draw : require":""].filter(Zs).join(`
`)}function $_(n){const t=[];for(const e in n){const i=n[e];i!==!1&&t.push("#define "+e+" "+i)}return t.join(`
`)}function I_(n,t){const e={},i=n.getProgramParameter(t,n.ACTIVE_ATTRIBUTES);for(let a=0;a<i;a++){const s=n.getActiveAttrib(t,a),r=s.name;let o=1;s.type===n.FLOAT_MAT2&&(o=2),s.type===n.FLOAT_MAT3&&(o=3),s.type===n.FLOAT_MAT4&&(o=4),e[r]={type:s.type,location:n.getAttribLocation(t,r),locationSize:o}}return e}function Zs(n){return n!==""}function Sd(n,t){const e=t.numSpotLightShadows+t.numSpotLightMaps-t.numSpotLightShadowsWithMaps;return n.replace(/NUM_DIR_LIGHTS/g,t.numDirLights).replace(/NUM_SPOT_LIGHTS/g,t.numSpotLights).replace(/NUM_SPOT_LIGHT_MAPS/g,t.numSpotLightMaps).replace(/NUM_SPOT_LIGHT_COORDS/g,e).replace(/NUM_RECT_AREA_LIGHTS/g,t.numRectAreaLights).replace(/NUM_POINT_LIGHTS/g,t.numPointLights).replace(/NUM_HEMI_LIGHTS/g,t.numHemiLights).replace(/NUM_DIR_LIGHT_SHADOWS/g,t.numDirLightShadows).replace(/NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS/g,t.numSpotLightShadowsWithMaps).replace(/NUM_SPOT_LIGHT_SHADOWS/g,t.numSpotLightShadows).replace(/NUM_POINT_LIGHT_SHADOWS/g,t.numPointLightShadows)}function Ed(n,t){return n.replace(/NUM_CLIPPING_PLANES/g,t.numClippingPlanes).replace(/UNION_CLIPPING_PLANES/g,t.numClippingPlanes-t.numClipIntersection)}const U_=/^[ \t]*#include +<([\w\d./]+)>/gm;function $c(n){return n.replace(U_,N_)}const O_=new Map;function N_(n,t){let e=ee[t];if(e===void 0){const i=O_.get(t);if(i!==void 0)e=ee[i],console.warn('THREE.WebGLRenderer: Shader chunk "%s" has been deprecated. Use "%s" instead.',t,i);else throw new Error("Can not resolve #include <"+t+">")}return $c(e)}const F_=/#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g;function wd(n){return n.replace(F_,z_)}function z_(n,t,e,i){let a="";for(let s=parseInt(t);s<parseInt(e);s++)a+=i.replace(/\[\s*i\s*\]/g,"[ "+s+" ]").replace(/UNROLLED_LOOP_INDEX/g,s);return a}function Td(n){let t=`precision ${n.precision} float;
	precision ${n.precision} int;
	precision ${n.precision} sampler2D;
	precision ${n.precision} samplerCube;
	precision ${n.precision} sampler3D;
	precision ${n.precision} sampler2DArray;
	precision ${n.precision} sampler2DShadow;
	precision ${n.precision} samplerCubeShadow;
	precision ${n.precision} sampler2DArrayShadow;
	precision ${n.precision} isampler2D;
	precision ${n.precision} isampler3D;
	precision ${n.precision} isamplerCube;
	precision ${n.precision} isampler2DArray;
	precision ${n.precision} usampler2D;
	precision ${n.precision} usampler3D;
	precision ${n.precision} usamplerCube;
	precision ${n.precision} usampler2DArray;
	`;return n.precision==="highp"?t+=`
#define HIGH_PRECISION`:n.precision==="mediump"?t+=`
#define MEDIUM_PRECISION`:n.precision==="lowp"&&(t+=`
#define LOW_PRECISION`),t}function B_(n){let t="SHADOWMAP_TYPE_BASIC";return n.shadowMapType===Ah?t="SHADOWMAP_TYPE_PCF":n.shadowMapType===kh?t="SHADOWMAP_TYPE_PCF_SOFT":n.shadowMapType===Ti&&(t="SHADOWMAP_TYPE_VSM"),t}function H_(n){let t="ENVMAP_TYPE_CUBE";if(n.envMap)switch(n.envMapMode){case gs:case vs:t="ENVMAP_TYPE_CUBE";break;case $o:t="ENVMAP_TYPE_CUBE_UV";break}return t}function G_(n){let t="ENVMAP_MODE_REFLECTION";if(n.envMap)switch(n.envMapMode){case vs:t="ENVMAP_MODE_REFRACTION";break}return t}function V_(n){let t="ENVMAP_BLENDING_NONE";if(n.envMap)switch(n.combine){case Rh:t="ENVMAP_BLENDING_MULTIPLY";break;case qp:t="ENVMAP_BLENDING_MIX";break;case Xp:t="ENVMAP_BLENDING_ADD";break}return t}function W_(n){const t=n.envMapCubeUVHeight;if(t===null)return null;const e=Math.log2(t)-2,i=1/t;return{texelWidth:1/(3*Math.max(Math.pow(2,e),112)),texelHeight:i,maxMip:e}}function q_(n,t,e,i){const a=n.getContext(),s=e.defines;let r=e.vertexShader,o=e.fragmentShader;const c=B_(e),u=H_(e),l=G_(e),d=V_(e),m=W_(e),f=D_(e),g=$_(s),_=a.createProgram();let v,p,T=e.glslVersion?"#version "+e.glslVersion+`
`:"";e.isRawShaderMaterial?(v=["#define SHADER_TYPE "+e.shaderType,"#define SHADER_NAME "+e.shaderName,g].filter(Zs).join(`
`),v.length>0&&(v+=`
`),p=["#define SHADER_TYPE "+e.shaderType,"#define SHADER_NAME "+e.shaderName,g].filter(Zs).join(`
`),p.length>0&&(p+=`
`)):(v=[Td(e),"#define SHADER_TYPE "+e.shaderType,"#define SHADER_NAME "+e.shaderName,g,e.extensionClipCullDistance?"#define USE_CLIP_DISTANCE":"",e.batching?"#define USE_BATCHING":"",e.batchingColor?"#define USE_BATCHING_COLOR":"",e.instancing?"#define USE_INSTANCING":"",e.instancingColor?"#define USE_INSTANCING_COLOR":"",e.instancingMorph?"#define USE_INSTANCING_MORPH":"",e.useFog&&e.fog?"#define USE_FOG":"",e.useFog&&e.fogExp2?"#define FOG_EXP2":"",e.map?"#define USE_MAP":"",e.envMap?"#define USE_ENVMAP":"",e.envMap?"#define "+l:"",e.lightMap?"#define USE_LIGHTMAP":"",e.aoMap?"#define USE_AOMAP":"",e.bumpMap?"#define USE_BUMPMAP":"",e.normalMap?"#define USE_NORMALMAP":"",e.normalMapObjectSpace?"#define USE_NORMALMAP_OBJECTSPACE":"",e.normalMapTangentSpace?"#define USE_NORMALMAP_TANGENTSPACE":"",e.displacementMap?"#define USE_DISPLACEMENTMAP":"",e.emissiveMap?"#define USE_EMISSIVEMAP":"",e.anisotropy?"#define USE_ANISOTROPY":"",e.anisotropyMap?"#define USE_ANISOTROPYMAP":"",e.clearcoatMap?"#define USE_CLEARCOATMAP":"",e.clearcoatRoughnessMap?"#define USE_CLEARCOAT_ROUGHNESSMAP":"",e.clearcoatNormalMap?"#define USE_CLEARCOAT_NORMALMAP":"",e.iridescenceMap?"#define USE_IRIDESCENCEMAP":"",e.iridescenceThicknessMap?"#define USE_IRIDESCENCE_THICKNESSMAP":"",e.specularMap?"#define USE_SPECULARMAP":"",e.specularColorMap?"#define USE_SPECULAR_COLORMAP":"",e.specularIntensityMap?"#define USE_SPECULAR_INTENSITYMAP":"",e.roughnessMap?"#define USE_ROUGHNESSMAP":"",e.metalnessMap?"#define USE_METALNESSMAP":"",e.alphaMap?"#define USE_ALPHAMAP":"",e.alphaHash?"#define USE_ALPHAHASH":"",e.transmission?"#define USE_TRANSMISSION":"",e.transmissionMap?"#define USE_TRANSMISSIONMAP":"",e.thicknessMap?"#define USE_THICKNESSMAP":"",e.sheenColorMap?"#define USE_SHEEN_COLORMAP":"",e.sheenRoughnessMap?"#define USE_SHEEN_ROUGHNESSMAP":"",e.mapUv?"#define MAP_UV "+e.mapUv:"",e.alphaMapUv?"#define ALPHAMAP_UV "+e.alphaMapUv:"",e.lightMapUv?"#define LIGHTMAP_UV "+e.lightMapUv:"",e.aoMapUv?"#define AOMAP_UV "+e.aoMapUv:"",e.emissiveMapUv?"#define EMISSIVEMAP_UV "+e.emissiveMapUv:"",e.bumpMapUv?"#define BUMPMAP_UV "+e.bumpMapUv:"",e.normalMapUv?"#define NORMALMAP_UV "+e.normalMapUv:"",e.displacementMapUv?"#define DISPLACEMENTMAP_UV "+e.displacementMapUv:"",e.metalnessMapUv?"#define METALNESSMAP_UV "+e.metalnessMapUv:"",e.roughnessMapUv?"#define ROUGHNESSMAP_UV "+e.roughnessMapUv:"",e.anisotropyMapUv?"#define ANISOTROPYMAP_UV "+e.anisotropyMapUv:"",e.clearcoatMapUv?"#define CLEARCOATMAP_UV "+e.clearcoatMapUv:"",e.clearcoatNormalMapUv?"#define CLEARCOAT_NORMALMAP_UV "+e.clearcoatNormalMapUv:"",e.clearcoatRoughnessMapUv?"#define CLEARCOAT_ROUGHNESSMAP_UV "+e.clearcoatRoughnessMapUv:"",e.iridescenceMapUv?"#define IRIDESCENCEMAP_UV "+e.iridescenceMapUv:"",e.iridescenceThicknessMapUv?"#define IRIDESCENCE_THICKNESSMAP_UV "+e.iridescenceThicknessMapUv:"",e.sheenColorMapUv?"#define SHEEN_COLORMAP_UV "+e.sheenColorMapUv:"",e.sheenRoughnessMapUv?"#define SHEEN_ROUGHNESSMAP_UV "+e.sheenRoughnessMapUv:"",e.specularMapUv?"#define SPECULARMAP_UV "+e.specularMapUv:"",e.specularColorMapUv?"#define SPECULAR_COLORMAP_UV "+e.specularColorMapUv:"",e.specularIntensityMapUv?"#define SPECULAR_INTENSITYMAP_UV "+e.specularIntensityMapUv:"",e.transmissionMapUv?"#define TRANSMISSIONMAP_UV "+e.transmissionMapUv:"",e.thicknessMapUv?"#define THICKNESSMAP_UV "+e.thicknessMapUv:"",e.vertexTangents&&e.flatShading===!1?"#define USE_TANGENT":"",e.vertexColors?"#define USE_COLOR":"",e.vertexAlphas?"#define USE_COLOR_ALPHA":"",e.vertexUv1s?"#define USE_UV1":"",e.vertexUv2s?"#define USE_UV2":"",e.vertexUv3s?"#define USE_UV3":"",e.pointsUvs?"#define USE_POINTS_UV":"",e.flatShading?"#define FLAT_SHADED":"",e.skinning?"#define USE_SKINNING":"",e.morphTargets?"#define USE_MORPHTARGETS":"",e.morphNormals&&e.flatShading===!1?"#define USE_MORPHNORMALS":"",e.morphColors?"#define USE_MORPHCOLORS":"",e.morphTargetsCount>0?"#define MORPHTARGETS_TEXTURE_STRIDE "+e.morphTextureStride:"",e.morphTargetsCount>0?"#define MORPHTARGETS_COUNT "+e.morphTargetsCount:"",e.doubleSided?"#define DOUBLE_SIDED":"",e.flipSided?"#define FLIP_SIDED":"",e.shadowMapEnabled?"#define USE_SHADOWMAP":"",e.shadowMapEnabled?"#define "+c:"",e.sizeAttenuation?"#define USE_SIZEATTENUATION":"",e.numLightProbes>0?"#define USE_LIGHT_PROBES":"",e.logarithmicDepthBuffer?"#define USE_LOGDEPTHBUF":"",e.reverseDepthBuffer?"#define USE_REVERSEDEPTHBUF":"","uniform mat4 modelMatrix;","uniform mat4 modelViewMatrix;","uniform mat4 projectionMatrix;","uniform mat4 viewMatrix;","uniform mat3 normalMatrix;","uniform vec3 cameraPosition;","uniform bool isOrthographic;","#ifdef USE_INSTANCING","	attribute mat4 instanceMatrix;","#endif","#ifdef USE_INSTANCING_COLOR","	attribute vec3 instanceColor;","#endif","#ifdef USE_INSTANCING_MORPH","	uniform sampler2D morphTexture;","#endif","attribute vec3 position;","attribute vec3 normal;","attribute vec2 uv;","#ifdef USE_UV1","	attribute vec2 uv1;","#endif","#ifdef USE_UV2","	attribute vec2 uv2;","#endif","#ifdef USE_UV3","	attribute vec2 uv3;","#endif","#ifdef USE_TANGENT","	attribute vec4 tangent;","#endif","#if defined( USE_COLOR_ALPHA )","	attribute vec4 color;","#elif defined( USE_COLOR )","	attribute vec3 color;","#endif","#ifdef USE_SKINNING","	attribute vec4 skinIndex;","	attribute vec4 skinWeight;","#endif",`
`].filter(Zs).join(`
`),p=[Td(e),"#define SHADER_TYPE "+e.shaderType,"#define SHADER_NAME "+e.shaderName,g,e.useFog&&e.fog?"#define USE_FOG":"",e.useFog&&e.fogExp2?"#define FOG_EXP2":"",e.alphaToCoverage?"#define ALPHA_TO_COVERAGE":"",e.map?"#define USE_MAP":"",e.matcap?"#define USE_MATCAP":"",e.envMap?"#define USE_ENVMAP":"",e.envMap?"#define "+u:"",e.envMap?"#define "+l:"",e.envMap?"#define "+d:"",m?"#define CUBEUV_TEXEL_WIDTH "+m.texelWidth:"",m?"#define CUBEUV_TEXEL_HEIGHT "+m.texelHeight:"",m?"#define CUBEUV_MAX_MIP "+m.maxMip+".0":"",e.lightMap?"#define USE_LIGHTMAP":"",e.aoMap?"#define USE_AOMAP":"",e.bumpMap?"#define USE_BUMPMAP":"",e.normalMap?"#define USE_NORMALMAP":"",e.normalMapObjectSpace?"#define USE_NORMALMAP_OBJECTSPACE":"",e.normalMapTangentSpace?"#define USE_NORMALMAP_TANGENTSPACE":"",e.emissiveMap?"#define USE_EMISSIVEMAP":"",e.anisotropy?"#define USE_ANISOTROPY":"",e.anisotropyMap?"#define USE_ANISOTROPYMAP":"",e.clearcoat?"#define USE_CLEARCOAT":"",e.clearcoatMap?"#define USE_CLEARCOATMAP":"",e.clearcoatRoughnessMap?"#define USE_CLEARCOAT_ROUGHNESSMAP":"",e.clearcoatNormalMap?"#define USE_CLEARCOAT_NORMALMAP":"",e.dispersion?"#define USE_DISPERSION":"",e.iridescence?"#define USE_IRIDESCENCE":"",e.iridescenceMap?"#define USE_IRIDESCENCEMAP":"",e.iridescenceThicknessMap?"#define USE_IRIDESCENCE_THICKNESSMAP":"",e.specularMap?"#define USE_SPECULARMAP":"",e.specularColorMap?"#define USE_SPECULAR_COLORMAP":"",e.specularIntensityMap?"#define USE_SPECULAR_INTENSITYMAP":"",e.roughnessMap?"#define USE_ROUGHNESSMAP":"",e.metalnessMap?"#define USE_METALNESSMAP":"",e.alphaMap?"#define USE_ALPHAMAP":"",e.alphaTest?"#define USE_ALPHATEST":"",e.alphaHash?"#define USE_ALPHAHASH":"",e.sheen?"#define USE_SHEEN":"",e.sheenColorMap?"#define USE_SHEEN_COLORMAP":"",e.sheenRoughnessMap?"#define USE_SHEEN_ROUGHNESSMAP":"",e.transmission?"#define USE_TRANSMISSION":"",e.transmissionMap?"#define USE_TRANSMISSIONMAP":"",e.thicknessMap?"#define USE_THICKNESSMAP":"",e.vertexTangents&&e.flatShading===!1?"#define USE_TANGENT":"",e.vertexColors||e.instancingColor||e.batchingColor?"#define USE_COLOR":"",e.vertexAlphas?"#define USE_COLOR_ALPHA":"",e.vertexUv1s?"#define USE_UV1":"",e.vertexUv2s?"#define USE_UV2":"",e.vertexUv3s?"#define USE_UV3":"",e.pointsUvs?"#define USE_POINTS_UV":"",e.gradientMap?"#define USE_GRADIENTMAP":"",e.flatShading?"#define FLAT_SHADED":"",e.doubleSided?"#define DOUBLE_SIDED":"",e.flipSided?"#define FLIP_SIDED":"",e.shadowMapEnabled?"#define USE_SHADOWMAP":"",e.shadowMapEnabled?"#define "+c:"",e.premultipliedAlpha?"#define PREMULTIPLIED_ALPHA":"",e.numLightProbes>0?"#define USE_LIGHT_PROBES":"",e.decodeVideoTexture?"#define DECODE_VIDEO_TEXTURE":"",e.decodeVideoTextureEmissive?"#define DECODE_VIDEO_TEXTURE_EMISSIVE":"",e.logarithmicDepthBuffer?"#define USE_LOGDEPTHBUF":"",e.reverseDepthBuffer?"#define USE_REVERSEDEPTHBUF":"","uniform mat4 viewMatrix;","uniform vec3 cameraPosition;","uniform bool isOrthographic;",e.toneMapping!==Ki?"#define TONE_MAPPING":"",e.toneMapping!==Ki?ee.tonemapping_pars_fragment:"",e.toneMapping!==Ki?P_("toneMapping",e.toneMapping):"",e.dithering?"#define DITHERING":"",e.opaque?"#define OPAQUE":"",ee.colorspace_pars_fragment,C_("linearToOutputTexel",e.outputColorSpace),L_(),e.useDepthPacking?"#define DEPTH_PACKING "+e.depthPacking:"",`
`].filter(Zs).join(`
`)),r=$c(r),r=Sd(r,e),r=Ed(r,e),o=$c(o),o=Sd(o,e),o=Ed(o,e),r=wd(r),o=wd(o),e.isRawShaderMaterial!==!0&&(T=`#version 300 es
`,v=[f,"#define attribute in","#define varying out","#define texture2D texture"].join(`
`)+`
`+v,p=["#define varying in",e.glslVersion===zu?"":"layout(location = 0) out highp vec4 pc_fragColor;",e.glslVersion===zu?"":"#define gl_FragColor pc_fragColor","#define gl_FragDepthEXT gl_FragDepth","#define texture2D texture","#define textureCube texture","#define texture2DProj textureProj","#define texture2DLodEXT textureLod","#define texture2DProjLodEXT textureProjLod","#define textureCubeLodEXT textureLod","#define texture2DGradEXT textureGrad","#define texture2DProjGradEXT textureProjGrad","#define textureCubeGradEXT textureGrad"].join(`
`)+`
`+p);const M=T+v+r,b=T+p+o,U=bd(a,a.VERTEX_SHADER,M),R=bd(a,a.FRAGMENT_SHADER,b);a.attachShader(_,U),a.attachShader(_,R),e.index0AttributeName!==void 0?a.bindAttribLocation(_,0,e.index0AttributeName):e.morphTargets===!0&&a.bindAttribLocation(_,0,"position"),a.linkProgram(_);function L(w){if(n.debug.checkShaderErrors){const z=a.getProgramInfoLog(_).trim(),V=a.getShaderInfoLog(U).trim(),j=a.getShaderInfoLog(R).trim();let Q=!0,Y=!0;if(a.getProgramParameter(_,a.LINK_STATUS)===!1)if(Q=!1,typeof n.debug.onShaderError=="function")n.debug.onShaderError(a,_,U,R);else{const ut=Md(a,U,"vertex"),B=Md(a,R,"fragment");console.error("THREE.WebGLProgram: Shader Error "+a.getError()+" - VALIDATE_STATUS "+a.getProgramParameter(_,a.VALIDATE_STATUS)+`

Material Name: `+w.name+`
Material Type: `+w.type+`

Program Info Log: `+z+`
`+ut+`
`+B)}else z!==""?console.warn("THREE.WebGLProgram: Program Info Log:",z):(V===""||j==="")&&(Y=!1);Y&&(w.diagnostics={runnable:Q,programLog:z,vertexShader:{log:V,prefix:v},fragmentShader:{log:j,prefix:p}})}a.deleteShader(U),a.deleteShader(R),D=new mo(a,_),k=I_(a,_)}let D;this.getUniforms=function(){return D===void 0&&L(this),D};let k;this.getAttributes=function(){return k===void 0&&L(this),k};let E=e.rendererExtensionParallelShaderCompile===!1;return this.isReady=function(){return E===!1&&(E=a.getProgramParameter(_,T_)),E},this.destroy=function(){i.releaseStatesOfProgram(this),a.deleteProgram(_),this.program=void 0},this.type=e.shaderType,this.name=e.shaderName,this.id=A_++,this.cacheKey=t,this.usedTimes=1,this.program=_,this.vertexShader=U,this.fragmentShader=R,this}let X_=0;class j_{constructor(){this.shaderCache=new Map,this.materialCache=new Map}update(t){const e=t.vertexShader,i=t.fragmentShader,a=this._getShaderStage(e),s=this._getShaderStage(i),r=this._getShaderCacheForMaterial(t);return r.has(a)===!1&&(r.add(a),a.usedTimes++),r.has(s)===!1&&(r.add(s),s.usedTimes++),this}remove(t){const e=this.materialCache.get(t);for(const i of e)i.usedTimes--,i.usedTimes===0&&this.shaderCache.delete(i.code);return this.materialCache.delete(t),this}getVertexShaderID(t){return this._getShaderStage(t.vertexShader).id}getFragmentShaderID(t){return this._getShaderStage(t.fragmentShader).id}dispose(){this.shaderCache.clear(),this.materialCache.clear()}_getShaderCacheForMaterial(t){const e=this.materialCache;let i=e.get(t);return i===void 0&&(i=new Set,e.set(t,i)),i}_getShaderStage(t){const e=this.shaderCache;let i=e.get(t);return i===void 0&&(i=new Y_(t),e.set(t,i)),i}}class Y_{constructor(t){this.id=X_++,this.code=t,this.usedTimes=0}}function K_(n,t,e,i,a,s,r){const o=new Qc,c=new j_,u=new Set,l=[],d=a.logarithmicDepthBuffer,m=a.vertexTextures;let f=a.precision;const g={MeshDepthMaterial:"depth",MeshDistanceMaterial:"distanceRGBA",MeshNormalMaterial:"normal",MeshBasicMaterial:"basic",MeshLambertMaterial:"lambert",MeshPhongMaterial:"phong",MeshToonMaterial:"toon",MeshStandardMaterial:"physical",MeshPhysicalMaterial:"physical",MeshMatcapMaterial:"matcap",LineBasicMaterial:"basic",LineDashedMaterial:"dashed",PointsMaterial:"points",ShadowMaterial:"shadow",SpriteMaterial:"sprite"};function _(k){return u.add(k),k===0?"uv":`uv${k}`}function v(k,E,w,z,V){const j=z.fog,Q=V.geometry,Y=k.isMeshStandardMaterial?z.environment:null,ut=(k.isMeshStandardMaterial?e:t).get(k.envMap||Y),B=ut&&ut.mapping===$o?ut.image.height:null,ft=g[k.type];k.precision!==null&&(f=a.getMaxPrecision(k.precision),f!==k.precision&&console.warn("THREE.WebGLProgram.getParameters:",k.precision,"not supported, using",f,"instead."));const Et=Q.morphAttributes.position||Q.morphAttributes.normal||Q.morphAttributes.color,Dt=Et!==void 0?Et.length:0;let Ht=0;Q.morphAttributes.position!==void 0&&(Ht=1),Q.morphAttributes.normal!==void 0&&(Ht=2),Q.morphAttributes.color!==void 0&&(Ht=3);let Zt,et,dt,Pt;if(ft){const pe=di[ft];Zt=pe.vertexShader,et=pe.fragmentShader}else Zt=k.vertexShader,et=k.fragmentShader,c.update(k),dt=c.getVertexShaderID(k),Pt=c.getFragmentShaderID(k);const vt=n.getRenderTarget(),Nt=n.state.buffers.depth.getReversed(),Gt=V.isInstancedMesh===!0,jt=V.isBatchedMesh===!0,we=!!k.map,Qt=!!k.matcap,Ae=!!ut,H=!!k.aoMap,Ze=!!k.lightMap,Wt=!!k.bumpMap,ae=!!k.normalMap,$t=!!k.displacementMap,_e=!!k.emissiveMap,It=!!k.metalnessMap,C=!!k.roughnessMap,S=k.anisotropy>0,W=k.clearcoat>0,it=k.dispersion>0,ot=k.iridescence>0,nt=k.sheen>0,bt=k.transmission>0,gt=S&&!!k.anisotropyMap,Tt=W&&!!k.clearcoatMap,te=W&&!!k.clearcoatNormalMap,ht=W&&!!k.clearcoatRoughnessMap,At=ot&&!!k.iridescenceMap,Ot=ot&&!!k.iridescenceThicknessMap,Ut=nt&&!!k.sheenColorMap,wt=nt&&!!k.sheenRoughnessMap,ie=!!k.specularMap,Vt=!!k.specularColorMap,ye=!!k.specularIntensityMap,F=bt&&!!k.transmissionMap,mt=bt&&!!k.thicknessMap,J=!!k.gradientMap,at=!!k.alphaMap,xt=k.alphaTest>0,Mt=!!k.alphaHash,zt=!!k.extensions;let ue=Ki;k.toneMapped&&(vt===null||vt.isXRRenderTarget===!0)&&(ue=n.toneMapping);const Ie={shaderID:ft,shaderType:k.type,shaderName:k.name,vertexShader:Zt,fragmentShader:et,defines:k.defines,customVertexShaderID:dt,customFragmentShaderID:Pt,isRawShaderMaterial:k.isRawShaderMaterial===!0,glslVersion:k.glslVersion,precision:f,batching:jt,batchingColor:jt&&V._colorsTexture!==null,instancing:Gt,instancingColor:Gt&&V.instanceColor!==null,instancingMorph:Gt&&V.morphTexture!==null,supportsVertexTextures:m,outputColorSpace:vt===null?n.outputColorSpace:vt.isXRRenderTarget===!0?vt.texture.colorSpace:Rs,alphaToCoverage:!!k.alphaToCoverage,map:we,matcap:Qt,envMap:Ae,envMapMode:Ae&&ut.mapping,envMapCubeUVHeight:B,aoMap:H,lightMap:Ze,bumpMap:Wt,normalMap:ae,displacementMap:m&&$t,emissiveMap:_e,normalMapObjectSpace:ae&&k.normalMapType===im,normalMapTangentSpace:ae&&k.normalMapType===Bh,metalnessMap:It,roughnessMap:C,anisotropy:S,anisotropyMap:gt,clearcoat:W,clearcoatMap:Tt,clearcoatNormalMap:te,clearcoatRoughnessMap:ht,dispersion:it,iridescence:ot,iridescenceMap:At,iridescenceThicknessMap:Ot,sheen:nt,sheenColorMap:Ut,sheenRoughnessMap:wt,specularMap:ie,specularColorMap:Vt,specularIntensityMap:ye,transmission:bt,transmissionMap:F,thicknessMap:mt,gradientMap:J,opaque:k.transparent===!1&&k.blending===ss&&k.alphaToCoverage===!1,alphaMap:at,alphaTest:xt,alphaHash:Mt,combine:k.combine,mapUv:we&&_(k.map.channel),aoMapUv:H&&_(k.aoMap.channel),lightMapUv:Ze&&_(k.lightMap.channel),bumpMapUv:Wt&&_(k.bumpMap.channel),normalMapUv:ae&&_(k.normalMap.channel),displacementMapUv:$t&&_(k.displacementMap.channel),emissiveMapUv:_e&&_(k.emissiveMap.channel),metalnessMapUv:It&&_(k.metalnessMap.channel),roughnessMapUv:C&&_(k.roughnessMap.channel),anisotropyMapUv:gt&&_(k.anisotropyMap.channel),clearcoatMapUv:Tt&&_(k.clearcoatMap.channel),clearcoatNormalMapUv:te&&_(k.clearcoatNormalMap.channel),clearcoatRoughnessMapUv:ht&&_(k.clearcoatRoughnessMap.channel),iridescenceMapUv:At&&_(k.iridescenceMap.channel),iridescenceThicknessMapUv:Ot&&_(k.iridescenceThicknessMap.channel),sheenColorMapUv:Ut&&_(k.sheenColorMap.channel),sheenRoughnessMapUv:wt&&_(k.sheenRoughnessMap.channel),specularMapUv:ie&&_(k.specularMap.channel),specularColorMapUv:Vt&&_(k.specularColorMap.channel),specularIntensityMapUv:ye&&_(k.specularIntensityMap.channel),transmissionMapUv:F&&_(k.transmissionMap.channel),thicknessMapUv:mt&&_(k.thicknessMap.channel),alphaMapUv:at&&_(k.alphaMap.channel),vertexTangents:!!Q.attributes.tangent&&(ae||S),vertexColors:k.vertexColors,vertexAlphas:k.vertexColors===!0&&!!Q.attributes.color&&Q.attributes.color.itemSize===4,pointsUvs:V.isPoints===!0&&!!Q.attributes.uv&&(we||at),fog:!!j,useFog:k.fog===!0,fogExp2:!!j&&j.isFogExp2,flatShading:k.flatShading===!0,sizeAttenuation:k.sizeAttenuation===!0,logarithmicDepthBuffer:d,reverseDepthBuffer:Nt,skinning:V.isSkinnedMesh===!0,morphTargets:Q.morphAttributes.position!==void 0,morphNormals:Q.morphAttributes.normal!==void 0,morphColors:Q.morphAttributes.color!==void 0,morphTargetsCount:Dt,morphTextureStride:Ht,numDirLights:E.directional.length,numPointLights:E.point.length,numSpotLights:E.spot.length,numSpotLightMaps:E.spotLightMap.length,numRectAreaLights:E.rectArea.length,numHemiLights:E.hemi.length,numDirLightShadows:E.directionalShadowMap.length,numPointLightShadows:E.pointShadowMap.length,numSpotLightShadows:E.spotShadowMap.length,numSpotLightShadowsWithMaps:E.numSpotLightShadowsWithMaps,numLightProbes:E.numLightProbes,numClippingPlanes:r.numPlanes,numClipIntersection:r.numIntersection,dithering:k.dithering,shadowMapEnabled:n.shadowMap.enabled&&w.length>0,shadowMapType:n.shadowMap.type,toneMapping:ue,decodeVideoTexture:we&&k.map.isVideoTexture===!0&&de.getTransfer(k.map.colorSpace)===Me,decodeVideoTextureEmissive:_e&&k.emissiveMap.isVideoTexture===!0&&de.getTransfer(k.emissiveMap.colorSpace)===Me,premultipliedAlpha:k.premultipliedAlpha,doubleSided:k.side===si,flipSided:k.side===En,useDepthPacking:k.depthPacking>=0,depthPacking:k.depthPacking||0,index0AttributeName:k.index0AttributeName,extensionClipCullDistance:zt&&k.extensions.clipCullDistance===!0&&i.has("WEBGL_clip_cull_distance"),extensionMultiDraw:(zt&&k.extensions.multiDraw===!0||jt)&&i.has("WEBGL_multi_draw"),rendererExtensionParallelShaderCompile:i.has("KHR_parallel_shader_compile"),customProgramCacheKey:k.customProgramCacheKey()};return Ie.vertexUv1s=u.has(1),Ie.vertexUv2s=u.has(2),Ie.vertexUv3s=u.has(3),u.clear(),Ie}function p(k){const E=[];if(k.shaderID?E.push(k.shaderID):(E.push(k.customVertexShaderID),E.push(k.customFragmentShaderID)),k.defines!==void 0)for(const w in k.defines)E.push(w),E.push(k.defines[w]);return k.isRawShaderMaterial===!1&&(T(E,k),M(E,k),E.push(n.outputColorSpace)),E.push(k.customProgramCacheKey),E.join()}function T(k,E){k.push(E.precision),k.push(E.outputColorSpace),k.push(E.envMapMode),k.push(E.envMapCubeUVHeight),k.push(E.mapUv),k.push(E.alphaMapUv),k.push(E.lightMapUv),k.push(E.aoMapUv),k.push(E.bumpMapUv),k.push(E.normalMapUv),k.push(E.displacementMapUv),k.push(E.emissiveMapUv),k.push(E.metalnessMapUv),k.push(E.roughnessMapUv),k.push(E.anisotropyMapUv),k.push(E.clearcoatMapUv),k.push(E.clearcoatNormalMapUv),k.push(E.clearcoatRoughnessMapUv),k.push(E.iridescenceMapUv),k.push(E.iridescenceThicknessMapUv),k.push(E.sheenColorMapUv),k.push(E.sheenRoughnessMapUv),k.push(E.specularMapUv),k.push(E.specularColorMapUv),k.push(E.specularIntensityMapUv),k.push(E.transmissionMapUv),k.push(E.thicknessMapUv),k.push(E.combine),k.push(E.fogExp2),k.push(E.sizeAttenuation),k.push(E.morphTargetsCount),k.push(E.morphAttributeCount),k.push(E.numDirLights),k.push(E.numPointLights),k.push(E.numSpotLights),k.push(E.numSpotLightMaps),k.push(E.numHemiLights),k.push(E.numRectAreaLights),k.push(E.numDirLightShadows),k.push(E.numPointLightShadows),k.push(E.numSpotLightShadows),k.push(E.numSpotLightShadowsWithMaps),k.push(E.numLightProbes),k.push(E.shadowMapType),k.push(E.toneMapping),k.push(E.numClippingPlanes),k.push(E.numClipIntersection),k.push(E.depthPacking)}function M(k,E){o.disableAll(),E.supportsVertexTextures&&o.enable(0),E.instancing&&o.enable(1),E.instancingColor&&o.enable(2),E.instancingMorph&&o.enable(3),E.matcap&&o.enable(4),E.envMap&&o.enable(5),E.normalMapObjectSpace&&o.enable(6),E.normalMapTangentSpace&&o.enable(7),E.clearcoat&&o.enable(8),E.iridescence&&o.enable(9),E.alphaTest&&o.enable(10),E.vertexColors&&o.enable(11),E.vertexAlphas&&o.enable(12),E.vertexUv1s&&o.enable(13),E.vertexUv2s&&o.enable(14),E.vertexUv3s&&o.enable(15),E.vertexTangents&&o.enable(16),E.anisotropy&&o.enable(17),E.alphaHash&&o.enable(18),E.batching&&o.enable(19),E.dispersion&&o.enable(20),E.batchingColor&&o.enable(21),k.push(o.mask),o.disableAll(),E.fog&&o.enable(0),E.useFog&&o.enable(1),E.flatShading&&o.enable(2),E.logarithmicDepthBuffer&&o.enable(3),E.reverseDepthBuffer&&o.enable(4),E.skinning&&o.enable(5),E.morphTargets&&o.enable(6),E.morphNormals&&o.enable(7),E.morphColors&&o.enable(8),E.premultipliedAlpha&&o.enable(9),E.shadowMapEnabled&&o.enable(10),E.doubleSided&&o.enable(11),E.flipSided&&o.enable(12),E.useDepthPacking&&o.enable(13),E.dithering&&o.enable(14),E.transmission&&o.enable(15),E.sheen&&o.enable(16),E.opaque&&o.enable(17),E.pointsUvs&&o.enable(18),E.decodeVideoTexture&&o.enable(19),E.decodeVideoTextureEmissive&&o.enable(20),E.alphaToCoverage&&o.enable(21),k.push(o.mask)}function b(k){const E=g[k.type];let w;if(E){const z=di[E];w=Dm.clone(z.uniforms)}else w=k.uniforms;return w}function U(k,E){let w;for(let z=0,V=l.length;z<V;z++){const j=l[z];if(j.cacheKey===E){w=j,++w.usedTimes;break}}return w===void 0&&(w=new q_(n,E,k,s),l.push(w)),w}function R(k){if(--k.usedTimes===0){const E=l.indexOf(k);l[E]=l[l.length-1],l.pop(),k.destroy()}}function L(k){c.remove(k)}function D(){c.dispose()}return{getParameters:v,getProgramCacheKey:p,getUniforms:b,acquireProgram:U,releaseProgram:R,releaseShaderCache:L,programs:l,dispose:D}}function Z_(){let n=new WeakMap;function t(r){return n.has(r)}function e(r){let o=n.get(r);return o===void 0&&(o={},n.set(r,o)),o}function i(r){n.delete(r)}function a(r,o,c){n.get(r)[o]=c}function s(){n=new WeakMap}return{has:t,get:e,remove:i,update:a,dispose:s}}function J_(n,t){return n.groupOrder!==t.groupOrder?n.groupOrder-t.groupOrder:n.renderOrder!==t.renderOrder?n.renderOrder-t.renderOrder:n.material.id!==t.material.id?n.material.id-t.material.id:n.z!==t.z?n.z-t.z:n.id-t.id}function Ad(n,t){return n.groupOrder!==t.groupOrder?n.groupOrder-t.groupOrder:n.renderOrder!==t.renderOrder?n.renderOrder-t.renderOrder:n.z!==t.z?t.z-n.z:n.id-t.id}function kd(){const n=[];let t=0;const e=[],i=[],a=[];function s(){t=0,e.length=0,i.length=0,a.length=0}function r(d,m,f,g,_,v){let p=n[t];return p===void 0?(p={id:d.id,object:d,geometry:m,material:f,groupOrder:g,renderOrder:d.renderOrder,z:_,group:v},n[t]=p):(p.id=d.id,p.object=d,p.geometry=m,p.material=f,p.groupOrder=g,p.renderOrder=d.renderOrder,p.z=_,p.group=v),t++,p}function o(d,m,f,g,_,v){const p=r(d,m,f,g,_,v);f.transmission>0?i.push(p):f.transparent===!0?a.push(p):e.push(p)}function c(d,m,f,g,_,v){const p=r(d,m,f,g,_,v);f.transmission>0?i.unshift(p):f.transparent===!0?a.unshift(p):e.unshift(p)}function u(d,m){e.length>1&&e.sort(d||J_),i.length>1&&i.sort(m||Ad),a.length>1&&a.sort(m||Ad)}function l(){for(let d=t,m=n.length;d<m;d++){const f=n[d];if(f.id===null)break;f.id=null,f.object=null,f.geometry=null,f.material=null,f.group=null}}return{opaque:e,transmissive:i,transparent:a,init:s,push:o,unshift:c,finish:l,sort:u}}function Q_(){let n=new WeakMap;function t(i,a){const s=n.get(i);let r;return s===void 0?(r=new kd,n.set(i,[r])):a>=s.length?(r=new kd,s.push(r)):r=s[a],r}function e(){n=new WeakMap}return{get:t,dispose:e}}function ty(){const n={};return{get:function(t){if(n[t.id]!==void 0)return n[t.id];let e;switch(t.type){case"DirectionalLight":e={direction:new $,color:new le};break;case"SpotLight":e={position:new $,direction:new $,color:new le,distance:0,coneCos:0,penumbraCos:0,decay:0};break;case"PointLight":e={position:new $,color:new le,distance:0,decay:0};break;case"HemisphereLight":e={direction:new $,skyColor:new le,groundColor:new le};break;case"RectAreaLight":e={color:new le,position:new $,halfWidth:new $,halfHeight:new $};break}return n[t.id]=e,e}}}function ey(){const n={};return{get:function(t){if(n[t.id]!==void 0)return n[t.id];let e;switch(t.type){case"DirectionalLight":e={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new yt};break;case"SpotLight":e={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new yt};break;case"PointLight":e={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new yt,shadowCameraNear:1,shadowCameraFar:1e3};break}return n[t.id]=e,e}}}let ny=0;function iy(n,t){return(t.castShadow?2:0)-(n.castShadow?2:0)+(t.map?1:0)-(n.map?1:0)}function ay(n){const t=new ty,e=ey(),i={version:0,hash:{directionalLength:-1,pointLength:-1,spotLength:-1,rectAreaLength:-1,hemiLength:-1,numDirectionalShadows:-1,numPointShadows:-1,numSpotShadows:-1,numSpotMaps:-1,numLightProbes:-1},ambient:[0,0,0],probe:[],directional:[],directionalShadow:[],directionalShadowMap:[],directionalShadowMatrix:[],spot:[],spotLightMap:[],spotShadow:[],spotShadowMap:[],spotLightMatrix:[],rectArea:[],rectAreaLTC1:null,rectAreaLTC2:null,point:[],pointShadow:[],pointShadowMap:[],pointShadowMatrix:[],hemi:[],numSpotLightShadowsWithMaps:0,numLightProbes:0};for(let u=0;u<9;u++)i.probe.push(new $);const a=new $,s=new fe,r=new fe;function o(u){let l=0,d=0,m=0;for(let k=0;k<9;k++)i.probe[k].set(0,0,0);let f=0,g=0,_=0,v=0,p=0,T=0,M=0,b=0,U=0,R=0,L=0;u.sort(iy);for(let k=0,E=u.length;k<E;k++){const w=u[k],z=w.color,V=w.intensity,j=w.distance,Q=w.shadow&&w.shadow.map?w.shadow.map.texture:null;if(w.isAmbientLight)l+=z.r*V,d+=z.g*V,m+=z.b*V;else if(w.isLightProbe){for(let Y=0;Y<9;Y++)i.probe[Y].addScaledVector(w.sh.coefficients[Y],V);L++}else if(w.isDirectionalLight){const Y=t.get(w);if(Y.color.copy(w.color).multiplyScalar(w.intensity),w.castShadow){const ut=w.shadow,B=e.get(w);B.shadowIntensity=ut.intensity,B.shadowBias=ut.bias,B.shadowNormalBias=ut.normalBias,B.shadowRadius=ut.radius,B.shadowMapSize=ut.mapSize,i.directionalShadow[f]=B,i.directionalShadowMap[f]=Q,i.directionalShadowMatrix[f]=w.shadow.matrix,T++}i.directional[f]=Y,f++}else if(w.isSpotLight){const Y=t.get(w);Y.position.setFromMatrixPosition(w.matrixWorld),Y.color.copy(z).multiplyScalar(V),Y.distance=j,Y.coneCos=Math.cos(w.angle),Y.penumbraCos=Math.cos(w.angle*(1-w.penumbra)),Y.decay=w.decay,i.spot[_]=Y;const ut=w.shadow;if(w.map&&(i.spotLightMap[U]=w.map,U++,ut.updateMatrices(w),w.castShadow&&R++),i.spotLightMatrix[_]=ut.matrix,w.castShadow){const B=e.get(w);B.shadowIntensity=ut.intensity,B.shadowBias=ut.bias,B.shadowNormalBias=ut.normalBias,B.shadowRadius=ut.radius,B.shadowMapSize=ut.mapSize,i.spotShadow[_]=B,i.spotShadowMap[_]=Q,b++}_++}else if(w.isRectAreaLight){const Y=t.get(w);Y.color.copy(z).multiplyScalar(V),Y.halfWidth.set(w.width*.5,0,0),Y.halfHeight.set(0,w.height*.5,0),i.rectArea[v]=Y,v++}else if(w.isPointLight){const Y=t.get(w);if(Y.color.copy(w.color).multiplyScalar(w.intensity),Y.distance=w.distance,Y.decay=w.decay,w.castShadow){const ut=w.shadow,B=e.get(w);B.shadowIntensity=ut.intensity,B.shadowBias=ut.bias,B.shadowNormalBias=ut.normalBias,B.shadowRadius=ut.radius,B.shadowMapSize=ut.mapSize,B.shadowCameraNear=ut.camera.near,B.shadowCameraFar=ut.camera.far,i.pointShadow[g]=B,i.pointShadowMap[g]=Q,i.pointShadowMatrix[g]=w.shadow.matrix,M++}i.point[g]=Y,g++}else if(w.isHemisphereLight){const Y=t.get(w);Y.skyColor.copy(w.color).multiplyScalar(V),Y.groundColor.copy(w.groundColor).multiplyScalar(V),i.hemi[p]=Y,p++}}v>0&&(n.has("OES_texture_float_linear")===!0?(i.rectAreaLTC1=_t.LTC_FLOAT_1,i.rectAreaLTC2=_t.LTC_FLOAT_2):(i.rectAreaLTC1=_t.LTC_HALF_1,i.rectAreaLTC2=_t.LTC_HALF_2)),i.ambient[0]=l,i.ambient[1]=d,i.ambient[2]=m;const D=i.hash;(D.directionalLength!==f||D.pointLength!==g||D.spotLength!==_||D.rectAreaLength!==v||D.hemiLength!==p||D.numDirectionalShadows!==T||D.numPointShadows!==M||D.numSpotShadows!==b||D.numSpotMaps!==U||D.numLightProbes!==L)&&(i.directional.length=f,i.spot.length=_,i.rectArea.length=v,i.point.length=g,i.hemi.length=p,i.directionalShadow.length=T,i.directionalShadowMap.length=T,i.pointShadow.length=M,i.pointShadowMap.length=M,i.spotShadow.length=b,i.spotShadowMap.length=b,i.directionalShadowMatrix.length=T,i.pointShadowMatrix.length=M,i.spotLightMatrix.length=b+U-R,i.spotLightMap.length=U,i.numSpotLightShadowsWithMaps=R,i.numLightProbes=L,D.directionalLength=f,D.pointLength=g,D.spotLength=_,D.rectAreaLength=v,D.hemiLength=p,D.numDirectionalShadows=T,D.numPointShadows=M,D.numSpotShadows=b,D.numSpotMaps=U,D.numLightProbes=L,i.version=ny++)}function c(u,l){let d=0,m=0,f=0,g=0,_=0;const v=l.matrixWorldInverse;for(let p=0,T=u.length;p<T;p++){const M=u[p];if(M.isDirectionalLight){const b=i.directional[d];b.direction.setFromMatrixPosition(M.matrixWorld),a.setFromMatrixPosition(M.target.matrixWorld),b.direction.sub(a),b.direction.transformDirection(v),d++}else if(M.isSpotLight){const b=i.spot[f];b.position.setFromMatrixPosition(M.matrixWorld),b.position.applyMatrix4(v),b.direction.setFromMatrixPosition(M.matrixWorld),a.setFromMatrixPosition(M.target.matrixWorld),b.direction.sub(a),b.direction.transformDirection(v),f++}else if(M.isRectAreaLight){const b=i.rectArea[g];b.position.setFromMatrixPosition(M.matrixWorld),b.position.applyMatrix4(v),r.identity(),s.copy(M.matrixWorld),s.premultiply(v),r.extractRotation(s),b.halfWidth.set(M.width*.5,0,0),b.halfHeight.set(0,M.height*.5,0),b.halfWidth.applyMatrix4(r),b.halfHeight.applyMatrix4(r),g++}else if(M.isPointLight){const b=i.point[m];b.position.setFromMatrixPosition(M.matrixWorld),b.position.applyMatrix4(v),m++}else if(M.isHemisphereLight){const b=i.hemi[_];b.direction.setFromMatrixPosition(M.matrixWorld),b.direction.transformDirection(v),_++}}}return{setup:o,setupView:c,state:i}}function Rd(n){const t=new ay(n),e=[],i=[];function a(l){u.camera=l,e.length=0,i.length=0}function s(l){e.push(l)}function r(l){i.push(l)}function o(){t.setup(e)}function c(l){t.setupView(e,l)}const u={lightsArray:e,shadowsArray:i,camera:null,lights:t,transmissionRenderTarget:{}};return{init:a,state:u,setupLights:o,setupLightsView:c,pushLight:s,pushShadow:r}}function sy(n){let t=new WeakMap;function e(a,s=0){const r=t.get(a);let o;return r===void 0?(o=new Rd(n),t.set(a,[o])):s>=r.length?(o=new Rd(n),r.push(o)):o=r[s],o}function i(){t=new WeakMap}return{get:e,dispose:i}}class ry extends Ps{static get type(){return"MeshDepthMaterial"}constructor(t){super(),this.isMeshDepthMaterial=!0,this.depthPacking=em,this.map=null,this.alphaMap=null,this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.wireframe=!1,this.wireframeLinewidth=1,this.setValues(t)}copy(t){return super.copy(t),this.depthPacking=t.depthPacking,this.map=t.map,this.alphaMap=t.alphaMap,this.displacementMap=t.displacementMap,this.displacementScale=t.displacementScale,this.displacementBias=t.displacementBias,this.wireframe=t.wireframe,this.wireframeLinewidth=t.wireframeLinewidth,this}}class oy extends Ps{static get type(){return"MeshDistanceMaterial"}constructor(t){super(),this.isMeshDistanceMaterial=!0,this.map=null,this.alphaMap=null,this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.setValues(t)}copy(t){return super.copy(t),this.map=t.map,this.alphaMap=t.alphaMap,this.displacementMap=t.displacementMap,this.displacementScale=t.displacementScale,this.displacementBias=t.displacementBias,this}}const ly=`void main() {
	gl_Position = vec4( position, 1.0 );
}`,cy=`uniform sampler2D shadow_pass;
uniform vec2 resolution;
uniform float radius;
#include <packing>
void main() {
	const float samples = float( VSM_SAMPLES );
	float mean = 0.0;
	float squared_mean = 0.0;
	float uvStride = samples <= 1.0 ? 0.0 : 2.0 / ( samples - 1.0 );
	float uvStart = samples <= 1.0 ? 0.0 : - 1.0;
	for ( float i = 0.0; i < samples; i ++ ) {
		float uvOffset = uvStart + i * uvStride;
		#ifdef HORIZONTAL_PASS
			vec2 distribution = unpackRGBATo2Half( texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( uvOffset, 0.0 ) * radius ) / resolution ) );
			mean += distribution.x;
			squared_mean += distribution.y * distribution.y + distribution.x * distribution.x;
		#else
			float depth = unpackRGBAToDepth( texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( 0.0, uvOffset ) * radius ) / resolution ) );
			mean += depth;
			squared_mean += depth * depth;
		#endif
	}
	mean = mean / samples;
	squared_mean = squared_mean / samples;
	float std_dev = sqrt( squared_mean - mean * mean );
	gl_FragColor = pack2HalfToRGBA( vec2( mean, std_dev ) );
}`;function uy(n,t,e){let i=new tu;const a=new yt,s=new yt,r=new Ee,o=new ry({depthPacking:nm}),c=new oy,u={},l=e.maxTextureSize,d={[na]:En,[En]:na,[si]:si},m=new ia({defines:{VSM_SAMPLES:8},uniforms:{shadow_pass:{value:null},resolution:{value:new yt},radius:{value:4}},vertexShader:ly,fragmentShader:cy}),f=m.clone();f.defines.HORIZONTAL_PASS=1;const g=new Vn;g.setAttribute("position",new Yn(new Float32Array([-1,-1,.5,3,-1,.5,-1,3,.5]),3));const _=new Ft(g,m),v=this;this.enabled=!1,this.autoUpdate=!0,this.needsUpdate=!1,this.type=Ah;let p=this.type;this.render=function(R,L,D){if(v.enabled===!1||v.autoUpdate===!1&&v.needsUpdate===!1||R.length===0)return;const k=n.getRenderTarget(),E=n.getActiveCubeFace(),w=n.getActiveMipmapLevel(),z=n.state;z.setBlending(Yi),z.buffers.color.setClear(1,1,1,1),z.buffers.depth.setTest(!0),z.setScissorTest(!1);const V=p!==Ti&&this.type===Ti,j=p===Ti&&this.type!==Ti;for(let Q=0,Y=R.length;Q<Y;Q++){const ut=R[Q],B=ut.shadow;if(B===void 0){console.warn("THREE.WebGLShadowMap:",ut,"has no shadow.");continue}if(B.autoUpdate===!1&&B.needsUpdate===!1)continue;a.copy(B.mapSize);const ft=B.getFrameExtents();if(a.multiply(ft),s.copy(B.mapSize),(a.x>l||a.y>l)&&(a.x>l&&(s.x=Math.floor(l/ft.x),a.x=s.x*ft.x,B.mapSize.x=s.x),a.y>l&&(s.y=Math.floor(l/ft.y),a.y=s.y*ft.y,B.mapSize.y=s.y)),B.map===null||V===!0||j===!0){const Dt=this.type!==Ti?{minFilter:Hn,magFilter:Hn}:{};B.map!==null&&B.map.dispose(),B.map=new Pa(a.x,a.y,Dt),B.map.texture.name=ut.name+".shadowMap",B.camera.updateProjectionMatrix()}n.setRenderTarget(B.map),n.clear();const Et=B.getViewportCount();for(let Dt=0;Dt<Et;Dt++){const Ht=B.getViewport(Dt);r.set(s.x*Ht.x,s.y*Ht.y,s.x*Ht.z,s.y*Ht.w),z.viewport(r),B.updateMatrices(ut,Dt),i=B.getFrustum(),b(L,D,B.camera,ut,this.type)}B.isPointLightShadow!==!0&&this.type===Ti&&T(B,D),B.needsUpdate=!1}p=this.type,v.needsUpdate=!1,n.setRenderTarget(k,E,w)};function T(R,L){const D=t.update(_);m.defines.VSM_SAMPLES!==R.blurSamples&&(m.defines.VSM_SAMPLES=R.blurSamples,f.defines.VSM_SAMPLES=R.blurSamples,m.needsUpdate=!0,f.needsUpdate=!0),R.mapPass===null&&(R.mapPass=new Pa(a.x,a.y)),m.uniforms.shadow_pass.value=R.map.texture,m.uniforms.resolution.value=R.mapSize,m.uniforms.radius.value=R.radius,n.setRenderTarget(R.mapPass),n.clear(),n.renderBufferDirect(L,null,D,m,_,null),f.uniforms.shadow_pass.value=R.mapPass.texture,f.uniforms.resolution.value=R.mapSize,f.uniforms.radius.value=R.radius,n.setRenderTarget(R.map),n.clear(),n.renderBufferDirect(L,null,D,f,_,null)}function M(R,L,D,k){let E=null;const w=D.isPointLight===!0?R.customDistanceMaterial:R.customDepthMaterial;if(w!==void 0)E=w;else if(E=D.isPointLight===!0?c:o,n.localClippingEnabled&&L.clipShadows===!0&&Array.isArray(L.clippingPlanes)&&L.clippingPlanes.length!==0||L.displacementMap&&L.displacementScale!==0||L.alphaMap&&L.alphaTest>0||L.map&&L.alphaTest>0){const z=E.uuid,V=L.uuid;let j=u[z];j===void 0&&(j={},u[z]=j);let Q=j[V];Q===void 0&&(Q=E.clone(),j[V]=Q,L.addEventListener("dispose",U)),E=Q}if(E.visible=L.visible,E.wireframe=L.wireframe,k===Ti?E.side=L.shadowSide!==null?L.shadowSide:L.side:E.side=L.shadowSide!==null?L.shadowSide:d[L.side],E.alphaMap=L.alphaMap,E.alphaTest=L.alphaTest,E.map=L.map,E.clipShadows=L.clipShadows,E.clippingPlanes=L.clippingPlanes,E.clipIntersection=L.clipIntersection,E.displacementMap=L.displacementMap,E.displacementScale=L.displacementScale,E.displacementBias=L.displacementBias,E.wireframeLinewidth=L.wireframeLinewidth,E.linewidth=L.linewidth,D.isPointLight===!0&&E.isMeshDistanceMaterial===!0){const z=n.properties.get(E);z.light=D}return E}function b(R,L,D,k,E){if(R.visible===!1)return;if(R.layers.test(L.layers)&&(R.isMesh||R.isLine||R.isPoints)&&(R.castShadow||R.receiveShadow&&E===Ti)&&(!R.frustumCulled||i.intersectsObject(R))){R.modelViewMatrix.multiplyMatrices(D.matrixWorldInverse,R.matrixWorld);const V=t.update(R),j=R.material;if(Array.isArray(j)){const Q=V.groups;for(let Y=0,ut=Q.length;Y<ut;Y++){const B=Q[Y],ft=j[B.materialIndex];if(ft&&ft.visible){const Et=M(R,ft,k,E);R.onBeforeShadow(n,R,L,D,V,Et,B),n.renderBufferDirect(D,null,V,Et,R,B),R.onAfterShadow(n,R,L,D,V,Et,B)}}}else if(j.visible){const Q=M(R,j,k,E);R.onBeforeShadow(n,R,L,D,V,Q,null),n.renderBufferDirect(D,null,V,Q,R,null),R.onAfterShadow(n,R,L,D,V,Q,null)}}const z=R.children;for(let V=0,j=z.length;V<j;V++)b(z[V],L,D,k,E)}function U(R){R.target.removeEventListener("dispose",U);for(const D in u){const k=u[D],E=R.target.uuid;E in k&&(k[E].dispose(),delete k[E])}}}const dy={[Kl]:Zl,[Jl]:ec,[Ql]:nc,[ms]:tc,[Zl]:Kl,[ec]:Jl,[nc]:Ql,[tc]:ms};function hy(n,t){function e(){let F=!1;const mt=new Ee;let J=null;const at=new Ee(0,0,0,0);return{setMask:function(xt){J!==xt&&!F&&(n.colorMask(xt,xt,xt,xt),J=xt)},setLocked:function(xt){F=xt},setClear:function(xt,Mt,zt,ue,Ie){Ie===!0&&(xt*=ue,Mt*=ue,zt*=ue),mt.set(xt,Mt,zt,ue),at.equals(mt)===!1&&(n.clearColor(xt,Mt,zt,ue),at.copy(mt))},reset:function(){F=!1,J=null,at.set(-1,0,0,0)}}}function i(){let F=!1,mt=!1,J=null,at=null,xt=null;return{setReversed:function(Mt){if(mt!==Mt){const zt=t.get("EXT_clip_control");mt?zt.clipControlEXT(zt.LOWER_LEFT_EXT,zt.ZERO_TO_ONE_EXT):zt.clipControlEXT(zt.LOWER_LEFT_EXT,zt.NEGATIVE_ONE_TO_ONE_EXT);const ue=xt;xt=null,this.setClear(ue)}mt=Mt},getReversed:function(){return mt},setTest:function(Mt){Mt?vt(n.DEPTH_TEST):Nt(n.DEPTH_TEST)},setMask:function(Mt){J!==Mt&&!F&&(n.depthMask(Mt),J=Mt)},setFunc:function(Mt){if(mt&&(Mt=dy[Mt]),at!==Mt){switch(Mt){case Kl:n.depthFunc(n.NEVER);break;case Zl:n.depthFunc(n.ALWAYS);break;case Jl:n.depthFunc(n.LESS);break;case ms:n.depthFunc(n.LEQUAL);break;case Ql:n.depthFunc(n.EQUAL);break;case tc:n.depthFunc(n.GEQUAL);break;case ec:n.depthFunc(n.GREATER);break;case nc:n.depthFunc(n.NOTEQUAL);break;default:n.depthFunc(n.LEQUAL)}at=Mt}},setLocked:function(Mt){F=Mt},setClear:function(Mt){xt!==Mt&&(mt&&(Mt=1-Mt),n.clearDepth(Mt),xt=Mt)},reset:function(){F=!1,J=null,at=null,xt=null,mt=!1}}}function a(){let F=!1,mt=null,J=null,at=null,xt=null,Mt=null,zt=null,ue=null,Ie=null;return{setTest:function(pe){F||(pe?vt(n.STENCIL_TEST):Nt(n.STENCIL_TEST))},setMask:function(pe){mt!==pe&&!F&&(n.stencilMask(pe),mt=pe)},setFunc:function(pe,Un,Zn){(J!==pe||at!==Un||xt!==Zn)&&(n.stencilFunc(pe,Un,Zn),J=pe,at=Un,xt=Zn)},setOp:function(pe,Un,Zn){(Mt!==pe||zt!==Un||ue!==Zn)&&(n.stencilOp(pe,Un,Zn),Mt=pe,zt=Un,ue=Zn)},setLocked:function(pe){F=pe},setClear:function(pe){Ie!==pe&&(n.clearStencil(pe),Ie=pe)},reset:function(){F=!1,mt=null,J=null,at=null,xt=null,Mt=null,zt=null,ue=null,Ie=null}}}const s=new e,r=new i,o=new a,c=new WeakMap,u=new WeakMap;let l={},d={},m=new WeakMap,f=[],g=null,_=!1,v=null,p=null,T=null,M=null,b=null,U=null,R=null,L=new le(0,0,0),D=0,k=!1,E=null,w=null,z=null,V=null,j=null;const Q=n.getParameter(n.MAX_COMBINED_TEXTURE_IMAGE_UNITS);let Y=!1,ut=0;const B=n.getParameter(n.VERSION);B.indexOf("WebGL")!==-1?(ut=parseFloat(/^WebGL (\d)/.exec(B)[1]),Y=ut>=1):B.indexOf("OpenGL ES")!==-1&&(ut=parseFloat(/^OpenGL ES (\d)/.exec(B)[1]),Y=ut>=2);let ft=null,Et={};const Dt=n.getParameter(n.SCISSOR_BOX),Ht=n.getParameter(n.VIEWPORT),Zt=new Ee().fromArray(Dt),et=new Ee().fromArray(Ht);function dt(F,mt,J,at){const xt=new Uint8Array(4),Mt=n.createTexture();n.bindTexture(F,Mt),n.texParameteri(F,n.TEXTURE_MIN_FILTER,n.NEAREST),n.texParameteri(F,n.TEXTURE_MAG_FILTER,n.NEAREST);for(let zt=0;zt<J;zt++)F===n.TEXTURE_3D||F===n.TEXTURE_2D_ARRAY?n.texImage3D(mt,0,n.RGBA,1,1,at,0,n.RGBA,n.UNSIGNED_BYTE,xt):n.texImage2D(mt+zt,0,n.RGBA,1,1,0,n.RGBA,n.UNSIGNED_BYTE,xt);return Mt}const Pt={};Pt[n.TEXTURE_2D]=dt(n.TEXTURE_2D,n.TEXTURE_2D,1),Pt[n.TEXTURE_CUBE_MAP]=dt(n.TEXTURE_CUBE_MAP,n.TEXTURE_CUBE_MAP_POSITIVE_X,6),Pt[n.TEXTURE_2D_ARRAY]=dt(n.TEXTURE_2D_ARRAY,n.TEXTURE_2D_ARRAY,1,1),Pt[n.TEXTURE_3D]=dt(n.TEXTURE_3D,n.TEXTURE_3D,1,1),s.setClear(0,0,0,1),r.setClear(1),o.setClear(0),vt(n.DEPTH_TEST),r.setFunc(ms),Wt(!1),ae(Iu),vt(n.CULL_FACE),H(Yi);function vt(F){l[F]!==!0&&(n.enable(F),l[F]=!0)}function Nt(F){l[F]!==!1&&(n.disable(F),l[F]=!1)}function Gt(F,mt){return d[F]!==mt?(n.bindFramebuffer(F,mt),d[F]=mt,F===n.DRAW_FRAMEBUFFER&&(d[n.FRAMEBUFFER]=mt),F===n.FRAMEBUFFER&&(d[n.DRAW_FRAMEBUFFER]=mt),!0):!1}function jt(F,mt){let J=f,at=!1;if(F){J=m.get(mt),J===void 0&&(J=[],m.set(mt,J));const xt=F.textures;if(J.length!==xt.length||J[0]!==n.COLOR_ATTACHMENT0){for(let Mt=0,zt=xt.length;Mt<zt;Mt++)J[Mt]=n.COLOR_ATTACHMENT0+Mt;J.length=xt.length,at=!0}}else J[0]!==n.BACK&&(J[0]=n.BACK,at=!0);at&&n.drawBuffers(J)}function we(F){return g!==F?(n.useProgram(F),g=F,!0):!1}const Qt={[_a]:n.FUNC_ADD,[Rp]:n.FUNC_SUBTRACT,[Cp]:n.FUNC_REVERSE_SUBTRACT};Qt[Pp]=n.MIN,Qt[Lp]=n.MAX;const Ae={[Dp]:n.ZERO,[$p]:n.ONE,[Ip]:n.SRC_COLOR,[jl]:n.SRC_ALPHA,[Bp]:n.SRC_ALPHA_SATURATE,[Fp]:n.DST_COLOR,[Op]:n.DST_ALPHA,[Up]:n.ONE_MINUS_SRC_COLOR,[Yl]:n.ONE_MINUS_SRC_ALPHA,[zp]:n.ONE_MINUS_DST_COLOR,[Np]:n.ONE_MINUS_DST_ALPHA,[Hp]:n.CONSTANT_COLOR,[Gp]:n.ONE_MINUS_CONSTANT_COLOR,[Vp]:n.CONSTANT_ALPHA,[Wp]:n.ONE_MINUS_CONSTANT_ALPHA};function H(F,mt,J,at,xt,Mt,zt,ue,Ie,pe){if(F===Yi){_===!0&&(Nt(n.BLEND),_=!1);return}if(_===!1&&(vt(n.BLEND),_=!0),F!==kp){if(F!==v||pe!==k){if((p!==_a||b!==_a)&&(n.blendEquation(n.FUNC_ADD),p=_a,b=_a),pe)switch(F){case ss:n.blendFuncSeparate(n.ONE,n.ONE_MINUS_SRC_ALPHA,n.ONE,n.ONE_MINUS_SRC_ALPHA);break;case Xl:n.blendFunc(n.ONE,n.ONE);break;case Uu:n.blendFuncSeparate(n.ZERO,n.ONE_MINUS_SRC_COLOR,n.ZERO,n.ONE);break;case Ou:n.blendFuncSeparate(n.ZERO,n.SRC_COLOR,n.ZERO,n.SRC_ALPHA);break;default:console.error("THREE.WebGLState: Invalid blending: ",F);break}else switch(F){case ss:n.blendFuncSeparate(n.SRC_ALPHA,n.ONE_MINUS_SRC_ALPHA,n.ONE,n.ONE_MINUS_SRC_ALPHA);break;case Xl:n.blendFunc(n.SRC_ALPHA,n.ONE);break;case Uu:n.blendFuncSeparate(n.ZERO,n.ONE_MINUS_SRC_COLOR,n.ZERO,n.ONE);break;case Ou:n.blendFunc(n.ZERO,n.SRC_COLOR);break;default:console.error("THREE.WebGLState: Invalid blending: ",F);break}T=null,M=null,U=null,R=null,L.set(0,0,0),D=0,v=F,k=pe}return}xt=xt||mt,Mt=Mt||J,zt=zt||at,(mt!==p||xt!==b)&&(n.blendEquationSeparate(Qt[mt],Qt[xt]),p=mt,b=xt),(J!==T||at!==M||Mt!==U||zt!==R)&&(n.blendFuncSeparate(Ae[J],Ae[at],Ae[Mt],Ae[zt]),T=J,M=at,U=Mt,R=zt),(ue.equals(L)===!1||Ie!==D)&&(n.blendColor(ue.r,ue.g,ue.b,Ie),L.copy(ue),D=Ie),v=F,k=!1}function Ze(F,mt){F.side===si?Nt(n.CULL_FACE):vt(n.CULL_FACE);let J=F.side===En;mt&&(J=!J),Wt(J),F.blending===ss&&F.transparent===!1?H(Yi):H(F.blending,F.blendEquation,F.blendSrc,F.blendDst,F.blendEquationAlpha,F.blendSrcAlpha,F.blendDstAlpha,F.blendColor,F.blendAlpha,F.premultipliedAlpha),r.setFunc(F.depthFunc),r.setTest(F.depthTest),r.setMask(F.depthWrite),s.setMask(F.colorWrite);const at=F.stencilWrite;o.setTest(at),at&&(o.setMask(F.stencilWriteMask),o.setFunc(F.stencilFunc,F.stencilRef,F.stencilFuncMask),o.setOp(F.stencilFail,F.stencilZFail,F.stencilZPass)),_e(F.polygonOffset,F.polygonOffsetFactor,F.polygonOffsetUnits),F.alphaToCoverage===!0?vt(n.SAMPLE_ALPHA_TO_COVERAGE):Nt(n.SAMPLE_ALPHA_TO_COVERAGE)}function Wt(F){E!==F&&(F?n.frontFace(n.CW):n.frontFace(n.CCW),E=F)}function ae(F){F!==Tp?(vt(n.CULL_FACE),F!==w&&(F===Iu?n.cullFace(n.BACK):F===Ap?n.cullFace(n.FRONT):n.cullFace(n.FRONT_AND_BACK))):Nt(n.CULL_FACE),w=F}function $t(F){F!==z&&(Y&&n.lineWidth(F),z=F)}function _e(F,mt,J){F?(vt(n.POLYGON_OFFSET_FILL),(V!==mt||j!==J)&&(n.polygonOffset(mt,J),V=mt,j=J)):Nt(n.POLYGON_OFFSET_FILL)}function It(F){F?vt(n.SCISSOR_TEST):Nt(n.SCISSOR_TEST)}function C(F){F===void 0&&(F=n.TEXTURE0+Q-1),ft!==F&&(n.activeTexture(F),ft=F)}function S(F,mt,J){J===void 0&&(ft===null?J=n.TEXTURE0+Q-1:J=ft);let at=Et[J];at===void 0&&(at={type:void 0,texture:void 0},Et[J]=at),(at.type!==F||at.texture!==mt)&&(ft!==J&&(n.activeTexture(J),ft=J),n.bindTexture(F,mt||Pt[F]),at.type=F,at.texture=mt)}function W(){const F=Et[ft];F!==void 0&&F.type!==void 0&&(n.bindTexture(F.type,null),F.type=void 0,F.texture=void 0)}function it(){try{n.compressedTexImage2D.apply(n,arguments)}catch(F){console.error("THREE.WebGLState:",F)}}function ot(){try{n.compressedTexImage3D.apply(n,arguments)}catch(F){console.error("THREE.WebGLState:",F)}}function nt(){try{n.texSubImage2D.apply(n,arguments)}catch(F){console.error("THREE.WebGLState:",F)}}function bt(){try{n.texSubImage3D.apply(n,arguments)}catch(F){console.error("THREE.WebGLState:",F)}}function gt(){try{n.compressedTexSubImage2D.apply(n,arguments)}catch(F){console.error("THREE.WebGLState:",F)}}function Tt(){try{n.compressedTexSubImage3D.apply(n,arguments)}catch(F){console.error("THREE.WebGLState:",F)}}function te(){try{n.texStorage2D.apply(n,arguments)}catch(F){console.error("THREE.WebGLState:",F)}}function ht(){try{n.texStorage3D.apply(n,arguments)}catch(F){console.error("THREE.WebGLState:",F)}}function At(){try{n.texImage2D.apply(n,arguments)}catch(F){console.error("THREE.WebGLState:",F)}}function Ot(){try{n.texImage3D.apply(n,arguments)}catch(F){console.error("THREE.WebGLState:",F)}}function Ut(F){Zt.equals(F)===!1&&(n.scissor(F.x,F.y,F.z,F.w),Zt.copy(F))}function wt(F){et.equals(F)===!1&&(n.viewport(F.x,F.y,F.z,F.w),et.copy(F))}function ie(F,mt){let J=u.get(mt);J===void 0&&(J=new WeakMap,u.set(mt,J));let at=J.get(F);at===void 0&&(at=n.getUniformBlockIndex(mt,F.name),J.set(F,at))}function Vt(F,mt){const at=u.get(mt).get(F);c.get(mt)!==at&&(n.uniformBlockBinding(mt,at,F.__bindingPointIndex),c.set(mt,at))}function ye(){n.disable(n.BLEND),n.disable(n.CULL_FACE),n.disable(n.DEPTH_TEST),n.disable(n.POLYGON_OFFSET_FILL),n.disable(n.SCISSOR_TEST),n.disable(n.STENCIL_TEST),n.disable(n.SAMPLE_ALPHA_TO_COVERAGE),n.blendEquation(n.FUNC_ADD),n.blendFunc(n.ONE,n.ZERO),n.blendFuncSeparate(n.ONE,n.ZERO,n.ONE,n.ZERO),n.blendColor(0,0,0,0),n.colorMask(!0,!0,!0,!0),n.clearColor(0,0,0,0),n.depthMask(!0),n.depthFunc(n.LESS),r.setReversed(!1),n.clearDepth(1),n.stencilMask(4294967295),n.stencilFunc(n.ALWAYS,0,4294967295),n.stencilOp(n.KEEP,n.KEEP,n.KEEP),n.clearStencil(0),n.cullFace(n.BACK),n.frontFace(n.CCW),n.polygonOffset(0,0),n.activeTexture(n.TEXTURE0),n.bindFramebuffer(n.FRAMEBUFFER,null),n.bindFramebuffer(n.DRAW_FRAMEBUFFER,null),n.bindFramebuffer(n.READ_FRAMEBUFFER,null),n.useProgram(null),n.lineWidth(1),n.scissor(0,0,n.canvas.width,n.canvas.height),n.viewport(0,0,n.canvas.width,n.canvas.height),l={},ft=null,Et={},d={},m=new WeakMap,f=[],g=null,_=!1,v=null,p=null,T=null,M=null,b=null,U=null,R=null,L=new le(0,0,0),D=0,k=!1,E=null,w=null,z=null,V=null,j=null,Zt.set(0,0,n.canvas.width,n.canvas.height),et.set(0,0,n.canvas.width,n.canvas.height),s.reset(),r.reset(),o.reset()}return{buffers:{color:s,depth:r,stencil:o},enable:vt,disable:Nt,bindFramebuffer:Gt,drawBuffers:jt,useProgram:we,setBlending:H,setMaterial:Ze,setFlipSided:Wt,setCullFace:ae,setLineWidth:$t,setPolygonOffset:_e,setScissorTest:It,activeTexture:C,bindTexture:S,unbindTexture:W,compressedTexImage2D:it,compressedTexImage3D:ot,texImage2D:At,texImage3D:Ot,updateUBOMapping:ie,uniformBlockBinding:Vt,texStorage2D:te,texStorage3D:ht,texSubImage2D:nt,texSubImage3D:bt,compressedTexSubImage2D:gt,compressedTexSubImage3D:Tt,scissor:Ut,viewport:wt,reset:ye}}function Cd(n,t,e,i){const a=fy(i);switch(e){case Ih:return n*t;case Oh:return n*t;case Nh:return n*t*2;case Yc:return n*t/a.components*a.byteLength;case Kc:return n*t/a.components*a.byteLength;case Fh:return n*t*2/a.components*a.byteLength;case Zc:return n*t*2/a.components*a.byteLength;case Uh:return n*t*3/a.components*a.byteLength;case oi:return n*t*4/a.components*a.byteLength;case Jc:return n*t*4/a.components*a.byteLength;case lo:case co:return Math.floor((n+3)/4)*Math.floor((t+3)/4)*8;case uo:case ho:return Math.floor((n+3)/4)*Math.floor((t+3)/4)*16;case oc:case cc:return Math.max(n,16)*Math.max(t,8)/4;case rc:case lc:return Math.max(n,8)*Math.max(t,8)/2;case uc:case dc:return Math.floor((n+3)/4)*Math.floor((t+3)/4)*8;case hc:return Math.floor((n+3)/4)*Math.floor((t+3)/4)*16;case fc:return Math.floor((n+3)/4)*Math.floor((t+3)/4)*16;case pc:return Math.floor((n+4)/5)*Math.floor((t+3)/4)*16;case mc:return Math.floor((n+4)/5)*Math.floor((t+4)/5)*16;case gc:return Math.floor((n+5)/6)*Math.floor((t+4)/5)*16;case vc:return Math.floor((n+5)/6)*Math.floor((t+5)/6)*16;case _c:return Math.floor((n+7)/8)*Math.floor((t+4)/5)*16;case yc:return Math.floor((n+7)/8)*Math.floor((t+5)/6)*16;case bc:return Math.floor((n+7)/8)*Math.floor((t+7)/8)*16;case xc:return Math.floor((n+9)/10)*Math.floor((t+4)/5)*16;case Mc:return Math.floor((n+9)/10)*Math.floor((t+5)/6)*16;case Sc:return Math.floor((n+9)/10)*Math.floor((t+7)/8)*16;case Ec:return Math.floor((n+9)/10)*Math.floor((t+9)/10)*16;case wc:return Math.floor((n+11)/12)*Math.floor((t+9)/10)*16;case Tc:return Math.floor((n+11)/12)*Math.floor((t+11)/12)*16;case fo:case Ac:case kc:return Math.ceil(n/4)*Math.ceil(t/4)*16;case zh:case Rc:return Math.ceil(n/4)*Math.ceil(t/4)*8;case Cc:case Pc:return Math.ceil(n/4)*Math.ceil(t/4)*16}throw new Error(`Unable to determine texture byte length for ${e} format.`)}function fy(n){switch(n){case Di:case Lh:return{byteLength:1,components:1};case rr:case Dh:case mr:return{byteLength:2,components:1};case Xc:case jc:return{byteLength:2,components:4};case Ca:case qc:case pi:return{byteLength:4,components:1};case $h:return{byteLength:4,components:3}}throw new Error(`Unknown texture type ${n}.`)}function py(n,t,e,i,a,s,r){const o=t.has("WEBGL_multisampled_render_to_texture")?t.get("WEBGL_multisampled_render_to_texture"):null,c=typeof navigator>"u"?!1:/OculusBrowser/g.test(navigator.userAgent),u=new yt,l=new WeakMap;let d;const m=new WeakMap;let f=!1;try{f=typeof OffscreenCanvas<"u"&&new OffscreenCanvas(1,1).getContext("2d")!==null}catch{}function g(C,S){return f?new OffscreenCanvas(C,S):So("canvas")}function _(C,S,W){let it=1;const ot=It(C);if((ot.width>W||ot.height>W)&&(it=W/Math.max(ot.width,ot.height)),it<1)if(typeof HTMLImageElement<"u"&&C instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&C instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&C instanceof ImageBitmap||typeof VideoFrame<"u"&&C instanceof VideoFrame){const nt=Math.floor(it*ot.width),bt=Math.floor(it*ot.height);d===void 0&&(d=g(nt,bt));const gt=S?g(nt,bt):d;return gt.width=nt,gt.height=bt,gt.getContext("2d").drawImage(C,0,0,nt,bt),console.warn("THREE.WebGLRenderer: Texture has been resized from ("+ot.width+"x"+ot.height+") to ("+nt+"x"+bt+")."),gt}else return"data"in C&&console.warn("THREE.WebGLRenderer: Image in DataTexture is too big ("+ot.width+"x"+ot.height+")."),C;return C}function v(C){return C.generateMipmaps}function p(C){n.generateMipmap(C)}function T(C){return C.isWebGLCubeRenderTarget?n.TEXTURE_CUBE_MAP:C.isWebGL3DRenderTarget?n.TEXTURE_3D:C.isWebGLArrayRenderTarget||C.isCompressedArrayTexture?n.TEXTURE_2D_ARRAY:n.TEXTURE_2D}function M(C,S,W,it,ot=!1){if(C!==null){if(n[C]!==void 0)return n[C];console.warn("THREE.WebGLRenderer: Attempt to use non-existing WebGL internal format '"+C+"'")}let nt=S;if(S===n.RED&&(W===n.FLOAT&&(nt=n.R32F),W===n.HALF_FLOAT&&(nt=n.R16F),W===n.UNSIGNED_BYTE&&(nt=n.R8)),S===n.RED_INTEGER&&(W===n.UNSIGNED_BYTE&&(nt=n.R8UI),W===n.UNSIGNED_SHORT&&(nt=n.R16UI),W===n.UNSIGNED_INT&&(nt=n.R32UI),W===n.BYTE&&(nt=n.R8I),W===n.SHORT&&(nt=n.R16I),W===n.INT&&(nt=n.R32I)),S===n.RG&&(W===n.FLOAT&&(nt=n.RG32F),W===n.HALF_FLOAT&&(nt=n.RG16F),W===n.UNSIGNED_BYTE&&(nt=n.RG8)),S===n.RG_INTEGER&&(W===n.UNSIGNED_BYTE&&(nt=n.RG8UI),W===n.UNSIGNED_SHORT&&(nt=n.RG16UI),W===n.UNSIGNED_INT&&(nt=n.RG32UI),W===n.BYTE&&(nt=n.RG8I),W===n.SHORT&&(nt=n.RG16I),W===n.INT&&(nt=n.RG32I)),S===n.RGB_INTEGER&&(W===n.UNSIGNED_BYTE&&(nt=n.RGB8UI),W===n.UNSIGNED_SHORT&&(nt=n.RGB16UI),W===n.UNSIGNED_INT&&(nt=n.RGB32UI),W===n.BYTE&&(nt=n.RGB8I),W===n.SHORT&&(nt=n.RGB16I),W===n.INT&&(nt=n.RGB32I)),S===n.RGBA_INTEGER&&(W===n.UNSIGNED_BYTE&&(nt=n.RGBA8UI),W===n.UNSIGNED_SHORT&&(nt=n.RGBA16UI),W===n.UNSIGNED_INT&&(nt=n.RGBA32UI),W===n.BYTE&&(nt=n.RGBA8I),W===n.SHORT&&(nt=n.RGBA16I),W===n.INT&&(nt=n.RGBA32I)),S===n.RGB&&W===n.UNSIGNED_INT_5_9_9_9_REV&&(nt=n.RGB9_E5),S===n.RGBA){const bt=ot?Io:de.getTransfer(it);W===n.FLOAT&&(nt=n.RGBA32F),W===n.HALF_FLOAT&&(nt=n.RGBA16F),W===n.UNSIGNED_BYTE&&(nt=bt===Me?n.SRGB8_ALPHA8:n.RGBA8),W===n.UNSIGNED_SHORT_4_4_4_4&&(nt=n.RGBA4),W===n.UNSIGNED_SHORT_5_5_5_1&&(nt=n.RGB5_A1)}return(nt===n.R16F||nt===n.R32F||nt===n.RG16F||nt===n.RG32F||nt===n.RGBA16F||nt===n.RGBA32F)&&t.get("EXT_color_buffer_float"),nt}function b(C,S){let W;return C?S===null||S===Ca||S===_s?W=n.DEPTH24_STENCIL8:S===pi?W=n.DEPTH32F_STENCIL8:S===rr&&(W=n.DEPTH24_STENCIL8,console.warn("DepthTexture: 16 bit depth attachment is not supported with stencil. Using 24-bit attachment.")):S===null||S===Ca||S===_s?W=n.DEPTH_COMPONENT24:S===pi?W=n.DEPTH_COMPONENT32F:S===rr&&(W=n.DEPTH_COMPONENT16),W}function U(C,S){return v(C)===!0||C.isFramebufferTexture&&C.minFilter!==Hn&&C.minFilter!==fi?Math.log2(Math.max(S.width,S.height))+1:C.mipmaps!==void 0&&C.mipmaps.length>0?C.mipmaps.length:C.isCompressedTexture&&Array.isArray(C.image)?S.mipmaps.length:1}function R(C){const S=C.target;S.removeEventListener("dispose",R),D(S),S.isVideoTexture&&l.delete(S)}function L(C){const S=C.target;S.removeEventListener("dispose",L),E(S)}function D(C){const S=i.get(C);if(S.__webglInit===void 0)return;const W=C.source,it=m.get(W);if(it){const ot=it[S.__cacheKey];ot.usedTimes--,ot.usedTimes===0&&k(C),Object.keys(it).length===0&&m.delete(W)}i.remove(C)}function k(C){const S=i.get(C);n.deleteTexture(S.__webglTexture);const W=C.source,it=m.get(W);delete it[S.__cacheKey],r.memory.textures--}function E(C){const S=i.get(C);if(C.depthTexture&&(C.depthTexture.dispose(),i.remove(C.depthTexture)),C.isWebGLCubeRenderTarget)for(let it=0;it<6;it++){if(Array.isArray(S.__webglFramebuffer[it]))for(let ot=0;ot<S.__webglFramebuffer[it].length;ot++)n.deleteFramebuffer(S.__webglFramebuffer[it][ot]);else n.deleteFramebuffer(S.__webglFramebuffer[it]);S.__webglDepthbuffer&&n.deleteRenderbuffer(S.__webglDepthbuffer[it])}else{if(Array.isArray(S.__webglFramebuffer))for(let it=0;it<S.__webglFramebuffer.length;it++)n.deleteFramebuffer(S.__webglFramebuffer[it]);else n.deleteFramebuffer(S.__webglFramebuffer);if(S.__webglDepthbuffer&&n.deleteRenderbuffer(S.__webglDepthbuffer),S.__webglMultisampledFramebuffer&&n.deleteFramebuffer(S.__webglMultisampledFramebuffer),S.__webglColorRenderbuffer)for(let it=0;it<S.__webglColorRenderbuffer.length;it++)S.__webglColorRenderbuffer[it]&&n.deleteRenderbuffer(S.__webglColorRenderbuffer[it]);S.__webglDepthRenderbuffer&&n.deleteRenderbuffer(S.__webglDepthRenderbuffer)}const W=C.textures;for(let it=0,ot=W.length;it<ot;it++){const nt=i.get(W[it]);nt.__webglTexture&&(n.deleteTexture(nt.__webglTexture),r.memory.textures--),i.remove(W[it])}i.remove(C)}let w=0;function z(){w=0}function V(){const C=w;return C>=a.maxTextures&&console.warn("THREE.WebGLTextures: Trying to use "+C+" texture units while this GPU supports only "+a.maxTextures),w+=1,C}function j(C){const S=[];return S.push(C.wrapS),S.push(C.wrapT),S.push(C.wrapR||0),S.push(C.magFilter),S.push(C.minFilter),S.push(C.anisotropy),S.push(C.internalFormat),S.push(C.format),S.push(C.type),S.push(C.generateMipmaps),S.push(C.premultiplyAlpha),S.push(C.flipY),S.push(C.unpackAlignment),S.push(C.colorSpace),S.join()}function Q(C,S){const W=i.get(C);if(C.isVideoTexture&&$t(C),C.isRenderTargetTexture===!1&&C.version>0&&W.__version!==C.version){const it=C.image;if(it===null)console.warn("THREE.WebGLRenderer: Texture marked for update but no image data found.");else if(it.complete===!1)console.warn("THREE.WebGLRenderer: Texture marked for update but image is incomplete");else{et(W,C,S);return}}e.bindTexture(n.TEXTURE_2D,W.__webglTexture,n.TEXTURE0+S)}function Y(C,S){const W=i.get(C);if(C.version>0&&W.__version!==C.version){et(W,C,S);return}e.bindTexture(n.TEXTURE_2D_ARRAY,W.__webglTexture,n.TEXTURE0+S)}function ut(C,S){const W=i.get(C);if(C.version>0&&W.__version!==C.version){et(W,C,S);return}e.bindTexture(n.TEXTURE_3D,W.__webglTexture,n.TEXTURE0+S)}function B(C,S){const W=i.get(C);if(C.version>0&&W.__version!==C.version){dt(W,C,S);return}e.bindTexture(n.TEXTURE_CUBE_MAP,W.__webglTexture,n.TEXTURE0+S)}const ft={[xo]:n.REPEAT,[xa]:n.CLAMP_TO_EDGE,[sc]:n.MIRRORED_REPEAT},Et={[Hn]:n.NEAREST,[tm]:n.NEAREST_MIPMAP_NEAREST,[Lr]:n.NEAREST_MIPMAP_LINEAR,[fi]:n.LINEAR,[nl]:n.LINEAR_MIPMAP_NEAREST,[Ma]:n.LINEAR_MIPMAP_LINEAR},Dt={[am]:n.NEVER,[um]:n.ALWAYS,[sm]:n.LESS,[Hh]:n.LEQUAL,[rm]:n.EQUAL,[cm]:n.GEQUAL,[om]:n.GREATER,[lm]:n.NOTEQUAL};function Ht(C,S){if(S.type===pi&&t.has("OES_texture_float_linear")===!1&&(S.magFilter===fi||S.magFilter===nl||S.magFilter===Lr||S.magFilter===Ma||S.minFilter===fi||S.minFilter===nl||S.minFilter===Lr||S.minFilter===Ma)&&console.warn("THREE.WebGLRenderer: Unable to use linear filtering with floating point textures. OES_texture_float_linear not supported on this device."),n.texParameteri(C,n.TEXTURE_WRAP_S,ft[S.wrapS]),n.texParameteri(C,n.TEXTURE_WRAP_T,ft[S.wrapT]),(C===n.TEXTURE_3D||C===n.TEXTURE_2D_ARRAY)&&n.texParameteri(C,n.TEXTURE_WRAP_R,ft[S.wrapR]),n.texParameteri(C,n.TEXTURE_MAG_FILTER,Et[S.magFilter]),n.texParameteri(C,n.TEXTURE_MIN_FILTER,Et[S.minFilter]),S.compareFunction&&(n.texParameteri(C,n.TEXTURE_COMPARE_MODE,n.COMPARE_REF_TO_TEXTURE),n.texParameteri(C,n.TEXTURE_COMPARE_FUNC,Dt[S.compareFunction])),t.has("EXT_texture_filter_anisotropic")===!0){if(S.magFilter===Hn||S.minFilter!==Lr&&S.minFilter!==Ma||S.type===pi&&t.has("OES_texture_float_linear")===!1)return;if(S.anisotropy>1||i.get(S).__currentAnisotropy){const W=t.get("EXT_texture_filter_anisotropic");n.texParameterf(C,W.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(S.anisotropy,a.getMaxAnisotropy())),i.get(S).__currentAnisotropy=S.anisotropy}}}function Zt(C,S){let W=!1;C.__webglInit===void 0&&(C.__webglInit=!0,S.addEventListener("dispose",R));const it=S.source;let ot=m.get(it);ot===void 0&&(ot={},m.set(it,ot));const nt=j(S);if(nt!==C.__cacheKey){ot[nt]===void 0&&(ot[nt]={texture:n.createTexture(),usedTimes:0},r.memory.textures++,W=!0),ot[nt].usedTimes++;const bt=ot[C.__cacheKey];bt!==void 0&&(ot[C.__cacheKey].usedTimes--,bt.usedTimes===0&&k(S)),C.__cacheKey=nt,C.__webglTexture=ot[nt].texture}return W}function et(C,S,W){let it=n.TEXTURE_2D;(S.isDataArrayTexture||S.isCompressedArrayTexture)&&(it=n.TEXTURE_2D_ARRAY),S.isData3DTexture&&(it=n.TEXTURE_3D);const ot=Zt(C,S),nt=S.source;e.bindTexture(it,C.__webglTexture,n.TEXTURE0+W);const bt=i.get(nt);if(nt.version!==bt.__version||ot===!0){e.activeTexture(n.TEXTURE0+W);const gt=de.getPrimaries(de.workingColorSpace),Tt=S.colorSpace===Wi?null:de.getPrimaries(S.colorSpace),te=S.colorSpace===Wi||gt===Tt?n.NONE:n.BROWSER_DEFAULT_WEBGL;n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,S.flipY),n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,S.premultiplyAlpha),n.pixelStorei(n.UNPACK_ALIGNMENT,S.unpackAlignment),n.pixelStorei(n.UNPACK_COLORSPACE_CONVERSION_WEBGL,te);let ht=_(S.image,!1,a.maxTextureSize);ht=_e(S,ht);const At=s.convert(S.format,S.colorSpace),Ot=s.convert(S.type);let Ut=M(S.internalFormat,At,Ot,S.colorSpace,S.isVideoTexture);Ht(it,S);let wt;const ie=S.mipmaps,Vt=S.isVideoTexture!==!0,ye=bt.__version===void 0||ot===!0,F=nt.dataReady,mt=U(S,ht);if(S.isDepthTexture)Ut=b(S.format===ys,S.type),ye&&(Vt?e.texStorage2D(n.TEXTURE_2D,1,Ut,ht.width,ht.height):e.texImage2D(n.TEXTURE_2D,0,Ut,ht.width,ht.height,0,At,Ot,null));else if(S.isDataTexture)if(ie.length>0){Vt&&ye&&e.texStorage2D(n.TEXTURE_2D,mt,Ut,ie[0].width,ie[0].height);for(let J=0,at=ie.length;J<at;J++)wt=ie[J],Vt?F&&e.texSubImage2D(n.TEXTURE_2D,J,0,0,wt.width,wt.height,At,Ot,wt.data):e.texImage2D(n.TEXTURE_2D,J,Ut,wt.width,wt.height,0,At,Ot,wt.data);S.generateMipmaps=!1}else Vt?(ye&&e.texStorage2D(n.TEXTURE_2D,mt,Ut,ht.width,ht.height),F&&e.texSubImage2D(n.TEXTURE_2D,0,0,0,ht.width,ht.height,At,Ot,ht.data)):e.texImage2D(n.TEXTURE_2D,0,Ut,ht.width,ht.height,0,At,Ot,ht.data);else if(S.isCompressedTexture)if(S.isCompressedArrayTexture){Vt&&ye&&e.texStorage3D(n.TEXTURE_2D_ARRAY,mt,Ut,ie[0].width,ie[0].height,ht.depth);for(let J=0,at=ie.length;J<at;J++)if(wt=ie[J],S.format!==oi)if(At!==null)if(Vt){if(F)if(S.layerUpdates.size>0){const xt=Cd(wt.width,wt.height,S.format,S.type);for(const Mt of S.layerUpdates){const zt=wt.data.subarray(Mt*xt/wt.data.BYTES_PER_ELEMENT,(Mt+1)*xt/wt.data.BYTES_PER_ELEMENT);e.compressedTexSubImage3D(n.TEXTURE_2D_ARRAY,J,0,0,Mt,wt.width,wt.height,1,At,zt)}S.clearLayerUpdates()}else e.compressedTexSubImage3D(n.TEXTURE_2D_ARRAY,J,0,0,0,wt.width,wt.height,ht.depth,At,wt.data)}else e.compressedTexImage3D(n.TEXTURE_2D_ARRAY,J,Ut,wt.width,wt.height,ht.depth,0,wt.data,0,0);else console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()");else Vt?F&&e.texSubImage3D(n.TEXTURE_2D_ARRAY,J,0,0,0,wt.width,wt.height,ht.depth,At,Ot,wt.data):e.texImage3D(n.TEXTURE_2D_ARRAY,J,Ut,wt.width,wt.height,ht.depth,0,At,Ot,wt.data)}else{Vt&&ye&&e.texStorage2D(n.TEXTURE_2D,mt,Ut,ie[0].width,ie[0].height);for(let J=0,at=ie.length;J<at;J++)wt=ie[J],S.format!==oi?At!==null?Vt?F&&e.compressedTexSubImage2D(n.TEXTURE_2D,J,0,0,wt.width,wt.height,At,wt.data):e.compressedTexImage2D(n.TEXTURE_2D,J,Ut,wt.width,wt.height,0,wt.data):console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()"):Vt?F&&e.texSubImage2D(n.TEXTURE_2D,J,0,0,wt.width,wt.height,At,Ot,wt.data):e.texImage2D(n.TEXTURE_2D,J,Ut,wt.width,wt.height,0,At,Ot,wt.data)}else if(S.isDataArrayTexture)if(Vt){if(ye&&e.texStorage3D(n.TEXTURE_2D_ARRAY,mt,Ut,ht.width,ht.height,ht.depth),F)if(S.layerUpdates.size>0){const J=Cd(ht.width,ht.height,S.format,S.type);for(const at of S.layerUpdates){const xt=ht.data.subarray(at*J/ht.data.BYTES_PER_ELEMENT,(at+1)*J/ht.data.BYTES_PER_ELEMENT);e.texSubImage3D(n.TEXTURE_2D_ARRAY,0,0,0,at,ht.width,ht.height,1,At,Ot,xt)}S.clearLayerUpdates()}else e.texSubImage3D(n.TEXTURE_2D_ARRAY,0,0,0,0,ht.width,ht.height,ht.depth,At,Ot,ht.data)}else e.texImage3D(n.TEXTURE_2D_ARRAY,0,Ut,ht.width,ht.height,ht.depth,0,At,Ot,ht.data);else if(S.isData3DTexture)Vt?(ye&&e.texStorage3D(n.TEXTURE_3D,mt,Ut,ht.width,ht.height,ht.depth),F&&e.texSubImage3D(n.TEXTURE_3D,0,0,0,0,ht.width,ht.height,ht.depth,At,Ot,ht.data)):e.texImage3D(n.TEXTURE_3D,0,Ut,ht.width,ht.height,ht.depth,0,At,Ot,ht.data);else if(S.isFramebufferTexture){if(ye)if(Vt)e.texStorage2D(n.TEXTURE_2D,mt,Ut,ht.width,ht.height);else{let J=ht.width,at=ht.height;for(let xt=0;xt<mt;xt++)e.texImage2D(n.TEXTURE_2D,xt,Ut,J,at,0,At,Ot,null),J>>=1,at>>=1}}else if(ie.length>0){if(Vt&&ye){const J=It(ie[0]);e.texStorage2D(n.TEXTURE_2D,mt,Ut,J.width,J.height)}for(let J=0,at=ie.length;J<at;J++)wt=ie[J],Vt?F&&e.texSubImage2D(n.TEXTURE_2D,J,0,0,At,Ot,wt):e.texImage2D(n.TEXTURE_2D,J,Ut,At,Ot,wt);S.generateMipmaps=!1}else if(Vt){if(ye){const J=It(ht);e.texStorage2D(n.TEXTURE_2D,mt,Ut,J.width,J.height)}F&&e.texSubImage2D(n.TEXTURE_2D,0,0,0,At,Ot,ht)}else e.texImage2D(n.TEXTURE_2D,0,Ut,At,Ot,ht);v(S)&&p(it),bt.__version=nt.version,S.onUpdate&&S.onUpdate(S)}C.__version=S.version}function dt(C,S,W){if(S.image.length!==6)return;const it=Zt(C,S),ot=S.source;e.bindTexture(n.TEXTURE_CUBE_MAP,C.__webglTexture,n.TEXTURE0+W);const nt=i.get(ot);if(ot.version!==nt.__version||it===!0){e.activeTexture(n.TEXTURE0+W);const bt=de.getPrimaries(de.workingColorSpace),gt=S.colorSpace===Wi?null:de.getPrimaries(S.colorSpace),Tt=S.colorSpace===Wi||bt===gt?n.NONE:n.BROWSER_DEFAULT_WEBGL;n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,S.flipY),n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,S.premultiplyAlpha),n.pixelStorei(n.UNPACK_ALIGNMENT,S.unpackAlignment),n.pixelStorei(n.UNPACK_COLORSPACE_CONVERSION_WEBGL,Tt);const te=S.isCompressedTexture||S.image[0].isCompressedTexture,ht=S.image[0]&&S.image[0].isDataTexture,At=[];for(let at=0;at<6;at++)!te&&!ht?At[at]=_(S.image[at],!0,a.maxCubemapSize):At[at]=ht?S.image[at].image:S.image[at],At[at]=_e(S,At[at]);const Ot=At[0],Ut=s.convert(S.format,S.colorSpace),wt=s.convert(S.type),ie=M(S.internalFormat,Ut,wt,S.colorSpace),Vt=S.isVideoTexture!==!0,ye=nt.__version===void 0||it===!0,F=ot.dataReady;let mt=U(S,Ot);Ht(n.TEXTURE_CUBE_MAP,S);let J;if(te){Vt&&ye&&e.texStorage2D(n.TEXTURE_CUBE_MAP,mt,ie,Ot.width,Ot.height);for(let at=0;at<6;at++){J=At[at].mipmaps;for(let xt=0;xt<J.length;xt++){const Mt=J[xt];S.format!==oi?Ut!==null?Vt?F&&e.compressedTexSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+at,xt,0,0,Mt.width,Mt.height,Ut,Mt.data):e.compressedTexImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+at,xt,ie,Mt.width,Mt.height,0,Mt.data):console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .setTextureCube()"):Vt?F&&e.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+at,xt,0,0,Mt.width,Mt.height,Ut,wt,Mt.data):e.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+at,xt,ie,Mt.width,Mt.height,0,Ut,wt,Mt.data)}}}else{if(J=S.mipmaps,Vt&&ye){J.length>0&&mt++;const at=It(At[0]);e.texStorage2D(n.TEXTURE_CUBE_MAP,mt,ie,at.width,at.height)}for(let at=0;at<6;at++)if(ht){Vt?F&&e.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+at,0,0,0,At[at].width,At[at].height,Ut,wt,At[at].data):e.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+at,0,ie,At[at].width,At[at].height,0,Ut,wt,At[at].data);for(let xt=0;xt<J.length;xt++){const zt=J[xt].image[at].image;Vt?F&&e.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+at,xt+1,0,0,zt.width,zt.height,Ut,wt,zt.data):e.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+at,xt+1,ie,zt.width,zt.height,0,Ut,wt,zt.data)}}else{Vt?F&&e.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+at,0,0,0,Ut,wt,At[at]):e.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+at,0,ie,Ut,wt,At[at]);for(let xt=0;xt<J.length;xt++){const Mt=J[xt];Vt?F&&e.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+at,xt+1,0,0,Ut,wt,Mt.image[at]):e.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+at,xt+1,ie,Ut,wt,Mt.image[at])}}}v(S)&&p(n.TEXTURE_CUBE_MAP),nt.__version=ot.version,S.onUpdate&&S.onUpdate(S)}C.__version=S.version}function Pt(C,S,W,it,ot,nt){const bt=s.convert(W.format,W.colorSpace),gt=s.convert(W.type),Tt=M(W.internalFormat,bt,gt,W.colorSpace),te=i.get(S),ht=i.get(W);if(ht.__renderTarget=S,!te.__hasExternalTextures){const At=Math.max(1,S.width>>nt),Ot=Math.max(1,S.height>>nt);ot===n.TEXTURE_3D||ot===n.TEXTURE_2D_ARRAY?e.texImage3D(ot,nt,Tt,At,Ot,S.depth,0,bt,gt,null):e.texImage2D(ot,nt,Tt,At,Ot,0,bt,gt,null)}e.bindFramebuffer(n.FRAMEBUFFER,C),ae(S)?o.framebufferTexture2DMultisampleEXT(n.FRAMEBUFFER,it,ot,ht.__webglTexture,0,Wt(S)):(ot===n.TEXTURE_2D||ot>=n.TEXTURE_CUBE_MAP_POSITIVE_X&&ot<=n.TEXTURE_CUBE_MAP_NEGATIVE_Z)&&n.framebufferTexture2D(n.FRAMEBUFFER,it,ot,ht.__webglTexture,nt),e.bindFramebuffer(n.FRAMEBUFFER,null)}function vt(C,S,W){if(n.bindRenderbuffer(n.RENDERBUFFER,C),S.depthBuffer){const it=S.depthTexture,ot=it&&it.isDepthTexture?it.type:null,nt=b(S.stencilBuffer,ot),bt=S.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT,gt=Wt(S);ae(S)?o.renderbufferStorageMultisampleEXT(n.RENDERBUFFER,gt,nt,S.width,S.height):W?n.renderbufferStorageMultisample(n.RENDERBUFFER,gt,nt,S.width,S.height):n.renderbufferStorage(n.RENDERBUFFER,nt,S.width,S.height),n.framebufferRenderbuffer(n.FRAMEBUFFER,bt,n.RENDERBUFFER,C)}else{const it=S.textures;for(let ot=0;ot<it.length;ot++){const nt=it[ot],bt=s.convert(nt.format,nt.colorSpace),gt=s.convert(nt.type),Tt=M(nt.internalFormat,bt,gt,nt.colorSpace),te=Wt(S);W&&ae(S)===!1?n.renderbufferStorageMultisample(n.RENDERBUFFER,te,Tt,S.width,S.height):ae(S)?o.renderbufferStorageMultisampleEXT(n.RENDERBUFFER,te,Tt,S.width,S.height):n.renderbufferStorage(n.RENDERBUFFER,Tt,S.width,S.height)}}n.bindRenderbuffer(n.RENDERBUFFER,null)}function Nt(C,S){if(S&&S.isWebGLCubeRenderTarget)throw new Error("Depth Texture with cube render targets is not supported");if(e.bindFramebuffer(n.FRAMEBUFFER,C),!(S.depthTexture&&S.depthTexture.isDepthTexture))throw new Error("renderTarget.depthTexture must be an instance of THREE.DepthTexture");const it=i.get(S.depthTexture);it.__renderTarget=S,(!it.__webglTexture||S.depthTexture.image.width!==S.width||S.depthTexture.image.height!==S.height)&&(S.depthTexture.image.width=S.width,S.depthTexture.image.height=S.height,S.depthTexture.needsUpdate=!0),Q(S.depthTexture,0);const ot=it.__webglTexture,nt=Wt(S);if(S.depthTexture.format===rs)ae(S)?o.framebufferTexture2DMultisampleEXT(n.FRAMEBUFFER,n.DEPTH_ATTACHMENT,n.TEXTURE_2D,ot,0,nt):n.framebufferTexture2D(n.FRAMEBUFFER,n.DEPTH_ATTACHMENT,n.TEXTURE_2D,ot,0);else if(S.depthTexture.format===ys)ae(S)?o.framebufferTexture2DMultisampleEXT(n.FRAMEBUFFER,n.DEPTH_STENCIL_ATTACHMENT,n.TEXTURE_2D,ot,0,nt):n.framebufferTexture2D(n.FRAMEBUFFER,n.DEPTH_STENCIL_ATTACHMENT,n.TEXTURE_2D,ot,0);else throw new Error("Unknown depthTexture format")}function Gt(C){const S=i.get(C),W=C.isWebGLCubeRenderTarget===!0;if(S.__boundDepthTexture!==C.depthTexture){const it=C.depthTexture;if(S.__depthDisposeCallback&&S.__depthDisposeCallback(),it){const ot=()=>{delete S.__boundDepthTexture,delete S.__depthDisposeCallback,it.removeEventListener("dispose",ot)};it.addEventListener("dispose",ot),S.__depthDisposeCallback=ot}S.__boundDepthTexture=it}if(C.depthTexture&&!S.__autoAllocateDepthBuffer){if(W)throw new Error("target.depthTexture not supported in Cube render targets");Nt(S.__webglFramebuffer,C)}else if(W){S.__webglDepthbuffer=[];for(let it=0;it<6;it++)if(e.bindFramebuffer(n.FRAMEBUFFER,S.__webglFramebuffer[it]),S.__webglDepthbuffer[it]===void 0)S.__webglDepthbuffer[it]=n.createRenderbuffer(),vt(S.__webglDepthbuffer[it],C,!1);else{const ot=C.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT,nt=S.__webglDepthbuffer[it];n.bindRenderbuffer(n.RENDERBUFFER,nt),n.framebufferRenderbuffer(n.FRAMEBUFFER,ot,n.RENDERBUFFER,nt)}}else if(e.bindFramebuffer(n.FRAMEBUFFER,S.__webglFramebuffer),S.__webglDepthbuffer===void 0)S.__webglDepthbuffer=n.createRenderbuffer(),vt(S.__webglDepthbuffer,C,!1);else{const it=C.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT,ot=S.__webglDepthbuffer;n.bindRenderbuffer(n.RENDERBUFFER,ot),n.framebufferRenderbuffer(n.FRAMEBUFFER,it,n.RENDERBUFFER,ot)}e.bindFramebuffer(n.FRAMEBUFFER,null)}function jt(C,S,W){const it=i.get(C);S!==void 0&&Pt(it.__webglFramebuffer,C,C.texture,n.COLOR_ATTACHMENT0,n.TEXTURE_2D,0),W!==void 0&&Gt(C)}function we(C){const S=C.texture,W=i.get(C),it=i.get(S);C.addEventListener("dispose",L);const ot=C.textures,nt=C.isWebGLCubeRenderTarget===!0,bt=ot.length>1;if(bt||(it.__webglTexture===void 0&&(it.__webglTexture=n.createTexture()),it.__version=S.version,r.memory.textures++),nt){W.__webglFramebuffer=[];for(let gt=0;gt<6;gt++)if(S.mipmaps&&S.mipmaps.length>0){W.__webglFramebuffer[gt]=[];for(let Tt=0;Tt<S.mipmaps.length;Tt++)W.__webglFramebuffer[gt][Tt]=n.createFramebuffer()}else W.__webglFramebuffer[gt]=n.createFramebuffer()}else{if(S.mipmaps&&S.mipmaps.length>0){W.__webglFramebuffer=[];for(let gt=0;gt<S.mipmaps.length;gt++)W.__webglFramebuffer[gt]=n.createFramebuffer()}else W.__webglFramebuffer=n.createFramebuffer();if(bt)for(let gt=0,Tt=ot.length;gt<Tt;gt++){const te=i.get(ot[gt]);te.__webglTexture===void 0&&(te.__webglTexture=n.createTexture(),r.memory.textures++)}if(C.samples>0&&ae(C)===!1){W.__webglMultisampledFramebuffer=n.createFramebuffer(),W.__webglColorRenderbuffer=[],e.bindFramebuffer(n.FRAMEBUFFER,W.__webglMultisampledFramebuffer);for(let gt=0;gt<ot.length;gt++){const Tt=ot[gt];W.__webglColorRenderbuffer[gt]=n.createRenderbuffer(),n.bindRenderbuffer(n.RENDERBUFFER,W.__webglColorRenderbuffer[gt]);const te=s.convert(Tt.format,Tt.colorSpace),ht=s.convert(Tt.type),At=M(Tt.internalFormat,te,ht,Tt.colorSpace,C.isXRRenderTarget===!0),Ot=Wt(C);n.renderbufferStorageMultisample(n.RENDERBUFFER,Ot,At,C.width,C.height),n.framebufferRenderbuffer(n.FRAMEBUFFER,n.COLOR_ATTACHMENT0+gt,n.RENDERBUFFER,W.__webglColorRenderbuffer[gt])}n.bindRenderbuffer(n.RENDERBUFFER,null),C.depthBuffer&&(W.__webglDepthRenderbuffer=n.createRenderbuffer(),vt(W.__webglDepthRenderbuffer,C,!0)),e.bindFramebuffer(n.FRAMEBUFFER,null)}}if(nt){e.bindTexture(n.TEXTURE_CUBE_MAP,it.__webglTexture),Ht(n.TEXTURE_CUBE_MAP,S);for(let gt=0;gt<6;gt++)if(S.mipmaps&&S.mipmaps.length>0)for(let Tt=0;Tt<S.mipmaps.length;Tt++)Pt(W.__webglFramebuffer[gt][Tt],C,S,n.COLOR_ATTACHMENT0,n.TEXTURE_CUBE_MAP_POSITIVE_X+gt,Tt);else Pt(W.__webglFramebuffer[gt],C,S,n.COLOR_ATTACHMENT0,n.TEXTURE_CUBE_MAP_POSITIVE_X+gt,0);v(S)&&p(n.TEXTURE_CUBE_MAP),e.unbindTexture()}else if(bt){for(let gt=0,Tt=ot.length;gt<Tt;gt++){const te=ot[gt],ht=i.get(te);e.bindTexture(n.TEXTURE_2D,ht.__webglTexture),Ht(n.TEXTURE_2D,te),Pt(W.__webglFramebuffer,C,te,n.COLOR_ATTACHMENT0+gt,n.TEXTURE_2D,0),v(te)&&p(n.TEXTURE_2D)}e.unbindTexture()}else{let gt=n.TEXTURE_2D;if((C.isWebGL3DRenderTarget||C.isWebGLArrayRenderTarget)&&(gt=C.isWebGL3DRenderTarget?n.TEXTURE_3D:n.TEXTURE_2D_ARRAY),e.bindTexture(gt,it.__webglTexture),Ht(gt,S),S.mipmaps&&S.mipmaps.length>0)for(let Tt=0;Tt<S.mipmaps.length;Tt++)Pt(W.__webglFramebuffer[Tt],C,S,n.COLOR_ATTACHMENT0,gt,Tt);else Pt(W.__webglFramebuffer,C,S,n.COLOR_ATTACHMENT0,gt,0);v(S)&&p(gt),e.unbindTexture()}C.depthBuffer&&Gt(C)}function Qt(C){const S=C.textures;for(let W=0,it=S.length;W<it;W++){const ot=S[W];if(v(ot)){const nt=T(C),bt=i.get(ot).__webglTexture;e.bindTexture(nt,bt),p(nt),e.unbindTexture()}}}const Ae=[],H=[];function Ze(C){if(C.samples>0){if(ae(C)===!1){const S=C.textures,W=C.width,it=C.height;let ot=n.COLOR_BUFFER_BIT;const nt=C.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT,bt=i.get(C),gt=S.length>1;if(gt)for(let Tt=0;Tt<S.length;Tt++)e.bindFramebuffer(n.FRAMEBUFFER,bt.__webglMultisampledFramebuffer),n.framebufferRenderbuffer(n.FRAMEBUFFER,n.COLOR_ATTACHMENT0+Tt,n.RENDERBUFFER,null),e.bindFramebuffer(n.FRAMEBUFFER,bt.__webglFramebuffer),n.framebufferTexture2D(n.DRAW_FRAMEBUFFER,n.COLOR_ATTACHMENT0+Tt,n.TEXTURE_2D,null,0);e.bindFramebuffer(n.READ_FRAMEBUFFER,bt.__webglMultisampledFramebuffer),e.bindFramebuffer(n.DRAW_FRAMEBUFFER,bt.__webglFramebuffer);for(let Tt=0;Tt<S.length;Tt++){if(C.resolveDepthBuffer&&(C.depthBuffer&&(ot|=n.DEPTH_BUFFER_BIT),C.stencilBuffer&&C.resolveStencilBuffer&&(ot|=n.STENCIL_BUFFER_BIT)),gt){n.framebufferRenderbuffer(n.READ_FRAMEBUFFER,n.COLOR_ATTACHMENT0,n.RENDERBUFFER,bt.__webglColorRenderbuffer[Tt]);const te=i.get(S[Tt]).__webglTexture;n.framebufferTexture2D(n.DRAW_FRAMEBUFFER,n.COLOR_ATTACHMENT0,n.TEXTURE_2D,te,0)}n.blitFramebuffer(0,0,W,it,0,0,W,it,ot,n.NEAREST),c===!0&&(Ae.length=0,H.length=0,Ae.push(n.COLOR_ATTACHMENT0+Tt),C.depthBuffer&&C.resolveDepthBuffer===!1&&(Ae.push(nt),H.push(nt),n.invalidateFramebuffer(n.DRAW_FRAMEBUFFER,H)),n.invalidateFramebuffer(n.READ_FRAMEBUFFER,Ae))}if(e.bindFramebuffer(n.READ_FRAMEBUFFER,null),e.bindFramebuffer(n.DRAW_FRAMEBUFFER,null),gt)for(let Tt=0;Tt<S.length;Tt++){e.bindFramebuffer(n.FRAMEBUFFER,bt.__webglMultisampledFramebuffer),n.framebufferRenderbuffer(n.FRAMEBUFFER,n.COLOR_ATTACHMENT0+Tt,n.RENDERBUFFER,bt.__webglColorRenderbuffer[Tt]);const te=i.get(S[Tt]).__webglTexture;e.bindFramebuffer(n.FRAMEBUFFER,bt.__webglFramebuffer),n.framebufferTexture2D(n.DRAW_FRAMEBUFFER,n.COLOR_ATTACHMENT0+Tt,n.TEXTURE_2D,te,0)}e.bindFramebuffer(n.DRAW_FRAMEBUFFER,bt.__webglMultisampledFramebuffer)}else if(C.depthBuffer&&C.resolveDepthBuffer===!1&&c){const S=C.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT;n.invalidateFramebuffer(n.DRAW_FRAMEBUFFER,[S])}}}function Wt(C){return Math.min(a.maxSamples,C.samples)}function ae(C){const S=i.get(C);return C.samples>0&&t.has("WEBGL_multisampled_render_to_texture")===!0&&S.__useRenderToTexture!==!1}function $t(C){const S=r.render.frame;l.get(C)!==S&&(l.set(C,S),C.update())}function _e(C,S){const W=C.colorSpace,it=C.format,ot=C.type;return C.isCompressedTexture===!0||C.isVideoTexture===!0||W!==Rs&&W!==Wi&&(de.getTransfer(W)===Me?(it!==oi||ot!==Di)&&console.warn("THREE.WebGLTextures: sRGB encoded textures have to use RGBAFormat and UnsignedByteType."):console.error("THREE.WebGLTextures: Unsupported texture color space:",W)),S}function It(C){return typeof HTMLImageElement<"u"&&C instanceof HTMLImageElement?(u.width=C.naturalWidth||C.width,u.height=C.naturalHeight||C.height):typeof VideoFrame<"u"&&C instanceof VideoFrame?(u.width=C.displayWidth,u.height=C.displayHeight):(u.width=C.width,u.height=C.height),u}this.allocateTextureUnit=V,this.resetTextureUnits=z,this.setTexture2D=Q,this.setTexture2DArray=Y,this.setTexture3D=ut,this.setTextureCube=B,this.rebindTextures=jt,this.setupRenderTarget=we,this.updateRenderTargetMipmap=Qt,this.updateMultisampleRenderTarget=Ze,this.setupDepthRenderbuffer=Gt,this.setupFrameBufferTexture=Pt,this.useMultisampledRTT=ae}function my(n,t){function e(i,a=Wi){let s;const r=de.getTransfer(a);if(i===Di)return n.UNSIGNED_BYTE;if(i===Xc)return n.UNSIGNED_SHORT_4_4_4_4;if(i===jc)return n.UNSIGNED_SHORT_5_5_5_1;if(i===$h)return n.UNSIGNED_INT_5_9_9_9_REV;if(i===Lh)return n.BYTE;if(i===Dh)return n.SHORT;if(i===rr)return n.UNSIGNED_SHORT;if(i===qc)return n.INT;if(i===Ca)return n.UNSIGNED_INT;if(i===pi)return n.FLOAT;if(i===mr)return n.HALF_FLOAT;if(i===Ih)return n.ALPHA;if(i===Uh)return n.RGB;if(i===oi)return n.RGBA;if(i===Oh)return n.LUMINANCE;if(i===Nh)return n.LUMINANCE_ALPHA;if(i===rs)return n.DEPTH_COMPONENT;if(i===ys)return n.DEPTH_STENCIL;if(i===Yc)return n.RED;if(i===Kc)return n.RED_INTEGER;if(i===Fh)return n.RG;if(i===Zc)return n.RG_INTEGER;if(i===Jc)return n.RGBA_INTEGER;if(i===lo||i===co||i===uo||i===ho)if(r===Me)if(s=t.get("WEBGL_compressed_texture_s3tc_srgb"),s!==null){if(i===lo)return s.COMPRESSED_SRGB_S3TC_DXT1_EXT;if(i===co)return s.COMPRESSED_SRGB_ALPHA_S3TC_DXT1_EXT;if(i===uo)return s.COMPRESSED_SRGB_ALPHA_S3TC_DXT3_EXT;if(i===ho)return s.COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT}else return null;else if(s=t.get("WEBGL_compressed_texture_s3tc"),s!==null){if(i===lo)return s.COMPRESSED_RGB_S3TC_DXT1_EXT;if(i===co)return s.COMPRESSED_RGBA_S3TC_DXT1_EXT;if(i===uo)return s.COMPRESSED_RGBA_S3TC_DXT3_EXT;if(i===ho)return s.COMPRESSED_RGBA_S3TC_DXT5_EXT}else return null;if(i===rc||i===oc||i===lc||i===cc)if(s=t.get("WEBGL_compressed_texture_pvrtc"),s!==null){if(i===rc)return s.COMPRESSED_RGB_PVRTC_4BPPV1_IMG;if(i===oc)return s.COMPRESSED_RGB_PVRTC_2BPPV1_IMG;if(i===lc)return s.COMPRESSED_RGBA_PVRTC_4BPPV1_IMG;if(i===cc)return s.COMPRESSED_RGBA_PVRTC_2BPPV1_IMG}else return null;if(i===uc||i===dc||i===hc)if(s=t.get("WEBGL_compressed_texture_etc"),s!==null){if(i===uc||i===dc)return r===Me?s.COMPRESSED_SRGB8_ETC2:s.COMPRESSED_RGB8_ETC2;if(i===hc)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ETC2_EAC:s.COMPRESSED_RGBA8_ETC2_EAC}else return null;if(i===fc||i===pc||i===mc||i===gc||i===vc||i===_c||i===yc||i===bc||i===xc||i===Mc||i===Sc||i===Ec||i===wc||i===Tc)if(s=t.get("WEBGL_compressed_texture_astc"),s!==null){if(i===fc)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR:s.COMPRESSED_RGBA_ASTC_4x4_KHR;if(i===pc)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ASTC_5x4_KHR:s.COMPRESSED_RGBA_ASTC_5x4_KHR;if(i===mc)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ASTC_5x5_KHR:s.COMPRESSED_RGBA_ASTC_5x5_KHR;if(i===gc)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ASTC_6x5_KHR:s.COMPRESSED_RGBA_ASTC_6x5_KHR;if(i===vc)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ASTC_6x6_KHR:s.COMPRESSED_RGBA_ASTC_6x6_KHR;if(i===_c)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ASTC_8x5_KHR:s.COMPRESSED_RGBA_ASTC_8x5_KHR;if(i===yc)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ASTC_8x6_KHR:s.COMPRESSED_RGBA_ASTC_8x6_KHR;if(i===bc)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ASTC_8x8_KHR:s.COMPRESSED_RGBA_ASTC_8x8_KHR;if(i===xc)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ASTC_10x5_KHR:s.COMPRESSED_RGBA_ASTC_10x5_KHR;if(i===Mc)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ASTC_10x6_KHR:s.COMPRESSED_RGBA_ASTC_10x6_KHR;if(i===Sc)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ASTC_10x8_KHR:s.COMPRESSED_RGBA_ASTC_10x8_KHR;if(i===Ec)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ASTC_10x10_KHR:s.COMPRESSED_RGBA_ASTC_10x10_KHR;if(i===wc)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ASTC_12x10_KHR:s.COMPRESSED_RGBA_ASTC_12x10_KHR;if(i===Tc)return r===Me?s.COMPRESSED_SRGB8_ALPHA8_ASTC_12x12_KHR:s.COMPRESSED_RGBA_ASTC_12x12_KHR}else return null;if(i===fo||i===Ac||i===kc)if(s=t.get("EXT_texture_compression_bptc"),s!==null){if(i===fo)return r===Me?s.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT:s.COMPRESSED_RGBA_BPTC_UNORM_EXT;if(i===Ac)return s.COMPRESSED_RGB_BPTC_SIGNED_FLOAT_EXT;if(i===kc)return s.COMPRESSED_RGB_BPTC_UNSIGNED_FLOAT_EXT}else return null;if(i===zh||i===Rc||i===Cc||i===Pc)if(s=t.get("EXT_texture_compression_rgtc"),s!==null){if(i===fo)return s.COMPRESSED_RED_RGTC1_EXT;if(i===Rc)return s.COMPRESSED_SIGNED_RED_RGTC1_EXT;if(i===Cc)return s.COMPRESSED_RED_GREEN_RGTC2_EXT;if(i===Pc)return s.COMPRESSED_SIGNED_RED_GREEN_RGTC2_EXT}else return null;return i===_s?n.UNSIGNED_INT_24_8:n[i]!==void 0?n[i]:null}return{convert:e}}class gy extends zn{constructor(t=[]){super(),this.isArrayCamera=!0,this.cameras=t}}class ve extends je{constructor(){super(),this.isGroup=!0,this.type="Group"}}const vy={type:"move"};class Cl{constructor(){this._targetRay=null,this._grip=null,this._hand=null}getHandSpace(){return this._hand===null&&(this._hand=new ve,this._hand.matrixAutoUpdate=!1,this._hand.visible=!1,this._hand.joints={},this._hand.inputState={pinching:!1}),this._hand}getTargetRaySpace(){return this._targetRay===null&&(this._targetRay=new ve,this._targetRay.matrixAutoUpdate=!1,this._targetRay.visible=!1,this._targetRay.hasLinearVelocity=!1,this._targetRay.linearVelocity=new $,this._targetRay.hasAngularVelocity=!1,this._targetRay.angularVelocity=new $),this._targetRay}getGripSpace(){return this._grip===null&&(this._grip=new ve,this._grip.matrixAutoUpdate=!1,this._grip.visible=!1,this._grip.hasLinearVelocity=!1,this._grip.linearVelocity=new $,this._grip.hasAngularVelocity=!1,this._grip.angularVelocity=new $),this._grip}dispatchEvent(t){return this._targetRay!==null&&this._targetRay.dispatchEvent(t),this._grip!==null&&this._grip.dispatchEvent(t),this._hand!==null&&this._hand.dispatchEvent(t),this}connect(t){if(t&&t.hand){const e=this._hand;if(e)for(const i of t.hand.values())this._getHandJoint(e,i)}return this.dispatchEvent({type:"connected",data:t}),this}disconnect(t){return this.dispatchEvent({type:"disconnected",data:t}),this._targetRay!==null&&(this._targetRay.visible=!1),this._grip!==null&&(this._grip.visible=!1),this._hand!==null&&(this._hand.visible=!1),this}update(t,e,i){let a=null,s=null,r=null;const o=this._targetRay,c=this._grip,u=this._hand;if(t&&e.session.visibilityState!=="visible-blurred"){if(u&&t.hand){r=!0;for(const _ of t.hand.values()){const v=e.getJointPose(_,i),p=this._getHandJoint(u,_);v!==null&&(p.matrix.fromArray(v.transform.matrix),p.matrix.decompose(p.position,p.rotation,p.scale),p.matrixWorldNeedsUpdate=!0,p.jointRadius=v.radius),p.visible=v!==null}const l=u.joints["index-finger-tip"],d=u.joints["thumb-tip"],m=l.position.distanceTo(d.position),f=.02,g=.005;u.inputState.pinching&&m>f+g?(u.inputState.pinching=!1,this.dispatchEvent({type:"pinchend",handedness:t.handedness,target:this})):!u.inputState.pinching&&m<=f-g&&(u.inputState.pinching=!0,this.dispatchEvent({type:"pinchstart",handedness:t.handedness,target:this}))}else c!==null&&t.gripSpace&&(s=e.getPose(t.gripSpace,i),s!==null&&(c.matrix.fromArray(s.transform.matrix),c.matrix.decompose(c.position,c.rotation,c.scale),c.matrixWorldNeedsUpdate=!0,s.linearVelocity?(c.hasLinearVelocity=!0,c.linearVelocity.copy(s.linearVelocity)):c.hasLinearVelocity=!1,s.angularVelocity?(c.hasAngularVelocity=!0,c.angularVelocity.copy(s.angularVelocity)):c.hasAngularVelocity=!1));o!==null&&(a=e.getPose(t.targetRaySpace,i),a===null&&s!==null&&(a=s),a!==null&&(o.matrix.fromArray(a.transform.matrix),o.matrix.decompose(o.position,o.rotation,o.scale),o.matrixWorldNeedsUpdate=!0,a.linearVelocity?(o.hasLinearVelocity=!0,o.linearVelocity.copy(a.linearVelocity)):o.hasLinearVelocity=!1,a.angularVelocity?(o.hasAngularVelocity=!0,o.angularVelocity.copy(a.angularVelocity)):o.hasAngularVelocity=!1,this.dispatchEvent(vy)))}return o!==null&&(o.visible=a!==null),c!==null&&(c.visible=s!==null),u!==null&&(u.visible=r!==null),this}_getHandJoint(t,e){if(t.joints[e.jointName]===void 0){const i=new ve;i.matrixAutoUpdate=!1,i.visible=!1,t.joints[e.jointName]=i,t.add(i)}return t.joints[e.jointName]}}const _y=`
void main() {

	gl_Position = vec4( position, 1.0 );

}`,yy=`
uniform sampler2DArray depthColor;
uniform float depthWidth;
uniform float depthHeight;

void main() {

	vec2 coord = vec2( gl_FragCoord.x / depthWidth, gl_FragCoord.y / depthHeight );

	if ( coord.x >= 1.0 ) {

		gl_FragDepth = texture( depthColor, vec3( coord.x - 1.0, coord.y, 1 ) ).r;

	} else {

		gl_FragDepth = texture( depthColor, vec3( coord.x, coord.y, 0 ) ).r;

	}

}`;class by{constructor(){this.texture=null,this.mesh=null,this.depthNear=0,this.depthFar=0}init(t,e,i){if(this.texture===null){const a=new mn,s=t.properties.get(a);s.__webglTexture=e.texture,(e.depthNear!=i.depthNear||e.depthFar!=i.depthFar)&&(this.depthNear=e.depthNear,this.depthFar=e.depthFar),this.texture=a}}getMesh(t){if(this.texture!==null&&this.mesh===null){const e=t.cameras[0].viewport,i=new ia({vertexShader:_y,fragmentShader:yy,uniforms:{depthColor:{value:this.texture},depthWidth:{value:e.z},depthHeight:{value:e.w}}});this.mesh=new Ft(new Ta(20,20),i)}return this.mesh}reset(){this.texture=null,this.mesh=null}getDepthTexture(){return this.texture}}class xy extends $a{constructor(t,e){super();const i=this;let a=null,s=1,r=null,o="local-floor",c=1,u=null,l=null,d=null,m=null,f=null,g=null;const _=new by,v=e.getContextAttributes();let p=null,T=null;const M=[],b=[],U=new yt;let R=null;const L=new zn;L.viewport=new Ee;const D=new zn;D.viewport=new Ee;const k=[L,D],E=new gy;let w=null,z=null;this.cameraAutoUpdate=!0,this.enabled=!1,this.isPresenting=!1,this.getController=function(et){let dt=M[et];return dt===void 0&&(dt=new Cl,M[et]=dt),dt.getTargetRaySpace()},this.getControllerGrip=function(et){let dt=M[et];return dt===void 0&&(dt=new Cl,M[et]=dt),dt.getGripSpace()},this.getHand=function(et){let dt=M[et];return dt===void 0&&(dt=new Cl,M[et]=dt),dt.getHandSpace()};function V(et){const dt=b.indexOf(et.inputSource);if(dt===-1)return;const Pt=M[dt];Pt!==void 0&&(Pt.update(et.inputSource,et.frame,u||r),Pt.dispatchEvent({type:et.type,data:et.inputSource}))}function j(){a.removeEventListener("select",V),a.removeEventListener("selectstart",V),a.removeEventListener("selectend",V),a.removeEventListener("squeeze",V),a.removeEventListener("squeezestart",V),a.removeEventListener("squeezeend",V),a.removeEventListener("end",j),a.removeEventListener("inputsourceschange",Q);for(let et=0;et<M.length;et++){const dt=b[et];dt!==null&&(b[et]=null,M[et].disconnect(dt))}w=null,z=null,_.reset(),t.setRenderTarget(p),f=null,m=null,d=null,a=null,T=null,Zt.stop(),i.isPresenting=!1,t.setPixelRatio(R),t.setSize(U.width,U.height,!1),i.dispatchEvent({type:"sessionend"})}this.setFramebufferScaleFactor=function(et){s=et,i.isPresenting===!0&&console.warn("THREE.WebXRManager: Cannot change framebuffer scale while presenting.")},this.setReferenceSpaceType=function(et){o=et,i.isPresenting===!0&&console.warn("THREE.WebXRManager: Cannot change reference space type while presenting.")},this.getReferenceSpace=function(){return u||r},this.setReferenceSpace=function(et){u=et},this.getBaseLayer=function(){return m!==null?m:f},this.getBinding=function(){return d},this.getFrame=function(){return g},this.getSession=function(){return a},this.setSession=async function(et){if(a=et,a!==null){if(p=t.getRenderTarget(),a.addEventListener("select",V),a.addEventListener("selectstart",V),a.addEventListener("selectend",V),a.addEventListener("squeeze",V),a.addEventListener("squeezestart",V),a.addEventListener("squeezeend",V),a.addEventListener("end",j),a.addEventListener("inputsourceschange",Q),v.xrCompatible!==!0&&await e.makeXRCompatible(),R=t.getPixelRatio(),t.getSize(U),a.renderState.layers===void 0){const dt={antialias:v.antialias,alpha:!0,depth:v.depth,stencil:v.stencil,framebufferScaleFactor:s};f=new XRWebGLLayer(a,e,dt),a.updateRenderState({baseLayer:f}),t.setPixelRatio(1),t.setSize(f.framebufferWidth,f.framebufferHeight,!1),T=new Pa(f.framebufferWidth,f.framebufferHeight,{format:oi,type:Di,colorSpace:t.outputColorSpace,stencilBuffer:v.stencil})}else{let dt=null,Pt=null,vt=null;v.depth&&(vt=v.stencil?e.DEPTH24_STENCIL8:e.DEPTH_COMPONENT24,dt=v.stencil?ys:rs,Pt=v.stencil?_s:Ca);const Nt={colorFormat:e.RGBA8,depthFormat:vt,scaleFactor:s};d=new XRWebGLBinding(a,e),m=d.createProjectionLayer(Nt),a.updateRenderState({layers:[m]}),t.setPixelRatio(1),t.setSize(m.textureWidth,m.textureHeight,!1),T=new Pa(m.textureWidth,m.textureHeight,{format:oi,type:Di,depthTexture:new tf(m.textureWidth,m.textureHeight,Pt,void 0,void 0,void 0,void 0,void 0,void 0,dt),stencilBuffer:v.stencil,colorSpace:t.outputColorSpace,samples:v.antialias?4:0,resolveDepthBuffer:m.ignoreDepthValues===!1})}T.isXRRenderTarget=!0,this.setFoveation(c),u=null,r=await a.requestReferenceSpace(o),Zt.setContext(a),Zt.start(),i.isPresenting=!0,i.dispatchEvent({type:"sessionstart"})}},this.getEnvironmentBlendMode=function(){if(a!==null)return a.environmentBlendMode},this.getDepthTexture=function(){return _.getDepthTexture()};function Q(et){for(let dt=0;dt<et.removed.length;dt++){const Pt=et.removed[dt],vt=b.indexOf(Pt);vt>=0&&(b[vt]=null,M[vt].disconnect(Pt))}for(let dt=0;dt<et.added.length;dt++){const Pt=et.added[dt];let vt=b.indexOf(Pt);if(vt===-1){for(let Gt=0;Gt<M.length;Gt++)if(Gt>=b.length){b.push(Pt),vt=Gt;break}else if(b[Gt]===null){b[Gt]=Pt,vt=Gt;break}if(vt===-1)break}const Nt=M[vt];Nt&&Nt.connect(Pt)}}const Y=new $,ut=new $;function B(et,dt,Pt){Y.setFromMatrixPosition(dt.matrixWorld),ut.setFromMatrixPosition(Pt.matrixWorld);const vt=Y.distanceTo(ut),Nt=dt.projectionMatrix.elements,Gt=Pt.projectionMatrix.elements,jt=Nt[14]/(Nt[10]-1),we=Nt[14]/(Nt[10]+1),Qt=(Nt[9]+1)/Nt[5],Ae=(Nt[9]-1)/Nt[5],H=(Nt[8]-1)/Nt[0],Ze=(Gt[8]+1)/Gt[0],Wt=jt*H,ae=jt*Ze,$t=vt/(-H+Ze),_e=$t*-H;if(dt.matrixWorld.decompose(et.position,et.quaternion,et.scale),et.translateX(_e),et.translateZ($t),et.matrixWorld.compose(et.position,et.quaternion,et.scale),et.matrixWorldInverse.copy(et.matrixWorld).invert(),Nt[10]===-1)et.projectionMatrix.copy(dt.projectionMatrix),et.projectionMatrixInverse.copy(dt.projectionMatrixInverse);else{const It=jt+$t,C=we+$t,S=Wt-_e,W=ae+(vt-_e),it=Qt*we/C*It,ot=Ae*we/C*It;et.projectionMatrix.makePerspective(S,W,it,ot,It,C),et.projectionMatrixInverse.copy(et.projectionMatrix).invert()}}function ft(et,dt){dt===null?et.matrixWorld.copy(et.matrix):et.matrixWorld.multiplyMatrices(dt.matrixWorld,et.matrix),et.matrixWorldInverse.copy(et.matrixWorld).invert()}this.updateCamera=function(et){if(a===null)return;let dt=et.near,Pt=et.far;_.texture!==null&&(_.depthNear>0&&(dt=_.depthNear),_.depthFar>0&&(Pt=_.depthFar)),E.near=D.near=L.near=dt,E.far=D.far=L.far=Pt,(w!==E.near||z!==E.far)&&(a.updateRenderState({depthNear:E.near,depthFar:E.far}),w=E.near,z=E.far),L.layers.mask=et.layers.mask|2,D.layers.mask=et.layers.mask|4,E.layers.mask=L.layers.mask|D.layers.mask;const vt=et.parent,Nt=E.cameras;ft(E,vt);for(let Gt=0;Gt<Nt.length;Gt++)ft(Nt[Gt],vt);Nt.length===2?B(E,L,D):E.projectionMatrix.copy(L.projectionMatrix),Et(et,E,vt)};function Et(et,dt,Pt){Pt===null?et.matrix.copy(dt.matrixWorld):(et.matrix.copy(Pt.matrixWorld),et.matrix.invert(),et.matrix.multiply(dt.matrixWorld)),et.matrix.decompose(et.position,et.quaternion,et.scale),et.updateMatrixWorld(!0),et.projectionMatrix.copy(dt.projectionMatrix),et.projectionMatrixInverse.copy(dt.projectionMatrixInverse),et.isPerspectiveCamera&&(et.fov=Lc*2*Math.atan(1/et.projectionMatrix.elements[5]),et.zoom=1)}this.getCamera=function(){return E},this.getFoveation=function(){if(!(m===null&&f===null))return c},this.setFoveation=function(et){c=et,m!==null&&(m.fixedFoveation=et),f!==null&&f.fixedFoveation!==void 0&&(f.fixedFoveation=et)},this.hasDepthSensing=function(){return _.texture!==null},this.getDepthSensingMesh=function(){return _.getMesh(E)};let Dt=null;function Ht(et,dt){if(l=dt.getViewerPose(u||r),g=dt,l!==null){const Pt=l.views;f!==null&&(t.setRenderTargetFramebuffer(T,f.framebuffer),t.setRenderTarget(T));let vt=!1;Pt.length!==E.cameras.length&&(E.cameras.length=0,vt=!0);for(let Gt=0;Gt<Pt.length;Gt++){const jt=Pt[Gt];let we=null;if(f!==null)we=f.getViewport(jt);else{const Ae=d.getViewSubImage(m,jt);we=Ae.viewport,Gt===0&&(t.setRenderTargetTextures(T,Ae.colorTexture,m.ignoreDepthValues?void 0:Ae.depthStencilTexture),t.setRenderTarget(T))}let Qt=k[Gt];Qt===void 0&&(Qt=new zn,Qt.layers.enable(Gt),Qt.viewport=new Ee,k[Gt]=Qt),Qt.matrix.fromArray(jt.transform.matrix),Qt.matrix.decompose(Qt.position,Qt.quaternion,Qt.scale),Qt.projectionMatrix.fromArray(jt.projectionMatrix),Qt.projectionMatrixInverse.copy(Qt.projectionMatrix).invert(),Qt.viewport.set(we.x,we.y,we.width,we.height),Gt===0&&(E.matrix.copy(Qt.matrix),E.matrix.decompose(E.position,E.quaternion,E.scale)),vt===!0&&E.cameras.push(Qt)}const Nt=a.enabledFeatures;if(Nt&&Nt.includes("depth-sensing")){const Gt=d.getDepthInformation(Pt[0]);Gt&&Gt.isValid&&Gt.texture&&_.init(t,Gt,a.renderState)}}for(let Pt=0;Pt<M.length;Pt++){const vt=b[Pt],Nt=M[Pt];vt!==null&&Nt!==void 0&&Nt.update(vt,dt,u||r)}Dt&&Dt(et,dt),dt.detectedPlanes&&i.dispatchEvent({type:"planesdetected",data:dt}),g=null}const Zt=new Jh;Zt.setAnimationLoop(Ht),this.setAnimationLoop=function(et){Dt=et},this.dispose=function(){}}}const da=new _i,My=new fe;function Sy(n,t){function e(v,p){v.matrixAutoUpdate===!0&&v.updateMatrix(),p.value.copy(v.matrix)}function i(v,p){p.color.getRGB(v.fogColor.value,Yh(n)),p.isFog?(v.fogNear.value=p.near,v.fogFar.value=p.far):p.isFogExp2&&(v.fogDensity.value=p.density)}function a(v,p,T,M,b){p.isMeshBasicMaterial||p.isMeshLambertMaterial?s(v,p):p.isMeshToonMaterial?(s(v,p),d(v,p)):p.isMeshPhongMaterial?(s(v,p),l(v,p)):p.isMeshStandardMaterial?(s(v,p),m(v,p),p.isMeshPhysicalMaterial&&f(v,p,b)):p.isMeshMatcapMaterial?(s(v,p),g(v,p)):p.isMeshDepthMaterial?s(v,p):p.isMeshDistanceMaterial?(s(v,p),_(v,p)):p.isMeshNormalMaterial?s(v,p):p.isLineBasicMaterial?(r(v,p),p.isLineDashedMaterial&&o(v,p)):p.isPointsMaterial?c(v,p,T,M):p.isSpriteMaterial?u(v,p):p.isShadowMaterial?(v.color.value.copy(p.color),v.opacity.value=p.opacity):p.isShaderMaterial&&(p.uniformsNeedUpdate=!1)}function s(v,p){v.opacity.value=p.opacity,p.color&&v.diffuse.value.copy(p.color),p.emissive&&v.emissive.value.copy(p.emissive).multiplyScalar(p.emissiveIntensity),p.map&&(v.map.value=p.map,e(p.map,v.mapTransform)),p.alphaMap&&(v.alphaMap.value=p.alphaMap,e(p.alphaMap,v.alphaMapTransform)),p.bumpMap&&(v.bumpMap.value=p.bumpMap,e(p.bumpMap,v.bumpMapTransform),v.bumpScale.value=p.bumpScale,p.side===En&&(v.bumpScale.value*=-1)),p.normalMap&&(v.normalMap.value=p.normalMap,e(p.normalMap,v.normalMapTransform),v.normalScale.value.copy(p.normalScale),p.side===En&&v.normalScale.value.negate()),p.displacementMap&&(v.displacementMap.value=p.displacementMap,e(p.displacementMap,v.displacementMapTransform),v.displacementScale.value=p.displacementScale,v.displacementBias.value=p.displacementBias),p.emissiveMap&&(v.emissiveMap.value=p.emissiveMap,e(p.emissiveMap,v.emissiveMapTransform)),p.specularMap&&(v.specularMap.value=p.specularMap,e(p.specularMap,v.specularMapTransform)),p.alphaTest>0&&(v.alphaTest.value=p.alphaTest);const T=t.get(p),M=T.envMap,b=T.envMapRotation;M&&(v.envMap.value=M,da.copy(b),da.x*=-1,da.y*=-1,da.z*=-1,M.isCubeTexture&&M.isRenderTargetTexture===!1&&(da.y*=-1,da.z*=-1),v.envMapRotation.value.setFromMatrix4(My.makeRotationFromEuler(da)),v.flipEnvMap.value=M.isCubeTexture&&M.isRenderTargetTexture===!1?-1:1,v.reflectivity.value=p.reflectivity,v.ior.value=p.ior,v.refractionRatio.value=p.refractionRatio),p.lightMap&&(v.lightMap.value=p.lightMap,v.lightMapIntensity.value=p.lightMapIntensity,e(p.lightMap,v.lightMapTransform)),p.aoMap&&(v.aoMap.value=p.aoMap,v.aoMapIntensity.value=p.aoMapIntensity,e(p.aoMap,v.aoMapTransform))}function r(v,p){v.diffuse.value.copy(p.color),v.opacity.value=p.opacity,p.map&&(v.map.value=p.map,e(p.map,v.mapTransform))}function o(v,p){v.dashSize.value=p.dashSize,v.totalSize.value=p.dashSize+p.gapSize,v.scale.value=p.scale}function c(v,p,T,M){v.diffuse.value.copy(p.color),v.opacity.value=p.opacity,v.size.value=p.size*T,v.scale.value=M*.5,p.map&&(v.map.value=p.map,e(p.map,v.uvTransform)),p.alphaMap&&(v.alphaMap.value=p.alphaMap,e(p.alphaMap,v.alphaMapTransform)),p.alphaTest>0&&(v.alphaTest.value=p.alphaTest)}function u(v,p){v.diffuse.value.copy(p.color),v.opacity.value=p.opacity,v.rotation.value=p.rotation,p.map&&(v.map.value=p.map,e(p.map,v.mapTransform)),p.alphaMap&&(v.alphaMap.value=p.alphaMap,e(p.alphaMap,v.alphaMapTransform)),p.alphaTest>0&&(v.alphaTest.value=p.alphaTest)}function l(v,p){v.specular.value.copy(p.specular),v.shininess.value=Math.max(p.shininess,1e-4)}function d(v,p){p.gradientMap&&(v.gradientMap.value=p.gradientMap)}function m(v,p){v.metalness.value=p.metalness,p.metalnessMap&&(v.metalnessMap.value=p.metalnessMap,e(p.metalnessMap,v.metalnessMapTransform)),v.roughness.value=p.roughness,p.roughnessMap&&(v.roughnessMap.value=p.roughnessMap,e(p.roughnessMap,v.roughnessMapTransform)),p.envMap&&(v.envMapIntensity.value=p.envMapIntensity)}function f(v,p,T){v.ior.value=p.ior,p.sheen>0&&(v.sheenColor.value.copy(p.sheenColor).multiplyScalar(p.sheen),v.sheenRoughness.value=p.sheenRoughness,p.sheenColorMap&&(v.sheenColorMap.value=p.sheenColorMap,e(p.sheenColorMap,v.sheenColorMapTransform)),p.sheenRoughnessMap&&(v.sheenRoughnessMap.value=p.sheenRoughnessMap,e(p.sheenRoughnessMap,v.sheenRoughnessMapTransform))),p.clearcoat>0&&(v.clearcoat.value=p.clearcoat,v.clearcoatRoughness.value=p.clearcoatRoughness,p.clearcoatMap&&(v.clearcoatMap.value=p.clearcoatMap,e(p.clearcoatMap,v.clearcoatMapTransform)),p.clearcoatRoughnessMap&&(v.clearcoatRoughnessMap.value=p.clearcoatRoughnessMap,e(p.clearcoatRoughnessMap,v.clearcoatRoughnessMapTransform)),p.clearcoatNormalMap&&(v.clearcoatNormalMap.value=p.clearcoatNormalMap,e(p.clearcoatNormalMap,v.clearcoatNormalMapTransform),v.clearcoatNormalScale.value.copy(p.clearcoatNormalScale),p.side===En&&v.clearcoatNormalScale.value.negate())),p.dispersion>0&&(v.dispersion.value=p.dispersion),p.iridescence>0&&(v.iridescence.value=p.iridescence,v.iridescenceIOR.value=p.iridescenceIOR,v.iridescenceThicknessMinimum.value=p.iridescenceThicknessRange[0],v.iridescenceThicknessMaximum.value=p.iridescenceThicknessRange[1],p.iridescenceMap&&(v.iridescenceMap.value=p.iridescenceMap,e(p.iridescenceMap,v.iridescenceMapTransform)),p.iridescenceThicknessMap&&(v.iridescenceThicknessMap.value=p.iridescenceThicknessMap,e(p.iridescenceThicknessMap,v.iridescenceThicknessMapTransform))),p.transmission>0&&(v.transmission.value=p.transmission,v.transmissionSamplerMap.value=T.texture,v.transmissionSamplerSize.value.set(T.width,T.height),p.transmissionMap&&(v.transmissionMap.value=p.transmissionMap,e(p.transmissionMap,v.transmissionMapTransform)),v.thickness.value=p.thickness,p.thicknessMap&&(v.thicknessMap.value=p.thicknessMap,e(p.thicknessMap,v.thicknessMapTransform)),v.attenuationDistance.value=p.attenuationDistance,v.attenuationColor.value.copy(p.attenuationColor)),p.anisotropy>0&&(v.anisotropyVector.value.set(p.anisotropy*Math.cos(p.anisotropyRotation),p.anisotropy*Math.sin(p.anisotropyRotation)),p.anisotropyMap&&(v.anisotropyMap.value=p.anisotropyMap,e(p.anisotropyMap,v.anisotropyMapTransform))),v.specularIntensity.value=p.specularIntensity,v.specularColor.value.copy(p.specularColor),p.specularColorMap&&(v.specularColorMap.value=p.specularColorMap,e(p.specularColorMap,v.specularColorMapTransform)),p.specularIntensityMap&&(v.specularIntensityMap.value=p.specularIntensityMap,e(p.specularIntensityMap,v.specularIntensityMapTransform))}function g(v,p){p.matcap&&(v.matcap.value=p.matcap)}function _(v,p){const T=t.get(p).light;v.referencePosition.value.setFromMatrixPosition(T.matrixWorld),v.nearDistance.value=T.shadow.camera.near,v.farDistance.value=T.shadow.camera.far}return{refreshFogUniforms:i,refreshMaterialUniforms:a}}function Ey(n,t,e,i){let a={},s={},r=[];const o=n.getParameter(n.MAX_UNIFORM_BUFFER_BINDINGS);function c(T,M){const b=M.program;i.uniformBlockBinding(T,b)}function u(T,M){let b=a[T.id];b===void 0&&(g(T),b=l(T),a[T.id]=b,T.addEventListener("dispose",v));const U=M.program;i.updateUBOMapping(T,U);const R=t.render.frame;s[T.id]!==R&&(m(T),s[T.id]=R)}function l(T){const M=d();T.__bindingPointIndex=M;const b=n.createBuffer(),U=T.__size,R=T.usage;return n.bindBuffer(n.UNIFORM_BUFFER,b),n.bufferData(n.UNIFORM_BUFFER,U,R),n.bindBuffer(n.UNIFORM_BUFFER,null),n.bindBufferBase(n.UNIFORM_BUFFER,M,b),b}function d(){for(let T=0;T<o;T++)if(r.indexOf(T)===-1)return r.push(T),T;return console.error("THREE.WebGLRenderer: Maximum number of simultaneously usable uniforms groups reached."),0}function m(T){const M=a[T.id],b=T.uniforms,U=T.__cache;n.bindBuffer(n.UNIFORM_BUFFER,M);for(let R=0,L=b.length;R<L;R++){const D=Array.isArray(b[R])?b[R]:[b[R]];for(let k=0,E=D.length;k<E;k++){const w=D[k];if(f(w,R,k,U)===!0){const z=w.__offset,V=Array.isArray(w.value)?w.value:[w.value];let j=0;for(let Q=0;Q<V.length;Q++){const Y=V[Q],ut=_(Y);typeof Y=="number"||typeof Y=="boolean"?(w.__data[0]=Y,n.bufferSubData(n.UNIFORM_BUFFER,z+j,w.__data)):Y.isMatrix3?(w.__data[0]=Y.elements[0],w.__data[1]=Y.elements[1],w.__data[2]=Y.elements[2],w.__data[3]=0,w.__data[4]=Y.elements[3],w.__data[5]=Y.elements[4],w.__data[6]=Y.elements[5],w.__data[7]=0,w.__data[8]=Y.elements[6],w.__data[9]=Y.elements[7],w.__data[10]=Y.elements[8],w.__data[11]=0):(Y.toArray(w.__data,j),j+=ut.storage/Float32Array.BYTES_PER_ELEMENT)}n.bufferSubData(n.UNIFORM_BUFFER,z,w.__data)}}}n.bindBuffer(n.UNIFORM_BUFFER,null)}function f(T,M,b,U){const R=T.value,L=M+"_"+b;if(U[L]===void 0)return typeof R=="number"||typeof R=="boolean"?U[L]=R:U[L]=R.clone(),!0;{const D=U[L];if(typeof R=="number"||typeof R=="boolean"){if(D!==R)return U[L]=R,!0}else if(D.equals(R)===!1)return D.copy(R),!0}return!1}function g(T){const M=T.uniforms;let b=0;const U=16;for(let L=0,D=M.length;L<D;L++){const k=Array.isArray(M[L])?M[L]:[M[L]];for(let E=0,w=k.length;E<w;E++){const z=k[E],V=Array.isArray(z.value)?z.value:[z.value];for(let j=0,Q=V.length;j<Q;j++){const Y=V[j],ut=_(Y),B=b%U,ft=B%ut.boundary,Et=B+ft;b+=ft,Et!==0&&U-Et<ut.storage&&(b+=U-Et),z.__data=new Float32Array(ut.storage/Float32Array.BYTES_PER_ELEMENT),z.__offset=b,b+=ut.storage}}}const R=b%U;return R>0&&(b+=U-R),T.__size=b,T.__cache={},this}function _(T){const M={boundary:0,storage:0};return typeof T=="number"||typeof T=="boolean"?(M.boundary=4,M.storage=4):T.isVector2?(M.boundary=8,M.storage=8):T.isVector3||T.isColor?(M.boundary=16,M.storage=12):T.isVector4?(M.boundary=16,M.storage=16):T.isMatrix3?(M.boundary=48,M.storage=48):T.isMatrix4?(M.boundary=64,M.storage=64):T.isTexture?console.warn("THREE.WebGLRenderer: Texture samplers can not be part of an uniforms group."):console.warn("THREE.WebGLRenderer: Unsupported uniform value type.",T),M}function v(T){const M=T.target;M.removeEventListener("dispose",v);const b=r.indexOf(M.__bindingPointIndex);r.splice(b,1),n.deleteBuffer(a[M.id]),delete a[M.id],delete s[M.id]}function p(){for(const T in a)n.deleteBuffer(a[T]);r=[],a={},s={}}return{bind:c,update:u,dispose:p}}class wy{constructor(t={}){const{canvas:e=fm(),context:i=null,depth:a=!0,stencil:s=!1,alpha:r=!1,antialias:o=!1,premultipliedAlpha:c=!0,preserveDrawingBuffer:u=!1,powerPreference:l="default",failIfMajorPerformanceCaveat:d=!1,reverseDepthBuffer:m=!1}=t;this.isWebGLRenderer=!0;let f;if(i!==null){if(typeof WebGLRenderingContext<"u"&&i instanceof WebGLRenderingContext)throw new Error("THREE.WebGLRenderer: WebGL 1 is not supported since r163.");f=i.getContextAttributes().alpha}else f=r;const g=new Uint32Array(4),_=new Int32Array(4);let v=null,p=null;const T=[],M=[];this.domElement=e,this.debug={checkShaderErrors:!0,onShaderError:null},this.autoClear=!0,this.autoClearColor=!0,this.autoClearDepth=!0,this.autoClearStencil=!0,this.sortObjects=!0,this.clippingPlanes=[],this.localClippingEnabled=!1,this._outputColorSpace=Pn,this.toneMapping=Ki,this.toneMappingExposure=1;const b=this;let U=!1,R=0,L=0,D=null,k=-1,E=null;const w=new Ee,z=new Ee;let V=null;const j=new le(0);let Q=0,Y=e.width,ut=e.height,B=1,ft=null,Et=null;const Dt=new Ee(0,0,Y,ut),Ht=new Ee(0,0,Y,ut);let Zt=!1;const et=new tu;let dt=!1,Pt=!1;const vt=new fe,Nt=new fe,Gt=new $,jt=new Ee,we={background:null,fog:null,environment:null,overrideMaterial:null,isScene:!0};let Qt=!1;function Ae(){return D===null?B:1}let H=i;function Ze(A,G){return e.getContext(A,G)}try{const A={alpha:!0,depth:a,stencil:s,antialias:o,premultipliedAlpha:c,preserveDrawingBuffer:u,powerPreference:l,failIfMajorPerformanceCaveat:d};if("setAttribute"in e&&e.setAttribute("data-engine",`three.js r${Wc}`),e.addEventListener("webglcontextlost",at,!1),e.addEventListener("webglcontextrestored",xt,!1),e.addEventListener("webglcontextcreationerror",Mt,!1),H===null){const G="webgl2";if(H=Ze(G,A),H===null)throw Ze(G)?new Error("Error creating WebGL context with your selected attributes."):new Error("Error creating WebGL context.")}}catch(A){throw console.error("THREE.WebGLRenderer: "+A.message),A}let Wt,ae,$t,_e,It,C,S,W,it,ot,nt,bt,gt,Tt,te,ht,At,Ot,Ut,wt,ie,Vt,ye,F;function mt(){Wt=new Cv(H),Wt.init(),Vt=new my(H,Wt),ae=new Ev(H,Wt,t,Vt),$t=new hy(H,Wt),ae.reverseDepthBuffer&&m&&$t.buffers.depth.setReversed(!0),_e=new Dv(H),It=new Z_,C=new py(H,Wt,$t,It,ae,Vt,_e),S=new Tv(b),W=new Rv(b),it=new zm(H),ye=new Mv(H,it),ot=new Pv(H,it,_e,ye),nt=new Iv(H,ot,it,_e),Ut=new $v(H,ae,C),ht=new wv(It),bt=new K_(b,S,W,Wt,ae,ye,ht),gt=new Sy(b,It),Tt=new Q_,te=new sy(Wt),Ot=new xv(b,S,W,$t,nt,f,c),At=new uy(b,nt,ae),F=new Ey(H,_e,ae,$t),wt=new Sv(H,Wt,_e),ie=new Lv(H,Wt,_e),_e.programs=bt.programs,b.capabilities=ae,b.extensions=Wt,b.properties=It,b.renderLists=Tt,b.shadowMap=At,b.state=$t,b.info=_e}mt();const J=new xy(b,H);this.xr=J,this.getContext=function(){return H},this.getContextAttributes=function(){return H.getContextAttributes()},this.forceContextLoss=function(){const A=Wt.get("WEBGL_lose_context");A&&A.loseContext()},this.forceContextRestore=function(){const A=Wt.get("WEBGL_lose_context");A&&A.restoreContext()},this.getPixelRatio=function(){return B},this.setPixelRatio=function(A){A!==void 0&&(B=A,this.setSize(Y,ut,!1))},this.getSize=function(A){return A.set(Y,ut)},this.setSize=function(A,G,q=!0){if(J.isPresenting){console.warn("THREE.WebGLRenderer: Can't change size while VR device is presenting.");return}Y=A,ut=G,e.width=Math.floor(A*B),e.height=Math.floor(G*B),q===!0&&(e.style.width=A+"px",e.style.height=G+"px"),this.setViewport(0,0,A,G)},this.getDrawingBufferSize=function(A){return A.set(Y*B,ut*B).floor()},this.setDrawingBufferSize=function(A,G,q){Y=A,ut=G,B=q,e.width=Math.floor(A*q),e.height=Math.floor(G*q),this.setViewport(0,0,A,G)},this.getCurrentViewport=function(A){return A.copy(w)},this.getViewport=function(A){return A.copy(Dt)},this.setViewport=function(A,G,q,y){A.isVector4?Dt.set(A.x,A.y,A.z,A.w):Dt.set(A,G,q,y),$t.viewport(w.copy(Dt).multiplyScalar(B).round())},this.getScissor=function(A){return A.copy(Ht)},this.setScissor=function(A,G,q,y){A.isVector4?Ht.set(A.x,A.y,A.z,A.w):Ht.set(A,G,q,y),$t.scissor(z.copy(Ht).multiplyScalar(B).round())},this.getScissorTest=function(){return Zt},this.setScissorTest=function(A){$t.setScissorTest(Zt=A)},this.setOpaqueSort=function(A){ft=A},this.setTransparentSort=function(A){Et=A},this.getClearColor=function(A){return A.copy(Ot.getClearColor())},this.setClearColor=function(){Ot.setClearColor.apply(Ot,arguments)},this.getClearAlpha=function(){return Ot.getClearAlpha()},this.setClearAlpha=function(){Ot.setClearAlpha.apply(Ot,arguments)},this.clear=function(A=!0,G=!0,q=!0){let y=0;if(A){let x=!1;if(D!==null){const P=D.texture.format;x=P===Jc||P===Zc||P===Kc}if(x){const P=D.texture.type,N=P===Di||P===Ca||P===rr||P===_s||P===Xc||P===jc,O=Ot.getClearColor(),I=Ot.getClearAlpha(),Z=O.r,K=O.g,X=O.b;N?(g[0]=Z,g[1]=K,g[2]=X,g[3]=I,H.clearBufferuiv(H.COLOR,0,g)):(_[0]=Z,_[1]=K,_[2]=X,_[3]=I,H.clearBufferiv(H.COLOR,0,_))}else y|=H.COLOR_BUFFER_BIT}G&&(y|=H.DEPTH_BUFFER_BIT),q&&(y|=H.STENCIL_BUFFER_BIT,this.state.buffers.stencil.setMask(4294967295)),H.clear(y)},this.clearColor=function(){this.clear(!0,!1,!1)},this.clearDepth=function(){this.clear(!1,!0,!1)},this.clearStencil=function(){this.clear(!1,!1,!0)},this.dispose=function(){e.removeEventListener("webglcontextlost",at,!1),e.removeEventListener("webglcontextrestored",xt,!1),e.removeEventListener("webglcontextcreationerror",Mt,!1),Tt.dispose(),te.dispose(),It.dispose(),S.dispose(),W.dispose(),nt.dispose(),ye.dispose(),F.dispose(),bt.dispose(),J.dispose(),J.removeEventListener("sessionstart",Ar),J.removeEventListener("sessionend",Is),Tn.stop()};function at(A){A.preventDefault(),console.log("THREE.WebGLRenderer: Context Lost."),U=!0}function xt(){console.log("THREE.WebGLRenderer: Context Restored."),U=!1;const A=_e.autoReset,G=At.enabled,q=At.autoUpdate,y=At.needsUpdate,x=At.type;mt(),_e.autoReset=A,At.enabled=G,At.autoUpdate=q,At.needsUpdate=y,At.type=x}function Mt(A){console.error("THREE.WebGLRenderer: A WebGL context could not be created. Reason: ",A.statusMessage)}function zt(A){const G=A.target;G.removeEventListener("dispose",zt),ue(G)}function ue(A){Ie(A),It.remove(A)}function Ie(A){const G=It.get(A).programs;G!==void 0&&(G.forEach(function(q){bt.releaseProgram(q)}),A.isShaderMaterial&&bt.releaseShaderCache(A))}this.renderBufferDirect=function(A,G,q,y,x,P){G===null&&(G=we);const N=x.isMesh&&x.matrixWorld.determinant()<0,O=Ia(A,G,q,y,x);$t.setMaterial(y,N);let I=q.index,Z=1;if(y.wireframe===!0){if(I=ot.getWireframeAttribute(q),I===void 0)return;Z=2}const K=q.drawRange,X=q.attributes.position;let ct=K.start*Z,Ct=(K.start+K.count)*Z;P!==null&&(ct=Math.max(ct,P.start*Z),Ct=Math.min(Ct,(P.start+P.count)*Z)),I!==null?(ct=Math.max(ct,0),Ct=Math.min(Ct,I.count)):X!=null&&(ct=Math.max(ct,0),Ct=Math.min(Ct,X.count));const Bt=Ct-ct;if(Bt<0||Bt===1/0)return;ye.setup(x,y,O,q,I);let ke,ne=wt;if(I!==null&&(ke=it.get(I),ne=ie,ne.setIndex(ke)),x.isMesh)y.wireframe===!0?($t.setLineWidth(y.wireframeLinewidth*Ae()),ne.setMode(H.LINES)):ne.setMode(H.TRIANGLES);else if(x.isLine){let Rt=y.linewidth;Rt===void 0&&(Rt=1),$t.setLineWidth(Rt*Ae()),x.isLineSegments?ne.setMode(H.LINES):x.isLineLoop?ne.setMode(H.LINE_LOOP):ne.setMode(H.LINE_STRIP)}else x.isPoints?ne.setMode(H.POINTS):x.isSprite&&ne.setMode(H.TRIANGLES);if(x.isBatchedMesh)if(x._multiDrawInstances!==null)ne.renderMultiDrawInstances(x._multiDrawStarts,x._multiDrawCounts,x._multiDrawCount,x._multiDrawInstances);else if(Wt.get("WEBGL_multi_draw"))ne.renderMultiDraw(x._multiDrawStarts,x._multiDrawCounts,x._multiDrawCount);else{const Rt=x._multiDrawStarts,ge=x._multiDrawCounts,se=x._multiDrawCount,nn=I?it.get(I).bytesPerElement:1,ln=It.get(y).currentProgram.getUniforms();for(let be=0;be<se;be++)ln.setValue(H,"_gl_DrawID",be),ne.render(Rt[be]/nn,ge[be])}else if(x.isInstancedMesh)ne.renderInstances(ct,Bt,x.count);else if(q.isInstancedBufferGeometry){const Rt=q._maxInstanceCount!==void 0?q._maxInstanceCount:1/0,ge=Math.min(q.instanceCount,Rt);ne.renderInstances(ct,Bt,ge)}else ne.render(ct,Bt)};function pe(A,G,q){A.transparent===!0&&A.side===si&&A.forceSinglePass===!1?(A.side=En,A.needsUpdate=!0,en(A,G,q),A.side=na,A.needsUpdate=!0,en(A,G,q),A.side=si):en(A,G,q)}this.compile=function(A,G,q=null){q===null&&(q=A),p=te.get(q),p.init(G),M.push(p),q.traverseVisible(function(x){x.isLight&&x.layers.test(G.layers)&&(p.pushLight(x),x.castShadow&&p.pushShadow(x))}),A!==q&&A.traverseVisible(function(x){x.isLight&&x.layers.test(G.layers)&&(p.pushLight(x),x.castShadow&&p.pushShadow(x))}),p.setupLights();const y=new Set;return A.traverse(function(x){if(!(x.isMesh||x.isPoints||x.isLine||x.isSprite))return;const P=x.material;if(P)if(Array.isArray(P))for(let N=0;N<P.length;N++){const O=P[N];pe(O,q,x),y.add(O)}else pe(P,q,x),y.add(P)}),M.pop(),p=null,y},this.compileAsync=function(A,G,q=null){const y=this.compile(A,G,q);return new Promise(x=>{function P(){if(y.forEach(function(N){It.get(N).currentProgram.isReady()&&y.delete(N)}),y.size===0){x(A);return}setTimeout(P,10)}Wt.get("KHR_parallel_shader_compile")!==null?P():setTimeout(P,10)})};let Un=null;function Zn(A){Un&&Un(A)}function Ar(){Tn.stop()}function Is(){Tn.start()}const Tn=new Jh;Tn.setAnimationLoop(Zn),typeof self<"u"&&Tn.setContext(self),this.setAnimationLoop=function(A){Un=A,J.setAnimationLoop(A),A===null?Tn.stop():Tn.start()},J.addEventListener("sessionstart",Ar),J.addEventListener("sessionend",Is),this.render=function(A,G){if(G!==void 0&&G.isCamera!==!0){console.error("THREE.WebGLRenderer.render: camera is not an instance of THREE.Camera.");return}if(U===!0)return;if(A.matrixWorldAutoUpdate===!0&&A.updateMatrixWorld(),G.parent===null&&G.matrixWorldAutoUpdate===!0&&G.updateMatrixWorld(),J.enabled===!0&&J.isPresenting===!0&&(J.cameraAutoUpdate===!0&&J.updateCamera(G),G=J.getCamera()),A.isScene===!0&&A.onBeforeRender(b,A,G,D),p=te.get(A,M.length),p.init(G),M.push(p),Nt.multiplyMatrices(G.projectionMatrix,G.matrixWorldInverse),et.setFromProjectionMatrix(Nt),Pt=this.localClippingEnabled,dt=ht.init(this.clippingPlanes,Pt),v=Tt.get(A,T.length),v.init(),T.push(v),J.enabled===!0&&J.isPresenting===!0){const P=b.xr.getDepthSensingMesh();P!==null&&aa(P,G,-1/0,b.sortObjects)}aa(A,G,0,b.sortObjects),v.finish(),b.sortObjects===!0&&v.sort(ft,Et),Qt=J.enabled===!1||J.isPresenting===!1||J.hasDepthSensing()===!1,Qt&&Ot.addToRenderList(v,A),this.info.render.frame++,dt===!0&&ht.beginShadows();const q=p.state.shadowsArray;At.render(q,A,G),dt===!0&&ht.endShadows(),this.info.autoReset===!0&&this.info.reset();const y=v.opaque,x=v.transmissive;if(p.setupLights(),G.isArrayCamera){const P=G.cameras;if(x.length>0)for(let N=0,O=P.length;N<O;N++){const I=P[N];Os(y,x,A,I)}Qt&&Ot.render(A);for(let N=0,O=P.length;N<O;N++){const I=P[N];Us(v,A,I,I.viewport)}}else x.length>0&&Os(y,x,A,G),Qt&&Ot.render(A),Us(v,A,G);D!==null&&(C.updateMultisampleRenderTarget(D),C.updateRenderTargetMipmap(D)),A.isScene===!0&&A.onAfterRender(b,A,G),ye.resetDefaultState(),k=-1,E=null,M.pop(),M.length>0?(p=M[M.length-1],dt===!0&&ht.setGlobalState(b.clippingPlanes,p.state.camera)):p=null,T.pop(),T.length>0?v=T[T.length-1]:v=null};function aa(A,G,q,y){if(A.visible===!1)return;if(A.layers.test(G.layers)){if(A.isGroup)q=A.renderOrder;else if(A.isLOD)A.autoUpdate===!0&&A.update(G);else if(A.isLight)p.pushLight(A),A.castShadow&&p.pushShadow(A);else if(A.isSprite){if(!A.frustumCulled||et.intersectsSprite(A)){y&&jt.setFromMatrixPosition(A.matrixWorld).applyMatrix4(Nt);const N=nt.update(A),O=A.material;O.visible&&v.push(A,N,O,q,jt.z,null)}}else if((A.isMesh||A.isLine||A.isPoints)&&(!A.frustumCulled||et.intersectsObject(A))){const N=nt.update(A),O=A.material;if(y&&(A.boundingSphere!==void 0?(A.boundingSphere===null&&A.computeBoundingSphere(),jt.copy(A.boundingSphere.center)):(N.boundingSphere===null&&N.computeBoundingSphere(),jt.copy(N.boundingSphere.center)),jt.applyMatrix4(A.matrixWorld).applyMatrix4(Nt)),Array.isArray(O)){const I=N.groups;for(let Z=0,K=I.length;Z<K;Z++){const X=I[Z],ct=O[X.materialIndex];ct&&ct.visible&&v.push(A,N,ct,q,jt.z,X)}}else O.visible&&v.push(A,N,O,q,jt.z,null)}}const P=A.children;for(let N=0,O=P.length;N<O;N++)aa(P[N],G,q,y)}function Us(A,G,q,y){const x=A.opaque,P=A.transmissive,N=A.transparent;p.setupLightsView(q),dt===!0&&ht.setGlobalState(b.clippingPlanes,q),y&&$t.viewport(w.copy(y)),x.length>0&&sa(x,G,q),P.length>0&&sa(P,G,q),N.length>0&&sa(N,G,q),$t.buffers.depth.setTest(!0),$t.buffers.depth.setMask(!0),$t.buffers.color.setMask(!0),$t.setPolygonOffset(!1)}function Os(A,G,q,y){if((q.isScene===!0?q.overrideMaterial:null)!==null)return;p.state.transmissionRenderTarget[y.id]===void 0&&(p.state.transmissionRenderTarget[y.id]=new Pa(1,1,{generateMipmaps:!0,type:Wt.has("EXT_color_buffer_half_float")||Wt.has("EXT_color_buffer_float")?mr:Di,minFilter:Ma,samples:4,stencilBuffer:s,resolveDepthBuffer:!1,resolveStencilBuffer:!1,colorSpace:de.workingColorSpace}));const P=p.state.transmissionRenderTarget[y.id],N=y.viewport||w;P.setSize(N.z,N.w);const O=b.getRenderTarget();b.setRenderTarget(P),b.getClearColor(j),Q=b.getClearAlpha(),Q<1&&b.setClearColor(16777215,.5),b.clear(),Qt&&Ot.render(q);const I=b.toneMapping;b.toneMapping=Ki;const Z=y.viewport;if(y.viewport!==void 0&&(y.viewport=void 0),p.setupLightsView(y),dt===!0&&ht.setGlobalState(b.clippingPlanes,y),sa(A,q,y),C.updateMultisampleRenderTarget(P),C.updateRenderTargetMipmap(P),Wt.has("WEBGL_multisampled_render_to_texture")===!1){let K=!1;for(let X=0,ct=G.length;X<ct;X++){const Ct=G[X],Bt=Ct.object,ke=Ct.geometry,ne=Ct.material,Rt=Ct.group;if(ne.side===si&&Bt.layers.test(y.layers)){const ge=ne.side;ne.side=En,ne.needsUpdate=!0,kr(Bt,q,y,ke,ne,Rt),ne.side=ge,ne.needsUpdate=!0,K=!0}}K===!0&&(C.updateMultisampleRenderTarget(P),C.updateRenderTargetMipmap(P))}b.setRenderTarget(O),b.setClearColor(j,Q),Z!==void 0&&(y.viewport=Z),b.toneMapping=I}function sa(A,G,q){const y=G.isScene===!0?G.overrideMaterial:null;for(let x=0,P=A.length;x<P;x++){const N=A[x],O=N.object,I=N.geometry,Z=y===null?N.material:y,K=N.group;O.layers.test(q.layers)&&kr(O,G,q,I,Z,K)}}function kr(A,G,q,y,x,P){A.onBeforeRender(b,G,q,y,x,P),A.modelViewMatrix.multiplyMatrices(q.matrixWorldInverse,A.matrixWorld),A.normalMatrix.getNormalMatrix(A.modelViewMatrix),x.onBeforeRender(b,G,q,y,A,P),x.transparent===!0&&x.side===si&&x.forceSinglePass===!1?(x.side=En,x.needsUpdate=!0,b.renderBufferDirect(q,G,y,x,A,P),x.side=na,x.needsUpdate=!0,b.renderBufferDirect(q,G,y,x,A,P),x.side=si):b.renderBufferDirect(q,G,y,x,A,P),A.onAfterRender(b,G,q,y,x,P)}function en(A,G,q){G.isScene!==!0&&(G=we);const y=It.get(A),x=p.state.lights,P=p.state.shadowsArray,N=x.state.version,O=bt.getParameters(A,x.state,P,G,q),I=bt.getProgramCacheKey(O);let Z=y.programs;y.environment=A.isMeshStandardMaterial?G.environment:null,y.fog=G.fog,y.envMap=(A.isMeshStandardMaterial?W:S).get(A.envMap||y.environment),y.envMapRotation=y.environment!==null&&A.envMap===null?G.environmentRotation:A.envMapRotation,Z===void 0&&(A.addEventListener("dispose",zt),Z=new Map,y.programs=Z);let K=Z.get(I);if(K!==void 0){if(y.currentProgram===K&&y.lightsStateVersion===N)return Rr(A,O),K}else O.uniforms=bt.getUniforms(A),A.onBeforeCompile(O,b),K=bt.acquireProgram(O,I),Z.set(I,K),y.uniforms=O.uniforms;const X=y.uniforms;return(!A.isShaderMaterial&&!A.isRawShaderMaterial||A.clipping===!0)&&(X.clippingPlanes=ht.uniform),Rr(A,O),y.needsLights=$i(A),y.lightsStateVersion=N,y.needsLights&&(X.ambientLightColor.value=x.state.ambient,X.lightProbe.value=x.state.probe,X.directionalLights.value=x.state.directional,X.directionalLightShadows.value=x.state.directionalShadow,X.spotLights.value=x.state.spot,X.spotLightShadows.value=x.state.spotShadow,X.rectAreaLights.value=x.state.rectArea,X.ltc_1.value=x.state.rectAreaLTC1,X.ltc_2.value=x.state.rectAreaLTC2,X.pointLights.value=x.state.point,X.pointLightShadows.value=x.state.pointShadow,X.hemisphereLights.value=x.state.hemi,X.directionalShadowMap.value=x.state.directionalShadowMap,X.directionalShadowMatrix.value=x.state.directionalShadowMatrix,X.spotShadowMap.value=x.state.spotShadowMap,X.spotLightMatrix.value=x.state.spotLightMatrix,X.spotLightMap.value=x.state.spotLightMap,X.pointShadowMap.value=x.state.pointShadowMap,X.pointShadowMatrix.value=x.state.pointShadowMatrix),y.currentProgram=K,y.uniformsList=null,K}function Ns(A){if(A.uniformsList===null){const G=A.currentProgram.getUniforms();A.uniformsList=mo.seqWithValue(G.seq,A.uniforms)}return A.uniformsList}function Rr(A,G){const q=It.get(A);q.outputColorSpace=G.outputColorSpace,q.batching=G.batching,q.batchingColor=G.batchingColor,q.instancing=G.instancing,q.instancingColor=G.instancingColor,q.instancingMorph=G.instancingMorph,q.skinning=G.skinning,q.morphTargets=G.morphTargets,q.morphNormals=G.morphNormals,q.morphColors=G.morphColors,q.morphTargetsCount=G.morphTargetsCount,q.numClippingPlanes=G.numClippingPlanes,q.numIntersection=G.numClipIntersection,q.vertexAlphas=G.vertexAlphas,q.vertexTangents=G.vertexTangents,q.toneMapping=G.toneMapping}function Ia(A,G,q,y,x){G.isScene!==!0&&(G=we),C.resetTextureUnits();const P=G.fog,N=y.isMeshStandardMaterial?G.environment:null,O=D===null?b.outputColorSpace:D.isXRRenderTarget===!0?D.texture.colorSpace:Rs,I=(y.isMeshStandardMaterial?W:S).get(y.envMap||N),Z=y.vertexColors===!0&&!!q.attributes.color&&q.attributes.color.itemSize===4,K=!!q.attributes.tangent&&(!!y.normalMap||y.anisotropy>0),X=!!q.morphAttributes.position,ct=!!q.morphAttributes.normal,Ct=!!q.morphAttributes.color;let Bt=Ki;y.toneMapped&&(D===null||D.isXRRenderTarget===!0)&&(Bt=b.toneMapping);const ke=q.morphAttributes.position||q.morphAttributes.normal||q.morphAttributes.color,ne=ke!==void 0?ke.length:0,Rt=It.get(y),ge=p.state.lights;if(dt===!0&&(Pt===!0||A!==E)){const gn=A===E&&y.id===k;ht.setState(y,A,gn)}let se=!1;y.version===Rt.__version?(Rt.needsLights&&Rt.lightsStateVersion!==ge.state.version||Rt.outputColorSpace!==O||x.isBatchedMesh&&Rt.batching===!1||!x.isBatchedMesh&&Rt.batching===!0||x.isBatchedMesh&&Rt.batchingColor===!0&&x.colorTexture===null||x.isBatchedMesh&&Rt.batchingColor===!1&&x.colorTexture!==null||x.isInstancedMesh&&Rt.instancing===!1||!x.isInstancedMesh&&Rt.instancing===!0||x.isSkinnedMesh&&Rt.skinning===!1||!x.isSkinnedMesh&&Rt.skinning===!0||x.isInstancedMesh&&Rt.instancingColor===!0&&x.instanceColor===null||x.isInstancedMesh&&Rt.instancingColor===!1&&x.instanceColor!==null||x.isInstancedMesh&&Rt.instancingMorph===!0&&x.morphTexture===null||x.isInstancedMesh&&Rt.instancingMorph===!1&&x.morphTexture!==null||Rt.envMap!==I||y.fog===!0&&Rt.fog!==P||Rt.numClippingPlanes!==void 0&&(Rt.numClippingPlanes!==ht.numPlanes||Rt.numIntersection!==ht.numIntersection)||Rt.vertexAlphas!==Z||Rt.vertexTangents!==K||Rt.morphTargets!==X||Rt.morphNormals!==ct||Rt.morphColors!==Ct||Rt.toneMapping!==Bt||Rt.morphTargetsCount!==ne)&&(se=!0):(se=!0,Rt.__version=y.version);let nn=Rt.currentProgram;se===!0&&(nn=en(y,G,x));let ln=!1,be=!1,qe=!1;const xe=nn.getUniforms(),On=Rt.uniforms;if($t.useProgram(nn.program)&&(ln=!0,be=!0,qe=!0),y.id!==k&&(k=y.id,be=!0),ln||E!==A){$t.buffers.depth.getReversed()?(vt.copy(A.projectionMatrix),mm(vt),gm(vt),xe.setValue(H,"projectionMatrix",vt)):xe.setValue(H,"projectionMatrix",A.projectionMatrix),xe.setValue(H,"viewMatrix",A.matrixWorldInverse);const An=xe.map.cameraPosition;An!==void 0&&An.setValue(H,Gt.setFromMatrixPosition(A.matrixWorld)),ae.logarithmicDepthBuffer&&xe.setValue(H,"logDepthBufFC",2/(Math.log(A.far+1)/Math.LN2)),(y.isMeshPhongMaterial||y.isMeshToonMaterial||y.isMeshLambertMaterial||y.isMeshBasicMaterial||y.isMeshStandardMaterial||y.isShaderMaterial)&&xe.setValue(H,"isOrthographic",A.isOrthographicCamera===!0),E!==A&&(E=A,be=!0,qe=!0)}if(x.isSkinnedMesh){xe.setOptional(H,x,"bindMatrix"),xe.setOptional(H,x,"bindMatrixInverse");const gn=x.skeleton;gn&&(gn.boneTexture===null&&gn.computeBoneTexture(),xe.setValue(H,"boneTexture",gn.boneTexture,C))}x.isBatchedMesh&&(xe.setOptional(H,x,"batchingTexture"),xe.setValue(H,"batchingTexture",x._matricesTexture,C),xe.setOptional(H,x,"batchingIdTexture"),xe.setValue(H,"batchingIdTexture",x._indirectTexture,C),xe.setOptional(H,x,"batchingColorTexture"),x._colorsTexture!==null&&xe.setValue(H,"batchingColorTexture",x._colorsTexture,C));const Ii=q.morphAttributes;if((Ii.position!==void 0||Ii.normal!==void 0||Ii.color!==void 0)&&Ut.update(x,q,nn),(be||Rt.receiveShadow!==x.receiveShadow)&&(Rt.receiveShadow=x.receiveShadow,xe.setValue(H,"receiveShadow",x.receiveShadow)),y.isMeshGouraudMaterial&&y.envMap!==null&&(On.envMap.value=I,On.flipEnvMap.value=I.isCubeTexture&&I.isRenderTargetTexture===!1?-1:1),y.isMeshStandardMaterial&&y.envMap===null&&G.environment!==null&&(On.envMapIntensity.value=G.environmentIntensity),be&&(xe.setValue(H,"toneMappingExposure",b.toneMappingExposure),Rt.needsLights&&Wo(On,qe),P&&y.fog===!0&&gt.refreshFogUniforms(On,P),gt.refreshMaterialUniforms(On,y,B,ut,p.state.transmissionRenderTarget[A.id]),mo.upload(H,Ns(Rt),On,C)),y.isShaderMaterial&&y.uniformsNeedUpdate===!0&&(mo.upload(H,Ns(Rt),On,C),y.uniformsNeedUpdate=!1),y.isSpriteMaterial&&xe.setValue(H,"center",x.center),xe.setValue(H,"modelViewMatrix",x.modelViewMatrix),xe.setValue(H,"normalMatrix",x.normalMatrix),xe.setValue(H,"modelMatrix",x.matrixWorld),y.isShaderMaterial||y.isRawShaderMaterial){const gn=y.uniformsGroups;for(let An=0,Ui=gn.length;An<Ui;An++){const Su=gn[An];F.update(Su,nn),F.bind(Su,nn)}}return nn}function Wo(A,G){A.ambientLightColor.needsUpdate=G,A.lightProbe.needsUpdate=G,A.directionalLights.needsUpdate=G,A.directionalLightShadows.needsUpdate=G,A.pointLights.needsUpdate=G,A.pointLightShadows.needsUpdate=G,A.spotLights.needsUpdate=G,A.spotLightShadows.needsUpdate=G,A.rectAreaLights.needsUpdate=G,A.hemisphereLights.needsUpdate=G}function $i(A){return A.isMeshLambertMaterial||A.isMeshToonMaterial||A.isMeshPhongMaterial||A.isMeshStandardMaterial||A.isShadowMaterial||A.isShaderMaterial&&A.lights===!0}this.getActiveCubeFace=function(){return R},this.getActiveMipmapLevel=function(){return L},this.getRenderTarget=function(){return D},this.setRenderTargetTextures=function(A,G,q){It.get(A.texture).__webglTexture=G,It.get(A.depthTexture).__webglTexture=q;const y=It.get(A);y.__hasExternalTextures=!0,y.__autoAllocateDepthBuffer=q===void 0,y.__autoAllocateDepthBuffer||Wt.has("WEBGL_multisampled_render_to_texture")===!0&&(console.warn("THREE.WebGLRenderer: Render-to-texture extension was disabled because an external texture was provided"),y.__useRenderToTexture=!1)},this.setRenderTargetFramebuffer=function(A,G){const q=It.get(A);q.__webglFramebuffer=G,q.__useDefaultFramebuffer=G===void 0},this.setRenderTarget=function(A,G=0,q=0){D=A,R=G,L=q;let y=!0,x=null,P=!1,N=!1;if(A){const I=It.get(A);if(I.__useDefaultFramebuffer!==void 0)$t.bindFramebuffer(H.FRAMEBUFFER,null),y=!1;else if(I.__webglFramebuffer===void 0)C.setupRenderTarget(A);else if(I.__hasExternalTextures)C.rebindTextures(A,It.get(A.texture).__webglTexture,It.get(A.depthTexture).__webglTexture);else if(A.depthBuffer){const X=A.depthTexture;if(I.__boundDepthTexture!==X){if(X!==null&&It.has(X)&&(A.width!==X.image.width||A.height!==X.image.height))throw new Error("WebGLRenderTarget: Attached DepthTexture is initialized to the incorrect size.");C.setupDepthRenderbuffer(A)}}const Z=A.texture;(Z.isData3DTexture||Z.isDataArrayTexture||Z.isCompressedArrayTexture)&&(N=!0);const K=It.get(A).__webglFramebuffer;A.isWebGLCubeRenderTarget?(Array.isArray(K[G])?x=K[G][q]:x=K[G],P=!0):A.samples>0&&C.useMultisampledRTT(A)===!1?x=It.get(A).__webglMultisampledFramebuffer:Array.isArray(K)?x=K[q]:x=K,w.copy(A.viewport),z.copy(A.scissor),V=A.scissorTest}else w.copy(Dt).multiplyScalar(B).floor(),z.copy(Ht).multiplyScalar(B).floor(),V=Zt;if($t.bindFramebuffer(H.FRAMEBUFFER,x)&&y&&$t.drawBuffers(A,x),$t.viewport(w),$t.scissor(z),$t.setScissorTest(V),P){const I=It.get(A.texture);H.framebufferTexture2D(H.FRAMEBUFFER,H.COLOR_ATTACHMENT0,H.TEXTURE_CUBE_MAP_POSITIVE_X+G,I.__webglTexture,q)}else if(N){const I=It.get(A.texture),Z=G||0;H.framebufferTextureLayer(H.FRAMEBUFFER,H.COLOR_ATTACHMENT0,I.__webglTexture,q||0,Z)}k=-1},this.readRenderTargetPixels=function(A,G,q,y,x,P,N){if(!(A&&A.isWebGLRenderTarget)){console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");return}let O=It.get(A).__webglFramebuffer;if(A.isWebGLCubeRenderTarget&&N!==void 0&&(O=O[N]),O){$t.bindFramebuffer(H.FRAMEBUFFER,O);try{const I=A.texture,Z=I.format,K=I.type;if(!ae.textureFormatReadable(Z)){console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not in RGBA or implementation defined format.");return}if(!ae.textureTypeReadable(K)){console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not in UnsignedByteType or implementation defined type.");return}G>=0&&G<=A.width-y&&q>=0&&q<=A.height-x&&H.readPixels(G,q,y,x,Vt.convert(Z),Vt.convert(K),P)}finally{const I=D!==null?It.get(D).__webglFramebuffer:null;$t.bindFramebuffer(H.FRAMEBUFFER,I)}}},this.readRenderTargetPixelsAsync=async function(A,G,q,y,x,P,N){if(!(A&&A.isWebGLRenderTarget))throw new Error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");let O=It.get(A).__webglFramebuffer;if(A.isWebGLCubeRenderTarget&&N!==void 0&&(O=O[N]),O){const I=A.texture,Z=I.format,K=I.type;if(!ae.textureFormatReadable(Z))throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in RGBA or implementation defined format.");if(!ae.textureTypeReadable(K))throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in UnsignedByteType or implementation defined type.");if(G>=0&&G<=A.width-y&&q>=0&&q<=A.height-x){$t.bindFramebuffer(H.FRAMEBUFFER,O);const X=H.createBuffer();H.bindBuffer(H.PIXEL_PACK_BUFFER,X),H.bufferData(H.PIXEL_PACK_BUFFER,P.byteLength,H.STREAM_READ),H.readPixels(G,q,y,x,Vt.convert(Z),Vt.convert(K),0);const ct=D!==null?It.get(D).__webglFramebuffer:null;$t.bindFramebuffer(H.FRAMEBUFFER,ct);const Ct=H.fenceSync(H.SYNC_GPU_COMMANDS_COMPLETE,0);return H.flush(),await pm(H,Ct,4),H.bindBuffer(H.PIXEL_PACK_BUFFER,X),H.getBufferSubData(H.PIXEL_PACK_BUFFER,0,P),H.deleteBuffer(X),H.deleteSync(Ct),P}else throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: requested read bounds are out of range.")}},this.copyFramebufferToTexture=function(A,G=null,q=0){A.isTexture!==!0&&(Ks("WebGLRenderer: copyFramebufferToTexture function signature has changed."),G=arguments[0]||null,A=arguments[1]);const y=Math.pow(2,-q),x=Math.floor(A.image.width*y),P=Math.floor(A.image.height*y),N=G!==null?G.x:0,O=G!==null?G.y:0;C.setTexture2D(A,0),H.copyTexSubImage2D(H.TEXTURE_2D,q,0,0,N,O,x,P),$t.unbindTexture()},this.copyTextureToTexture=function(A,G,q=null,y=null,x=0){A.isTexture!==!0&&(Ks("WebGLRenderer: copyTextureToTexture function signature has changed."),y=arguments[0]||null,A=arguments[1],G=arguments[2],x=arguments[3]||0,q=null);let P,N,O,I,Z,K,X,ct,Ct;const Bt=A.isCompressedTexture?A.mipmaps[x]:A.image;q!==null?(P=q.max.x-q.min.x,N=q.max.y-q.min.y,O=q.isBox3?q.max.z-q.min.z:1,I=q.min.x,Z=q.min.y,K=q.isBox3?q.min.z:0):(P=Bt.width,N=Bt.height,O=Bt.depth||1,I=0,Z=0,K=0),y!==null?(X=y.x,ct=y.y,Ct=y.z):(X=0,ct=0,Ct=0);const ke=Vt.convert(G.format),ne=Vt.convert(G.type);let Rt;G.isData3DTexture?(C.setTexture3D(G,0),Rt=H.TEXTURE_3D):G.isDataArrayTexture||G.isCompressedArrayTexture?(C.setTexture2DArray(G,0),Rt=H.TEXTURE_2D_ARRAY):(C.setTexture2D(G,0),Rt=H.TEXTURE_2D),H.pixelStorei(H.UNPACK_FLIP_Y_WEBGL,G.flipY),H.pixelStorei(H.UNPACK_PREMULTIPLY_ALPHA_WEBGL,G.premultiplyAlpha),H.pixelStorei(H.UNPACK_ALIGNMENT,G.unpackAlignment);const ge=H.getParameter(H.UNPACK_ROW_LENGTH),se=H.getParameter(H.UNPACK_IMAGE_HEIGHT),nn=H.getParameter(H.UNPACK_SKIP_PIXELS),ln=H.getParameter(H.UNPACK_SKIP_ROWS),be=H.getParameter(H.UNPACK_SKIP_IMAGES);H.pixelStorei(H.UNPACK_ROW_LENGTH,Bt.width),H.pixelStorei(H.UNPACK_IMAGE_HEIGHT,Bt.height),H.pixelStorei(H.UNPACK_SKIP_PIXELS,I),H.pixelStorei(H.UNPACK_SKIP_ROWS,Z),H.pixelStorei(H.UNPACK_SKIP_IMAGES,K);const qe=A.isDataArrayTexture||A.isData3DTexture,xe=G.isDataArrayTexture||G.isData3DTexture;if(A.isRenderTargetTexture||A.isDepthTexture){const On=It.get(A),Ii=It.get(G),gn=It.get(On.__renderTarget),An=It.get(Ii.__renderTarget);$t.bindFramebuffer(H.READ_FRAMEBUFFER,gn.__webglFramebuffer),$t.bindFramebuffer(H.DRAW_FRAMEBUFFER,An.__webglFramebuffer);for(let Ui=0;Ui<O;Ui++)qe&&H.framebufferTextureLayer(H.READ_FRAMEBUFFER,H.COLOR_ATTACHMENT0,It.get(A).__webglTexture,x,K+Ui),A.isDepthTexture?(xe&&H.framebufferTextureLayer(H.DRAW_FRAMEBUFFER,H.COLOR_ATTACHMENT0,It.get(G).__webglTexture,x,Ct+Ui),H.blitFramebuffer(I,Z,P,N,X,ct,P,N,H.DEPTH_BUFFER_BIT,H.NEAREST)):xe?H.copyTexSubImage3D(Rt,x,X,ct,Ct+Ui,I,Z,P,N):H.copyTexSubImage2D(Rt,x,X,ct,Ct+Ui,I,Z,P,N);$t.bindFramebuffer(H.READ_FRAMEBUFFER,null),$t.bindFramebuffer(H.DRAW_FRAMEBUFFER,null)}else xe?A.isDataTexture||A.isData3DTexture?H.texSubImage3D(Rt,x,X,ct,Ct,P,N,O,ke,ne,Bt.data):G.isCompressedArrayTexture?H.compressedTexSubImage3D(Rt,x,X,ct,Ct,P,N,O,ke,Bt.data):H.texSubImage3D(Rt,x,X,ct,Ct,P,N,O,ke,ne,Bt):A.isDataTexture?H.texSubImage2D(H.TEXTURE_2D,x,X,ct,P,N,ke,ne,Bt.data):A.isCompressedTexture?H.compressedTexSubImage2D(H.TEXTURE_2D,x,X,ct,Bt.width,Bt.height,ke,Bt.data):H.texSubImage2D(H.TEXTURE_2D,x,X,ct,P,N,ke,ne,Bt);H.pixelStorei(H.UNPACK_ROW_LENGTH,ge),H.pixelStorei(H.UNPACK_IMAGE_HEIGHT,se),H.pixelStorei(H.UNPACK_SKIP_PIXELS,nn),H.pixelStorei(H.UNPACK_SKIP_ROWS,ln),H.pixelStorei(H.UNPACK_SKIP_IMAGES,be),x===0&&G.generateMipmaps&&H.generateMipmap(Rt),$t.unbindTexture()},this.copyTextureToTexture3D=function(A,G,q=null,y=null,x=0){return A.isTexture!==!0&&(Ks("WebGLRenderer: copyTextureToTexture3D function signature has changed."),q=arguments[0]||null,y=arguments[1]||null,A=arguments[2],G=arguments[3],x=arguments[4]||0),Ks('WebGLRenderer: copyTextureToTexture3D function has been deprecated. Use "copyTextureToTexture" instead.'),this.copyTextureToTexture(A,G,q,y,x)},this.initRenderTarget=function(A){It.get(A).__webglFramebuffer===void 0&&C.setupRenderTarget(A)},this.initTexture=function(A){A.isCubeTexture?C.setTextureCube(A,0):A.isData3DTexture?C.setTexture3D(A,0):A.isDataArrayTexture||A.isCompressedArrayTexture?C.setTexture2DArray(A,0):C.setTexture2D(A,0),$t.unbindTexture()},this.resetState=function(){R=0,L=0,D=null,$t.reset(),ye.reset()},typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}get coordinateSystem(){return Ri}get outputColorSpace(){return this._outputColorSpace}set outputColorSpace(t){this._outputColorSpace=t;const e=this.getContext();e.drawingBufferColorspace=de._getDrawingBufferColorSpace(t),e.unpackColorSpace=de._getUnpackColorSpace()}}class nu{constructor(t,e=1,i=1e3){this.isFog=!0,this.name="",this.color=new le(t),this.near=e,this.far=i}clone(){return new nu(this.color,this.near,this.far)}toJSON(){return{type:"Fog",name:this.name,color:this.color.getHex(),near:this.near,far:this.far}}}class rf extends je{constructor(){super(),this.isScene=!0,this.type="Scene",this.background=null,this.environment=null,this.fog=null,this.backgroundBlurriness=0,this.backgroundIntensity=1,this.backgroundRotation=new _i,this.environmentIntensity=1,this.environmentRotation=new _i,this.overrideMaterial=null,typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}copy(t,e){return super.copy(t,e),t.background!==null&&(this.background=t.background.clone()),t.environment!==null&&(this.environment=t.environment.clone()),t.fog!==null&&(this.fog=t.fog.clone()),this.backgroundBlurriness=t.backgroundBlurriness,this.backgroundIntensity=t.backgroundIntensity,this.backgroundRotation.copy(t.backgroundRotation),this.environmentIntensity=t.environmentIntensity,this.environmentRotation.copy(t.environmentRotation),t.overrideMaterial!==null&&(this.overrideMaterial=t.overrideMaterial.clone()),this.matrixAutoUpdate=t.matrixAutoUpdate,this}toJSON(t){const e=super.toJSON(t);return this.fog!==null&&(e.object.fog=this.fog.toJSON()),this.backgroundBlurriness>0&&(e.object.backgroundBlurriness=this.backgroundBlurriness),this.backgroundIntensity!==1&&(e.object.backgroundIntensity=this.backgroundIntensity),e.object.backgroundRotation=this.backgroundRotation.toArray(),this.environmentIntensity!==1&&(e.object.environmentIntensity=this.environmentIntensity),e.object.environmentRotation=this.environmentRotation.toArray(),e}}class Ty extends mn{constructor(t=null,e=1,i=1,a,s,r,o,c,u=Hn,l=Hn,d,m){super(null,r,o,c,u,l,a,s,d,m),this.isDataTexture=!0,this.image={data:t,width:e,height:i},this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1}}class Pd extends Yn{constructor(t,e,i,a=1){super(t,e,i),this.isInstancedBufferAttribute=!0,this.meshPerAttribute=a}copy(t){return super.copy(t),this.meshPerAttribute=t.meshPerAttribute,this}toJSON(){const t=super.toJSON();return t.meshPerAttribute=this.meshPerAttribute,t.isInstancedBufferAttribute=!0,t}}const Ja=new fe,Ld=new fe,Qr=[],Dd=new li,Ay=new fe,Ws=new Ft,qs=new Cs;class Pl extends Ft{constructor(t,e,i){super(t,e),this.isInstancedMesh=!0,this.instanceMatrix=new Pd(new Float32Array(i*16),16),this.instanceColor=null,this.morphTexture=null,this.count=i,this.boundingBox=null,this.boundingSphere=null;for(let a=0;a<i;a++)this.setMatrixAt(a,Ay)}computeBoundingBox(){const t=this.geometry,e=this.count;this.boundingBox===null&&(this.boundingBox=new li),t.boundingBox===null&&t.computeBoundingBox(),this.boundingBox.makeEmpty();for(let i=0;i<e;i++)this.getMatrixAt(i,Ja),Dd.copy(t.boundingBox).applyMatrix4(Ja),this.boundingBox.union(Dd)}computeBoundingSphere(){const t=this.geometry,e=this.count;this.boundingSphere===null&&(this.boundingSphere=new Cs),t.boundingSphere===null&&t.computeBoundingSphere(),this.boundingSphere.makeEmpty();for(let i=0;i<e;i++)this.getMatrixAt(i,Ja),qs.copy(t.boundingSphere).applyMatrix4(Ja),this.boundingSphere.union(qs)}copy(t,e){return super.copy(t,e),this.instanceMatrix.copy(t.instanceMatrix),t.morphTexture!==null&&(this.morphTexture=t.morphTexture.clone()),t.instanceColor!==null&&(this.instanceColor=t.instanceColor.clone()),this.count=t.count,t.boundingBox!==null&&(this.boundingBox=t.boundingBox.clone()),t.boundingSphere!==null&&(this.boundingSphere=t.boundingSphere.clone()),this}getColorAt(t,e){e.fromArray(this.instanceColor.array,t*3)}getMatrixAt(t,e){e.fromArray(this.instanceMatrix.array,t*16)}getMorphAt(t,e){const i=e.morphTargetInfluences,a=this.morphTexture.source.data.data,s=i.length+1,r=t*s+1;for(let o=0;o<i.length;o++)i[o]=a[r+o]}raycast(t,e){const i=this.matrixWorld,a=this.count;if(Ws.geometry=this.geometry,Ws.material=this.material,Ws.material!==void 0&&(this.boundingSphere===null&&this.computeBoundingSphere(),qs.copy(this.boundingSphere),qs.applyMatrix4(i),t.ray.intersectsSphere(qs)!==!1))for(let s=0;s<a;s++){this.getMatrixAt(s,Ja),Ld.multiplyMatrices(i,Ja),Ws.matrixWorld=Ld,Ws.raycast(t,Qr);for(let r=0,o=Qr.length;r<o;r++){const c=Qr[r];c.instanceId=s,c.object=this,e.push(c)}Qr.length=0}}setColorAt(t,e){this.instanceColor===null&&(this.instanceColor=new Pd(new Float32Array(this.instanceMatrix.count*3).fill(1),3)),e.toArray(this.instanceColor.array,t*3)}setMatrixAt(t,e){e.toArray(this.instanceMatrix.array,t*16)}setMorphAt(t,e){const i=e.morphTargetInfluences,a=i.length+1;this.morphTexture===null&&(this.morphTexture=new Ty(new Float32Array(a*this.count),a,this.count,Yc,pi));const s=this.morphTexture.source.data.data;let r=0;for(let u=0;u<i.length;u++)r+=i[u];const o=this.geometry.morphTargetsRelative?1:1-r,c=a*t;s[c]=o,s.set(i,c+1)}updateMorphTargets(){}dispose(){return this.dispatchEvent({type:"dispose"}),this.morphTexture!==null&&(this.morphTexture.dispose(),this.morphTexture=null),this}}class of extends Ps{static get type(){return"LineBasicMaterial"}constructor(t){super(),this.isLineBasicMaterial=!0,this.color=new le(16777215),this.map=null,this.linewidth=1,this.linecap="round",this.linejoin="round",this.fog=!0,this.setValues(t)}copy(t){return super.copy(t),this.color.copy(t.color),this.map=t.map,this.linewidth=t.linewidth,this.linecap=t.linecap,this.linejoin=t.linejoin,this.fog=t.fog,this}}const Eo=new $,wo=new $,$d=new fe,Xs=new Uo,to=new Cs,Ll=new $,Id=new $;class ky extends je{constructor(t=new Vn,e=new of){super(),this.isLine=!0,this.type="Line",this.geometry=t,this.material=e,this.updateMorphTargets()}copy(t,e){return super.copy(t,e),this.material=Array.isArray(t.material)?t.material.slice():t.material,this.geometry=t.geometry,this}computeLineDistances(){const t=this.geometry;if(t.index===null){const e=t.attributes.position,i=[0];for(let a=1,s=e.count;a<s;a++)Eo.fromBufferAttribute(e,a-1),wo.fromBufferAttribute(e,a),i[a]=i[a-1],i[a]+=Eo.distanceTo(wo);t.setAttribute("lineDistance",new Oe(i,1))}else console.warn("THREE.Line.computeLineDistances(): Computation only possible with non-indexed BufferGeometry.");return this}raycast(t,e){const i=this.geometry,a=this.matrixWorld,s=t.params.Line.threshold,r=i.drawRange;if(i.boundingSphere===null&&i.computeBoundingSphere(),to.copy(i.boundingSphere),to.applyMatrix4(a),to.radius+=s,t.ray.intersectsSphere(to)===!1)return;$d.copy(a).invert(),Xs.copy(t.ray).applyMatrix4($d);const o=s/((this.scale.x+this.scale.y+this.scale.z)/3),c=o*o,u=this.isLineSegments?2:1,l=i.index,m=i.attributes.position;if(l!==null){const f=Math.max(0,r.start),g=Math.min(l.count,r.start+r.count);for(let _=f,v=g-1;_<v;_+=u){const p=l.getX(_),T=l.getX(_+1),M=eo(this,t,Xs,c,p,T);M&&e.push(M)}if(this.isLineLoop){const _=l.getX(g-1),v=l.getX(f),p=eo(this,t,Xs,c,_,v);p&&e.push(p)}}else{const f=Math.max(0,r.start),g=Math.min(m.count,r.start+r.count);for(let _=f,v=g-1;_<v;_+=u){const p=eo(this,t,Xs,c,_,_+1);p&&e.push(p)}if(this.isLineLoop){const _=eo(this,t,Xs,c,g-1,f);_&&e.push(_)}}}updateMorphTargets(){const e=this.geometry.morphAttributes,i=Object.keys(e);if(i.length>0){const a=e[i[0]];if(a!==void 0){this.morphTargetInfluences=[],this.morphTargetDictionary={};for(let s=0,r=a.length;s<r;s++){const o=a[s].name||String(s);this.morphTargetInfluences.push(0),this.morphTargetDictionary[o]=s}}}}}function eo(n,t,e,i,a,s){const r=n.geometry.attributes.position;if(Eo.fromBufferAttribute(r,a),wo.fromBufferAttribute(r,s),e.distanceSqToSegment(Eo,wo,Ll,Id)>i)return;Ll.applyMatrix4(n.matrixWorld);const c=t.ray.origin.distanceTo(Ll);if(!(c<t.near||c>t.far))return{distance:c,point:Id.clone().applyMatrix4(n.matrixWorld),index:a,face:null,faceIndex:null,barycoord:null,object:n}}const Ud=new $,Od=new $;class Ry extends ky{constructor(t,e){super(t,e),this.isLineSegments=!0,this.type="LineSegments"}computeLineDistances(){const t=this.geometry;if(t.index===null){const e=t.attributes.position,i=[];for(let a=0,s=e.count;a<s;a+=2)Ud.fromBufferAttribute(e,a),Od.fromBufferAttribute(e,a+1),i[a]=a===0?0:i[a-1],i[a+1]=i[a]+Ud.distanceTo(Od);t.setAttribute("lineDistance",new Oe(i,1))}else console.warn("THREE.LineSegments.computeLineDistances(): Computation only possible with non-indexed BufferGeometry.");return this}}class iu extends mn{constructor(t,e,i,a,s,r,o,c,u){super(t,e,i,a,s,r,o,c,u),this.isCanvasTexture=!0,this.needsUpdate=!0}}class bi{constructor(){this.type="Curve",this.arcLengthDivisions=200}getPoint(){return console.warn("THREE.Curve: .getPoint() not implemented."),null}getPointAt(t,e){const i=this.getUtoTmapping(t);return this.getPoint(i,e)}getPoints(t=5){const e=[];for(let i=0;i<=t;i++)e.push(this.getPoint(i/t));return e}getSpacedPoints(t=5){const e=[];for(let i=0;i<=t;i++)e.push(this.getPointAt(i/t));return e}getLength(){const t=this.getLengths();return t[t.length-1]}getLengths(t=this.arcLengthDivisions){if(this.cacheArcLengths&&this.cacheArcLengths.length===t+1&&!this.needsUpdate)return this.cacheArcLengths;this.needsUpdate=!1;const e=[];let i,a=this.getPoint(0),s=0;e.push(0);for(let r=1;r<=t;r++)i=this.getPoint(r/t),s+=i.distanceTo(a),e.push(s),a=i;return this.cacheArcLengths=e,e}updateArcLengths(){this.needsUpdate=!0,this.getLengths()}getUtoTmapping(t,e){const i=this.getLengths();let a=0;const s=i.length;let r;e?r=e:r=t*i[s-1];let o=0,c=s-1,u;for(;o<=c;)if(a=Math.floor(o+(c-o)/2),u=i[a]-r,u<0)o=a+1;else if(u>0)c=a-1;else{c=a;break}if(a=c,i[a]===r)return a/(s-1);const l=i[a],m=i[a+1]-l,f=(r-l)/m;return(a+f)/(s-1)}getTangent(t,e){let a=t-1e-4,s=t+1e-4;a<0&&(a=0),s>1&&(s=1);const r=this.getPoint(a),o=this.getPoint(s),c=e||(r.isVector2?new yt:new $);return c.copy(o).sub(r).normalize(),c}getTangentAt(t,e){const i=this.getUtoTmapping(t);return this.getTangent(i,e)}computeFrenetFrames(t,e){const i=new $,a=[],s=[],r=[],o=new $,c=new fe;for(let f=0;f<=t;f++){const g=f/t;a[f]=this.getTangentAt(g,new $)}s[0]=new $,r[0]=new $;let u=Number.MAX_VALUE;const l=Math.abs(a[0].x),d=Math.abs(a[0].y),m=Math.abs(a[0].z);l<=u&&(u=l,i.set(1,0,0)),d<=u&&(u=d,i.set(0,1,0)),m<=u&&i.set(0,0,1),o.crossVectors(a[0],i).normalize(),s[0].crossVectors(a[0],o),r[0].crossVectors(a[0],s[0]);for(let f=1;f<=t;f++){if(s[f]=s[f-1].clone(),r[f]=r[f-1].clone(),o.crossVectors(a[f-1],a[f]),o.length()>Number.EPSILON){o.normalize();const g=Math.acos(Qe(a[f-1].dot(a[f]),-1,1));s[f].applyMatrix4(c.makeRotationAxis(o,g))}r[f].crossVectors(a[f],s[f])}if(e===!0){let f=Math.acos(Qe(s[0].dot(s[t]),-1,1));f/=t,a[0].dot(o.crossVectors(s[0],s[t]))>0&&(f=-f);for(let g=1;g<=t;g++)s[g].applyMatrix4(c.makeRotationAxis(a[g],f*g)),r[g].crossVectors(a[g],s[g])}return{tangents:a,normals:s,binormals:r}}clone(){return new this.constructor().copy(this)}copy(t){return this.arcLengthDivisions=t.arcLengthDivisions,this}toJSON(){const t={metadata:{version:4.6,type:"Curve",generator:"Curve.toJSON"}};return t.arcLengthDivisions=this.arcLengthDivisions,t.type=this.type,t}fromJSON(t){return this.arcLengthDivisions=t.arcLengthDivisions,this}}class au extends bi{constructor(t=0,e=0,i=1,a=1,s=0,r=Math.PI*2,o=!1,c=0){super(),this.isEllipseCurve=!0,this.type="EllipseCurve",this.aX=t,this.aY=e,this.xRadius=i,this.yRadius=a,this.aStartAngle=s,this.aEndAngle=r,this.aClockwise=o,this.aRotation=c}getPoint(t,e=new yt){const i=e,a=Math.PI*2;let s=this.aEndAngle-this.aStartAngle;const r=Math.abs(s)<Number.EPSILON;for(;s<0;)s+=a;for(;s>a;)s-=a;s<Number.EPSILON&&(r?s=0:s=a),this.aClockwise===!0&&!r&&(s===a?s=-a:s=s-a);const o=this.aStartAngle+t*s;let c=this.aX+this.xRadius*Math.cos(o),u=this.aY+this.yRadius*Math.sin(o);if(this.aRotation!==0){const l=Math.cos(this.aRotation),d=Math.sin(this.aRotation),m=c-this.aX,f=u-this.aY;c=m*l-f*d+this.aX,u=m*d+f*l+this.aY}return i.set(c,u)}copy(t){return super.copy(t),this.aX=t.aX,this.aY=t.aY,this.xRadius=t.xRadius,this.yRadius=t.yRadius,this.aStartAngle=t.aStartAngle,this.aEndAngle=t.aEndAngle,this.aClockwise=t.aClockwise,this.aRotation=t.aRotation,this}toJSON(){const t=super.toJSON();return t.aX=this.aX,t.aY=this.aY,t.xRadius=this.xRadius,t.yRadius=this.yRadius,t.aStartAngle=this.aStartAngle,t.aEndAngle=this.aEndAngle,t.aClockwise=this.aClockwise,t.aRotation=this.aRotation,t}fromJSON(t){return super.fromJSON(t),this.aX=t.aX,this.aY=t.aY,this.xRadius=t.xRadius,this.yRadius=t.yRadius,this.aStartAngle=t.aStartAngle,this.aEndAngle=t.aEndAngle,this.aClockwise=t.aClockwise,this.aRotation=t.aRotation,this}}class Cy extends au{constructor(t,e,i,a,s,r){super(t,e,i,i,a,s,r),this.isArcCurve=!0,this.type="ArcCurve"}}function su(){let n=0,t=0,e=0,i=0;function a(s,r,o,c){n=s,t=o,e=-3*s+3*r-2*o-c,i=2*s-2*r+o+c}return{initCatmullRom:function(s,r,o,c,u){a(r,o,u*(o-s),u*(c-r))},initNonuniformCatmullRom:function(s,r,o,c,u,l,d){let m=(r-s)/u-(o-s)/(u+l)+(o-r)/l,f=(o-r)/l-(c-r)/(l+d)+(c-o)/d;m*=l,f*=l,a(r,o,m,f)},calc:function(s){const r=s*s,o=r*s;return n+t*s+e*r+i*o}}}const no=new $,Dl=new su,$l=new su,Il=new su;class Py extends bi{constructor(t=[],e=!1,i="centripetal",a=.5){super(),this.isCatmullRomCurve3=!0,this.type="CatmullRomCurve3",this.points=t,this.closed=e,this.curveType=i,this.tension=a}getPoint(t,e=new $){const i=e,a=this.points,s=a.length,r=(s-(this.closed?0:1))*t;let o=Math.floor(r),c=r-o;this.closed?o+=o>0?0:(Math.floor(Math.abs(o)/s)+1)*s:c===0&&o===s-1&&(o=s-2,c=1);let u,l;this.closed||o>0?u=a[(o-1)%s]:(no.subVectors(a[0],a[1]).add(a[0]),u=no);const d=a[o%s],m=a[(o+1)%s];if(this.closed||o+2<s?l=a[(o+2)%s]:(no.subVectors(a[s-1],a[s-2]).add(a[s-1]),l=no),this.curveType==="centripetal"||this.curveType==="chordal"){const f=this.curveType==="chordal"?.5:.25;let g=Math.pow(u.distanceToSquared(d),f),_=Math.pow(d.distanceToSquared(m),f),v=Math.pow(m.distanceToSquared(l),f);_<1e-4&&(_=1),g<1e-4&&(g=_),v<1e-4&&(v=_),Dl.initNonuniformCatmullRom(u.x,d.x,m.x,l.x,g,_,v),$l.initNonuniformCatmullRom(u.y,d.y,m.y,l.y,g,_,v),Il.initNonuniformCatmullRom(u.z,d.z,m.z,l.z,g,_,v)}else this.curveType==="catmullrom"&&(Dl.initCatmullRom(u.x,d.x,m.x,l.x,this.tension),$l.initCatmullRom(u.y,d.y,m.y,l.y,this.tension),Il.initCatmullRom(u.z,d.z,m.z,l.z,this.tension));return i.set(Dl.calc(c),$l.calc(c),Il.calc(c)),i}copy(t){super.copy(t),this.points=[];for(let e=0,i=t.points.length;e<i;e++){const a=t.points[e];this.points.push(a.clone())}return this.closed=t.closed,this.curveType=t.curveType,this.tension=t.tension,this}toJSON(){const t=super.toJSON();t.points=[];for(let e=0,i=this.points.length;e<i;e++){const a=this.points[e];t.points.push(a.toArray())}return t.closed=this.closed,t.curveType=this.curveType,t.tension=this.tension,t}fromJSON(t){super.fromJSON(t),this.points=[];for(let e=0,i=t.points.length;e<i;e++){const a=t.points[e];this.points.push(new $().fromArray(a))}return this.closed=t.closed,this.curveType=t.curveType,this.tension=t.tension,this}}function Nd(n,t,e,i,a){const s=(i-t)*.5,r=(a-e)*.5,o=n*n,c=n*o;return(2*e-2*i+s+r)*c+(-3*e+3*i-2*s-r)*o+s*n+e}function Ly(n,t){const e=1-n;return e*e*t}function Dy(n,t){return 2*(1-n)*n*t}function $y(n,t){return n*n*t}function Qs(n,t,e,i){return Ly(n,t)+Dy(n,e)+$y(n,i)}function Iy(n,t){const e=1-n;return e*e*e*t}function Uy(n,t){const e=1-n;return 3*e*e*n*t}function Oy(n,t){return 3*(1-n)*n*n*t}function Ny(n,t){return n*n*n*t}function tr(n,t,e,i,a){return Iy(n,t)+Uy(n,e)+Oy(n,i)+Ny(n,a)}class lf extends bi{constructor(t=new yt,e=new yt,i=new yt,a=new yt){super(),this.isCubicBezierCurve=!0,this.type="CubicBezierCurve",this.v0=t,this.v1=e,this.v2=i,this.v3=a}getPoint(t,e=new yt){const i=e,a=this.v0,s=this.v1,r=this.v2,o=this.v3;return i.set(tr(t,a.x,s.x,r.x,o.x),tr(t,a.y,s.y,r.y,o.y)),i}copy(t){return super.copy(t),this.v0.copy(t.v0),this.v1.copy(t.v1),this.v2.copy(t.v2),this.v3.copy(t.v3),this}toJSON(){const t=super.toJSON();return t.v0=this.v0.toArray(),t.v1=this.v1.toArray(),t.v2=this.v2.toArray(),t.v3=this.v3.toArray(),t}fromJSON(t){return super.fromJSON(t),this.v0.fromArray(t.v0),this.v1.fromArray(t.v1),this.v2.fromArray(t.v2),this.v3.fromArray(t.v3),this}}class Fy extends bi{constructor(t=new $,e=new $,i=new $,a=new $){super(),this.isCubicBezierCurve3=!0,this.type="CubicBezierCurve3",this.v0=t,this.v1=e,this.v2=i,this.v3=a}getPoint(t,e=new $){const i=e,a=this.v0,s=this.v1,r=this.v2,o=this.v3;return i.set(tr(t,a.x,s.x,r.x,o.x),tr(t,a.y,s.y,r.y,o.y),tr(t,a.z,s.z,r.z,o.z)),i}copy(t){return super.copy(t),this.v0.copy(t.v0),this.v1.copy(t.v1),this.v2.copy(t.v2),this.v3.copy(t.v3),this}toJSON(){const t=super.toJSON();return t.v0=this.v0.toArray(),t.v1=this.v1.toArray(),t.v2=this.v2.toArray(),t.v3=this.v3.toArray(),t}fromJSON(t){return super.fromJSON(t),this.v0.fromArray(t.v0),this.v1.fromArray(t.v1),this.v2.fromArray(t.v2),this.v3.fromArray(t.v3),this}}class cf extends bi{constructor(t=new yt,e=new yt){super(),this.isLineCurve=!0,this.type="LineCurve",this.v1=t,this.v2=e}getPoint(t,e=new yt){const i=e;return t===1?i.copy(this.v2):(i.copy(this.v2).sub(this.v1),i.multiplyScalar(t).add(this.v1)),i}getPointAt(t,e){return this.getPoint(t,e)}getTangent(t,e=new yt){return e.subVectors(this.v2,this.v1).normalize()}getTangentAt(t,e){return this.getTangent(t,e)}copy(t){return super.copy(t),this.v1.copy(t.v1),this.v2.copy(t.v2),this}toJSON(){const t=super.toJSON();return t.v1=this.v1.toArray(),t.v2=this.v2.toArray(),t}fromJSON(t){return super.fromJSON(t),this.v1.fromArray(t.v1),this.v2.fromArray(t.v2),this}}class zy extends bi{constructor(t=new $,e=new $){super(),this.isLineCurve3=!0,this.type="LineCurve3",this.v1=t,this.v2=e}getPoint(t,e=new $){const i=e;return t===1?i.copy(this.v2):(i.copy(this.v2).sub(this.v1),i.multiplyScalar(t).add(this.v1)),i}getPointAt(t,e){return this.getPoint(t,e)}getTangent(t,e=new $){return e.subVectors(this.v2,this.v1).normalize()}getTangentAt(t,e){return this.getTangent(t,e)}copy(t){return super.copy(t),this.v1.copy(t.v1),this.v2.copy(t.v2),this}toJSON(){const t=super.toJSON();return t.v1=this.v1.toArray(),t.v2=this.v2.toArray(),t}fromJSON(t){return super.fromJSON(t),this.v1.fromArray(t.v1),this.v2.fromArray(t.v2),this}}class uf extends bi{constructor(t=new yt,e=new yt,i=new yt){super(),this.isQuadraticBezierCurve=!0,this.type="QuadraticBezierCurve",this.v0=t,this.v1=e,this.v2=i}getPoint(t,e=new yt){const i=e,a=this.v0,s=this.v1,r=this.v2;return i.set(Qs(t,a.x,s.x,r.x),Qs(t,a.y,s.y,r.y)),i}copy(t){return super.copy(t),this.v0.copy(t.v0),this.v1.copy(t.v1),this.v2.copy(t.v2),this}toJSON(){const t=super.toJSON();return t.v0=this.v0.toArray(),t.v1=this.v1.toArray(),t.v2=this.v2.toArray(),t}fromJSON(t){return super.fromJSON(t),this.v0.fromArray(t.v0),this.v1.fromArray(t.v1),this.v2.fromArray(t.v2),this}}class By extends bi{constructor(t=new $,e=new $,i=new $){super(),this.isQuadraticBezierCurve3=!0,this.type="QuadraticBezierCurve3",this.v0=t,this.v1=e,this.v2=i}getPoint(t,e=new $){const i=e,a=this.v0,s=this.v1,r=this.v2;return i.set(Qs(t,a.x,s.x,r.x),Qs(t,a.y,s.y,r.y),Qs(t,a.z,s.z,r.z)),i}copy(t){return super.copy(t),this.v0.copy(t.v0),this.v1.copy(t.v1),this.v2.copy(t.v2),this}toJSON(){const t=super.toJSON();return t.v0=this.v0.toArray(),t.v1=this.v1.toArray(),t.v2=this.v2.toArray(),t}fromJSON(t){return super.fromJSON(t),this.v0.fromArray(t.v0),this.v1.fromArray(t.v1),this.v2.fromArray(t.v2),this}}class df extends bi{constructor(t=[]){super(),this.isSplineCurve=!0,this.type="SplineCurve",this.points=t}getPoint(t,e=new yt){const i=e,a=this.points,s=(a.length-1)*t,r=Math.floor(s),o=s-r,c=a[r===0?r:r-1],u=a[r],l=a[r>a.length-2?a.length-1:r+1],d=a[r>a.length-3?a.length-1:r+2];return i.set(Nd(o,c.x,u.x,l.x,d.x),Nd(o,c.y,u.y,l.y,d.y)),i}copy(t){super.copy(t),this.points=[];for(let e=0,i=t.points.length;e<i;e++){const a=t.points[e];this.points.push(a.clone())}return this}toJSON(){const t=super.toJSON();t.points=[];for(let e=0,i=this.points.length;e<i;e++){const a=this.points[e];t.points.push(a.toArray())}return t}fromJSON(t){super.fromJSON(t),this.points=[];for(let e=0,i=t.points.length;e<i;e++){const a=t.points[e];this.points.push(new yt().fromArray(a))}return this}}var Fd=Object.freeze({__proto__:null,ArcCurve:Cy,CatmullRomCurve3:Py,CubicBezierCurve:lf,CubicBezierCurve3:Fy,EllipseCurve:au,LineCurve:cf,LineCurve3:zy,QuadraticBezierCurve:uf,QuadraticBezierCurve3:By,SplineCurve:df});class Hy extends bi{constructor(){super(),this.type="CurvePath",this.curves=[],this.autoClose=!1}add(t){this.curves.push(t)}closePath(){const t=this.curves[0].getPoint(0),e=this.curves[this.curves.length-1].getPoint(1);if(!t.equals(e)){const i=t.isVector2===!0?"LineCurve":"LineCurve3";this.curves.push(new Fd[i](e,t))}return this}getPoint(t,e){const i=t*this.getLength(),a=this.getCurveLengths();let s=0;for(;s<a.length;){if(a[s]>=i){const r=a[s]-i,o=this.curves[s],c=o.getLength(),u=c===0?0:1-r/c;return o.getPointAt(u,e)}s++}return null}getLength(){const t=this.getCurveLengths();return t[t.length-1]}updateArcLengths(){this.needsUpdate=!0,this.cacheLengths=null,this.getCurveLengths()}getCurveLengths(){if(this.cacheLengths&&this.cacheLengths.length===this.curves.length)return this.cacheLengths;const t=[];let e=0;for(let i=0,a=this.curves.length;i<a;i++)e+=this.curves[i].getLength(),t.push(e);return this.cacheLengths=t,t}getSpacedPoints(t=40){const e=[];for(let i=0;i<=t;i++)e.push(this.getPoint(i/t));return this.autoClose&&e.push(e[0]),e}getPoints(t=12){const e=[];let i;for(let a=0,s=this.curves;a<s.length;a++){const r=s[a],o=r.isEllipseCurve?t*2:r.isLineCurve||r.isLineCurve3?1:r.isSplineCurve?t*r.points.length:t,c=r.getPoints(o);for(let u=0;u<c.length;u++){const l=c[u];i&&i.equals(l)||(e.push(l),i=l)}}return this.autoClose&&e.length>1&&!e[e.length-1].equals(e[0])&&e.push(e[0]),e}copy(t){super.copy(t),this.curves=[];for(let e=0,i=t.curves.length;e<i;e++){const a=t.curves[e];this.curves.push(a.clone())}return this.autoClose=t.autoClose,this}toJSON(){const t=super.toJSON();t.autoClose=this.autoClose,t.curves=[];for(let e=0,i=this.curves.length;e<i;e++){const a=this.curves[e];t.curves.push(a.toJSON())}return t}fromJSON(t){super.fromJSON(t),this.autoClose=t.autoClose,this.curves=[];for(let e=0,i=t.curves.length;e<i;e++){const a=t.curves[e];this.curves.push(new Fd[a.type]().fromJSON(a))}return this}}class Gy extends Hy{constructor(t){super(),this.type="Path",this.currentPoint=new yt,t&&this.setFromPoints(t)}setFromPoints(t){this.moveTo(t[0].x,t[0].y);for(let e=1,i=t.length;e<i;e++)this.lineTo(t[e].x,t[e].y);return this}moveTo(t,e){return this.currentPoint.set(t,e),this}lineTo(t,e){const i=new cf(this.currentPoint.clone(),new yt(t,e));return this.curves.push(i),this.currentPoint.set(t,e),this}quadraticCurveTo(t,e,i,a){const s=new uf(this.currentPoint.clone(),new yt(t,e),new yt(i,a));return this.curves.push(s),this.currentPoint.set(i,a),this}bezierCurveTo(t,e,i,a,s,r){const o=new lf(this.currentPoint.clone(),new yt(t,e),new yt(i,a),new yt(s,r));return this.curves.push(o),this.currentPoint.set(s,r),this}splineThru(t){const e=[this.currentPoint.clone()].concat(t),i=new df(e);return this.curves.push(i),this.currentPoint.copy(t[t.length-1]),this}arc(t,e,i,a,s,r){const o=this.currentPoint.x,c=this.currentPoint.y;return this.absarc(t+o,e+c,i,a,s,r),this}absarc(t,e,i,a,s,r){return this.absellipse(t,e,i,i,a,s,r),this}ellipse(t,e,i,a,s,r,o,c){const u=this.currentPoint.x,l=this.currentPoint.y;return this.absellipse(t+u,e+l,i,a,s,r,o,c),this}absellipse(t,e,i,a,s,r,o,c){const u=new au(t,e,i,a,s,r,o,c);if(this.curves.length>0){const d=u.getPoint(0);d.equals(this.currentPoint)||this.lineTo(d.x,d.y)}this.curves.push(u);const l=u.getPoint(1);return this.currentPoint.copy(l),this}copy(t){return super.copy(t),this.currentPoint.copy(t.currentPoint),this}toJSON(){const t=super.toJSON();return t.currentPoint=this.currentPoint.toArray(),t}fromJSON(t){return super.fromJSON(t),this.currentPoint.fromArray(t.currentPoint),this}}class ru extends Vn{constructor(t=[new yt(0,-.5),new yt(.5,0),new yt(0,.5)],e=12,i=0,a=Math.PI*2){super(),this.type="LatheGeometry",this.parameters={points:t,segments:e,phiStart:i,phiLength:a},e=Math.floor(e),a=Qe(a,0,Math.PI*2);const s=[],r=[],o=[],c=[],u=[],l=1/e,d=new $,m=new yt,f=new $,g=new $,_=new $;let v=0,p=0;for(let T=0;T<=t.length-1;T++)switch(T){case 0:v=t[T+1].x-t[T].x,p=t[T+1].y-t[T].y,f.x=p*1,f.y=-v,f.z=p*0,_.copy(f),f.normalize(),c.push(f.x,f.y,f.z);break;case t.length-1:c.push(_.x,_.y,_.z);break;default:v=t[T+1].x-t[T].x,p=t[T+1].y-t[T].y,f.x=p*1,f.y=-v,f.z=p*0,g.copy(f),f.x+=_.x,f.y+=_.y,f.z+=_.z,f.normalize(),c.push(f.x,f.y,f.z),_.copy(g)}for(let T=0;T<=e;T++){const M=i+T*l*a,b=Math.sin(M),U=Math.cos(M);for(let R=0;R<=t.length-1;R++){d.x=t[R].x*b,d.y=t[R].y,d.z=t[R].x*U,r.push(d.x,d.y,d.z),m.x=T/e,m.y=R/(t.length-1),o.push(m.x,m.y);const L=c[3*R+0]*b,D=c[3*R+1],k=c[3*R+0]*U;u.push(L,D,k)}}for(let T=0;T<e;T++)for(let M=0;M<t.length-1;M++){const b=M+T*t.length,U=b,R=b+t.length,L=b+t.length+1,D=b+1;s.push(U,R,D),s.push(L,D,R)}this.setIndex(s),this.setAttribute("position",new Oe(r,3)),this.setAttribute("uv",new Oe(o,2)),this.setAttribute("normal",new Oe(u,3))}copy(t){return super.copy(t),this.parameters=Object.assign({},t.parameters),this}static fromJSON(t){return new ru(t.points,t.segments,t.phiStart,t.phiLength)}}class ou extends ru{constructor(t=1,e=1,i=4,a=8){const s=new Gy;s.absarc(0,-e/2,t,Math.PI*1.5,0),s.absarc(0,e/2,t,0,Math.PI*.5),super(s.getPoints(i),a),this.type="CapsuleGeometry",this.parameters={radius:t,length:e,capSegments:i,radialSegments:a}}static fromJSON(t){return new ou(t.radius,t.length,t.capSegments,t.radialSegments)}}class xs extends Vn{constructor(t=1,e=1,i=1,a=32,s=1,r=!1,o=0,c=Math.PI*2){super(),this.type="CylinderGeometry",this.parameters={radiusTop:t,radiusBottom:e,height:i,radialSegments:a,heightSegments:s,openEnded:r,thetaStart:o,thetaLength:c};const u=this;a=Math.floor(a),s=Math.floor(s);const l=[],d=[],m=[],f=[];let g=0;const _=[],v=i/2;let p=0;T(),r===!1&&(t>0&&M(!0),e>0&&M(!1)),this.setIndex(l),this.setAttribute("position",new Oe(d,3)),this.setAttribute("normal",new Oe(m,3)),this.setAttribute("uv",new Oe(f,2));function T(){const b=new $,U=new $;let R=0;const L=(e-t)/i;for(let D=0;D<=s;D++){const k=[],E=D/s,w=E*(e-t)+t;for(let z=0;z<=a;z++){const V=z/a,j=V*c+o,Q=Math.sin(j),Y=Math.cos(j);U.x=w*Q,U.y=-E*i+v,U.z=w*Y,d.push(U.x,U.y,U.z),b.set(Q,L,Y).normalize(),m.push(b.x,b.y,b.z),f.push(V,1-E),k.push(g++)}_.push(k)}for(let D=0;D<a;D++)for(let k=0;k<s;k++){const E=_[k][D],w=_[k+1][D],z=_[k+1][D+1],V=_[k][D+1];(t>0||k!==0)&&(l.push(E,w,V),R+=3),(e>0||k!==s-1)&&(l.push(w,z,V),R+=3)}u.addGroup(p,R,0),p+=R}function M(b){const U=g,R=new yt,L=new $;let D=0;const k=b===!0?t:e,E=b===!0?1:-1;for(let z=1;z<=a;z++)d.push(0,v*E,0),m.push(0,E,0),f.push(.5,.5),g++;const w=g;for(let z=0;z<=a;z++){const j=z/a*c+o,Q=Math.cos(j),Y=Math.sin(j);L.x=k*Y,L.y=v*E,L.z=k*Q,d.push(L.x,L.y,L.z),m.push(0,E,0),R.x=Q*.5+.5,R.y=Y*.5*E+.5,f.push(R.x,R.y),g++}for(let z=0;z<a;z++){const V=U+z,j=w+z;b===!0?l.push(j,j+1,V):l.push(j+1,j,V),D+=3}u.addGroup(p,D,b===!0?1:2),p+=D}}copy(t){return super.copy(t),this.parameters=Object.assign({},t.parameters),this}static fromJSON(t){return new xs(t.radiusTop,t.radiusBottom,t.height,t.radialSegments,t.heightSegments,t.openEnded,t.thetaStart,t.thetaLength)}}class lu extends xs{constructor(t=1,e=1,i=32,a=1,s=!1,r=0,o=Math.PI*2){super(0,t,e,i,a,s,r,o),this.type="ConeGeometry",this.parameters={radius:t,height:e,radialSegments:i,heightSegments:a,openEnded:s,thetaStart:r,thetaLength:o}}static fromJSON(t){return new lu(t.radius,t.height,t.radialSegments,t.heightSegments,t.openEnded,t.thetaStart,t.thetaLength)}}class To extends Vn{constructor(t=.5,e=1,i=32,a=1,s=0,r=Math.PI*2){super(),this.type="RingGeometry",this.parameters={innerRadius:t,outerRadius:e,thetaSegments:i,phiSegments:a,thetaStart:s,thetaLength:r},i=Math.max(3,i),a=Math.max(1,a);const o=[],c=[],u=[],l=[];let d=t;const m=(e-t)/a,f=new $,g=new yt;for(let _=0;_<=a;_++){for(let v=0;v<=i;v++){const p=s+v/i*r;f.x=d*Math.cos(p),f.y=d*Math.sin(p),c.push(f.x,f.y,f.z),u.push(0,0,1),g.x=(f.x/e+1)/2,g.y=(f.y/e+1)/2,l.push(g.x,g.y)}d+=m}for(let _=0;_<a;_++){const v=_*(i+1);for(let p=0;p<i;p++){const T=p+v,M=T,b=T+i+1,U=T+i+2,R=T+1;o.push(M,b,R),o.push(b,U,R)}}this.setIndex(o),this.setAttribute("position",new Oe(c,3)),this.setAttribute("normal",new Oe(u,3)),this.setAttribute("uv",new Oe(l,2))}copy(t){return super.copy(t),this.parameters=Object.assign({},t.parameters),this}static fromJSON(t){return new To(t.innerRadius,t.outerRadius,t.thetaSegments,t.phiSegments,t.thetaStart,t.thetaLength)}}class Ai extends Vn{constructor(t=1,e=32,i=16,a=0,s=Math.PI*2,r=0,o=Math.PI){super(),this.type="SphereGeometry",this.parameters={radius:t,widthSegments:e,heightSegments:i,phiStart:a,phiLength:s,thetaStart:r,thetaLength:o},e=Math.max(3,Math.floor(e)),i=Math.max(2,Math.floor(i));const c=Math.min(r+o,Math.PI);let u=0;const l=[],d=new $,m=new $,f=[],g=[],_=[],v=[];for(let p=0;p<=i;p++){const T=[],M=p/i;let b=0;p===0&&r===0?b=.5/e:p===i&&c===Math.PI&&(b=-.5/e);for(let U=0;U<=e;U++){const R=U/e;d.x=-t*Math.cos(a+R*s)*Math.sin(r+M*o),d.y=t*Math.cos(r+M*o),d.z=t*Math.sin(a+R*s)*Math.sin(r+M*o),g.push(d.x,d.y,d.z),m.copy(d).normalize(),_.push(m.x,m.y,m.z),v.push(R+b,1-M),T.push(u++)}l.push(T)}for(let p=0;p<i;p++)for(let T=0;T<e;T++){const M=l[p][T+1],b=l[p][T],U=l[p+1][T],R=l[p+1][T+1];(p!==0||r>0)&&f.push(M,b,R),(p!==i-1||c<Math.PI)&&f.push(b,U,R)}this.setIndex(f),this.setAttribute("position",new Oe(g,3)),this.setAttribute("normal",new Oe(_,3)),this.setAttribute("uv",new Oe(v,2))}copy(t){return super.copy(t),this.parameters=Object.assign({},t.parameters),this}static fromJSON(t){return new Ai(t.radius,t.widthSegments,t.heightSegments,t.phiStart,t.phiLength,t.thetaStart,t.thetaLength)}}class yn extends Ps{static get type(){return"MeshStandardMaterial"}constructor(t){super(),this.isMeshStandardMaterial=!0,this.defines={STANDARD:""},this.color=new le(16777215),this.roughness=1,this.metalness=0,this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.emissive=new le(0),this.emissiveIntensity=1,this.emissiveMap=null,this.bumpMap=null,this.bumpScale=1,this.normalMap=null,this.normalMapType=Bh,this.normalScale=new yt(1,1),this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.roughnessMap=null,this.metalnessMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new _i,this.envMapIntensity=1,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.flatShading=!1,this.fog=!0,this.setValues(t)}copy(t){return super.copy(t),this.defines={STANDARD:""},this.color.copy(t.color),this.roughness=t.roughness,this.metalness=t.metalness,this.map=t.map,this.lightMap=t.lightMap,this.lightMapIntensity=t.lightMapIntensity,this.aoMap=t.aoMap,this.aoMapIntensity=t.aoMapIntensity,this.emissive.copy(t.emissive),this.emissiveMap=t.emissiveMap,this.emissiveIntensity=t.emissiveIntensity,this.bumpMap=t.bumpMap,this.bumpScale=t.bumpScale,this.normalMap=t.normalMap,this.normalMapType=t.normalMapType,this.normalScale.copy(t.normalScale),this.displacementMap=t.displacementMap,this.displacementScale=t.displacementScale,this.displacementBias=t.displacementBias,this.roughnessMap=t.roughnessMap,this.metalnessMap=t.metalnessMap,this.alphaMap=t.alphaMap,this.envMap=t.envMap,this.envMapRotation.copy(t.envMapRotation),this.envMapIntensity=t.envMapIntensity,this.wireframe=t.wireframe,this.wireframeLinewidth=t.wireframeLinewidth,this.wireframeLinecap=t.wireframeLinecap,this.wireframeLinejoin=t.wireframeLinejoin,this.flatShading=t.flatShading,this.fog=t.fog,this}}class cu extends je{constructor(t,e=1){super(),this.isLight=!0,this.type="Light",this.color=new le(t),this.intensity=e}dispose(){}copy(t,e){return super.copy(t,e),this.color.copy(t.color),this.intensity=t.intensity,this}toJSON(t){const e=super.toJSON(t);return e.object.color=this.color.getHex(),e.object.intensity=this.intensity,this.groundColor!==void 0&&(e.object.groundColor=this.groundColor.getHex()),this.distance!==void 0&&(e.object.distance=this.distance),this.angle!==void 0&&(e.object.angle=this.angle),this.decay!==void 0&&(e.object.decay=this.decay),this.penumbra!==void 0&&(e.object.penumbra=this.penumbra),this.shadow!==void 0&&(e.object.shadow=this.shadow.toJSON()),this.target!==void 0&&(e.object.target=this.target.uuid),e}}class Vy extends cu{constructor(t,e,i){super(t,i),this.isHemisphereLight=!0,this.type="HemisphereLight",this.position.copy(je.DEFAULT_UP),this.updateMatrix(),this.groundColor=new le(e)}copy(t,e){return super.copy(t,e),this.groundColor.copy(t.groundColor),this}}const Ul=new fe,zd=new $,Bd=new $;class hf{constructor(t){this.camera=t,this.intensity=1,this.bias=0,this.normalBias=0,this.radius=1,this.blurSamples=8,this.mapSize=new yt(512,512),this.map=null,this.mapPass=null,this.matrix=new fe,this.autoUpdate=!0,this.needsUpdate=!1,this._frustum=new tu,this._frameExtents=new yt(1,1),this._viewportCount=1,this._viewports=[new Ee(0,0,1,1)]}getViewportCount(){return this._viewportCount}getFrustum(){return this._frustum}updateMatrices(t){const e=this.camera,i=this.matrix;zd.setFromMatrixPosition(t.matrixWorld),e.position.copy(zd),Bd.setFromMatrixPosition(t.target.matrixWorld),e.lookAt(Bd),e.updateMatrixWorld(),Ul.multiplyMatrices(e.projectionMatrix,e.matrixWorldInverse),this._frustum.setFromProjectionMatrix(Ul),i.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),i.multiply(Ul)}getViewport(t){return this._viewports[t]}getFrameExtents(){return this._frameExtents}dispose(){this.map&&this.map.dispose(),this.mapPass&&this.mapPass.dispose()}copy(t){return this.camera=t.camera.clone(),this.intensity=t.intensity,this.bias=t.bias,this.radius=t.radius,this.mapSize.copy(t.mapSize),this}clone(){return new this.constructor().copy(this)}toJSON(){const t={};return this.intensity!==1&&(t.intensity=this.intensity),this.bias!==0&&(t.bias=this.bias),this.normalBias!==0&&(t.normalBias=this.normalBias),this.radius!==1&&(t.radius=this.radius),(this.mapSize.x!==512||this.mapSize.y!==512)&&(t.mapSize=this.mapSize.toArray()),t.camera=this.camera.toJSON(!1).object,delete t.camera.matrix,t}}const Hd=new fe,js=new $,Ol=new $;class Wy extends hf{constructor(){super(new zn(90,1,.5,500)),this.isPointLightShadow=!0,this._frameExtents=new yt(4,2),this._viewportCount=6,this._viewports=[new Ee(2,1,1,1),new Ee(0,1,1,1),new Ee(3,1,1,1),new Ee(1,1,1,1),new Ee(3,0,1,1),new Ee(1,0,1,1)],this._cubeDirections=[new $(1,0,0),new $(-1,0,0),new $(0,0,1),new $(0,0,-1),new $(0,1,0),new $(0,-1,0)],this._cubeUps=[new $(0,1,0),new $(0,1,0),new $(0,1,0),new $(0,1,0),new $(0,0,1),new $(0,0,-1)]}updateMatrices(t,e=0){const i=this.camera,a=this.matrix,s=t.distance||i.far;s!==i.far&&(i.far=s,i.updateProjectionMatrix()),js.setFromMatrixPosition(t.matrixWorld),i.position.copy(js),Ol.copy(i.position),Ol.add(this._cubeDirections[e]),i.up.copy(this._cubeUps[e]),i.lookAt(Ol),i.updateMatrixWorld(),a.makeTranslation(-js.x,-js.y,-js.z),Hd.multiplyMatrices(i.projectionMatrix,i.matrixWorldInverse),this._frustum.setFromProjectionMatrix(Hd)}}class qy extends cu{constructor(t,e,i=0,a=2){super(t,e),this.isPointLight=!0,this.type="PointLight",this.distance=i,this.decay=a,this.shadow=new Wy}get power(){return this.intensity*4*Math.PI}set power(t){this.intensity=t/(4*Math.PI)}dispose(){this.shadow.dispose()}copy(t,e){return super.copy(t,e),this.distance=t.distance,this.decay=t.decay,this.shadow=t.shadow.clone(),this}}class Xy extends hf{constructor(){super(new Qh(-5,5,5,-5,.5,500)),this.isDirectionalLightShadow=!0}}class jy extends cu{constructor(t,e){super(t,e),this.isDirectionalLight=!0,this.type="DirectionalLight",this.position.copy(je.DEFAULT_UP),this.updateMatrix(),this.target=new je,this.shadow=new Xy}dispose(){this.shadow.dispose()}copy(t){return super.copy(t),this.target=t.target.clone(),this.shadow=t.shadow.clone(),this}}class Yy{constructor(t=!0){this.autoStart=t,this.startTime=0,this.oldTime=0,this.elapsedTime=0,this.running=!1}start(){this.startTime=Gd(),this.oldTime=this.startTime,this.elapsedTime=0,this.running=!0}stop(){this.getElapsedTime(),this.running=!1,this.autoStart=!1}getElapsedTime(){return this.getDelta(),this.elapsedTime}getDelta(){let t=0;if(this.autoStart&&!this.running)return this.start(),0;if(this.running){const e=Gd();t=(e-this.oldTime)/1e3,this.oldTime=e,this.elapsedTime+=t}return t}}function Gd(){return performance.now()}const Vd=new fe;class Ky{constructor(t,e,i=0,a=1/0){this.ray=new Uo(t,e),this.near=i,this.far=a,this.camera=null,this.layers=new Qc,this.params={Mesh:{},Line:{threshold:1},LOD:{},Points:{threshold:1},Sprite:{}}}set(t,e){this.ray.set(t,e)}setFromCamera(t,e){e.isPerspectiveCamera?(this.ray.origin.setFromMatrixPosition(e.matrixWorld),this.ray.direction.set(t.x,t.y,.5).unproject(e).sub(this.ray.origin).normalize(),this.camera=e):e.isOrthographicCamera?(this.ray.origin.set(t.x,t.y,(e.near+e.far)/(e.near-e.far)).unproject(e),this.ray.direction.set(0,0,-1).transformDirection(e.matrixWorld),this.camera=e):console.error("THREE.Raycaster: Unsupported camera type: "+e.type)}setFromXRController(t){return Vd.identity().extractRotation(t.matrixWorld),this.ray.origin.setFromMatrixPosition(t.matrixWorld),this.ray.direction.set(0,0,-1).applyMatrix4(Vd),this}intersectObject(t,e=!0,i=[]){return Ic(t,this,i,e),i.sort(Wd),i}intersectObjects(t,e=!0,i=[]){for(let a=0,s=t.length;a<s;a++)Ic(t[a],this,i,e);return i.sort(Wd),i}}function Wd(n,t){return n.distance-t.distance}function Ic(n,t,e,i){let a=!0;if(n.layers.test(t.layers)&&n.raycast(t,e)===!1&&(a=!1),a===!0&&i===!0){const s=n.children;for(let r=0,o=s.length;r<o;r++)Ic(s[r],t,e,!0)}}class qd{constructor(t=1,e=0,i=0){return this.radius=t,this.phi=e,this.theta=i,this}set(t,e,i){return this.radius=t,this.phi=e,this.theta=i,this}copy(t){return this.radius=t.radius,this.phi=t.phi,this.theta=t.theta,this}makeSafe(){return this.phi=Math.max(1e-6,Math.min(Math.PI-1e-6,this.phi)),this}setFromVector3(t){return this.setFromCartesianCoords(t.x,t.y,t.z)}setFromCartesianCoords(t,e,i){return this.radius=Math.sqrt(t*t+e*e+i*i),this.radius===0?(this.theta=0,this.phi=0):(this.theta=Math.atan2(t,i),this.phi=Math.acos(Qe(e/this.radius,-1,1))),this}clone(){return new this.constructor().copy(this)}}class Xd extends Ry{constructor(t,e=16776960){const i=new Uint16Array([0,1,1,2,2,3,3,0,4,5,5,6,6,7,7,4,0,4,1,5,2,6,3,7]),a=[1,1,1,-1,1,1,-1,-1,1,1,-1,1,1,1,-1,-1,1,-1,-1,-1,-1,1,-1,-1],s=new Vn;s.setIndex(new Yn(i,1)),s.setAttribute("position",new Oe(a,3)),super(s,new of({color:e,toneMapped:!1})),this.box=t,this.type="Box3Helper",this.geometry.computeBoundingSphere()}updateMatrixWorld(t){const e=this.box;e.isEmpty()||(e.getCenter(this.position),e.getSize(this.scale),this.scale.multiplyScalar(.5),super.updateMatrixWorld(t))}dispose(){this.geometry.dispose(),this.material.dispose()}}class Zy extends $a{constructor(t,e=null){super(),this.object=t,this.domElement=e,this.enabled=!0,this.state=-1,this.keys={},this.mouseButtons={LEFT:null,MIDDLE:null,RIGHT:null},this.touches={ONE:null,TWO:null}}connect(){}disconnect(){}dispose(){}update(){}}typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("register",{detail:{revision:Wc}}));typeof window<"u"&&(window.__THREE__?console.warn("WARNING: Multiple instances of Three.js being imported."):window.__THREE__=Wc);const jd={type:"change"},uu={type:"start"},ff={type:"end"},io=new Uo,Yd=new Vi,Jy=Math.cos(70*hm.DEG2RAD),Xe=new $,Rn=2*Math.PI,Se={NONE:-1,ROTATE:0,DOLLY:1,PAN:2,TOUCH_ROTATE:3,TOUCH_PAN:4,TOUCH_DOLLY_PAN:5,TOUCH_DOLLY_ROTATE:6},Nl=1e-6;class Qy extends Zy{constructor(t,e=null){super(t,e),this.state=Se.NONE,this.enabled=!0,this.target=new $,this.cursor=new $,this.minDistance=0,this.maxDistance=1/0,this.minZoom=0,this.maxZoom=1/0,this.minTargetRadius=0,this.maxTargetRadius=1/0,this.minPolarAngle=0,this.maxPolarAngle=Math.PI,this.minAzimuthAngle=-1/0,this.maxAzimuthAngle=1/0,this.enableDamping=!1,this.dampingFactor=.05,this.enableZoom=!0,this.zoomSpeed=1,this.enableRotate=!0,this.rotateSpeed=1,this.enablePan=!0,this.panSpeed=1,this.screenSpacePanning=!0,this.keyPanSpeed=7,this.zoomToCursor=!1,this.autoRotate=!1,this.autoRotateSpeed=2,this.keys={LEFT:"ArrowLeft",UP:"ArrowUp",RIGHT:"ArrowRight",BOTTOM:"ArrowDown"},this.mouseButtons={LEFT:as.ROTATE,MIDDLE:as.DOLLY,RIGHT:as.PAN},this.touches={ONE:ns.ROTATE,TWO:ns.DOLLY_PAN},this.target0=this.target.clone(),this.position0=this.object.position.clone(),this.zoom0=this.object.zoom,this._domElementKeyEvents=null,this._lastPosition=new $,this._lastQuaternion=new La,this._lastTargetPosition=new $,this._quat=new La().setFromUnitVectors(t.up,new $(0,1,0)),this._quatInverse=this._quat.clone().invert(),this._spherical=new qd,this._sphericalDelta=new qd,this._scale=1,this._panOffset=new $,this._rotateStart=new yt,this._rotateEnd=new yt,this._rotateDelta=new yt,this._panStart=new yt,this._panEnd=new yt,this._panDelta=new yt,this._dollyStart=new yt,this._dollyEnd=new yt,this._dollyDelta=new yt,this._dollyDirection=new $,this._mouse=new yt,this._performCursorZoom=!1,this._pointers=[],this._pointerPositions={},this._controlActive=!1,this._onPointerMove=eb.bind(this),this._onPointerDown=tb.bind(this),this._onPointerUp=nb.bind(this),this._onContextMenu=cb.bind(this),this._onMouseWheel=sb.bind(this),this._onKeyDown=rb.bind(this),this._onTouchStart=ob.bind(this),this._onTouchMove=lb.bind(this),this._onMouseDown=ib.bind(this),this._onMouseMove=ab.bind(this),this._interceptControlDown=ub.bind(this),this._interceptControlUp=db.bind(this),this.domElement!==null&&this.connect(),this.update()}connect(){this.domElement.addEventListener("pointerdown",this._onPointerDown),this.domElement.addEventListener("pointercancel",this._onPointerUp),this.domElement.addEventListener("contextmenu",this._onContextMenu),this.domElement.addEventListener("wheel",this._onMouseWheel,{passive:!1}),this.domElement.getRootNode().addEventListener("keydown",this._interceptControlDown,{passive:!0,capture:!0}),this.domElement.style.touchAction="none"}disconnect(){this.domElement.removeEventListener("pointerdown",this._onPointerDown),this.domElement.removeEventListener("pointermove",this._onPointerMove),this.domElement.removeEventListener("pointerup",this._onPointerUp),this.domElement.removeEventListener("pointercancel",this._onPointerUp),this.domElement.removeEventListener("wheel",this._onMouseWheel),this.domElement.removeEventListener("contextmenu",this._onContextMenu),this.stopListenToKeyEvents(),this.domElement.getRootNode().removeEventListener("keydown",this._interceptControlDown,{capture:!0}),this.domElement.style.touchAction="auto"}dispose(){this.disconnect()}getPolarAngle(){return this._spherical.phi}getAzimuthalAngle(){return this._spherical.theta}getDistance(){return this.object.position.distanceTo(this.target)}listenToKeyEvents(t){t.addEventListener("keydown",this._onKeyDown),this._domElementKeyEvents=t}stopListenToKeyEvents(){this._domElementKeyEvents!==null&&(this._domElementKeyEvents.removeEventListener("keydown",this._onKeyDown),this._domElementKeyEvents=null)}saveState(){this.target0.copy(this.target),this.position0.copy(this.object.position),this.zoom0=this.object.zoom}reset(){this.target.copy(this.target0),this.object.position.copy(this.position0),this.object.zoom=this.zoom0,this.object.updateProjectionMatrix(),this.dispatchEvent(jd),this.update(),this.state=Se.NONE}update(t=null){const e=this.object.position;Xe.copy(e).sub(this.target),Xe.applyQuaternion(this._quat),this._spherical.setFromVector3(Xe),this.autoRotate&&this.state===Se.NONE&&this._rotateLeft(this._getAutoRotationAngle(t)),this.enableDamping?(this._spherical.theta+=this._sphericalDelta.theta*this.dampingFactor,this._spherical.phi+=this._sphericalDelta.phi*this.dampingFactor):(this._spherical.theta+=this._sphericalDelta.theta,this._spherical.phi+=this._sphericalDelta.phi);let i=this.minAzimuthAngle,a=this.maxAzimuthAngle;isFinite(i)&&isFinite(a)&&(i<-Math.PI?i+=Rn:i>Math.PI&&(i-=Rn),a<-Math.PI?a+=Rn:a>Math.PI&&(a-=Rn),i<=a?this._spherical.theta=Math.max(i,Math.min(a,this._spherical.theta)):this._spherical.theta=this._spherical.theta>(i+a)/2?Math.max(i,this._spherical.theta):Math.min(a,this._spherical.theta)),this._spherical.phi=Math.max(this.minPolarAngle,Math.min(this.maxPolarAngle,this._spherical.phi)),this._spherical.makeSafe(),this.enableDamping===!0?this.target.addScaledVector(this._panOffset,this.dampingFactor):this.target.add(this._panOffset),this.target.sub(this.cursor),this.target.clampLength(this.minTargetRadius,this.maxTargetRadius),this.target.add(this.cursor);let s=!1;if(this.zoomToCursor&&this._performCursorZoom||this.object.isOrthographicCamera)this._spherical.radius=this._clampDistance(this._spherical.radius);else{const r=this._spherical.radius;this._spherical.radius=this._clampDistance(this._spherical.radius*this._scale),s=r!=this._spherical.radius}if(Xe.setFromSpherical(this._spherical),Xe.applyQuaternion(this._quatInverse),e.copy(this.target).add(Xe),this.object.lookAt(this.target),this.enableDamping===!0?(this._sphericalDelta.theta*=1-this.dampingFactor,this._sphericalDelta.phi*=1-this.dampingFactor,this._panOffset.multiplyScalar(1-this.dampingFactor)):(this._sphericalDelta.set(0,0,0),this._panOffset.set(0,0,0)),this.zoomToCursor&&this._performCursorZoom){let r=null;if(this.object.isPerspectiveCamera){const o=Xe.length();r=this._clampDistance(o*this._scale);const c=o-r;this.object.position.addScaledVector(this._dollyDirection,c),this.object.updateMatrixWorld(),s=!!c}else if(this.object.isOrthographicCamera){const o=new $(this._mouse.x,this._mouse.y,0);o.unproject(this.object);const c=this.object.zoom;this.object.zoom=Math.max(this.minZoom,Math.min(this.maxZoom,this.object.zoom/this._scale)),this.object.updateProjectionMatrix(),s=c!==this.object.zoom;const u=new $(this._mouse.x,this._mouse.y,0);u.unproject(this.object),this.object.position.sub(u).add(o),this.object.updateMatrixWorld(),r=Xe.length()}else console.warn("WARNING: OrbitControls.js encountered an unknown camera type - zoom to cursor disabled."),this.zoomToCursor=!1;r!==null&&(this.screenSpacePanning?this.target.set(0,0,-1).transformDirection(this.object.matrix).multiplyScalar(r).add(this.object.position):(io.origin.copy(this.object.position),io.direction.set(0,0,-1).transformDirection(this.object.matrix),Math.abs(this.object.up.dot(io.direction))<Jy?this.object.lookAt(this.target):(Yd.setFromNormalAndCoplanarPoint(this.object.up,this.target),io.intersectPlane(Yd,this.target))))}else if(this.object.isOrthographicCamera){const r=this.object.zoom;this.object.zoom=Math.max(this.minZoom,Math.min(this.maxZoom,this.object.zoom/this._scale)),r!==this.object.zoom&&(this.object.updateProjectionMatrix(),s=!0)}return this._scale=1,this._performCursorZoom=!1,s||this._lastPosition.distanceToSquared(this.object.position)>Nl||8*(1-this._lastQuaternion.dot(this.object.quaternion))>Nl||this._lastTargetPosition.distanceToSquared(this.target)>Nl?(this.dispatchEvent(jd),this._lastPosition.copy(this.object.position),this._lastQuaternion.copy(this.object.quaternion),this._lastTargetPosition.copy(this.target),!0):!1}_getAutoRotationAngle(t){return t!==null?Rn/60*this.autoRotateSpeed*t:Rn/60/60*this.autoRotateSpeed}_getZoomScale(t){const e=Math.abs(t*.01);return Math.pow(.95,this.zoomSpeed*e)}_rotateLeft(t){this._sphericalDelta.theta-=t}_rotateUp(t){this._sphericalDelta.phi-=t}_panLeft(t,e){Xe.setFromMatrixColumn(e,0),Xe.multiplyScalar(-t),this._panOffset.add(Xe)}_panUp(t,e){this.screenSpacePanning===!0?Xe.setFromMatrixColumn(e,1):(Xe.setFromMatrixColumn(e,0),Xe.crossVectors(this.object.up,Xe)),Xe.multiplyScalar(t),this._panOffset.add(Xe)}_pan(t,e){const i=this.domElement;if(this.object.isPerspectiveCamera){const a=this.object.position;Xe.copy(a).sub(this.target);let s=Xe.length();s*=Math.tan(this.object.fov/2*Math.PI/180),this._panLeft(2*t*s/i.clientHeight,this.object.matrix),this._panUp(2*e*s/i.clientHeight,this.object.matrix)}else this.object.isOrthographicCamera?(this._panLeft(t*(this.object.right-this.object.left)/this.object.zoom/i.clientWidth,this.object.matrix),this._panUp(e*(this.object.top-this.object.bottom)/this.object.zoom/i.clientHeight,this.object.matrix)):(console.warn("WARNING: OrbitControls.js encountered an unknown camera type - pan disabled."),this.enablePan=!1)}_dollyOut(t){this.object.isPerspectiveCamera||this.object.isOrthographicCamera?this._scale/=t:(console.warn("WARNING: OrbitControls.js encountered an unknown camera type - dolly/zoom disabled."),this.enableZoom=!1)}_dollyIn(t){this.object.isPerspectiveCamera||this.object.isOrthographicCamera?this._scale*=t:(console.warn("WARNING: OrbitControls.js encountered an unknown camera type - dolly/zoom disabled."),this.enableZoom=!1)}_updateZoomParameters(t,e){if(!this.zoomToCursor)return;this._performCursorZoom=!0;const i=this.domElement.getBoundingClientRect(),a=t-i.left,s=e-i.top,r=i.width,o=i.height;this._mouse.x=a/r*2-1,this._mouse.y=-(s/o)*2+1,this._dollyDirection.set(this._mouse.x,this._mouse.y,1).unproject(this.object).sub(this.object.position).normalize()}_clampDistance(t){return Math.max(this.minDistance,Math.min(this.maxDistance,t))}_handleMouseDownRotate(t){this._rotateStart.set(t.clientX,t.clientY)}_handleMouseDownDolly(t){this._updateZoomParameters(t.clientX,t.clientX),this._dollyStart.set(t.clientX,t.clientY)}_handleMouseDownPan(t){this._panStart.set(t.clientX,t.clientY)}_handleMouseMoveRotate(t){this._rotateEnd.set(t.clientX,t.clientY),this._rotateDelta.subVectors(this._rotateEnd,this._rotateStart).multiplyScalar(this.rotateSpeed);const e=this.domElement;this._rotateLeft(Rn*this._rotateDelta.x/e.clientHeight),this._rotateUp(Rn*this._rotateDelta.y/e.clientHeight),this._rotateStart.copy(this._rotateEnd),this.update()}_handleMouseMoveDolly(t){this._dollyEnd.set(t.clientX,t.clientY),this._dollyDelta.subVectors(this._dollyEnd,this._dollyStart),this._dollyDelta.y>0?this._dollyOut(this._getZoomScale(this._dollyDelta.y)):this._dollyDelta.y<0&&this._dollyIn(this._getZoomScale(this._dollyDelta.y)),this._dollyStart.copy(this._dollyEnd),this.update()}_handleMouseMovePan(t){this._panEnd.set(t.clientX,t.clientY),this._panDelta.subVectors(this._panEnd,this._panStart).multiplyScalar(this.panSpeed),this._pan(this._panDelta.x,this._panDelta.y),this._panStart.copy(this._panEnd),this.update()}_handleMouseWheel(t){this._updateZoomParameters(t.clientX,t.clientY),t.deltaY<0?this._dollyIn(this._getZoomScale(t.deltaY)):t.deltaY>0&&this._dollyOut(this._getZoomScale(t.deltaY)),this.update()}_handleKeyDown(t){let e=!1;switch(t.code){case this.keys.UP:t.ctrlKey||t.metaKey||t.shiftKey?this._rotateUp(Rn*this.rotateSpeed/this.domElement.clientHeight):this._pan(0,this.keyPanSpeed),e=!0;break;case this.keys.BOTTOM:t.ctrlKey||t.metaKey||t.shiftKey?this._rotateUp(-Rn*this.rotateSpeed/this.domElement.clientHeight):this._pan(0,-this.keyPanSpeed),e=!0;break;case this.keys.LEFT:t.ctrlKey||t.metaKey||t.shiftKey?this._rotateLeft(Rn*this.rotateSpeed/this.domElement.clientHeight):this._pan(this.keyPanSpeed,0),e=!0;break;case this.keys.RIGHT:t.ctrlKey||t.metaKey||t.shiftKey?this._rotateLeft(-Rn*this.rotateSpeed/this.domElement.clientHeight):this._pan(-this.keyPanSpeed,0),e=!0;break}e&&(t.preventDefault(),this.update())}_handleTouchStartRotate(t){if(this._pointers.length===1)this._rotateStart.set(t.pageX,t.pageY);else{const e=this._getSecondPointerPosition(t),i=.5*(t.pageX+e.x),a=.5*(t.pageY+e.y);this._rotateStart.set(i,a)}}_handleTouchStartPan(t){if(this._pointers.length===1)this._panStart.set(t.pageX,t.pageY);else{const e=this._getSecondPointerPosition(t),i=.5*(t.pageX+e.x),a=.5*(t.pageY+e.y);this._panStart.set(i,a)}}_handleTouchStartDolly(t){const e=this._getSecondPointerPosition(t),i=t.pageX-e.x,a=t.pageY-e.y,s=Math.sqrt(i*i+a*a);this._dollyStart.set(0,s)}_handleTouchStartDollyPan(t){this.enableZoom&&this._handleTouchStartDolly(t),this.enablePan&&this._handleTouchStartPan(t)}_handleTouchStartDollyRotate(t){this.enableZoom&&this._handleTouchStartDolly(t),this.enableRotate&&this._handleTouchStartRotate(t)}_handleTouchMoveRotate(t){if(this._pointers.length==1)this._rotateEnd.set(t.pageX,t.pageY);else{const i=this._getSecondPointerPosition(t),a=.5*(t.pageX+i.x),s=.5*(t.pageY+i.y);this._rotateEnd.set(a,s)}this._rotateDelta.subVectors(this._rotateEnd,this._rotateStart).multiplyScalar(this.rotateSpeed);const e=this.domElement;this._rotateLeft(Rn*this._rotateDelta.x/e.clientHeight),this._rotateUp(Rn*this._rotateDelta.y/e.clientHeight),this._rotateStart.copy(this._rotateEnd)}_handleTouchMovePan(t){if(this._pointers.length===1)this._panEnd.set(t.pageX,t.pageY);else{const e=this._getSecondPointerPosition(t),i=.5*(t.pageX+e.x),a=.5*(t.pageY+e.y);this._panEnd.set(i,a)}this._panDelta.subVectors(this._panEnd,this._panStart).multiplyScalar(this.panSpeed),this._pan(this._panDelta.x,this._panDelta.y),this._panStart.copy(this._panEnd)}_handleTouchMoveDolly(t){const e=this._getSecondPointerPosition(t),i=t.pageX-e.x,a=t.pageY-e.y,s=Math.sqrt(i*i+a*a);this._dollyEnd.set(0,s),this._dollyDelta.set(0,Math.pow(this._dollyEnd.y/this._dollyStart.y,this.zoomSpeed)),this._dollyOut(this._dollyDelta.y),this._dollyStart.copy(this._dollyEnd);const r=(t.pageX+e.x)*.5,o=(t.pageY+e.y)*.5;this._updateZoomParameters(r,o)}_handleTouchMoveDollyPan(t){this.enableZoom&&this._handleTouchMoveDolly(t),this.enablePan&&this._handleTouchMovePan(t)}_handleTouchMoveDollyRotate(t){this.enableZoom&&this._handleTouchMoveDolly(t),this.enableRotate&&this._handleTouchMoveRotate(t)}_addPointer(t){this._pointers.push(t.pointerId)}_removePointer(t){delete this._pointerPositions[t.pointerId];for(let e=0;e<this._pointers.length;e++)if(this._pointers[e]==t.pointerId){this._pointers.splice(e,1);return}}_isTrackingPointer(t){for(let e=0;e<this._pointers.length;e++)if(this._pointers[e]==t.pointerId)return!0;return!1}_trackPointer(t){let e=this._pointerPositions[t.pointerId];e===void 0&&(e=new yt,this._pointerPositions[t.pointerId]=e),e.set(t.pageX,t.pageY)}_getSecondPointerPosition(t){const e=t.pointerId===this._pointers[0]?this._pointers[1]:this._pointers[0];return this._pointerPositions[e]}_customWheelEvent(t){const e=t.deltaMode,i={clientX:t.clientX,clientY:t.clientY,deltaY:t.deltaY};switch(e){case 1:i.deltaY*=16;break;case 2:i.deltaY*=100;break}return t.ctrlKey&&!this._controlActive&&(i.deltaY*=10),i}}function tb(n){this.enabled!==!1&&(this._pointers.length===0&&(this.domElement.setPointerCapture(n.pointerId),this.domElement.addEventListener("pointermove",this._onPointerMove),this.domElement.addEventListener("pointerup",this._onPointerUp)),!this._isTrackingPointer(n)&&(this._addPointer(n),n.pointerType==="touch"?this._onTouchStart(n):this._onMouseDown(n)))}function eb(n){this.enabled!==!1&&(n.pointerType==="touch"?this._onTouchMove(n):this._onMouseMove(n))}function nb(n){switch(this._removePointer(n),this._pointers.length){case 0:this.domElement.releasePointerCapture(n.pointerId),this.domElement.removeEventListener("pointermove",this._onPointerMove),this.domElement.removeEventListener("pointerup",this._onPointerUp),this.dispatchEvent(ff),this.state=Se.NONE;break;case 1:const t=this._pointers[0],e=this._pointerPositions[t];this._onTouchStart({pointerId:t,pageX:e.x,pageY:e.y});break}}function ib(n){let t;switch(n.button){case 0:t=this.mouseButtons.LEFT;break;case 1:t=this.mouseButtons.MIDDLE;break;case 2:t=this.mouseButtons.RIGHT;break;default:t=-1}switch(t){case as.DOLLY:if(this.enableZoom===!1)return;this._handleMouseDownDolly(n),this.state=Se.DOLLY;break;case as.ROTATE:if(n.ctrlKey||n.metaKey||n.shiftKey){if(this.enablePan===!1)return;this._handleMouseDownPan(n),this.state=Se.PAN}else{if(this.enableRotate===!1)return;this._handleMouseDownRotate(n),this.state=Se.ROTATE}break;case as.PAN:if(n.ctrlKey||n.metaKey||n.shiftKey){if(this.enableRotate===!1)return;this._handleMouseDownRotate(n),this.state=Se.ROTATE}else{if(this.enablePan===!1)return;this._handleMouseDownPan(n),this.state=Se.PAN}break;default:this.state=Se.NONE}this.state!==Se.NONE&&this.dispatchEvent(uu)}function ab(n){switch(this.state){case Se.ROTATE:if(this.enableRotate===!1)return;this._handleMouseMoveRotate(n);break;case Se.DOLLY:if(this.enableZoom===!1)return;this._handleMouseMoveDolly(n);break;case Se.PAN:if(this.enablePan===!1)return;this._handleMouseMovePan(n);break}}function sb(n){this.enabled===!1||this.enableZoom===!1||this.state!==Se.NONE||(n.preventDefault(),this.dispatchEvent(uu),this._handleMouseWheel(this._customWheelEvent(n)),this.dispatchEvent(ff))}function rb(n){this.enabled===!1||this.enablePan===!1||this._handleKeyDown(n)}function ob(n){switch(this._trackPointer(n),this._pointers.length){case 1:switch(this.touches.ONE){case ns.ROTATE:if(this.enableRotate===!1)return;this._handleTouchStartRotate(n),this.state=Se.TOUCH_ROTATE;break;case ns.PAN:if(this.enablePan===!1)return;this._handleTouchStartPan(n),this.state=Se.TOUCH_PAN;break;default:this.state=Se.NONE}break;case 2:switch(this.touches.TWO){case ns.DOLLY_PAN:if(this.enableZoom===!1&&this.enablePan===!1)return;this._handleTouchStartDollyPan(n),this.state=Se.TOUCH_DOLLY_PAN;break;case ns.DOLLY_ROTATE:if(this.enableZoom===!1&&this.enableRotate===!1)return;this._handleTouchStartDollyRotate(n),this.state=Se.TOUCH_DOLLY_ROTATE;break;default:this.state=Se.NONE}break;default:this.state=Se.NONE}this.state!==Se.NONE&&this.dispatchEvent(uu)}function lb(n){switch(this._trackPointer(n),this.state){case Se.TOUCH_ROTATE:if(this.enableRotate===!1)return;this._handleTouchMoveRotate(n),this.update();break;case Se.TOUCH_PAN:if(this.enablePan===!1)return;this._handleTouchMovePan(n),this.update();break;case Se.TOUCH_DOLLY_PAN:if(this.enableZoom===!1&&this.enablePan===!1)return;this._handleTouchMoveDollyPan(n),this.update();break;case Se.TOUCH_DOLLY_ROTATE:if(this.enableZoom===!1&&this.enableRotate===!1)return;this._handleTouchMoveDollyRotate(n),this.update();break;default:this.state=Se.NONE}}function cb(n){this.enabled!==!1&&n.preventDefault()}function ub(n){n.key==="Control"&&(this._controlActive=!0,this.domElement.getRootNode().addEventListener("keyup",this._interceptControlUp,{passive:!0,capture:!0}))}function db(n){n.key==="Control"&&(this._controlActive=!1,this.domElement.getRootNode().removeEventListener("keyup",this._interceptControlUp,{passive:!0,capture:!0}))}class hb extends je{constructor(t=document.createElement("div")){super(),this.isCSS2DObject=!0,this.element=t,this.element.style.position="absolute",this.element.style.userSelect="none",this.element.setAttribute("draggable",!1),this.center=new yt(.5,.5),this.addEventListener("removed",function(){this.traverse(function(e){e.element instanceof e.element.ownerDocument.defaultView.Element&&e.element.parentNode!==null&&e.element.remove()})})}copy(t,e){return super.copy(t,e),this.element=t.element.cloneNode(!0),this.center=t.center,this}}const Qa=new $,Kd=new fe,Zd=new fe,Jd=new $,Qd=new $;class fb{constructor(t={}){const e=this;let i,a,s,r;const o={objects:new WeakMap},c=t.element!==void 0?t.element:document.createElement("div");c.style.overflow="hidden",this.domElement=c,this.getSize=function(){return{width:i,height:a}},this.render=function(g,_){g.matrixWorldAutoUpdate===!0&&g.updateMatrixWorld(),_.parent===null&&_.matrixWorldAutoUpdate===!0&&_.updateMatrixWorld(),Kd.copy(_.matrixWorldInverse),Zd.multiplyMatrices(_.projectionMatrix,Kd),l(g,g,_),f(g)},this.setSize=function(g,_){i=g,a=_,s=i/2,r=a/2,c.style.width=g+"px",c.style.height=_+"px"};function u(g){g.isCSS2DObject&&(g.element.style.display="none");for(let _=0,v=g.children.length;_<v;_++)u(g.children[_])}function l(g,_,v){if(g.visible===!1){u(g);return}if(g.isCSS2DObject){Qa.setFromMatrixPosition(g.matrixWorld),Qa.applyMatrix4(Zd);const p=Qa.z>=-1&&Qa.z<=1&&g.layers.test(v.layers)===!0,T=g.element;T.style.display=p===!0?"":"none",p===!0&&(g.onBeforeRender(e,_,v),T.style.transform="translate("+-100*g.center.x+"%,"+-100*g.center.y+"%)translate("+(Qa.x*s+s)+"px,"+(-Qa.y*r+r)+"px)",T.parentNode!==c&&c.appendChild(T),g.onAfterRender(e,_,v));const M={distanceToCameraSquared:d(v,g)};o.objects.set(g,M)}for(let p=0,T=g.children.length;p<T;p++)l(g.children[p],_,v)}function d(g,_){return Jd.setFromMatrixPosition(g.matrixWorld),Qd.setFromMatrixPosition(_.matrixWorld),Jd.distanceToSquared(Qd)}function m(g){const _=[];return g.traverseVisible(function(v){v.isCSS2DObject&&_.push(v)}),_}function f(g){const _=m(g).sort(function(p,T){if(p.renderOrder!==T.renderOrder)return T.renderOrder-p.renderOrder;const M=o.objects.get(p).distanceToCameraSquared,b=o.objects.get(T).distanceToCameraSquared;return M-b}),v=_.length;for(let p=0,T=_.length;p<T;p++)_[p].element.style.zIndex=v-p}}}class pb extends rf{constructor(){super();const t=new dn;t.deleteAttribute("uv");const e=new yn({side:En}),i=new yn,a=new qy(16777215,900,28,2);a.position.set(.418,16.199,.3),this.add(a);const s=new Ft(t,e);s.position.set(-.757,13.219,.717),s.scale.set(31.713,28.305,28.591),this.add(s);const r=new Ft(t,i);r.position.set(-10.906,2.009,1.846),r.rotation.set(0,-.195,0),r.scale.set(2.328,7.905,4.651),this.add(r);const o=new Ft(t,i);o.position.set(-5.607,-.754,-.758),o.rotation.set(0,.994,0),o.scale.set(1.97,1.534,3.955),this.add(o);const c=new Ft(t,i);c.position.set(6.167,.857,7.803),c.rotation.set(0,.561,0),c.scale.set(3.927,6.285,3.687),this.add(c);const u=new Ft(t,i);u.position.set(-2.017,.018,6.124),u.rotation.set(0,.333,0),u.scale.set(2.002,4.566,2.064),this.add(u);const l=new Ft(t,i);l.position.set(2.291,-.756,-2.621),l.rotation.set(0,-.286,0),l.scale.set(1.546,1.552,1.496),this.add(l);const d=new Ft(t,i);d.position.set(-2.193,-.369,-5.547),d.rotation.set(0,.516,0),d.scale.set(3.875,3.487,2.986),this.add(d);const m=new Ft(t,ts(50));m.position.set(-16.116,14.37,8.208),m.scale.set(.1,2.428,2.739),this.add(m);const f=new Ft(t,ts(50));f.position.set(-16.109,18.021,-8.207),f.scale.set(.1,2.425,2.751),this.add(f);const g=new Ft(t,ts(17));g.position.set(14.904,12.198,-1.832),g.scale.set(.15,4.265,6.331),this.add(g);const _=new Ft(t,ts(43));_.position.set(-.462,8.89,14.52),_.scale.set(4.38,5.441,.088),this.add(_);const v=new Ft(t,ts(20));v.position.set(3.235,11.486,-12.541),v.scale.set(2.5,2,.1),this.add(v);const p=new Ft(t,ts(100));p.position.set(0,20,0),p.scale.set(1,.1,1),this.add(p)}dispose(){const t=new Set;this.traverse(e=>{e.isMesh&&(t.add(e.geometry),t.add(e.material))});for(const e of t)e.dispose()}}function ts(n){const t=new _n;return t.color.setScalar(n),t}const Ue={x0:-45,x1:45,z0:-28,z1:28},qn=-15;let Gi=[];const ei={x0:-9.5,x1:43.8},th={A:-24,B:-18,C:-12,D:-6},eh=-24,es=2.7,nh=va*es,ih=n=>.1+(n-1)*1.5,mb={1:20,2:30,3:40},Fl={genel:{pos:[4,78,74],target:[0,0,0]},depo:{pos:[-12,20,10],target:[-26,2,-15]},uretim:{pos:[20,18,6],target:[19,1,-15]},kalite:{pos:[6,14,38],target:[1,1,16]},sevkiyat:{pos:[46,20,50],target:[30,1,22]}},gb={};function St(n,t=.6,e=.1,i={}){const a=n+t+e+JSON.stringify(i);return gb[a]||=new yn({color:n,roughness:t,metalness:e,...i})}const ui=(n,t)=>new yn({color:n,transparent:!0,opacity:t,roughness:.05,metalness:.2,depthWrite:!1});function st(n,t,e,i,a=0,s=0,r=0,o){const c=new Ft(new dn(n,t,e),i);return c.position.set(a,s,r),c.castShadow=c.receiveShadow=!0,o?.add(c),c}function Ne(n,t,e,i,a=0,s=0,r=0,o,c=20){const u=new Ft(new xs(n,t,e,c),i);return u.position.set(a,s,r),u.castShadow=u.receiveShadow=!0,o?.add(u),u}function ha(n,t,e,i,a,s){const r=document.createElement("div");r.className=t,r.innerHTML=n;const o=new hb(r);return o.position.set(i,a,s),e.add(o),o}function vb(){const n=document.createElement("canvas");n.width=n.height=128;const t=n.getContext("2d");t.fillStyle="#ffffff",t.fillRect(0,0,128,128),t.fillStyle="rgba(0,0,0,0.12)",t.fillRect(56,0,16,128),t.strokeStyle="rgba(0,0,0,0.35)",t.lineWidth=4,t.strokeRect(2,2,124,124),t.strokeStyle="rgba(0,0,0,0.15)",t.lineWidth=2,t.beginPath(),t.moveTo(0,64),t.lineTo(128,64),t.stroke();const e=new iu(n);return e.colorSpace=Pn,e}function _b(n,{onSelect:t,onHover:e}){const i=new wy({antialias:!0});i.setPixelRatio(Math.min(devicePixelRatio,2)),i.shadowMap.enabled=!0,i.shadowMap.type=kh,i.toneMapping=Ch,i.toneMappingExposure=1.05,n.appendChild(i.domElement);const a=new fb;a.domElement.className="label-layer",n.appendChild(a.domElement);const s=new rf;s.background=new le("#eef0f3"),s.fog=new nu("#eef0f3",150,320);const r=new Dc(i);s.environment=r.fromScene(new pb,.04).texture,s.environmentIntensity=.35;const o=new zn(42,1,.5,700);o.position.set(...Fl.genel.pos);const c=new Qy(o,i.domElement);c.target.set(...Fl.genel.target),c.enableDamping=!0,c.dampingFactor=.08,c.maxPolarAngle=Math.PI/2.08,c.minDistance=4,c.maxDistance=200,s.add(new Vy("#ffffff","#9aa3ae",1.5));const u=new jy("#fff4e0",2.2);u.position.set(35,70,40),u.castShadow=!0,u.shadow.mapSize.set(4096,4096),Object.assign(u.shadow.camera,{left:-70,right:70,top:60,bottom:-60,near:10,far:200}),u.shadow.bias=-4e-4,u.shadow.normalBias=.03,s.add(u);let l,d=null,m="stock",f=new Set;const g=new le("#ef4444"),_=new le("#000000"),v=[],p=(y,x)=>{y.userData.pick=x,v.push(y)},T=new Ft(new Ta(600,600),St("#e3e6ea",.95,0));T.rotation.x=-Math.PI/2,T.position.y=-.02,T.receiveShadow=!0,s.add(T);const M=new Ft(new Ta(44,60),St("#c3c8cf",.9,0));M.rotation.x=-Math.PI/2,M.position.set(28,-.01,58),M.receiveShadow=!0,s.add(M);for(const y of[15,25,35,45])st(.15,.01,22,St("#ffffff",.8),y,0,40,s).receiveShadow=!0;const b={F1:[[-28,qn],[-11.2,qn]],F2:[[41.5,-8.6],[41.5,-2],[30,-2],[30,15.2]],F3:[[-38,3],[-43,2],[-34,2],[-34,-9],[-21,-9]]},U=new Ft(new Ta(90,56),new yn({map:yb(b),roughness:.75,metalness:.05}));U.rotation.x=-Math.PI/2,U.receiveShadow=!0,s.add(U);const R=bb(s),L=h.config.bolumler||{},D=[["depo",L.depo||"DEPO",-24,-27],["depo",L.kabul||"MAL KABUL",-38,9],["uretim",L.uretim||"ÜRETİM HATTI",18,-27],["kalite",L.kalite||"KALİTE LAB",1,24.5],["sevkiyat",L.sevkiyat||"SEVKİYAT",30,6]].map(([y,x,P,N])=>{const O=ha(`<span>${x}</span>`,"zone-label",s,P,.2,N);return O.element.addEventListener("click",()=>Ie(y)),O}),k={},E=vb();w();function w(){const y=new dn(.1,6.3,.1),x=new dn(es,.12,.07),P=new dn(.05,.05,1.1),N=new dn(1.2,.14,1),O=Ys.length*(va+1)*2,I=Ys.length*va*(Gl+1)*2,Z=Ys.length*(va+1)*6,K=new Pl(y,St("#2f63b5",.5,.4),O),X=new Pl(x,St("#ea7a23",.5,.3),I),ct=new Pl(P,St("#2f63b5",.5,.4),Z),Ct=St("#9b7651",.9,0);[K,X,ct].forEach(ge=>{ge.castShadow=ge.receiveShadow=!0,s.add(ge)});const Bt=new fe;let ke=0,ne=0,Rt=0;Ys.forEach(ge=>{const se=th[ge],nn=eh-nh/2;for(let ln=0;ln<=va;ln++){const be=nn+ln*es;for(const qe of[-.55,.55])K.setMatrixAt(ke++,Bt.makeTranslation(be,3.15,se+qe));for(let qe=0;qe<6;qe++)ct.setMatrixAt(Rt++,Bt.makeTranslation(be,.5+qe*1.05,se))}for(let ln=0;ln<va;ln++)for(let be=1;be<=Gl+1;be++)for(const qe of[-.55,.55])X.setMatrixAt(ne++,Bt.makeTranslation(nn+(ln+.5)*es,ih(be),se+qe));ha(`RAF ${ge}`,"rack-label",s,nn-.9,6.7,se)}),Object.values(h.cells).forEach(ge=>{const se=th[ge.rack],nn=eh-nh/2+(ge.bay-.5)*es,ln=ih(ge.level)+.06,be=new ve;be.position.set(nn,ln,se),s.add(be);const qe=new Ft(new dn(es-.1,1.4,1.15),new _n);qe.position.y=.7,qe.visible=!1,qe.userData.hit=!0,be.add(qe),p(be,{type:"cell",id:ge.id});const xe=[],On=[],Ii=new yn({color:"#4cb87a",map:E,roughness:.8,metalness:.05});for(const gn of[-.66,.66]){const An=new Ft(N,Ct);An.position.set(gn,.07,0),An.castShadow=An.receiveShadow=!0,be.add(An),On.push(An),xe.push(st(1.1,1,.95,Ii,gn,0,0,be))}k[ge.id]={group:be,loads:xe,pallets:On,material:Ii,hit:qe},V(ge)}),[K,X,ct].forEach(ge=>ge.instanceMatrix.needsUpdate=!0)}function z(y){return y<.2?"#e05252":y<.5?"#e8a33d":"#4cb87a"}function V(y){d||j(y,y.qty)}function j(y,x){const P=k[y.id];if(!P)return;if(P.pallets.forEach(K=>K.visible=!!y.material),!y.material){P.loads.forEach(K=>K.visible=!1);return}const N=Math.min(1,x/y.cap),O=Math.max(.001,1.1*N);P.loads.forEach(K=>{K.visible=x>.01,K.scale.y=O,K.position.y=.14+O/2});const I=h.materials[y.material],Z=I.idleDays>=us&&!["Mamul","Yedek Parça"].includes(I.cat);P.material.color.set(Z?"#9aa3ad":I.cat==="Yedek Parça"?x>0?"#a78bfa":"#e05252":m==="stock"?z(N):Hf[I.cat])}const Q={};ut();const Y=Object.keys(h.machines);Gi=Y.map((y,x)=>Y.length===1?18:-4+45.5*x/(Y.length-1)),Object.values(h.machines).forEach((y,x)=>Dt(y,Gi[x]));function ut(){const y=ei.x1-ei.x0,x=(ei.x0+ei.x1)/2,P=document.createElement("canvas");P.width=64,P.height=16;const N=P.getContext("2d");N.fillStyle="#2a313b",N.fillRect(0,0,64,16),N.fillStyle="#3a434f",N.fillRect(0,0,8,16),l=new iu(P),l.wrapS=xo,l.repeat.set(y/.5,1),st(y,.1,.9,new yn({map:l,roughness:.7}),x,.8,qn,s);for(const O of[-.5,.5])st(y,.14,.06,St("#9aa5b1",.35,.7),x,.88,qn+O,s);for(let O=ei.x0+.5;O<ei.x1;O+=2.4)for(const I of[-.42,.42])st(.08,.76,.08,St("#5b6472",.5,.5),O,.38,qn+I,s)}function B(y,x,P,N){Ne(.03,.03,.6,St("#3b4250",.4,.6),x,P+.3,N,y,8);const O={};return["fault","idle","running","maintenance"].forEach((I,Z)=>{const K=$n[I].color,X=new yn({color:K,emissive:K,emissiveIntensity:.05,roughness:.3,transparent:!0,opacity:.95});O[I]=Ne(.1,.1,.15,X,x,P+.65+(3-Z)*.16,N,y,14)}),O}function ft(y,x,P,N="#f97316"){const O=new ve;O.position.set(x,0,P);const I=new Ft(new ou(.22,.75,4,10),St(N,.7));I.position.y=.95,I.castShadow=!0;const Z=st(.34,.6,.22,St("#1e293b",.8),0,.3,0,O),K=new Ft(new Ai(.15,14,10),St("#d9a77f",.7));K.position.y=1.55;const X=new Ft(new Ai(.17,14,8,0,Math.PI*2,0,Math.PI/2),St("#f8fafc",.4));return X.position.y=1.6,O.add(I,K,X,Z),y.add(O),O}function Et(y,x){const P=St("#dfe4ea",.45,.2),N=St("#2b313b",.6,.3),O=St("#9aa5b1",.35,.7),I={};let Z=2.6,K;switch(x){case"laser":{st(4.4,.9,2.6,P,0,.45,0,y),st(4,.05,2.2,O,0,.92,0,y),st(4.4,1.3,2.6,ui("#ff7a1a",.22),0,1.55,0,y).castShadow=!1;for(const[X,ct]of[[-2.15,-1.25],[2.15,-1.25],[-2.15,1.25],[2.15,1.25]])st(.1,1.3,.1,N,X,1.55,ct,y);st(4.4,.12,2.6,N,0,2.25,0,y),I.gantry=new ve,I.gantry.position.y=1.55,st(.3,.3,2.4,St("#e2e8f0",.4,.3),0,0,0,I.gantry),I.head=st(.22,.45,.22,N,0,-.2,0,I.gantry),I.spark=new Ft(new Ai(.07,10,8),new _n({color:"#ffb36b"})),I.spark.position.y=-.48,I.head.add(I.spark),y.add(I.gantry),st(.8,1.9,.6,St("#374151",.5,.3),1.6,.95,-1.75,y),st(.5,.3,.02,St("#38bdf8",.3,0,{emissive:"#38bdf8",emissiveIntensity:.8}),1.6,1.45,-1.44,y),K=B(y,2.1,2.3,-1.2),Z=3.2;break}case"press":{const X=St("#2d5da1",.45,.35);st(4.2,.75,.7,X,0,.375,-.6,y);for(const Ct of[-2.05,2.05])st(.45,3.3,1.6,X,Ct,1.65,-.4,y);st(4.6,.7,1.3,X,0,3.25,-.4,y),I.ram=st(3.9,.75,.5,St("#e2b100",.45,.3),0,2.4,-.1,y);for(const Ct of[-1.3,1.3])Ne(.18,.18,.7,O,Ct,3.95,-.4,y);for(const Ct of[-2.1,2.1])st(.06,1.6,.06,St("#facc15",.5),Ct,1.6,.7,y);const ct=new ve;ct.position.set(2.6,0,1),st(.06,1.3,.06,N,0,.65,0,ct),st(.5,.4,.12,N,0,1.45,0,ct),st(.36,.25,.01,St("#38bdf8",.3,0,{emissive:"#38bdf8",emissiveIntensity:.8}),0,1.47,.07,ct),y.add(ct),K=B(y,2.3,3.6,-.9),Z=4.4;break}case"cnc":{st(3.4,.9,2.2,P,0,.45,0,y),st(3.4,.5,2.2,P,0,2.15,0,y),st(3.42,.22,2.22,St("#1e3a8a",.4,.3),0,2.31,0,y);for(const Bt of[-1.25,1.25])st(.9,1,2.2,P,Bt,1.4,0,y);st(1.6,1,.1,N,0,1.4,-1.05,y),st(1.6,1,.04,ui("#93c5fd",.18),0,1.4,1.09,y).castShadow=!1,I.chuck=new ve,I.chuck.position.set(-.5,1.45,0);const X=Ne(.32,.32,.3,O,0,0,0,I.chuck,6);X.rotation.z=Math.PI/2,y.add(I.chuck);const ct=Ne(.08,.08,.9,St("#cbd5e1",.2,.9),.1,1.45,0,y);ct.rotation.z=Math.PI/2;const Ct=st(.6,.9,.15,N,1.95,1.5,.9,y);Ct.rotation.y=-.4,st(.45,.32,.01,St("#38bdf8",.3,0,{emissive:"#38bdf8",emissiveIntensity:.8}),0,.15,.08,Ct),st(.8,.6,1.2,St("#475569",.6,.3),-2.1,.3,-.3,y),K=B(y,1.4,2.42,-.9),Z=3.3;break}case"robot":{const X=St("#f07c1e",.4,.3),ct=new yn({color:"#94a3b8",transparent:!0,opacity:.18,depthWrite:!1,side:si}),Ct=St("#facc15",.5,.2);for(const[ke,ne,Rt,ge]of[[0,-2.3,4.8,.03],[-2.4,-.9,.03,2.8],[2.4,-.9,.03,2.8]])st(Rt,2,ge,ct,ke,1,ne,y).castShadow=!1;for(const[ke,ne]of[[-2.4,-2.3],[2.4,-2.3],[-2.4,.5],[2.4,.5]])st(.08,2.1,.08,Ct,ke,1.05,ne,y);Ne(.5,.55,.45,N,0,.225,-1.4,y),I.turret=new ve,I.turret.position.set(0,.45,-1.4),y.add(I.turret),Ne(.4,.45,.35,X,0,.18,0,I.turret),I.shoulder=new ve,I.shoulder.position.y=.5,I.turret.add(I.shoulder),st(.36,1.3,.36,X,0,.65,0,I.shoulder),I.elbow=new ve,I.elbow.position.y=1.3,I.shoulder.add(I.elbow),Ne(.22,.22,.45,N,0,0,0,I.elbow).rotation.z=Math.PI/2,st(.28,.28,1.25,X,0,0,.6,I.elbow);const Bt=Ne(.05,.08,.45,St("#334155",.4,.6),0,-.2,1.25,I.elbow,10);Bt.rotation.x=.4,I.spark=new Ft(new Ai(.09,10,8),new _n({color:"#bfe9ff"})),I.spark.position.set(0,-.45,1.35),I.elbow.add(I.spark),st(.9,1.5,.6,St("#374151",.5,.3),1.6,.75,-1.8,y),K=B(y,2.4,2.1,-2.3),Z=3.4;break}case"paint":{const X=St("#cfd6df",.55,.15);st(4.6,3.2,.15,X,0,1.6,-1.6,y);for(const ct of[-2.3,2.3])st(.15,3.2,1.2,X,ct,1.6,-1,y),st(.15,2,1.4,X,ct,2.2,.85,y);st(4.75,.15,3.3,X,0,3.25,0,y),st(4.6,3,.04,ui("#bae6fd",.15),0,1.6,1.6,y).castShadow=!1,I.mist=new Ft(new dn(4.3,2.9,3),new _n({color:"#7c8db0",transparent:!0,opacity:0,depthWrite:!1})),I.mist.position.y=1.6,y.add(I.mist),Ne(.4,.4,2,O,-1.3,4.3,-.6,y),st(2.2,.6,.6,O,-.4,5.1,-.6,y),st(1.2,2.2,.9,St("#64748b",.5,.3),1.5,1.1,-2.3,y),K=B(y,2.3,3.35,1.5),Z=5.6;break}case"assembly":{const X=St("#8b6b4a",.8,0);for(const ct of[-1.3,1.3]){st(3.6,.08,1,X,0,.9,ct,y);for(const[Bt,ke]of[[-1.7,-.4],[1.7,-.4],[-1.7,.4],[1.7,.4]])st(.06,.88,.06,N,Bt,.45,ct+ke,y);["#ef4444","#3b82f6","#22c55e"].forEach((Bt,ke)=>st(.35,.18,.3,St(Bt,.6),-1.2+ke*.45,1.03,ct+(ct>0?.25:-.25),y));const Ct=st(.6,.38,.04,N,1.2,1.35,ct+(ct>0?.35:-.35),y);st(.54,.32,.01,St("#22d3ee",.3,0,{emissive:"#22d3ee",emissiveIntensity:.6}),0,0,ct>0?-.03:.03,Ct)}I.workers=[ft(y,-.4,2.3,"#f97316"),ft(y,.6,-2.3,"#eab308")],I.workers[0].rotation.y=Math.PI,st(3.6,1.8,.08,St("#64748b",.7,.2),0,1.6,-3.1,y),K=B(y,1.9,1.8,-1.9),Z=3;break}case"pack":{const X=St("#0f766e",.45,.25);st(3.4,.9,2.2,P,0,.45,0,y),st(3.4,1.2,2.2,ui("#99f6e4",.18),0,1.5,0,y).castShadow=!1,st(3.5,.3,2.3,X,0,2.25,0,y),I.turntable=new ve,I.turntable.position.set(0,0,3),y.add(I.turntable),Ne(1.15,1.15,.15,N,0,.075,0,I.turntable,32),st(1.2,.14,1,St("#9b7651",.9),0,.22,0,I.turntable),st(1.1,1,.95,new yn({color:"#c49a6c",map:E,roughness:.8}),0,.8,0,I.turntable),st(.25,2.4,.25,X,1.6,1.2,3,y),I.film=Ne(.12,.12,.5,St("#e2e8f0",.2,0),1.35,.6,3,y,12),K=B(y,1.5,2.4,-.9),Z=3.2;break}case"tank":{const X=St("#d6dce3",.25,.85);Ne(1.4,1.4,2.6,X,0,1.6,-.6,y,32);const ct=new Ft(new Ai(1.4,32,12,0,Math.PI*2,0,Math.PI/2),X);ct.position.set(0,2.9,-.6),ct.castShadow=!0,y.add(ct);for(const[Ct,Bt]of[[-1,-1.6],[1,-1.6],[-1,.4],[1,.4]])st(.12,.5,.12,O,Ct,.25,Bt,y);I.mixer=new ve,I.mixer.position.set(0,4.3,-.6),Ne(.35,.35,.6,N,0,0,0,I.mixer,16),st(.9,.08,.08,O,0,.35,0,I.mixer),y.add(I.mixer),Ne(.12,.12,3,O,1.6,1.5,-.6,y,10),K=B(y,1.6,3,.6),Z=4.8;break}case"tunnel":{const X=St("#cfd6de",.3,.7);st(4.6,1.6,2,X,0,1.4,0,y),st(4.6,.6,.06,ui("#fde68a",.3),0,1.4,1.03,y).castShadow=!1;for(const ct of[-1.6,0,1.6])Ne(.18,.18,1,O,ct,2.7,-.3,y,12);for(const[ct,Ct]of[[-2.1,-.8],[2.1,-.8],[-2.1,.8],[2.1,.8]])st(.1,.6,.1,O,ct,.3,Ct,y);I.steam=new Ft(new Ai(.5,12,10),new _n({color:"#ffffff",transparent:!0,opacity:0,depthWrite:!1})),I.steam.position.set(0,3.3,-.3),y.add(I.steam),K=B(y,2.2,2.2,-.9),Z=3.6;break}case"carousel":{const X=St("#dfe4ea",.3,.6);st(2.6,.9,2.6,X,0,.45,0,y),I.carousel=new ve,I.carousel.position.set(0,.95,0),Ne(1.1,1.1,.12,O,0,0,0,I.carousel,32);for(let ct=0;ct<10;ct++){const Ct=ct/10*Math.PI*2;Ne(.12,.12,.35,ui("#fca5a5",.6),Math.cos(Ct)*.9,.22,Math.sin(Ct)*.9,I.carousel,10)}y.add(I.carousel),Ne(.15,.15,1.6,O,0,1.9,0,y,12),st(1.6,.5,1.6,X,0,2.8,0,y),st(2.6,1.2,2.6,ui("#bae6fd",.12),0,1.6,0,y).castShadow=!1,K=B(y,1.3,3,-1.3),Z=3.6;break}default:st(3,1.8,2,St("#cbd5e1",.5,.3),0,.9,0,y),K=B(y,1.3,1.8,-.9),Z=2.6}return{parts:I,light:K,height:Z}}function Dt(y,x){const P=new ve;P.position.set(x,0,qn),s.add(P);const N=new _n({color:$n[y.status].color,transparent:!0,opacity:.75,depthWrite:!1}),O=new Ft(new To(2.75,3,64),N);O.rotation.x=-Math.PI/2,O.position.y=.02,P.add(O);const I=new _n({color:$n[y.status].color,transparent:!0,opacity:.16,depthWrite:!1,side:si,blending:Xl}),Z=new Ft(new xs(2.7,2.7,14,40,1,!0),I);Z.position.y=7,Z.visible=!1,Z.userData.noBox=!0,P.add(Z);const{parts:K,light:X,height:ct}=Et(P,y.type),Ct=ha("","m-label",P,0,ct+.6,0);Ct.element.addEventListener("click",Bt=>{Bt.stopPropagation(),mt({type:"machine",id:y.id},!0)}),p(P,{type:"machine",id:y.id}),Q[y.id]={group:P,parts:K,light:X,ringMat:N,beam:Z,beamMat:I,lbl:Ct,act:y.status==="running"?1:0,height:ct},Ht(y)}function Ht(y,x={}){const P=Q[y.id];if(!P||d)return;const N=y.status==="running"&&x.risk>=.5,O=N?"#7b68ee":$n[y.status].color;P.risky=N,P.ringMat.color.set(O),P.beamMat.color.set(O),Object.entries(P.light).forEach(([Z,K])=>K.material.emissiveIntensity=Z===y.status?3:.04),P.lbl.visible=y.status!=="running"||N;const I=y.status==="fault"?`Arıza: ${y.stopReason}`:y.status==="idle"?y.stopReason||"Duruyor":y.status==="maintenance"?`Bakımda · ${y.maintenanceLeft} dk`:N?x.note||"Sensör uyarısı":"";P.lbl.element.innerHTML=`<i style="background:${O}"></i><b>${y.name}</b><em>${I}</em>`,P.lbl.element.classList.toggle("fault",y.status==="fault"),P.lbl.element.classList.toggle("risk",N)}const Zt=[],et=h.config.urun_renkleri||{},dt={raw:St(et.ham||"#aab4c0",.35,.75),painted:St(et.ara||"#3a4148",.5,.3),boxed:new yn({color:"#c49a6c",map:E,roughness:.8})},Pt=new dn(.7,.32,.55);let vt=0;for(let y=ei.x1-1.5;y>ei.x0+.5;y-=2.9){const x=new Ft(Pt,dt.raw);x.castShadow=!0,s.add(x),Zt.push({x:y,mesh:x})}function Nt(y){const P=Object.values(h.machines);if(h.line.setupLeft>0)return;const N=Z=>Z.status!=="running"&&_h(Z.id),O={status:N(P[0])?"idle":"running"};if(vt-=y,O.status==="running"&&vt<=0&&!Zt.some(Z=>Z.x<ei.x0+1.4)){const Z=new Ft(Pt,dt.raw);Z.castShadow=!0,s.add(Z),Zt.push({x:ei.x0+.3,mesh:Z}),vt=2.2}Zt.sort((Z,K)=>K.x-Z.x);let I=1/0;for(let Z=0;Z<Zt.length;Z++){const K=Zt[Z];let X=K.x+1.3*y;P.forEach((ke,ne)=>{if(!N(ke))return;const Rt=Gi[ne]-2.3,ge=Gi[ne]+2.3;K.x<ge&&X>Rt&&(X=K.x<=Rt?Math.min(X,Rt):K.x)}),X=Math.min(X,I-1),K.x=Math.max(K.x,X),I=K.x;const ct=Gi.length,Ct=K.x>Gi[ct-1]?"boxed":K.x>Gi[Math.max(0,ct-3)]+1.5?"painted":"raw";K.mesh.material=dt[Ct];const Bt=Ct==="boxed"?1.25:1;K.mesh.scale.set(Bt,Ct==="boxed"?1.8:1,Bt),K.mesh.position.set(K.x,.85+.16*K.mesh.scale.y,qn)}for(let Z=Zt.length-1;Z>=0;Z--)Zt[Z].x>ei.x1-.4&&(s.remove(Zt[Z].mesh),Zt.splice(Z,1))}function Gt(y="#f2b705"){const x=new ve,P=St(y,.45,.2),N=St("#1f2937",.6,.3);st(1.15,.7,1.9,P,0,.6,-.1,x),st(1.1,.6,.5,N,0,.75,-.95,x);for(const[K,X]of[[-.5,.55],[.5,.55],[-.5,-.7],[.5,-.7]]){const ct=Ne(.27,.27,.22,N,K,.27,X,x,14);ct.rotation.z=Math.PI/2}for(const[K,X]of[[-.5,.45],[.5,.45],[-.5,-.65],[.5,-.65]])st(.06,1.2,.06,N,K,1.55,X,x);st(1.15,.06,1.2,N,0,2.15,-.1,x),st(.4,.1,.4,N,0,1.05,-.4,x);for(const K of[-.42,.42])st(.08,2.3,.1,N,K,1.15,.95,x);const O=new ve;O.position.set(0,.15,1);for(const K of[-.3,.3])st(.12,.05,1.1,St("#475569",.4,.7),K,0,.55,O);const I=new ve;st(1.2,.14,1,St("#9b7651",.9),0,.1,.55,I),st(1.1,.8,.95,new yn({color:"#c49a6c",map:E,roughness:.8}),0,.57,.55,I),O.add(I),x.add(O);const Z=new Ft(new Ai(.08,8,6),new _n({color:"#fb923c"}));return Z.position.set(0,2.25,-.4),x.add(Z),x.userData={forks:O,load:I,beacon:Z},x}class jt{constructor(x,P){this.obj=x,this.obj.position.set(P[0],0,P[1]),this.queue=[],this.speed=3.2,this.wait=0,s.add(x)}push(...x){this.queue.push(...x)}update(x){if(!this.queue.length){this.idle?.();return}const P=this.queue[0];if(P.fn){P.fn(),this.queue.shift();return}if(P.wait!==void 0){P.wait-=x,P.wait<=0&&this.queue.shift();return}const N=this.obj.position,O=P.to[0]-N.x,I=P.to[1]-N.z,Z=Math.hypot(O,I),K=this.speed*x;if(Z<=K)N.x=P.to[0],N.z=P.to[1],this.queue.shift();else{N.x+=O/Z*K,N.z+=I/Z*K;let ct=Math.atan2(O,I)+(P.reverse?Math.PI:0)-this.obj.rotation.y;ct=Math.atan2(Math.sin(ct),Math.cos(ct)),this.obj.rotation.y+=ct*Math.min(1,x*6)}}}const we=(y,x)=>{const P=Gt(x);return P.name=y,P},Qt=(y,x)=>()=>{y.obj.userData.load.visible=x},Ae=(y,x)=>()=>{y.obj.userData.forks.position.y=x},H=new jt(we("FL-01"),b.F1[0]);H.idle=()=>H.push({fn:Ae(H,.15)},{fn:Qt(H,!0)},{to:b.F1[1]},{wait:1.2},{fn:Qt(H,!1)},{to:b.F1[0],reverse:!1},{fn:Ae(H,1.7)},{wait:1.5});const Ze=new jt(we("FL-02"),b.F2[0]);Ze.idle=()=>{const y=b.F2;Ze.push({fn:Qt(Ze,!0)},{to:y[1]},{to:y[2]},{to:y[3]},{wait:1.2},{fn:Qt(Ze,!1)},{to:y[2]},{to:y[1]},{to:y[0]},{wait:2})};const Wt=new jt(we("FL-03","#38bdf8"),b.F3[0]);Wt.obj.userData.load.visible=!1,Wt.obj.rotation.y=-Math.PI/2;const ae=[H,Ze,Wt],$t=S("#7c3aed");$t.rotation.y=-Math.PI/2,$t.position.set(-45.6,0,2),$t.visible=!1,s.add($t);let _e=0;function It(y){_e++,$t.visible=!0;const x=b.F3;Wt.push({to:x[1]},{wait:1},{fn:Qt(Wt,!0)},{to:x[2]},{to:x[3]},{to:x[4]},{fn:Ae(Wt,1.7)},{wait:1.2},{fn:()=>{Qt(Wt,!1)(),Ae(Wt,.15)(),kt.receive(y.id)}},{to:x[3]},{to:x[2]},{to:x[0]},{fn:()=>{--_e<=0&&($t.visible=!1)}})}const C=[[[-8,3],[12,3]],[[12,-6],[12,6],[24,6]],[[-31,-21],[-17,-21]]].map((y,x)=>{const P=new jt(ft(new ve,0,0,["#22c55e","#f97316","#eab308"][x]).parent,y[0]);return P.speed=1.2,P.idle=()=>{y.slice(1).forEach(N=>P.push({to:N})),P.push({wait:2}),[...y].reverse().slice(1).forEach(N=>P.push({to:N})),P.push({wait:2})},P});function S(y){const x=new ve,P=St("#111827",.7,.3);st(2.5,2.8,10,St("#e5e7eb",.5,.2),0,2.45,5.1,x),st(2.52,.35,10,St(y,.5,.2),0,1.4,5.1,x),st(2.2,.35,12.2,P,0,.85,6.3,x),st(2.5,2.5,2.3,St(y,.4,.3),0,2.1,11.5,x),st(2.3,.9,.05,ui("#0f172a",.85),0,2.7,12.66,x);for(const N of[1.4,2.6,11])for(const O of[-1.05,1.05]){const I=Ne(.5,.5,.35,P,O,.5,N,x,16);I.rotation.z=Math.PI/2}return x}const W={};[1,2,3].forEach(y=>{const x=mb[y],P=S(["#b91c1c","#1d4ed8","#15803d"][y-1]);P.position.set(x,0,28.4),s.add(P),p(P,{type:"dock",id:y});const N=new yn({color:"#ef4444",emissive:"#ef4444",emissiveIntensity:2});st(.25,.25,.1,N,x+2.4,3.1,27.6,s);const O=new ve;O.position.set(x,0,18),s.add(O),p(O,{type:"dock",id:y});const I=[];for(let K=0;K<14;K++){const X=new ve;X.position.set(K%2?.75:-.75,0,Math.floor(K/2)*1.15),st(1.2,.14,1,St("#9b7651",.9),0,.07,0,X),st(1.1,.95,.95,new yn({color:"#2bb3a3",map:E,roughness:.8}),0,.62,0,X),O.add(X),I.push(X)}const Z=ha("","dock-label",s,x,5.2,27.5);Z.element.addEventListener("click",()=>mt({type:"dock",id:y},!0)),W[y]={truck:P,lampMat:N,stack:I,lbl:Z,state:"docked",z:0,vel:0},it(h.shipments[y])});function it(y){const x=W[y.dock];if(!x)return;const P=y.status==="loading"?Math.round((1-y.progress)*y.qty):0;x.stack.forEach((I,Z)=>I.visible=Z<P);const N=y.status==="ready"?"#22c55e":y.status==="loading"?"#f59e0b":"#64748b";x.lampMat.color.set(N),x.lampMat.emissive.set(N);const O={loading:`%${Math.round(y.progress*100)} yüklendi`,ready:"Sevke hazır",departed:"Yola çıktı",empty:"Boş"}[y.status];x.lbl.element.innerHTML=`<b>Rampa ${y.dock}</b><em>${O}</em>`,x.lbl.element.classList.toggle("ready",y.status==="ready"),x.lbl.visible=y.status==="ready",y.status==="departed"&&x.state==="docked"&&(x.state="leaving",x.vel=0)}function ot(y){const x=W[y.dock];x.truck.children.filter(P=>P.material&&P.position.y>1.3&&P.position.y<1.5).forEach(P=>P.material=St(["#b91c1c","#1d4ed8","#15803d","#7c2d12","#334155"][Math.floor(Math.random()*5)],.5,.2)),x.state="arriving",x.z=45,x.truck.visible=!0}function nt(y){Object.entries(W).forEach(([x,P])=>{P.state==="leaving"?(P.vel=Math.min(9,P.vel+y*2.5),P.z+=P.vel*y,P.z>45&&(P.state="gone",P.truck.visible=!1,cp(Number(x)))):P.state==="arriving"&&(P.z=Math.max(0,P.z-Math.max(1.2,P.z*.9)*y),P.z===0&&(P.state="docked")),P.truck.position.z=28.4+P.z})}const bt=new ve;s.add(bt),(()=>{const y=ui("#7dd3fc",.13),x=St("#94a3b8",.4,.6),P=-6,N=8,O=10,I=24,Z=3;st(N-P,Z,.05,y,(P+N)/2,Z/2,O,bt).castShadow=!1,st(N-P,Z,.05,y,(P+N)/2,Z/2,I,bt).castShadow=!1,st(.05,Z,I-O,y,P,Z/2,(O+I)/2,bt).castShadow=!1,st(.05,Z,I-O,y,N,Z/2,(O+I)/2,bt).castShadow=!1;for(const[K,X]of[[P,O],[N,O],[P,I],[N,I],[1,O],[1,I]])st(.12,Z,.12,x,K,Z/2,X,bt);st(N-P,.1,.1,x,(P+N)/2,Z,O,bt),st(N-P,.1,.1,x,(P+N)/2,Z,I,bt),st(2.4,.9,1.6,St("#334155",.3,.2),-2.5,.45,14,bt);for(const K of[-3.5,-1.5])st(.12,1.2,.12,St("#e2e8f0",.4,.3),K,1.5,14,bt);st(2.2,.18,.2,St("#e2e8f0",.4,.3),-2.5,2.1,14,bt);for(let K=0;K<3;K++){const X=2+K*2;st(1.6,.06,.8,St("#e5e7eb",.5),X,.76,21.5,bt),st(.06,.76,.7,St("#64748b"),X-.75,.38,21.5,bt),st(.06,.76,.7,St("#64748b"),X+.75,.38,21.5,bt);const ct=st(.7,.42,.04,St("#0f172a"),X,1.1,21.8,bt);st(.64,.36,.01,St("#22d3ee",.3,0,{emissive:"#0ea5e9",emissiveIntensity:.9}),0,0,-.03,ct)}ft(bt,3,20.6,"#0ea5e9").rotation.y=0})();const gt=new Ft(new dn(14,3,14),new _n);gt.position.set(1,1.5,17),gt.visible=!1,gt.userData.hit=!0;const Tt=new ve;Tt.add(gt),s.add(Tt),p(Tt,{type:"lab",id:"QC"});const te=new ve;s.add(te);const ht=new lu(.35,.8,16);ht.rotateX(Math.PI);const At=new _n({color:"#38bdf8"});function Ot(y){te.clear(),y.forEach(x=>{const P=k[x],N=new Ft(ht,At),O=P.group.position;N.position.set(O.x,7.2,O.z),N.userData.baseY=7.2,te.add(N);const I=new Ft(new xs(.03,.03,7.2-O.y-1.2),At);I.position.set(O.x,(7.2+O.y+1.2)/2,O.z+.62),te.add(I)})}const Ut=new Xd(new li,"#ffffff");Ut.material.transparent=!0,Ut.material.opacity=.45,Ut.visible=!1;const wt=new Xd(new li,"#38bdf8");wt.visible=!1,s.add(Ut,wt);let ie=null;function Vt(y){return y?y.type==="machine"?Q[y.id].group:y.type==="cell"?k[y.id].hit:y.type==="dock"?W[y.id].truck.visible?W[y.id].truck:null:y.type==="lab"?gt:v.find(x=>x.userData.pick.type===y.type&&x.userData.pick.id===y.id):null}const ye=new li;function F(y){const x=new li;y.updateWorldMatrix(!0,!0);const P=N=>{!N.isMesh||N.userData.noBox||(N.geometry.boundingBox||N.geometry.computeBoundingBox(),x.union(ye.copy(N.geometry.boundingBox).applyMatrix4(N.matrixWorld)))};return y.visible?y.traverseVisible(P):P(y),x}function mt(y,x=!1){ie=y;const P=Vt(y);wt.visible=!!P,P&&(wt.box.copy(F(P)).expandByScalar(.08),x&&pe(wt.box)),t?.(y)}const J=new Ky,at=new yt;function xt(y){const x=i.domElement.getBoundingClientRect();at.set((y.clientX-x.left)/x.width*2-1,-((y.clientY-x.top)/x.height)*2+1),J.setFromCamera(at,o);const P=J.intersectObjects(v,!0);for(const N of P){let O=N.object,I=O.visible||O.userData.hit;for(;O&&!O.userData.pick;)O=O.parent,O&&!O.visible&&(I=!1);if(O&&I&&O.visible)return O.userData.pick}return null}let Mt=null,zt=null;i.domElement.addEventListener("pointermove",y=>{const x=xt(y);if(JSON.stringify(x)!==JSON.stringify(Mt)){Mt=x;const P=Vt(x);Ut.visible=!!P,P&&Ut.box.copy(F(P)).expandByScalar(.05),i.domElement.style.cursor=x?"pointer":"grab",e?.(x,y)}else x&&e?.(x,y)}),i.domElement.addEventListener("pointerdown",y=>zt=[y.clientX,y.clientY]),i.domElement.addEventListener("pointerup",y=>{if(!zt||Math.hypot(y.clientX-zt[0],y.clientY-zt[1])>5)return;const x=xt(y);mt(x,!1)}),i.domElement.addEventListener("dblclick",y=>{const x=xt(y);x&&mt(x,!0)});let ue=null;function Ie(y){let x=typeof y=="string"?Fl[y]:y;if(typeof y=="string"){const P=Math.max(1,1.2/o.aspect),N=new $(...x.target);x={target:x.target,pos:new $(...x.pos).sub(N).multiplyScalar(P).add(N).toArray()}}ue={p0:o.position.clone(),t0:c.target.clone(),p1:new $(...x.pos),t1:new $(...x.target),start:performance.now(),dur:1300}}function pe(y){const x=y.getCenter(new $),P=y.getSize(new $).length(),N=o.position.clone().sub(c.target).normalize();N.y<.35&&(N.y=.35,N.normalize());const O=Math.max(7,P*2.2);Ie({pos:x.clone().addScaledVector(N,O).toArray(),target:x.toArray()})}c.addEventListener("start",()=>ue=null);function Un(y){m=y,Object.values(h.cells).forEach(V),Object.values(Q).forEach(x=>x.beam.visible=y==="status")}const Zn=y=>f=new Set(y);function Ar(y){a.domElement.style.display=y?"":"none"}const Is=new Yy;let Tn=0,aa=0;const Us=()=>{const y=n.clientWidth,x=n.clientHeight;Tn<1?o.clearViewOffset():o.setViewOffset(y+Tn,x,Tn,0,y,x)};function Os(){const y=n.clientWidth,x=n.clientHeight;i.setSize(y,x),a.setSize(y,x),o.aspect=y/x,o.updateProjectionMatrix(),Us()}new ResizeObserver(Os).observe(n),Os(),Ie("genel"),ue.dur=1;function sa(){const y=Math.min(Is.getDelta(),.05),x=Is.elapsedTime;if(ue){const O=Math.min(1,(performance.now()-ue.start)/ue.dur),I=O<.5?4*O*O*O:1-Math.pow(-2*O+2,3)/2;o.position.lerpVectors(ue.p0,ue.p1,I),c.target.lerpVectors(ue.t0,ue.t1,I),O>=1&&(ue=null)}c.update(),Math.abs(aa-Tn)>.5&&(Tn+=(aa-Tn)*Math.min(1,y*6),Us()),R.visible=!1;const P=o.position.distanceTo(c.target)>55;P!==a.domElement.classList.contains("compact")&&a.domElement.classList.toggle("compact",P),l.offset.x-=y*2.6,Object.values(h.machines).forEach(O=>{const I=Q[O.id],Z=O.status==="running";I.act+=((Z?1:0)-I.act)*Math.min(1,y*3);const K=I.act,X=I.parts;I.phase=(I.phase||0)+y*K;const ct=I.phase;if(O.status==="fault"){const Ct=Math.sin(x*10)>0;I.light.fault.material.emissiveIntensity=Ct?4:.1,I.ringMat.opacity=Ct?.95:.25,I.beamMat.opacity=Ct?.3:.08}else I.risky?I.ringMat.opacity=.5+Math.sin(x*4)*.35:(I.ringMat.opacity=.75,I.beamMat.opacity=.16);switch(O.type){case"laser":X.gantry.position.x=Math.sin(ct*1.1)*1.6,X.head.position.z=Math.sin(ct*2.7)*.9,X.spark.visible=K>.5&&Math.random()>.2;break;case"press":X.ram.position.y=2.4-.75*Math.pow(Math.max(0,Math.sin(ct*1.6)),6);break;case"cnc":X.chuck.rotation.x+=y*18*K;break;case"robot":X.turret.rotation.y=Math.sin(ct*.9)*.7,X.shoulder.rotation.x=.25+Math.sin(ct*1.3)*.2,X.elbow.rotation.x=.55+Math.sin(ct*1.7+1)*.25,X.spark.visible=K>.5&&Math.random()>.35,X.spark.scale.setScalar(.6+Math.random()*.9);break;case"paint":X.mist.material.opacity=K*(.12+Math.sin(x*2)*.05);break;case"assembly":X.workers.forEach((Ct,Bt)=>Ct.rotation.z=Math.sin(x*2+Bt)*.05*(.3+K));break;case"tank":X.mixer.rotation.y+=y*3*K;break;case"tunnel":X.steam.material.opacity=K*(.15+Math.sin(x*3)*.1),X.steam.position.y=3.3+x*.6%1*.8;break;case"carousel":X.carousel.rotation.y+=y*2.2*K;break;case"pack":X.turntable.rotation.y+=y*1.6*K,X.film.position.y=.6+(Math.sin(ct*.8)*.5+.5)*1.1;break}});const N=.25+Math.sin(x*4)*.25;if(Object.values(h.cells).forEach(O=>{const I=k[O.id];if(!O.material)return;const Z=f.has(O.material);I.material.emissive.copy(Z?g:_),I.material.emissiveIntensity=Z?N:0}),te.children.forEach(O=>{O.userData.baseY&&(O.position.y=O.userData.baseY+Math.sin(x*4)*.25)}),Nt(y),ae.forEach(O=>O.update(y)),C.forEach(O=>{O.update(y),O.obj.position.y=Math.abs(Math.sin(x*8))*.04}),ae.forEach(O=>O.obj.userData.beacon.visible=Math.sin(x*8)>0),nt(y),ie?.type==="dock"){const O=Vt(ie);O&&wt.box.copy(F(O)).expandByScalar(.08)}i.render(s,o),a.render(s,o),requestAnimationFrame(sa)}sa();const kr=new yn({color:"#7b68ee",transparent:!0,opacity:.38,depthWrite:!1,emissive:"#7b68ee",emissiveIntensity:.5});let en=null;function Ns(){en&&(en.traverse(y=>y.element?.remove()),s.remove(en),en=null)}function Rr(y,x){Ns();const P=Object.keys(h.machines).indexOf(y.istasyon),N=Gi[P]??18;en=new ve,en.position.set(N,0,qn+6.8),s.add(en),Et(en,y.tip),en.traverse(Z=>{Z.isMesh&&(Z.material=kr,Z.castShadow=!1)});const O=new Ft(new To(2.6,2.9,48),new _n({color:"#7b68ee",transparent:!0,opacity:.8}));O.rotation.x=-Math.PI/2,O.position.y=.03,en.add(O);const I=new Ft(new dn(.12,.02,3.4),new _n({color:"#7b68ee"}));I.position.set(0,.03,-3.7),en.add(I),ha(x,"m-label ghost",en,0,4.6,0),Ie({pos:[N+10,13,qn+22],target:[N,1,qn+3]})}const Ia={};function Wo(y={}){Object.entries(Q).forEach(([x,P])=>{Ia[x]||(Ia[x]=ha("","neck-label",P.group,0,P.height+1.7,0)),Ia[x].visible=!!y[x],Ia[x].element.innerHTML=y[x]||""})}const $i={};function A(y={},x){Object.entries(Q).forEach(([P,N])=>{$i[P]||($i[P]=ha("","flow-tag",N.group,0,N.height+2.9,0),$i[P].element.addEventListener("click",Z=>{Z.stopPropagation();const K=$i[P].element.dataset.serial;K&&$i[P].onClick?.(K)}));const O=y[P],I=$i[P];I.visible=!!O,I.onClick=x,I.element.dataset.serial=O?.serial||"",I.element.classList.toggle("tracked",!!O?.tracked),I.element.classList.toggle("wait",!!O?.wait),I.element.innerHTML!==(O?.html||"")&&(I.element.innerHTML=O?.html||"")})}function G(y){d=y,Object.values(h.cells).forEach(x=>{if(!x.material)return j(x,0);const P=on(x.material),N=Math.max(0,y.stock[x.material]??P),O=P>0?x.qty*N/P:N/h.materials[x.material].cellIds.length;j(x,Math.min(x.cap,O))}),Object.values(h.machines).forEach(x=>{const P=Q[x.id],N=y.machines[x.id];!P||!N||(P.ringMat.color.set(N.color),P.lbl.visible=N.color!=="#22c55e",P.lbl.element.innerHTML=`<i style="background:${N.color}"></i><b>${x.name}</b><em>${N.text}</em>`,P.lbl.element.classList.remove("fault","risk"))})}function q(){d&&(d=null,Object.values(h.cells).forEach(V),Object.values(h.machines).forEach(y=>Ht(y)))}return{showGhost:Rr,clearGhost:Ns,setBottlenecks:Wo,setFlowTags:A,showSnapshot:G,focusMachine:y=>{const x=Q[y]?.group;x&&Ie({pos:[x.position.x+9,14,qn+20],target:[x.position.x,1,qn+2]})},clearSnapshot:q,setRightInset:y=>aa=y,flyTo:Ie,select:mt,setMode:Un,setLabels:Ar,setCritical:Zn,highlightCells:Ot,clearHighlight:()=>te.clear(),updateMachine:Ht,updateCell:V,updateShipment:it,newTruckArrives:ot,purchaseDelivery:It,zoneLabels:D}}function yb(n){const e=Math.round(1274.3111111111111),i=document.createElement("canvas");i.width=2048,i.height=e;const a=i.getContext("2d"),s=2048/90,r=e/56,o=d=>(d+45)*s,c=d=>(d+28)*r;a.fillStyle="#b9bec6",a.fillRect(0,0,2048,e);for(let d=0;d<14e3;d++)a.fillStyle=`rgba(${Math.random()>.5?"255,255,255":"0,0,0"},${Math.random()*.035})`,a.fillRect(Math.random()*2048,Math.random()*e,3,3);a.strokeStyle="rgba(0,0,0,0.22)",a.lineWidth=1.5;for(let d=-45;d<=45;d+=6)a.beginPath(),a.moveTo(o(d),0),a.lineTo(o(d),e),a.stroke();for(let d=-28;d<=28;d+=6)a.beginPath(),a.moveTo(0,c(d)),a.lineTo(2048,c(d)),a.stroke();const u=(d,m,f,g,_)=>{a.fillStyle=_,a.fillRect(o(d),c(m),(f-d)*s,(g-m)*r),a.strokeStyle="#facc15",a.lineWidth=.14*s,a.strokeRect(o(d),c(m),(f-d)*s,(g-m)*r)};u(-44,-27,-13,-2,"rgba(59,130,246,0.10)"),u(-44,0,-28,10,"rgba(168,85,247,0.10)"),u(-10,-27,44,-5,"rgba(34,197,94,0.07)"),u(-6,10,8,24,"rgba(14,165,233,0.12)"),u(14,6,44,27,"rgba(249,115,22,0.08)"),a.strokeStyle="rgba(251,146,60,0.7)",a.lineWidth=.12*s,a.setLineDash([.8*s,.6*s]),Object.values(n).forEach(d=>{a.beginPath(),d.forEach(([m,f],g)=>g?a.lineTo(o(m),c(f)):a.moveTo(o(m),c(f))),a.stroke()}),a.setLineDash([]),a.fillStyle="rgba(34,197,94,0.25)",a.fillRect(o(-12),c(2.4),26*s,1.2*r);for(const d of[20,30,40]){a.save(),a.beginPath(),a.rect(o(d-2),c(26),4*s,1.9*r),a.clip();for(let m=-10;m<20;m++){a.fillStyle=m%2?"#facc15":"#111827",a.beginPath();const f=o(d-2)+m*.5*s;a.moveTo(f,c(26)),a.lineTo(f+.5*s,c(26)),a.lineTo(f+.5*s-1.9*r,c(27.9)),a.lineTo(f-1.9*r,c(27.9)),a.fill()}a.restore()}const l=new iu(i);return l.colorSpace=Pn,l.anisotropy=8,l}function bb(n){const t=St("#d4d8de",.8,.1),e=ui("#9cc3ff",.08),i=St("#c3cad3",.6,.3),a=7,s=new ve;n.add(s);const r=(u,l,d,m)=>{const f=Math.hypot(d-u,m-l),g=new ve;g.position.set((u+d)/2,0,(l+m)/2),g.rotation.y=-Math.atan2(m-l,d-u),st(f,1.2,.3,t,0,.6,0,g),st(f,a-1.4,.06,e,0,1.2+(a-1.4)/2,0,g).castShadow=!1,st(f,.25,.35,i,0,a-.1,0,g),n.add(g)},o=(u,l,d,m,f)=>{let g=l;[...m,[d,d]].forEach(([_,v])=>{_>g&&(f==="x"?r(g,u,_,u):r(u,g,u,_)),g=v})};o(Ue.z0,Ue.x0,Ue.x1,[],"x"),o(Ue.z1,Ue.x0,Ue.x1,[[18,22],[28,32],[38,42]],"x"),o(Ue.x0,Ue.z0,Ue.z1,[[-.5,4.5]],"z"),o(Ue.x1,Ue.z0,Ue.z1,[],"z");for(let u=Ue.x0;u<=Ue.x1;u+=10){for(const l of[Ue.z0,Ue.z1])st(.5,a,.5,i,u,a/2,l,n);st(.25,.7,56,St("#5b6575",.5,.5),u,a+.25,0,s).castShadow=!1}for(let u=Ue.z0+8;u<Ue.z1;u+=8)for(const l of[Ue.x0,Ue.x1])st(.5,a,.5,i,l,a/2,u,n);for(const u of[-14,0,14])st(90,.3,.2,St("#5b6575",.5,.5),0,a+.5,u,s).castShadow=!1;const c=St("#ffffff",.2,0,{emissive:"#fff7e0",emissiveIntensity:1.4});for(let u=-40;u<=40;u+=10)for(const l of[-21,-7,7,21]){const d=st(1.6,.08,.3,c,u+5,a-.2,l,s);d.castShadow=!1}for(const u of[20,30,40])st(4,.6,.6,St("#9ca3af",.5,.5),u,a-1.5,Ue.z1,n);return st(.6,.6,5,St("#9ca3af",.5,.5),Ue.x0,a-1.5,2,n),s}const ah={stop:'<path d="M7.9 2h8.2L22 7.9v8.2L16.1 22H7.9L2 16.1V7.9z"/><path d="M12 8v4"/><path d="M12 16h.01"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',box:'<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/>',cart:'<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.7 12.4a1.5 1.5 0 0 0 1.5 1.1h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6"/>',wrench:'<path d="M14.7 6.3a4 4 0 0 0 5.2 5.2l-8.6 8.6a2.1 2.1 0 0 1-3-3z"/><path d="M14.7 6.3 17.5 3.5a4 4 0 0 1 3 3l-2.8 2.8"/>',truck:'<path d="M2 6h11v10H2z"/><path d="M13 9h4l4 4v3h-8"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',spark:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16v4"/><path d="M17 18h4"/>',users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18.5 14a6.5 6.5 0 0 1 3 6"/>',bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/>',layers:'<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',coins:'<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v5c0 1.7 2.7 3 6 3s6-1.3 6-3V7"/><path d="M15 10.5c3.3 0 6 1.3 6 3v4c0 1.7-2.7 3-6 3-1.8 0-3.4-.4-4.5-1"/>',list:'<path d="M9 6h12"/><path d="M9 12h12"/><path d="M9 18h12"/><path d="M4 6h.01"/><path d="M4 12h.01"/><path d="M4 18h.01"/>',factory:'<path d="M2 20V9l6 4V9l6 4V4h4l2 16z"/><path d="M2 20h20"/>',search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',play:'<path d="M7 4v16l13-8z"/>',fast:'<path d="M3 5v14l9-7z"/><path d="M12 5v14l9-7z"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',map:'<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',route:'<circle cx="5" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 6h9a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h9"/>',tag:'<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.3"/>',logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4"/><path d="M8 3v4"/><path d="M3 11h18"/>',chart:'<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>'},Re=(n,t=16)=>`<svg class="ico" width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ah[n]??ah.list}</svg>`,Ve={units:{},finished:[]},xb=n=>String(n).padStart(3,"0"),No=(n,t)=>`${n}-${xb(t)}`,Fo=n=>60/pn(n);function Mb(n,t,e){const i=h.materials[n];if(!i)return null;const a=i.cellIds.map(r=>h.cells[r]).filter(r=>r.qty>0).sort((r,o)=>r.qty-o.qty)[0],s=h.poHistory.filter(r=>r.code===n&&r.delivered<=h.minute).sort((r,o)=>o.delivered-r.delivered)[0];return{code:n,name:i.name,unit:i.unit,qty:t,station:e,cell:a?.id??null,lot:s?.id??"Açılış stoğu",supplier:s?.supplier??i.supplier,lotDate:s?.delivered??null}}function pf(n,t,e,i){const a=No(n,t);if(Ve.units[a])return Ve.units[a];const s=h.workOrders[n],r=h.products[s.product],o=Ce(s.product),c=Fo(s.product),u=o.slice(0,e).map((d,m)=>{const f=Math.round(i-c*(e-m));return{station:d,in:f,out:Math.round(f+c)}}),l={serial:a,wo:n,n:t,product:s.product,customer:s.customer,started:u[0]?.in??i,steps:u,cur:null,waits:[],status:"line",finishedAt:null,materials:r.bom.map(d=>Mb(d.code,d.qty,d.station)).filter(Boolean)};return u.forEach(d=>d.operator=h.machines[d.station]?.operator),Ve.units[a]=l,l}function Sb(n,t){if(n.cur===t)return;const e=n.steps.at(-1);e&&e.out==null&&(e.out=h.minute),n.steps.push({station:t,in:h.minute,out:null,operator:h.machines[t]?.operator}),n.cur=t}function mf(n){const t=$e();if(!t)return[];const e=[];for(const i of h.sequence.slice(h.sequence.indexOf(t.id))){const a=h.workOrders[i];if(a.product!==t.product)break;for(let s=Math.floor(a.done)+1;s<=a.qty&&e.length<n;s++)e.push({wo:a.id,n:s});if(e.length>=n)break}return e}function vr(){const n=$e();if(!n)return{stations:[],wo:null};const t=h.products[n.product].route,e=t.length,a=h.line.setupLeft>0||n.product!==h.line.product?[]:mf(e),s=Qi(n.product);return{stations:t.map((o,c)=>{const u=a[e-1-c];return{station:o.station,machine:h.machines[o.station],time:o.time,neck:o.station===s,unit:u?Ve.units[No(u.wo,u.n)]??null:null}}),wo:n,takt:Fo(n.product),frac:Math.min(1,n.unit),setup:h.line.setupLeft,reason:nr()}}function Eb(){const n=$e();return n?Ce(n.product).map(t=>h.machines[t]).find(t=>t&&t.status!=="running")??null:null}function sh(n=!0){const t=$e();if(!t||h.line.setupLeft>0||t.product!==h.line.product)return;const e=Ce(t.product),i=e.length,a=mf(i),s=Fo(t.product),r=[];a.forEach((l,d)=>{const m=i-1-d,f=pf(l.wo,l.n,m,h.minute-Math.round(Math.min(1,t.unit)*s));Sb(f,e[m]),r.push(f)});const o=nr();if(!o||!n)return;const c=Eb(),u=c?`${o}: ${c.name}${c.stopReason&&["Arıza","Yedek parça bekleme","Malzeme bekleme"].includes(o)?` (${c.stopReason.split(" · ")[0]})`:""}`:o;r.forEach(l=>{const d=l.waits.at(-1);d&&d.station===l.cur&&d.cause===u&&d.end===h.minute-1?d.end=h.minute:l.waits.push({station:l.cur,cause:u,start:h.minute-1,end:h.minute})})}function wb({wo:n,n:t}){const e=Ve.units[No(n.id,t)];if(!e)return;const i=e.steps.at(-1);i&&i.out==null&&(i.out=h.minute),Object.assign(e,{status:"done",finishedAt:h.minute,cur:null}),Ve.finished.unshift(e.serial)}function Tb(){const n=$e();if(n){const t=Fo(n.product),e=Ce(n.product).length;for(let i=Math.max(1,Math.floor(n.done)-5);i<=n.done;i++){const a=(n.done-i+1)*t,s=pf(n.id,i,e,h.minute-a);Object.assign(s,{status:"done",finishedAt:s.steps.at(-1)?.out??h.minute}),Ve.finished.unshift(s.serial)}}sh(!1),Gn("unit",wb),Gn("minute",()=>sh())}function du(n){let t=String(n).trim().toLocaleUpperCase("tr-TR").replace(/\s+/g,"");if(/^\d/.test(t)&&(t=`IE-${t}`),Ve.units[t])return Ve.units[t];const e=t.match(/(IE-[\w-]*?\d+(?:-B)?)[-\s]?(\d{1,4})$/);if(e){const i=No(e[1],Number(e[2]));if(Ve.units[i])return Ve.units[i];const a=h.workOrders[e[1]];if(a&&Number(e[2])<=a.done)return{serial:i,wo:a.id,n:Number(e[2]),product:a.product,customer:a.customer,archived:!0}}return null}function Ab(n){const t=h.workOrders[n],e=Object.values(Ve.units).filter(a=>a.wo===n&&a.status==="line").length,i=Math.floor(t.done);return{w:t,done:i,inLine:e,waiting:Math.max(0,t.qty-i-e)}}const hu=n=>(n.waits||[]).reduce((t,e)=>t+(e.end-e.start),0),kb=n=>Vl(n).toLocaleDateString("tr-TR",{day:"numeric",month:"short"}),Rb=["uretim","bakim","satinalma","depo","satis","sevkiyat","yonetim"],Cb=()=>h.config.standart_tepki_dk??15,rh=()=>h.config.hat_saatlik_maliyet??1e4,Pb=n=>n.qty*(h.products[n.product]?.price??0),Lb=(n,t)=>Math.max(0,t)/1440*((n.penalty??1)/100)*Pb(n),ao=n=>n.orders.reduce((t,e)=>t+(h.workOrders[e.id]?Lb(h.workOrders[e.id],e.late):0),0);function Db(n=[]){const t=h.minute;Object.values(h.machines).forEach(e=>{if(e.faultAt==null)return;const i=`ariza-${e.id}-${e.faultAt}`,a=h.incidentLog[i]||={key:i,machine:e.id,name:e.name,reason:e.stopReason,occurredAt:e.faultAt,detectedAt:e.faultAt,depts:{bakim:{},uretim:{},satis:{},sevkiyat:{}},actions:[],orders:[],resolvedAt:null,final:null,spareAtStart:!e.maint||wn(e)};n.filter(s=>s.down?.includes(e.id)||String(s.key||"").split("-").includes(e.id)||s.orders?.some(r=>Ce(h.workOrders[r.id]?.product).includes(e.id))).forEach(s=>{s.orders.forEach(r=>{a.orders.includes(r.id)||a.orders.push(r.id)}),s.depts.forEach(r=>a.depts[r]||={})}),$b(a,e),a.last=zo(a)}),Object.values(h.incidentLog).forEach(e=>{const i=h.machines[e.machine];e.resolvedAt||i&&i.faultAt===e.occurredAt||(e.resolvedAt=t,e.final=e.last?{...e.last,resolved:!0,end:t}:null)})}function zl(n,t,e,i){if(i==null||n.actions.some(s=>s.dept===t&&s.label===e))return;n.actions.push({dept:t,label:e,at:i});const a=n.depts[t]||={};(a.actedAt==null||i<a.actedAt)&&(a.actedAt=i)}function $b(n,t){h.messages.forEach(a=>{if(a.at<n.occurredAt)return;const[s,r,o]=a.ref?.split(":")??[],c=a.ref===`fault:${n.machine}:${n.occurredAt}`,u=s==="inc"&&(r?.split("-").includes(n.machine)||a.title?.includes(n.name)||a.text?.includes(n.name));if(!u&&!c&&!(a.ref?.startsWith("req-")&&a.title?.includes(n.name)))return;const l=c?a.to:u?o:a.to,d=n.depts[l]||={};(d.notifiedAt==null||a.at<d.notifiedAt)&&(d.notifiedAt=a.at),a.ack&&(d.ackAt==null||a.ackAt<d.ackAt)&&(d.ackAt=a.ackAt)}),t.repairAt!=null&&zl(n,"bakim",t.waitingSpare?"Yedek parça talep edildi":"Onarım başladı",t.repairAt);const e=t.maint?.part,i=e&&h.purchaseOrders.find(a=>a.code===e&&(a.orderedAt??a.at??0)>=n.occurredAt);i&&zl(n,"satinalma","Yedek parça siparişi",i.orderedAt??i.at??h.minute),n.orders.forEach(a=>{const s=h.workOrders[a];s?.informedAt!=null&&s.informedAt>=n.occurredAt&&zl(n,"satis","Müşteri bilgilendirildi",s.informedAt)})}const Bl=new Map;function zo(n){if(!n)return null;if(n.final)return n.final;const t=`${h.minute}|${h.messages.length}|${n.actions.length}|${h.sequence.length}|${h.purchaseOrders.length}`;if(Bl.get(n.key)?.ck===t)return Bl.get(n.key).res;const e=h.minute,i=n.detectedAt,a=Cb(),s=n.resolvedAt??e,r=h.machines[n.machine],o=Rb.filter(R=>n.depts[R]).map(R=>{const L=n.depts[R],D=L.actedAt??L.ackAt??null;return{d:R,notified:L.notifiedAt??null,acked:L.ackAt??null,acted:L.actedAt??null,hasTask:n.actions.some(k=>k.dept===R)||R==="bakim"||R==="satinalma"&&!n.spareAtStart,totalLag:Math.max(0,(D??s)-(i+a)),state:L.actedAt!=null?"done":L.ackAt!=null?"acked":L.notifiedAt!=null?"waiting":"unaware"}}),c=n.spareAtStart?"bakim":"satinalma",u=n.spareAtStart?a:a*2,l=n.depts[c]?.actedAt??null,d=Math.max(0,(l??s)-(i+u)),m=!!r&&(Ce($e()?.product).includes(r.id)||n.orders.some(R=>Ce(h.workOrders[R]?.product).includes(r.id))),f=[];let g=0,_=0;d>0&&m&&(g=d/60*rh(),r.status!=="running"&&(_=Math.max(0,ao(rn())-ao(rn(h.sequence,{shift:{[r.id]:d}})))),f.push({dept:c,kind:"root",label:c==="bakim"?"Onarım geç başladı, hat daha uzun durdu":"Yedek parça siparişi geç verildi, hat daha uzun durdu",minutes:d,amount:g+_}));const v=n.depts.satis?.ackAt??n.depts.satis?.notifiedAt??s,p=Object.values(h.workOrders).filter(R=>R.createdAt!=null&&R.createdAt>i&&R.createdAt<v&&R.done<R.qty);if(p.length){const R=rn(),L=rn(h.sequence.filter(k=>!p.some(E=>E.id===k))),D=Math.max(0,ao(R)-ao(L));f.push({dept:"satis",kind:"blind",label:`Satış arızadan habersizken ${p.length} sipariş kabul etti (${p.map(k=>k.customer).join(", ")})`,amount:D,orders:p.map(k=>k.id)})}const T=f.reduce((R,L)=>R+L.amount,0),M=l==null&&m&&r&&r.status==="fault",b=o.filter(R=>R.hasTask).sort((R,L)=>L.totalLag-R.totalLag)[0],U={total:T,comps:f,depts:o,rootLagMin:d,critical:c,hourly:M?rh():0,bottleneck:b&&b.totalLag>0?b.d:null,d0:i,end:s,std:a,resolved:!!n.resolvedAt};return Bl.set(n.key,{ck:t,res:U}),U}function gf(n){if(!n)return null;const t=new Set([...n.down||[],...String(n.key||"").split("-").slice(1)]);(n.orders||[]).forEach(i=>Ce(h.workOrders[i.id]?.product).forEach(a=>t.add(a)));const e=Object.values(h.incidentLog).filter(i=>t.has(i.machine)&&!i.resolvedAt);return e.length?e.sort((i,a)=>a.occurredAt-i.occurredAt)[0]:Object.values(h.incidentLog).filter(i=>!i.resolvedAt).sort((i,a)=>a.occurredAt-i.occurredAt)[0]??null}function Ib(n){return Object.values(h.incidentLog).filter(t=>t.machine===n&&!t.resolvedAt).sort((t,e)=>e.occurredAt-t.occurredAt)[0]??null}function Ub(){const n={},t=Object.values(h.incidentLog);t.forEach(i=>{const a=zo(i);a&&(a.depts.forEach(s=>{const r=n[s.d]||={d:s.d,n:0,inform:0,ack:0,ackN:0,cost:0};r.n++,r.inform+=Math.max(0,(s.notified??a.end)-a.d0),s.acked!=null&&s.notified!=null&&(r.ack+=s.acked-s.notified,r.ackN++)}),a.comps.forEach(s=>{(n[s.dept]||={d:s.dept,n:0,inform:0,ack:0,ackN:0,cost:0}).cost+=s.amount}))});const e=Object.values(n).map(i=>({...i,avgInform:i.n?i.inform/i.n:0,avgAck:i.ackN?i.ack/i.ackN:null})).sort((i,a)=>a.cost-i.cost||a.avgInform-i.avgInform);return{recs:t,list:e,total:e.reduce((i,a)=>i+a.cost,0)}}const tt=n=>document.querySelector(n),rt=(n,t=0)=>Number(n).toLocaleString("tr-TR",{maximumFractionDigits:t,minimumFractionDigits:t}),Ob={running:"var(--green-soft)",idle:"var(--amber-soft)",maintenance:"var(--blue-soft)",fault:"var(--red-soft)"},vf={running:"var(--green)",idle:"var(--amber)",maintenance:"var(--blue)",fault:"var(--red)"},Ms=n=>h.workOrders[n]?.customer??n,hn=n=>n<1?`${rt(n*24,1)} saat`:`${rt(n,1)} gün`,qi=n=>n<1?`${rt(n*24,1)} saatte`:`${rt(n,1)} günde`,Nb=n=>n<1?`${rt(n*24,1)} saatten`:`${rt(n,1)} günden`,Hl=n=>`${n.supplier} son ${n.n} siparişte ortalama <b>${qi(n.avg)}</b> getirdi`;ep(await Yf());Tb();hr();window.fabrika={db:h,actions:kt};const Pe=h.config.birim_adi||"adet";tt("#factoryName").textContent=h.config.ad;document.title=`Fabwina · ${h.config.ad}`;tt("#askInput").placeholder="Ara ya da sor: makine, malzeme, müşteri, seri no…";tt("#askIc").innerHTML=Re("search",18);tt("#roleIc").innerHTML=Re("user",15);tt("#tourIc").innerHTML=Re("play",13);const _f=n=>`${Re("fast",14)} ${n}×`;tt("#speedBtn").innerHTML=_f(1);let me=null,yf="",vi=null,Ao=null,oe=ji(),go=null,oh=-1;const Bo=()=>((!go||h.minute-oh>=10)&&(go=xh(),oh=h.minute),go),yi=()=>go=null,pt=_b(tt("#viewport"),{onSelect(n){if(n?.type==="cell"&&!n.fromCode)return me=null,ze(),Px(n.id);xu(),me?.type==="invest"&&n?.type!=="invest"&&(pt.clearGhost(),pt.setBottlenecks(bf())),n?.id!==me?.id&&(vi=Ao),Ao=null,me=n,ze()},onHover(n,t){const e=tt("#tooltip");if(!n){e.style.display="none";return}const i=tt("#viewport").getBoundingClientRect();e.style.display="block",e.style.left=t.clientX-i.left+14+"px",e.style.top=t.clientY-i.top+14+"px",e.innerHTML=Fb(n)}});function Fb(n){if(n.type==="machine"){const t=h.machines[n.id],e=Sn(n.id),i=e&&(e.level==="warn"||e.level==="alarm")?` · ${e.worst.key} ${rt(e.worst.value,1)} ${e.worst.unit}`:"";return`<b>${t.name}</b><small>${$n[t.status].label}${t.stopReason?` · ${t.stopReason}`:""}${i}</small>`}if(n.type==="cell"){const t=h.cells[n.id];if(!t.material)return`<b>${t.id}</b><small>Boş göz</small>`;const e=h.materials[t.material];return`<b>${e.name}</b><small>${t.id} · ${rt(t.qty,1)} ${e.unit}</small>`}return n.type==="dock"?`<b>Rampa ${n.id}</b><small>${h.shipments[n.id].customer}</small>`:n.type==="lab"?"<b>Kalite Laboratuvarı</b>":""}function bf(){const n=$e();return n?{[Qi(n.product)]:"⚑ Darboğaz"}:{}}const _r=n=>n.money<3e3&&n.orders.every(t=>(t.late??0)<120),xf=n=>`${n.orders[0]?.w.customer??"Siparişler"}${n.orders.length>1?` ve ${n.orders.length-1} sipariş daha`:" siparişi"} ${_r(n)?"biraz gecikebilir":"yetişmeyecek"}`,Mf=n=>n<=h.minute?`sipariş için ${he(h.minute-n)} geç kalındı, hemen sipariş ver`:`en geç ${an(n)} sipariş verilmeli`,zb={satis:"tag",uretim:"factory",satinalma:"cart",bakim:"wrench",depo:"box",sevkiyat:"truck",yonetim:"user"};let ni=[];function fu(){const n=[],t=l=>n.push(l);Object.values(h.machines).forEach(l=>{const d=l.maint&&h.materials[l.maint.part];if(l.status==="fault"){const m=d&&h.purchaseOrders.find(f=>f.code===d.code&&f.status!=="Teslim alındı");if(!d||wn(l)){const f=d?.cellIds.find(g=>h.cells[g].qty>0);t({key:`f-${l.id}`,rank:0,sev:"red",pill:"Hat durdu",where:"Üretim",title:`${l.name} arızalı`,sum:d?"Yedek parça depoda var · onarım ~30 dk":"Bakım ekibi müdahale etmeli",text:`Operatör bildirimi: ${l.stopReason}. ${d?`Yedek parça (${d.name}) depoda var${f?`: ${f}`:""}. Onarım ~30 dk.`:""}`,act:{label:"Bakım ekibini çağır",cls:"red",run:()=>kt.resolveFault(l.id)},focus:{type:"machine",id:l.id}})}else if(m)t({key:`fw-${l.id}`,rank:0,sev:"red",pill:"Hat durdu",where:"Satınalma",title:`${l.name} yedek parça bekliyor`,sum:`Parça ${an(h.minute+m.eta)} geliyor, onarım sonra başlar`,text:`${d.name} siparişte, ${lt(h.minute+m.eta)}'da gelecek. Gelince onarım otomatik başlar.`,act:m.expedited?null:{label:"Acil teslim iste",cls:"red",run:()=>kt.expedite(m.id)},focus:{type:"machine",id:l.id}});else{const f=Mn(d.code),g=f.avg*24,_=ks(l.id,g+.5);t({key:`fs-${l.id}`,rank:0,sev:"red",pill:"Yedek parça yok",where:"Depo",title:`${l.name} arızalı, parça yok`,sum:`Parça ~${hn(f.avg)} sonra gelir · tahmini kayıp ${De(_.total)}`,text:`${l.stopReason}. Gereken ${d.name} stokta yok; ${Hl(f)}. Bu sürede ${_.affected.length} sipariş etkilenir, tahmini etki ${De(_.total)}.`,act:{label:"Acil parça siparişi ver",cls:"red",run:()=>kt.orderSpare(l.id)},focus:{type:"machine",id:l.id}})}}else if(l.status==="idle"&&l.waitingFor){const m=h.materials[l.waitingFor],f=h.purchaseOrders.find(g=>g.code===m.code&&g.status!=="Teslim alındı");t({key:`w-${l.id}`,rank:0,sev:"red",pill:"Hat durdu",where:"Depo",title:`Hat durdu: ${m.name} bitti`,sum:f?`Sipariş yolda, ${an(h.minute+f.eta)} geliyor`:"Henüz sipariş verilmedi",text:f?`Sipariş yolda, ${an(h.minute+f.eta)} gelecek. Gelince hat kendiliğinden devam eder.`:`${m.name} bitti, ${l.name} durdu. Sipariş verilmedi.`,act:f?f.expedited?null:{label:"Acil teslim iste",cls:"red",run:()=>kt.expedite(f.id)}:(()=>{const g=fr(ta(m.code,h.minute)).best,_=ps(m.code,0,g.supplier).qty;return{label:`${rt(_)} ${m.unit} sipariş ver (${g.supplier})`,cls:"red",confirm:`Onayla: ${g.supplier}, ~${hn(g.avg)} içinde gelir`,run:()=>kt.order(m.code,_,"stop",g.supplier)}})(),focus:{type:"material",code:m.code}})}else if(l.status==="idle"){const m=Ce($e()?.product).includes(l.id);t({key:`i-${l.id}`,rank:m?1:3,sev:"amber",pill:m?"Hat durdu":"Makine boşta",where:"Üretim",title:`${l.name} çalışmıyor`,sum:m?"Hat bu makineyi bekliyor":"Sıradaki siparişler için gerekli",text:`${l.stopReason}. ${m?"Şu anki ürün bu istasyondan geçiyor; hat bekliyor.":"Şu anki ürün bu istasyonu kullanmıyor, ama sıradaki iş emirleri kullanacak."}`,act:{label:"Makineyi başlat",cls:"green",run:()=>kt.start(l.id)},focus:{type:"machine",id:l.id}})}});const e=new Set(Dn.flatMap(l=>l.orders.map(d=>d.id)));oe.late.filter(l=>!e.has(l.id)).forEach(l=>{const d=h.workOrders[l.id],m=Math.ceil((l.end+30)/30)*30;t({key:`l-${l.id}`,rank:1,sev:"red",pill:"Termin riski",where:d.id,title:`${d.customer} siparişi gecikecek`,sum:`${he(l.late)} geç biter · termin ${lt(d.due)}${l.fix?" · sıra değişirse yetişir":""}`,text:`Plana göre ${an(l.end)} biter, söz verilen termin ${lt(d.due)}. `+(l.fix?`Çözüm: ${l.fix.before} (${Ms(l.fix.before)}) siparişinin önüne alınırsa ikisi de zamanında yetişir.`:"Sıra değişikliği yetmiyor; müşteriye yeni termin bildirilmeli."),act:l.fix?{label:"Sırayı değiştir",cls:"primary",run:()=>kt.resequence(l.fix.seq,l.late)}:{label:`Müşteriye ${lt(m)} bildir`,cls:"",kind:"inform",run:()=>kt.informCustomer(l.id,m)},focus:{plan:!0}})}),oe.shortages.forEach(l=>{if(h.machines[l.station]?.waitingFor===l.code)return;if(l.openPO){l.wait>0&&t({key:`p-${l.code}`,rank:2,sev:"amber",pill:"Malzeme",where:"Satınalma",title:`${l.m.name} geç gelecek`,sum:`Hat ~${he(l.wait)} bekleyecek`,text:`${an(l.at)} gerekiyor ama sipariş ${an(h.minute+l.openPO.eta)} geliyor. Hat ~${he(l.wait)} bekleyecek.`,act:l.openPO.expedited?null:{label:"Acil teslim iste",cls:"primary",run:()=>kt.expedite(l.openPO.id)},focus:{type:"material",code:l.code}});return}if(!l.due)return;const d=l.best.supplier;t({key:`s-${l.code}`,rank:2,sev:"amber",pill:l.alt?"Malzeme · alternatif tedarikçi":"Malzeme",where:"Depo",title:`${l.m.name} bitiyor`,sum:`${an(l.at)} yetmeyecek · ${l.alt?`${l.alt.supplier} daha hızlı getirir`:l.inTime&&l.orderBy>h.minute?`en geç ${lt(l.orderBy)} sipariş ver`:"sipariş için geç kalındı"}`,text:`${l.wo} (${Ms(l.wo)}) için gerekiyor. ${Hl(l.main)}`+(l.alt?` → yetişmez. ${l.alt.supplier} son ${l.alt.n} siparişte ortalama <b>${qi(l.alt.avg)}</b> getirdi${l.alt.priceDelta?` (fiyat +%${l.alt.priceDelta})`:""}; şimdi verilirse ${an(l.alt.arrive)} gelir.`:l.inTime?`; ${Mf(l.orderBy)}.`:`; şimdi verilse bile ~${he(l.lateBy)} geç gelir.`),act:{label:`${rt(l.qty)} ${l.m.unit} sipariş ver (${d})`,cls:"primary",confirm:`Onayla: ${d}, ~${hn(l.best.avg)} içinde gelir`,run:()=>{kt.order(l.code,l.qty,"stop",d),wa(),ci({level:"success",title:"Sipariş verildi",text:`${d} · ${rt(l.qty)} ${l.m.unit} ${l.m.name}`})}},focus:{type:"material",code:l.code}})});const i=new Set(oe.shortages.map(l=>l.code));ea().filter(l=>(l.status==="now"||l.status==="late")&&!i.has(l.code)).forEach(l=>{const d=l.why==="geç"?l.alt:l.main,m=h.minute+d.avg*1440,f=`Stok ${lt(l.needAt)} tarihine kadar yetiyor. ${Hl(l.main)} (söz verilen ${hn(l.main.promised)}, %${l.main.onTime??"—"} zamanında). Önerilen miktar: tedarik süresi + 5 günlük ihtiyaç. `+(l.why==="geç"?`Şimdi verilse bile yetişmez. ${l.alt.supplier} ortalama <b>${qi(l.alt.avg)}</b> getiriyor${l.alt.priceDelta?` (fiyat +%${l.alt.priceDelta})`:""}.`:`Şimdi sipariş verirsen ~${lt(m)} gelir, tam zamanında.`+(l.why==="güvenli"&&l.alt?` Ancak teslimatların %20'si ${Nb(l.main.p80)} uzun sürmüş; daha garantisi ${l.alt.supplier} (${hn(l.alt.avg)}${l.alt.priceDelta?`, +%${l.alt.priceDelta}`:""}).`:""));t({key:`o-${l.code}`,rank:l.status==="late"?1:2,sev:l.status==="late"?"red":"ai",pill:"✦ Sipariş zamanı",where:"Satınalma",title:`${l.m.name} için sipariş zamanı`,sum:`${he(l.needAt-h.minute)} sonra lazım · ${d.supplier} ortalama ${qi(d.avg)} getiriyor`,text:f,act:{label:`Şimdi sipariş ver: ${rt(l.qty)} ${l.m.unit} (${d.supplier})`,cls:l.status==="late"?"red":"ai",confirm:`Onayla: ${rt(l.qty)} ${l.m.unit} · ${d.supplier}`,run:()=>{kt.order(l.code,l.qty,"ahead",d.supplier),wa(),yi(),ci({level:"success",title:"Sipariş verildi",text:`${d.supplier} · ${rt(l.qty)} ${l.m.unit} ${l.m.name}, beklenen varış ${lt(m)}`})}},focus:{type:"material",code:l.code}})}),oe.maint.forEach(l=>{const d=l.left<=0?"gecikti":`${he(l.left)} sonra`;!l.ok&&!l.po?t({key:`mp-${l.m.id}`,rank:2,sev:"amber",pill:"Bakım · parça",where:"Depo",title:`${l.m.name} bakımı için parça yok`,sum:`Bakım ${d} · parça siparişi gerekli`,text:`Periyodik bakım için ${l.part.name} gerekiyor, depoda yok. ${l.sup?.name} geçmiş siparişlerde ortalama ${qi(l.sup?.avg??1)} getirdi`+(l.arrivesAfterDue?" — bakım tarihinden sonra gelir; hemen sipariş verilmezse bakım daha da kayar.":"; şimdi sipariş verilirse bakıma yetişir."),act:{label:"Parçayı sipariş ver",cls:"primary",run:()=>{kt.order(l.part.code,Math.max(2,l.m.maint.qty*2)),wa()}},focus:{type:"machine",id:l.m.id}}):l.ok&&l.nextSetup&&l.left<1.5*1440?t({key:`ms-${l.m.id}`,rank:3,sev:"blue",pill:"Bakım planı",where:"Üretim",title:`${l.m.name} bakımını ürün değişimine denk getir`,sum:`${lt(l.nextSetup.at)} · ek duruş ${l.extra?`${l.extra} dk`:"olmaz"}`,text:`Periyodik bakım (${l.m.maint.dur} dk) ${lt(l.due)} tarihine kadar yapılmalı. ${lt(l.nextSetup.at)} ürün değişim ayarında yapılırsa ek duruş ${l.extra?`${l.extra} dk`:"olmaz"}; ayrı yapılsa hat ${l.m.maint.dur} dk durur. Parça depoda ✓`,act:{label:"Ayara planla",cls:"primary",run:()=>kt.planMaintAtSetup(l.m.id)},focus:{type:"machine",id:l.m.id}}):l.ok&&l.left<360&&t({key:`mn-${l.m.id}`,rank:3,sev:"blue",pill:"Bakım zamanı",where:"Üretim",title:`${l.m.name} bakım zamanı`,sum:`${l.m.maint.dur} dk sürer · parça hazır`,text:`${l.m.maint.dur} dk sürer, parça depoda ✓.`,act:{label:"Bakımı başlat",cls:"primary",run:()=>kt.maintainNow(l.m.id)},focus:{type:"machine",id:l.m.id}})});const a=Bo(),s=gp();a.erpStockouts.length>=2&&s.length&&t({key:"minstock",rank:4,sev:"blue",pill:"Stok politikası",where:"30 gün",title:"Minimum stoklar düşük",sum:`Böyle kalırsa 30 günde ${a.erpStockouts.length} malzeme biter`,text:`ERP'deki minimum stoklarla önümüzdeki 30 günde ${a.erpStockouts.length} malzeme bitiyor, ~${rt(a.erpLostUnits)} ${Pe} üretim kaybediliyor. Tedarik süresi + 1 günlük emniyet stoğuna göre hesaplanan sipariş noktalarıyla ${a.stockedOut.length?`${a.stockedOut.length} malzeme`:"hiçbiri"} bitmiyor.`,act:{label:`Önerilen min. stokları ERP'ye yaz (${s.length})`,cls:"primary",run:()=>{s.forEach(l=>l.m.min=l.rop),h.stats.minfix=s.length,yi(),ci({level:"success",title:"Minimum stoklar güncellendi",text:`${s.length} malzemenin sipariş noktası ERP'ye yazıldı.`})}},focus:{time:10}}),Object.values(h.shipments).forEach(l=>{l.status==="ready"&&t({key:`d-${l.dock}`,rank:3,sev:"green",pill:"Sevkiyat",where:`Rampa ${l.dock}`,title:`${l.customer} sevke hazır`,sum:`Rampa ${l.dock} · ${l.qty} palet · ${l.plate}`,text:`${l.qty} palet yüklendi (${l.plate}). Sevk edilince irsaliye kesilir.`,act:{label:"Sevk et",cls:"green",confirm:`Onayla: ${l.customer} · ${l.plate}`,run:()=>kt.dispatch(l.dock)},focus:{type:"dock",id:l.dock}})});const r=yp();if(r){const l=h.materials[r.far.material],d=h.materials[r.near.material];t({key:`y-${r.far.id}-${r.near.id}`,rank:5,sev:"blue",pill:"Depo düzeni",where:"Depo",title:`${l.name} rafını hatta yaklaştır`,sum:`Taşıma yolu günde ~${rt(r.saving/1e3,1)} km kısalır`,text:`Günde ~${rt(r.tf)} palet taşınıyor ama hatta en uzak gözlerden birinde (${r.far.id}). ${r.near.id}'deki ${d.name}${d.idleDays>=us?" (ölü stok)":""} ile yer değiştirirse taşıma yolu günde ~${rt(r.saving/1e3,1)} km kısalır.`,act:{label:"Taşıma emri oluştur",cls:"primary",run:()=>kt.swapCells(r.far.id,r.near.id,r.saving)},focus:{cells:[r.far.id,r.near.id]}})}const o=Vc();o.list.length&&t({key:"dead",rank:6,sev:"gray",pill:"Bağlı sermaye",where:"Depo",title:`${De(o.value)} değerinde ölü stok`,sum:`${o.list.length} malzeme ${us}+ gündür hareketsiz`,text:`${o.list.length} malzeme hiçbir ürün reçetesinde yok ve aylardır hareket görmedi: ${o.list.map(l=>l.m.name).join(", ")}. Satış veya iade değerlendirilebilir.`,act:{label:"Listeyi indir (Excel)",cls:"",local:!0,run:()=>Gb(o)},focus:{cells:o.list.flatMap(l=>l.m.cellIds)}}),Dn.forEach(l=>{const d=lh(`inc:${l.key}:`),m=_r(l),f=l.acts.find(g=>g.label&&g.run);t({key:`inc-${l.key}`,rank:m?1.8:-1,sev:m?"amber":"red",pill:"⛓ Departmanlar arası",where:`${l.depts.length} departman`,dept:"yonetim",cc:l.depts,title:xf(l),sum:`Sebep: ${l.causeTxt}${l.money>=1?` · tahmini kayıp ${De(l.money)}`:""}`,meta:d.total?`${d.acked}/${d.total} departman üstlendi`:"",text:`${l.orders.length} sipariş termini kaçırıyor${l.others.length?`, ${l.others.length} sipariş daha kayıyor`:""}. Kök neden: <b>${l.causeTxt}</b>. Tahmini maliyet <b>${De(l.money)}</b>. Ortak çözüm planında her departmanın yapacağı iş hazır.`,act:f?{label:f.label,cls:m?"primary":"red",spec:f.run,run:()=>or(f.run)}:{label:"Çözüm planını aç",cls:m?"primary":"red",local:!0,run:()=>cr(l.key)},focus:{incident:l.key},showLabel:"Ayrıntılar"})});const c=lr.filter(l=>l.kind==="slack");c.length>1&&t({key:"risk-slack-all",rank:1.6,sev:"ai",pill:"✦ Öngörü",where:"",dept:"uretim",cc:["bakim","satis"],title:`${c.length} sipariş tek arızada gecikebilir`,sum:c.map(l=>h.workOrders[l.order.id]?.customer).join(", "),text:c.map(l=>`<b>${h.workOrders[l.order.id]?.customer}</b>: ${l.text}`).join("<br><br>"),act:null,focus:{plan:!0}}),lr.filter(l=>c.length<2||l.kind!=="slack").forEach(l=>{const d=l.acts.find(f=>f.label),m=lh(`risk:${l.key}:`);t({key:l.key,rank:1.5,sev:"ai",pill:"✦ Öngörü",where:"",dept:l.acts[0].dept,cc:l.acts.map(f=>f.dept),title:l.title,sum:l.sum??"Henüz olmadı · şimdi önlem alınabilir",meta:m.total?`${m.acked}/${m.total} departman üstlendi`:"",text:l.text,act:d?{label:d.label,cls:"ai",spec:d.run,run:()=>or(d.run)}:null,focus:{type:"machine",id:l.m.id}})});const u=h.messages.filter(l=>l.escalated&&!l.ack).reduce((l,d)=>((l[d.to]||=[]).push(d),l),{});if(Object.entries(u).forEach(([l,d])=>{const m=h.depts[l],f=Math.max(...d.map(g=>h.minute-g.at));t({key:`esc-${l}`,rank:-.5,sev:"red",pill:"İletişim kopukluğu",where:m?.name??"",dept:"yonetim",title:`${m?.name} ${d.length} uyarıya yanıt vermedi`,sum:`En eskisi ${he(f)} önce · sorumlu ${m?.owner}`,text:`En eskisi ${he(f)} önce: ${d.slice(0,3).map(g=>`"${g.title}"`).join(", ")}${d.length>3?` ve ${d.length-3} tane daha`:""}. Sorumlu: <b>${m?.owner}</b>.`,act:{label:"Sorumluya hatırlat",cls:"red",local:!0,run:()=>kt.notify("yonetim",l,`Hatırlatma: ${d.length} uyarı bekliyor`,`Yönetim şu uyarıların üstlenilmesini bekliyor: ${d.map(g=>`"${g.title}"`).join(", ")}.`,`rem-${l}-${h.minute}`,"error")}})}),n.forEach(l=>Object.assign(l,Bb(l))),n.forEach(l=>{l.doer=l.act&&!l.act.local?Sx(l):null}),Cn.length){const l=Cn.filter(d=>d.level==="error");t({key:"dq",rank:l.length?1.2:3.5,sev:l.length?"amber":"gray",pill:"Veri",where:"",dept:"yonetim",title:l.length?`ERP verisinde ${l.length} kayıt planlanamadı`:`ERP verisinde ${Cn.length} küçük düzeltme yapıldı`,sum:Cn[0].text.replace(/<[^>]+>/g,"").slice(0,90),text:`Yüklemede ${Cn.length} sorun bulundu. Sorunlu satırlar atlandı ya da güvenli değerle düzeltildi; uygulama çalışmaya devam ediyor. Liste hesap menüsündeki "Veri kaynağı" panelinde, satır numarasıyla.`,act:{label:"Sorunları gör",cls:l.length?"primary":"",local:!0,run:()=>Te({datasrc:!0})},focus:null})}return n.sort((l,d)=>l.rank-d.rank)}function Bb(n){if(n.dept)return{dept:n.dept,cc:n.cc||[]};const e=[[/^(f|fs|fw)-/,"bakim",["uretim","satinalma"]],[/^w-/,"satinalma",["uretim"]],[/^i-/,"uretim",[]],[/^l-/,"uretim",["satis","sevkiyat"]],[/^(s|p|o)-/,"satinalma",["uretim","depo"]],[/^mp-/,"satinalma",["bakim"]],[/^(ms|mn|risk-sensor)-/,"bakim",["uretim"]],[/^minstock/,"satinalma",["yonetim"]],[/^d-/,"sevkiyat",["satis"]],[/^y-/,"depo",[]],[/^dead/,"depo",["yonetim","satis"]]].find(([i])=>i.test(n.key));return e?{dept:e[1],cc:e[2]}:{dept:"yonetim",cc:[]}}const lh=n=>{const t=h.messages.filter(e=>e.ref?.startsWith(n));return{total:t.length,acked:t.filter(e=>e.ack).length}};function Hb(n,t){n&&dr(n,n.label||"Görev")}function or(n){if(n){if(n.do==="resolve"&&kt.resolveFault(n.id),n.do==="expedite"&&kt.expedite(n.id),n.do==="start"&&kt.start(n.id),n.do==="order"&&kt.order(n.code,n.qty,"stop",n.supplier),n.do==="reseq"&&kt.resequence(n.seq,n.saved),n.do==="inform"&&kt.informCustomer(n.id,n.due),n.do==="split"){const t=h.workOrders[n.id];kt.splitOrder(n.id,n.first,n.due),kt.notify("satis",["uretim","sevkiyat"],`Kısmi teslim: ${t.customer}`,`${t.customer} kısmi teslimi kabul etti: ${rt(n.first)} adet ${lt(t.due)}, kalan ${lt(n.due)}. Üretim sırası ve araç randevuları buna göre.`,`split-${n.id}`)}n.do==="dispatch"&&kt.dispatch(n.dock??n.id),n.do==="spare"&&kt.orderSpare(n.id),n.do==="preventive"&&kt.planPreventive(n.id,n.at,n.by||Bn("bakim")?.name),wa(),yi(),tn()}}function Gb(n){const t=["stok_kodu;stok_adi;miktar;birim;birim_fiyat;tutar;son_hareket_gun;lokasyonlar",...n.list.map(i=>[i.m.code,i.m.name,i.total,i.m.unit,rt(i.m.price,2),rt(i.value,2),i.m.idleDays,i.m.cellIds.join(" ")].join(";"))],e=document.createElement("a");e.href=URL.createObjectURL(new Blob(["\uFEFF"+t.join(`
`)],{type:"text/csv;charset=utf-8"})),e.download="olu-stok.csv",e.click()}const ch=[{id:"now",name:"Hemen",hint:"Hat duruyor ya da sipariş kaçıyor"},{id:"today",name:"Bugün",hint:"Bugün içinde karar ver"},{id:"later",name:"Fırsatlar",hint:"Acil değil, kazandırır"}],Vb={"Termin riski":"Gecikme","✦ Sipariş zamanı":"Sipariş zamanı","⛓ Departmanlar arası":"Ortak sorun","✦ Öngörü":"Öngörü","İletişim kopukluğu":"Yanıtsız uyarı","Malzeme · alternatif tedarikçi":"Malzeme","Bakım · parça":"Bakım"},Wb=[[/^inc-/,"users"],[/^esc-/,"bell"],[/^(f|fs|fw|i)-/,"stop"],[/^w-/,"stop"],[/^l-/,"clock"],[/^(s|p)-/,"box"],[/^o-/,"cart"],[/^(mp|ms|mn)-/,"wrench"],[/^minstock/,"chart"],[/^d-/,"truck"],[/^y-/,"layers"],[/^dead/,"coins"]],qb=n=>Wb.find(([t])=>t.test(n.key))?.[1]??(n.sev==="ai"?"spark":"list"),so=n=>n.sev==="red"||n.pill==="Hat durdu"?"now":["amber","ai","green"].includes(n.sev)?"today":"later",vo=new Set;let ma=null,ga="all";const Xb={calisan:"users",gelecek:"calendar",genel:"map",depo:"box",uretim:"factory",akis:"route",sevkiyat:"truck",satis:"tag",satinalma:"cart",yatirim:"chart"};document.querySelectorAll("#views button").forEach(n=>{n.innerHTML=`${Re(Xb[n.dataset.view],15)}<span>${n.textContent}</span>`,n.title=n.textContent});function jb(n){const t=document.createElement("article");return t.dataset.key=n,t.innerHTML=`<div class="c-row"><span class="c-ic"></span><div class="c-body"><h3 class="c-title"></h3><p class="c-sum"></p><div class="c-meta"></div></div></div>
    <p class="c-why" hidden></p>
    <div class="acts"><button class="btn" data-do="act"></button><span class="c-req" hidden></span><button class="link" data-do="why" aria-expanded="false">Neden?</button><button class="link show" data-do="show" title="Fabrikada göster" aria-label="Fabrikada göster">${Re("map",17)}</button></div>`,t}function Yb(n){const t=document.createElement("div");return t.className=`g-head g-${n.id}`,t.dataset.key=`g-${n.id}`,t.innerHTML=`<h4>${n.name}</h4><span class="g-n"></span><small>${n.hint}</small>`,t}function bn(n,t){n._html!==t&&(n.innerHTML=t,n._html=t)}function Aa(){if(ce==="personel")return Bf();ni=fu().filter(o=>ce==="yonetim"||o.dept===ce||o.cc?.includes(ce));const n=tt("#todoCount"),t=ni.filter(o=>so(o)==="now").length;n.textContent=ni.length?t?`${t} acil`:ni.length:"Temiz",n.classList.toggle("zero",!ni.length),n.classList.toggle("calm",!!ni.length&&!t);const e=tt("#cards");e.querySelector(".allgood")?.remove();const i=[],a=o=>ni.filter(c=>so(c)===o).length;ga!=="all"&&!a(ga)&&(ga="all"),bn(tt("#tfilter"),[{id:"all",name:"Tümü",n:ni.length},...ch.map(o=>({...o,n:a(o.id)}))].map(o=>`<button role="tab" class="tf tf-${o.id}" data-tf="${o.id}" aria-selected="${ga===o.id}" ${o.n?"":"disabled"}>${o.name}<b>${o.n}</b></button>`).join("")),ch.forEach(o=>{const c=ni.filter(u=>so(u)===o.id);!c.length||ga!=="all"&&ga!==o.id||(i.push({key:`g-${o.id}`,g:o,n:c.length}),c.forEach(u=>i.push({key:u.key,t:u})))});const s=new Set(i.map(o=>o.key));[...e.children].forEach(o=>{s.has(o.dataset.key)||o.remove()});const r=new Map([...e.children].map(o=>[o.dataset.key,o]));i.forEach((o,c)=>{let u=r.get(o.key);if(o.g)u||=Yb(o.g),bn(u.querySelector(".g-n"),String(o.n));else{const l=o.t;u||=jb(l.key);const d=`card ${l.sev} in-${so(l)}`;u.className!==d&&(u.className=d),bn(u.querySelector(".c-ic"),Re(qb(l),18)),bn(u.querySelector(".c-title"),l.title),bn(u.querySelector(".c-sum"),l.sum??"");const m=Vb[l.pill]??l.pill,f=l.dept&&l.dept!==ce?h.depts[l.dept]?.name:"";bn(u.querySelector(".c-meta"),[m,f&&ce!=="yonetim"?`${f} yapacak · bilgi için`:f,l.meta].filter(Boolean).map(L=>`<span>${L}</span>`).join(""));const g=u.querySelector(".c-why");bn(g,l.text);const _=vo.has(l.key);g.hidden=!_;const v=u.querySelector('[data-do="why"]');v.setAttribute("aria-expanded",_),bn(v,_?"Gizle":"Neden?");const p=u.querySelector('[data-do="show"]'),T=l.showLabel?`${Re("list",15)}`:Re("map",17);bn(p,T),p.title=l.showLabel??"Fabrikada göster",p.setAttribute("aria-label",p.title),p.hidden=!l.focus;const M=u.querySelector('[data-do="act"]'),b=ce!=="yonetim"&&l.dept!==ce,U=Of(l.key),R=u.querySelector(".c-req");if(R.hidden=!U,U&&bn(R,Ax(U)),M.hidden=!l.act||b||!!U,l.act&&ma?.key!==l.key){bn(M,Ex(l));const L=`btn ${l.act.cls}`;M.className!==L&&(M.className=L)}}e.children[c]!==u&&e.insertBefore(u,e.children[c]||null)}),ni.length||(e.innerHTML=`<div class="allgood">${Re("check",32)}<b>Her şey yolunda</b>Şu an ilgilenmen gereken bir konu yok.</div>`)}tt("#cards").addEventListener("click",n=>{const t=n.target.closest("[data-do]");if(!t)return;const e=t.closest(".card"),i=ni.find(a=>a.key===e.dataset.key);if(i){if(t.dataset.do==="why")return vo.has(i.key)?vo.delete(i.key):vo.add(i.key),Aa();if(t.dataset.do==="act"){if(i.doer&&i.doer.id!==Lt?.id)return Vo({key:i.key,title:i.title,what:i.act.label,to:i.doer.id,run:i.act.run}),Aa();if(i.act.confirm&&ma?.key!==i.key){ma={key:i.key,until:Date.now()+6e3},t.textContent=i.act.confirm,t.classList.add("armed"),setTimeout(()=>{ma?.key===i.key&&Date.now()>=ma.until&&(ma=null,t._html=null,Aa())},6100);return}ma=null,t._html=null,t.classList.remove("armed"),i.act.run(),yi(),tn()}else Te(i.focus)}});function Te(n){if(n){if(n.shift){pt.clearHighlight(),pt.select({type:"shift",id:"shift"});return}if(n.datasrc){pt.clearHighlight(),pt.select({type:"datasrc",id:"ds"});return}if(n.people){pt.clearHighlight(),pt.select({type:"people",id:"people"});return}if(n.view)return sn(n.view),pt.flyTo(n.view);if(n.plan)return pt.clearHighlight(),pt.select({type:"plan",id:"plan"}),sn("uretim"),pt.flyTo("uretim");if(n.invest)return ur();if(n.purchasing)return sn("satinalma"),pt.clearHighlight(),pt.select({type:"purchasing",id:"p"});if(n.incident)return cr(n.incident);if(n.sales)return xr(n.sales);if(n.time!=null)return Ln(n.time);if(n.whatIf){if(Ao=n.hours,me?.id===n.whatIf){vi=n.hours,Ao=null,ze();return}return pt.clearHighlight(),pt.select({type:"machine",id:n.whatIf},!0)}if(n.cells)return pt.highlightCells(n.cells),pt.select(null),sn("depo"),pt.flyTo("depo");if(n.type==="material"){const t=h.materials[n.code];pt.highlightCells(t.cellIds);const e=[...t.cellIds].sort((i,a)=>h.cells[i].qty-h.cells[a].qty)[0];pt.select({type:"cell",id:e,fromCode:!0},!1),pt.flyTo("depo"),sn("depo");return}pt.clearHighlight(),pt.select(n,!0)}}function yr(){const n=h.sequence.filter(d=>h.workOrders[d].done<h.workOrders[d].qty).length,t=Ra(),e=oe.shortages.filter(d=>d.due||d.wait>0).length,i=Vc(),a=Object.values(h.shipments),s=a.filter(d=>d.status==="ready").length,r=a.filter(d=>d.status==="loading").length,o=(d,m,f,g,_,v,p)=>`<button class="tile" data-go="${d}" title="${g}: ${_} · ${v}"><span class="ic" style="background:${f};color:${p==="var(--muted)"?"var(--text)":p}">${Re(m,17)}</span><div><small>${g}</small><b>${_}</b><em style="color:${p}">${v}</em></div></button>`;bn(tt("#health"),[o("plan","list",oe.late.length?"var(--red-soft)":"var(--green-soft)","Siparişler",oe.late.length?`${oe.late.length} gecikecek`:"Zamanında",`${n} açık sipariş`,oe.late.length?"var(--red)":"var(--green)"),o("uretim","factory",t.running?"var(--green-soft)":"var(--red-soft)","Üretim hattı",t.running?`Çalışıyor · ${rt(t.rate,1)}/saat`:"Hat duruyor",t.running?`Şu an: ${t.wo?.customer??"—"}`:t.reason,t.running?"var(--green)":"var(--red)"),o("depo","box",e?"var(--amber-soft)":"var(--green-soft)","Depo",e?`${e} malzeme eksik`:"Stok yeterli",e?"Plana yetmeyecek":`Bağlı sermaye ${De(i.value)}`,e?"var(--amber)":"var(--muted)"),o("sevkiyat","truck",s?"var(--green-soft)":"var(--blue-soft)","Sevkiyat",s?`${s} araç hazır`:`${r} araç yükleniyor`,`${r} yükleniyor · ${s} hazır`,"var(--muted)")].join(""));const c=h.stats,u=h.claims.filter(d=>!d.done).length,l=[c.delays&&`<b>${c.delays}</b> gecikme önlendi`,c.stops&&`<b>${c.stops}</b> hat duruşu önlendi`,u&&`<b>${u}</b> önlem takipte`,c.maint&&`<b>${c.maint}</b> bakım ayara denk getirildi`,c.failed&&`<b>${c.failed}</b> önlem yetmedi`,c.prevented&&`<b>${c.prevented}</b> arıza önlendi`,c.minfix&&`<b>${c.minfix}</b> min. stok düzeltildi`,c.ahead&&`<b>${c.ahead}</b> sipariş zamanında verildi`,c.layoutM&&`taşıma yolu <b>−${rt(c.layoutM/1e3,1)} km/gün</b>`].filter(Boolean);bn(tt("#aiStat"),l.length?`${Re("check",14)}<span>Bugün: ${l.join(" · ")}</span>`:""),tt("#aiStat").hidden=!l.length,tt("#clock").textContent=lt(),tt("#date").textContent=Po()?`Demo · ${ka()} · 1 sn = ${hs===60?"1 saat":`${hs} dk`}`:`Duraklatıldı · ${ka()}`}const ki=document.createElement("button");ki.className="btn speed-btn";ki.id="pauseBtn";const Ds=()=>{const n=Po();ki.innerHTML=n?'<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>':Re("play",14),ki.title=n?"Duraklat":"Devam et",ki.setAttribute("aria-label",ki.title),ki.classList.toggle("paused",!n),tt("#date").classList.toggle("paused",!n)};tt("#speedBtn").before(ki);ki.addEventListener("click",()=>{Po()?Co():hr(),Ds(),yr()});setTimeout(Ds,0);tt("#speedBtn").addEventListener("click",()=>{const n={1:10,10:60,60:1}[hs]??1;fp(n),tt("#speedBtn").innerHTML=_f(n),tt("#speedBtn").title=n===1?"1 sn = 1 dk":n===10?"1 sn = 10 dk":"1 sn = 1 saat",tt("#date").textContent=`Demo · ${ka()} · 1 sn = ${n===60?"1 saat":`${n} dk`}`});tt("#health").addEventListener("click",n=>{const t=n.target.closest(".tile");if(t){if(t.dataset.go==="plan")return Te({plan:!0});pt.flyTo(t.dataset.go),sn(t.dataset.go)}});function sn(n){document.body.dataset.view=n,document.querySelectorAll("#views button").forEach(t=>{t.classList.toggle("active",t.dataset.view===n),t.setAttribute("aria-current",t.dataset.view===n?"page":"false")})}tt("#tfilter").addEventListener("click",n=>{const t=n.target.closest("[data-tf]");!t||t.disabled||(ga=t.dataset.tf,Aa(),tt("#cards").scrollTop=0)});tt("#views").addEventListener("click",n=>{const t=n.target.closest("button");if(t){if(t.dataset.view==="yatirim")return ur();if(t.dataset.view==="satinalma")return Te({purchasing:!0});if(t.dataset.view==="satis")return xr();if(t.dataset.view==="akis")return Sr();if(t.dataset.view==="calisan")return Te({people:!0});if(t.dataset.view==="gelecek")return sn("gelecek"),Ln(Ge);sn(t.dataset.view),pt.flyTo(t.dataset.view)}});let Uc=null;function pu(n){if(!n.trim())return;const t=n.toLocaleLowerCase("tr-TR");if(/(vardiya|gün sonu|bugün ne oldu|günün özeti|rapor)/.test(t))return tt("#answer").classList.remove("open"),Te({shift:!0});if(/(sabah özeti|günaydın)/.test(t))return Tr(!0);if(/(çalışan|personel|kim ne|kimler|operatör|ekip)/.test(t))return tt("#answer").classList.remove("open"),Te({people:!0});if(/\d[\d.]*\s*(adet|kavanoz|şişe|parça|tane|birim)?\b.*\d+\s*gün|\d+\s*gün.*\d[\d.]*\s*(adet|kavanoz|şişe|parça|tane)/.test(t)||/(satabilir|söz ver|taahhüt|alabilir miyiz|yetişir mi|yetiştirebilir|teslim tarihi ver|sipariş alsak)/.test(t)){const r=Number((t.match(/(\d+)\s*gün/)||[])[1])||null,o=(t.replace(/(\d)\.(\d{3})/g,"$1$2").match(/\d+/g)||[]).map(Number).find(u=>u!==r)||null,c=Object.values(h.products).find(u=>t.includes(u.code.toLocaleLowerCase("tr-TR"))||t.includes(u.name.split(" ")[0].toLocaleLowerCase("tr-TR")));xr({...c?{product:c.code}:{},...o?{qty:o}:{},...r?{days:r}:{},check:!0}),tt("#answer").innerHTML='<div class="who"><span>✦ Asistan</span><button data-close>✕</button></div><div>Satış kontrolünü açtım: kapasite, malzemelerin tedarikçiden gerçek geliş süreleri ve makinelerin arıza geçmişine göre söz verilebilecek tarihi hesapladım.</div>',tt("#answer").classList.remove("open");return}const i=n.match(/(ie[-\s]?)?\d{5}(-b)?[-\s]\d{1,3}\b/i);if(i&&/(nerede|izle|seri|ürün|hangi|geçti|durum|\d)/.test(t)){if(Er(i[0])){const r=Ve.units[ws],o=!r||r.archived?"daha önce tamamlanmış":r.status==="done"?`${lt(r.finishedAt)} tamamlandı`:`şu an ${h.machines[r.cur]?.name} istasyonunda`;tt("#answer").innerHTML=`<div class="who"><span>✦ Asistan</span><button data-close>✕</button></div><div><b>${ws}</b> ${o}. Ürün pasaportunu açtım: geçtiği istasyonlar, operatörler, kullanılan malzemenin rafı ve partisi, beklediği süreler.</div>`,tt("#answer").classList.remove("open")}return}if(/(akış|akis|hatta ne|hattaki|hangi ürün.*(nerede|hatta)|ürünler nerede|izlenebilir)/.test(t)){Sr();const r=vr();tt("#answer").innerHTML=`<div class="who"><span>✦ Asistan</span><button data-close>✕</button></div><div>Hatta şu an <b>${r.stations.filter(o=>o.unit).length} ${Pe}</b> var${r.reason?`, hat duruyor (${r.reason})`:`, her ${rt(r.takt||0,1)} dk'da bir ${Pe} çıkıyor`}. Ürün akışı panelini açtım; bir seri no'ya tıklayınca o ürünün geçmişi açılır.</div>`,tt("#answer").classList.remove("open");return}const a=Sp(n);Uc=a;const s=tt("#answer");s.innerHTML=`<div class="who"><span>✦ Asistan</span><button data-close title="Kapat">✕</button></div><div>${a.text}</div>
    ${a.buttons?.length?`<div class="acts">${a.buttons.map((r,o)=>`<button class="btn ${r.do==="dispatch"?"green":"primary"}" data-b="${o}">${r.label}</button>`).join("")}</div>`:""}`,s.classList.add("open"),a.focus&&Te(a.focus)}tt("#askForm").addEventListener("submit",n=>{n.preventDefault(),pu(tt("#askInput").value)});const Kb=[{k:"ürün akışı akış izlenebilirlik seri hat",label:"Ürün akışı",sub:"Hattaki ürünler ve seri no takibi",ic:"route",go:()=>Sr()},{k:"üretim planı plan gantt termin sıra",label:"Üretim planı",sub:"Siparişlerin tahmini bitişi ve terminleri",ic:"chart",go:()=>Te({plan:!0})},{k:"satınalma sipariş tedarikçi karne",label:"Satınalma",sub:"Sipariş takvimi ve tedarikçi karnesi",ic:"cart",go:()=>Te({purchasing:!0})},{k:"satış söz teklif taahhüt yeni sipariş",label:"Satış kontrolü",sub:"Yeni siparişe söz vermeden önce kontrol",ic:"tag",go:()=>xr()},{k:"yatırım makine al kapasite geri ödeme",label:"Yatırım simülasyonu",sub:"Yeni makine alırsak ne değişir?",ic:"spark",go:()=>ur()},{k:"depo raf stok",label:"Depo",sub:"Raflar ve stok durumu",ic:"box",go:()=>{sn("depo"),pt.flyTo("depo")}},{k:"sevkiyat rampa tır araç",label:"Sevkiyat",sub:"Rampalar ve yüklemeler",ic:"truck",go:()=>{sn("sevkiyat"),pt.flyTo("sevkiyat")}}],uh=n=>String(n).toLocaleLowerCase("tr-TR");let Xi=[],Xn=-1;function Zb(n){const t=uh(n.trim());if(t.length<2)return[];const e=(...s)=>s.some(r=>uh(r).includes(t)),i=[],a=/\d{5}/.test(t)&&du(n.trim().split(/\s+/)[0]);return a&&i.push({ic:"route",type:"Ürün",label:a.serial,sub:`${mi(a.product)} · ${a.customer}`,go:()=>Er(a.serial)}),Object.values(h.workOrders).filter(s=>e(s.id,s.customer)).slice(0,3).forEach(s=>i.push({ic:"clock",type:"Sipariş",label:`${s.customer}`,sub:`${s.id} · ${mi(s.product)} · ${rt(Math.floor(s.done))}/${rt(s.qty)} · termin ${lt(s.due)}`,go:()=>Te({plan:!0})})),Object.values(h.machines).filter(s=>e(s.name,s.id,s.operator)).slice(0,3).forEach(s=>i.push({ic:"factory",type:"Makine",label:s.name,sub:`${$n[s.status].label}${s.stopReason?` · ${s.stopReason}`:""} · ${s.operator}`,go:()=>Te({type:"machine",id:s.id})})),Object.values(h.materials).filter(s=>e(s.name,s.code)).slice(0,4).forEach(s=>{const r=[...s.cellIds].sort((o,c)=>h.cells[c].qty-h.cells[o].qty)[0];i.push({ic:"box",type:"Malzeme",label:s.name,sub:`${rt(on(s.code),1)} ${s.unit}${r?` · Raf ${r}`:""}`,go:()=>Te({type:"material",code:s.code})})}),Object.values(h.suppliers).filter(s=>e(s.name)).slice(0,2).forEach(s=>i.push({ic:"cart",type:"Tedarikçi",label:s.name,sub:`Söz verilen teslim ${hn(s.promisedDays)}`,go:()=>Te({purchasing:!0})})),Kb.filter(s=>e(s.label)||s.k.split(" ").some(r=>r.startsWith(t))).forEach(s=>i.push({ic:s.ic,type:"Sayfa",label:s.label,sub:s.sub,go:s.go})),i.slice(0,8)}function Oc(){const n=tt("#suggest"),t=tt("#askInput").value;if(Xi=Zb(t),!Xi.length){n.hidden=!0,tt("#ask").classList.remove("suggesting");return}Xn=Math.min(Xn,Xi.length-1),n.hidden=!1,tt("#ask").classList.add("suggesting"),n.innerHTML=Xi.map((e,i)=>`<button type="button" role="option" class="sg${i===Xn?" on":""}" data-sg="${i}" aria-selected="${i===Xn}">
    <span class="sg-ic">${Re(e.ic,16)}</span><span class="sg-t"><b>${e.label}</b><small>${e.sub}</small></span><em>${e.type}</em></button>`).join("")+'<div class="sg-foot">↵ ile seç · ya da "<b>Sor</b>" ile asistana sor</div>'}function Ho(){tt("#suggest").hidden=!0,tt("#ask").classList.remove("suggesting"),Xn=-1}function Sf(n){const t=Xi[n];t&&(Ho(),tt("#askInput").value="",tt("#answer").classList.remove("open"),t.go())}tt("#askInput").addEventListener("input",()=>{Xn=-1,Oc()});tt("#askInput").addEventListener("keydown",n=>{if(n.key==="Escape"&&tt("#suggest").hidden){tt("#askInput").blur();return}tt("#suggest").hidden||(n.key==="ArrowDown"?(n.preventDefault(),Xn=(Xn+1)%Xi.length,Oc()):n.key==="ArrowUp"?(n.preventDefault(),Xn=(Xn-1+Xi.length)%Xi.length,Oc()):n.key==="Enter"&&Xn>=0?(n.preventDefault(),Sf(Xn)):n.key==="Escape"&&Ho())});tt("#suggest").addEventListener("mousedown",n=>{const t=n.target.closest("[data-sg]");t&&(n.preventDefault(),Sf(Number(t.dataset.sg)))});tt("#askInput").addEventListener("blur",()=>setTimeout(Ho,120));tt("#askForm").addEventListener("submit",Ho);tt("#chips").addEventListener("click",n=>{const t=n.target.closest("button");t&&(tt("#askInput").value=t.textContent,pu(t.textContent))});tt("#answer").addEventListener("click",n=>{if(n.target.closest("[data-close]")){tt("#answer").classList.remove("open"),pt.clearHighlight();return}const t=n.target.closest("[data-q]");if(t)return tt("#askInput").value=t.dataset.q,pu(t.dataset.q);const e=n.target.closest("[data-b]");if(!e||!Uc)return;const i=Uc.buttons[Number(e.dataset.b)],a=dr(i,i.label);e.disabled=!0,e.textContent=a==="sent"?`${If(Zi(wr(i)?.name??"Sorumlu"))} iletildi`:"Yapıldı",tn()});const Kn=tt("#detail"),Xt=(n,t)=>`<div class="kv"><span>${n}</span><span>${t}</span></div>`,xn=(n,t)=>`<div class="num"><small>${n}</small><b>${t}</b></div>`,We=(n,t)=>`<div class="d-head"><div><h2>${t}</h2>${n?`<div class="d-sub">${n}</div>`:""}</div><button class="close" title="Kapat" aria-label="Kapat">✕</button></div>`,Le=(n,t,e,i)=>`<div class="state" style="background:${n}"><i style="background:${t}"></i><div><b>${e}</b>${i}</div></div>`;let Da=0;function Ef(){if(!me)return"none";const{type:n,id:t}=me;if(n==="machine"){const e=h.machines[t],i=Sn(t);return`m${t}${e.status}${e.stopReason}${e.waitingSpare}${e.plannedMaint}${e.prevAt??""}${Object.values(e.downs).join()}${vi}${wn(e)}${i?`${i.level}${i.worst.value.toFixed(1)}`:""}`}if(n==="cell"){const e=h.cells[t],i=oe.shortages.find(a=>a.code===e.material);return`c${t}${e.material}${i?Math.round(i.at/15)+""+!!i.openPO:""}${h.purchaseOrders.filter(a=>a.code===e.material).map(a=>a.status).join()}`}if(n==="dock"){const e=h.shipments[t];return`d${t}${e.status}${Math.round(e.progress*100)}`}if(n==="plan")return`p${oe.plan.orders.map(e=>e.id+Math.round(e.end/10)).join()}${oe.late.length}${JSON.stringify(h.line.stops)}${oe.shortages.map(e=>e.code+!!e.openPO).join()}`;if(n==="invest")return`i${Da}${h.sequence.join()}`;if(n==="incident"){const e=Dn.find(s=>s.key===t),i=e&&gf(e),a=i&&zo(i);return`in${t}${e?e.chain.length+e.acts.length+Math.round(e.money/1e3):"x"}${h.messages.filter(s=>s.ref?.startsWith(`inc:${t}:`)).map(s=>s.ack).join()}${a?Math.round(a.total)+a.depts.map(s=>s.state).join(""):""}`}return n==="sales"?`sa${br}`:n==="flow"?`fl${hx()}${ws}`:n==="unit"?`un${t}${px(t)}`:n==="purchasing"?`pu${ea().map(e=>e.code+e.status).join()}${h.poHistory.length}${h.purchaseOrders.map(e=>e.status).join()}`:n+t}function ze(){if(yf=Ef(),document.body.classList.toggle("detail-open",!!me),pt.setRightInset(me?390:0),!me){Kn.classList.remove("open");return}Kn.classList.add("open");const{type:n,id:t}=me;let e="";if(n==="plan")e=We("Bugün ve yarın","Üretim planı")+lx();else if(n==="invest")e=cx();else if(n==="purchasing")e=ix();else if(n==="incident")e=sx(t);else if(n==="sales")e=rx();else if(n==="flow")e=fx();else if(n==="unit")e=mx(t);else if(n==="shift")e=ux();else if(n==="people")e=Cx();else if(n==="future")e=vx();else if(n==="datasrc")e=$x();else if(n==="machine")e=Jb(h.machines[t]);else if(n==="cell")e=ex(h.cells[t]);else if(n==="dock"){const i=h.shipments[t],a={loading:["Yükleniyor","var(--amber)","var(--amber-soft)"],ready:["Sevke hazır","var(--green)","var(--green-soft)"],departed:["Yola çıktı","var(--blue)","var(--blue-soft)"],empty:["Araç bekleniyor","var(--muted)","var(--soft)"]}[i.status];e=We(`Sevkiyat · Rampa ${i.dock}`,i.status==="empty"?"Rampa boş":i.customer)+Le(a[2],a[1],a[0],i.status==="empty"?"Yeni araç birazdan yanaşacak.":`${Math.round(i.progress*i.qty)}/${i.qty} palet yüklendi`)+`<div class="bar"><i style="width:${i.progress*100}%;background:${a[1]}"></i></div>
      ${i.status==="ready"?`<div class="primary-act"><button class="btn green big" data-a="dispatch">${As({do:"dispatch"},"Sevk et")}</button></div>`:""}
      <div class="sec">${Xt("Ürün",i.product)}${Xt("Miktar",`${i.qty} palet`)}${Xt("Araç",i.plate)}${Xt("Sevk no",i.id)}</div>`}else n==="lab"&&(e=We("Kalite","Kalite Laboratuvarı")+Le("var(--green-soft)","var(--green)","Normal","Ret oranı hedefin (%2) altında.")+`<div class="sec">${Xt("CMM ölçüm makinesi","Kalibre")}${Xt("Son kalibrasyon","02.12.2026")}</div>`);Kn.innerHTML=e}function Jb(n){const t=Ra().wo,e=n.maint&&h.materials[n.maint.part],i=e?on(e.code):0,a=wn(n),s=Sn(n.id),r={running:s&&(s.level==="warn"||s.level==="alarm")?["Çalışıyor",`${s.worst.key} ${rt(s.worst.value,1)} ${s.worst.unit} · uyarı eşiği ${rt(s.worst.warn,1)}`]:["Çalışıyor","Normal."],idle:["Duruyor",n.stopReason||""],maintenance:["Bakımda",`~${n.maintenanceLeft} dk sonra üretime dönecek.`],fault:["Arızalı",n.stopReason?.includes("alarm")?n.stopReason:`Operatör bildirimi: ${n.stopReason}`]}[n.status],o={idle:n.waitingFor?"":`<button class="btn green big" data-a="start">${As({do:"start",id:n.id},"Makineyi başlat")}</button>`,fault:n.waitingSpare?"":a||!e?`<button class="btn red big" data-a="resolve">${As({do:"resolve",id:n.id},"Bakım ekibini çağır")}</button>`:'<button class="btn red big" data-a="spare">Acil parça siparişi ver</button>'}[n.status]||"",c=n.runMin+n.downMin,u=Ro(n),l=Object.values(h.products).filter(f=>Ce(f.code).includes(n.id)),d=l.filter(f=>Qi(f.code)===n.id).map(f=>f.name),m=e?.cellIds.find(f=>h.cells[f].qty>0);return We(`Üretim hattı · ${n.id}`,n.name)+Le(Ob[n.status],vf[n.status],r[0],r[1])+(o?`<div class="primary-act">${o}</div>`:"")+`
    <div class="sec whatif"><h4>Ne olursa? Bu makine durursa…</h4>
      <div class="seg">${[1,4,24].map(f=>`<button class="${vi===f?"on":""}" data-wi="${f}">${f===24?"1 gün":`${f} saat`}</button>`).join("")}</div>
      ${vi?tx(ks(n.id,vi)):'<p class="hint-txt">Süre seç: hangi siparişlerin gecikeceği ve kaç ₺ kaybedileceği hesaplansın.</p>'}
    </div>
    <div class="sec"><h4>Bakım & yedek parça</h4>
      ${n.maint?Xt("Sonraki periyodik bakım",`${lt(u)} <small>(${u-h.minute<=0?"gecikti":`${he(u-h.minute)} sonra`})</small>`)+Xt("Bakım süresi",`${n.maint.dur} dk`):Xt("Bakım planı","tanımlı değil")}
      ${e?Xt("Gereken parça",`${e.name} × ${n.maint.qty}`)+Xt("Depoda",a?`<span class="loc" data-cell="${m}">${m} · ${rt(i)} adet</span>`:`<b style="color:var(--red)">yok</b> · ${e.supplier} ort. ${qi(Mn(e.code).avg)} getiriyor`):""}
      ${n.plannedMaint?Xt("Plan","bir sonraki ürün değişim ayarında ✓"):""}
      ${n.prevAt!=null?Xt("Önleyici bakım",`${lt(n.prevAt)} · ${n.prevBy??"Bakım"}`):""}
      ${e&&!a&&!n.waitingSpare&&n.status!=="fault"?'<div class="inline"><button class="btn primary" data-a="orderpart">Parçayı sipariş ver</button></div>':""}
    </div>
    ${Qb(n)}
    ${n.status==="fault"?Af({down:[n.id],key:`ariza-${n.id}`}):""}
    <div class="sec"><h4>Bu vardiya</h4><div class="nums">${xn("Kullanılabilirlik",`%${rt(n.runMin/c*100)}`)}${xn("Duruş",`${n.downMin} dk`)}${xn("Güç",`${n.power} kW`)}</div>
      ${Object.entries(n.downs).map(([f,g])=>Xt(f,`${g} dk`)).join("")}</div>
    <div class="sec">${Xt("Kullanan ürünler",l.map(f=>f.name).join(", ")||"—")}${d.length?Xt("Darboğaz olduğu ürünler",`<b style="color:var(--red)">${d.join(", ")}</b>`):""}${Xt("Operatör",n.operator)}${Xt("Şu anki iş",t?`${t.id} · ${t.customer}`:"—")}</div>
    <div class="aibox"><div class="tag">${Sn(n.id)?"Operatör + sensör":"Sensörsüz takip"}</div><p>${Sn(n.id)?"Duruş bildirimi operatör tabletinden, sapma uyarısı makine sensöründen gelir.":"Durum operatörün tabletten tek dokunuşla verdiği bildirimden gelir."}</p>
      ${n.status==="running"?`<div class="inline" style="flex-wrap:wrap">${["Arıza","Malzeme bekleme","Kalite sorunu"].map(f=>`<button class="btn" data-report="${f}">${f}</button>`).join("")}</div><small style="color:var(--muted)">Demo: operatör bildirimi gönder</small>`:""}
      <button class="side-link" data-optab="${n.id}" style="border:none;padding:8px 0 0">Operatör tabletini göster <span>›</span></button>
    </div>`}function Qb(n){const t=Sn(n.id);if(!t)return"";const e=(r,o,c,u,l)=>{const d=Math.max(4,Math.min(100,o/l*100)),m=o>=l?"var(--red)":o>=u?"var(--amber)":"var(--green)";return`<div class="sens-row"><span>${r}</span><div class="bar"><i style="width:${d}%;background:${m}"></i></div><b>${rt(o,1)} ${c}</b></div>`},i=t.level==="warn"||t.level==="alarm",a=i?ar(n.id):null,s=a?{do:"preventive",id:n.id,at:a.slot.at,deadline:a.deadline}:null;return`<div class="sec"><h4>Makine sensörü</h4>
    ${e("Titreşim",t.now.vib,"mm/s",t.lim.vibWarn,t.lim.vibAlarm)}
    ${e("Sıcaklık",t.now.temp,"°C",t.lim.tempWarn,t.lim.tempAlarm)}
    ${e("Akım",t.now.amp,"A",t.lim.ampWarn,t.lim.ampAlarm)}
    <p class="hint-txt">${i?`${t.worst.key} uyarı eşiğinde (${rt(t.worst.value,1)} ${t.worst.unit}, eşik ${rt(t.worst.warn,1)}). ${t.hoursToAlarm!=null?`Bu eğilimle yaklaşık ${rt(t.hoursToAlarm,1)} saat içinde alarm.`:""} ${n.prevAt!=null?`Önleyici bakım ${lt(n.prevAt)} için planlandı.`:`Bakım en geç ${lt(a.deadline)}.`}`:"Titreşim, sıcaklık ve akım eşiklerin altında."}</p>
    ${i&&n.prevAt==null&&n.status==="running"?`<div class="inline"><button class="btn ai" data-a="preventive">${As(s,"Bakımı planla")}</button></div>`:""}
  </div>`}let hi=null;function ls(){let n=tt("#opTab");if(!hi){n?.remove();return}n||(n=document.createElement("div"),n.id="opTab",n.setAttribute("role","dialog"),n.setAttribute("aria-label","Operatör tableti"),document.body.append(n));const t=h.machines[hi],e=$n[t.status],i=$e();n.innerHTML=`<div class="op-dev">
    <div class="op-top"><span>${t.name}</span><button data-op="x" aria-label="Kapat">✕</button></div>
    <div class="op-who">${t.operator} · ${lt()}</div>
    <div class="op-st" style="--c:${e.color}"><i></i>${e.label}${t.stopReason?`<small>${t.stopReason}</small>`:""}</div>
    <div class="op-job">${i?`${i.id} · ${i.customer}<small>${rt(i.done)}/${rt(i.qty)} ${Pe}</small>`:"Atanmış iş yok"}</div>
    <div class="op-btns">
      <button data-op="run" class="g" ${t.status==="running"?"disabled":""}>Çalışıyor</button>
      <button data-op="Malzeme bekleme" class="a">Malzeme yok</button>
      <button data-op="Arıza" class="r">Arıza</button>
      <button data-op="Kalite sorunu" class="b">Kalite sorunu</button>
    </div>
    <p class="op-foot">Bu ekran istasyondaki tablette ya da telefonda açılır. Basılan düğme ERP'ye duruş kaydı olarak yazılır; yönetici ekranı anında güncellenir.</p>
  </div>`}document.addEventListener("click",n=>{const t=n.target.closest("[data-optab]");if(t)return hi=t.dataset.optab,ls();const e=n.target.closest("[data-op]");if(!e){n.target.id==="opTab"&&(hi=null,ls());return}const i=e.dataset.op;if(i==="x"?hi=null:i==="run"?kt.start(hi):kt.report(hi,i),yi(),tn(),ls(),Fe>=0&&i==="Arıza"){const a=tt('#tour [data-t="act"]');a&&a.click()}});function tx(n){return n.uses.length?n.affected.length?`<div class="wi">
    <div class="wi-total"><small>Tahmini toplam etki</small><b>${De(n.total)}</b></div>
    ${Xt(`Hat duruş maliyeti (${rt(n.lostHours,1)} sa)`,De(n.lineCost))}
    ${Xt("Gecikme cezaları (sözleşme)",De(n.penalty))}
    ${n.lostMargin?Xt(`Telafi edilemeyen kapasite (hat %${rt(n.util*100)} dolu)`,De(n.lostMargin)):""}
    <div class="wi-orders">${n.affected.map(t=>`<div><span>${t.w.customer}</span><span>+${he(t.delta)}${t.late>0?` <b class="late">termin kaçar (${he(t.late)})</b>`:" ✓ yetişir"}</span></div>`).join("")}</div>
    ${n.part?`<p class="hint-txt">Arıza yedek parça gerektirirse: ${n.part.name} ${n.partStock>=1?`depoda var (${rt(n.partStock)})`:`<b style="color:var(--red)">depoda yok</b>, ortalama ${qi((n.partLead??24)/24)} gelir`}.</p>`:""}
  </div>`:`<div class="wi ok"><b>Etki yok</b><p>Açık iş emirleri bu sürede ${n.m.name}'nı kullanmıyor veya tampon yeterli.</p></div>`:'<p class="hint-txt">Bu makine hiçbir ürünün rotasında yok; durması üretimi etkilemez.</p>'}function ex(n){const t=`Depo · Raf ${n.rack} · Göz ${String(n.bay).padStart(2,"0")} · Kat ${n.level}`;if(!n.material)return We(t,"Boş göz")+Le("var(--soft)","var(--muted)","Boş","Yeni malzeme yerleştirilebilir.");const e=h.materials[n.material],i=oe.shortages.find(g=>g.code===e.code),a=h.purchaseOrders.find(g=>g.code===e.code&&g.status!=="Teslim alındı"),s=Eh()[e.code]||0,r=e.idleDays>=us&&!["Mamul","Yedek Parça"].includes(e.cat),o=Object.values(h.machines).filter(g=>g.maint?.part===e.code).map(g=>g.name),c=Sh(e.code),u=a?Le("var(--blue-soft)","var(--blue)","Sipariş yolda",`${a.id} · ${rt(a.qty)} ${e.unit}, ${a.status==="Yolda"?`${an(h.minute+a.eta)} gelecek`:"boşaltılıyor"}.`):i?Le("var(--amber-soft)","var(--amber)",`${an(i.at)} yetmeyecek`,`Açık siparişlerin tamamı için ${rt(i.deficit,1)} ${e.unit} eksik; ilk yetmeyen ${i.wo} (${Ms(i.wo)}). ${Mf(i.orderBy).replace(/^./,g=>g.toLocaleUpperCase("tr-TR"))}.`):r?Le("var(--soft)","#9aa3ad","Ölü stok",`${e.idleDays} gündür hareket yok, ${De(on(e.code)*e.price)} bağlı.`):o.length?Le("var(--ai-soft)","var(--ai)","Yedek parça",`${o.join(", ")} bakım ve arızaları için.`):c!=null&&c<=7?Le("var(--amber-soft)","var(--amber)",`~${c} gün sonra biter`,`Açık siparişler bugün için yetiyor ama yeni sipariş verilmezse talep tahminine göre ~${c} günde biter. Sipariş zamanı Satınalma takviminde.`):Le("var(--green-soft)","var(--green)","Plan için yeterli",c!=null?`Yeni sipariş verilmezse talep tahminine göre ~${c} gün yeter.`:"Önümüzdeki 30 günlük talebe yeter."),l=i?.at??ea().find(g=>g.code===e.code)?.needAt,d=ta(e.code,l??h.minute).length?fr(ta(e.code,l??h.minute)).best.supplier:e.supplier,m=ps(e.code,i?.deficit??0,d),f=m.qty;return We(t,e.name)+u+`
    <div class="sec"><div class="nums">${xn("Bu gözde",`<span data-k="cq">${rt(n.qty,1)}</span>`)}${xn("Toplam",`<span data-k="ct">${rt(on(e.code),1)}</span>`)}${xn("Günlük kullanım",rt(s,1))}</div></div>
    ${!a&&!r?`<div class="primary-act"><button class="btn ${i?"primary":""} big" data-a="order" data-q="${f}" data-sup="${d}">${As({do:"order"},`${rt(f)} ${e.unit} sipariş ver`)} · ${d}</button><small class="hint">${m.days?`≈ ${rt(m.days,0)} günlük ihtiyaç (tedarik süresi + 3 gün güvenlik)`:"Palet kapasitesi kadar"}</small></div>`:""}
    ${nx(e,l,f)}
    <div class="sec"><h4>Bu malzemenin rafları</h4>${e.cellIds.map(g=>`<span class="loc ${g===n.id?"cur":""}" data-cell="${g}">${g}</span>`).join("")}</div>
    <details class="more"><summary>Elle stok hareketi ve detaylar</summary>
      <div class="inline"><input type="number" id="amt" value="${Math.max(1,Math.round(e.cap*.1))}" min="1" />
      <button class="btn" data-a="in">+ Giriş</button><button class="btn" data-a="out">− Çıkış</button></div>
      ${Xt("Stok kodu",e.code)}${Xt("Minimum stok",`${rt(e.min)} ${e.unit}`)}${Xt("Birim fiyat",`₺${rt(e.price,2)}`)}${Xt("Son hareket",`${e.idleDays} gün önce`)}
    </details>`}function nx(n,t,e){const i=ta(n.code,t);if(!i.length)return"";const{best:a}=fr(i),s=Math.max(...i.map(o=>o.max),1),r=h.purchaseOrders.find(o=>o.code===n.code&&o.status!=="Teslim alındı");return`<div class="sec"><h4>Tedarikçiler · gerçek teslim süreleri</h4>
    ${r?`<div class="dq warn" style="margin-top:0"><b>Sipariş zaten yolda: ${r.id}</b><span>${rt(r.qty)} ${n.unit} · ${r.supplier} · beklenen geliş ${lt(r.expected??h.minute+r.eta)}. Aşağıdaki butonlar <b>ek</b> sipariş verir.</span></div>`:""}
    ${i.map(o=>`<div class="sup-row ${o===a?"best":""}">
      <div class="sup-top"><b>${o.supplier}</b>${o.main?'<span class="tag-s">ana</span>':""}${o===a&&t?'<span class="tag-s rec">önerilen</span>':""}<span class="sup-avg">ort. ${hn(o.avg)}</span></div>
      <div class="sup-bar"><i style="left:${o.min/s*100}%;width:${Math.max(1.5,(o.max-o.min)/s*100)}%"></i><em style="left:${o.avg/s*100}%"></em><u style="left:${Math.min(100,o.promised/s*100)}%" title="söz verilen"></u></div>
      <small>${o.n?`${o.n} sipariş · en hızlı ${hn(o.min)}, en yavaş ${hn(o.max)} · söz ${hn(o.promised)} · %${o.onTime} zamanında`:"geçmiş yok, söz verilen süre kullanılıyor"}${o.priceDelta?` · fiyat +%${o.priceDelta}`:""}${t?` · ${o.inTime?`<span style="color:var(--green)">${lt(o.arrive)} gelir ✓</span>`:'<span style="color:var(--red)">yetişmez</span>'}`:""}</small>
      <div class="inline"><button class="btn ${o===a&&t&&!r?"primary":""}" data-a="order" data-q="${e}" data-sup="${o.supplier}">${As({do:"order"},`${r?"Ek sipariş: ":""}${rt(e)} ${n.unit} sipariş ver`)}</button></div>
    </div>`).join("")}
    ${i[0].last?.length?`<details class="more"><summary>Son teslimatlar (${i[0].supplier})</summary>${i[0].last.map(o=>Xt(`${o.id}${o.live?" · canlı":""}`,`${ds(o.ordered)} → ${hn(o.days)}`)).join("")}</details>`:""}
  </div>`}function ix(){const n=ea(),t=n.filter(s=>s.status==="now"||s.status==="late"),e={late:["Geç kalındı","var(--red)"],now:["Şimdi","var(--ai)"],soon:["Yakında","var(--amber)"],ok:["Planlı","var(--green)"]},i=vp(),a=Math.max(...i.map(s=>Math.max(s.avg,s.s.promisedDays)),1);return We("Satınalma","Sipariş takvimi")+Le(t.length?"var(--ai-soft)":"var(--green-soft)",t.length?"var(--ai)":"var(--green)",t.length?`${t.length} malzeme için sipariş zamanı geldi`:"Şu an sipariş verilmesi gereken malzeme yok","Her malzemenin ne zaman biteceği (açık iş emirleri + talep tahmini) ile tedarikçinin geçmişteki gerçek teslim süresi karşılaştırılır.")+`
    <div class="sec"><h4>En geç sipariş tarihleri</h4>
      ${n.slice(0,12).map(s=>`<div class="po-row" data-mat="${s.code}">
        <span class="chip-s" style="background:${e[s.status][1]}">${e[s.status][0]}</span>
        <div><b>${s.m.name}</b><small>${lt(s.needAt)} biter · ${s.main.supplier} ort. ${hn(s.main.avg)} · en geç ${s.status==="late"?'<b style="color:var(--red)">geçti</b>':lt(s.latest)}${s.alt?` · alternatif ${s.alt.supplier} ${hn(s.alt.avg)}`:""}</small></div>
      </div>`).join("")||'<p class="hint-txt">30 gün içinde biten malzeme yok.</p>'}
    </div>
    <div class="sec"><h4>Tedarikçi karnesi (gerçek ↔ söz verilen)</h4>
      ${i.map(s=>`<div class="score-row">
        <div class="sup-top"><b>${s.s.name}</b><span class="sup-avg ${s.delay>.5?"bad":""}">${s.delay>.05?`+${hn(s.delay)} geç`:"sözünde"}</span></div>
        <div class="sup-bar"><i style="left:0;width:${s.avg/a*100}%"></i><u style="left:${s.s.promisedDays/a*100}%"></u></div>
        <small>ort. ${hn(s.avg)} · söz ${hn(s.s.promisedDays)} · %${s.onTime} zamanında · ${s.n} sipariş${s.live?` (${s.live} canlı)`:""}</small>
      </div>`).join("")}
    </div>
    <p class="hint-txt">Kaynak: satinalma_gecmisi.csv (ERP satınalma siparişleri + mal kabul tarihleri). Yeni teslimatlar geldikçe ortalamalar güncellenir. Planlama ERP'deki "söz verilen" süreyi değil gerçekleşen süreyi kullanır.</p>`}const Nc=`ft:${Li}:user`,wf=!0;let Lt=wf?h.people.find(n=>n.role==="patron")||null:h.people.find(n=>n.id===sessionStorage.getItem(Nc))||null,ce=Lt?Lt.role==="patron"?"yonetim":Lt.role==="yonetici"?Lt.dept:"personel":"yonetim",Dn=[],lr=[];const Ss=n=>n==="sistem"?`${Re("spark",13)} Fabwina`:`${Re(zb[n]??"users",13)} ${h.depts[n]?.name??n}`;function Tf(n,t=!1){const i=[...new Set([...n.down||[],...String(n.key||"").split("-").slice(1)])].map(s=>h.machines[s]?.faultAt).filter(s=>s!=null),a=i.length?`:${Math.max(...i)}`:"";[...new Set(n.acts.map(s=>s.dept))].forEach(s=>{const r=[...n.acts.filter(o=>o.dept===s).map(o=>o.text),...n.chain.filter(o=>o.dept===s).map(o=>o.text)];kt.notify("sistem",s,`${n.causeTxt}: ${n.title}`,r.join(" "),`inc:${n.key}:${s}${a}${t?`:${h.minute}`:""}`,"error")})}function ax(n){const t=(n.acts.find(i=>i.label)||n.acts[0]).dept,e=n.acts.map(i=>i.dept===t?i.text:`${Ss(i.dept)}: ${i.text}`).join(" ");kt.notify("sistem",t,`Öngörü: ${n.title}`,e,`risk:${n.key}:${t}`,"warn")}function sx(n){const t=Dn.find(s=>s.key===n);if(!t)return We("Departmanlar arası","Plan güncellendi")+Le("var(--green-soft)","var(--green)","Şu anki plana göre zamanında",'Bu olayın etkilediği siparişler güncel planda termine yetişiyor. Yeni bir duruş olursa sistem tekrar uyarır; sonuç sol üstte "takipte" olarak izleniyor.');const e=h.messages.filter(s=>s.ref?.startsWith(`inc:${t.key}:`)),i=s=>{const r=e.find(o=>o.to===s);return r?r.ack?`<span class="ack ok">✓ üstlendi (${r.ackAt-r.at} dk)</span>`:`<span class="ack wait">bekliyor · ${h.minute-r.at} dk</span>`:'<span class="ack none">bildirilmedi</span>'},a=_r(t);return We(`Sebep: ${t.causeTxt}`,xf(t))+Le(a?"var(--amber-soft)":"var(--red-soft)",a?"var(--amber)":"var(--red)",t.money>=1?`Tahmini kayıp ${De(t.money)}`:"Sözleşme cezası yok, termin kayıyor",`${t.orders.length} sipariş termini kaçırıyor${t.others.length?`, ${t.others.length} sipariş kayıyor`:""}.${a?" Etkisi küçük, departmanlara alarm gönderilmedi.":" Her departmana kendi görevi iletildi."}`)+`
    <div class="sec"><h4>Ne yapılmalı?</h4>
      ${t.acts.map((s,r)=>`<div class="task"><div class="task-top"><span class="dchip">${Ss(s.dept)}</span>${i(s.dept)}</div><p>${s.text}</p>${s.label?`<button class="btn primary" data-iact="${r}">${s.label}</button>`:""}</div>`).join("")}
    </div>
    <div class="sec"><h4>Neler etkileniyor?</h4><div class="chain">${t.chain.map(s=>`<div class="link"><span class="dchip">${Ss(s.dept)}</span><p>${s.text}</p></div>`).join("")}</div></div>
    ${Af(t)}
    <div class="primary-act"><button class="btn big" data-inotify>Tüm departmanlara yeniden bildir</button></div>
    <p class="hint-txt">Üstlenilmeyen görevler ${h.config.yanitsiz_uyari_dk??90} dakika sonra yönetime "iletişim kopukluğu" olarak düşer.</p>`}function Af(n){const t=n?.down?.length===1&&Ib(n.down[0])||gf(n),e=t&&zo(t);if(!e)return"";const i={done:"harekete geçti",acked:"üstlendi",waiting:"bekliyor",unaware:"habersiz"};return`<div class="sec"><h4>Bilgi gecikmesinin maliyeti</h4>
    <p class="hint-txt" style="margin-top:0">Standart tepki ${e.std} dk. Geç kalan kritik iş hattı uzatır; tutarlar tahminidir.</p>
    <div class="lag">${e.depts.map(a=>`<div class="lag-row"><span>${Ss(a.d)}</span><b>${i[a.state]}</b><small>${a.notified!=null?`haber ${lt(a.notified)}`:"henüz bildirilmedi"}${a.acked!=null?` · üstlenme ${lt(a.acked)}`:""}${a.totalLag?` · ${he(a.totalLag)} gecikme`:""}</small></div>`).join("")}</div>
    ${e.comps.length?e.comps.map(a=>Xt(a.label,De(a.amount))).join(""):Xt("Ek maliyet","şu an yok")}
    ${Xt("Toplam",e.total?`<b>${De(e.total)}</b>`:"₺0")}
  </div>`}function cr(n){pt.clearHighlight(),pt.select({type:"incident",id:n})}let Es=null,Ci=null,br=0;function kf(){const n=h.config.satis_ornegi||{},t=h.products[n.urun]||Object.values(h.products)[0];return{customer:n.musteri||Object.values(h.customers).find(e=>e.priority==="A")?.name||"",product:t.code,qty:n.miktar||Math.round(t.rate*24*5/100)*100,days:n.gun||6,hour:17}}function mu(){const n=Es,t=Math.floor(h.minute/1440)*1440+n.days*1440+n.hour*60;return{customer:n.customer||"Yeni müşteri",product:n.product,qty:Math.max(1,Number(n.qty)||1),due:t}}function Rf(){Es={customer:tt("#sCust").value.trim(),product:tt("#sProd").value,qty:Number(tt("#sQty").value),days:Number(tt("#sDays").value),hour:Number(tt("#sHour").value)}}function xr(n){const{check:t,...e}=n||{};Es={...Es||kf(),...e},t&&(Ci=Th(mu())),br++,sn("satis"),pt.clearHighlight(),me?.type==="sales"?ze():pt.select({type:"sales",id:"s"})}function rx(){const n=Es||(Es=kf()),t=h.config.birim_adi||"adet";let e="";if(Ci?.error)e=Le("var(--red-soft)","var(--red)","Hesaplanamadı",Ci.error);else if(Ci){const i=Ci,a=i.wo,s=lt(a.due),r={ok:["var(--green-soft)","var(--green)","Söz verilebilir",`${rt(a.qty)} ${t}, ${s} tarihine arıza payı ve malzeme dahil güvenle yetişir.`],risky:["var(--amber-soft)","var(--amber)","Riskli söz",`İyimser planda yetişir (${lt(i.optEnd)}), ama arıza payı ve malzeme tedarik süresi hesaba katılınca güvenli bitiş ${lt(i.safeEnd)}.`],no:["var(--red-soft)","var(--red)","Bu tarihte söz verilemez",`Güvenli bitiş ${lt(i.safeEnd)}; termine kadar güvenle ${i.unitsSafe?`yalnızca ${rt(i.unitsSafe)} ${t} hazır olur`:"hiçbiri hazır olmaz"}.`]}[i.verdict],o=Math.ceil((i.safeEnd+60)/60)*60,c=u=>u.avg<1?`${rt(u.avg*24,1)} saatte`:`${rt(u.avg,1)} günde`;e=Le(r[0],r[1],r[2],r[3])+`
      <div class="sec"><div class="nums">${xn("İyimser bitiş",lt(i.optEnd))}${xn("Güvenli bitiş",lt(i.safeEnd))}${xn("Termine güvenle",`${rt(i.unitsSafe)}`)}</div></div>
      <div class="sec"><h4>Neden? (departmanların verisi)</h4>
        ${Xt("🏭 Üretim",`rota çalışırlık %${rt(i.routeAvail*100,1)}, arıza tamponu ${he(i.buffer)}`)}
        ${i.weak.length?Xt("🔧 Bakım",i.weak.map(u=>`${u.m.name} 90 günde ${u.count} arıza`).join(", ")):""}
        ${i.spareRisks.length?Xt("🔧 Yedek parça",`<span style="color:var(--red)">${i.spareRisks.map(u=>`${u.m.name}: ${u.part?.name} yok (${rt(u.spareLead,1)} gün)`).join(", ")}</span>`):""}
        ${i.matIssues.length?i.matIssues.map(u=>Xt(u.m.name,`${rt(u.short)} ${u.m.unit} eksik · ${u.st.supplier} ${c(u.st)} getiriyor → ${lt(u.ready)}`)).join(""):Xt("🛒 Malzeme","stok + yoldaki siparişler yeterli ✓")}
      </div>
      <div class="sec"><h4>Seçenekler</h4>
        ${i.verdict==="ok"?`<button class="btn green big" data-sopt="asis">Onayla: ${rt(a.qty)} ${t}, ${s}</button>`:""}
        ${i.verdict!=="ok"?`<button class="btn primary big" data-sopt="safe">Güvenli tarihle onayla: ${lt(o)}</button>`:""}
        ${i.unitsSafe>0&&i.unitsSafe<a.qty&&i.verdict!=="ok"?`<button class="btn big" data-sopt="split">Kısmi teslim: ${rt(i.unitsSafe)} ${t} ${s} + ${rt(a.qty-i.unitsSafe)} ${t} ${lt(o)}</button>`:""}
        ${i.verdict!=="ok"&&i.prio.ok?`<button class="btn big" data-sopt="prio">Öncelik vererek onayla (${s})</button>
          <p class="hint-txt">Öncelik verilirse etkilenenler: ${i.prio.impact.map(u=>`${u.w.customer} +${he(u.delta)}${u.newlyLate?' <b style="color:var(--red)">termin kaçar</b>':""}`).join(", ")||"yok"}.</p>`:""}
        ${i.verdict==="risky"?`<button class="btn big" data-sopt="asis">Riski kabul ederek ${s} onayla</button>`:""}
      </div>
      <p class="hint-txt">${Lt?.dept==="satis"?"Onaylanınca iş emri ERP'ye girer; Üretim, Satınalma, Depo, Sevkiyat ve gerekirse Bakım'a kendi görevi otomatik iletilir.":`Seçtiğin seçenek <b>Satış departmanına (${Bn("satis")?.name??"Satış"})</b> teklif olarak iletilir; müşteriyle teyit edip iş emrini onlar açar. Buradan doğrudan satış emri verilmez.`}</p>`}return We("Satış · söz vermeden önce","Bu siparişi alabilir miyiz?")+`
    <div class="sform">
      <label>Müşteri<input id="sCust" list="custList" value="${n.customer}" /></label>
      <datalist id="custList">${Object.values(h.customers).map(i=>`<option value="${i.name}">${i.priority} müşteri</option>`).join("")}</datalist>
      <label>Ürün<select id="sProd">${Object.values(h.products).filter(i=>i.rate>0).map(i=>`<option value="${i.code}" ${i.code===n.product?"selected":""}>${i.name}</option>`).join("")}</select></label>
      <div class="srow"><label>Miktar<input id="sQty" type="number" min="1" value="${n.qty}" /></label>
      <label>Kaç gün sonra<input id="sDays" type="number" min="0" value="${n.days}" /></label>
      <label>Saat<input id="sHour" type="number" min="0" max="23" value="${n.hour}" /></label></div>
      <button class="btn ai big" data-scheck>✦ Kapasite, malzeme ve riski kontrol et</button>
    </div>${e}`}function ox(n){Rf();const t=mu(),e=Ci;if(!e||e.error)return;const i=Lt?.dept==="satis"?null:Bn("satis");if(i){const a=h.products[t.product].name;return Vo({key:`sale-${t.customer}-${t.product}-${t.qty}`,title:`Sipariş teklifi: ${t.customer}, ${rt(t.qty)} ${a}`,what:"Satış'a iletildi",to:i.id,run:()=>dh(n,t,e)}),Ci=null,br++,ze()}dh(n,t,e)}function dh(n,t,e){const i=Math.ceil((e.safeEnd+60)/60)*60,a=n==="safe"?i:t.due,s=kt.addOrder({...t,due:a,position:n==="prio"?e.prio.pos:null});n==="split"&&kt.splitOrder(s,e.unitsSafe,i);const r=h.products[t.product].name;kt.notify("satis","uretim",`Yeni sipariş: ${t.customer}`,`${s}: ${rt(t.qty)} ${r}, termin ${lt(a)}${n==="split"?` (kısmi: ${rt(e.unitsSafe)} adet ${lt(t.due)})`:""}${n==="prio"?", öncelikli":""}. Üretim planına eklendi.`,`sale-${s}-u`),e.matIssues.length&&kt.notify("satis","satinalma",`Yeni sipariş için malzeme: ${t.customer}`,e.matIssues.map(o=>`${o.m.name}: ${rt(o.short)} ${o.m.unit} eksik (${o.st.supplier})`).join("; ")+". Sipariş zamanı kartlarına eklendi.",`sale-${s}-s`,"warn"),kt.notify("satis","depo",`Malzeme rezervasyonu: ${s}`,`${r} × ${rt(t.qty)} için reçete malzemeleri ayrılsın.`,`sale-${s}-d`),kt.notify("satis","sevkiyat",`Araç planla: ${t.customer}`,`${s} için ${lt(a)} sevkiyat randevusu.`,`sale-${s}-v`),(e.weak.length||e.spareRisks.length)&&kt.notify("satis","bakim",`Riskli rota: ${s}`,`Siparişin rotasında: ${[...e.weak.map(o=>`${o.m.name} (${o.count} arıza)`),...e.spareRisks.map(o=>`${o.m.name} için ${o.part?.name} yok`)].join(", ")}. Önleyici bakım önerilir.`,`sale-${s}-b`,"warn"),n==="prio"&&e.prio.impact.filter(o=>o.newlyLate).forEach(o=>kt.notify("uretim","satis",`Öncelik etkisi: ${o.w.customer}`,`${s} öne alındığı için ${o.w.customer} siparişi ${he(o.delta)} kayıyor; müşteriye bilgi verilmeli.`,`prio-${s}-${o.id}`,"warn")),ci({level:"success",title:"Sipariş onaylandı",text:`${s} · ${t.customer}. İlgili departmanlara bildirildi.`}),Ci=null,br++,wa(),yi(),tn(),ze()}function Mr(){const n=h.messages.filter(i=>ce==="yonetim"?i.to==="yonetim":i.to===ce).slice(0,30),t=n.filter(i=>!i.ack).length;tt("#inboxCount").textContent=t?String(t):"",bn(tt("#inboxList"),""+(n.map(i=>`<div class="msg ${i.level} ${i.ack?"acked":""}">
      <div class="msg-top"><span>${Ss(i.from)} → ${Ss(i.to)}</span><time>${lt(i.at)}</time></div>
      <b>${i.title}</b><p>${i.text}</p>
      <div class="acts">${i.ack?`<small>✓ ${i.ackAt-i.at} dk sonra üstlenildi</small>`:`<button class="btn primary" data-ack="${i.id}">Üstlendim</button>`}${i.ref?.startsWith("inc:")?`<button class="link" data-openinc="${i.ref.split(":")[1]}">Olayı aç →</button>`:""}</div>
    </div>`).join("")||`<p class="hint-txt">${ce==="yonetim"?`Yönetime gelen mesaj yok. Departmanlar kendi uyarılarını üstlenir; ${h.config.yanitsiz_uyari_dk??90} dk içinde üstlenilmeyen uyarı buraya düşer.`:"Bu departmana mesaj yok."}</p>`))}tt("#inboxList").addEventListener("click",n=>{const t=n.target.closest("[data-ack]");if(t)return kt.ack(Number(t.dataset.ack)),Mr(),tn();const e=n.target.closest("[data-openinc]");if(e)return cr(e.dataset.openinc);const i=n.target.closest("[data-role]");i&&Go(i.dataset.role)});function Go(n){n==="yonetim"&&(Lt&&Lt.role!=="patron"||(ce=n,localStorage.setItem("fabrika:role",n),tt("#roleSel").value=n,tt("#todoTitle").textContent=n==="yonetim"?"Yapılacaklar":`${h.depts[n]?.name} · işlerim`,n&&(Mr(),tn())))}tt("#roleSel").innerHTML=Object.values(h.depts).map(n=>`<option value="${n.code}">${n.code==="yonetim"?"Yönetim (tümü)":n.name}</option>`).join("");tt("#roleSel").value=ce;tt("#roleSel").addEventListener("change",n=>Go(n.target.value));tt("#todoTitle").textContent=ce==="yonetim"?"Yapılacaklar":ce==="personel"?"İşlerim":`${h.depts[ce]?.name} · işlerim`;document.body.classList.toggle("staff",ce==="personel");function lx(){const n=h.minute,t=oe.plan.orders,e=Math.max(...t.map(o=>Math.max(o.end,o.due)),n+60)+30,i=o=>`${(o-n)/(e-n)*100}%`,a=[];for(let o=Math.ceil(n/240)*240;o<e;o+=240)a.push(`<span class="tick" style="left:${i(o)}">${lt(o)}</span>`);const s=Ra(),r=Object.entries(s.stops);return`
    ${Le(oe.late.length?"var(--red-soft)":"var(--green-soft)",oe.late.length?"var(--red)":"var(--green)",oe.late.length?`${oe.late.length} sipariş gecikme riski taşıyor`:"Tüm siparişler zamanında","Rota süreleri, ürün değişim ayarları, stok ve yoldaki siparişler hesaba katıldı.")}
    <div class="gantt"><div class="axis">${a.join("")}</div>
      ${t.map(o=>{const c=h.workOrders[o.id];return`<div class="g-row"><div class="g-name"><b>${c.customer}</b><small>${c.id} · ${rt(c.qty-c.done)} ${Pe} · bitiş ${lt(o.end)}</small></div>
          <div class="g-track"><i class="g-bar ${o.late>0?"late":""}" style="left:${i(o.start)};width:calc(${i(o.end)} - ${i(o.start)})"></i><i class="g-due" style="left:${i(o.due)}" title="Termin ${lt(o.due)}"></i></div></div>`}).join("")}
      <div class="g-legend"><span><i class="g-bar"></i>Tahmini üretim</span><span><i class="g-bar late"></i>Gecikecek</span><span><i class="g-due"></i>Termin</span></div>
    </div>
    ${oe.late.filter(o=>o.fix).map(o=>`<div class="primary-act"><button class="btn primary big" data-fix="${o.id}">Sırayı değiştir: ${h.workOrders[o.id].customer} yetişsin</button></div>`).join("")}
    <div class="sec"><h4>Bu vardiya hat duruşları (operatör bildirimlerinden)</h4>${r.length?r.map(([o,c])=>Xt(o,`${c} dk`)).join(""):Xt("Duruş yok","✓")}${Xt("Hat kullanılabilirliği",`%${rt(s.availability*100)}`)}</div>
    <div class="sec"><h4>Yaklaşan malzeme ihtiyaçları</h4>${oe.shortages.length?oe.shortages.map(o=>Xt(o.m.name,o.openPO?"sipariş yolda":`${lt(o.at)} · ${o.orderBy<=h.minute?'<b class="red">sipariş gecikti</b>':`en geç ${lt(o.orderBy)} sipariş`}`)).join(""):Xt("Plan için tüm malzemeler yeterli","✓")}</div>`}const gu=()=>h.config.yatirim_adaylari||[];function ur(n=Da){Da=n,sn("yatirim"),pt.clearHighlight(),pt.select({type:"invest",id:"invest"}),Cf()}function Cf(){const n=gu()[Da];if(!n)return;const t=Do(n);pt.showGhost(n,`<i style="background:#7b68ee"></i><b>✦ ${n.etki==="paralel"?"Yeni":"Yenileme"}: ${n.ad}</b><em>${De(n.fiyat)}</em>`);const e={};t.products.forEach(i=>{e[i.before.neck]="⚑ Şimdiki darboğaz"}),t.products.forEach(i=>{i.after.neck!==i.before.neck&&(e[i.after.neck]="→ Yatırım sonrası darboğaz")}),pt.setBottlenecks(e)}let Pf=null;function cx(){const n=gu();if(!n.length)return We("Yatırım","Aday yok")+'<p>fabrika.json içinde "yatirim_adaylari" tanımlanmamış.</p>';const t=Do(n[Da],Pf??void 0),e=s=>h.machines[s]?.name??s,i=t.extraUnits<1?`<b>Bu yatırım kapasiteyi artırmaz.</b> ${e(t.cand.istasyon)} hiçbir ürünün darboğazı değil; hat en yavaş istasyon kadar hızlı çalışır (${[...new Set(t.products.map(s=>e(s.before.neck)))].join(", ")}).`:`<b>Darboğaz kayıyor:</b> ${t.products.filter(s=>s.before.neck!==s.after.neck).map(s=>`${s.p.name}: ${e(s.before.neck)} → ${e(s.after.neck)}`).join("; ")}. Bir sonraki yatırım adayı yeni darboğaz olmalı.`,a=(s,r,o,c)=>`<tr><td>${s}</td><td>${r}</td><td class="${c===!0?"up":c===!1?"down":""}">${o}</td></tr>`;return We("Sanal yerleştirme","Yatırım simülasyonu")+`
    <div class="cands">${n.map((s,r)=>`<button class="cand ${r===Da?"on":""}" data-cand="${r}"><b>${s.ad}</b><small>${s.aciklama} · ${De(s.fiyat)}</small></button>`).join("")}</div>
    <div class="state" style="background:${t.extraUnits<1?"var(--amber-soft)":"var(--ai-soft)"}"><div>${i}</div></div>
    <table class="cmp"><thead><tr><th></th><th>Şimdi</th><th>Yatırımla</th></tr></thead><tbody>
      ${t.products.map(s=>a(s.p.name,`${rt(s.before.rate,1)}/sa<br><small>${e(s.before.neck)}</small>`,`${rt(s.after.rate,1)}/sa<br><small>${e(s.after.neck)}</small>`,s.after.rate>s.before.rate+.01?!0:null)).join("")}
      ${a("Aylık kapasite (aynı ürün karması)",`${rt(t.capB.unitsAtMix)} ${Pe}`,`${rt(t.capA.unitsAtMix)} ${Pe}`,t.extraUnits>1?!0:null)}
      ${a("Hat doluluğu (talep tahminiyle)",`%${rt(t.capB.util*100)}`,`%${rt(t.capA.util*100)}`,t.capA.util<t.capB.util-.005?!0:null)}
      ${a("Geciken açık sipariş",t.lateB,t.lateA,t.lateA<t.lateB?!0:t.lateA>t.lateB?!1:null)}
      ${a("Satılabilir ek üretim / ay","—",`${rt(t.sellable)} ${Pe}${t.sellable<t.extraUnits-1?`<br><small>${rt(t.extraUnits-t.sellable)} ${Pe} için alıcı yok</small>`:""}`,t.sellable>1?!0:t.extraUnits>1?!1:null)}
      ${a("Ek katkı payı / ay","—",De(t.gain),t.gain>0?!0:null)}
      ${a("Ek enerji / ay","—",De(t.energy),!1)}
      ${a("Geri ödeme","—",isFinite(t.payback)?`<b>${rt(t.payback,1)} ay</b>`:"yok",!!isFinite(t.payback))}
    </tbody></table>
    <div class="sec"><h4>Talep varsayımı</h4><div class="seg" role="group" aria-label="Talep büyümesi">${[0,.1,.25,.5].map(s=>`<button class="${Math.abs(s-t.growth)<.001?"on":""}" data-growth="${s}">${s?`+%${s*100}`:"Aynı kalır"}</button>`).join("")}</div>
    <p class="hint-txt">Aylık talep tahmini ${rt(t.capB.units)} ${Pe}; varsayımla ${rt(t.demandAhead)} ${Pe}. Şu anki kapasite ${rt(t.capB.unitsAtMix)} ${Pe}. Ek kapasite yalnızca bu farkı karşıladığı kadar kazanç sayılır. Kapasite ERP rota sürelerinden, katkı payı satış fiyatı − maliyetten.</p></div>`}function ko(){const n=h.shiftStart,t=Ra(),i=h.log.filter(d=>(d.at??0)>=n).reverse().filter(d=>d.level==="error"||d.level==="warn"&&/Üretim|Bakım|Depo/.test(d.source)).slice(-5),a=h.claims,s=h.purchaseOrders.filter(d=>d.status!=="Teslim alındı"),r=fu().filter(d=>d.rank<=1).slice(0,4),o=[];o.push(`*${h.config.ad} · ${Ji()?"Vardiya durumu":"Gün sonu özeti"}*`),o.push(`${ka()} · ${lt(n)}–${lt()}`),o.push(""),o.push(`*Üretim:* ${rt(h.producedToday)} ${Pe} çıktı. Hat şu an ${t.running?`çalışıyor (${rt(t.rate,1)} ${Pe}/saat, ${t.wo?.customer??"—"})`:`duruyor: ${t.reason}`}.`),o.push(`*Siparişler:* ${oe.late.length?`${oe.late.length} sipariş gecikme riskinde: ${oe.late.slice(0,3).map(d=>`${Ms(d.id)} (~${he(d.late)})`).join(", ")}`:"açık siparişlerin hepsi termine yetişiyor"}.`),i.length?(o.push("*Duruşlar / sorunlar:*"),i.forEach(d=>o.push(`- ${d.time} ${d.source}: ${d.text.replace(/<[^>]+>/g,"")}`))):o.push("*Duruşlar:* kayıtlı duruş yok."),a.length&&(o.push("*Alınan önlemler:*"),a.slice(-6).forEach(d=>o.push(`- ${d.label}: ${d.done?d.ok?"tuttu":"yetmedi":"takipte"}`)));const c=Object.values(h.machines).map(d=>({m:d,sh:Sn(d.id)})).filter(d=>d.sh&&(d.sh.level==="warn"||d.sh.level==="alarm"));c.length&&o.push(`*Sensör uyarısı:* ${c.map(d=>`${d.m.name} ${d.sh.worst.key} ${rt(d.sh.worst.value,1)} ${d.sh.worst.unit}${d.m.prevAt!=null?` (bakım ${lt(d.m.prevAt)})`:""}`).join("; ")}.`);const u=Ub();u.recs.length&&o.push(`*Bilgi gecikmesi:* ${u.recs.length} arıza kaydı${u.total?`, tahmini ek maliyet ${De(u.total)}`:", ek maliyet yok"}.`),s.length&&o.push(`*Yoldaki siparişler:* ${s.map(d=>`${h.materials[d.code].name} ${rt(d.qty)} ${h.materials[d.code].unit} (${d.supplier}, ${an(d.expected??h.minute+d.eta)})`).join("; ")}.`);const l=In.filter(d=>d.at>=n||d.doneAt>=n);return l.length&&o.push(`*Verilen görevler:* ${l.length} · yapılan ${l.filter(d=>d.status==="yapildi").length} · hatırlatma gereken ${l.filter(d=>d.remindedAt).length}${l.filter(d=>d.status!=="yapildi").length?` · bekleyen: ${l.filter(d=>d.status!=="yapildi").map(d=>`${d.title} (${$s(d.to)?.name})`).join("; ")}`:""}.`),o.push(r.length?`*${Ji()?"Sıradaki işler":"Yarının ilk işleri"}:*
${r.map(d=>`- ${d.title}`).join(`
`)}`:"*Sıradaki işler:* acil iş yok."),o.push(""),o.push("_Fabwina · ERP verisinden otomatik hazırlandı_"),o.join(`
`)}function ux(){const t=ko().replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/\*([^*\n]+)\*/g,"<b>$1</b>").replace(/_([^_\n]+)_/g,"<i>$1</i>");return We("Şu ana kadar","Vardiya durumu")+`<p class="hint-txt" style="margin-top:0">Vardiya devam ediyor. Gün sonu özeti ${jn()?er(jn().e):"gün sonunda"} otomatik hazırlanır ve ekranın ortasında açılır.</p>
    <div class="shift-txt">${t}</div>
    <div class="inline" style="gap:8px;margin-top:12px"><button class="btn primary" id="shiftCopy">${Re("check",14)} Metni kopyala</button><button class="btn" id="shiftTxt">İndir (.txt)</button></div>`}document.addEventListener("click",async n=>{if(n.target.closest("#shiftCopy")){const t=n.target.closest("#shiftCopy");try{await navigator.clipboard.writeText(ko()),t.textContent="Kopyalandı"}catch{const e=document.createRange();e.selectNodeContents(Kn.querySelector(".shift-txt")),getSelection().removeAllRanges(),getSelection().addRange(e),t.textContent="Seçildi, Ctrl+C ile kopyalayın"}}if(n.target.closest("#shiftTxt")){const t=document.createElement("a");t.href=URL.createObjectURL(new Blob(["\uFEFF"+ko().replace(/[*_]/g,"")],{type:"text/plain;charset=utf-8"})),t.download=`vardiya-ozeti-${ka().replace(/\s+/g,"-")}.txt`,t.click()}});let ws=null,vu="";const mi=n=>h.products[n]?.name??n,Lf=n=>n.replace(/-(\d{3})$/,"-<b>$1</b>");function Sr(){sn("akis"),pt.clearHighlight(),pt.select({type:"flow",id:"flow"}),pt.flyTo("uretim")}function Er(n){const t=du(n);return t?(ws=t.serial,sn("akis"),pt.clearHighlight(),pt.select({type:"unit",id:t.serial}),t.cur?pt.focusMachine(t.cur):pt.flyTo("uretim"),!0):(ci({level:"error",title:"Ürün bulunamadı",text:`${n} için kayıt yok. Örnek: ${Ve.finished[0]??"IE-24081-023"}`}),!1)}function dx(){if(!["flow","unit"].includes(me?.type)||Ge!==0)return{};const n=vr(),t={};return n.stations.forEach(e=>{e.unit&&(t[e.station]={serial:e.unit.serial,tracked:e.unit.serial===ws,wait:!!n.reason,html:`<span>${mi(e.unit.product).split(" ")[0]}</span>${Lf(e.unit.serial)}`})}),t}function hx(){const n=vr();return`${n.stations.map(t=>t.station+(t.unit?.serial??"-")+t.machine?.status).join()}${n.reason}${n.setup>0}${Ve.finished.length}${h.sequence.join()}${h.purchaseOrders.map(t=>t.status).join()}${Object.values(h.shipments).map(t=>t.status).join()}`}function fx(){const n=vr(),t=n.stations.filter(g=>g.unit).length,e=n.stations.find(g=>g.neck)?.machine;let i;n.wo?n.setup>0||h.line.product!==n.wo.product?i=Le("var(--blue-soft)","var(--blue)","Ürün değişim ayarı",`${mi(n.wo.product)} için hat hazırlanıyor${n.setup>0?`, ${n.setup} dk kaldı`:""}. Hat boş.`):n.reason?i=Le("var(--red-soft)","var(--red)",`Hat duruyor: ${n.reason}`,`${t} ${Pe} hatta bekliyor. Her dakika duruş, içerideki ürünlerin kaydına yazılıyor.`):i=Le("var(--green-soft)","var(--green)","Hat akıyor",`Her <strong>${rt(n.takt,1)} dk</strong>'da bir ${Pe} çıkıyor. Hızı ${e?.name??"darboğaz"} belirliyor.`):i=Le("var(--soft)","var(--muted)","Hat boş","Açık iş emri kalmadı.");const a=h.purchaseOrders.filter(g=>g.status==="Yolda").length,s=h.purchaseOrders.filter(g=>g.status==="Boşaltılıyor").length,r=oe.shortages.filter(g=>!g.openPO).length,o=Object.values(h.shipments).filter(g=>g.status==="ready").length,c=Object.values(h.shipments).filter(g=>g.status==="loading").length,u=(g,_,v,p,T)=>`<button class="fl-stage${T?" warn":""}" data-fgo="${g}"><small>${_}</small><b>${v}</b><em>${p}</em></button>`,l=`<div class="fl-strip">
    ${u("satinalma","Gelen",a+s,s?`${s} kapıda`:"yolda")}<i>›</i>
    ${u("depo","Depo",Object.keys(h.materials).length,r?`${r} kritik`:"kalem",r)}<i>›</i>
    ${u("uretim","Hat",t,"içeride",!!n.reason)}<i>›</i>
    ${u("uretim","Çıkan",rt(h.producedToday),"bugün")}<i>›</i>
    ${u("sevkiyat","Sevk",o+c,o?`${o} hazır`:"yükleniyor")}
  </div>`,d=n.stations.map((g,_)=>{const v=g.machine,p=v&&v.status!=="running",T=g.unit;return`<div class="fl-st${p?" stop":""}" data-machine="${g.station}">
      <div class="fl-idx" style="background:${vf[v?.status]??"var(--muted)"}">${_+1}</div>
      <div class="fl-main">
        <div class="fl-top"><b>${v?.name??g.station}</b>${g.neck?'<span class="fl-neck">darboğaz</span>':""}<small>${rt(g.time,1)} dk/${Pe}</small></div>
        <small>${p?`<span class="red">${v.stopReason||$n[v.status].label}</span>`:`${v?.operator??""}`}</small>
        ${T?`<div class="fl-unit" data-unit="${T.serial}"><span class="${T.serial===ws?"trk":""}">${Lf(T.serial)}</span><small>${T.customer}</small></div>
          <div class="bar thin"><i data-k="fp" style="width:${Math.round(n.frac*100)}%;background:${p?"var(--red)":"var(--green)"}"></i></div>`:'<div class="fl-unit empty">boş</div>'}
      </div></div>`}).join(""),m=h.sequence.map(g=>h.workOrders[g]).filter(g=>g.done<g.qty).slice(0,6).map(g=>{const _=Ab(g.id),v=oe.plan.orders.find(M=>M.id===g.id),p=v&&v.end>g.due,T=M=>M/g.qty*100;return`<div class="fl-ord">
      <div class="fl-top"><b>${g.customer}</b><small>${g.id} · ${mi(g.product)}</small></div>
      <div class="fl-seg"><i style="width:${T(_.done)}%;background:var(--green)"></i><i style="width:${T(_.inLine)}%;background:var(--blue)"></i></div>
      <small>${_.done}/${g.qty} bitti · ${_.inLine} hatta · ${_.waiting} başlamadı${v?` · tahmini bitiş <b class="${p?"red":""}">${lt(v.end)}</b>${p?` (termin ${lt(g.due)})`:""}`:""}</small>
    </div>`}).join(""),f=Ve.finished.slice(0,5).map(g=>{const _=Ve.units[g],v=_.finishedAt-_.started,p=hu(_);return`<div class="po-row" data-unit="${g}"><div><b>${g}</b><small>${mi(_.product)} · ${_.customer} · ${lt(_.finishedAt)} çıktı · hatta ${he(v)}${p?` <span class="red">(${p} dk bekleme)</span>`:""}</small></div></div>`}).join("");return We("Canlı · ERP üretim kayıtlarından","Ürün akışı")+i+l+`<div class="sec"><h4>Hattaki ürünler${n.wo?` · ${mi(n.wo.product)}`:""}</h4>${d||'<small class="muted">Hat boş.</small>'}</div>
    <div class="sec"><h4>Siparişler hatta</h4>${m||'<small class="muted">Açık sipariş yok.</small>'}
      <div class="fl-legend"><span><i style="background:var(--green)"></i>Bitti</span><span><i style="background:var(--blue)"></i>Hatta</span><span><i style="background:var(--soft)"></i>Başlamadı</span></div></div>
    <div class="sec"><h4>Seri no ile izle</h4>
      <form class="fl-search" data-fsearch><input id="unitQ" placeholder="ör. ${Ve.finished[0]??"IE-24081-023"}" value="${vu}" autocomplete="off" /><button class="btn primary">İzle</button></form>
      <h4 style="margin-top:14px">Son tamamlananlar</h4>${f||'<small class="muted">Henüz yok.</small>'}</div>`}function px(n){const t=Ve.units[n];return t?`${t.status}${t.steps.length}${t.waits.length}${hu(t)}`:"x"}function mx(n){const t=Ve.units[n]??du(n),e='<button class="btn fl-back" data-flowback>← Ürün akışı</button>';if(!t)return We("Ürün pasaportu",n)+Le("var(--soft)","var(--muted)","Kayıt yok","")+e;const i=h.workOrders[t.wo],a=`<div class="sec">${Xt("Sipariş",`${t.wo} · ${t.n}. ${Pe}`)}${Xt("Müşteri",t.customer)}${Xt("Ürün",mi(t.product))}${i?Xt("Termin",lt(i.due)):""}</div>`;if(t.archived)return We(`Ürün pasaportu · ${mi(t.product)}`,t.serial)+Le("var(--green-soft)","var(--green)","Tamamlandı","Sistem açılmadan önce üretilmiş. ERP'de tamamlandı olarak görünüyor, istasyon geçişleri bu demoda kaydedilmedi.")+a+e;const s=h.products[t.product].route,r=s.findIndex(m=>m.station===t.cur),o=h.machines[t.cur],c=hu(t),u=t.status==="done"?Le("var(--green-soft)","var(--green)",`Tamamlandı · ${lt(t.finishedAt)}`,`Hatta toplam ${he(t.finishedAt-t.started)}${c?`, bunun ${c} dk'sı bekleme`:", hiç beklemedi"}.`):(()=>{const m=vr().reason;return Le(m?"var(--red-soft)":"var(--blue-soft)",m?"var(--red)":"var(--blue)",`${m?"Bekliyor":"Şu an"}: ${o?.name}`,`${r+1}/${s.length}. istasyon · operatör ${o?.operator}${m?` · hat duruyor (<strong>${m}</strong>)`:""}`)})(),l=s.map((m,f)=>{const g=t.steps.find(b=>b.station===m.station),_=h.machines[m.station],v=g?g.out==null?"now":"done":"todo",p=t.waits.filter(b=>b.station===m.station),T=t.materials.filter(b=>b.station===m.station),M=g?g.out==null?`${lt(g.in)} → şimdi`:`${lt(g.in)} → ${lt(g.out)} · ${he(g.out-g.in)}`:"sırada";return`<li class="${v}"><i></i><div>
      <div class="fl-top"><b>${_?.name??m.station}</b><small>${M}</small></div>
      ${g?`<small>Operatör: ${g.operator??_?.operator??"-"}</small>`:""}
      ${p.map(b=>`<small class="red">⏸ ${b.end-b.start} dk bekledi · ${b.cause} (${lt(b.start)})</small>`).join("")}
      ${T.map(b=>`<small class="fl-mat">▣ ${b.name} · ${b.qty.toLocaleString("tr-TR",{maximumFractionDigits:2})} ${b.unit} · ${b.cell?`<span class="loc" data-cell="${b.cell}">Raf ${b.cell}</span>`:"raf yok"} · Parti ${b.lot}${b.supplier?` (${b.supplier}${b.lotDate!=null?`, ${kb(b.lotDate)}`:""})`:""}</small>`).join("")}
    </div></li>`}).join(""),d=c?`<div class="aibox"><div class="tag">Bu ürün neden bekledi?</div><p>${[...new Set(t.waits.map(m=>m.cause))].map(m=>`${m}: <b>${t.waits.filter(f=>f.cause===m).reduce((f,g)=>f+g.end-g.start,0)} dk</b>`).join("<br>")}</p></div>`:"";return We(`Ürün pasaportu · ${mi(t.product)}`,t.serial)+u+d+a+`<div class="sec"><h4>Geçtiği istasyonlar ve kullanılan malzeme</h4><ul class="fl-tl">${l}</ul></div>`+e}function gx(){if(me){if(Ef()!==yf)return ze();if(me.type==="flow"){const n=Math.round(Math.min(1,$e()?.unit??0)*100);Kn.querySelectorAll('[data-k="fp"]').forEach(t=>t.style.width=`${n}%`)}if(me.type==="cell"&&h.cells[me.id].material){const n=h.cells[me.id],t=Kn.querySelector('[data-k="cq"]'),e=Kn.querySelector('[data-k="ct"]');t&&(t.textContent=rt(n.qty,1)),e&&(e.textContent=rt(on(n.material),1))}}}Kn.addEventListener("submit",n=>{if(!n.target.closest("[data-fsearch]"))return;n.preventDefault();const t=Kn.querySelector("#unitQ").value;vu=t,t.trim()&&Er(t)});Kn.addEventListener("input",n=>{n.target.id==="unitQ"&&(vu=n.target.value)});Kn.addEventListener("click",n=>{if(n.target.closest(".close")){vi=null,pt.select(null),pt.clearHighlight(),(Ge||Ts)&&(ii(),Ln(0,!1)),["satis","satinalma","yatirim","akis","gelecek"].includes(document.querySelector("#views button.active")?.dataset.view)&&sn("genel");return}const t=n.target.closest("[data-unit]");if(t)return Er(t.dataset.unit);if(n.target.closest("[data-flowback]"))return Sr();const e=n.target.closest("[data-fgo]");if(e){const v=e.dataset.fgo;return v==="satinalma"?Te({purchasing:!0}):(pt.select(null),sn(v),pt.flyTo(v))}const i=n.target.closest(".fl-st");if(i&&me?.type==="flow")return pt.select({type:"machine",id:i.dataset.machine},!0);const a=n.target.closest(".loc");if(a?.dataset.cell&&a.dataset.cell!=="undefined"){pt.select({type:"cell",id:a.dataset.cell,fromCode:!0},!0);return}const s=n.target.closest("[data-iact]");if(s){const v=Dn.find(p=>p.key===me.id);Hb(v?.acts[Number(s.dataset.iact)]?.run);return}if(n.target.closest("[data-inotify]")){const v=Dn.find(p=>p.key===me.id);return v&&Tf(v,!0),ze()}if(n.target.closest("[data-scheck]"))return Rf(),Ci=Th(mu()),br++,ze();const r=n.target.closest("[data-sopt]");if(r)return ox(r.dataset.sopt);const o=n.target.closest(".po-row");if(o)return Te({type:"material",code:o.dataset.mat});const c=n.target.closest("[data-wi]");if(c)return vi=Number(c.dataset.wi),ze();const u=n.target.closest("[data-growth]");if(u){Pf=Number(u.dataset.growth),ze();return}const l=n.target.closest("[data-cand]");if(l)return Da=Number(l.dataset.cand),ze(),Cf();const d=n.target.closest("[data-report]");if(d)return kt.report(me.id,d.dataset.report==="Arıza"?"Arıza bildirildi":d.dataset.report),tn();const m=n.target.closest("[data-fix]");if(m){const v=oe.late.find(p=>p.id===m.dataset.fix);return dr({do:"reseq",seq:v.fix.seq,saved:v.late},`Sırayı değiştir: ${Ms(v.id)}`),tn()}const f=n.target.closest("[data-a]")?.dataset.a;if(!f||!me)return;const g={start:"start",resolve:"resolve",spare:"spare",dispatch:"dispatch",orderpart:"order",order:"order",preventive:"preventive"};if(g[f]){const v=n.target.closest("[data-a]"),p=me.id;let T={do:g[f],id:p};if(f==="orderpart"){const b=h.machines[p];T={do:"order",code:b.maint.part,qty:ps(b.maint.part).qty}}if(f==="order"&&(T={do:"order",code:h.cells[p].material,qty:Number(v.dataset.q),supplier:v.dataset.sup}),f==="dispatch"&&(T={do:"dispatch",dock:p}),f==="preventive"){const b=ar(p);T={do:"preventive",id:p,at:b?.slot.at??h.minute,deadline:b?.deadline}}const M=wr(T);if(M&&M.id!==Lt?.id){const b=f==="start"?`${h.machines[p].name} makinesini başlat`:f==="resolve"?`${h.machines[p].name} arızasına müdahale et`:f==="dispatch"?`Rampa ${p} sevkiyatını yap`:f==="preventive"?`${h.machines[p].name} önleyici bakımını planla`:`${rt(T.qty??1)} ${h.materials[T.code]?.unit??""} ${h.materials[T.code]?.name??"yedek parça"} siparişi${T.supplier?` (${T.supplier})`:""}`;return Vo({key:`panel-${f}-${p}`,title:b,what:b,to:M.id,run:()=>{or(T)}}),ze()}}if(f==="order"||f==="dispatch"||f==="orderpart"){const v=n.target.closest("[data-a]");if(!v.dataset.armed){v.dataset.armed="1",v.dataset.label=v.innerHTML,v.classList.add("armed"),v.innerHTML=`Onaylamak için tekrar tıkla${v.dataset.sup?` · ${v.dataset.sup}`:""}`,setTimeout(()=>{v.isConnected&&v.dataset.armed&&(delete v.dataset.armed,v.innerHTML=v.dataset.label,v.classList.remove("armed"))},5e3);return}}const{id:_}=me;if(f==="start"&&kt.start(_),f==="resolve"&&kt.resolveFault(_),f==="spare"&&kt.orderSpare(_),f==="preventive"){const v=ar(_);kt.planPreventive(_,v?.slot.at??h.minute,Lt?.name)}if(f==="orderpart"){const v=h.machines[_];kt.order(v.maint.part,ps(v.maint.part).qty)}if(f==="dispatch"&&kt.dispatch(_),f==="in"||f==="out"){const v=Math.max(1,Number(Kn.querySelector("#amt").value)||1);f==="in"?kt.stockIn(_,v):kt.stockOut(_,v)}if(f==="order"){const v=h.cells[_].material,p=n.target.closest("[data-a]"),T=Number(p.dataset.q),M=p.dataset.sup;kt.order(v,T,oe.shortages.some(b=>b.code===v)?"stop":ea().some(b=>b.code===v&&b.status!=="ok")?"ahead":null,M),wa(),ci({level:"success",title:"Sipariş verildi",text:`${M||h.materials[v].supplier} · ${rt(T)} ${h.materials[v].unit} ${h.materials[v].name}`})}yi(),tn()});document.addEventListener("keydown",n=>{n.key==="Escape"&&document.activeElement?.id!=="askInput"&&(vi=null,pt.select(null),pt.clearHighlight())});let Ge=0,Ts=null;function Ln(n,t=!0){Ge=Math.max(-7,Math.min(30,n)),document.body.classList.toggle("time-mode",Ge!==0);const e=tt("#timeBanner");if(Ge===0)pt.clearSnapshot(),e.hidden=!0;else{const i=Bo().days.find(a=>a.d===Ge);pt.showSnapshot(i),e.innerHTML=`${Re("clock",16)}<span>3D'de <b>${ds(i.start)}</b> gösteriliyor (${i.kind==="past"?"geçmiş":"tahmin"})</span><button data-tl="now">Bugüne dön</button>`,e.hidden=!1}me?.type==="future"?ze():t&&(pt.clearHighlight(),pt.select({type:"future",id:"future"}))}function vx(){const n=Bo(),e=n.days.filter(u=>u.d>0).reduce((u,l)=>u+l.produced,0),i=Math.max(1,...n.days.map(u=>u.produced)),a=n.days.map(u=>{const l=u.events.some(g=>g.startsWith("Biter:")),d=u.events.some(g=>g.startsWith("Bakım:")),m=Math.max(3,Math.round(u.produced/i*100));return`<button class="fb ${[u.kind==="past"?"past":"fut",u.d===0?"today":"",u.d===Ge?"sel":"",l&&u.produced<i*.25?"out":""].join(" ")}" data-fday="${u.d}" title="${ds(u.start)} · ${rt(u.produced)} ${Pe}"><i class="dot">${l?'<em class="r"></em>':d?'<em class="b"></em>':""}</i><span style="height:${m}%"></span></button>`}).join(""),s=n.days.find(u=>u.d===Ge),r=s.kind==="past",o=u=>{const[l,...d]=u.split(": "),m=d.join(": "),f={Biter:["stop","var(--red)"],Bakım:["wrench","var(--blue)"],Sipariş:["cart","var(--ai)"],Termin:["truck","var(--green)"]}[l];return f?`<li>${Re(f[0],16).replace("<svg",`<svg style="color:${f[1]}"`)}<span>${l==="Sipariş"?`${m.replace(/ \(/," siparişi (")}`:l==="Termin"?`${m} teslimi`:m}</span></li>`:`<li>${Re("clock",16)}<span>${u}</span></li>`},c=Ge===0?"bugün":Ge>0?`${Ge} gün sonra`:`${-Ge} gün önce`;return We("Açık siparişler + aylık talep tahmini","Önümüzdeki 30 gün")+`
    <div class="nums">${xn("Tahmini üretim",`${rt(e)} ${Pe}`)}${xn("Biten malzeme",`${n.stockedOut.length}<small class="sub">(ERP ayarıyla ${n.erpStockouts.length})</small>`)}${xn("Boş kapasite",n.free30>1?`${rt(n.free30)} sa`:"yok")}</div>
    <div class="fc-head"><b>Gün gün üretim</b><span><i class="lg r"></i>malzeme biter <i class="lg b"></i>bakım</span></div>
    <div class="fchart">${a}</div>
    <div class="fc-axis"><span>−7 gün</span><span>bugün</span><span>+30 gün</span></div>
    <div class="fc-ctl"><button class="btn" data-tl="prev" aria-label="Önceki gün">‹</button><button class="btn" data-tl="play">${Ts?"Durdur":"Oynat"}</button><button class="btn" data-tl="next" aria-label="Sonraki gün">›</button><button class="btn" data-tl="today">Bugün</button></div>
    <div class="fday">
      <div class="fd-head"><span class="tag ${r?"past":""}">${r?"GEÇMİŞ":Ge===0?"BUGÜN":"TAHMİN"}</span><b>${ds(s.start)}</b><small>${c}</small></div>
      <div class="nums two">${xn(r?"Üretilen":"Tahmini üretim",`${rt(s.produced)} ${Pe}`)}${r?xn("Kullanılabilirlik",`%${rt(s.availPct*100)}`):xn("Bekleyen iş",`${rt(s.backlog)} ${Pe}`)}</div>
      <ul class="fd-ev">${s.events.slice(0,7).map(o).join("")||`<li>${Re("check",16)}<span>${r?"Önemli olay yok":"Planlı üretim, sorun beklenmiyor"}</span></li>`}</ul>
      ${r?'<p class="hint-txt">Demo verisi: geçmiş günler örnek olarak üretilir; gerçek kurulumda ERP stok hareketlerinden okunur.</p>':""}
    </div>`}function ii(){clearInterval(Ts),Ts=null,me?.type==="future"&&ze()}document.addEventListener("click",n=>{const t=n.target.closest("[data-fday]");if(t)return ii(),Ln(Number(t.dataset.fday));const e=n.target.closest("[data-tl]");if(!e)return;const i=e.dataset.tl;if(i==="now")return ii(),Ln(0,!1);if(i==="today")return ii(),Ln(0);if(i==="prev")return ii(),Ln(Ge-1);if(i==="next")return ii(),Ln(Ge+1);if(i==="play"){if(Ts)return ii();Ge>=30&&Ln(0),Ts=setInterval(()=>{if(Ge>=30)return ii();Ln(Ge+1)},700),ze()}});function _x(){return`
    <div class="kv"><span>Fabrika şablonu</span><span><select id="tplSel">${Object.entries(Gf).map(([n,t])=>`<option value="${n}" ${n===Li?"selected":""}>${t}</option>`).join("")}</select></span></div>
    <p>${ba.custom?"<b>Kendi yüklediğin dosyalar</b> kullanılıyor.":`Sektör: ${h.config.sektor}. Bölümler, makineler, ürünler ve malzemeler tamamen bu klasördeki dosyalardan okunur; kod değişmez.`}</p>
    ${ba.files.map(n=>`<div class="kv"><span>${n.custom?"⬆ ":""}<a href="${n.url}" download>${n.name}</a></span><span>${n.rows} satır</span></div>`).join("")}
    <div class="kv"><span><a href="${ba.files[0]?.url.replace("stok.csv","fabrika.json")}" download>fabrika.json</a></span><span>şablon</span></div>
    ${yx()}
    <div class="inline"><button class="btn" id="upload">Kendi CSV'lerini yükle</button>${ba.custom?'<button class="link" id="reset">Örnek veriye dön</button>':""}</div>`}function yx(){if(!Cn.length)return`<div class="dq ok">${Re("check",15)}<span><b>Veri sağlığı: sorun yok.</b> Tüm satırlar okundu, ilişkiler tutarlı.</span></div>`;const n=Cn.filter(e=>e.level==="error").length,t=Math.max(0,100-n*12-(Cn.length-n)*3);return`<div class="dq ${n?"bad":"warn"}"><b>Veri sağlığı ${t}/100</b><span>${n} kayıt planlanamadı · ${Cn.length-n} satır düzeltildi. Uygulama sorunlu satırları atlayarak çalışıyor.</span>
    <ul>${Cn.slice(0,12).map(e=>`<li class="${e.level}"><code>${e.file}.csv${e.row?`:${e.row}`:""}</code> ${e.text}</li>`).join("")}</ul>
    ${Cn.length>12?`<small>+${Cn.length-12} sorun daha</small>`:""}
    <button class="link" id="dqCsv">Sorun listesini indir (CSV)</button></div>`}document.addEventListener("click",n=>{if(n.target.closest("#datasrcBody")&&(n.target.id==="upload"&&tt("#fileInput").click(),n.target.id==="reset"&&(Zf(),location.reload()),n.target.id==="dqCsv")){const t=["dosya;satir;seviye;sorun",...Cn.map(i=>[i.file+".csv",i.row??"",i.level==="error"?"planlanamadı":"düzeltildi",i.text.replace(/;/g,",")].join(";"))],e=document.createElement("a");e.href=URL.createObjectURL(new Blob(["\uFEFF"+t.join(`
`)],{type:"text/csv;charset=utf-8"})),e.download="veri-sorunlari.csv",e.click()}});document.addEventListener("change",n=>{n.target.closest("#datasrcBody")&&n.target.id==="tplSel"&&(mh(n.target.value),location.reload())});tt("#fileInput").addEventListener("change",async n=>{(await Kf(n.target.files)).filter(Boolean).length?location.reload():ci({level:"error",title:"Dosya tanınmadı",text:"Dosya adı stok, tedarikci, urun, rota, recete, is_emri, makine, bakim, sensor veya sensor_esik ile başlamalı."})});let Fe=-1,Sa=[];function bx(){const n=$e(),t=Qi(n?.product??Object.keys(h.products)[0]),e=h.machines[t];return e.status==="fault"||kt.report(t,(e.type==="robot"?"Torç çarpması":"Arıza")+" (operatör bildirimi)"),t}function xx(){const n=()=>{pt.select(null),pt.clearHighlight(),Ln(0,!1),ce!=="yonetim"&&Go("yonetim")},t=()=>Qi($e()?.product??Object.keys(h.products)[0]),e=()=>Ce($e()?.product).filter(a=>h.machines[a]?.status==="running").map(a=>({id:a,r:ks(a,4)})).sort((a,s)=>s.r.total-a.r.total)[0],i=()=>gu().map((a,s)=>({i:s,r:Do(a)}));return[()=>({t:"Sabah özeti",x:`${h.config.ad}, saat ${lt()}. Yönetici ekranı açınca üstte fabrikanın durumunu, solda yalnızca aksiyon gerektiren konuları görür. Veriler ERP'den, duruşlar operatör bildiriminden gelir. Sensör dosyası varsa sapma arızadan önce görünür.`,run:()=>{n(),pt.flyTo("genel"),sn("genel")}}),()=>{const a=lr.find(s=>s.kind==="sensor"&&!s.planned);return a&&{t:"Sensör uyarısı",x:`${a.m.name}: ${a.health.worst.key} ${rt(a.health.worst.value,1)} ${a.health.worst.unit}. ${a.sum}. Öneri bakım şefine gider; makine merkezden durdurulmaz.`,run:()=>{n(),Te({type:"machine",id:a.m.id})},act:a.acts[0]?.label?[a.acts[0].label,()=>dr(a.acts[0].run,a.acts[0].label)]:null}},()=>{const a=Object.values(h.machines).find(s=>s.status==="idle"&&!s.waitingFor);return a&&{t:"Hat durdu",x:`${a.name}: "${a.stopReason??"başlatılmadı"}". Seri hat bu makineyi bekliyor. Makine merkezden çalıştırılmaz: operatörü ${a.operator}'e haber gider, ${ai} dk içinde başlatmazsa sistem hatırlatır.`,run:()=>{n(),Te({type:"machine",id:a.id})},act:["Operatöre haber ver",()=>dr({do:"start",id:a.id},`${a.name} makinesini başlat`)]}},()=>({t:"Ürün akışı ve izlenebilirlik",x:"Hattaki her ürünün bir seri numarası var: hangi istasyonda, hangi operatörden geçtiği, hangi raftan ve hangi satınalma partisinden malzeme kullandığı, nerede ne kadar beklediği. Kaynak: ERP üretim kaydı + rota (gerçek kurulumda istasyonda barkod okutma).",run:()=>{n(),Sr()}}),()=>({t:"Satış söz vermeden önce",x:'Satış büyük bir sipariş almak üzere. Söz vermeden önce sistem kapasiteyi, makinelerin arıza geçmişini ve malzemelerin tedarikçiden gerçekte kaç günde geldiğini birlikte kontrol eder: "3.000 sattık, 1.000 üretebildik" baştan engellenir.',run:()=>{n(),xr({qty:3e3,days:2,check:!0})}}),()=>{const a=t(),s=h.machines[a],r=wn(s);return{t:"Canlı arıza bildirimi",x:s.status==="fault"?`${s.name} arızalı. Sistem kök nedeni, etki zincirini ve her departmanın görevini çıkardı.`:`Ekranda ${s.name} operatörünün tableti açık. Operatör "Arıza"ya bassın (ya da aşağıdaki düğme). Sistem kök nedeni bulur, kaç adetin yetişmeyeceğini, hangi müşterilerin kayacağını ve maliyeti hesaplar, her departmana görevini gönderir. Yedek parça ${s.maint?r?"depoda var":"depoda yok":"tanımlı değil"}.`,run:()=>{n(),Te({type:"machine",id:a}),s.status!=="fault"&&(hi=a,ls())},act:s.status==="fault"?null:["Arızayı bildir",()=>{hi=null,ls(),bx(),tn();const o=Dn.find(c=>c.cause==="ariza"&&c.down?.includes(a))||Dn.find(c=>c.cause==="ariza");o&&cr(o.key)}]}},()=>({t:"Departmanlar üstleniyor",x:`Arıza olunca her departmana yalnızca kendi görevi gider; yönetici diğer departmanların bildirimleriyle uğraşmaz. Olay panelinde kimin üstlendiği görünür. "Üstlendim" demeyen departman ${h.config.yanitsiz_uyari_dk??90} dk sonra yönetime "iletişim kopukluğu" olarak düşer.`,run:()=>{const a=Dn.find(s=>s.down?.some(r=>h.machines[r]?.status==="fault"))||Dn.find(s=>!_r(s))||Dn[0];a?cr(a.key):pt.select(null),tt("#inbox").open=!0}}),()=>{const a=e();return a&&{t:"Ne olursa?",x:`${h.machines[a.id].name} 4 saat durursa: ${a.r.affected.length?`${a.r.affected.length} sipariş kayar, ${a.r.newlyLate.length} sipariş termini kaçırır, tahmini maliyet ${De(a.r.total)}`:"açık siparişler etkilenmez"}. Arıza olmadan önce hangi makinenin kritik olduğu bilinir.`,run:()=>{n(),Te({whatIf:a.id,hours:4})}}},()=>{const a=ji().maint[0];return a&&{t:"Bakım ↔ depo",x:`${a.m.name} bakımı ${he(Math.max(0,a.left))} sonra. Gereken ${a.part.name} ${a.ok?"depoda var; bakım ürün değişim ayarına denk getirilirse ek duruş olmaz":`depoda yok; tedarikçi ortalama ${rt(a.sup?.leadHours??0)} saatte getiriyor`}.`,run:()=>{n(),vi=null,Te({type:"machine",id:a.m.id})}}},()=>{const a=ji();return{t:"Termin riski",x:a.late.length?`${a.late.length} sipariş gecikme riski taşıyor (ilki ${Ms(a.late[0].id)}). Sistem her dakika sırayı yeniden hesaplar; yetişen bir sıralama varsa önerir.`:"Plan şu an zamanında; Gantt her siparişin tahmini bitişini ve terminini gösterir.",run:()=>{n(),Te({plan:!0})}}},()=>{const a=ji().shortages.find(s=>!s.openPO);return a&&{t:"Malzeme darboğazı",x:`${a.m.name} ${an(a.at)} yetmeyecek. Tedarikçinin gerçek teslim geçmişine göre en hızlı getiren önerilir ve "en geç ne zaman sipariş verilmeli" hesaplanır.`,run:()=>{n(),Te({type:"material",code:a.code})}}},()=>{const a=ea().find(s=>s.status==="now"||s.status==="late");return a&&{t:"Sipariş zamanı (tedarikçi geçmişi)",x:`${a.m.name} ${he(Math.max(0,a.needAt-h.minute))} sonra lazım. ${a.main.supplier} geçmiş ${a.main.n} siparişte ortalama ${qi(a.main.avg)} getirmiş; bu yüzden sipariş ${a.status==="late"?"gecikti, hemen":"şimdi"} verilmeli.`,run:()=>{n(),Te({purchasing:!0})}}},()=>{const a=Bo();return{t:"Zamanda ileri sar",x:`30 gün ileri: ERP'deki mevcut minimum stoklarla ${a.erpStockouts.length} malzeme biter, ~${rt(a.erpLostUnits)} ${Pe} üretim kaybolur. Önerilen sipariş noktalarıyla ${a.stockedOut.length||"hiçbiri"}.`,run:()=>{pt.select(null),pt.clearHighlight(),pt.flyTo("genel"),Ln(14)}}},()=>{const a=i().filter(s=>s.r.extraUnits>=1).sort((s,r)=>s.r.payback-r.r.payback)[0];return a&&{t:"Yatırım: sanal yerleştirme",x:`${a.r.cand.ad} 3D'de yerine konur: darboğaz nereye kayar, kapasite ne kadar artar, ek kapasite satılabilir mi?`,run:()=>{ii(),Ln(0),ur(a.i)}}},()=>{const a=i().find(s=>s.r.extraUnits<1);return a&&{t:"Yanlış yatırım",x:`${a.r.cand.ad}: ${De(a.r.cand.fiyat)} harcanır ama darboğaz değişmediği için kapasite hiç artmaz. Tabloda değil, fabrikanın kendisinde görülür.`,run:()=>ur(a.i)}},()=>({t:"Başka sektör, aynı yazılım",x:"Bölümler, makineler, ürünler ve malzemeler bir şablon klasöründen okunur; ERP dışa aktarımı yüklenince veri sağlığı otomatik denetlenir. Gıda ya da tekstil için kod değil dosya değişir.",run:()=>{n(),pt.flyTo("genel")},act:[Li==="metal"?"Gıda fabrikasını aç":"Metal fabrikasını aç",()=>{mh(Li==="metal"?"gida":"metal"),location.reload()}]})]}function _u(n=1){const t=tt("#tour");if(Fe<0){t.classList.remove("open");return}let e=null;for(;Fe>=0&&Fe<Sa.length&&!(e=Sa[Fe]());)Fe+=n;if(!e){Fe=-1,t.classList.remove("open");return}Fc=e,t.innerHTML=`<div class="tour-top"><span>Sunum · ${Fe+1}/${Sa.length}</span><button data-t="x" aria-label="Sunumu kapat">✕</button></div>
    <b>${e.t}</b><p>${e.x}</p>
    <div class="acts">${e.act?`<button class="btn primary" data-t="act">${e.act[0]}</button>`:""}<span style="flex:1"></span>
      <button class="btn" data-t="prev" ${Fe===0?"disabled":""}>‹</button><button class="btn ai" data-t="next">${Fe===Sa.length-1?"Bitir":"İleri ›"}</button></div>`,t.classList.add("open"),e.run?.()}let Fc=null;function Df(){Sa=xx(),Fe=0,_u()}tt("#tourBtn").addEventListener("click",()=>{Fe<0?Df():(Fe=-1,_u())});tt("#tour").addEventListener("click",n=>{const t=n.target.closest("[data-t]")?.dataset.t;if(!t)return;const e=Sa;if(t==="x"&&(Fe=-1),t==="prev"&&(Fe=Math.max(0,Fe-1)),t==="next"&&(Fe=Fe>=e.length-1?-1:Fe+1),t==="act"){Fc.act[1](),yi(),tn();const i=Sa[Fe]();tt('#tour [data-t="act"]')?.remove(),tt("#tour p").innerHTML=i&&!i.act?i.x:'<b style="color:var(--green)">Yapıldı.</b> Sol listedeki ilgili kart kalktı; sonucu sol üstte görebilirsiniz.',i&&(Fc={...i,act:null,run:null});return}hi=null,ls(),Fe<0&&(ii(),Ln(0,!1),ce!=="yonetim"&&Go("yonetim")),_u(t==="prev"?-1:1)});function ci({level:n,title:t,text:e,machine:i}){const a=[...tt("#toasts").children].find(r=>r.dataset.title===t&&!r.classList.contains("hide"));if(a){a.dataset.n=String(Number(a.dataset.n||1)+1),a.querySelector("b").textContent=`${t} ×${a.dataset.n}`,a.lastChild.textContent=e.replace(/<[^>]+>/g,"");return}[...tt("#toasts").children].slice(2).forEach(r=>r.remove());const s=document.createElement("div");s.dataset.title=t,s.className=`toast ${n}`,s.innerHTML=`<b>${t}</b><span>${e}</span>`,s.onclick=()=>{i&&Te({type:"machine",id:i}),s.remove()},tt("#toasts").prepend(s),setTimeout(()=>{s.classList.add("hide"),setTimeout(()=>s.remove(),400)},6e3)}function Mx(){tt("#history ul")&&(tt("#history ul").innerHTML=h.log.slice(0,25).map(n=>`<li class="${n.level}"><time>${n.time}</time><span>${n.source}: ${n.text}</span></li>`).join(""))}const ai=h.config.hatirlatma_dk??15,$s=n=>h.people.find(t=>t.id===n),Bn=n=>h.people.find(t=>t.role==="yonetici"&&t.dept===n)||h.people.find(t=>t.dept===n),cs=n=>h.people.find(t=>t.role==="personel"&&t.dept===n&&!t.machine)||Bn(n),$f=n=>h.people.find(t=>t.machine===n)||Bn("uretim"),yu=n=>n.split(/\s+/).map(t=>t[0]).join("").slice(0,2).toLocaleUpperCase("tr-TR"),Zi=n=>n.split(" ")[0],er=n=>`${String(Math.floor(n/60)%24).padStart(2,"0")}:${String(n%60).padStart(2,"0")}`,If=n=>{const t=[...n.toLocaleLowerCase("tr-TR")].filter(a=>"aeıioöuü".includes(a)).pop()||"e",e="aıou".includes(t),i="aeıioöuü".includes(n.slice(-1).toLocaleLowerCase("tr-TR"));return`${n}'${i?"y":""}${e?"a":"e"}`};function wr(n){switch(n?.do){case"start":return $f(n.id);case"resolve":return cs("bakim");case"maint":case"preventive":return Bn("bakim");case"spare":case"order":case"expedite":case"minstock":return Bn("satinalma");case"reseq":return Bn("uretim");case"inform":case"split":return Bn("satis");case"dispatch":return cs("sevkiyat");case"swap":return cs("depo");default:return null}}function Sx(n){if(n.act?.spec)return wr(n.act.spec);const t=n.key;return/^i-/.test(t)?$f(t.slice(2)):/^f-/.test(t)?cs("bakim"):/^(fs|fw|w|s|p|o|mp)-/.test(t)||t==="minstock"?Bn("satinalma"):/^l-/.test(t)?n.act?.kind==="inform"?Bn("satis"):Bn("uretim"):/^(ms|mn|risk-sensor)-/.test(t)?Bn("bakim"):/^d-/.test(t)?cs("sevkiyat"):/^y-/.test(t)?cs("depo"):null}function As(n,t){const e=wr(n);return!e||e.id===Lt?.id?t:e.machine?`Operatöre haber ver · ${Zi(e.name)}`:`${Uf[e.dept]??"Sorumluya ilet"}: ${t.charAt(0).toLocaleLowerCase("tr-TR")}${t.slice(1)}`}const Uf={uretim:"Operatöre haber ver",bakim:"Bakım'a ilet",satinalma:"Satınalma'ya ilet",satis:"Satış'a ilet",sevkiyat:"Sevkiyat'a ilet",depo:"Depo'ya ilet"};function Ex(n){return!n.doer||n.doer.id===Lt?.id?n.act.label:n.doer.machine?`Operatöre haber ver · ${Zi(n.doer.name)}`:n.doer.dept==="uretim"?`Planlamaya ilet · ${Zi(n.doer.name)}`:`${Uf[n.doer.dept]??"Sorumluya ilet"} · ${Zi(n.doer.name)}`}function dr(n,t){const e=wr(n);return!e||e.id===Lt?.id?(or(n),"done"):(Vo({key:`spec-${n.do}-${n.id??n.code??n.dock??""}`,title:t,what:n.label||t,to:e.id,run:()=>or(n)}),"sent")}const In=[];let wx=0;const Of=n=>In.find(t=>t.key===n&&t.status!=="yapildi");function Vo({key:n,title:t,what:e,to:i,run:a}){if(Of(n))return;const s=$s(i),r={id:++wx,key:n,title:t,what:e,to:i,by:Lt?.name??"Yönetim",at:h.minute,status:"bekliyor",run:a,remindedAt:null,doneAt:null},o=Lt&&Lt.id===i;r.respondAt=o?1/0:h.minute+(fn()<.62?Math.round(3+fn()*8):Math.round(ai+2+fn()*12)),In.push(r),kt.notify(Lt?.role==="yonetici"?Lt.dept:"yonetim",s.dept,`Görev: ${t}`,`${r.by} → ${s.name}: ${e}. ${ai} dk içinde yapılmazsa hatırlatılır.`,`req-${r.id}`,"info"),ci({level:"info",title:`${s.name} haberdar edildi`,text:`${t}. ${ai} dk içinde yapılmazsa hatırlatılacak.`}),Aa(),bu()}function zc(n,t=!1){if(n.status==="yapildi")return;n.status="yapildi",n.doneAt=h.minute;try{n.run?.()}catch(a){console.warn(a)}const e=$s(n.to),i=h.messages.find(a=>a.ref===`req-${n.id}`);i&&!i.ack&&kt.ack(i.id),Yt("success",e?.name??"Personel",`${n.title}: yapıldı (${n.doneAt-n.at} dk sonra${n.remindedAt?", hatırlatmadan sonra":""}).`),ci({level:"success",title:`${e?.name}: yapıldı`,text:n.title}),wa(),yi(),tn(),bu()}function Tx(){Ji()&&(h.messages.forEach(n=>{n.ack||n.to==="yonetim"||n.ref?.startsWith("req")||Lt?.role==="yonetici"&&n.to===Lt.dept||(n.autoAt??=n.at+Math.round(fn()<.7?3+fn()*9:ai+1+fn()*10),h.minute>=n.autoAt&&kt.ack(n.id))}),In.forEach(n=>{if(n.status==="yapildi")return;const t=$s(n.to);if(h.minute>=n.respondAt)return zc(n);n.status==="bekliyor"&&h.minute-n.at>=ai?(n.status="hatirlatildi",n.remindedAt=h.minute,isFinite(n.respondAt)&&(n.respondAt=Math.min(n.respondAt,h.minute+Math.round(2+fn()*5))),Yt("warn","Hatırlatma",`${t.name}: "${n.title}" ${ai} dk'dır yapılmadı, hatırlatma gönderildi.`),ci({level:"warn",title:`Hatırlatma: ${t.name}`,text:`"${n.title}" ${ai} dk'dır bekliyor.`}),Aa(),bu()):n.status==="hatirlatildi"&&!n.escalated&&h.minute-n.at>=ai*2&&(n.escalated=!0,kt.notify("sistem","yonetim",`Yapılmayan görev: ${n.title}`,`${t.name} (${h.depts[t.dept]?.name}) ${ai*2} dk'dır yanıt vermedi; hatırlatma da yapıldı.`,`req-esc-${n.id}`,"error"))}))}function Ax(n){const t=$s(n.to),e=h.minute-n.at;return n.status==="hatirlatildi"?`<b class="rq bad">${Re("bell",13)} Hatırlatıldı</b> ${Zi(t.name)} · ${e} dk`:`<b class="rq">${Re("clock",13)} ${If(Zi(t.name))} iletildi</b> ${e?`${e} dk önce`:"şimdi"}`}function Nf(){let n=tt("#login");if(Lt){n?.remove();return}n||(n=document.createElement("div"),n.id="login",document.body.append(n)),Co();const t=i=>`<button class="acc" data-login="${i.id}"><span class="av">${yu(i.name)}</span><span><b>${i.name}</b><small>${i.machine?`${i.title} · ${h.machines[i.machine]?.name}`:i.title||h.depts[i.dept]?.name}</small></span></button>`,e=i=>h.people.filter(a=>a.role===i);n.innerHTML=`<div class="lg">
    <div class="lg-brand"><div class="logo"><span></span><span></span><span></span></div><div><b>Fabwina</b><small>${h.config.ad}</small></div></div>
    <h1>Giriş yap</h1>
    <p class="lg-sub">Hesabını seç. Her hesap yalnızca kendi işini görür. <span>Demo sürümünde şifre yoktur; gerçek kurulumda şirket hesabıyla giriş yapılır.</span></p>
    <h3>Patron</h3><div class="accs">${e("patron").map(t).join("")}</div>
    <h3>Yöneticiler</h3><div class="accs">${e("yonetici").map(t).join("")}</div>
    <h3>Personel</h3><div class="accs">${e("personel").map(t).join("")}</div>
  </div>`}document.addEventListener("click",n=>{const t=n.target.closest("[data-login]");t&&Ff($s(t.dataset.login))});function Ff(n){Lt=n||null,Lt?sessionStorage.setItem(Nc,Lt.id):sessionStorage.removeItem(Nc),ce=Lt?Lt.role==="patron"?"yonetim":Lt.role==="yonetici"?Lt.dept:"personel":"yonetim",document.body.classList.toggle("staff",ce==="personel"),In.forEach(e=>{e.status!=="yapildi"&&(Lt&&e.to===Lt.id?e.respondAt=1/0:isFinite(e.respondAt)||(e.respondAt=h.minute+Math.round(3+fn()*8)))}),ce!=="personel"&&(tt("#roleSel").value=ce),tt("#todoTitle").textContent=ce==="yonetim"?"Yapılacaklar":ce==="personel"?"İşlerim":`${h.depts[ce]?.name} · işlerim`;const t=tt("#cards");t.innerHTML="",t._html=null,xu(),me=null,pt.select(null),ze(),tt("#brief")?.setAttribute("hidden",""),Nf(),zf(),Mr(),tn(),Lt&&!Tr()&&!tt("#dayEnd")&&(hr(),Ds(),yr())}function kx(){Ff(null)}function zf(){if(!Lt){tt("#userChip")?.remove();return}const n=tt("#roleSel").closest("label");n.hidden=wf;let t=tt("#userChip");t||(t=document.createElement("div"),t.id="userChip",n.before(t)),t.innerHTML=`<button class="uc" id="ucBtn" aria-haspopup="menu" aria-expanded="false"><span class="av sm">${yu(Lt.name)}</span><span><b>${Lt.name}</b><small>${Lt.title||h.depts[Lt.dept]?.name}</small></span></button>
    <div class="uc-menu" role="menu" hidden>
      ${Lt.role!=="personel"?'<button role="menuitem" data-um="people">Çalışanlar</button>':""}
      ${Lt.role==="patron"?'<button role="menuitem" data-um="datasrc">Veri kaynağı</button>':""}
      <button role="menuitem" data-um="brief">Sabah özeti</button>
      
    </div>
    `}document.addEventListener("click",n=>{const t=tt("#userChip .uc-menu");if(!t)return;if(n.target.closest("#ucBtn")){t.hidden=!t.hidden,tt("#ucBtn").setAttribute("aria-expanded",!t.hidden);return}const e=n.target.closest("[data-um]");if(n.target.closest("#userChip")||(t.hidden=!0),!e)return;t.hidden=!0;const i=e.dataset.um;i==="logout"&&kx(),i==="people"&&Te({people:!0}),i==="datasrc"&&Te({datasrc:!0}),i==="brief"&&Tr(!0)});function Bf(){const n=In.filter(s=>s.to===Lt.id&&s.status!=="yapildi"),t=In.filter(s=>s.to===Lt.id&&s.status==="yapildi").slice(-3).reverse(),e=Lt.machine&&h.machines[Lt.machine];tt("#todoTitle").textContent="İşlerim";const i=tt("#todoCount");i.textContent=n.length?String(n.length):"Temiz",i.classList.toggle("zero",!n.length);const a=e&&$n[e.status];bn(tt("#cards"),`
    ${e?`<div class="staff-mc" style="--c:${a.color}"><small>Makinem</small><b>${e.name}</b><span class="op-st" style="--c:${a.color}"><i></i>${a.label}${e.stopReason?` · ${e.stopReason}`:""}</span>
      <div class="op-btns sm">
        <button data-opm="run" class="g" ${e.status==="running"?"disabled":""}>Çalışıyor</button>
        <button data-opm="Malzeme bekleme" class="a">Malzeme yok</button>
        <button data-opm="Arıza" class="r">Arıza</button>
        <button data-opm="Kalite sorunu" class="b">Kalite sorunu</button>
      </div></div>`:""}
    <div class="g-head g-now"><h4>Bana gelen işler</h4><span class="g-n">${n.length}</span><small>${ai} dk içinde yapılmazsa hatırlatılır</small></div>
    ${n.map(s=>`<article class="card ${s.status==="hatirlatildi"?"red":"amber"}"><div class="c-row"><span class="c-ic">${Re(s.status==="hatirlatildi"?"bell":"list",18)}</span><div class="c-body"><h3 class="c-title">${s.what&&s.what!==s.title?s.what:s.title}</h3><p class="c-sum">${s.what&&s.what!==s.title?`${s.title} · `:""}${s.by} · ${lt(s.at)}${s.status==="hatirlatildi"?' · <b style="color:var(--red)">hatırlatıldı</b>':""}</p></div></div>
      <div class="acts"><button class="btn ${s.status==="hatirlatildi"?"red":"primary"}" data-reqdone="${s.id}">Yaptım</button></div></article>`).join("")||`<div class="allgood">${Re("check",32)}<b>Bekleyen işin yok</b>Yeni bir iş gelince burada görünür ve bildirim alırsın.</div>`}
    ${t.length?`<div class="g-head g-later"><h4>Son yaptıklarım</h4></div>${t.map(s=>`<p class="hint-txt">${lt(s.doneAt)} · ${s.title}</p>`).join("")}`:""}`)}tt("#cards").addEventListener("click",n=>{const t=n.target.closest("[data-reqdone]");if(t){const i=In.find(a=>a.id===Number(t.dataset.reqdone));i&&zc(i,!0);return}const e=n.target.closest("[data-opm]");if(e&&Lt?.machine){const i=e.dataset.opm;i==="run"?(kt.start(Lt.machine),In.filter(a=>a.to===Lt.id&&a.key.includes(Lt.machine)&&a.status!=="yapildi").forEach(a=>zc(a,!0))):kt.report(Lt.machine,i),yi(),tn()}});function bu(){ce==="personel"&&Bf(),me?.type==="people"&&ze()}let _o=!1;const Rx=()=>sessionStorage.setItem(`erp:${Li}:people`,JSON.stringify(h.people.filter(n=>n.added)));function Cx(){const n=Lt?.role==="patron"||Lt?.role==="yonetici",t=Object.values(h.depts),e=s=>{const r=In.filter(l=>l.to===s.id&&l.status!=="yapildi"),o=s.machine&&h.machines[s.machine],c=o?`${o.name} · ${$n[o.status].label}${o.status==="running"&&$e()&&Ce($e().product).includes(o.id)?` · ${$e().id}`:""}`:r[0]?r[0].title:s.role==="yonetici"?`${h.depts[s.dept]?.name} sorumlusu`:"Atanmış iş yok",u=r.some(l=>l.status==="hatirlatildi")?["Hatırlatıldı","bad"]:r.length?[`${r.length} iş bekliyor`,"wait"]:o&&o.status!=="running"?["Makine duruyor","wait"]:["Görevde","ok"];return{now:c,chip:u}},i=s=>{const r=e(s);return`<div class="pp"><span class="av sm">${yu(s.name)}</span><div><b>${s.name}</b><small>${s.title||(s.role==="yonetici"?"Yönetici":"Personel")}</small><em>${r.now}</em></div><span class="pchip ${r.chip[1]}">${r.chip[0]}</span></div>`},a=Lt?.role==="yonetici"?t.filter(s=>s.code===Lt.dept):t;return We(`${h.people.length} çalışan`,"Çalışanlar")+`
    <p class="hint-txt" style="margin-top:0">Kim hangi işte, kime iş gitti, kim hatırlatma aldı. Makine durumu operatörün tabletinden, sapma uyarısı sensörden gelir.</p>
    ${n?_o?`<div class="sec pform"><h4>Çalışan ekle</h4>
      <label>Ad soyad<input id="pfName" placeholder="Örn. Hakan Yılmaz" /></label>
      <div class="srow"><label>Departman<select id="pfDept">${a.filter(s=>s.code!=="yonetim").map(s=>`<option value="${s.code}">${s.name}</option>`).join("")}</select></label>
      <label>Rol<select id="pfRole"><option value="personel">Personel</option>${Lt.role==="patron"?'<option value="yonetici">Yönetici</option>':""}</select></label></div>
      <label>Görev / unvan<input id="pfTitle" placeholder="Örn. Operatör, Depo Personeli" /></label>
      <label>Makine (operatörse)<select id="pfMachine"><option value="">Yok</option>${Object.values(h.machines).map(s=>`<option value="${s.id}">${s.name} · şu an ${s.operator||"—"}</option>`).join("")}</select></label>
      <div class="inline" style="gap:8px"><button class="btn primary" data-pf="save">Kaydet</button><button class="btn" data-pf="cancel">Vazgeç</button></div></div>`:'<div class="inline"><button class="btn primary" data-pf="open">+ Çalışan ekle</button></div>':""}
    ${a.map(s=>{const r=h.people.filter(o=>o.dept===s.code);return r.length?`<div class="sec"><h4>${s.name}</h4>${r.map(i).join("")}</div>`:""}).join("")}`}document.addEventListener("click",n=>{const t=n.target.closest("[data-pf]");if(!t)return;const e=t.dataset.pf;if(e==="open")return _o=!0,ze();if(e==="cancel")return _o=!1,ze();const i=tt("#pfName").value.trim();if(i.length<3){tt("#pfName").focus(),tt("#pfName").setAttribute("aria-invalid","true");return}const a={id:`u${Date.now()}`,name:i,role:tt("#pfRole").value,dept:tt("#pfDept").value,title:tt("#pfTitle").value.trim()||(tt("#pfMachine").value?"Operatör":"Personel"),machine:tt("#pfMachine").value||null,added:!0};a.machine&&(h.people.forEach(s=>{s.machine===a.machine&&(s.machine=null)}),h.machines[a.machine].operator=a.name,a.dept="uretim"),h.people.push(a),Rx(),Yt("info","Personel",`${a.name} eklendi (${h.depts[a.dept]?.name}${a.machine?` · ${h.machines[a.machine].name} operatörü`:""}).`),ci({level:"success",title:"Çalışan eklendi",text:`${a.name} artık görev atamalarında.`}),_o=!1,ze()});function Px(n){const t=h.cells[n];if(!t)return;t.rack;let e=tt("#rackPanel");e||(e=document.createElement("aside"),e.id="rackPanel",e.setAttribute("aria-label","Raf içeriği"),tt("#app").append(e));const i=Object.values(h.cells).filter(s=>s.rack===t.rack&&s.material).sort((s,r)=>s.bay-r.bay||r.level-s.level),a=Object.values(h.cells).filter(s=>s.rack===t.rack&&!s.material).length;e.innerHTML=`<div class="rk-head"><div><h2>Raf ${t.rack}</h2><small>${i.length} dolu göz${a?` · ${a} boş`:""}</small></div><button class="close" data-rk="x" aria-label="Kapat">✕</button></div>
    <ul>${i.map(s=>`<li><button data-rkcell="${s.id}" class="${s.id===n?"cur":""}"><b>${h.materials[s.material].name}</b><small>Depo · Raf ${s.rack} · Göz ${String(s.bay).padStart(2,"0")} · Kat ${s.level}</small></button></li>`).join("")}</ul>`,requestAnimationFrame(()=>e.classList.add("open")),pt.highlightCells(i.map(s=>s.id))}function xu(){const n=tt("#rackPanel");n?.classList.contains("open")&&(n.classList.remove("open"),pt.clearHighlight())}document.addEventListener("click",n=>{if(n.target.closest('[data-rk="x"]'))return xu();const t=n.target.closest("[data-rkcell]");t&&(document.querySelectorAll("#rackPanel .cur").forEach(e=>e.classList.remove("cur")),t.classList.add("cur"),pt.highlightCells([t.dataset.rkcell]))});function Lx(){const n=jn(),t=Number(lt().split(":")[0]),e=t<12?"Günaydın":t<18?"İyi günler":"İyi akşamlar",i=h.dayReports.at(-1),a=h.sequence.map(l=>h.workOrders[l]).filter(l=>l.done<l.qty&&l.due<=wu()),s=Object.values(h.machines).filter(l=>l.status!=="running"),r=oe.shortages.filter(l=>!l.openPO&&l.at<=wu()),o=ce==="personel"?[]:fu().filter(l=>ce==="yonetim"||l.dept===ce).slice(0,3),c=ce==="personel"?In.filter(l=>l.to===Lt.id&&l.status!=="yapildi"):[],u=l=>`<li>${l}</li>`;return`<div class="bf-top"><div><small>${ka()} · ${n?`${n.name} ${er(n.s)}–${er(n.e)}`:"Bugün"}</small><h2>${e}, ${Zi(Lt.name)}</h2></div><button class="close" data-bf="x" aria-label="Kapat">✕</button></div>
    ${i?`<div class="bf-sec"><h4>Dün</h4><p>${i.short}</p></div>`:""}
    <div class="bf-grid">
      <div><b>${a.length}</b><small>bugün teslim edilecek sipariş</small></div>
      <div class="${oe.late.length?"bad":""}"><b>${oe.late.length}</b><small>gecikme riski</small></div>
      <div class="${s.length?"warn":""}"><b>${s.length}</b><small>çalışmayan makine</small></div>
      <div class="${r.length?"warn":""}"><b>${r.length}</b><small>bugün bitecek malzeme</small></div>
    </div>
    ${ce==="personel"?`<div class="bf-sec"><h4>Sana gelen işler</h4><ul>${c.map(l=>u(l.title)).join("")||u("Bekleyen işin yok.")}</ul></div>`:`<div class="bf-sec"><h4>Bugün önce bunlar</h4><ul>${o.map(l=>u(`${l.title}${l.doer&&l.doer.id!==Lt.id?` <small>→ ${l.doer.name}</small>`:""}`)).join("")||u("Acil iş yok.")}</ul></div>`}
    ${s.length&&ce!=="personel"?`<div class="bf-sec"><h4>Makineler</h4><ul>${s.slice(0,4).map(l=>u(`${l.name}: ${$n[l.status].label.toLocaleLowerCase("tr-TR")}${l.stopReason?` (${l.stopReason})`:""} · operatör ${l.operator}`)).join("")}</ul></div>`:""}
    ${ce!=="personel"?(()=>{const l=Object.values(h.machines).map(d=>({m:d,sh:Sn(d.id)})).filter(d=>d.sh&&(d.sh.level==="warn"||d.sh.level==="alarm")&&d.m.status==="running");return l.length?`<div class="bf-sec"><h4>Sensör uyarısı</h4><ul>${l.map(d=>u(`${d.m.name}: ${d.sh.worst.key} ${rt(d.sh.worst.value,1)} ${d.sh.worst.unit}`)).join("")}</ul></div>`:""})():""}
    ${a.length&&ce!=="personel"?`<div class="bf-sec"><h4>Bugünkü teslimler</h4><ul>${a.slice(0,4).map(l=>u(`${l.customer} · ${rt(l.qty-l.done)} ${Pe} · ${lt(l.due)}`)).join("")}</ul></div>`:""}
    <div class="bf-foot"><button class="btn primary big" data-bf="go">Güne başla</button><small>Gün sonu özeti ${n?er(n.e):"gün sonunda"} otomatik hazırlanır.</small></div>`}function Tr(n=!1){if(!Lt)return;const t=`ft:${Li}:brief:${h.day}:${Lt.id}`;if(!n&&sessionStorage.getItem(t))return!1;sessionStorage.setItem(t,"1");let e=tt("#brief");return e||(e=document.createElement("div"),e.id="brief",e.setAttribute("role","dialog"),e.setAttribute("aria-label","Sabah özeti"),tt("#viewport").append(e)),e.innerHTML=`<div class="bf">${Lx()}</div>`,e.hidden=!1,!0}document.addEventListener("click",n=>{const t=n.target.closest("[data-bf]");t&&(tt("#brief").hidden=!0,t.dataset.bf==="go"&&!Po()&&!tt("#dayEnd")&&(hr(),Ds(),yr()))});function Dx(){Co(),Ds(),ii?.(),tn();const n=ko(),t=In.filter(a=>a.status==="yapildi"&&a.doneAt>=h.shiftStart);h.dayReports.push({day:h.day,text:n,short:`${rt(h.producedToday)} ${Pe} üretildi · ${oe.late.length} sipariş gecikme riskinde · ${t.length} görev yapıldı${t.filter(a=>a.remindedAt).length?`, ${t.filter(a=>a.remindedAt).length} tanesi hatırlatmadan sonra`:""}.`});let e=tt("#dayEnd");e||(e=document.createElement("div"),e.id="dayEnd",e.setAttribute("role","dialog"),e.setAttribute("aria-label","Gün sonu özeti"),document.body.append(e));const i=n.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/\*([^*\n]+)\*/g,"<b>$1</b>").replace(/_([^_\n]+)_/g,"<i>$1</i>");e.innerHTML=`<div class="de"><div class="bf-top"><div><small>${ka()} · ${lt()}</small><h2>Gün sonu özeti</h2></div></div>
    <p class="hint-txt" style="margin-top:0">Vardiya bitti, hat durdu. Rapor hazır: kopyalayıp WhatsApp grubuna ya da e-postaya yapıştırın.</p>
    <div class="shift-txt">${i}</div>
    <div class="inline" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn" id="shiftCopy">Metni kopyala</button><button class="btn" id="shiftTxt">İndir (.txt)</button><span style="flex:1"></span><button class="btn primary" data-de="next">Ertesi güne geç · ${er(jn().s)}</button></div></div>`}document.addEventListener("click",n=>{n.target.closest('[data-de="next"]')&&(tt("#dayEnd")?.remove(),In.filter(t=>t.status!=="yapildi").forEach(t=>t.carry=!0),hp(),In.filter(t=>t.carry&&t.status!=="yapildi").forEach(t=>{t.at=h.minute,t.status="bekliyor",isFinite(t.respondAt)&&(t.respondAt=h.minute+Math.round(3+fn()*8))}),hr(),Ds(),yr(),Tr(!0))});Gn("dayEnd",()=>{Co(),setTimeout(Dx,0)});Gn("minute",Tx);function $x(){return We("Şablon ve ERP dosyaları","Veri kaynağı")+`<div id="datasrcBody">${_x()}</div>`}function tn(){oe=ji(),Dn=Ep(oe),lr=wp(oe),Dn.filter(n=>!_r(n)).forEach(n=>Tf(n)),lr.forEach(n=>ax(n)),Object.values(h.machines).forEach(n=>{n.status==="fault"&&n.faultAt!=null&&kt.notify("sistem","bakim",`${n.name} arızalı`,`${n.stopReason}. Onarım veya yedek parça gerekiyor.`,`fault:${n.id}:${n.faultAt}`,"error")}),Db(Dn),Mr(),yr(),Aa(),pt.setCritical(oe.shortages.filter(n=>!n.openPO).map(n=>n.code)),me?.type!=="invest"&&pt.setBottlenecks(Ge===0?bf():{}),pt.setFlowTags(dx(),Er),Object.values(h.machines).forEach(n=>pt.updateMachine(n,Mu(n))),["amt","unitQ"].includes(document.activeElement?.id)||gx()}function Mu(n){const t=Sn(n.id);return n.status!=="running"||!t?{}:t.level==="warn"||t.level==="alarm"?{risk:1,note:`${t.worst.key} ${rt(t.worst.value,1)} ${t.worst.unit}`}:n.prevAt!=null?{risk:.6,note:`bakım ${lt(n.prevAt)}`}:{}}Gn("machine",n=>pt.updateMachine(n,Mu(n)));Gn("cell",n=>pt.updateCell(n));Gn("shipment",n=>pt.updateShipment(n));Gn("shipment-new",n=>pt.newTruckArrives(n));Gn("purchase-arrived",n=>pt.purchaseDelivery(n));Gn("log",Mx);Gn("alert",n=>{});Gn("message",()=>Mr());Gn("tick",tn);Object.values(h.machines).forEach(n=>pt.updateMachine(n,Mu(n)));Nf();zf();tn();window.__booted=!0;Lt&&setTimeout(()=>Tr(),300);sessionStorage.getItem("erp:tour")&&(sessionStorage.removeItem("erp:tour"),Df());
