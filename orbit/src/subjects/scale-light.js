import {T} from '../../../src/core.js'
import {finish} from './matter.js'

// Coordinates remain on the stock when the surface rolls onto a die.
// Scale has a separate radiating temperature and exposure to ambient air.
export function hotCoat(stage,stock,role){
  const face=role==='face',inner=role==='bore',shell=role==='scale'
  const R=inner?stock.bore:stock.radius
  const H=stock.height
  const offset=shell?13.89:inner?49.2:face?97.3:37.2
  return finish(stage,'anneal-'+role+'-3',{
    metal:shell?.49:.668,rough:.57,options:{side:T.DoubleSide},
    uniforms:{dieStock:{value:new T.Vector2(R,H)}},
    attributes:'attribute vec2 state;'+(shell?'attribute vec3 rind;':''),
    varyings:'varying vec2 chart,temp;varying vec3 platelets;',
    vertex:'chart=uv;temp=state;platelets='+(shell?'rind;':'vec3(.0);'),
    library:`
      uniform vec2 dieStock;
      vec3 emitSteel(float temperature){
        // Broad spectral bands with a dim red tail, exposed for a
        // warm forging process. RGB response tuned in camera space.
        float v=1./1443.-1./max(379.,273.15+temperature);
        vec3 sum=vec3(6.32,.824,.021)*exp(v*vec3(21468.,26274.,30957.));
        return sum+vec3(2.32,.104,.0023)*exp(v*vec3(16571.,20231.,24771.));
      }
    `,
    paint:`
      float theta=6.2831853*chart.x;
      vec3 block=vec3(sin(theta)*dieStock.x,chart.y*dieStock.y,cos(theta)*dieStock.x);
      ${face?'block=vec3((chart.x-.5)/.162*dieStock.x,4.917,(chart.y-.5)/.29*dieStock.x);':''}
      vec3 xyz=block+vec3(${offset.toFixed(2)});
      float radius=length(block.xz);
      vec4 blank=matter(xyz*.196);
      vec4 under=matter(xyz*.519+.47*blank.xyz);
      vec4 dust=grit(xyz*5.714);
      vec4 fleck=grit(xyz*11.982);
      vec4 worn=grit(xyz*1.763+under.xyz);
      vec4 pin=grit(xyz*vec3(.917,6.278,1.04));
      vec4 cut=grit(xyz*vec3(7.241,.83,.24));
      float rolling=grit(vec3(block.xz*.34,radius*2.994+.61*under.y)).z;
      float grain=.57*worn.y+.33*dust.b+.21*fleck.z;
      float veils=.44*blank.w+.28*under.b+.29*under.y+.29*worn.b+.14*dust.r;
      float blister=smoothstep(.591,.849,veils-.106*grain);
      float bark=smoothstep(.332,.661,.48*under.r+.51*blank.g+.162*pin.a-.07*worn.x);
      float scar=smoothstep(.569,.74,.297*worn.g+.393*dust.a+.214*under.b+.281*blank.r-.146*pin.g);
      float pitting=smoothstep(.716,.856,.597*dust.a+.242*under.z+.223*worn.r);
      float chilled=1.-smoothstep(799.,1117.,temp.x);
      float faceBurn=smoothstep(.31,.719,.41*rolling+.34*under.g+.177*dust.g+.132*blank.b);
      float saw=smoothstep(.564,.878,.53*cut.g+.367*cut.a+.104*under.r);
      float lay=(rolling-.51)*.021+(cut.r-.49)*.018;
      float stain=.144*scar+.119*blister+.167*bark;
      float cold=${shell?'1.':'0.'};
      float wear=${face?'1.':'0.'};
      float bore=${inner?'1.':'0.'};
      float pool=smoothstep(.517,.824,.49*worn.g+.313*under.w+.34*blank.g+.115*dust.y);
      float oxide=cold*mix(.087,1.,blister)*(.81+.196*bark)*(.21+.79*smoothstep(.012,.677,pool+.423*blank.g));
      float film=clamp(stain+oxide*.47+.073*pitting+.098*faceBurn*wear,.0,1.);
      vec3 dark=vec3(.074,.073,.081);
      vec3 bright=vec3(.273,.268,.249);
      vec3 iron=mix(bright,dark,clamp(film+.321*cold,.0,1.));
      diffuseColor.rgb*=iron*(.62+.44*grain+.251*under.b-.24*scar-.39*pitting);
      metalAmount=.846-.423*cold-.291*film;
      surfaceRough=.374+.169*film+.068*scar+.157*pitting+.077*worn.g+.071*cold-.107*wear;
      float scab=(.051+.067*cold)*blister+.033*bark+.028*grain+.018*worn.w-.043*scar-.036*pitting;
      float incision=(.024*faceBurn+.041*saw+lay-.039*pitting);
      float height=mix(scab,.31*scab+incision,wear)+.028*chilled*grain;
      float cuts=clamp(.77*bark+.323*blister+.206*faceBurn+.342*saw,.0,1.);
      float uncut=(1.-wear)*(1.-cold);
      float spall=smoothstep(.49,.831,.43*blank.z+.327*worn.b+.423*pin.r+.114*under.r);
      float thin=1.-smoothstep(.054,.137,platelets.y);
      float chip=platelets.x+.293*(grain-.5)+.37*(worn.r-.46)+.21*(under.x-.5);
      float tossed=smoothstep(.774,1.137,chip);
      float ash=cold*(.16+platelets.z*.65+thin*.32);
      float chips=cold*smoothstep(.743,1.23,platelets.x+.18*platelets.z+.341*(worn.b-.5)+.413*(dust.x-.5));
      float scaleCover=mix(1.,.91+.29*platelets.z+.214*thin-.613*tossed,cold);
      float cool=scaleCover*oxide*(211.+117.*pin.g)+ash*(.26*scar+.51*pool)*273.+wear*(14.+97.*cuts)+bore*(81.+114.*cuts);
      cool*=1.-.53*chilled;
      cool+=uncut*(17.+59.*spall+29.*scar+43.*blister)+wear*(52.*grain-38.);
      cool-=chilled*(19.+29.*(1.-bark));
      float colour=.68*(dust.g-.49)+.427*(under.x-.473)+.296*(fleck.r-.5);
      float temperature=temp.x+colour*(51.+71.*cold)+19.*(blank.z-.561)-cool;
      float emission=temp.y*(.861+.279*grain+.147*bark-.333*pitting)*(.813+.176*wear+.227*chilled);
      emission*=1.+.263*chips;
      height+=cold*(.031*thin*grain-.051*tossed-.037*chips);
      height-=uncut*.023*spall;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,height);',
    post:`
      float viewCos=clamp(dot(normal,normalize(vViewPosition)),.0,1.);
      float side=.14+.86*(1.-pow(1.-viewCos,2.61));
      vec3 heat=emitSteel(temperature)*emission;
      outgoingLight*=1.-.371*film-.186*bore-.293*wear;
      outgoingLight+=heat*side;
      if(chips>.979&&platelets.x<=1.13&&cold>.5)discard;
    `
  })
}
