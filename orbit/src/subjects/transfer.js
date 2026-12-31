import {T,clamp} from '../../../src/core.js'
// A record of contacts with the tool skirt and the table, indexed by the
// stroke. Generated once from all the simulated filling trajectories. A
// jump to a cue or a reverse seek gives the same wipe as a continuous take.
function imprint(data){
  const {meta,stock,paste,tables,clock}=data
  const {shape:[frames],scale}=tables.paste
  const [dx,dy,dz]=scale,n=stock.length/4
  const W=512,D=512
  const wall=new Uint8Array(W*4),bed=new Uint8Array(D*D*4)
  const polar=W/(Math.PI*2)
  const last=(frames-1)*meta.interval
  function spread(map,j,amount,time,flake){
    if(amount<=.012)return
    if(!map[j])map[j+1]=time
    const score=clamp(amount)*255
    if(map[j]<score){
      map[j]=Math.max(1,score);map[j+2]=time
      map[j+3]=clamp(amount*flake)*255
    }
  }
  for(let f=0;f<frames;f+=2){
    const index=f*meta.interval+meta.start
    if(index>=clock.length/4)break
    const gap=clock[index*4+1],age=Math.floor(254*f/(frames-1))
    for(let i=0,k=3*f*n;i<n;i++,k+=3){
      const r=stock[i*4+3],x=paste[k]*dx,y=paste[k+1]*dy,z=paste[k+2]*dz
      if(y<=1.74*r){
        const u=D*(x/236+.5)-.5,v=D*(z/236+.5)-.5
        const a=Math.floor(u),b=Math.floor(v)
        const hold=(1.74-y/r)*1.19
        const c=.045/(r*r)
        for(let h=b-4;h<=b+4;h++)for(let w=a-4;w<=a+4;w++){
          const d=1.-((w-u)**2+(h-v)**2)*c
          spread(bed,(h*D+w)*4,d*hold,age,.479)
        }
      }
      if(Math.abs(gap-y)>r*1.97)continue
      const radius=Math.sqrt(x*x+z*z)
      if(radius<meta.die-2.41*r||radius>meta.die+2.39*r)continue
      const u=W*.5+polar*Math.atan2(z,x)-.5
      const contact=1.-Math.min(1.,((radius-meta.die)**2*.178+(gap-y)**2*.218)/(r*r))
      for(let j=Math.floor(u)-5;j<=Math.floor(u)+5;j++){
        const amount=Math.sqrt(contact)*1.112*(1.-.041*(j-u)**2)
        spread(wall,4*(j&(W-1)),amount,age,1.)
      }
    }
  }
  function tex(raw,width,height){
    const image=new T.DataTexture(raw,width,height,T.RGBAFormat)
    image.magFilter=image.minFilter=T.LinearFilter
    image.wrapS=T.RepeatWrapping
    image.needsUpdate=true
    return image
  }
  return {rim:tex(wall,W,1),oil:tex(bed,D,D),last}
}

export function creamTransfer(stage,data,tool){
  const {meta}=data
  const {rim,oil,last}=imprint(data)
  const steel=tool.material,custom=steel.clone()
  tool.material=custom
  const progress={value:-.02}
  custom.customProgramCacheKey=()=>steel.customProgramCacheKey()+'/nut-rim-'+meta.white
  custom.onBeforeCompile=(s,r)=>{
    steel.onBeforeCompile(s,r)
    s.uniforms.spreadLine={value:rim}
    s.uniforms.strokeAt=progress
    s.fragmentShader='uniform sampler2D spreadLine;uniform float strokeAt;\n'+s.fragmentShader
      .replace('float roughnessFactor=clamp(toolRough',`
        vec2 radial=turnPosition.xz;
        float theta=atan(radial.y,radial.x)/6.2831853+.5;
        vec4 pass=texture2D(spreadLine,vec2(theta,.5));
        float picked=pass.r*smoothstep(pass.g,pass.b+.029,strokeAt);
        vec4 across=matter(turnPosition*vec3(.48,2.84,.49));
        vec4 scatter=grit(turnPosition*4.7);
        float crumbs=.49*scatter.x+.39*across.y+.22*scatter.z;
        float lip=turnPosition.y+6.355;
        float along=grit(turnPosition*vec3(.096,3.9,.087)).b;
        float collection=smoothstep(.17,.79,matter(turnPosition*vec3(.119,.14,.117)).g);
        float top=picked*(.496+1.91*across.b+.35*along+.657*crumbs)*(.18+1.16*collection);
        float caught=smoothstep(.217,.38,picked)*smoothstep(-.22,.17,top-lip+.47*(crumbs-.5));
        caught*=smoothstep(`+String((meta.die-4.2).toFixed(3))+`,`+String((meta.die-1.74).toFixed(3))+`,length(radial));
        float dabbing=smoothstep(.33,.601,crumbs*.38+across.a*.45+along*.187+.121*picked);
        vec3 fill=vec3(.39,.129,.027)*(.68+.416*across.r+.166*scatter.y);
        vec3 chocolate=`+(meta.white?'vec3(.522,.356,.182)':'vec3(.071,.023,.009)')+`;
        float goo=caught*(.16+.792*dabbing);
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(chocolate,fill,smoothstep(.341,.589,crumbs)),goo);
        toolRough=mix(toolRough,.285+.197*across.a,goo);
        relief+=goo*(.072+.089*across.b+.024*scatter.y);
        float roughnessFactor=clamp(toolRough`)
      .replace('float metalnessFactor=metalness*','float metalnessFactor=(1.-goo)*metalness*')
  }
  stage.mineral.layer.value=oil
  stage.mineral.tint.value.set(0xbd692b)
  return {
    tick(s){
      progress.value=(s.i-meta.start)/last
      stage.mineral.mix.value.set(-.957,progress.value)
    },
    dispose(){
      stage.mineral.layer.value=null
      stage.mineral.mix.value.set(0,0)
      rim.dispose();oil.dispose()
    }
  }
}
