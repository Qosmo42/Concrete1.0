"use client";

import Image from "next/image";
import { useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";

const projects = [
  {
    name: "CYVEX",
    category: "Company website",
    image: "/projects/cyvex.png",
    stack: "HTML, CSS and JavaScript",
    href: "https://cyvex.net/",
    action: "Visit website",
  },
  {
    name: "Cybot",
    category: "AI desktop app",
    image: "/projects/cybot.png",
    stack: "Electron, React, Node.js and MongoDB",
    href: "https://github.com/husseinabourida17-hue/Cybot-release/releases",
    action: "View releases",
  },
  {
    name: "Nightfall Snow",
    category: "VS Code theme",
    image: "/projects/nightfall.png",
    stack: "TypeScript, VS Code API and esbuild",
    href: "https://marketplace.visualstudio.com/items?itemName=husseinabourida17-hue.nightfall-snow",
    action: "View extension",
  },
];

export default function Projects() {
  const [selected, setSelected] = useState(0);
  const [ready, setReady] = useState<number[]>([]);
  const [previous, setPrevious] = useState(0);
  const shown = ready.includes(selected) ? selected : previous;
  const project = projects[selected];

  function choose(index: number) {
    if (index === selected) return;
    setPrevious(shown);
    setSelected(index);
  }

  return (
    <section id="projects" aria-labelledby="projects-heading">
      <div className="chapter">
        <div className="work-title">
          <h2 id="projects-heading">Projects<span>.</span></h2>
          <div className="work-buttons">
            <button aria-label="Previous project" onClick={() => choose((selected+projects.length-1)%projects.length)}><ArrowLeft /></button>
            <button aria-label="Next project" onClick={() => choose((selected+1)%projects.length)}><ArrowRight /></button>
          </div>
        </div>
        <div id="project-preview" aria-live="polite">
          <a className="preview" href={project.href} target="_blank" rel="noopener noreferrer" aria-label={project.action+" for "+project.name}>
                {projects.map((item, index) => (
                  <Image
                    key={item.image}
                    src={item.image}
                    alt={index === shown ? item.name + " preview" : ""}
                    fill
                    sizes="(min-width: 1152px) 720px, (min-width: 768px) 54vw, 92vw"
                    onLoad={() => setReady(ids => ids.includes(index) ? ids : [...ids, index])}
                    className={index === shown ? "current" : index === previous ? "previous" : "waiting"}
                  />
                ))}

          </a>
          <div key={project.name} className="work-copy">
            <h3>{project.name}</h3>
            <p>{project.category}</p>
            <p className="stack">{project.stack}</p>
            <a className="visit" href={project.href} target="_blank" rel="noopener noreferrer">
              {project.action} <ArrowUpRight size={17} />
            </a>
          </div>
        </div>
        <div className="work-strip" role="group" aria-label="Choose a project">
          {projects.map((item,index) => (
            <button key={item.name} aria-pressed={selected===index} onClick={() => choose(index)}>
              <span>0{index+1}</span>{item.name}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
