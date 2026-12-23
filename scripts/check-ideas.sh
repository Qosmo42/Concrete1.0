#!/usr/bin/env bash
# Check the 500-entry index. Only installed arrangements can open the player.
set -eu
ab() { agent-browser --session "ideas-$$" "$@"; }
trap 'ab close >/dev/null' EXIT
ab open http://localhost:9120
ab wait '#song' --timeout 5000
ab eval 'if (document.querySelectorAll("#song input[type=search]").length!==1 || document.querySelector("select#song")) throw Error("Expected one searchable song picker")'
ab eval 'if (document.querySelector(".primary").getBoundingClientRect().bottom > innerHeight) throw Error("Song list pushed Choose style off screen")'
ab click '#song [data-catalogue]'
ab eval '(() => {
  const items = document.querySelectorAll("#song li");
  if (items.length !== 500 || document.querySelectorAll("#song p[lang=ja]").length !== 40 || items[1].querySelector("[lang=ja]")?.textContent !== "バババ バッドラーメン")
    throw Error("Missing ranked hooks");
})()'
ab find role checkbox check --name "Next five prototypes"
ab eval 'if (document.querySelectorAll("#song li").length !== 5) throw Error("Wrong shortlist")'
ab fill '#song input[type=search]' "ramen"
ab eval 'if (document.querySelectorAll("#song li").length !== 1 ||
  !document.querySelector("#song li").textContent.includes("Bad Romance"))
  throw Error("Bad Ramen concept not found")'
ab eval 'if (document.querySelector("#song li button")) throw Error("Reserved song selectable")'
ab find role checkbox click --name "Next five prototypes"
ab fill '#song input[type=search]' "#500"
ab eval 'if (document.querySelectorAll("#song li").length !== 1 || !document.querySelector("#song li").innerText.includes("#500")) throw Error("Rank search failed")'
ab fill '#song input[type=search]' "rose bruno"
ab eval 'if (document.querySelectorAll("#song li").length !== 1 || !document.querySelector("#song li").innerText.includes("APT.")) throw Error("Artist search failed")'
ab click '#song [data-playable]'
ab eval 'if (document.querySelector("#song ol") || document.querySelector("#song").textContent.includes("バババ"))
  throw Error("Idea leaked into the player")'
