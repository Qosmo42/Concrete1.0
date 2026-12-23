/* global document, fetch, location, history */
import { mount } from "svelte";
import SongPages from "./routes/SongPages.svelte";

async function start() {
  const response = await fetch("/tracks.json", { cache: "no-cache" });
  if (!response.ok) throw Error("Catalogue unavailable");
  const data = await response.json();
  const target = document.getElementById("controls");
  if (!target) throw Error("Missing page container");
  const path = location.pathname.replace(/\/$|\.html$/, "") || "/songs";
  if (location.pathname !== path)
    history.replaceState(null, "", path + location.search);
  mount(SongPages, { target, props: { data, path } });
  document.getElementById("count")?.remove();
}

start().catch(() => {
  const status = document.getElementById("count");
  if (status) status.textContent = "Cannot load the catalogue. Please reload.";
});
