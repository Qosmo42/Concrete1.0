#!/usr/bin/env bash
# Requires the local demo, including the eight five-second sample clips.
set -eu
ab() { agent-browser --session "machine-$$" "$@"; }
trap 'ab close >/dev/null' EXIT
click() { ab scrollintoview "$1"; ab click "$1"; }
ab set viewport 390 844
ab open http://localhost:9120
ab wait '#song'
ab eval 'if (!document.querySelector("[role=img][aria-label=\"Bakaraoke!\"] img")?.naturalWidth || !document.querySelector("link[rel=icon]") || document.querySelector(".mast [role=img]").getBoundingClientRect().right > document.querySelector(".mast nav").getBoundingClientRect().left) throw Error("Missing or overlapping brand")'
ab eval 'if (document.querySelector("#profile,#singer,.console")) throw Error("Steps shown together")'
ab eval 'if (document.querySelector("#song select, select#song") || document.querySelectorAll("input[type=search]").length!==1) throw Error("Expected one song picker")'
ab eval 'if (![...document.querySelectorAll("button")].some(b=>b.innerText.includes("Hear singers") && b.getBoundingClientRect().bottom < innerHeight)) throw Error("No visible Hear singers button on the first screen")'
ab find role button click --name "Hear singers"
ab eval 'if(document.querySelectorAll("dialog[open] [data-preview]:enabled").length!==8 || document.querySelector("dialog[open] [data-singer]")) throw Error("Expected eight samples without selecting a singer")'
click 'dialog[open] [data-preview="3003"]'
ab wait --fn 'document.querySelector(".sample").currentTime>0.05 && !document.querySelector(".sample").paused' --timeout 4000
click 'dialog[open] .switch'
ab eval 'const d=document.querySelector("dialog[open]"); if(!d.querySelector(".voice-studio") || d.scrollWidth>d.clientWidth) throw Error("Voice studio must fit the phone")'
ab click 'dialog[open] .nav-button'
ab wait --fn 'document.querySelector(".sample").paused && !document.querySelector("dialog[open]") && document.querySelector("#song")!==null'
ab fill '#song input[type=search]' 'twinkle'
ab eval 'if(document.querySelectorAll("#song [data-song]").length!==1) throw Error("Expected one matching track")'
click '#song [data-song]'
ab wait --fn 'document.querySelector("h1")?.textContent==="Twinkle, Twinkle, Little Star"'
ab eval '(() => {
  const item = document.querySelector("#song [data-song][aria-pressed=true]");
  const list = item.parentElement.getBoundingClientRect();
  const row = item.getBoundingClientRect();
  if (item.querySelector("strong").textContent !== document.querySelector("h1").textContent || row.top < list.top || row.bottom > list.bottom + 1)
    throw Error("Selected track not visible in picker");
})()'
click '.primary'
ab eval 'if (document.querySelectorAll("[data-profile]").length!==6 || document.querySelector("#singer")) throw Error("Expected six styles before the singer")'
click '[data-profile=literal]'
click '.team'
ab select '#model' fixture
ab click '#settings .nav-button'
click '.primary'
ab wait '#review' --timeout 15000
ab eval 'if (document.querySelector("#singer,.console") || !document.querySelector(".mix").paused) throw Error("Lyrics must stop before singing")'
click 'form details:first-child summary'
ab fill '[aria-label="Reading line 1"]' 'invalid'
click 'form .primary'
ab wait '[role=alert]' --timeout 7000
ab eval 'if(!document.querySelector("[role=alert]").innerText.includes("#1") || document.querySelector("#singer")) throw Error("Invalid reading accepted")'
ab fill '[aria-label="Japanese line 1"]' 'キラキラヒカル'
ab fill '[aria-label="Reading line 1"]' 'キラキラヒカル'
ab fill '[aria-label="Meaning line 1"]' 'A light shines'
click 'form .primary'
ab wait '#singer' --timeout 7000
ab eval 'if (document.querySelectorAll("[data-preview]").length!==8) throw Error("Missing voices")'
ab eval 'window.pick=document.querySelector("[data-singer][aria-pressed=true]").dataset.singer; true'
for style in 6000 3003 3002 3013 3008 3010 3011 3012; do
  click "[data-preview='$style']"
  ab wait --fn "document.querySelector('[data-preview=\"$style\"]').ariaPressed==='true' && document.querySelector('.sample').currentTime>0.05" --timeout 4000
  ab eval '{const a=document.querySelector(".sample"); if (Math.abs(a.duration-5)>.25 || !document.querySelector(".mix").paused || document.querySelector("[data-singer][aria-pressed=true]").dataset.singer!==window.pick) throw Error("Preview changed the cover or its voice")}'
done
click '.instrumental'
ab wait --fn 'document.querySelector(".sample").duration > 11 && !document.querySelector(".sample").paused' --timeout 4000
ab click '.instrumental'
ab eval 'if (!document.querySelector(".sample").paused) throw Error("Still previewing")'
click '[data-singer="3012"]'
ab eval 'if(document.querySelectorAll(".voice-studio input[type=range]").length!==6) throw Error("Missing voice controls")'
ab select '.voice-studio select' "Jazz Crooner"
ab eval 'if(!document.querySelector("[data-singer=\"3011\"][aria-pressed=true]")) throw Error("Wrong preset voice")'
click '.voice-studio .reset'
ab eval 'if(document.querySelector("[aria-label=Body]").value!=="50" || document.querySelector("[aria-label=Reverb]").value!=="0") throw Error("Reset did not restore the base voice")'
click '[data-singer="3012"]'
ab eval 'const knob=document.querySelector("[aria-label=Vibrato]"); knob.value=42; knob.dispatchEvent(new Event("input",{bubbles:true})); true'
click '.voice-studio .audition'
ab wait --fn 'document.querySelector(".voice-studio .audition").ariaPressed==="true"' --timeout 15000
ab eval 'const wet=document.querySelector("[aria-label=Reverb]"); wet.value=45; wet.dispatchEvent(new Event("input",{bubbles:true})); true'
ab eval 'if(document.querySelector(".voice-studio .audition").ariaPressed!=="true") throw Error("Live effect stopped the preview")'
ab eval 'const pitch=document.querySelector("[aria-label=Tuning]"); pitch.value=88; pitch.dispatchEvent(new Event("input",{bubbles:true})); true'
ab wait --fn 'document.querySelector(".voice-studio .audition").ariaPressed==="false"' --timeout 1500
click '.primary'
ab wait '.console' --timeout 120000
ab wait --fn 'document.querySelector(".mix").currentTime > 0.1'
ab eval 'if (document.querySelector("#singer,#review") || !document.querySelector(".credit").innerText.includes("白上虎太郎") || !document.querySelector(".lyrics button").innerText.includes("A light shines")) throw Error("Wrong performance or lyric")'
click '.play'
ab find role button click --name "Change singer"
ab wait '#singer'
ab eval 'if(document.querySelector("[aria-label=Vibrato]").value!=="42") throw Error("Lost voice controls")'
click '.primary'
ab wait '.console' --timeout 5000
click '.gear'
ab wait 'dialog[open] #model'
ab press Escape
click '[aria-label="My covers"]'
ab wait 'dialog.history[open]'
ab click 'dialog.history .nav-button'
ab eval 'if(document.documentElement.scrollWidth > innerWidth) throw Error("Machine does not fit phone")'
