import React, { useState, useRef, useEffect, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import {
  Search,
  SlidersHorizontal,
  Bookmark,
  LogOut,
  Settings,
  Menu,
  X,
  GraduationCap,
  LayoutGrid,
  Globe,
  ShieldCheck,
  BookOpen,
  Copy,
  LockKeyhole,
  Check,
  Play,
  Ticket,
  House,
  Clapperboard,
  ChevronDown,
  UserRound,
  KeyRound,
  ExternalLink,
  BookMarked,
  CheckCircle2,
  Sparkles,
} from "lucide-react";
import {
  api,
  auth,
  watch,
  signIn,
  leave,
  authMessage,
  copy,
  alias,
  address,
  homeDomain,
  isStatic,
  asset,
  getRoute,
  linkTo,
  navigate,
} from "./client";
import { Spinner, Tile, Badge, Card, types, Dialog, GoogleMark } from "./ui";
import "./styles.css";
const Local = lazy(() => import("./tools"));
const Admin = lazy(() => import("./admin"));
const links = [
  ["/", "الرئيسية", House],
  ["/tools", "الأدوات", LayoutGrid],
  ["/courses", "الكورسات", GraduationCap],
  ["/sites", "المواقع", Globe],
  ["/library", "مكتبتي", Bookmark],
];
const pages = { "/tools": "tool", "/courses": "course", "/sites": "site" };
function remember() {
  try {
    return JSON.parse(localStorage.getItem("kt_saved") || "[]");
  } catch {
    return [];
  }
}
function Logo() {
  return (
    <a className="brand" href={linkTo("/")} dir="ltr">
      <img src={asset("assets/k.svg")} alt="" />
      <b>
        Kimo<span>Technology</span>
      </b>
    </a>
  );
}
function App() {
  const [route, setRoute] = useState(getRoute);
  const [me, profile] = useState(null),
    [checked, ready] = useState(false),
    [message, say] = useState(""),
    [open, setOpen] = useState(""),
    [err, warn] = useState("");
  const [items, load] = useState(null),
    [failure, fail] = useState(false),
    [saved, keep] = useState(remember),
    [waiting, busy] = useState(false);
  const timer = useRef();
  function notify(s) {
    say(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => say(""), 4300);
  }
  function toggle(id) {
    const next = saved.includes(id)
      ? saved.filter((x) => x !== id)
      : [...saved, id];
    keep(next);
    try {
      localStorage.setItem("kt_saved", JSON.stringify(next));
      notify(
        next.includes(id) ? "اتحفظ في مكتبتك على الجهاز" : "اتشال من مكتبتك",
      );
    } catch {
      notify("التغييرات متاحة في الصفحة دي بس.");
    }
  }
  async function catalog() {
    try {
      load((await api("catalog", null, true)).items);
      fail(false);
    } catch {
      fail(true);
    }
  }
  async function identity(login = false) {
    if (!auth?.currentUser) {
      profile(null);
      return;
    }
    const uid = auth.currentUser.uid;
    const info = await api("me", { login });
    if (uid === auth.currentUser?.uid) {
      profile(info);
      return info;
    }
  }
  useEffect(() => {
    catalog();
    if (!isStatic) {
      try {
        const last = Number(sessionStorage.getItem("kt_visit") || 0);
        if (Date.now() - last >= 1800000) api("visit", {}, true).catch(() => {});
        sessionStorage.setItem("kt_visit", Date.now());
      } catch {}
    }
    const onHash = () => {
      setRoute(getRoute());
      setOpen("");
      window.scrollTo(0, 0);
    };
    if (isStatic) window.addEventListener("hashchange", onHash);
    const stop = watch(async (u) => {
      try {
        await identity();
      } catch (e) {
        notify(e.message);
      } finally {
        ready(true);
      }
    });
    return () => {
      stop();
      if (isStatic) window.removeEventListener("hashchange", onHash);
    };
  }, []);
  function modal(next) {
    warn("");
    setOpen(next);
  }
  async function login() {
    busy(true);
    warn("");
    try {
      await signIn();
      const info = await identity(true);
      modal(info?.canManage && !info.admin ? "pin" : "");
      notify("تم تسجيل الدخول");
    } catch (e) {
      warn(authMessage(e));
    } finally {
      busy(false);
    }
  }
  async function logout() {
    try {
      await leave();
    } catch {}
    profile(null);
    modal("");
    navigate("/");
  }
  async function unlock(e) {
    e.preventDefault();
    busy(true);
    warn("");
    try {
      const pin = new FormData(e.currentTarget).get("pin");
      await api("admin/unlock", { pin });
      await identity();
      if (route !== "/admin") navigate("/admin");
      else modal("");
    } catch (e) {
      warn(e.message);
    } finally {
      busy(false);
    }
  }
  const shared = {
    items,
    me,
    saved,
    toggle,
    notify,
    identity,
    modal,
    checked,
    catalog,
  };
  const known = links.find(([href]) => href === route);
  return (
    <>
      <header>
        <div className="wrap nav">
          <Logo />
          <nav className={open === "menu" ? "show" : ""}>
            {links.map(([href, text, Icon]) => (
              <a
                key={href}
                className={route === href ? "current" : ""}
                href={linkTo(href)}
              >
                <Icon />
                {text}
              </a>
            ))}
          </nav>
          <div className="account">
            {me ? (
              <button className="light login" onClick={() => modal("profile")}>
                <UserRound />
                {me.name.split(" ")[0]}
                <ChevronDown />
              </button>
            ) : (
              <button className="btn login" onClick={() => modal("login")}>
                <UserRound />
                تسجيل الدخول
              </button>
            )}
            <button
              className="icononly mobile"
              aria-label="قائمة التنقل"
              onClick={() => modal(open === "menu" ? "" : "menu")}
            >
              {open === "menu" ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <Suspense fallback={<Spinner />}>
          {route === "/admin" ? (
            !checked ? (
              <Spinner />
            ) : me?.admin ? (
              <Admin
                {...shared}
                relock={() => {
                  if (isStatic) {
                    navigate("/");
                  } else {
                    profile({ ...me, admin: false });
                    modal("pin");
                  }
                }}
              />
            ) : (
              <div className="empty">
                <ShieldCheck />
                <h2>لوحة الإدارة</h2>
                {!me ? (
                  <button className="btn" onClick={() => modal("login")}>
                    دخول المسؤول
                  </button>
                ) : me.canManage ? (
                  <button className="btn" onClick={() => modal("pin")}>
                    أدخل رمز الإدارة
                  </button>
                ) : (
                  <p>الحساب ده مش مسؤول في المنصة.</p>
                )}
              </div>
            )
          ) : route.startsWith("/p/") ? (
            <Detail {...shared} key={route.slice(3)} slug={route.slice(3)} />
          ) : known ? (
            <Browse {...shared} route={route} failure={failure} />
          ) : (
            <div className="empty">
              <h1>الصفحة غير موجودة</h1>
              <a className="btn" href={linkTo("/")}>
                الرئيسية
              </a>
            </div>
          )}
        </Suspense>
      </main>
      <footer>
        <div className="wrap line">
          <Logo />
          <span>© {new Date().getFullYear()} Kimo Technology</span>
          <button onClick={() => modal("privacy")}>الخصوصية</button>
        </div>
      </footer>
      {open === "login" && (
        <Dialog title="أهلًا بيك في كيمو" close={() => modal("")}>
          <p>
            سجّل بحساب Google لتفعيل الأكواد ومتابعة تقدّمك في الكورسات. الأدوات
            المجانية متاحة من غير تسجيل.
          </p>
          <button className="light google" disabled={waiting} onClick={login}>
            <GoogleMark />
            {waiting ? "جارٍ تسجيل الدخول…" : "المتابعة باستخدام Google"}
          </button>
          <small>
            لما تسجّل، بنحفظ اسمك وبريدك الإلكتروني ووقت الدخول علشان ندير
            عضويتك.{" "}
            <button className="link" onClick={() => modal("privacy")}>
              الخصوصية
            </button>
          </small>
          {err && <p role="alert">{err}</p>}
        </Dialog>
      )}
      {open === "profile" && me && (
        <Dialog title="حسابي" close={() => modal("")}>
          <h3>{me.name}</h3>
          <p dir="ltr" className="email">
            {me.email}
          </p>
          <div className="form">
            <a href={linkTo("/library")} className="light">
              <BookMarked />
              مكتبتي
            </a>
            {me.canManage && (
              <button
                className="btn"
                onClick={() => (me.admin ? navigate("/admin") : modal("pin"))}
              >
                <Settings />
                لوحة الإدارة
              </button>
            )}
            <button className="light" onClick={logout}>
              <LogOut />
              تسجيل الخروج
            </button>
          </div>
        </Dialog>
      )}
      {open === "pin" && (
        <Dialog title="دخول الإدارة" close={() => modal("")}>
          <p>أدخل رمز إدارة المنصة. جلسة الإدارة مدتها 30 دقيقة.</p>
          <form className="form" onSubmit={unlock}>
            <input
              autoFocus
              name="pin"
              type="password"
              aria-label="رمز الإدارة"
              placeholder="رمز الإدارة"
              required
              autoComplete="off"
              maxLength={256}
            />
            {err && <div role="alert">{err}</div>}
            <button className="btn" disabled={waiting}>
              <ShieldCheck />
              فتح لوحة الإدارة
            </button>
          </form>
        </Dialog>
      )}
      {open === "privacy" && (
        <Dialog title="خصوصيتك" close={() => modal("")}>
          <p>
            المونتاج وضغط الصور وإنشاء الرموز ومعالجة النصوص بيتموا داخل
            المتصفح. المكتبة المحفوظة وتقدّم الدروس في النسخة الثابتة بيستخدموا
            التخزين المحلي (localStorage) على جهازك.
          </p>
          {isStatic ? (
            <p>
              تسجيل الدخول بحساب Google بيتم مباشرة عبر Firebase Auth، ومفيش
              كلمة سر بتتخزن في الموقع. في النسخة الثابتة دي المكتبة وتقدّم
              الدروس بيتحفظوا محليًا داخل متصفحك (localStorage) بدون خادم إضافي.
            </p>
          ) : (
            <>
              <p>
                عند تسجيل الدخول، Firebase بيتحقق من حساب Google. بنسجل معرّف
                الحساب والاسم والبريد وتاريخ الانضمام وآخر ظهور وتفعيل الأكواد
                وتقدّم الدروس على خادم المنصة. مسؤول المنصة يقدر يراجع بيانات
                العضوية. ما بنطلبش كلمة سر Google في الموقع.
              </p>
              <p>
                الروابط الخارجية بتفتح مواقع ليها سياسات خصوصية خاصة بيها. تسجيل
                الخروج بينهي جلستك، ومش بيمسح عضويتك.
              </p>
            </>
          )}
        </Dialog>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </>
  );
}
function normalize(s) {
  return s
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/[\u064b-\u065f]/g, "")
    .trim();
}
function Browse({ route, items, me, saved, toggle, failure, catalog }) {
  const home = route === "/",
    library = route === "/library",
    kind = pages[route];
  const [query, setQuery] = useState(""),
    [filter, choose] = useState("all");
  const term = normalize(query);
  const granted = (i) => isStatic || me?.grants.includes(i.id) || me?.admin;
  const filtered = (items || []).filter(
    (i) =>
      (!kind || i.kind === kind) &&
      (!library || saved.includes(i.id) || me?.grants.includes(i.id)) &&
      (filter === "all" || Boolean(i.paid) === (filter === "paid")) &&
      normalize(
        [
          i.title,
          i.summary,
          i.slug,
          types[i.kind],
          i.slug === "clips" ? "مونتاج فيديو مقاطع ريلز كيمو" : "",
        ].join(" "),
      ).includes(term),
  );
  const search = (
    <form
      className="search"
      onSubmit={(e) => {
        e.preventDefault();
        document
          .getElementById("results")
          .scrollIntoView({ behavior: "smooth" });
      }}
    >
      <Search />
      <input
        aria-label="بحث"
        autoComplete="off"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="ابحث عن أداة أو كورس أو موقع…"
      />
      <button className="btn">بحث</button>
    </form>
  );
  const filters = (
    <div className="filters">
      {[
        ["all", "الكل"],
        ["free", "مجاني"],
        ["paid", "مدفوع"],
      ].map(([v, t]) => (
        <button key={v} aria-pressed={v === filter} onClick={() => choose(v)}>
          {t}
        </button>
      ))}
    </div>
  );
  const list = (arr) => (
    <div className="cards">
      {arr.map((i) => (
        <Card
          key={i.id}
          item={i}
          unlocked={granted(i)}
          saved={saved.includes(i.id)}
          toggle={toggle}
        />
      ))}
    </div>
  );
  return (
    <>
      {home ? (
        <section className="hero">
          <div className="heroText">
            <div className="kicker">
              <Sparkles />
              منصة كيمو تكنولوجي
            </div>
            <h1>
              أدوات وكورسات
              <br />
              <em>في مكان واحد</em>
            </h1>
            <p>عدّل فيديوهاتك وصورك، واتعلّم مهارة جديدة بالعربي.</p>
            {search}
          </div>
          <img
            className="heroArt"
            src={asset("assets/hero.png")}
            alt=""
            fetchPriority="high"
          />
        </section>
      ) : (
        <div className="pageHead">
          <div>
            <h1>{links.find((x) => x[0] === route)[1]}</h1>
            <p>
              {library
                ? "المحتوى المحفوظ على الجهاز والمحتوى اللي فعّلته بحسابك."
                : kind === "tool"
                  ? "اختار الأداة اللي محتاجها وابدأ على طول."
                  : kind === "course"
                    ? "دروس عملية تقدر ترجع لها وتتابع تقدّمك."
                    : "مواقع مختارة من إدارة المنصة."}
            </p>
          </div>
          {search}
        </div>
      )}
      <div id="results">
        {failure ? (
          <div className="empty">
            تعذّر تحميل المحتوى.
            <button className="light" onClick={catalog}>
              حاول تاني
            </button>
          </div>
        ) : !items ? (
          <Spinner />
        ) : home && !term ? (
          <>
            {[
              ["tool", "الأدوات", LayoutGrid, "/tools"],
              ["course", "الكورسات", GraduationCap, "/courses"],
              ["site", "المواقع", Globe, "/sites"],
            ].map(([k, title, Icon, href]) => {
              const entries = filtered.filter((i) => i.kind === k);
              return entries.length ? (
                <section className="listing" key={k}>
                  <div className="line sectionTitle">
                    <h2>
                      <Icon />
                      {title}
                    </h2>
                    <a href={linkTo(href)}>عرض الكل</a>
                  </div>
                  {list(entries.slice(0, 4))}
                </section>
              ) : null;
            })}
          </>
        ) : (
          <>
            <div className="line sectionTitle">
              <h2>
                {term ? "نتائج البحث" : "كل المحتوى"}{" "}
                <span className="count">{filtered.length}</span>
              </h2>
              {filters}
            </div>
            {filtered.length ? (
              list(filtered)
            ) : (
              <div className="empty">
                <Search />
                <h3>
                  {library
                    ? "مفيش عناصر هنا لسه"
                    : !term && kind === "site"
                      ? "مفيش مواقع منشورة حاليًا"
                      : "مفيش نتائج مطابقة"}
                </h3>
                {library ? (
                  <a className="light" href={linkTo("/tools")}>
                    استكشف الأدوات
                  </a>
                ) : (
                  <button
                    className="light"
                    onClick={() => {
                      setQuery("");
                      choose("all");
                    }}
                  >
                    مسح الفلاتر
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
function lessonVideo(raw) {
  if (!raw) return null;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  if (host === "youtu.be") {
    const id = u.pathname.slice(1).split("/")[0];
    if (/^[a-zA-Z0-9_-]{11}$/.test(id))
      return { kind: "iframe", src: "https://www.youtube-nocookie.com/embed/" + id };
  }
  if (host === "youtube.com" || host === "m.youtube.com") {
    const v =
      u.searchParams.get("v") ||
      u.pathname.match(/^\/(?:embed|shorts)\/([a-zA-Z0-9_-]{11})/)?.[1];
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v))
      return { kind: "iframe", src: "https://www.youtube-nocookie.com/embed/" + v };
  }
  if (host === "vimeo.com") {
    const id = u.pathname.match(/^\/(\d+)/)?.[1];
    if (id) return { kind: "iframe", src: "https://player.vimeo.com/video/" + id };
  }
  if (host === "player.vimeo.com") {
    const id = u.pathname.match(/^\/video\/(\d+)/)?.[1];
    if (id) return { kind: "iframe", src: "https://player.vimeo.com/video/" + id };
  }
  if (/\.(mp4|webm|ogg)(\?|#|$)/i.test(u.pathname + u.search)) {
    return { kind: "video", src: u.href };
  }
  return null;
}
function Detail({ slug, me, saved, toggle, checked, notify, modal, identity }) {
  const [item, set] = useState(null),
    [error, say] = useState(""),
    [code, write] = useState(""),
    [busy, wait] = useState(false),
    [lesson, select] = useState(0);
  const last = useRef("");
  async function load() {
    const i = await api("item?slug=" + encodeURIComponent(slug));
    set(i);
    if (!i.locked && last.current !== i.id) {
      last.current = i.id;
      if (!isStatic) api("view", { id: i.id }).catch(() => {});
      if (i.slug === "clips") location.replace(asset("clips/"));
    }
  }
  useEffect(() => {
    if (checked) load().catch((e) => say(e.message));
  }, [checked, me?.email, me?.admin]);
  async function redeem(e) {
    e.preventDefault();
    wait(true);
    say("");
    try {
      await api("redeem", { item: item.id, code });
      await identity();
      await load();
      notify("تم تفعيل المحتوى على حسابك");
    } catch (e) {
      say(e.message);
    } finally {
      wait(false);
    }
  }
  async function mark() {
    if (!isStatic && !me) return modal("login");
    const done = !item.progress.includes(lesson);
    wait(true);
    try {
      await api("progress", { id: item.id, idx: lesson, done });
      set({
        ...item,
        progress: done
          ? [...item.progress, lesson]
          : item.progress.filter((i) => i !== lesson),
      });
    } catch (e) {
      notify(e.message);
    } finally {
      wait(false);
    }
  }
  if (!item)
    return error ? (
      <div className="empty">
        {error}
        <a className="light" href={linkTo("/")}>
          الرئيسية
        </a>
      </div>
    ) : (
      <Spinner />
    );
  const l = item.lessons?.[lesson],
    finished = item.progress?.includes(lesson),
    video = lessonVideo(l?.url);
  return (
    <div className="detail">
      <div className="crumb">
        <a href={linkTo("/")}>الرئيسية</a> / {types[item.kind]}
      </div>
      {item.cover && (
        <div className="detailCover">
          <img src={item.cover} alt="" />
        </div>
      )}
      <div className="line detailHeading">
        <Tile icon={item.icon} />
        <div>
          <h1>{item.title}</h1>
          <p>{item.summary}</p>
        </div>
        <Badge item={item} open={!item.locked} />
      </div>
      <div className="actions detailactions">
        <button className="light" onClick={() => toggle(item.id)}>
          <Bookmark />
          {saved.includes(item.id) ? "إزالة من مكتبتي" : "حفظ في مكتبتي"}
        </button>
        <button className="light" onClick={() => copy(address(item), notify)}>
          <Copy />
          نسخ الرابط
        </button>
        {!isStatic && !!item.subdomain && location.hostname === homeDomain && (
          <button className="light" onClick={() => copy(alias(item), notify)}>
            <Globe />
            نسخ الرابط الفرعي
          </button>
        )}
      </div>
      {item.locked ? (
        <div className="box pay">
          <LockKeyhole />
          <h2>المحتوى ده بكود تفعيل</h2>
          <p>
            اطلب كود {item.title} من مسؤول المنصة. كل كود بيفعّل المحتوى لحساب
            واحد.
          </p>
          {me ? (
            <form className="form" onSubmit={redeem}>
              <input
                value={code}
                onChange={(e) => write(e.target.value)}
                required
                aria-label="كود التفعيل"
                dir="ltr"
                autoComplete="off"
                maxLength="45"
                placeholder="KT-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
              />
              <button className="btn" disabled={busy}>
                <Ticket />
                تفعيل المحتوى
              </button>
            </form>
          ) : (
            <button className="btn" onClick={() => modal("login")}>
              سجّل الدخول للتفعيل
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      ) : item.builtin ? (
        item.slug === "clips" ? (
          <a className="btn" href={asset("clips/")}>
            افتح Kimo Clips
          </a>
        ) : (
          <Local slug={slug} notify={notify} />
        )
      ) : item.kind === "course" ? (
        <div className="lessons">
          <aside className="box">
            <h3>دروس الكورس</h3>
            <progress value={item.progress.length} max={item.lessons.length} />
            <small>
              أكملت {item.progress.length} من {item.lessons.length}
            </small>
            {item.lessons.map((x, i) => (
              <button
                className={i === lesson ? "chosen" : ""}
                key={i}
                onClick={() => select(i)}
              >
                {item.progress.includes(i) ? (
                  <CheckCircle2 />
                ) : (
                  <span>{i + 1}</span>
                )}
                {x.title}
              </button>
            ))}
          </aside>
          <article className="box lesson">
            <h2>{l.title}</h2>
            {video && (
              <div className="videoFrame">
                {video.kind === "video" ? (
                  <video src={video.src} controls playsInline preload="metadata" />
                ) : (
                  <iframe
                    src={video.src}
                    title={l.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    loading="lazy"
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                )}
              </div>
            )}
            <p>{l.body}</p>
            {l.url && (
              <a className="link" href={l.url} target="_blank" rel="noreferrer">
                <ExternalLink />
                {video ? "فتح الفيديو في نافذة جديدة" : "فتح رابط الدرس"}
              </a>
            )}
            <div className="actions">
              <button className="light" onClick={mark} disabled={busy}>
                <Check />
                {finished ? "إلغاء إكمال الدرس" : "تحديد كمكتمل"}
              </button>
              {lesson + 1 < item.lessons.length && (
                <button className="btn" onClick={() => select(lesson + 1)}>
                  الدرس التالي
                </button>
              )}
            </div>
          </article>
        </div>
      ) : (
        <div className="box pay">
          <Globe />
          <h2>{item.title}</h2>
          <p>هتنتقل إلى {new URL(item.target).hostname}</p>
          <a
            className="btn"
            href={item.target}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink />
            افتح {item.kind === "site" ? "الموقع" : "الأداة"}
          </a>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
