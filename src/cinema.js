import { createMediaRenditions } from "./media.js";

const clips = {
  studio: { media: "studio", label: "Studio introduction" },
  prologue: { media: "opening", label: "Vice City opening scene" },
  presents: { media: "opening", label: "Music video" },
  end: { media: "wasted", label: "Wasted ending" },
};

const revealAt = 37;
const openingPictureEnd = 39;
const startPercent = 36;
const loadingMilestones = [
  [0, 0],
  [3.4, 1],
  [7, 3],
  [10.5, 6],
  [13.3, 12],
  [15.8, 13],
  [19, 18],
  [22.3, 26],
  [24.8, 27],
  [29, 36],
  [32, 45],
  [34.6, 46],
  [39, 59],
  [42, 69],
  [44.4, 70],
  [49.2, 81],
  [52.1, 90],
  [55, 94],
  [57.3, 95],
  [59.1, 99],
  [60, 100],
];
const loadingDetails = [
  "Compiled world shaders (.fxc)",
  "Street collision bounds (.ybn)",
  "Vehicle physics fragments (.yft)",
  "Engine audio wave packs (.awc)",
  "Footstep and impact sounds (.awc)",
  "Downtown map placements (.ymap)",
  "Building models and LODs (.ydr)",
  "Road texture dictionaries (.ytd)",
  "Vehicle handling data (handling.meta)",
  "Traffic paths (.ynd)",
  "Pedestrian navigation meshes (.ynv)",
  "Pedestrian animation clips (.ycd)",
  "Interior ambience wave packs (.awc)",
  "Dialogue wave packs (.awc)",
  "Distant skyline models (.ydr)",
];
const downloadFocus = ["65%", "59%", "45%", "41%", "65%"];

// Interpolate each displayed percentage between the recorded loading holds.
const loadingTimes = [0];
for (let index = 1; index < loadingMilestones.length; index += 1) {
  const [start, previous] = loadingMilestones[index - 1];
  const [end, next] = loadingMilestones[index];
  for (let percent = previous + 1; percent <= next; percent += 1) {
    loadingTimes[percent] =
      (start + ((end - start) * (percent - previous)) / (next - previous)) *
      1000;
  }
}

export function createCinema({
  onSetup,
  onSoundChange,
  getVolume,
  announce,
  onReveal,
  audio,
  keyHint,
  onSceneChange = () => {},
}) {
  const byId = (id) => document.getElementById(id);
  const frame = byId("frame");
  const film = byId("film");
  const loading = byId("loading");
  const art = byId("download-art");
  const hud = byId("loading-hud");
  const progress = hud.querySelector('[role="progressbar"]');
  const readout = byId("loading-percent");
  const detail = byId("download-detail");
  const start = hud.querySelector(".download-start");
  const cover = byId("cover");
  const title = byId("title-motion");
  const titlePrompt = cover.querySelector(".launch-strip");
  const menu = byId("menu");
  const footer = byId("cinema-footer");
  const touchPad = byId("touch-pad");
  const transport = byId("transport");
  const toast = byId("toast");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const launchLink =
    document.querySelector('link[rel="canonical"]')?.href ??
    "https://grandtheftgta.com/";
  const media = createMediaRenditions();

  let scene = "boot";
  let portrait = false;
  let suspendedAt = 0;
  let loadingStartedAt = 0;
  let loadingTimer;
  let toastTimer;
  let titleBufferTimer;
  let titleSettled = false;
  let filmRevision = 0;
  let nextFilmTime = 0;
  let resumeFilm = false;
  let stalledTimer;
  let interrupted = false;
  let sound = false;
  let soundChosen = false;
  let revealed = false;
  let lastDownloadFocus = "";

  function setArtHidden(hidden) {
    art.hidden = hidden;
    loading.toggleAttribute("data-still", hidden);
  }

  function releaseMedia(video) {
    video.pause();
    if (!video.hasAttribute("src")) return;
    video.removeAttribute("src");
    video.load();
  }

  function syncOpeningCorner(time) {
    const show = clips[scene]?.media === "opening" && time < openingPictureEnd;
    frame.classList.toggle("cover-opening-corner", show);
  }

  function showScene(next, mediaTime = film.currentTime) {
    clearTimeout(stalledTimer);
    if (scene === "loading" && next !== "loading") {
      clearTimeout(loadingTimer);
      releaseMedia(art);
      lastDownloadFocus = "";
    }
    if (scene === "cover" && next !== "cover") {
      clearTimeout(titleBufferTimer);
      releaseMedia(title);
    }
    if (clips[scene] && !clips[next]) {
      filmRevision += 1;
      film.pause();
    }

    scene = next;
    interrupted = false;
    loading.hidden = hud.hidden = next !== "loading";
    cover.hidden = next !== "cover";
    menu.hidden = next !== "setup" && next !== "settings";
    film.hidden = !clips[next];
    film.classList.toggle("opening-film", clips[next]?.media === "opening");
    film.classList.toggle("ending", next === "end");
    touchPad.hidden = true;
    footer.hidden = next !== "presents" && next !== "end";
    renderTransport();
    syncOpeningCorner(mediaTime);
    onSceneChange(next);
  }

  function setSource(video, clip, container) {
    const src = media.select(clip, container);
    if (video.getAttribute("src") !== src) video.src = src;
    return src;
  }

  function syncVolume() {
    const volume = getVolume(scene);
    film.volume = Number.isFinite(volume)
      ? Math.min(1, Math.max(0, volume))
      : 1;
    film.muted = !sound;
  }

  function chooseSound(enabled) {
    sound = enabled;
    soundChosen = true;
    if (sound) audio.unlock?.();
    syncVolume();
    onSoundChange(sound);
  }

  function renderTransport() {
    transport.hidden = !clips[scene] || !interrupted || scene === "end";
    if (transport.hidden) return;

    const key = keyHint("continue");
    transport.textContent = film.error
      ? `Playback interrupted. Tap the picture or press ${key} to retry.`
      : `Tap the picture or press ${key} to play.`;
  }

  async function resumePlayback() {
    if (portrait) {
      resumeFilm = true;
      return;
    }
    const revision = filmRevision;
    try {
      await film.play();
      if (revision !== filmRevision) return;
      interrupted = false;
    } catch (error) {
      if (revision !== filmRevision || error.name === "AbortError") return;
      interrupted = true;
    }
    renderTransport();
  }

  function playScene(next, at = 0) {
    filmRevision += 1;
    film.pause();
    showScene(next, at);
    const { media: clip, label } = clips[next];
    nextFilmTime = at;
    setSource(film, clip, frame);
    if (film.readyState > 0) film.currentTime = at;
    syncVolume();
    film.setAttribute("aria-label", label);
    resumePlayback();
  }

  function finishTitle(usePoster = false) {
    if (scene !== "cover" || titleSettled) return;
    clearTimeout(titleBufferTimer);
    titleSettled = true;
    warmStudio();
    if (usePoster) {
      title.pause();
      title.hidden = true;
    }
  }

  function playTitle() {
    if (scene !== "cover" || titleSettled || portrait) return;
    if (reducedMotion.matches) {
      finishTitle(true);
      return;
    }
    const source = setSource(title, "title", frame);
    title.hidden = false;
    title.play().catch((error) => {
      if (
        title.getAttribute("src") === source &&
        error.name !== "AbortError" &&
        !title.error
      ) {
        finishTitle(true);
      }
    });
  }

  function recoverTitle() {
    if (scene !== "cover" || portrait || titleSettled) return;
    if (media.fallBack("title", title.getAttribute("src"))) playTitle();
    else finishTitle(true);
  }

  function showTitle() {
    showScene("cover");
    titleSettled = false;
    titlePrompt.hidden = false;
    if (title.readyState > 0) title.currentTime = 0;
    announce("Grand Theft GTA. Press Play GTA VI to start with sound.");
    playTitle();
    if (reducedMotion.matches) warmStudio();
  }

  function playLoadingArt() {
    if (scene !== "loading" || portrait) return;
    setArtHidden(reducedMotion.matches);
    if (art.hidden) {
      art.pause();
      return;
    }
    const source = setSource(art, "downloading", loading);
    art.play().catch((error) => {
      if (
        scene === "loading" &&
        art.getAttribute("src") === source &&
        error.name !== "AbortError"
      ) {
        setArtHidden(true);
      }
    });
  }

  function paintLoadingArt() {
    const shot = Math.min(
      downloadFocus.length - 1,
      Math.floor(art.currentTime / 12),
    );
    const focus = downloadFocus[shot];
    if (focus === lastDownloadFocus) return;
    lastDownloadFocus = focus;
    art.style.setProperty("--focus", focus);
  }

  function updateLoading() {
    if (portrait || scene !== "loading") return;
    const elapsed = performance.now() - loadingStartedAt;
    const next = loadingTimes.findIndex((time) => time > elapsed);
    const percent = next < 0 ? 100 : next - 1;
    readout.textContent = `(${percent}%)`;
    progress.setAttribute("aria-valuenow", String(percent));
    progress.style.setProperty("--progress", percent / 100);
    const item = Math.min(
      loadingDetails.length - 1,
      Math.floor((percent * loadingDetails.length) / 100),
    );
    const asset = loadingDetails[item];
    if (detail.textContent !== asset) detail.textContent = asset;

    if (next < 0) {
      showTitle();
      return;
    }
    if (percent >= startPercent && start.hidden) {
      hud.setAttribute("data-ready", "");
      start.hidden = false;
      announce("Ready to start. Choose Start for the title screen.");
    }
    loadingTimer = setTimeout(
      updateLoading,
      Math.ceil(loadingTimes[next] - elapsed),
    );
  }

  function beginLoading() {
    clearTimeout(loadingTimer);
    loadingStartedAt = performance.now();
    if (portrait) suspendedAt = loadingStartedAt;
    start.hidden = true;
    hud.removeAttribute("data-ready");
    hud.style.setProperty("--ready-at", `${startPercent}%`);
    showScene("loading");
    if (reducedMotion.matches) warmStudio();
    if (art.readyState > 0) art.currentTime = 0;
    playLoadingArt();
    announce("Loading.");
    updateLoading();
  }

  function setPortrait(isPortrait) {
    if (portrait === isPortrait) return;
    portrait = isPortrait;
    if (portrait) {
      suspendedAt = performance.now();
      clearTimeout(loadingTimer);
      clearTimeout(stalledTimer);
      art.pause();
      title.pause();
      resumeFilm = Boolean(clips[scene]) && !film.paused && !film.ended;
      film.pause();
      return;
    }

    if (scene === "loading") {
      loadingStartedAt += performance.now() - suspendedAt;
      if (reducedMotion.matches) warmStudio();
      playLoadingArt();
      updateLoading();
    } else if (scene === "cover") {
      playTitle();
    } else if (resumeFilm) {
      resumePlayback();
    }
    resumeFilm = false;
  }

  function warmStudio() {
    if (portrait || navigator.connection?.saveData) return;
    film.preload = reducedMotion.matches ? "auto" : "metadata";
    setSource(film, "studio", frame);
  }

  function warmOpening(preload = "metadata") {
    if (scene !== "setup" || portrait || navigator.connection?.saveData) return;
    const src = media.select("opening", frame);
    if (film.getAttribute("src") !== src) {
      film.preload = preload;
      film.src = src;
    } else if (preload === "auto" && film.preload !== "auto") {
      film.preload = "auto";
    }
  }

  function notify(message) {
    toast.textContent = message;
    toast.hidden = false;
    announce(message);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, 2300);
  }

  function copyWithSelection() {
    const previous = document.activeElement;
    const field = document.createElement("textarea");
    field.readOnly = true;
    field.className = "sr-only";
    field.value = launchLink;
    document.body.append(field);
    try {
      field.focus({ preventScroll: true });
      field.select();
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      field.remove();
      previous?.focus({ preventScroll: true });
    }
  }

  async function share() {
    if (navigator.share) {
      const description = document.querySelector('meta[name="description"]');
      try {
        await navigator.share({
          title: document.title,
          text: description?.content,
          url: launchLink,
        });
        return;
      } catch (error) {
        if (error.name === "AbortError") return;
      }
    }
    let copied = true;
    try {
      await navigator.clipboard.writeText(launchLink);
    } catch {
      copied = copyWithSelection();
    }
    notify(
      copied
        ? "Launch link copied"
        : `Copy unavailable · ${new URL(launchLink).host}`,
    );
  }

  function startAction() {
    if (scene === "loading" && !start.hidden) {
      if (!soundChosen) chooseSound(true);
      audio.play("confirm");
      showTitle();
      return true;
    }
    if (scene !== "cover") return false;

    chooseSound(true);
    audio.play("confirm");
    playScene("studio");
    return true;
  }

  function retryPlayback() {
    if (!clips[scene] || !interrupted) return false;
    if (film.error || film.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
      nextFilmTime = film.currentTime || nextFilmTime;
      film.load();
    }
    resumePlayback();
    return true;
  }

  const actions = {
    start: startAction,
    sound: () => {
      chooseSound(!sound);
      return true;
    },
    retry: retryPlayback,
    share: () => {
      share();
      return true;
    },
    shareX: () => {
      byId("x-share-link").click();
      return true;
    },
    followX: () => {
      byId("x-follow-link").click();
      return true;
    },
  };

  function action(name) {
    if (portrait || !Object.hasOwn(actions, name)) return false;
    if (footer.hidden && ["share", "shareX", "followX"].includes(name))
      return false;
    return actions[name]();
  }

  function updateFilm() {
    const time = film.currentTime;
    syncOpeningCorner(time);
    if (scene !== "prologue" || time < revealAt) return;

    showScene("presents", time);
    syncVolume();
    film.setAttribute("aria-label", clips.presents.label);
    if (!revealed) {
      revealed = true;
      onReveal();
    }
  }

  function waitForMedia() {
    if (!clips[scene] || film.paused || portrait) return;
    clearTimeout(stalledTimer);
    const revision = filmRevision;
    const at = film.currentTime;
    stalledTimer = setTimeout(() => {
      if (
        revision !== filmRevision ||
        film.paused ||
        film.currentTime > at + 0.05
      )
        return;
      // Leave native playback pending at the lowest quality so it can resume.
      if (!media.fallBack(clips[scene].media, film.getAttribute("src"))) return;
      playScene(scene, at);
    }, 6500);
  }

  function bind() {
    frame.addEventListener("click", (event) => {
      if (!event.target.closest("button, a")) action("retry");
    });
    film.addEventListener("loadedmetadata", () => {
      if (nextFilmTime > 0) film.currentTime = nextFilmTime;
    });
    film.addEventListener("playing", () => {
      clearTimeout(stalledTimer);
      if (interrupted) {
        interrupted = false;
        renderTransport();
      }
      if (scene === "prologue") touchPad.hidden = false;
    });
    film.addEventListener("waiting", waitForMedia);
    film.addEventListener("timeupdate", updateFilm);
    film.addEventListener("ended", () => {
      if (!film.ended) return;
      if (scene === "studio") onSetup();
      if (scene === "prologue" || scene === "presents") {
        playScene("end");
        announce("Ending video.");
      }
    });
    film.addEventListener("error", () => {
      if (!film.error || !clips[scene]) return;
      if (media.fallBack(clips[scene].media, film.getAttribute("src"))) {
        playScene(scene, film.currentTime || nextFilmTime);
        return;
      }
      interrupted = true;
      renderTransport();
    });
    for (const event of ["loadeddata", "timeupdate", "seeked"]) {
      art.addEventListener(event, paintLoadingArt);
    }
    art.addEventListener("playing", () => {
      if (scene !== "loading" || portrait || reducedMotion.matches) {
        art.pause();
        return;
      }
      const target = Math.min(
        (performance.now() - loadingStartedAt) / 1000,
        art.duration - 1 / 30,
      );
      if (Number.isFinite(target) && Math.abs(art.currentTime - target) > 0.5)
        art.currentTime = target;
    });
    art.addEventListener("error", () => {
      if (scene !== "loading" || !art.error) return;
      if (media.fallBack("downloading", art.getAttribute("src")))
        playLoadingArt();
      else setArtHidden(true);
    });
    title.addEventListener("progress", () => {
      if (
        scene === "cover" &&
        !film.hasAttribute("src") &&
        title.buffered.length &&
        title.duration > 0 &&
        title.buffered.end(title.buffered.length - 1) >= title.duration - 0.1
      ) {
        warmStudio();
      }
    });
    title.addEventListener("ended", () => finishTitle());
    title.addEventListener("playing", () => clearTimeout(titleBufferTimer));
    title.addEventListener("waiting", () => {
      clearTimeout(titleBufferTimer);
      titleBufferTimer = setTimeout(recoverTitle, 4800);
    });
    title.addEventListener("error", () => {
      if (title.error) recoverTitle();
    });
    reducedMotion.addEventListener("change", () => {
      playLoadingArt();
      if (reducedMotion.matches) finishTitle(true);
    });
  }

  return {
    beginLoading,
    showScene,
    action,
    opening: () => playScene("prologue"),
    warmOpening,
    bind,
    setPortrait,
    syncVolume,
    get scene() {
      return scene;
    },
    get sound() {
      return sound;
    },
    get soundMayStart() {
      return sound || !soundChosen;
    },
    get interrupted() {
      return interrupted;
    },
  };
}
