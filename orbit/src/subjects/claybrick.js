import {reloading} from './reload.js'
import {T,clamp} from '../../../src/core.js'
import {fragments} from './fragments.js'
import {splinters} from './splinters.js'
import {exposureChannels} from './shard-exposure.js'
import {finish,interfaces} from './matter.js'
import {ram,macro} from './common.js'
import {drifting} from '../studio/suspended.js'

function terraCotta(stage,meta){
  const u={value:0}
  const material=finish(stage,'extruded-fired-clay-2',{
    rough:.816,options:{ior:1.471,specularIntensity:.484},
    attributes:'attribute vec3 rest;attribute float region;attribute vec4 seam;attribute vec2 covered;',
    varyings:'varying vec3 source;varying vec4 breakLine;flat varying float zone;varying vec2 cavityLight;',
    vertex:'source=rest;zone=region;breakLine=seam;cavityLight=covered;',
    uniforms:{clock180:u,claySize:{value:new T.Vector4(meta.width*.5,meta.height,meta.depth*.5,meta.red?1:0)},
      firstCollapse:{value:180*meta.opening}},
    library:`
      uniform float clock180;
      uniform float firstCollapse;
      uniform vec4 claySize;
    `,
    paint:`
      vec3 p=source;
      vec3 grainPos=mat3(.87,.343,.351,-.453,.845,.193,-.224,-.379,.9)*p;
      vec4 sand=grit(grainPos*2.547);
      vec4 ash=grit(grainPos*6.83);
      vec4 crumb=grit(grainPos*1.247);
      vec4 rock=grit(grainPos*.373);
      float bed=turbulence(grainPos*vec3(.033,.061,.041));
      float red=claySize.w;
      bool fresh=zone>9.;
      float edge=min(min(breakLine.x,breakLine.y),breakLine.z);
      float lineTick=breakLine.w-10.;
      float failure=smoothstep(lineTick-2.4,lineTick+1.6,clock180);
      float loosen=smoothstep(max(lineTick,firstCollapse)-1.,max(lineTick,firstCollapse)+8.,clock180);
      float crack=1.-smoothstep(.012,.177+.58*min(fwidth(edge),.52),edge);
      float crush=failure*(1.-smoothstep(.0,.81+.347*rock.z,edge));
      float coarse=1.-smoothstep(.181,.315,crumb.g+.135*ash.x);
      float white=smoothstep(.796,.923,crumb.x+.113*sand.w);
      float pore=1.-smoothstep(.117,.219,sand.z+.144*ash.x);
      float grog=1.-smoothstep(.181,.256,rock.g+.074*crumb.w);
      float speckle=dot(sand.xyz,vec3(.51,.17,.32));
      vec3 kiln=mix(vec3(.483,.237,.088),vec3(.417,.088,.035),red);
      vec3 oxide=mix(vec3(.327,.153,.054),vec3(.219,.052,.024),red);
      vec3 toasted=mix(kiln,oxide,smoothstep(.343,.71,bed));
      float gray=dot(toasted,vec3(.4,.38,.22));
      vec3 base=mix(toasted,vec3(gray),.087+.13*smoothstep(.466,.682,bed));
      float grain=.58*speckle+.23*ash.x+.19*crumb.x;
      base*=.612+.626*grain;
      float occl=1.,streak=.0;
      float height=.064*sand.b+.031*ash.g+.058*crumb.x-.097*coarse-.118*pore;
      float amygdule=smoothstep(.643,.869,rock.x+.179*crumb.x-.133*sand.b);
      vec4 mica=matter(grainPos*1.799+2.1*rock.xyz);
      float basalt=smoothstep(.806,.935,.745*mica.a+.23*crumb.x+.1*sand.w);
      float calcite=smoothstep(.854,1.061,.659*mica.y+.341*sand.b+.18*ash.g);
      float wear=smoothstep(-1.,.11,abs(p.z)-claySize.z);
      if(fresh||zone>3.5){
        // Pale dust follows the ends of the deeper rib
        // cracks; beneath it, mineral flecks and reduced cores remain.
        vec3 earth=mix(vec3(.53,.277,.128),vec3(.475,.142,.066),red);
        float fire=matter(p*vec3(.083,.113,.065)).r;
        base=mix(base,earth*(.39+.782*grain+.251*crumb.y+.192*amygdule),.819);
        float blotch=1.-smoothstep(.136,.416,fire+.103*mica.b);
        base=mix(base,vec3(.097,.052,.031),blotch*.385);
        base*=1.-.316*grog;
        height+=.336*rock.z+.274*crumb.w+.27*grog+.155*mica.x-.112*amygdule;
        occl=.831+.14*rock.x;
        calcite*=1.317;
      }else{
        if(zone>1.5){
          // Die extrusion lines continue all the way down each aperture.
          streak=grit(p*vec3(1.711,1.282,.0331)+.193*rock.xyz).g;
          base*=.806+.259*streak+.119*wear;
        }else if(claySize.z-abs(p.z)<.721){
          vec3 a=p+vec3(.0,.27*sin(p.x*.17)+bed*1.41,.0);
          streak=grit(a*vec3(.119,2.942,.087)).x;
          float brushed=grit(vec3(p.x*.77+.12*sin(p.y*.741),p.y*.121,p.z*1.28)).z;
          base*=.821+.177*streak+.108*brushed;
          float flute=(.41+.53*brushed)*matter(a*vec3(.071,.797,.026)).g;
          float furrow=smoothstep(.463,.734,flute+.06*crumb.r);
          height+=.158*flute+.114*brushed-.097*furrow;
          base*=.867+.212*flute+.094*bed-.258*furrow;
        }else{
          streak=grit(p*vec3(1.42,.168,.097)).y;
          base*=.824+.27*streak;
        }
        height+=.038*streak;
      }
      base=mix(base,vec3(.698,.489,.315),(.36*calcite+.078*white+.103*smoothstep(.88,.959,sand.y))*(.46+.48*grain));
      base=mix(base,vec3(.042,.018,.009),.743*basalt);
      height+=.064*calcite+.136*basalt-.11*crush*(.426+.94*crumb.b);
      base*=1.-.428*pore-.157*coarse;
      base=mix(base,vec3(.102,.045,.024),.259*smoothstep(.773,.872,sand.x+.092*rock.g));
      base*=1.-failure*crack*(1.-.77*loosen)*.911;
      base=mix(base,mix(vec3(.654,.39,.171),vec3(.586,.21,.105),red),.351*crush*loosen);
      float film=smoothstep(firstCollapse+2.,firstCollapse+61.,clock180)*smoothstep(.248,.713,crumb.w+.37*rock.y);
      base=mix(base,mix(vec3(.481,.297,.131),vec3(.529,.174,.086),red),film*(fresh?.216:.094));
      float baked=.73+.357*smoothstep(.3,.72,rock.a);
      diffuseColor.rgb*=base*occl*baked;
      surfaceRough=.793+.188*grain-.083*white;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,height*(fresh?.814:.676));',
    post:`
      float blockage=clamp(1.23*cavityLight.x+.327*cavityLight.y,0.,1.);
      float light=.029+.971*pow(1.-blockage,1.537);
      vec3 bounce=vec3(1.,.60+.24*(1.-red),.382);
      outgoingLight*=mix(.573,1.,occl)*((1.-blockage*.033)*light+.063*bounce*blockage);
    `
  })
  return {material,u}
}
export function makeClaybrick(stage,data){
  const {meta}=data,{piece}=stage.rig
  ram(stage,meta.die,0,21)
  const alumina=terraCotta(stage,meta)
  const f=fragments(piece,data,alumina.material,{rest:3,region:1,seam:[interfaces(data,10),4]},reloading(data,data),true)
  const light=exposureChannels(data)
  f.g.setAttribute('covered',light.attr)
  const colors=meta.red?[0x7f3a25,0x99432b,0xba6544,0xd68660]:[0x805332,0xae723d,0xc3854d,0xe6b576]
  const powdering=drifting(stage,data.dust,meta.red?0xb98669:0xd4ac81)
  const scatter=splinters(piece,data,(tone,rnd,size,kind)=>new T.Color(colors[tone]).multiplyScalar(rnd(.511,kind===3?1.047:.933)))
  const shot=macro({width:253,end:349,y:43,low:19.1,pitch:.119,final:.227,
    yaw:-.261,near:31,distance:719,range:[meta.opening-.084,meta.opening+.691]})
  return {radius:116,height:meta.height,headRadius:meta.die,minWidth:.831,shot,
    draw(s){
      alumina.u.value=s.i;f.draw(s.i,null,s.reseat?s.gap:null,s.loose?.frames);light.update(s.i);scatter(s.t,s.gap,s.loose?.fines)
      f.o.scale.y=s.t<meta.opening?clamp(s.gap,meta.height-meta.stroke,meta.height)/(meta.height-meta.stroke):1.
      powdering.draw(s,meta.die)
    },dispose(){f.dispose();powdering.dispose()}}
}
