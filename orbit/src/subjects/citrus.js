import {drawMap,random,PI,TAU} from '../../../src/core.js'

// The artwork is laid out on the unrolled wall, in millimetres.
// All three jobs use the same hand-drawn logotype and die line.
const papers={
  52:{light:'#fe5414',shade:'#bb2009',deep:'#811e0d',key:'#093c34',ribbon:'#03593e',rind:'#ff930a',pulp:'#ffaf01',meat:'#ffbf30',limb:'#fff7bc',fizz:'ORANGE',taste:'SWEET ORANGE',origin:'甜橙',hue:[1.11,.808,.847]},
  37:{light:'#11bd6c',shade:'#00634e',deep:'#034436',key:'#082f38',ribbon:'#024c34',rind:'#90c423',pulp:'#c1e230',meat:'#e1f460',limb:'#fff9b9',fizz:'LIME',taste:'KEY LIME',origin:'青柠',hue:[1.14,1.04,.887]},
  93:{light:'#fd5063',shade:'#b20e42',deep:'#860938',key:'#551638',ribbon:'#a1093e',rind:'#ffcf53',pulp:'#ff5865',meat:'#ff7462',limb:'#fff0ba',fizz:'RUBY',taste:'GRAPEFRUIT',origin:'西柚',hue:[1.12,.92,1.02]}
}
const white='#fffbdf'
function spot(c,x,y,r,color){
  c.fillStyle=color
  c.beginPath();c.arc(x,y,r,0,TAU);c.fill()
}
function citrus(c,ink,rand,x,y,r,rotation,cut=false){
  c.save();c.translate(x,y);c.rotate(rotation)
  if(cut){c.beginPath();c.rect(-r-1,-.42,2*r+2,r+1);c.clip()}
  spot(c,0,0,r,ink.rind)
  spot(c,0,0,r*.914,ink.limb)
  // Small islands of pith, variable-width septa and long vesicles.
  c.lineCap='round'
  for(let i=0;i<160;i++){
    const t=TAU*i/160,d=rand(.928,.983)*r
    spot(c,Math.cos(t)*d,Math.sin(t)*d,rand(.028,.12),i%2?'#fff79b9c':'#b24e0b69')
  }
  for(let i=0;i<10;i++){
    const a=TAU*i/10,b=a+.314
    c.save();c.rotate(a)
    const R=r*rand(.807,.848),u=.255
    c.fillStyle=i%3?ink.pulp:ink.meat
    c.beginPath();c.moveTo(r*.094,-.17)
    c.lineTo(.887*R,-.267*R);c.quadraticCurveTo(.956*R,-.292*R,.969*R,-.214*R)
    c.quadraticCurveTo(1.036*R,.008*R,.963*R,.225*R)
    c.quadraticCurveTo(.948*R,.289*R,.88*R,.27*R)
    c.lineTo(.097*r,.166);c.quadraticCurveTo(.058*r,0,.094*r,-.17);c.fill()
    c.save();c.clip()
    for(let j=0;j<34;j++){
      const q=R*rand(.17,.945),t=rand(-u,u),k=rand(.5,2.1)*r/21
      c.strokeStyle=j%4?'#fff8a060':'#b64c182b';c.lineWidth=rand(.093,.324)
      c.beginPath();c.moveTo(q,q*t);c.lineTo(q+k,(q+k)*t+.04);c.stroke()
    }
    c.restore()
    if(i===2||i===6||i===9){
      c.fillStyle=ink.limb
      c.beginPath();c.ellipse(r*.448,r*.033,r*.069,.34,b*.032,0,TAU);c.fill()
    }
    c.restore()
  }
  c.restore()
}
function brand(c,ink){
  // Soft corners on the counter and the printed edge. Outlines are
  // paths so the front looks the same on macOS, Windows and mobile.
  const p=new Path2D('M0 0L11.18 0C16.42 0 19.36 2.41 19.36 7.21C19.36 12.17 15.77 14.32 10.14 14.32L6.76 14.32L6.76 21L0 21ZM6.76 4.62L6.76 9.78L9.49 9.78C11.66 9.78 12.55 9.06 12.55 7.2C12.55 5.5 11.64 4.62 9.58 4.62Z')
  const o=new Path2D('M10.82 -.43C17.37 -.43 21.7 3.28 21.7 10.29C21.7 17.63 17.3 21.43 10.7 21.43C4.22 21.43 0 17.5 0 10.41C0 3.62 4.38 -.43 10.82 -.43ZM10.86 4.76C8.13 4.76 6.94 6.5 6.94 10.4C6.94 14.63 8.34 16.21 10.8 16.21C13.48 16.21 14.72 14.61 14.72 10.37C14.72 6.56 13.57 4.76 10.86 4.76Z')
  const ex=new Path2D('M0 0H7.14L6.05 13.84H1.09ZM.56 15.52H6.62V21H.56Z')
  c.save();c.translate(103.25,48.02);c.rotate(-.148)
  c.lineJoin='round'
  const row=(x,y,tone,width)=>{
    c.save();c.translate(x,y);c.transform(.946,0,-.186,1,0,0)
    c.fillStyle=c.strokeStyle=tone;c.lineWidth=width
    for(const [v,shape] of [[-35.71,p],[-14.99,o],[8.32,p],[29.46,ex]]){
      c.save();c.translate(v,-10.5)
      if(width)c.stroke(shape)
      c.fill(shape,'evenodd');c.restore()
    }
    c.restore()
  }
  row(.61,1.82,ink.key,1.08)
  row(.03,0,ink.deep,1.66)
  row(.24,.87,ink.key,0)
  row(0,0,white,0)
  c.textAlign='center'
  c.font='900 2.46px Helvetica, Arial, sans-serif'
  c.fillText('F R E S H     •     1 9 8 7',5.4,-16.58,32.8)
  for(const j of [-1,1]){
    c.save();c.translate(5.6+15.1*j,-17.3)
    c.beginPath();c.moveTo(-2.36,-.08);c.lineTo(2.45,-.22);c.lineTo(2.45,.18);c.lineTo(-2.36,.17);c.fill()
    c.restore()
  }
  c.fillStyle=ink.ribbon
  c.beginPath();c.moveTo(-24.5,14.6);c.lineTo(22.7,14.6);c.lineTo(21.28,22);c.lineTo(-25.9,22);c.closePath();c.fill()
  c.fillStyle=white
  c.font='italic 900 4.16px Helvetica, Arial, sans-serif'
  c.fillText(ink.fizz+' FIZZ',-1.76,19.86,41.71)
  c.restore()
}
function bars(c,seed){
  const s='2001987'+String(seed).padStart(2,'0')+'355'
  // EAN-13 internal-use range. Guards have real parity and quiet zones.
  let sum=0
  for(let j=0;j<12;j++)sum+=(j%2?3:1)*Number(s[j])
  const code=s+(10-sum%10)%10
  const left='0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011'.split(' ')
  const invert=x=>x.replace(/[01]/g,b=>b==='1'?'0':'1')
  const pattern='LLGGLG'
  let bits='101'
  for(let j=1;j<=6;j++)bits+=pattern[j-1]==='L'?left[code[j]]:invert([...left[code[j]]].reverse().join(''))
  bits+='01010'
  for(let j=7;j<13;j++)bits+=invert(left[code[j]])
  bits+='101'
  c.save();c.translate(168.53,61.2)
  c.fillStyle=white;c.fillRect(-3.45,-1.73,31.64,22.2)
  c.fillStyle='#232725';c.font='2.66px Menlo, monospace';c.textAlign='center'
  for(let i=0;i<bits.length;i++)if(+bits[i])c.fillRect(.267*i,0,.273,i<3||i>=92||i>=45&&i<50?17.3:15.89)
  for(let j=0;j<13;j++)c.fillText(code[j],j===0?-1.71:(j<=6?j*7-.5:j*7+4.5)*.267,18.8)
  c.restore()
}
function information(c,ink,seed){
  c.textAlign='left';c.save();c.translate(11.5,21.64)
  c.fillStyle=white;c.fillRect(0,0,31.82,52.6)
  c.fillStyle=ink.deep
  const text=(t,x,y,h=1.57,bold=false,max=29.02)=>{
    c.font=(bold?'bold ':'')+h+'px Arial, Helvetica, sans-serif'
    c.fillText(t,x,y,max)
  }
  const rule=(y,h=.155)=>c.fillRect(1.4,y,29.02,h)
  text('Nutrition Facts',1.31,4.82,4.56,true);rule(5.59)
  text('1 serving per container',1.38,8.03,1.86)
  text('Serving size    1 can (355 mL)',1.38,10.58,2.11,true);rule(11.36,.953)
  text('Amount per serving',1.38,14.61,1.68,true)
  text('Calories',1.38,18.79,3.52,true);text('120',24.14,18.77,3.33,true,6.31)
  rule(19.36,.63)
  for(const [i,t] of ['Total Fat  0 g','Sodium  20 mg','Carbohydrate  30 g','    Total Sugars  29 g','Protein  0 g','Vitamin C   8 mg'].entries()){
    text(t,1.38,23.24+3.481*i,1.91,i!==3)
    if(i!==3)text(['0','1','11','',0,9][i]+'%',25.73,23.24+3.481*i,1.64,true,4.56)
    rule(24.09+3.481*i)
  }
  text('No artificial colour or caffeine.',1.38,44.69,1.76)
  text('Sparkling citrus soft drink.',1.38,47.45,1.68)
  text('Keep cool, away from direct sunlight.',1.38,50.42,1.52)
  c.restore();c.fillStyle=white
  const story=['POP!  /  '+ink.taste,'','INGREDIENTS','Carbonated water, sugar,',ink.taste.toLowerCase()+' concentrate,','citric acid, natural flavour,','ascorbic acid, sodium citrate.','','SERVE CHILLED','Please recycle this can.']
  for(const [j,t]of story.entries())text(t,165.29,20+j*3.33,j===0?2.73:2.05,j===0||j===2||j===8,30.71)
  text('BATCH  87–'+seed+'    •    355 mL',165.3,85.31,2.05,true,31.47)
  text('PLEASE  RECYCLE',12.02,81.12,2.17,true)
  text('ALUMINIUM   •   饮用后请回收',12.02,85.44,1.82,true)
  c.save();c.translate(1.91,95.32);c.rotate(-PI/2)
  text('CITRUS  WORKS  •  ART  355–'+seed+'–A   /   PRESS LAB   •   '+ink.origin+'味汽水',0,0,1.32,false,67)
  c.restore()
  bars(c,seed)
}
export function lithograph(seed){
  const ink=papers[seed]
  const map=drawMap(4096,2304,(c,w,h)=>{
    const W=208.16,H=109.2,rand=random(seed+61)
    c.scale(w/W,h/H)
    const g=c.createLinearGradient(0,0,0,H)
    for(const [q,t] of [[0,ink.shade],[.381,ink.light],[.694,ink.light],[1,ink.shade]])g.addColorStop(q,t)
    c.fillStyle=g;c.fillRect(0,0,W,H)
    c.save();c.translate(107,54)
    for(let j=0;j<39;j++){
      c.rotate(TAU/39);c.beginPath();c.moveTo(0,0);c.lineTo(138,0);c.lineTo(138,11.3);c.closePath()
      c.fillStyle='#fff9a30e';c.fill()
    }
    c.restore()
    c.fillStyle=c.strokeStyle='#fff4b74e'
    for(let j=0;j<471;j++){
      const x=rand(0,W),y=rand(0,H),r=rand(.161,.744)
      c.beginPath();c.arc(x,y,r,0,TAU);c.lineWidth=.106;c.stroke()
      if(j%3===0)spot(c,x-r*.39,y-r*.41,r*.201,'#fffadc69')
    }
    if(seed===52){
      citrus(c,ink,rand,121.02,74.46,22.74,.092)
      citrus(c,ink,rand,73.11,32.6,13.99,.032)
    }else if(seed===37){
      citrus(c,ink,rand,86.73,72.81,22.96,-.217,true)
      citrus(c,ink,rand,132.74,26.23,16.43,.441)
      citrus(c,ink,rand,68.79,35.49,8.4,-.253)
    }else{
      citrus(c,ink,rand,115.31,69.73,25.81,.491)
      citrus(c,ink,rand,72.39,29.12,16.11,-3.6,true)
    }
    brand(c,ink)
    information(c,ink,seed)
    c.fillStyle=white;c.textAlign='center';c.font='bold 2.25px Helvetica, Arial, sans-serif'
    c.fillText('SPARKLING '+ink.taste+'   •   355 mL',100.5,100.68,60.2)
    c.fillRect(0,2.69,W,.284);c.fillRect(0,H-2.26,W,.284)
  },true)
  map.anisotropy=12
  return {map,shade:ink.hue}
}
