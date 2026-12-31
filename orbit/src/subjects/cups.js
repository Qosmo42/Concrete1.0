import {conformEdge} from './press-edge.js'
import {pickup} from './pickup.js'
import {creamTransfer} from './transfer.js'
import {T,mesh,physical} from '../../../src/core.js'
import {macro,ram} from './common.js'
import {fragments} from './fragments.js'
import {finish} from './matter.js'
import {fines} from './fines.js'
import {praline,inclusions,adhesion} from './praline.js'
import {pasteSurface} from './paste.js'

function couverture(stage,white,crush){
  return finish(stage,white?'white-couverture':'cocoa',{
    uniforms:{onTool:crush},
    library:'uniform vec2 onTool;',
    options:{clearcoat:.144,clearcoatRoughness:.317,side:T.DoubleSide},
    attributes:'attribute vec3 mould;attribute vec2 organ;attribute float transfer;',
    varyings:'varying vec3 coord;varying vec2 portion;varying float elevation;varying float contactCream;varying vec2 plan;',
    vertex:'coord=mould;portion=organ;contactCream=transfer;plan=position.xz;elevation=position.y;',
    paint:`
      vec3 X=coord;
      vec4 a=matter(X*.276);
      vec4 c=grit(X*6.9);
      float broad=turbulence(X*vec3(.749,.39,.675));
      float cocoa=grit(X*16.13).y;
      float cut=smoothstep(1.09,1.84,portion.x);
      float inside=smoothstep(.28,.91,portion.x);
      float edgeWear=1.-smoothstep(.03,.36,portion.y);
      float pores=smoothstep(.678,.96,c.g+.053*broad);
      float frost=smoothstep(.38,.87,broad)*smoothstep(.44,.79,c.r*.61+.39*a.b);
      vec3 dark=${white?'vec3(.641,.451,.233)':'vec3(.081,.0221,.0098)'};
      vec3 light=${white?'vec3(.966,.873,.599)':'vec3(.194,.067,.032)'};
      vec3 col=mix(dark,light,.184+.167*a.x+.113*inside+.343*cut+.278*frost);
      col*=.874+.187*broad+.09*c.r+.137*cut*(cocoa-.23);
      col+=light*(cut*.227+.019)*edgeWear;
      col*=1.-(.247+.421*cut)*pores;
      vec3 ground=${white?'vec3(.293,.102,.039)':'vec3(.538,.223,.063)'};
      // Remains of the filling on the inner face follow the shard.
      float bead=matter(X*vec3(2.6,1.66,2.6)).z;
      float fleck=smoothstep(.58,.66,broad*.48+a.y*.24+.21*bead+.107*c.z);
      float smear=inside*(1.-cut*.74)*smoothstep(.05,.49,portion.y);
      float streak=smoothstep(.327,.63,matter(X*vec3(.42,.227,.42)).g*.73+broad*.27);
      float bit=smear*clamp(.187+.822*streak+fleck+.37*smoothstep(.72,.9,.42*c.y+.62*bead),0.,1.);
      float slick=smoothstep(.081,.614,contactCream+.275*(bead-.5)+.18*(c.x-.5));
      float coating=max(bit*.714,slick*smoothstep(.312,.846,contactCream+.144*broad));
      col=mix(col,ground*(.76+.293*bead+.219*c.w),coating);
      col*=1.-.426*smoothstep(.325,.97,contactCream);
      col*=1.-.246*slick;
      col*=.75+.25*smoothstep(0.,.67,elevation);
      diffuseColor.rgb=col;
      surfaceRough=.31+.129*broad+.161*cut+.054*inside+.082*(c.y-.5)+.098*frost+.074*bit;
      float height=.037*broad+.0111*c.y+.0037*cocoa-.013*pores+.042*a.x;
      height+=coating*(.136+.049*c.y+.023*bead);
      surfaceRough-=slick*.101;
      // A cocoa-butter film is pressed into scratches in the working
      // face. The torn pattern remains on the top mould when it lifts.
      float rHere=length(plan);
      float loaded=onTool.x*(1.-smoothstep(onTool.y-4.,onTool.y+.51,rHere));
      if(loaded>.0001){
        vec2 slide=plan/max(13.6,rHere);
        vec3 m=vec3(plan.x,4.31,plan.y);
        vec4 imprint=matter(.259*m);
        vec4 flecks=grit(m*1.962);
        float dragged=rHere+1.761*imprint.r;
        float arc=grit(vec3(m.x*.192,dragged*3.08,m.z*.201)).r;
        float roll=grit(vec3(slide.x*6.34+plan.x*.39,rHere*.317,slide.y*6.37+plan.y*.412)).g;
        float crush=.374*imprint.g+.192*imprint.b+.249*flecks.r+.083*arc+.123*roll;
        float crust=smoothstep(.398,.648,crush+.087*contactCream);
        float scrape=smoothstep(.457,.616,crush+.132*(broad-.55));
        float bite=(1.-smoothstep(.031,.61,portion.y+.29*(imprint.b-.46)))*(.357+.64*imprint.x);
        float embedded=smoothstep(.562,.793,crush+.183*flecks.b+.061*arc);
        vec3 warm=ground*(.59+.36*flecks.z+.16*roll);
        diffuseColor.rgb*=1.-.16*loaded*(1.-scrape);
        diffuseColor.rgb=mix(diffuseColor.rgb,warm,loaded*(.296*scrape+.29*bite+.434*embedded));
        height+=loaded*(.073*crust+.097*embedded+.027*arc+.053*flecks.g);
        surfaceRough=mix(surfaceRough,.419-.152*arc+.144*crust,.68*loaded);
      }
      height+=cut*(.071*c.r+.166*matter(X*1.921).g+.033*cocoa);
    `,
    normals:`normal=perturbHeight(-vViewPosition,normal,height);`,
    post:`outgoingLight+=diffuseColor.rgb*.053*pow(1.-saturate(dot(normal,normalize(vViewPosition))),1.6);`
  })
}
export function makeCups(stage,data){
  const {meta,tables}=data,light=meta.white
  const die=ram(stage,meta.die,0,12.71,stage.rig.head,light?66:48)
  const imprint=creamTransfer(stage,data,die.children[0])
  data.vertices=Float32Array.from(data.chocolate,x=>x*tables.chocolate.scale)
  const raw=Float32Array.from(data.mould,x=>x*tables.mould.scale)
  const crush={value:new T.Vector2(0,meta.die)}
  const shell=fragments(stage.rig.piece,data,couverture(stage,light,crush),{mould:[raw,3],organ:[data.finish,2]})
  shell.g.setIndex(new T.BufferAttribute(data.cells,1))
  const crunchy=inclusions(stage,data)
  const core=pasteSurface(stage,data,praline(stage,light),{spacing:light?.733:.721,width:4.384,carry:.842,inclusions:crunchy,shell,bonds:adhesion(data,shell)})
  const chips=fines(stage.rig.piece,data,physical(0xffffff,0,.687),(t,r)=>new T.Color(
    light?(t?0xffdb96:0xf1d19c):(t?0x884630:0x692f17)).multiplyScalar(r(.54,1.13)))
  const shot=light?macro({width:132,end:161,y:12,low:5,pitch:.173,final:.268,yaw:-.42,distance:463,
    near:22,range:[.794,3.71],x:6}):macro({width:121,end:179,y:26.3,low:6,pitch:.114,final:.257,yaw:-.242,distance:574,
    near:20,range:[.72,2.84]})
  const p=shell.p,r2=meta.die**2
  const coat=pickup(stage,data)
  let last=-1,ceiling=-1
  return {shot,radius:87,height:meta.height,minWidth:.84,headRadius:meta.die,
    dispose:imprint.dispose,maxToolPitch:light?.663:.529,restoreTilt:.16,
    afterFrame(s,w){
      // Once the wide upper flange crosses the work area, show the same
      // inspection cutaway as the overhead button, including the pickup.
      if(w.pitch>this.maxToolPitch)stage.rig.head.visible=false
      coat(s,w)
    },
    close(s,p){crush.value.x=p.closure},
    draw(s){
      imprint.tick(s)
      const frames=s.loose?.frames
      if(frames||last!==s.i||ceiling!==s.gap){
        // Restore unprojected vertices before a second pass at this pose.
        shell.draw(s.i,last===s.i?()=>true:null,null,frames);last=frames?-1:s.i;ceiling=s.gap
        for(let i=1;i<p.length;i+=3){
          if(p[i]<.001)p[i]=.001
          if(p[i]>s.gap-.002){
            const x=p[i-1],z=p[i+1],rr=x*x+z*z
            if(rr<r2){
              conformEdge(p,i-1,x,p[i],z,rr,meta.die,s.gap-.002)
            }
          }
        }
      }
      if(__DEV__)stage.lap?.('shell')
      core(s);chips(s.t,s.loose?.fines,s)
    }}
}
