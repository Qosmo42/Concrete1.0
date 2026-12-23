"use client";

import { useEffect, useRef } from "react";
import { prefersStill } from "@/lib/motion";

const VERT = `attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;
const FRAG = `precision highp float;
varying vec2 v;uniform sampler2D img,msk;uniform float t;uniform vec2 cov;uniform float hz;
float w(vec2 q){return sin(q.x*1.7+q.y*6.1+t*.9)*.5+sin(q.x*-2.9+q.y*9.7-t*1.25)*.3+sin(q.x*5.3+q.y*17.+t*1.9)*.2;}
void main(){
  vec2 uv=(v-.5)*cov+.5;
  float m=texture2D(msk,uv).r;
  float d=clamp((hz-uv.y)/hz,0.,1.);
  vec2 q=vec2((uv.x-.5)*14./(d+.12),1.6/(d+.06));
  float a=w(q),b=w(q*1.31+7.);
  vec2 s=uv+vec2(a*.010,b*.006)*(.18+d)*m;
  s=mix(uv,s,step(.5,texture2D(msk,s).r));
  vec3 c=texture2D(img,s).rgb;
  float l=dot(c,vec3(.3,.6,.1));
  c+=m*c*smoothstep(.35,.95,a*b+.35)*.7*smoothstep(.02,.3,l);
  gl_FragColor=vec4(c,1.);
}`;

/** The lake at evening: a still plate whose water, and only the water, is kept moving on the GPU. */
export default function Water() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current!;
    if (prefersStill()) return;
    const gl = cv.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!gl) return;
    let raf = 0;
    let dead = false;
    let ready = false;
    let seen = false;
    let iw = 1;
    let ih = 1;
    let token = 0;

    const prog = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      gl.attachShader(prog, sh);
    }
    gl.bindAttribLocation(prog, 0, "p");
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const [uT, uCov, uHz] = [u("t"), u("cov"), u("hz")];
    gl.uniform1i(u("img"), 0);
    gl.uniform1i(u("msk"), 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    const tex = [gl.createTexture(), gl.createTexture()];

    const load = (src: string) =>
      new Promise<HTMLImageElement>((ok, no) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = no;
        i.src = src;
      });

    const size = () => {
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      cv.width = cv.clientWidth * dpr;
      cv.height = cv.clientHeight * dpr;
      gl.viewport(0, 0, cv.width, cv.height);
      const a = cv.width / cv.height;
      const b = iw / ih;
      gl.uniform2f(uCov, a > b ? 1 : a / b, a > b ? b / a : 1);
    };

    const wide = matchMedia("(min-aspect-ratio: 1/1)");
    const pick = async () => {
      const id = ++token;
      const k = wide.matches ? "l" : "p";
      try {
        const pair = await Promise.all([load(`/stage/lake-${k}.webp`), load(`/stage/lake-${k}-mask.webp`)]);
        if (dead || id !== token) return;
        pair.forEach((im, i) => {
          gl.activeTexture(gl.TEXTURE0 + i);
          gl.bindTexture(gl.TEXTURE_2D, tex[i]);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        });
        iw = pair[0].width;
        ih = pair[0].height;
        gl.uniform1f(uHz, 0.5);
        ready = true;
        size();
        cv.style.opacity = "1";
      } catch {
        // The still image underneath remains.
      }
    };

    const loop = (ms: number) => {
      if (ready) {
        gl.uniform1f(uT, (ms / 1000) % 3600);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      raf = requestAnimationFrame(loop);
    };
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    const io = new IntersectionObserver(
      ([e]) => {
        cancelAnimationFrame(raf);
        if (!e.isIntersecting) return;
        if (!seen) {
          seen = true;
          void pick();
        }
        raf = requestAnimationFrame(loop);
      },
      { rootMargin: "50% 0px" },
    );
    io.observe(cv);
    const repick = () => seen && void pick();
    wide.addEventListener("change", repick);
    const lost = () => {
      ready = false;
      cv.style.opacity = "0";
    };
    cv.addEventListener("webglcontextlost", lost);
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      wide.removeEventListener("change", repick);
      cv.removeEventListener("webglcontextlost", lost);
    };
  }, []);

  return (
    <>
      <picture>
        <source media="(min-aspect-ratio: 1/1)" srcSet="/stage/lake-l.webp" />
        <img className="cover" src="/stage/lake-p.webp" alt="" loading="lazy" />
      </picture>
      <canvas ref={ref} className="water" aria-hidden />
    </>
  );
}
