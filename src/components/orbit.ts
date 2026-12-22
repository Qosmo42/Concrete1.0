// Orthographic camera. Rotate the view into the plane shared by the rings and moon.
const fragment = `
precision highp float;
uniform vec2 size, pointer;
uniform float time, travel;
uniform sampler2D noiseMap;

float noise(vec2 p){return texture2D(noiseMap,p).r;}
float turbulence(vec2 p){
  return noise(p)*.48+noise(p*2.07)*.26+noise(p*4.13)*.15+noise(p*8.27)*.08+noise(p*16.3)*.03;
}
mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
void main(){
  vec2 p = (gl_FragCoord.xy-.5*size)/size.x*4.6;
  p = turn(-.38-pointer.x*.055-travel*.2) * (p-pointer*.06);
  float tilt = .225 + pointer.y*.055 + travel*.12;
  float axis = sqrt(1.-tilt*tilt);
  float r = length(p);
  float z = sqrt(max(0.,1.-r*r));
  vec3 sun = normalize(vec3(-.42,.92,-.38));
  vec3 n = vec3(p,z);
  float light = dot(n,sun);
  float incidence = max(0.,dot(normalize(p),sun.xy));
  float rim = abs(r-1.);
  vec3 ice = vec3(.24,.56,1.);
  vec3 color=ice*(.06+.6*incidence)*exp(-rim*6.)+vec3(.46,.68,1.)*incidence*exp(-rim*41.);
  float alpha=clamp(color.b*1.3,0.,1.);
  // Rotating globe with longitudinal currents and fine wind bands.
  if (r<1.) {
    float lat = asin(clamp(p.y*axis+z*tilt,-1.,1.));
    float lon = atan(p.x,z*axis-p.y*tilt);
    vec2 uv=vec2(lon*.125-time*.006,lat*.52);
    float warp=turbulence(uv*.068);
    uv.y+=.061*(warp-.5)+.014*(turbulence(uv*.23)-.5);
    float clouds=turbulence(uv*vec2(.11,.33));
    float belts=.5+.5*sin(uv.y*86.+clouds*4.);
    float field=clamp((clouds-.35)*1.48+.34*belts+.13*noise(uv*vec2(2.,4.)),0.,1.);
    vec3 rock=mix(vec3(.025,.09,.29),vec3(.36,.65,.98),field);
    rock=mix(rock,vec3(.93,.97,1.),smoothstep(.68,1.,field)*.85);
    color=vec3(.005,.011,.036)+rock*(.028+.97*pow(max(0.,light+.13),1.08));
    color+=ice*pow(1.-z,3.)*(.12+incidence);
    color+=vec3(.76,.92,1.)*exp(-rim*65.)*incidence;
    // Shadow where the disk intercepts light.
    vec3 normal=vec3(0.,axis,tilt);
    float t=-dot(n,normal)/dot(sun,normal);
    float hit=length(n+t*sun);
    if(t>0. && hit>1.21 && hit<1.92) color*=.57;
    alpha=1.;
  }
  // An inclined annulus with discrete ice belts and a cast planetary shadow.
  float d=length(vec2(p.x,p.y/tilt));
  if(d>1.13 && d<2.14 && (r>=1. || p.y<0.)){
    float fine=noise(vec2(.4,d*1.9));
    float broad=noise(vec2(.7,d*.23));
    float dust=noise(gl_FragCoord.xy/512.);
    float bands=.24+.56*broad+.28*fine+.12*sin(d*410.)+.16*dust;
    float density=smoothstep(1.13,1.48,d)*(1.-smoothstep(1.88,1.91,d));
    density*=.15+.85*smoothstep(.014,.021,abs(d-1.71));
    density+=.52*exp(-abs(d-2.02)*190.)+.33*exp(-abs(d-2.1)*330.);
    vec3 pos=vec3(p,-p.y*axis/tilt);
    float shadow=dot(pos,sun)<0.?smoothstep(.95,1.08,length(cross(pos,sun))):1.;
    float strength=clamp(density*bands,0.,1.);
    vec3 belt=mix(vec3(.19,.43,.88),vec3(.87,.92,1.),smoothstep(1.16,1.75,d));
    color=mix(color,belt*(.19+.81*shadow),strength);
    alpha=max(alpha,strength);
  }
  float phase=2.55+time*.095;
  vec2 moon=2.2*vec2(cos(phase),-sin(phase)*tilt);
  vec2 q=(p-moon)/.066;
  float m=length(q);
  if(sin(phase)>0. || r>1.){
    color+=ice*.18*exp(-m*.9);
    alpha=max(alpha,.24*exp(-m*.9));
    if(m<1.){
      float value=dot(vec3(q,sqrt(1.-m*m)),sun);
      color=vec3(.03,.055,.12)+vec3(.78,.9,1.)*max(0.,value+.2);
      alpha=1.;
    }
  }
  gl_FragColor=vec4(min(color,vec3(alpha)),alpha);
}`;

export function createOrbit(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", { antialias: false, depth: false });
  if (!gl) return;
  const program = gl.createProgram()!;
  function shader(kind: number, source: string) {
    const part = gl!.createShader(kind)!;
    gl!.shaderSource(part, source);
    gl!.compileShader(part);
    gl!.attachShader(program, part);
    gl!.deleteShader(part);
  }
  shader(gl.VERTEX_SHADER, "attribute vec2 point;void main(){gl_Position=vec4(point,0.,1.);}");
  shader(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  const point = gl.getAttribLocation(program,"point");
  gl.enableVertexAttribArray(point);
  gl.vertexAttribPointer(point,2,gl.FLOAT,false,0,0);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,texture);
  const data = new Uint8Array(512*512);
  let seed = 844;
  for(let i=0;i<data.length;i++){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    data[i]=seed>>>24;
  }
  gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,512,512,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,data);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  const uniform = (name:string) => gl.getUniformLocation(program,name);
  const size=uniform("size"), time=uniform("time"), pointer=uniform("pointer"), travel=uniform("travel");
  return {
    paint(seconds:number, x:number, y:number, scroll:number){
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform2f(size,canvas.width,canvas.height);
      gl.uniform2f(pointer,x,y);
      gl.uniform1f(time,seconds);
      gl.uniform1f(travel,scroll);
      gl.drawArrays(gl.TRIANGLES,0,3);
    },
    dispose(){
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    }
  };
}
