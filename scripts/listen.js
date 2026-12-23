import { mount } from "svelte";
import Listening from "../apps/web/src/routes/Listening.svelte";

const $ = (selector) => document.querySelector(selector);
const form = $("#request");

async function request(type, name, args = {}) {
  const key = "bakaraoke.requests";
  let owner = localStorage.getItem(key);
  if (!owner) {
    owner = crypto.randomUUID();
    localStorage.setItem(key, owner);
  }
  const response = await fetch("http://127.0.0.1:9121/api/" + type, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: "requests:" + name,
      args: { ...args, owner },
      format: "json",
    }),
    signal: AbortSignal.timeout(8000),
  });
  const result = await response.json();
  if (!response.ok || result.status !== "success")
    throw Error("Queue unavailable");
  return result.value;
}

async function refresh() {
  $("#refresh").disabled = true;
  try {
    const rows = await request("query", "mine");
    $("#recent").replaceChildren(
      ...rows.map((row) => {
        const li = document.createElement("li");
        const style = Array.from(form.elements.profile.options).find(
          (o) => o.value === row.profile,
        );
        li.textContent = [
          row.title + " — " + row.artist,
          style?.text,
          row.phase,
        ]
          .filter(Boolean)
          .join(" · ");
        return li;
      }),
    );
    $("#connection").textContent = rows.length ? "" : "No requests yet.";
  } catch {
    $("#connection").textContent =
      "Cannot refresh requests. Check local Convex and browser storage.";
  } finally {
    $("#refresh").disabled = false;
  }
}
$("#refresh").onclick = refresh;
form.onsubmit = async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  if (!data.profile) delete data.profile;
  const status = $("#notice");
  if (!data.title.trim() || !data.artist.trim()) {
    status.textContent = "Enter a song title and artist.";
    return;
  }
  $("#request button").disabled = true;
  try {
    await request("mutation", "submit", {
      ...data,
      singer: Number(data.singer),
    });
    status.textContent =
      "Request saved. Matching open requests share one entry.";
    form.reset();
    await refresh();
  } catch {
    status.textContent =
      "Could not confirm your request. Check local Convex and retry.";
  } finally {
    $("#request button").disabled = false;
  }
};

try {
  const { tracks, voices, profiles, catalogue } = await (
    await fetch("./tracks.json")
  ).json();
  for (const p of profiles) form.elements.profile.add(new Option(p.name, p.id));
  for (const v of voices)
    $("select[name=singer]").add(new Option(v.name, String(v.id)));
  function suggest(song, style, voice) {
    form.elements.title.value = song.title;
    form.elements.artist.value = song.artist;
    form.elements.profile.value = style === "prepared" ? "" : style;
    form.elements.singer.value = String(voice);
    form.elements.idea.value = song.idea;
    $("#notice").textContent = "";
    $("#queue").scrollIntoView();
    form.elements.title.focus({ preventScroll: true });
  }
  mount(Listening, {
    target: $("#controls"),
    props: { tracks, voices, catalogue, suggest },
  });
  $("#count").hidden = true;
  $("#request button").disabled = false;
  await refresh();
} catch {
  $("#count").textContent =
    "Cannot load the catalogue. Serve the folder over HTTP.";
}
