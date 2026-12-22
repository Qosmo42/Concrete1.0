"use client";

import { useEffect, useRef } from "react";
import { ArrowDown, ArrowDownRight, ArrowUpRight } from "lucide-react";
import StillPlanet from "./StillPlanet";
import { createOrbit } from "./orbit";

function Sky() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const section = canvas.closest("section")!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let orbit = createOrbit(canvas);
    let frame = 0, last = 0, elapsed = 0, x = 0, y = 0, tx = 0, ty = 0;
    let visible = true;
    const stopped = () => motion.matches || document.documentElement.hasAttribute("data-paused");
    function render(now: number) {
      frame = 0;
      if (!visible || document.hidden) return;
      const paused = stopped();
      if (!paused) frame = requestAnimationFrame(render);
      if (last && now-last<32 && !paused) return;
      const delta = !last || paused ? 0 : Math.min(64,now-last);
      last = now;
      elapsed += delta/1000;
      x += (tx-x)*.08;
      y += (ty-y)*.08;
      const scroll = motion.matches ? 0 : Math.max(0,Math.min(1,-section.getBoundingClientRect().top/section.offsetHeight));
      if (!paused || motion.matches) {
        section.style.setProperty("--travel",String(scroll));
        section.style.setProperty("--drift",String(x));
      }
      if (section.getBoundingClientRect().bottom > 0) orbit?.paint(elapsed,x,y,scroll);
      canvas.toggleAttribute("data-drawn",!!orbit);
    }
    function refresh(){
      cancelAnimationFrame(frame);
      last = 0;
      frame=requestAnimationFrame(render);
    }
    const size = new ResizeObserver(() => {
      const w = Math.min(1440,Math.round(canvas.clientWidth*Math.min(devicePixelRatio,1.65)));
      canvas.width=w;
      canvas.height=Math.round(w*.63);
      refresh();
    });
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      refresh();
    });
    const pause = new MutationObserver(refresh);
    function move(e:PointerEvent){
      if(e.pointerType==="touch" || stopped()) return;
      tx=e.clientX/innerWidth*2-1;
      ty=1-e.clientY/innerHeight*2;
    }
    function lost(e:Event){
      e.preventDefault();
      orbit=undefined;
      canvas.removeAttribute("data-drawn");
    }
    function restore(){orbit=createOrbit(canvas);refresh()}
    canvas.addEventListener("webglcontextlost",lost);
    canvas.addEventListener("webglcontextrestored",restore);
    document.addEventListener("visibilitychange",refresh);
    section.addEventListener("pointermove",move);
    motion.addEventListener("change",refresh);
    pause.observe(document.documentElement,{attributes:true,attributeFilter:["data-paused"]});
    size.observe(canvas);
    visibility.observe(section);
    return ()=>{
      cancelAnimationFrame(frame);
      pause.disconnect(); visibility.disconnect(); size.disconnect();
      section.removeEventListener("pointermove",move);
      document.removeEventListener("visibilitychange",refresh);
      motion.removeEventListener("change",refresh);
      canvas.removeEventListener("webglcontextlost",lost);
      canvas.removeEventListener("webglcontextrestored",restore);
      orbit?.dispose();
    };
  },[]);
  return <div className="sky" aria-hidden="true">
    <div className="star-depth" />
    <i className="streak" /><i className="streak second" />
    <div className="planet">
      <canvas ref={ref} />
      <div className="still"><StillPlanet /></div>
    </div>
  </div>;
}

export default function Home(){
  return (
    <section id="home" className="opening" aria-labelledby="intro">
      <Sky />
      <div className="hero-copy">
        <h1 id="intro"><span>Hussein</span><span>Abou Rida<b>.</b></span></h1>
        <p className="summary">I’m a <strong>full-stack developer</strong> building websites, desktop apps, and developer tools like Cybot and Nightfall Snow.</p>
        <div className="actions">
          <a className="primary" href="#projects">View projects <ArrowDownRight size={18}/></a>
          <a className="out" href="https://github.com/husseinabourida17-hue">GitHub <ArrowUpRight size={17}/></a>
        </div>
      </div>
      <div className="flight-controls">
        <a href="#about"><ArrowDown size={15}/>Scroll to explore</a>
      </div>
    </section>
  );
}
