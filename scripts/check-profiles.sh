#!/usr/bin/env bash
# Requires agent-browser and two saved full builds for the same song, source and model.
# Example: bash scripts/check-profiles.sh 'Jingle Bells — J. Pierpont · Disco mix' keigo anime
set -eu
song=${1:?song option label}
first=${2:?first profile id}
second=${3:?second profile id}
ab() { agent-browser --session "profile-check-$$" "$@"; }
trap 'ab close >/dev/null' EXIT
ab open http://localhost:9120
ab wait '#song'
# Select by title without depending on local Convex IDs.
ab fill '#song input[type=search]' "${song%% — *}"
ab find role button click --name "$song" --exact
ab wait --fn 'document.querySelector("h1")?.innerText === document.querySelector("#song [aria-pressed=true][data-song] strong")?.textContent' --timeout 4000
select_saved() {
  ab click '[aria-label="My covers"]'
  ab wait "dialog[open] [data-saved='$1']"
  ab eval "window.profile=document.querySelector(\"[data-saved='$1']\").closest('article').querySelector('b').innerText; true"
  ab scrollintoview "[data-saved='$1']"
  ab click "[data-saved='$1']"
  ab wait --fn 'document.querySelector(".credit")?.innerText.includes(window.profile) && !document.querySelector(".mix").paused' --timeout 5000
}
select_saved "$first"
ab eval '(() => {
  const player = document.querySelector(".console");
  if (player.querySelector(".tabs, .primary") || !player.querySelector(".play") ||
      !document.querySelector(".lyrics button") || !player.querySelector(".download"))
    throw Error("Expected one song with playback, timed lyrics and MP3 download");
})()'
ab wait --fn 'document.querySelector("audio").currentTime > 1'
ab eval 'window.originalTrack = document.querySelector("audio").currentSrc; true'
select_saved "$second"
ab wait --fn '(() => {
  const audio = document.querySelector(".mix");
  const profile = window.profile;
  return audio.currentSrc !== window.originalTrack && !audio.paused &&
    audio.currentTime >= 1 && document.querySelector(".credit")?.innerText.includes(profile);
})()' --timeout 4000
