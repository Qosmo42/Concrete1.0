/* Only mounted in the standalone map. Keep navigation local to this frame. */
'use strict';
module.exports=function direct({$,api,room,me,text,hide,show,call,dismiss,toast,panel,map,renderLobby,tellParent}){
 document.body.classList.add('portable');
 $('people').insertAdjacentHTML('afterend','<section class="sheet" id="duoBox"><header><h2 id="playMode"></h2><button class="text" data-do="direct" id="directBtn"></button></header><div id="skillPick" aria-label="电脑难度"><button data-level="0">轻松</button><button data-level="1">标准</button><button data-level="2">挑战</button></div><small id="duoTip"></small></section>');
 const levels=['轻松','标准','挑战'];
 function refresh(){
  const r=room(),single=api.solo;if(!r)return;
  hide('releaseSeat');hide('invite');hide('rounds',false);
  text('playMode',single?'电脑练习':'双人直连');text('directBtn',single?'双人直连':'断开直连');
  text('duoTip',single?'选好项目和角色就能开局。也可以约朋友一起玩。':'两人已连接。房主选项目，双方都点准备。');
  text('leave','回校园');hide('skillPick',!single);
  document.querySelector('#mast [data-do=help]').title='如何一起玩';
  document.querySelector('.bannerText .kicker').innerHTML='<b></b>'+(single?'校园活动':'双人直连');
  document.querySelector('#rounds [data-do=speak]').hidden=single;
  document.querySelector('#tools [data-do=speak]').hidden=single;
  document.querySelector('#credits').textContent='榆中校区　·　校园运动与桌游';
  document.querySelector('#teamSetup [data-mode=coop]').disabled=single||me()!==0;
  for(const b of $('skillPick').children)b.setAttribute('aria-pressed',String(+b.dataset.level===api.level));
  if(single){
   document.querySelector('#link').textContent='单人模式';
   text('bannerHint','校内实景 · 和电脑来一局');
   text('teamExplain','你带青队，对方由电脑带队。双人直连后可同队合作。');
   hide('members');
   const seats=$('seats').children;
   if(seats[1]){seats[1].querySelector('small').textContent='电脑 · '+levels[api.level];seats[1].querySelector('.state span').textContent='就绪';seats[1].querySelector('.state').classList.remove('off')}
   if(seats[0]){seats[0].querySelector('small').textContent='我';seats[0].querySelector('.state').hidden=true}
   if(!$('ready').disabled)$('ready').innerHTML='开始游戏 <span aria-hidden="true">→</span>';
   if($('record').firstChild?.textContent.includes('胜局'))$('record').firstChild.textContent='胜局　我 / 电脑';
   else $('record').innerHTML='<p>每局结束后可继续挑战或回到校园。</p>'
  }else hide('members',false)
 }
 $('skillPick').onclick=e=>{const b=e.target.closest('[data-level]');if(b){api.setup(+b.dataset.level);refresh()}};
 function report(s,err=false){
  const el=$('transferMsg');if(el){el.textContent=s;el.classList.toggle('problem',err)}
 }
 function enter(){
  if(!api.solo){show('direct','结束双人直连','<p>断开后，双方将回到各自的单人练习。当前双人战绩会清空。</p>',call('close','取消')+call('unlink','断开直连','primary'));return}
  show('direct','两台电脑直接玩','<p>两台电脑连同一 Wi-Fi 或私人热点，各自打开这份 HTML。请只和信任的朋友交换口令。</p><div id="directions">'+call('createOffer','我是房主','primary')+call('createAnswer','我是朋友','ghost')+'</div><div id="transferBox" hidden><p id="transferHelp"></p><section id="exportArea" hidden><textarea readonly id="outCode" rows="2" aria-label="发给朋友的口令"></textarea>'+call('copyDirect','复制口令')+'</section><section id="importArea" hidden><textarea id="inCode" rows="2" placeholder="粘贴对方的完整口令" aria-label="对方的口令" spellcheck="false"></textarea><button data-do="pairSubmit" class="primary" id="pairSubmit"></button></section></div><p role="status" id="transferMsg"></p><small>口令只用于本次连接，可能包含局域网地址。保持两个页面打开。若网络隔离设备，请改用私人热点。</small>',call('close','返回大厅'))
 }
 let guest=false,busy=false;
 async function makeCode(q){
  if(busy)return;busy=true;
  for(const b of document.querySelectorAll('#directions button,#pairSubmit'))b.disabled=true;
  try{
   const reply=await api.start(guest,q);
   if(panel()!=='direct')return;
   $('outCode').value=reply;hide('exportArea',false);hide('importArea',guest);
   if(guest)text('transferHelp','2　把回应口令发回给房主，保留此窗口。');
   else text('transferHelp','1　复制邀请口令交给朋友，再粘贴朋友发回的回应口令。')
  }catch(e){report(e.name==='InvalidCharacterError'?'口令不完整，请重新复制。':e.message,true)}
  finally{busy=false;for(const b of document.querySelectorAll('#directions button,#pairSubmit'))b.disabled=false}
 }
 async function handle(k){
  if(k==='direct'){enter();return}
  if(k==='unlink'){dismiss();api.restore();return}
  if(k==='createOffer'||k==='createAnswer'){
   guest=k==='createAnswer';api.cancel();hide('transferBox',false);hide('exportArea');hide('importArea',!guest);
   $('inCode').value='';text('pairSubmit',guest?'生成回应口令':'确认连接');
   report('');text('transferHelp',guest?'1　请在这里粘贴房主的邀请口令。':'正在创建邀请…');
   if(!guest)await makeCode('');return
  }
  if(k==='pairSubmit'){
   const code=$('inCode').value;
   if(guest){await makeCode(code);return}
   try{await api.accept(code)}catch(e){report('请检查回应口令是否完整，并使用本次邀请对应的回应。',true)}
   return
  }
  if(k==='copyDirect'){
   const out=$('outCode');out.select();
   try{await navigator.clipboard.writeText(out.value);report('已复制。只发给本次一起玩的朋友。')}
   catch{report(document.execCommand('copy')?'已复制。':'已选中，按 Ctrl+C 复制。')}
  }
 }
 api.subscribe((s,role)=>{
  if(panel()==='direct')report(s);
  if(role!=='solo'){
   dismiss();toast('双人已连接，选好项目后双方点准备');
   if(room()?.stage==='lobby')renderLobby()
  }
  if(role==='solo'&&s.includes('切回练习'))toast(s)
 });
 return {handle,refresh,enter}
}
