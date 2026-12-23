#!/usr/bin/env bash
# Test the generated listening site, not the studio or an unpublished folder.
set -eu
ab() { agent-browser --session "listening-$$" "$@"; }
trap 'ab close >/dev/null' EXIT
ab open http://127.0.0.1:9125
ab wait '#controls .console'
ab eval 'if (!document.querySelector(".mast .logo") || !document.querySelector(".mast [lang=ja]") || document.querySelectorAll("[data-profile]").length!==7 || document.querySelectorAll("[data-singer] svg").length!==3 || !document.querySelector("[data-profile=prepared]").innerText.includes("Base lyrics")) throw Error("Missing karaoke machine controls")'
ab click '[data-preview="3003"]'
ab wait --fn 'document.querySelector("[data-preview=\"3003\"]").getAttribute("aria-pressed")==="true" && !document.querySelector(".sample").paused && document.querySelector("#mix").paused'
ab click '[data-preview="3003"]'
ab click '[data-picker]'
ab eval 'if(document.querySelectorAll("dialog[open] [data-rank]").length!==50) throw Error("Incomplete shortlist")'
ab fill 'dialog[open] input[type=search]' 'Espresso'
ab click 'dialog[open] [data-rank="13"]'
ab eval 'if(document.querySelector("#request [name=title]").value!=="Espresso" || document.querySelector("#request [name=artist]").value!=="Sabrina Carpenter" || document.querySelector("#notice").textContent) throw Error("Request not prefilled")'
ab click 'a[href="#player"]'
ab eval 'if (!document.querySelector(".console .play") || !document.querySelector(".lyrics button") || !document.querySelector(".console .download") || !document.querySelector(".console .nav-button")) throw Error("Missing karaoke deck")'
ab eval '(async () => {
  const ids = ["literal","keigo","phonetic","anime","samurai","unhinged"];
  const get = selector => document.querySelector(selector);
  const select = async (key,id) => {
    const el = get("[data-"+key+"=\""+id+"\"]");
    el.click();
    await new Promise(resolve=>requestAnimationFrame(resolve));
  };
  const {tracks, voices} = await (await fetch("./tracks.json")).json();
  if (!tracks.length || voices.length !== 3) throw Error("No arrangements or missing voice");
  const requestStyles = [...get("select[name=profile]").options].map(o => o.value);
  if (!ids.every(id => requestStyles.includes(id))) throw Error("Missing request style");
  const audio = get("#mix");
  const urls = new Set();
  for (const track of tracks) {
    get("[data-picker]").click();
    await select("rank",track.rank);
    const lyrics = new Set();
    for (const id of ["prepared", ...ids]) {
      await select("profile",id);
      const variant = track.variants.find(v=>v.id===id);
      if (!variant || get("[data-profile][aria-pressed=true]").dataset.profile !== id) throw Error("Missing "+track.title+" "+id);
      lyrics.add(variant.lines.map(l=>l.ja).join("/"));
      for (const voice of voices) {
        await select("singer",voice.id);
        const first = variant.lines[0];
        if (get(".stage h2").textContent.trim() !== first.ja ||
            get(".stage .gloss").textContent.trim() !== first.en ||
            document.querySelectorAll(".lyrics button").length !== variant.lines.length)
          throw Error("Missing lyric preview: "+track.title+" "+id);
        await audio.play();
        const seek = new Promise(resolve => audio.addEventListener("seeked",resolve,{once:true}));
        const target = variant.lines.at(-1);
        audio.currentTime = target.start + .05;
        await seek;
        await new Promise(resolve=>requestAnimationFrame(resolve));
        if (!audio.currentSrc.endsWith("/"+track.rank+"-"+id+"-"+voice.id+".mp3") ||
            audio.error || audio.paused || audio.duration < 14 ||
            get(".stage h2").textContent.trim() !== target.ja ||
            get(".stage .gloss").textContent.trim() !== target.en ||
            !get(".lyrics button:last-child[aria-current=true]"))
          throw Error("Wrong playback or captions: "+track.title+" "+id+" "+voice.name);
        urls.add(audio.currentSrc);
        audio.pause();
      }
    }
    if (lyrics.size !== ids.length+1) throw Error("Repeated translation for "+track.title);
  }
  if (urls.size !== tracks.length*7*3) throw Error("Repeated MP3 URL");
  return urls.size+" playable mixes with matching captions";
})()'
ab click '.lyrics button:first-of-type'
ab wait --fn '!document.querySelector("#mix").paused && document.querySelector(".lyrics button:first-of-type[aria-current=true]")'
ab click '.console .play'
ab wait --fn 'document.querySelector("#mix").paused'
ab click '.console .nav-button'
ab wait '.console.fullscreen'
ab click '.console .nav-button'
ab wait --fn '!document.querySelector(".console.fullscreen")'
ab set viewport 360 800
ab eval 'if (document.documentElement.scrollWidth>innerWidth) throw Error("Mobile overflow")'
