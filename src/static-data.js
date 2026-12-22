// Pure browser catalog & localStorage helpers for static GitHub Pages builds.
// Mirrors the default content from server/catalog.js without server dependencies.
const baseTools = [
  [
    "clips",
    "Kimo Clips",
    "حوّل الفيديو الطويل لريلز، احذف السكوت وضيف عنوانك وشعارك من غير علامة مائية.",
    "video",
  ],
  [
    "images",
    "ضاغط الصور",
    "قلّل حجم الصور وعدّل أبعادها وحوّلها إلى WebP أو JPEG أو PNG.",
    "photo",
  ],
  [
    "qr",
    "صانع QR",
    "حوّل رابط أو نص إلى رمز QR بلون تختاره ونزّله كصورة عالية الجودة.",
    "qr",
  ],
  [
    "words",
    "محرر النصوص",
    "احسب الكلمات ووقت القراءة، ونظّف المسافات والسطور المكررة.",
    "text",
  ],
].map(([slug, title, summary, icon]) => ({
  id: slug,
  slug,
  title,
  summary,
  kind: "tool",
  icon,
  builtin: 1,
  lessons: [],
  paid: 0,
  price: 0,
  subdomain: 1,
  hidden: 0,
  target: "",
  cover: "",
}));

export const defaultStaticItems = [
  ...baseTools,
  {
    id: "first-reel",
    slug: "first-reel",
    title: "اصنع أول ريل بالموبايل",
    summary: "من فكرة بسيطة لملف جاهز للنشر، بتطبيق عملي داخل Kimo Clips.",
    kind: "course",
    icon: "film",
    builtin: 0,
    paid: 0,
    price: 0,
    subdomain: 1,
    hidden: 0,
    target: "",
    cover: "",
    lessons: [
      {
        title: "اختار فكرة قابلة للتصوير",
        body: "اختار نتيجة واحدة يقدر المشاهد يلاحظها. مثلًا لو بتبيع شنطة، ورّيه لابتوب وكشكول وزجاجة مياه داخلها بدل ما تقول إنها واسعة. اكتب سؤال افتتاحي، وحدّد لقطة واحدة تجاوب عليه.\n\nتطبيق عملي\nصوّر لقطة للشنطة وهي فاضية، ولقطة قريبة لكل غرض، ولقطة أخيرة وإنت بتقفلها. سيب ثانية زيادة قبل وبعد كل حركة عشان تسهّل القص.",
      },
      {
        title: "ظبّط الكادر والإضاءة",
        body: "امسح العدسة وثبّت الموبايل بشكل رأسي. خلّي مصدر نور واسع زي الشباك على جنب المنتج، وحط ورقة بيضا على الجانب التاني لو الضل غامق. جرّب لقطة مدتها 5 ثواني وراجع حواف الكادر.\n\nفي Kimo Clips اختار المقاس 9:16. مع الفيديو الأفقي حرّك موضع القص لحد ما المنتج يظهر بالكامل، أو اختار الخلفية الضبابية عشان تحافظ على كل التفاصيل.",
      },
      {
        title: "قصّ الفيديو ونزّل النتيجة",
        body: "افتح Kimo Clips واختار الفيديو من جهازك. اسحب طرفي التحديد لحد أول وآخر حركة. جرّب حذف السكوت واسمع النتيجة، ولو أول كلمة بتتقص قلّل حدّ الصوت باتجاه -50 dB.\n\nاكتب عنوان قصير زي «إيه اللي بيدخل فيها؟» وابعده عن الأطراف. صدّر نسخة 720p وراجعها بصوت ومن غير صوت. لو التفاصيل الصغيرة مهمة، جرّب نسخة 1080p وقارن النتيجتين.",
      },
    ],
  },
];

const ITEMS_KEY = "kt_static_items";
const CODES_KEY = "kt_static_codes";
const PROGRESS_KEY = "kt_progress";

const progressKey = (uid) => (uid ? PROGRESS_KEY + ":" + uid : PROGRESS_KEY);

function readJSON(key, fallback) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "null");
    return raw ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new Error("مساحة التخزين المحلي في المتصفح ممتلئة. جرّب صورة أصغر.");
  }
}

export function getAllStaticItems() {
  const custom = readJSON(ITEMS_KEY, null);
  if (!Array.isArray(custom)) return defaultStaticItems;
  const builtins = defaultStaticItems.filter((x) => x.builtin);
  const nonBuiltins = custom.filter((x) => x && !x.builtin);
  return [...builtins, ...nonBuiltins];
}

function saveCustomItems(items) {
  writeJSON(
    ITEMS_KEY,
    items.filter((x) => !x.builtin),
  );
}

function readCodes() {
  const list = readJSON(CODES_KEY, []);
  return Array.isArray(list) ? list : [];
}

function readProgressMap(uid) {
  const raw = readJSON(progressKey(uid), {});
  return raw && typeof raw === "object" ? raw : {};
}

export function getLocalProgress(id, uid) {
  const list = readProgressMap(uid)[id];
  return Array.isArray(list) ? list : [];
}

export function setLocalProgress(id, idx, done, uid) {
  const all = readProgressMap(uid);
  const current = new Set(Array.isArray(all[id]) ? all[id] : []);
  if (done) current.add(idx);
  else current.delete(idx);
  all[id] = [...current].sort((a, b) => a - b);
  writeJSON(progressKey(uid), all);
  return all[id];
}

export function staticCatalog() {
  return getAllStaticItems()
    .filter((item) => !item.hidden)
    .map(({ lessons, target, ...summary }) => ({
      ...summary,
      lessonCount: Array.isArray(lessons) ? lessons.length : 0,
    }));
}

export function staticItem(slug, uid) {
  const item = getAllStaticItems().find((entry) => entry.slug === slug);
  if (!item) {
    const err = new Error("المحتوى غير موجود.");
    err.status = 404;
    throw err;
  }
  const lessons = Array.isArray(item.lessons) ? item.lessons : [];
  return {
    ...item,
    lessons,
    lessonCount: lessons.length,
    progress: item.kind === "course" ? getLocalProgress(item.id, uid) : [],
    locked: false,
  };
}

function cleanCover(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (s.startsWith("data:image/")) {
    if (!/^data:image\/(png|jpe?g|webp);base64,/i.test(s)) {
      throw new Error("استخدم صورة بصيغة PNG أو JPEG أو WebP.");
    }
    return s;
  }
  let parsed;
  try {
    parsed = new URL(s);
  } catch {}
  if (!parsed || parsed.protocol !== "https:") {
    throw new Error("استخدم رابط صورة HTTPS صحيحًا أو ارفع صورة من جهازك.");
  }
  return parsed.href;
}

export function staticAdminSave(body) {
  const slug = String(body.slug || "")
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length < 2) {
    throw new Error("اسم الرابط غير صالح. استخدم حروف إنجليزية وأرقام وشرطات.");
  }
  const all = getAllStaticItems();
  const id = String(body.id || crypto.randomUUID());
  if (all.some((x) => x.slug === slug && x.id !== id)) {
    throw new Error("اسم الرابط مستخدم بالفعل.");
  }
  const kind = ["tool", "course", "site"].includes(body.kind)
    ? body.kind
    : "course";
  const lessons =
    kind === "course"
      ? (Array.isArray(body.lessons) ? body.lessons : []).map((l) => ({
          title: String(l.title || "").trim(),
          body: String(l.body || "").trim(),
          url: String(l.url || "").trim(),
        }))
      : [];
  const next = {
    id,
    slug,
    kind,
    title: String(body.title || "").trim(),
    summary: String(body.summary || "").trim(),
    icon: String(body.icon || "book"),
    paid: body.paid ? 1 : 0,
    price: body.paid ? Number(body.price || 0) : 0,
    target: kind === "course" ? "" : String(body.target || "").trim(),
    cover: cleanCover(body.cover),
    lessons,
    subdomain: body.subdomain ? 1 : 0,
    hidden: body.hidden ? 1 : 0,
    builtin: 0,
  };
  const updated = body.id
    ? all.map((x) => (x.id === id && !x.builtin ? next : x))
    : [...all, next];
  saveCustomItems(updated);
  return { ok: true, id };
}

export function staticAdminDelete(id) {
  const all = getAllStaticItems().filter(
    (x) => x.builtin || x.id !== String(id),
  );
  saveCustomItems(all);
  writeJSON(
    CODES_KEY,
    readCodes().filter((c) => c.item !== String(id)),
  );
  return { ok: true };
}

export function staticAdminGenerate(itemId, count) {
  const n = Math.max(1, Math.min(50, Number(count) || 1));
  const randomHex = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) =>
      x.toString(16).padStart(2, "0"),
    )
      .join("")
      .toUpperCase();
  const codes = Array.from(
    { length: n },
    () => "KT-" + randomHex().match(/.{4}/g).join("-"),
  );
  const now = Date.now();
  const next = [
    ...codes.map((code) => ({
      ref: crypto.randomUUID(),
      hint: code.slice(-6),
      item: String(itemId),
      created: now,
      claimed: null,
      revoked: 0,
      email: null,
    })),
    ...readCodes(),
  ].slice(0, 500);
  writeJSON(CODES_KEY, next);
  return { codes };
}

export function staticAdminRevoke(ref) {
  writeJSON(
    CODES_KEY,
    readCodes().map((c) =>
      c.ref === String(ref) ? { ...c, revoked: 1 } : c,
    ),
  );
  return { ok: true };
}

export function staticAdminData(currentUser) {
  const items = getAllStaticItems();
  const codes = readCodes();
  const today = new Date().toISOString().slice(0, 10);
  return {
    totals: {
      visits: 0,
      today: 0,
      members: currentUser ? 1 : 0,
      opens: 0,
      activations: codes.filter((c) => c.claimed && !c.revoked).length,
    },
    days: [{ day: today, visits: 0, logins: currentUser ? 1 : 0 }],
    top: [],
    items,
    codes,
  };
}

export function staticAdminMembers(currentUser, query = "") {
  const list = currentUser
    ? [
        {
          name: currentUser.displayName || "Admin",
          email: currentUser.email || "",
          joined: Date.now(),
          seen: Date.now(),
          n: 0,
        },
      ].filter((u) => {
        const q = query.trim().toLowerCase();
        return (
          !q ||
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
        );
      })
    : [];
  return { list, total: list.length };
}
