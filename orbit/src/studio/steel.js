import {waxGLSL} from './wax.js'
// Local turning marks, rub-through and oil. Keep the original workshop
// maps as the long-scale wear, with direction and pitch set in mm.
import {volume,grainGLSL} from '../subjects/matter.js'

function machined(mat,stage,kind,shade,rough,scale,gain){
  const field=volume(stage),prior=mat.onBeforeCompile
  mat.bumpScale=scale
  mat.onBeforeCompile=(s,r)=>{
    prior.call(mat,s,r)
    s.uniforms.mottled={value:field}
    s.vertexShader='varying vec3 turnPosition,turnNormal;\n'+s.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nturnPosition=position;turnNormal=normal;')
    s.fragmentShader='varying vec3 turnPosition,turnNormal;\n'+s.fragmentShader
      .replace('void main() {',grainGLSL+'\nvoid main() {')
      .replace('#include <map_fragment>',`
        vec3 instrument=texture2D(map,vMapUv).rgb;
        vec3 cutting=texture2D(roughnessMap,vRoughnessMapUv).rgb;
        vec3 p=turnPosition;
        float endFace=smoothstep(.51,.97,abs(turnNormal.y));
        float cut=mix(p.y,length(p.xz),endFace);
        float roughTrail=grit(vec3(p.x*.063,cut*2.389,p.z*.064)).y;
        float lay=grit(vec3(p.x*.061,cut*7.381,p.z*.054)).r;
        float line=grit(vec3(p.z*.025,cut*1.233,p.x*.032)).w;
        float aging=matter(p*.091).b;
        float coat=matter(p*.027).y;
        float grain=(roughTrail-.5)*.53+(lay-.5)*.69+(line-.5)*.41;
        float parts=aging*.53+coat*.721-.642;
        float groove=(cut+.485*parts+.014*lay)*17.274;
        float stria=sin(groove)*(.21+.27*lay)*(1.-smoothstep(.9,4.7,fwidth(groove)));
        float scar=smoothstep(.09,.49,abs(cutting.r-.481));
        float streak=grain+.32*stria;
        float fade=${gain.toFixed(3)};
        float heat=(aging-.52)*.46+parts*.124;
        vec3 temper=vec3(.014,-.002,-.024)*heat;
        vec3 film=vec3(.347,.351,.358)+.349*fade*(instrument-vec3(.407))+temper;
        film+=fade*(.082*streak+.079*parts-.037*scar);
        film=max(vec3(.056),film);
        diffuseColor.rgb*=film*${shade.toFixed(4)};
        float toolRough=${rough.toFixed(4)}+fade*((cutting.g-.294)*.417+.038*scar+.091*streak+.077*parts);
        float relief=fade*(.0067*grain+.0085*stria+.014*parts);
      `)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=clamp(toolRough,.073,.56);')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=metalness*(.962-.045*scar);')
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        normal=perturbHeight(vViewPosition,normal,relief);
      `)
      .replace('#include <opaque_fragment>','#include <opaque_fragment>\n gl_FragColor.a=.3125;')
  }
  mat.customProgramCacheKey=()=> 'instrument-5/'+kind
  mat.needsUpdate=true
}

export function turning(stage){
  const {m}=stage.rig
  machined(m.lathe,stage,'steel',.958,.234,.083,1.138)
  machined(m.chrome,stage,'chrome',.775,.119,.014,.58)
  machined(m.black,stage,'black',.766,.311,.043,.88)
  machined(m.barrel,stage,'barrel',1.096,.319,.046,.84)
  machined(m.bronze,stage,'bronze',1.132,.302,.018,.82)
  // Keep yellow patina and missing paint legible on the outer band.
  m.stripe.bumpScale=.046
}

export function machineBed(stage,mat,s){
  s.uniforms.mottled={value:volume(stage)}
  s.uniforms.dustFilm=stage.mineral.layer
  s.uniforms.dustTint=stage.mineral.tint
  s.uniforms.dustGain=stage.mineral.mix
  s.fragmentShader=waxGLSL+s.fragmentShader
  s.fragmentShader='uniform sampler2D dustFilm; uniform vec3 dustTint; uniform vec2 dustGain;\n'+s.fragmentShader
  s.fragmentShader=s.fragmentShader
    .replace('void main() {',grainGLSL+'\nvoid main() {')
    .replace('#include <map_fragment>',`
      vec2 pt=bedCoord.xz;
      float r=length(pt);
      vec3 steelRGB=texture2D(map,vMapUv).rgb;
      vec3 steelPBR=texture2D(roughnessMap,vRoughnessMapUv).rgb;
      float band=grit(vec3(pt*.022,r*1.749)).x;
      float line=grit(vec3(pt*.054,r*5.145)).y;
      float crossLay=grit(vec3(pt*vec2(.042,5.791),.265)).z;
      float lap=grit(vec3(pt*.037,r*.191)).w;
      vec3 stain=matter(vec3(pt*.047,12.117)).rgb;
      float oily=.638*matter(vec3(pt*.133,1.137)).w+.676*stain.b-.653;
      float shade=.29*(line-.5)+.5*(band-.5)+.28*(lap-.5)+.19*(crossLay-.5);
      float cutting=16.02*(r+.014*line+.008*band);
      float ribbon=cos(cutting)*(1.-smoothstep(.74,3.9,fwidth(cutting)));
      float wear=1.-smoothstep(65.,150.,r);
      float scratch=smoothstep(.171,.413,abs(steelPBR.r-.53));
      float dark=(.69*stain.x+.31*stain.y-.5);
      vec3 color=vec3(.312,.327,.337)+.634*(steelRGB-vec3(.312,.32,.345));
      color+=(.058*shade+.011*ribbon+.038*dark-.015*scratch+.019*wear);
      color+=oily*vec3(.05,.028,-.006);
      diffuseColor.rgb*=max(color,vec3(.052));
      float trace=.0092*shade+.003*ribbon+.017*oily;
      float tableRough=.315+.49*(steelPBR.g-.353)+.036*shade+.069*oily-.028*wear;
      float residue=0.;
      if(dustGain.x< -1.5&&r<118.&&!bool(clearPlate)){

        vec2 uvWax=pt/236.+.5;
        vec4 wax=rubWax(dustFilm,uvWax,dustGain.y);
        vec4 granule=grit(vec3(pt*4.03,18.37));
        float scratchWax=grit(vec3(pt*.428,r*11.74)).a;
        float adhesion=.39*band+.56*granule.r+.269*scratchWax+.244*stain.x;
        float amount=clamp((adhesion-.36)*1.641,0.,1.);
        residue=clamp(wax.a*(.17+.94*amount),0.,.869);
        tableRough=mix(tableRough,.306+.127*granule.x,residue);
        diffuseColor.rgb=mix(diffuseColor.rgb,wax.rgb*(.67+.52*granule.z),residue);
        trace+=.05*residue*(granule.g-.32);
      }else if(dustGain.x<-.001&&r<118.&&!bool(clearPlate)){
        // A dragged patch of oil darkens the grinding marks and catches
        // a sharper reflection. Separate dry starch remains matte.
        vec4 stamp=texture2D(dustFilm,pt/236.+.5);
        float press=smoothstep(stamp.g,stamp.b+.017,dustGain.y)*(-dustGain.x);
        vec4 grains=grit(vec3(pt*2.77,14.528));
        float smear=clamp(stamp.r*press*(.562+.41*stain.y+.293*band+.341*grains.b),0.,1.);
        vec3 under=diffuseColor.rgb;
        under*=mix(vec3(1.),vec3(.832,.786,.721),smear);
        float dry=smoothstep(.658,.924,.52*grains.g+.489*grains.a+.146*stain.x);
        residue=min(.632,stamp.a*press*dry);
        diffuseColor.rgb=mix(under,dustTint*(.464+.471*grains.x),residue);
        tableRough=mix(tableRough,.228+.091*stain.x,smear);
        tableRough=mix(tableRough,.743,residue);
        trace=trace*(1.-smear*.61)+residue*.053;
      }else if(dustGain.x>.0001&&r<193.&&!bool(clearPlate)){
        vec2 layer=texture2D(dustFilm,pt/388.+.5).rg;
        vec2 motes=grit(vec3(pt*1.86,16.)).rg;
        float weight=mix(layer.x,layer.y,dustGain.y);
        residue=clamp(weight*dustGain.x*(.286+.56*band+.819*motes.x),.0,.917);
        tableRough=mix(tableRough,.826,residue);
        diffuseColor.rgb=mix(diffuseColor.rgb,dustTint*(.69+.28*motes.y),residue);
        trace+=residue*.062*(motes.x-.23);
      }
    `)
    .replace('#include <roughnessmap_fragment>','float roughnessFactor=clamp(tableRough,.212,.55+.31*residue);')
    .replace('#include <metalnessmap_fragment>','float metalnessFactor=(.92-.055*oily)*(1.-residue);')
    .replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      normal=perturbHeight(vViewPosition,normal,trace);
    `)
}
