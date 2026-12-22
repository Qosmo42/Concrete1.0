import { zipClips } from "./zip.js";
import {
  analyze,
  openInput,
  strip,
  paint,
  dimensions,
  clamp,
  partsFor,
  lengthOf,
  formatFor,
  encode,
} from "./video-tools.js";
const $ = (s) => document.getElementById(s),
  all = (s) => [...document.querySelectorAll(s)];
const icon = (k) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
  (paths[k] || "") +
  "</svg>";
all("[data-i]").forEach((el) => (el.innerHTML = icon(el.dataset.i)));
const v = $("video"),
  canvas = $("screenCanvas"),
  dlg = $("dialog"),
  body = $("dialogBody");
let src = null,
  serial = 0,
  duration = 30,
  levels = null,
  analysis = "",
  silent = false,
  range = [[0, 30]],
  part = 0,
  start = 0,
  end = 30,
  parts = [[0, 30]],
  url = "",
  mode = 30,
  isDemo = true,
  ready = false,
  sliding = "",
  timeId,
  controller,
  downloadUrl;
const colors = ["#c0f854", "#ffffff", "#ffd33f", "#ff9172", "#bf9bff"];
const defaults = () => ({
  aspect: "9:16",
  fit: "cover",
  offset: 50,
  caption: isDemo ? "خليك دايمًا\nسابق بخطوة" : "",
  style: "highlight",
  color: colors[0],
  font: 9,
  y: 69,
  logo: null,
  size: 18,
  opacity: 0,
  pos: "tr",
});
let p = defaults();
let toastTimer;
function toast(s) {
  clearTimeout(toastTimer);
  $("toast").textContent = s;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => ($("toast").hidden = true), 4300);
}
function clock(n, precise = false) {
  n = Math.round(Math.max(0, n) * 10);
  const sec = Math.floor(n / 10),
    min = Math.floor(sec / 60),
    pad = (i) => String(i).padStart(2, "0");
  return (
    (min >= 60 ? pad(Math.floor(min / 60)) + ":" : "") +
    pad(min % 60) +
    ":" +
    pad(sec % 60) +
    (precise ? "." + (n % 10) : "")
  );
}
function draw() {
  if (ready && v.readyState >= 2) paint(canvas, v, p);
}
function tick() {
  $("cursor").style.left =
    clamp((v.currentTime / duration) * 100, 0, 100) + "%";
  $("now").textContent = clock(v.currentTime);
  if (!v.paused && !v.seeking) {
    const slot = parts.find((e) => v.currentTime < e[1] - 0.002);
    if (!slot || v.currentTime >= end - 0.01) {
      v.pause();
      v.currentTime = end;
    } else if (v.currentTime < slot[0] - 0.006) v.currentTime = slot[0];
  }
  draw();
  if (!v.paused) timeId = requestAnimationFrame(tick);
}
v.onplaying = () => {
  cancelAnimationFrame(timeId);
  tick();
};
v.onplay = () => {
  $("play").innerHTML = icon("pause");
  $("play").ariaLabel = "إيقاف مؤقت";
};
v.onpause = () => {
  cancelAnimationFrame(timeId);
  $("play").innerHTML = icon("play");
  $("play").ariaLabel = "تشغيل";
  draw();
};
v.onseeked = () => {
  if (v.paused) tick();
};
v.onloadeddata = draw;
function seek(t) {
  v.pause();
  if (ready) v.currentTime = clamp(t, 0, duration);
  tick();
}
function toggle() {
  if (!ready) return;
  if (!v.paused) return v.pause();
  if (v.currentTime < parts[0][0] || v.currentTime >= parts.at(-1)[1] - 0.05)
    v.currentTime = parts[0][0];
  v.play().catch(() => toast("تعذّر تشغيل الفيديو."));
}
canvas.onclick = $("play").onclick = toggle;
$("back").onclick = () => seek(start);
$("next").onclick = () => seek(Math.max(start, end - 0.04));
$("mute").onclick = () => {
  v.muted = !v.muted;
  $("mute").innerHTML = icon(v.muted ? "volume-x" : "volume-2");
};
$("speed").onclick = () => {
  const speeds = [1, 1.25, 1.5, 2, 0.5];
  v.playbackRate = speeds[(speeds.indexOf(v.playbackRate) + 1) % speeds.length];
  $("speed").textContent = v.playbackRate + "×";
};
function large() {
  const on = document.body.classList.toggle("large");
  $("expand").innerHTML = icon(on ? "minimize-2" : "maximize-2");
  $("expand").title = $("expand").ariaLabel = on
    ? "تصغير المعاينة"
    : "تكبير المعاينة";
}
$("expand").onclick = large;
document.addEventListener("keydown", (e) => {
  if (
    dlg.open ||
    ["TEXTAREA", "INPUT", "SELECT", "BUTTON"].includes(e.target.tagName)
  )
    return;
  if (e.code === "Space") {
    e.preventDefault();
    toggle();
  }
  if (e.key === "Escape" && document.body.classList.contains("large")) large();
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    seek(v.currentTime + (e.key === "ArrowLeft" ? -1 : 1));
  }
});
function select(group, data, val) {
  all("#" + group + " button").forEach((b) => {
    const on = b.dataset[data] == val;
    b.classList.toggle("sel", on);
    b.setAttribute("aria-pressed", on);
  });
}
function refresh() {
  $("range").style.left = (start / duration) * 100 + "%";
  $("range").style.right = ((duration - end) / duration) * 100 + "%";
  $("start").value = clock(start, true);
  $("end").value = clock(end, true);
  $("start").readOnly = $("end").readOnly = !ready;
  parts = silent
    ? partsFor(start, end, levels, +$("pause").value, +$("sensitivity").value)
    : [[start, end]];
  let head = start;
  $("cuts").replaceChildren();
  for (const [a, b] of [...parts, [end, end]]) {
    if (a > head + 0.01) {
      const mark = document.createElement("span");
      mark.style.left = (100 * head) / duration + "%";
      mark.style.width = (100 * (a - head)) / duration + "%";
      $("cuts").append(mark);
    }
    head = b;
  }
  const seconds = lengthOf(parts),
    removed = end - start - seconds;
  $("resultTime").textContent = clock(
    seconds,
    Math.abs(seconds - Math.round(seconds)) > 0.05,
  );
  $("detected").textContent =
    analysis ||
    (silent
      ? removed > 0.05
        ? "تم استبعاد " + removed.toFixed(1) + " ثانية من المقطع."
        : "مفيش سكوت كفاية بالإعدادات دي."
      : "تخطّي فترات الصمت تلقائيًا في الفيديو.");
  $("smart").setAttribute("aria-checked", silent);
  $("smart").disabled = !!analysis && !levels;
  $("pager").hidden = range.length < 2;
  $("prevPart").disabled = part === 0;
  $("nextPart").disabled = part >= range.length - 1;
  select("durations", "sec", mode);
}
function split(sec, i = 0) {
  mode = sec;
  range = [];
  if (sec === 0) range.push([start, end]);
  else
    for (let a = 0; a < duration - 0.001; a += sec)
      range.push([a, Math.min(a + sec, duration)]);
  $("part").replaceChildren(
    ...range.map((_, i) => new Option(i + 1 + " من " + range.length, i)),
  );
  switchPart(i);
}
function switchPart(i) {
  part = i;
  $("part").value = i;
  [start, end] = range[part];
  refresh();
  seek(start);
}
$("part").onchange = () => switchPart(+$("part").value);
$("prevPart").onclick = () => switchPart(part - 1);
$("nextPart").onclick = () => switchPart(part + 1);
all("#durations button").forEach(
  (b) =>
    (b.onclick = () => {
      if (ready) {
        split(+b.dataset.sec);
        if (!mode) $("start").select();
      }
    }),
);
$("smart").onclick = () => {
  silent = !silent;
  refresh();
  seek(start);
};
function trim(left, t) {
  if (!ready || !Number.isFinite(t)) return refresh();
  const min = Math.min(0.25, duration);
  if (left) start = clamp(t, 0, end - min);
  else end = clamp(t, start + min, duration);
  part = 0;
  mode = 0;
  range = [[start, end]];
  refresh();
  seek(left ? start : Math.max(start, end - 0.04));
}
for (const id of ["start", "end"]) {
  $(id).onchange = () => {
    const input = $(id)
      .value.trim()
      .replace(/,/, ".")
      .replace(/[٠-٩]/g, (n) => String(n.charCodeAt(0) - 1632));
    if (!/^([0-9]+:){0,2}[0-9]+([.][0-9]+)?$/.test(input)) {
      toast("اكتب الوقت بالشكل 00:05.0");
      refresh();
      return;
    }
    trim(
      id === "start",
      input.split(":").reduce((t, x) => t * 60 + Number(x), 0),
    );
  };
  $(id).onkeydown = (e) => {
    if (e.key === "Enter") $(id).blur();
  };
}
const track = $("track");
function move(e) {
  if (!sliding || !ready) return;
  const box = track.getBoundingClientRect(),
    t = ((e.clientX - box.left) / box.width) * duration;
  if (sliding === "cursor") {
    if (mode && (t < start || t >= end))
      switchPart(clamp(Math.floor(t / mode), 0, range.length - 1));
    seek(t);
  } else trim(sliding === "in", t);
}
track.onpointerdown = (e) => {
  if (!ready) return;
  sliding = ["in", "out"].includes(e.target.id) ? e.target.id : "cursor";
  track.setPointerCapture(e.pointerId);
  move(e);
};
track.onpointermove = move;
track.onpointerup = track.onpointercancel = () => (sliding = "");
for (const id of ["in", "out"])
  $(id).onkeydown = (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      trim(
        id === "in",
        (id === "in" ? start : end) + (e.key === "ArrowLeft" ? -0.1 : 0.1),
      );
    }
  };
function waveform() {
  const wave = $("wave"),
    ctx = wave.getContext("2d");
  wave.width = wave.clientWidth * 2 || 1400;
  wave.height = 60;
  ctx.fillStyle = "#b192ff";
  const n = Math.ceil(wave.width / 6),
    step = (levels?.length || 1) / n;
  for (let i = 0; i < n; i++) {
    let max = 0;
    if (levels)
      for (let x = Math.floor(i * step); x < (i + 1) * step; x++)
        max = Math.max(max, levels[x] || 0);
    const h = Math.min(56, Math.max(2, Math.sqrt(max) * 205));
    ctx.fillRect(i * 6, 30 - h / 2, 3, h);
  }
  const count = Math.max(
    2,
    Math.floor(track.clientWidth / (duration > 3600 ? 108 : 70)),
  );
  $("ruler").replaceChildren(
    ...Array.from({ length: count + 1 }, (_, i) => {
      const s = document.createElement("span");
      s.textContent = clock((duration * i) / count);
      return s;
    }),
  );
}
new ResizeObserver(waveform).observe(track);
function setPane(key) {
  all("nav button").forEach((el) => {
    el.classList.toggle("active", el.dataset.pane === key);
    $(el.dataset.pane).hidden = el.dataset.pane !== key;
  });
  document.querySelector(".settings").scrollTop = 0;
}
all("nav button").forEach(
  (el) => (el.onclick = () => setPane(el.dataset.pane)),
);
$("colors").innerHTML = colors
  .map(
    (c, i) =>
      '<button aria-label="' +
      ["ليموني", "أبيض", "أصفر", "مرجاني", "بنفسجي"][i] +
      '" data-color="' +
      c +
      '" style="background:' +
      c +
      ";color:" +
      c +
      '"></button>',
  )
  .join("");
function settings() {
  for (const [id, data, key] of [
    ["style", "style", "style"],
    ["fit", "fit", "fit"],
    ["ratios", "r", "aspect"],
    ["colors", "color", "color"],
    ["placement", "pos", "pos"],
  ]) {
    select(id, data, p[key]);
    all("#" + id + " button").forEach(
      (b) =>
        (b.onclick = () => {
          p[key] = b.dataset[data];
          settings();
          draw();
        }),
    );
  }
  const [w, h] = dimensions(p.aspect, 720);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  $("aspect").textContent = p.aspect;
  $("offsets").hidden = p.fit === "blur";
  $("logoOptions").hidden = !p.logo;
  $("caption").value = p.caption;
  for (const [id, key, out] of [
    ["size", "size", "sizeOut"],
    ["opacity", "opacity", "opacityOut"],
    ["offset", "offset", "offsetOut"],
    ["font", "font", "fontOut"],
    ["textY", "y", "yOut"],
    ["pause", null, "pauseOut"],
    ["sensitivity", null, "db"],
  ]) {
    const el = $(id);
    if (key) el.value = p[key];
    const update = () => {
      el.style.setProperty(
        "--pct",
        ((el.value - el.min) / (el.max - el.min)) * 100 + "%",
      );
      $(out).textContent =
        el.value + (key ? "%" : id === "pause" ? " ث" : " dB");
    };
    update();
    el.oninput = () => {
      update();
      if (key) {
        p[key] = +el.value;
        draw();
      } else if (levels) {
        silent = true;
        refresh();
      }
    };
  }
}
$("caption").oninput = (e) => {
  p.caption = e.target.value.split("\n").slice(0, 2).join("\n");
  e.target.value = p.caption;
  draw();
};
$("removeTitle").onclick = () => {
  $("caption").value = p.caption = "";
  draw();
};
$("pickLogo").onclick = () => $("imageFile").click();
$("imageFile").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  e.target.value = "";
  if (!["image/png", "image/webp", "image/jpeg"].includes(f.type))
    return toast("اختار صورة PNG أو JPG أو WebP");
  try {
    const img = await createImageBitmap(f);
    p.logo?.close();
    p.logo = img;
    settings();
    draw();
  } catch {
    toast("تعذّر فتح الصورة");
  }
};
$("removeLogo").onclick = () => {
  p.logo?.close();
  p.logo = null;
  settings();
  draw();
};
function reset() {
  p.logo?.close();
  p = defaults();
  $("pause").value = 0.6;
  $("sensitivity").value = -38;
  silent = false;
  settings();
  setPane("cut");
  split(30);
  draw();
}
$("reset").onclick = () => {
  if (ready) {
    reset();
    toast("تمت إعادة ضبط المقطع");
  }
};
window.addEventListener("dragover", (e) => {
  e.preventDefault();
  if (!dlg.open) $("drag").hidden = false;
});
window.addEventListener("dragleave", (e) => {
  if (!e.relatedTarget) $("drag").hidden = true;
});
window.addEventListener("drop", (e) => {
  e.preventDefault();
  $("drag").hidden = true;
  if (!dlg.open && e.dataTransfer.files[0]) load(e.dataTransfer.files[0]);
});
$("upload").onclick = () => $("file").click();
$("file").onchange = (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (f) load(f);
};
async function load(file) {
  const id = ++serial;
  ready = false;
  v.pause();
  $("wait").hidden = false;
  $("export").disabled = true;
  levels = null;
  $("wait").innerHTML = icon("loader-circle") + "جارٍ التحضير";
  src?.input.dispose();
  src = null;
  if (url) URL.revokeObjectURL(url);
  try {
    if (!file) {
      const res = await fetch("./demo.mp4");
      if (!res.ok) throw Error();
      file = await res.blob();
      if (id !== serial) return;
    }
    isDemo = !file.name;
    url = URL.createObjectURL(file);
    v.src = url;
    await new Promise((ok, fail) => {
      v.onloadedmetadata = ok;
      v.onerror = fail;
      v.load();
    });
    if (!Number.isFinite(v.duration) || v.duration < 0.1) throw Error();
    if (id !== serial) return;
    duration = v.duration;
    analysis = "جارٍ تحليل الصوت…";
    $("name").textContent = file.name || "فيديو تجريبي";
    $("total").textContent = clock(duration);
    ready = true;
    $("wait").hidden = true;
    $("thumbs").width = 800;
    reset();
    waveform();
    if (isDemo) seek(10.2);
    try {
      const data = await openInput(file);
      if (id !== serial) {
        data.input.dispose();
        return;
      }
      src = data;
      $("export").disabled = false;
      strip(src, duration, $("thumbs")).catch(() => {});
      const values = await analyze(src, duration, (n) => {
        if (id === serial) {
          analysis = "تحليل الصوت " + n + "%";
          refresh();
        }
      });
      if (id !== serial) return;
      levels = values;
      analysis = levels ? "" : "الفيديو مفيهوش صوت مسموع.";
      waveform();
      refresh();
    } catch (err) {
      if (id !== serial) return;
      analysis = err.message || "تعذّر تحليل الصوت.";
      refresh();
      if (!src) toast("للتصدير، افتح الموقع في إصدار حديث من Chrome أو Edge.");
    }
  } catch {
    if (id !== serial) return;
    $("wait").textContent = "تعذر فتح الفيديو. اختار ملف MP4 أو WebM آخر.";
    $("wait").hidden = false;
  }
}
function modal(title, html) {
  v.pause();
  $("dialogTitle").textContent = title;
  body.innerHTML = html;
  $("close").hidden = false;
  if (!dlg.open) dlg.showModal();
}
$("close").onclick = () => dlg.close();
dlg.onclick = (e) => {
  if (e.target === dlg && !controller) dlg.close();
};
dlg.oncancel = (e) => {
  if (controller) e.preventDefault();
};
dlg.onclose = () => {
  if (downloadUrl) {
    URL.revokeObjectURL(downloadUrl);
    downloadUrl = null;
  }
};
$("help").onclick = () =>
  modal(
    "استخدام Kimo Clips",
    '<p>١. ارفع فيديو من جهازك أو اسحبه للمحرر. الملف بيتعالج محليًا في متصفحك.</p><p>٢. اختار مدة الريل وتنقّل بين المقاطع. اسحب طرفي التحديد الأخضر للقص اليدوي. المقاطع المخططة هي فترات السكوت المستبعدة.</p><p>٣. اختار المقاس وأضف عنوانك وشعارك. زر الصوت والسرعة للمعاينة فقط.</p><p>٤. صدّر المقطع الحالي أو اختار تنزيل كل المقاطع في ملف ZIP. يفضل متصفح Chrome حديث. التعديلات بتتمسح لما تقفل الصفحة.</p><p>تصوير <a class="source" target="_blank" rel="noopener" href="https://www.pexels.com/video/man-riding-a-skateboard-5103258/">cottonbro studio على Pexels</a>. أضفنا مؤثرات صوتية للتجربة.</p>',
  );
$("export").onclick = () => {
  if (!ready || !src) return;
  v.pause();
  let quality = 720;
  modal(
    "تصدير المقطع",
    "<p>المقطع " +
      (part + 1) +
      " من " +
      range.length +
      " · " +
      clock(lengthOf(parts), true) +
      ' · بدون علامة مائية</p><div class="group" id="qualities"><button data-q="480">480p</button><button data-q="720" class="sel">720p</button><button data-q="1080">1080p</button></div><p id="formatInfo"></p>' +
      (range.length > 1
        ? '<label class="batch"><input id="batch" type="checkbox"> تنزيل كل المقاطع معًا (' +
          range.length +
          ") في ZIP</label>"
        : "") +
      '<button id="run" class="primary" disabled>' +
      icon("download") +
      "ابدأ التصدير</button>",
  );
  let format,
    token = 0;
  async function check() {
    const count = ++token;
    select("qualities", "q", quality);
    $("run").disabled = true;
    const [w, h] = dimensions(p.aspect, quality);
    try {
      const f = await formatFor(src, w, h);
      if (count !== token || !$("run")) return;
      format = f;
      $("formatInfo").textContent =
        f.ext.toUpperCase() + " · " + w + " × " + h + " · 25 fps";
      $("run").disabled = false;
    } catch (e) {
      if ($("formatInfo")) $("formatInfo").textContent = e.message;
    }
  }
  all("#qualities button").forEach(
    (b) =>
      (b.onclick = () => {
        quality = +b.dataset.q;
        check();
      }),
  );
  check();
  $("run").onclick = async () => {
    const batch = $("batch")?.checked;
    const ticket = new AbortController();
    controller = ticket;
    modal(
      "جارٍ تجهيز المقطع",
      '<p id="percent">0%</p><progress max="1" value="0" id="progress"></progress><p>سيب الصفحة مفتوحة لحد ما التصدير يخلص.</p><button class="outlined" id="abort">إلغاء</button>',
    );
    $("close").hidden = true;
    $("abort").onclick = () => {
      ticket.abort();
      $("abort").disabled = true;
    };
    try {
      const jobs = batch ? range : [[start, end]];
      const archive = batch ? zipClips() : null;
      let file;
      for (let j = 0; j < jobs.length; j++) {
        const [a, b] = jobs[j];
        const selected = silent
          ? partsFor(a, b, levels, +$("pause").value, +$("sensitivity").value)
          : [[a, b]];
        file = await encode(
          src,
          selected,
          p,
          quality,
          format,
          (n) => {
            const fraction = (j + n) / jobs.length;
            $("percent").textContent =
              (batch
                ? "المقطع " + (j + 1) + " من " + jobs.length + " · "
                : "") +
              Math.round(fraction * 100) +
              "%";
            $("progress").value = fraction;
          },
          ticket.signal,
        );
        if (batch)
          await archive.add(
            file,
            "Kimo-Clip-" + String(j + 1).padStart(3, "0") + "." + format.ext,
          );
      }
      if (batch) file = archive.finish();
      if (ticket.signal.aborted) {
        dlg.close();
        return;
      }
      downloadUrl = URL.createObjectURL(file);
      if (batch) {
        modal(
          "الريلز جاهزة",
          "<p>" +
            jobs.length +
            " مقاطع · " +
            (file.size / 1048576).toFixed(1) +
            ' MB</p><a href="' +
            downloadUrl +
            '" download="Kimo-Clips.zip">' +
            icon("download") +
            "حفظ ملف ZIP</a>",
        );
        return;
      }
      modal(
        "المقطع جاهز",
        "<p>" +
          format.ext.toUpperCase() +
          " · " +
          (file.size / 1048576).toFixed(1) +
          ' MB · بدون علامة مائية</p><video controls playsinline style="width:100%;max-height:42vh;background:#111;border-radius:10px" src="' +
          downloadUrl +
          '"></video><a href="' +
          downloadUrl +
          '" download="Kimo-Clip-' +
          (part + 1) +
          "." +
          format.ext +
          '">' +
          icon("download") +
          "حفظ الفيديو على الجهاز</a>",
      );
    } catch (e) {
      if (ticket.signal.aborted) dlg.close();
      else {
        console.error(e);
        modal(
          "تعذّر التصدير",
          "<p>جرّب مقطع أقصر أو دقة أقل في Chrome أو Edge. الفيديو الأصلي على جهازك لم يتغيّر.</p>",
        );
      }
    } finally {
      controller = null;
    }
  };
};
settings();
load();
document.fonts.ready.then(draw);
