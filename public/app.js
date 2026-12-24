const socket=io();
let roomCode=null, myId=null, state=null, isHost=false, lastDice=null, selectedToken="dog", selectedColor="#7868ff", pendingModalKey=null;
const $=id=>document.getElementById(id);
const lobby=$("lobby"),roomView=$("room"),gameView=$("game");
function show(view){[lobby,roomView,gameView].forEach(x=>x.classList.add("hidden"));view.classList.remove("hidden")}
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2400)}
function name(){return $("playerName").value.trim()||"O‘yinchi"}
const TOKEN_LABELS={dog:"Scottie dog",hat:"Top hat",car:"Race car",ship:"Battleship",boot:"Boot",wheel:"Wheelbarrow",thimble:"Thimble",iron:"Iron"};
const TOKEN_SRC=id=>`/assets/token-${id}.png`;
function setupPickers(){document.querySelectorAll("[data-token]").forEach(b=>b.onclick=()=>{selectedToken=b.dataset.token;document.querySelectorAll("[data-token]").forEach(x=>x.classList.toggle("selected",x===b))});document.querySelectorAll("[data-color]").forEach(b=>b.onclick=()=>{selectedColor=b.dataset.color;document.querySelectorAll("[data-color]").forEach(x=>x.classList.toggle("selected",x===b))})}
function applyTheme(day){document.body.classList.toggle("day",day);$("themeToggle").textContent=day?"🌙 Tun":"☀️ Kun";localStorage.setItem("monopoly-theme",day?"day":"night")}
function setupAppearance(){applyTheme(localStorage.getItem("monopoly-theme")==="day");$("themeToggle").onclick=()=>applyTheme(!document.body.classList.contains("day"));$("paletteChoice").onchange=e=>{document.body.dataset.palette=e.target.value;localStorage.setItem("monopoly-palette",e.target.value)};const palette=localStorage.getItem("monopoly-palette")||"violet";$("paletteChoice").value=palette;document.body.dataset.palette=palette}
setupPickers();setupAppearance();
function enter(data,host=false){roomCode=data.code;state=data.state;isHost=host;show(roomView);$("roomCodeLabel").textContent=roomCode;$("bigCode").textContent=roomCode;renderRoom()}
function renderRoom(){if(!state)return;$("playerCount").textContent=`${state.players.length}/4`;$("playersList").innerHTML=state.players.map((p,i)=>`<div class="player-row"><div class="avatar" style="background:${p.color}"><img src="${TOKEN_SRC(p.token||"dog")}" alt=""></div><div><b>${esc(p.name)}</b><small>${i===0?"Xona egasi":"O‘yinchi"} · ${p.connected===false?"Aloqa uzilgan":"Tayyor"}</small></div></div>`).join("");$("hostControls").classList.toggle("hidden",!isHost);$("startBtn").disabled=state.players.length<2}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
$("createBtn").onclick=()=>socket.emit("createRoom",{name:name(),mapId:$("mapChoice").value,token:selectedToken,color:selectedColor},r=>{if(!r.ok)return $("lobbyError").textContent=r.error;myId=socket.id;enter(r,true)});
$("joinBtn").onclick=()=>{const code=$("roomCode").value.trim().toUpperCase();socket.emit("joinRoom",{code,name:name(),token:selectedToken,color:selectedColor},r=>{if(!r.ok)return $("lobbyError").textContent=r.error;myId=socket.id;enter(r,false)})};
$("roomCode").oninput=e=>e.target.value=e.target.value.toUpperCase();
$("copyBtn").onclick=()=>{navigator.clipboard?.writeText(roomCode);toast("Xona kodi nusxalandi: "+roomCode)};
$("startBtn").onclick=()=>socket.emit("startGame",{code:roomCode},r=>{if(!r?.ok)toast(r?.error||"Boshlab bo‘lmadi")});
$("rollBtn").onclick=()=>{const d=$("diceDisplay");d.classList.remove("rolling");void d.offsetWidth;d.classList.add("rolling");socket.emit("roll",{code:roomCode})};
$("rulesBtn").onclick=()=>$("rulesModal").classList.remove("hidden");
$("closeRules").onclick=()=>$("rulesModal").classList.add("hidden");
$("rulesModal").onclick=e=>{if(e.target===$("rulesModal"))$("rulesModal").classList.add("hidden")};
socket.on("state",s=>{state=s;if(!roomCode||s.code!==roomCode)return;if(s.started){show(gameView);renderGame()}else{show(roomView);renderRoom()}});
function boardGrid(){
 const cells={};let n=0;
 // Standard Monopoly orientation: GO bottom-right, then clockwise around the perimeter.
 for(let c=10;c>=0;c--)cells[`10-${c}`]=n++;
 for(let r=9;r>=1;r--)cells[`${r}-0`]=n++;
 for(let c=0;c<=10;c++)cells[`0-${c}`]=n++;
 for(let r=1;r<=9;r++)cells[`${r}-10`]=n++;
 return cells;
}
function renderBoard(){
 const grid=$("board"),coords=boardGrid();grid.innerHTML="";
 Object.entries(coords).forEach(([pos,index])=>{const sq=state.board[index],owner=state.owners[index],players=state.players.filter(p=>p.pos===index&&!p.bankrupt);
 const tile=document.createElement("div");tile.className="tile"+([0,10,20,30].includes(index)?" corner":"")+` ${sq.type||""}`;
 tile.style.gridRow=Number(pos.split("-")[0])+1;tile.style.gridColumn=Number(pos.split("-")[1])+1;
 const stripe=sq.color?`<div class="stripe" style="background:${sq.color}"></div>`:"";
 const icon=sq.type==="start"?"➜":sq.type==="tax"?"％":sq.type==="rail"?"🚉":sq.type==="utility"?"⚡":sq.type==="chance"?"?":sq.type==="chest"?"▣":sq.type==="jail"?"🔒":sq.type==="parking"?"🅿":sq.type==="gotojail"?"🚔":"";
 const ownerPlayer=owner?state.players.find(p=>p.id===owner):null;
 tile.innerHTML=`${stripe}<div class="tile-name">${icon} ${esc(sq.name)}</div>${sq.price?`<div class="tile-price">$${sq.price}</div>`:""}<div class="owned-markers">${ownerPlayer?`<span class="owner-chip" style="background:${ownerPlayer.color}" title="${esc(ownerPlayer.name)}"></span>`:""}</div><div class="tokens">${players.map(p=>`<span class="token-piece" title="${esc(p.name)}" style="--piece-color:${p.color}"><img src="${TOKEN_SRC(p.token||"dog")}" alt="${esc(TOKEN_LABELS[p.token]||"Game piece")}"></span>`).join("")}</div>`;
 if(ownerPlayer){tile.classList.add("owned");tile.style.setProperty("--owner-color",ownerPlayer.color)}
 grid.appendChild(tile);
 });
}
function showPurchase(q,sq){const key=`${q.player}:${q.index}:${q.price}`;if(pendingModalKey===key&&!$("purchaseModal").classList.contains("hidden"))return;pendingModalKey=key;$("purchaseTitle").textContent=sq.name;$("deedName").textContent=sq.name;$("deedPrice").textContent=`$${q.price}`;$("deedRent").textContent=`$${sq.rent||0}`;$("deedBand").style.background=sq.color||"#344563";$("purchaseDescription").textContent=`${sq.name} xaritada siz turgan katak. Uni $${q.price} ga sotib olasizmi?`;$("purchaseModal").classList.remove("hidden");$("buyBtn").onclick=()=>socket.emit("buy",{code:roomCode},r=>{if(!r?.ok)toast(r?.error||"Xatolik");else{$("purchaseModal").classList.add("hidden");pendingModalKey=null}});$("skipBtn").onclick=()=>{socket.emit("skipBuy",{code:roomCode});$("purchaseModal").classList.add("hidden");pendingModalKey=null};$("purchaseClose").onclick=$("skipBtn").onclick}

function renderGame(){
 $("gameRoomCode").textContent="ROOM "+roomCode; $("boardSignature").textContent=state.mapId==="classic"?"CLASSIC MONOPOLY":"MIRGIYOSOV.A";
 renderBoard();
 const current=state.players[state.current],mine=current?.id===socket.id;
 $("turnLabel").textContent=current?`Navbat: ${current.name}`:"O‘yin tugadi";
 $("currentPlayer").textContent=current?.name||"—";$("currentCash").textContent="$"+(current?.cash??0).toLocaleString("en-US");
 $("rollBtn").disabled=!mine||!!state.pending||!!state.winner||current?.bankrupt;
 $("mascotSpeech").textContent=state.pending?"Xarid qarorini tanlang!":(current?`${current.name}, navbatingizni kuzatyapman.`:"O‘yin yakunlandi.");$("centerStatus").textContent=state.winner?`G‘olib: ${state.players.find(p=>p.id===state.winner)?.name}`:state.pending?"Mulk bo‘yicha qaror kutilmoqda":`${current?.name||""} yurishi`;
 $("gamePlayers").innerHTML=state.players.map(p=>`<div class="mini-player"><span class="mini-identity"><img src="${TOKEN_SRC(p.token||"dog")}" alt=""><i style="background:${p.color}"></i>${esc(p.name)} ${p.id===current?.id?"◀":""}</span><span class="money">$${p.cash.toLocaleString("en-US")}</span></div>`).join("");
 $("gameLog").innerHTML=state.log.slice().reverse().map(x=>`<div class="log-item">${esc(x)}</div>`).join("");
 const area=$("actionArea");area.innerHTML="";
 if(state.pending?.player===socket.id){const q=state.pending,sq=state.board[q.index];showPurchase(q,sq)}else{$("purchaseModal").classList.add("hidden");pendingModalKey=null}
 if(state.winner){$("rollBtn").disabled=true;area.innerHTML=`<div style="color:#50dcb9;margin-top:12px;font-weight:700">🏆 O‘yin yakunlandi!</div>`}
 const dieFaces=["","⚀","⚁","⚂","⚃","⚄","⚅"];const dice=state.lastDice||[5,5];$("diceDisplay").innerHTML=`<span class="die">${dieFaces[dice[0]]}</span><span class="die">${dieFaces[dice[1]]}</span>`;
}
socket.on("connect",()=>{});
socket.on("disconnect",()=>toast("Server bilan aloqa uzildi."));
