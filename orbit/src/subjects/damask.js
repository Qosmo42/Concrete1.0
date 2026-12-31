import {T} from '../../../src/core.js'
import {finish} from './matter.js'

// The pressed border and the fine impressed dots occupy the original
// napkin coordinates, before it draws inwards or wrinkles at the rim.
export function cotton(stage,meta){
  return finish(stage,'embossed-linen',{
    options:{side:T.DoubleSide,vertexColors:true,ior:1.39,specularIntensity:.294},
    attributes:'attribute vec3 paper;attribute vec2 fold,state;',
    varyings:'varying vec3 stock;varying vec2 cut,bend;',
    uniforms:{printed:{value:+meta.bar},span:{value:meta.width*.5},total:{value:meta.count}},
    vertex:'stock=paper;cut=fold;bend=state;',
    library:`
      uniform float span,total,printed;
      float block(vec2 p,float size,float w){
        vec2 f=abs(fract((p+.5*size)/size)*size-.5*size);
        vec2 b=1.-smoothstep(vec2(w)-max(fwidth(p),vec2(.046))*.51,vec2(w)+max(fwidth(p),vec2(.046))*.51,f);
        return .53*(b.x+b.y)-.062*(b.x*b.y);
      }
      float pressed(vec2 p,float d){
        vec2 h=abs(p);
        float edge=span-max(h.x,h.y);
        vec2 uv=vec2(h.x>h.y?h.y:h.x,edge);
        float border=1.-smoothstep(13.4,14.1,edge);
        float holes=1.-smoothstep(.21,.464,length(mod(uv+vec2(.64,.78),vec2(1.529,1.61))-vec2(.7645,.805)));
        float rail=1.-smoothstep(.13,.35,min(abs(edge-2.126),abs(edge-13.721)));
        rail+=.62*(1.-smoothstep(.064,.231,abs(edge-12.871)));
        vec2 ray=mod(uv-vec2(.4,2.93),vec2(9.462,9.462))-4.731;
        float crosshatch=1.-smoothstep(.1,.565,abs(abs(ray.x)+abs(ray.y)-4.57));
        vec2 floret=mod(p+vec2(7.82),vec2(15.64))-7.82;
        float phi=atan(floret.y,floret.x);
        float daisy=1.-smoothstep(.06,.357,abs(length(floret)-(3.7+1.092*cos(6.*phi))));
        float dotmark=1.-smoothstep(.29,.752,length(floret));
        float inner=1.-smoothstep(.071,.414,length(mod(p+vec2(1.955),vec2(3.91))-1.955));
        float frame=step(3.67,edge)*step(edge,12.21)*(.71*holes+.64*crosshatch);
        float ground=.692*daisy+.554*dotmark+.473*inner;
        return (mix(ground,frame,border)+rail)*smoothstep(.0,1.06,edge)*(1.-smoothstep(.763,1.649,d));
      }
    `,
    paint:`
      vec3 P=stock;
      float trim=clamp(cut.x,0.,1.),open=clamp(cut.y,0.,1.);
      float top=smoothstep(total-.114,total-.084,P.z);
      float v=fract(P.z);
      float f=clamp(length(fwidth(P.xy)),.024,3.);
      vec3 fiber=P*vec3(.857,.944,4.17);
      float plain=grit(fiber*vec3(1.13,7.4,.712)).x;
      float dots=matter(fiber*vec3(3.73,2.412,1.138)).g;
      float flock=grit(fiber*vec3(11.32,5.7,.537)).b;
      float weave=grit(fiber*vec3(.64,3.346,.622)).r;
      float lint=matter(fiber*vec3(1.398,1.673,1.182)).z;
      float cloud=matter(fiber*.1831).r;
      float depth=span-max(abs(P.x),abs(P.y));
      float pressure=1.-smoothstep(.23,.94,bend.x);
      float stamp=pressed(P.xy,f)*(1.-.741*pressure)*(1.-trim);
      float fuzz=clamp((1.-.17*pressure)*(.81*trim*open+.184),0.,1.);
      float aa=clamp(fwidth(P.z),.01,.66);
      // The two rolled folds are continuous. On the cut edges the
      // four folded panels and the gaps between them remain separate.
      float sampleY=v+.017*(plain-.5)+.019*(weave-.5);
      float halfSeam=1.-smoothstep(.016,.078+.263*aa,abs(sampleY-.5));
      float ply=abs(fract(sampleY*4.+.5)-.5);
      float split=(1.-smoothstep(.033,.197,ply))*(1.-smoothstep(.063,.229,aa));
      float edge=max(0.,1.-smoothstep(.0,.122+.21*aa,min(v,1.-v)));
      float odds=.09+.106*lint+.348*flock;
      float separation=clamp(.18*split+.221*halfSeam,0.,1.)*open;
      float mill=grit(fiber*vec3(1.612,.235,1.232)).g;
      float cutFiber=.34*weave+.39*plain+.27*mill;
      float light=.673+.197*plain+.127*weave+.126*dots+.209*flock+.129*(cloud-.5);
      light*=1.-trim*(.048+.24*edge+separation);
      light*=1.-.173*stamp;
      float inner=(1.-top)*smoothstep(.0,2.88,depth);
      light*=1.-.329*inner;
      light*=1.-.193*pressure;
      float printShade=0.;
      if(printed>.5){
        // Two intersecting screen-printed stripes with an unprinted
        // border and a finer blue line on either side of the check.
        vec2 st=P.xy+vec2(.127,.131)*(lint-.5)+.068*(flock-.5);
        float broad=block(st,14.93,3.38);
        float fine=block(st+vec2(4.792),14.93,.166)+block(st-vec2(4.792),14.93,.166);
        float side=1.-smoothstep(.083,.434,abs(depth-4.117));
        float design=mix(.766*side,.941*broad+.616*fine,smoothstep(5.88,6.1,depth));
        float batch=floor((P.z-.001)/10.);
        float cyan=step(4.13,batch);
        vec3 dye=mix(vec3(.172,.325,.436),vec3(.020,.102,.261),cyan);
        float printMask=smoothstep(.1,.8,design);
        printShade=clamp(design+.25*(flock-.5)*printMask,.0,1.);
        vec3 pigment=mix(vec3(.972,.929,.798),dye,pow(printShade,.847));
        float edgeTint=clamp(.057+.86*(1.-top),0.,1.);
        vec3 raw=mix(pigment,diffuseColor.rgb,edgeTint);
        diffuseColor.rgb=mix(raw,diffuseColor.rgb,smoothstep(.02,.814,trim));
      }
      float paperY=dot(diffuseColor.rgb,vec3(.25,.64,.11));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(paperY),.101);
      diffuseColor.rgb*=light;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.936,.907,.843),
        (.031+.083*fuzz*odds)*(.46+.81*plain+.23*mill)*(1.-.81*inner));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.785,.74,.689),.271*smoothstep(1.12,1.88,cut.y));
      float tuft=smoothstep(.696,.942,.74*plain+.29*flock);
      surfaceRough=clamp(.837-.077*pressure+.143*(flock-.5)+.06*trim,.651,.971);
      float height=.018*printShade+.027*plain+.034*dots+.018*weave+.081*(cloud-.5);
      height+=(.0091+.034*fuzz)*flock+.019*tuft;
      height-=stamp*.189+trim*open*(.037*halfSeam+.041*split);
      height*=1.-.223*pressure;
    `,
    normals:`
      normal=perturbHeight(-vViewPosition,normal,height);
      nonPerturbedNormal=normal;
    `,
    post:`
      float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      outgoingLight+=diffuseColor.rgb*(.048+.101*trim+.06*fuzz)*pow(grazing,1.73);
      outgoingLight+=vec3(.119,.104,.089)*tuft*fuzz*.644;
      vec3 bounce=diffuseColor.rgb*(.153+.276*cutFiber)*(.61+.246*trim);
      outgoingLight=mix(outgoingLight,max(outgoingLight*.79,bounce),.431*trim);
      outgoingLight+=diffuseColor.rgb*.094*trim*(.69+.36*plain);
    `
  })
}
