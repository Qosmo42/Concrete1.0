const $=id=>document.getElementById(id)
const specs={angle:['Incline','°',5,70],length:['Ramp',' cm',5,40],radius:['Radius',' mm',2,30],release:['Release','%',0,80],lift:['Lift',' mm',1,100],gravity:['Gravity',' m/s²',1,20],friction:['Friction','',0,1],bounce:['Elasticity','',0,1]}
let params={},original,images=[],data,t=0,playing=false,seq=0,timer,prev=0
for(const [k,[label,unit,min,max]] of Object.entries(specs)){
 $('controls').insertAdjacentHTML('beforeend','<label>'+label+'<output id="o'+k+'"></output><input type="range" id="'+k+'" min="'+min+'" max="'+max+'" step=".01"></label>')
 $(k).oninput=()=>{params[k]=+$(k).value;labels();run()}
}
function labels(){for(let k in params){$(k).value=params[k];$('o'+k).textContent=+params[k].toFixed(2)+specs[k][1]}}
async function api(path,body){
 const response=await fetch('/'+path,{method:'POST',headers:{'X-Genesis':'1'},body})
 const d=await response.json()
 if(!response.ok)throw Error(d.error)
 return d
}
function load(p,note,pics){
 original={gravity:9.81,friction:.55,bounce:.15,...p}
 params={...original};images=pics;$('note').textContent=note
 $('step').hidden=!pics.length;$('source').style.display=pics.length?'block':'none'
 $('step').onchange();labels();run()
}
$('step').onchange=()=>{if(images.length)$('source').src=images[$('step').selectedIndex]}
async function photo(file){
 try{const d=await api(file?'photo':'example',file);load(d.params,d.note,d.images)}
 catch(e){$('message').textContent=e.message+' Previous scene retained.'}
}
$('file').onchange=e=>{if(e.target.files.length)photo(e.target.files[0]);e.target.value=''}
$('demo').onclick=()=>photo()
$('restore').onclick=()=>{if(original){params={...original};labels();run()}}
function run(){
 const id=++seq
 clearTimeout(timer)
 $('message').textContent=''
 timer=setTimeout(async()=>{
 try{
 const d=await api('run',JSON.stringify(params))
 if(id!==seq)return
 data=d
 const w=d.outside.map(k=>specs[k][0])
 $('warning').className=w.length?'warn':''
 $('warning').textContent=w.length?'Outside training range • '+w.join(', ')+'. Treat the forecast as extrapolation.':'Within sampled parameter ranges · 20 comparisons'
 $('avg').textContent=(d.errors.reduce((a,b)=>a+b)/20).toFixed(2)+' mm'
 $('final').textContent=d.errors[19].toFixed(2)+' mm'
 $('impact').textContent=d.events.ramp?(1000*d.events.ramp).toFixed(1)+' ms':'—'
 seek(0,true)
 }catch(e){if(id===seq)$('message').textContent=e.message+' Showing previous run.'}
 },80)
}
const ctx=$('stage').getContext('2d'),chart=$('chart').getContext('2d')
function line(c,pts,color,width=3,dash=[]){
 c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y))
 c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([])
}
function dot(c,[x,y],r,color,ring=false){
 c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=c.strokeStyle=color;c.lineWidth=5;ring?c.stroke():c.fill()
}
function text(c,str,x,y,color){c.fillStyle=color;c.font='26px system-ui';c.fillText(str,x,y)}
function mix(arr,i){
 const j=Math.min(arr.length-2,Math.floor(i)),u=i-j
 return arr[j].map((v,k)=>v*(1-u)+u*arr[j+1][k])
}
const mint='#64efbf',gold='#ffbf68'
function paint(){
 if(!data)return
 const {A,r,frames,pred,errors}=data,points=frames.map(v=>v.slice(1,3)),guesses=[points[0],...pred]
 const all=[A,[0,0],...points,...pred],xs=all.map(p=>p[0]),ys=all.map(p=>p[1])
 const left=Math.min(...xs)-r,right=Math.max(...xs)+r,top=Math.max(...ys)+r,bottom=Math.min(0,Math.min(...ys)-r)
 const scale=Math.min(1230/(right-left),455/(top-bottom))
 const xy=([x,y])=>[700+(x-(right+left)/2)*scale,325-(y-(top+bottom)/2)*scale]
 ctx.clearRect(0,0,1400,630)
 for(let x=0;x<1400;x+=60)line(ctx,[[x,0],[x,630]],'#203840',2)
 for(let y=0;y<630;y+=60)line(ctx,[[0,y],[1400,y]],'#203840',2)
 text(ctx,'●  Physics engine',40,52,mint);text(ctx,'○  Neural forecast',320,52,gold)
 line(ctx,[xy(A),xy([0,0]),[1390,xy([0,0])[1]]],'#a3bbc2',9)
 line(ctx,points.map(xy),mint,4)
 line(ctx,guesses.map(xy),gold,5,[12,10])
 const [,x,y,a]=mix(frames,t/2.5),pos=xy([x,y]),q=xy(mix(guesses,t/20))
 dot(ctx,pos,r*scale,mint);line(ctx,[pos,[pos[0]-r*scale*Math.sin(a),pos[1]-r*scale*Math.cos(a)]],'#123441',5)
 dot(ctx,q,r*scale,gold,true);dot(ctx,q,5,gold)
 const idx=Math.round(t/20)-1
 text(ctx,idx<0?'Release position':'Sample '+(idx+1)+'   /   '+errors[idx].toFixed(2)+' mm at '+(idx+1)*20+' ms',40,604,'#f1fafa')
 $('time').value=t;$('clock').textContent=Math.round(t)+' ms'
 chart.clearRect(0,0,1400,235)
 const max=Math.max(.1,...errors),coords=errors.map((v,i)=>[76+i*66,180-145*v/max])
 line(chart,[[76,180],[1330,180]],'#b3c6c7')
 line(chart,coords,'#157864',4)
 coords.forEach((p,i)=>dot(chart,p,i===idx?11:6,i===idx?'#e47828':'#157864'))
 text(chart,max.toFixed(1),0,40,'#47646a')
 for(let i of [0,4,9,14,19])text(chart,(i+1)*20+' ms',coords[i][0]-32,223,'#47646a')
}
function seek(ms,on=false){t=ms;playing=on;$('play').textContent=on?'Pause':'Play';paint()}
$('time').oninput=()=>seek(+$('time').value)
$('play').onclick=()=>seek(t===400?0:t,!playing)
$('reset').onclick=()=>seek(0)
$('peak').onclick=()=>{if(data)seek(20*(1+data.errors.indexOf(Math.max(...data.errors))))}
$('chart').onclick=e=>seek(20*Math.max(1,Math.min(20,1+Math.round((e.offsetX*1400/$('chart').clientWidth-76)/66))))
function tick(now){if(playing&&data){t+=Math.min(50,now-prev)*Number($('speed').value);if(t>400)t=0;paint()}prev=now;requestAnimationFrame(tick)}
requestAnimationFrame(tick)
let taps=[],draft
const pad=$('pad').getContext('2d')
function sketch(){
 pad.clearRect(0,0,700,370);draft=null
 $('hint').textContent=['1 · Ramp top','2 · Ramp foot','3 · Ball centre',''][taps.length]
 taps.forEach(p=>dot(pad,p,5,'#164037'))
 if(taps.length>=2)line(pad,taps.slice(0,2),'#164037',4)
 if(taps.length===3){
 const [[a,b],[u,v],[x,y]]=taps,theta=Math.atan2(v-b,u-a),L=Math.hypot(u-a,v-b),r=L*12/130
 const hit=x-r*Math.sin(theta),lift=b+(hit-a)*Math.tan(theta)-r*Math.cos(theta)-y
 dot(pad,[x,y],r,'#168a77',true)
 draft={length:13,radius:12,angle:theta*180/Math.PI,release:100*(hit-a)/(u-a),lift:lift*130/L}
 if(Object.keys(draft).some(k=>!(draft[k]>=specs[k][2]&&draft[k]<=specs[k][3])))draft=null
 $('hint').textContent=draft?'Ready · 13 cm ramp, 12 mm radius':'Try again. Draw a long slope down to the right. Leave a gap above its upper third.'
 }
 $('use').disabled=!draft
}
$('pad').onclick=e=>{if(taps.length<3){taps.push([e.offsetX*700/$('pad').clientWidth,e.offsetY*370/$('pad').clientHeight]);sketch()}}
$('clear').onclick=()=>{taps=[];sketch()}
$('sketch').onclick=()=>{$('clear').click();$('dialog').showModal()}
$('cancel').onclick=()=>$('dialog').close()
$('use').onclick=()=>{load(draft,'Manual geometry. The ramp starts at 13 cm. Ground is horizontal.',[]);$('dialog').close()}
params={angle:25,length:16,radius:12,release:25,lift:15,gravity:9.81,friction:.55,bounce:.15}
labels();run();photo()

