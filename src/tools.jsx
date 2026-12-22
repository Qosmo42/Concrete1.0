import React, { useEffect, useRef, useState } from "react";
import {
  Download,
  ImagePlus,
  Copy,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { copy } from "./client";
export default function Local({ slug, notify }) {
  return (
    <div className="toolbody">
      {slug === "qr" ? (
        <QR />
      ) : slug === "images" ? (
        <Images notify={notify} />
      ) : (
        <Words notify={notify} />
      )}
      <small className="safe">
        <ShieldCheck />
        المعالجة بتتم في متصفحك. ملفاتك ونصوصك بتفضل على جهازك.
      </small>
    </div>
  );
}
function QR() {
  const [value, change] = useState("https://kimotechnology.net"),
    [color, choose] = useState("#21183b"),
    [size, resize] = useState(1024),
    [img, set] = useState(""),
    [error, say] = useState("");
  useEffect(() => {
    let live = true;
    set("");
    say("");
    if (value.trim())
      import("qrcode")
        .then((m) =>
          m.default.toDataURL(value.trim(), {
            width: size,
            margin: 4,
            errorCorrectionLevel: "M",
            color: { dark: color, light: "#ffffff" },
          }),
        )
        .then((s) => {
          if (live) set(s);
        })
        .catch(() => {
          if (live) say("المحتوى أطول من سعة الرمز. جرّب نص أقصر.");
        });
    return () => {
      live = false;
    };
  }, [value, size, color]);
  return (
    <div className="toolcols">
      <div className="form">
        <label>
          اكتب رابط أو نص
          <textarea
            rows="4"
            dir="auto"
            maxLength={1900}
            value={value}
            onChange={(e) => change(e.target.value)}
          />
        </label>
        <div className="pair">
          <label>
            لون الرمز
            <input
              type="color"
              value={color}
              onChange={(e) => choose(e.target.value)}
            />
          </label>
          <label>
            حجم الصورة
            <select value={size} onChange={(e) => resize(+e.target.value)}>
              {[512, 1024, 2048].map((s) => (
                <option key={s} value={s}>
                  {s} px
                </option>
              ))}
            </select>
          </label>
        </div>
        <small>اختار لون غامق وجرّب مسح الرمز بالكاميرا قبل الطباعة.</small>
        {img && (
          <a className="btn" href={img} download="Kimo-QR.png">
            <Download />
            تنزيل PNG
          </a>
        )}
      </div>
      <div className="imagearea">
        {img ? (
          <img alt="معاينة الرمز" src={img} />
        ) : (
          error || "أدخل نصًا للمعاينة"
        )}
      </div>
    </div>
  );
}
const bytes = (n) =>
  n >= 1048576
    ? (n / 1048576).toFixed(2) + " MB"
    : (n / 1024).toFixed(1) + " KB";
function Images({ notify }) {
  const [img, put] = useState(null),
    [max, setMax] = useState(1600),
    [quality, tune] = useState(82),
    [kind, type] = useState("webp"),
    [out, set] = useState(null);
  const input = useRef();
  useEffect(() => () => img?.source.close(), [img]);
  async function pick(e) {
    const f = e.target.files[0];
    if (!f) return;
    e.target.value = "";
    try {
      const source = await createImageBitmap(f);
      put({ source, file: f });
      setMax(Math.min(1600, source.width));
    } catch {
      notify("اختار صورة صالحة بصيغة PNG أو JPG أو WebP.");
    }
  }
  useEffect(() => {
    if (!img) return;
    let live = true,
      url;
    set(null);
    const id = setTimeout(() => {
      const canvas = document.createElement("canvas"),
        { width: w, height: h } = img.source;
      const scale = Math.min(Math.max(1, max) / w, 4096 / Math.max(w, h), 1);
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext("2d");
      if (kind === "jpeg") {
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img.source, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (!live || !blob) return;
          url = URL.createObjectURL(blob);
          set({
            url,
            bytes: blob.size,
            width: canvas.width,
            height: canvas.height,
            ext: blob.type.split("/")[1],
          });
        },
        "image/" + kind,
        quality / 100,
      );
    }, 140);
    return () => {
      live = false;
      clearTimeout(id);
      if (url) URL.revokeObjectURL(url);
    };
  }, [img, max, quality, kind]);
  return (
    <div className="toolcols">
      <div className="form">
        <input
          ref={input}
          hidden
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={pick}
        />
        <button className="dashed" onClick={() => input.current.click()}>
          <ImagePlus />
          {img ? "اختيار صورة تانية" : "اختار صورة من الجهاز"}
        </button>
        <div className="pair">
          <label>
            صيغة الحفظ
            <select value={kind} onChange={(e) => type(e.target.value)}>
              <option value="webp">WebP</option>
              <option value="jpeg">JPEG</option>
              <option value="png">PNG</option>
            </select>
          </label>
          <label>
            أقصى عرض بالبكسل
            <input
              type="number"
              min="1"
              max="4096"
              value={max}
              onChange={(e) => setMax(e.target.value)}
            />
          </label>
        </div>
        {kind !== "png" && (
          <label>
            الجودة {quality}%
            <input
              type="range"
              min="10"
              max="100"
              value={quality}
              onChange={(e) => tune(+e.target.value)}
            />
          </label>
        )}
        {out && (
          <>
            <small>
              الحجم الأصلي {bytes(img.file.size)} · الجديد {bytes(out.bytes)} ·{" "}
              <bdi>
                {out.width} × {out.height}
              </bdi>
            </small>
            <a
              className="btn"
              href={out.url}
              download={"kimo-image." + out.ext}
            >
              <Download />
              تنزيل الصورة
            </a>
          </>
        )}
      </div>
      <div className="imagearea">
        {out ? <img src={out.url} alt="النتيجة" /> : "هنا هتظهر المعاينة"}
      </div>
    </div>
  );
}
function Words({ notify }) {
  const [txt, write] = useState(""),
    [prev, undo] = useState(null);
  const n = txt.trim() ? txt.trim().split(/\s+/u).length : 0;
  function edit(s) {
    undo(txt);
    write(s);
  }
  return (
    <div className="form">
      <div className="metrics">
        {[
          [n, "كلمة"],
          [[...txt].length, "حرف"],
          [Math.ceil(n / 190), "دقيقة قراءة"],
        ].map(([num, title]) => (
          <div key={title}>
            <b>{num}</b>
            {title}
          </div>
        ))}
      </div>
      <textarea
        aria-label="النص"
        rows="7"
        placeholder="اكتب أو الصق النص هنا…"
        dir="auto"
        value={txt}
        onChange={(e) => write(e.target.value)}
      />
      <div className="actions">
        <button
          className="btn"
          onClick={() => copy(txt, notify)}
          disabled={!txt}
        >
          <Copy />
          نسخ النص
        </button>
        <button
          className="light"
          onClick={() =>
            edit(
              txt
                .split("\n")
                .map((x) => x.trim().replace(/[ \t]+/g, " "))
                .filter(Boolean)
                .join("\n"),
            )
          }
        >
          تنظيف المسافات
        </button>
        <button
          className="light"
          onClick={() => edit([...new Set(txt.split("\n"))].join("\n"))}
        >
          حذف السطور المكررة
        </button>
        <button
          className="light"
          disabled={prev === null}
          onClick={() => {
            write(prev);
            undo(null);
          }}
        >
          <RotateCcw />
          تراجع
        </button>
      </div>
    </div>
  );
}
