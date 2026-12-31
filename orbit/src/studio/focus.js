// Meter the visible surface inside the center of the frame. Sample the
// resolved depth texture once per vertex on the final four-corner quad.
// There is no asynchronous readback, easing from an earlier frame, or
// dependency on the previous pose when scrubbing or stepping backwards.
export function autofocus(lens){
  const shader=lens.quad.material
  shader.uniforms.rack={value:0}
  shader.vertexShader=`
    uniform highp sampler2D distanceMap;
    uniform vec2 clip;
    uniform float focus;
    uniform float rack;
    varying float focusOnSurface;
    float meter(){
      if(rack<=0.)return focus;
      float mass=0.,moment=0.;
      // A two-dimensional footprint rather than a single center ray.
      // A splinter, flying coin or tiny opening between strands should
      // have little effect. Reject walls and foreground machine parts.
      for(int j=0;j<121;j++){
        float u=(float(j)+.5)/121.;
        float a=float(j)*2.39996323;
        vec2 p=vec2(.5)+vec2(.117,.153)*sqrt(u)*vec2(cos(a),sin(a));
        float z=textureLod(distanceMap,p,0.).x;
        float depth=clip.x*clip.y/(clip.y-(clip.y-clip.x)*z);
        float dist=depth-focus;
        float side=dist>0.?dist*.01391:-dist*.00987;
        float w=(1.-.688*u)*(1.-smoothstep(.39,1.163,side));
        moment+=w*dist;
        mass+=w;
      }
      return focus+rack*moment/max(10.,mass);
    }
  `+shader.vertexShader.replace('void main(){','void main(){focusOnSurface=meter();')
  shader.fragmentShader=shader.fragmentShader.replace('uniform float focus;','varying float focusOnSurface;')
    .replace(/\bfocus\b/g,'focusOnSurface')
  shader.needsUpdate=true
}
