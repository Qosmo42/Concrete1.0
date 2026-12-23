#!/usr/bin/env bash
# Test the exported pages on loopback. No account or running queue required.
set -eu
ab() { agent-browser --session "release-$$" "$@"; }
trap 'ab close >/dev/null' EXIT
ab open http://127.0.0.1:9130
ab set viewport 1280 900
ab wait '[data-rank="1"]'
ab eval 'if(location.pathname!=="/songs" || document.querySelectorAll("[data-rank]").length!==50 || document.querySelector("#mix, #drafts, #queue")) throw Error("Wrong catalogue")'
ab eval 'if(document.querySelector("[data-demo]")?.getAttribute("href")!=="/songs/apt/keigo/zundamon") throw Error("Missing APT. demo")'
ab eval 'if(!document.querySelector(".demo summary")) throw Error("Missing demo walkthrough")'
ab click '.demo summary'
ab eval 'const guide=document.querySelector(".demo details[open]")?.innerText ?? ""; if(!["Rent! Rent!", "ハンコオセ", "2.41", "Pre-rendered", "Convex", "Daytona"].every(text=>guide.includes(text)) || document.querySelector("#mix") || !document.querySelector(".sample").paused) throw Error("Wrong demo walkthrough")'
ab set viewport 360 800
ab eval 'if(document.documentElement.scrollWidth>innerWidth || document.querySelector("[data-demo]").getBoundingClientRect().bottom>innerHeight) throw Error("Mobile demo layout")'
ab click '.demo summary'
ab set viewport 1280 900
ab click '[aria-label="Preview Umbrella"]'
ab wait --fn '!document.querySelector(".sample").paused'
ab click '[data-demo]'
ab wait --fn 'document.querySelector("#mix")?.currentTime > 0'
ab eval 'if(location.pathname!=="/songs/apt/keigo/zundamon" || !document.querySelector(".sample").paused || document.querySelector(".gloss").textContent.trim()!=="Stamp the form!") throw Error("Wrong demo mix")'
ab back
ab wait '[data-demo]'
ab forward
ab wait '.console'
ab eval 'if(!document.querySelector("#mix").paused) throw Error("History must not autoplay")'
ab back
ab wait '[data-rank="1"]'
ab click '[data-rank="1"]'
ab wait '[data-profile="keigo"]'
ab eval 'if(location.pathname!=="/songs/umbrella" || document.querySelectorAll("[data-profile] blockquote").length!==3 || document.querySelector("#singer, #mix")) throw Error("Style step")'
ab click '[data-profile="keigo"]'
ab wait '[data-preview="3003"]'
ab click '[data-preview="3003"]'
ab wait --fn '!document.querySelector(".sample").paused'
ab eval 'if(location.pathname!=="/songs/umbrella/keigo" || document.querySelectorAll("[data-singer]").length!==3 || document.querySelector("#mix")) throw Error("Singer step")'
ab click '[data-singer="3003"]'
ab wait '.console'
ab reload
ab wait '.console'
ab eval 'if(location.pathname!=="/songs/umbrella/keigo/zundamon" || !document.title.includes("Corporate Keigo · Zundamon") || document.querySelector("[data-singer], [data-profile]")) throw Error("Mix not restored")'
ab click '.actions .primary'
ab wait --fn '!document.querySelector("#mix").paused && document.querySelector("#mix").currentTime>0'
ab click '.actions .primary'
ab back
ab wait '[data-singer="3003"]'
ab forward
ab wait '.console'
ab set viewport 360 800
ab eval 'if(document.documentElement.scrollWidth>innerWidth) throw Error("Player overflow")'
ab click '.steps a:first-child'
ab wait 'input[type=search]'
ab fill 'input[type=search]' 'Espresso'
ab click '[data-rank="13"]'
ab wait '#queue form'
ab eval 'if(location.pathname!=="/request" || document.querySelector("#queue form input").value!=="Espresso" || document.documentElement.scrollWidth>innerWidth) throw Error("Mobile request")'
ab back
ab wait '[data-rank="13"]'
ab eval 'if(document.querySelector("input[type=search]").value!=="Espresso") throw Error("Lost search")'
ab open http://127.0.0.1:9130/songs/umbrella/keigo/unknown
ab wait '.return'
ab eval 'if(document.querySelector("#mix") || !document.title.includes("Not found")) throw Error("Wrong mix fallback")'
ab click '.return'
ab wait '[data-rank="1"]'
ab click '[aria-label="Preview Umbrella"]'
ab click '[aria-label="Preview Umbrella"]'
# Follow the actual links in a same-origin frame and seek every combination.
ab eval '(async () => {
  const {tracks,voices} = await (await fetch("/tracks.json")).json();
  const iframe=document.createElement("iframe");
  iframe.width="360"; iframe.height="800";
  document.body.appendChild(iframe);
  const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  async function visit(link,selector){
    const loaded=new Promise(resolve=>iframe.onload=resolve);
    iframe.src=link.href;
    await loaded;
    const doc=iframe.contentDocument;
    for(let i=0;i<100 && !doc.querySelector(selector);i++) await nextFrame();
    if(!doc.querySelector(selector) || doc.documentElement.scrollWidth>360) throw Error("Cannot open "+link.href);
    return doc;
  }
  const heard=new Set();
  for(const song of tracks){
    const profiles=await visit(document.querySelector(`[data-rank="${song.rank}"]`),"[data-profile]");
    const links=[...profiles.querySelectorAll("[data-profile]")];
    for(const link of links){
      const v=song.variants.find(v=>v.id===link.dataset.profile);
      const singers=await visit(link,"[data-singer]");
      const options=voices.map(s=>[s,singers.querySelector(`[data-singer="${s.id}"]`)]);
      for(const [voice,option] of options){
        const doc=await visit(option,"#mix");
        const audio=doc.querySelector("#mix"), last=v.lines.at(-1);
        await audio.play();
        const seek=new Promise(resolve=>audio.addEventListener("seeked",resolve,{once:true}));
        audio.currentTime=last.start+.05;
        await seek; await nextFrame();
        if(!audio.currentSrc.endsWith("/"+v.mixes[voice.id]) || doc.querySelector(".stage h2").textContent.trim()!==last.ja || doc.querySelector(".gloss").textContent.trim()!==last.en) throw Error("Wrong audio or captions: "+option.href);
        heard.add(audio.currentSrc);audio.pause();
      }
    }
  }
  iframe.remove();
  if(!tracks.length || heard.size!==tracks.length*9) throw Error("Missing or repeated recording");
  return heard.size+" distinct mix pages with timed captions";
})()'
