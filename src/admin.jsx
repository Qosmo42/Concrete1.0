import React, { useState, useEffect } from "react";
import {
  Users,
  Eye,
  Ticket,
  LayoutDashboard,
  Folder,
  Plus,
  Copy,
  Download,
  Trash2,
  Pencil,
  Globe,
  CheckCircle2,
  KeyRound,
  LockKeyhole,
  LogOut,
  X,
  BarChart3,
  Search,
  Save,
  UserRound,
  ShieldCheck,
  ImagePlus,
} from "lucide-react";
import { api, alias, copy, address, saveFile, isStatic, navigate } from "./client";
import { Tile, icons, Spinner, Badge, types, Dialog } from "./ui";
const labels = [
  "فيديو",
  "QR",
  "صورة",
  "كتابة",
  "كتاب",
  "برمجة",
  "موقع",
  "تصميم",
  "سرعة",
  "إحصائيات",
  "مونتاج",
  "طبقات",
];
const emptyLesson = () => ({ title: "", body: "", url: "" });
const blank = () => ({
  title: "",
  summary: "",
  slug: "",
  kind: "course",
  target: "",
  cover: "",
  icon: "book",
  subdomain: true,
  paid: false,
  hidden: false,
  price: "",
  lessons: [emptyLesson()],
});
const date = (t) =>
  new Date(t).toLocaleString("ar-EG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export default function Admin({ notify, catalog, relock, identity }) {
  const [data, set] = useState(),
    [tab, at] = useState("stats"),
    [edit, editing] = useState(null),
    [problem, error] = useState(""),
    [processing, busy] = useState(false),
    [batch, show] = useState(null);
  function issue(e) {
    if (e.status === 403 || e.status === 401) {
      editing(null);
      relock();
    } else {
      error(e.message);
      notify(e.message);
    }
  }
  async function reload() {
    set(await api("admin/data"));
  }
  useEffect(() => {
    reload().catch(issue);
    const interval = setInterval(() => reload().catch(issue), 60000);
    return () => clearInterval(interval);
  }, []);
  async function act(job) {
    if (processing) return;
    busy(true);
    error("");
    try {
      await job();
      await Promise.all([reload(), catalog()]);
    } catch (e) {
      issue(e);
    } finally {
      busy(false);
    }
  }
  async function remove(i) {
    if (
      confirm(
        "حذف «" + i.title + "» وكل الأكواد والتفعيلات المرتبطة به نهائيًا؟",
      )
    )
      await act(async () => {
        await api("admin/delete", { id: i.id });
        notify("تم الحذف");
      });
  }
  async function lock() {
    await api("logout", {});
    await identity();
    navigate("/");
  }
  if (!data)
    return problem ? (
      <div className="empty">
        {problem}
        <button onClick={() => reload().catch(issue)}>حاول تاني</button>
      </div>
    ) : (
      <Spinner />
    );
  const { items, totals, days, top, codes } = data;
  const chart = Array.from({ length: 14 }, (_, i) => {
    const day = new Date(Date.now() - (13 - i) * 86400000)
      .toISOString()
      .slice(0, 10);
    return { day, visits: 0, logins: 0, ...days.find((v) => v.day === day) };
  });
  const max = Math.max(1, ...chart.map((d) => Math.max(d.visits, d.logins)));
  return (
    <div className="admin">
      <div className="line">
        <h1>لوحة الإدارة</h1>
        <button className="light" onClick={lock}>
          <LockKeyhole />
          قفل الإدارة
        </button>
      </div>
      {isStatic && (
        <div className="staticNotice" role="status">
          أنت على نسخة <strong>GitHub Pages</strong> (حفظ محلي في متصفحك فقط).
          تقدر تضيف وتعدّل الكورسات وصور الغلاف والفيديو وتعاين شكلها فورًا.
          لحفظ البيانات لكل الزوار وعرض أعضاء المنصة وحماية الأكواد فعليًا،
          شغّل المشروع على <strong>Cloudflare Workers + D1</strong>.
        </div>
      )}
      <div className="adminNav">
        {[
          ["stats", "نظرة عامة", LayoutDashboard],
          ["content", "المحتوى", Folder],
          ["codes", "الأكواد", Ticket],
          ["people", "الأعضاء", Users],
        ].map(([id, name, Icon]) => (
          <button
            className={id === tab ? "btn" : "light"}
            key={id}
            onClick={() => {
              error("");
              at(id);
            }}
          >
            <Icon />
            {name}
          </button>
        ))}
      </div>
      {tab === "stats" && (
        <>
          <div className="metrics">
            {[
              ["إجمالي الزيارات", totals.visits, Eye],
              ["زيارات اليوم", totals.today || 0, BarChart3],
              ["الحسابات المسجلة", totals.members, Users],
              ["مرات فتح المحتوى", totals.opens, Folder],
              ["التفعيلات السارية", totals.activations, Ticket],
            ].map(([label, v, Icon]) => (
              <div key={label}>
                <Icon />
                <b>{v}</b>
                {label}
              </div>
            ))}
          </div>
          <div className="chartGrid">
            <div className="box">
              <h3>آخر 14 يوم</h3>
              <p className="legend">
                <i />
                زيارات <i />
                مرات تسجيل الدخول
              </p>
              <div className="bars" dir="ltr">
                {chart.map((d) => (
                  <div
                    key={d.day}
                    title={
                      d.day +
                      " · زيارات " +
                      d.visits +
                      " · تسجيل دخول " +
                      d.logins
                    }
                  >
                    <i
                      style={{
                        height: Math.max(1, (d.visits / max) * 150) + "px",
                      }}
                    />
                    <i
                      style={{
                        height: Math.max(1, (d.logins / max) * 150) + "px",
                      }}
                    />
                    <small>{Number(d.day.slice(-2))}</small>
                  </div>
                ))}
              </div>
            </div>
            <div className="box">
              <h3>الأكثر استخدامًا</h3>
              {top.length ? (
                top.map((v, i) => (
                  <div key={i} className="line rank">
                    <span>{v.title}</span>
                    <b>{v.n}</b>
                  </div>
                ))
              ) : (
                <p>لسه مفيش استخدام مسجل.</p>
              )}
            </div>
          </div>
          <small>
            الزيارة بتتحسب مرة خلال 30 دقيقة في التبويب. الإحصائيات تقريبية
            وبالتوقيت العالمي. آخر ظهور بيتحدّث عند فتح المنصة بحساب مسجّل.
          </small>
        </>
      )}
      {tab === "content" && (
        <div className="box">
          <div className="line">
            <h2>إدارة المحتوى</h2>
            <button
              className="btn"
              onClick={() => {
                error("");
                editing(blank());
              }}
            >
              <Plus />
              إضافة محتوى
            </button>
          </div>
          {items.map((i) => (
            <div key={i.id} className="entry">
              <Tile icon={i.icon} />
              <div className="grow">
                <strong>{i.title}</strong>
                <small>
                  {types[i.kind]} {i.hidden ? " · مخفي" : ""}{" "}
                  {i.builtin ? "· مدمج" : ""}
                </small>
                {i.subdomain === 1 && <small dir="ltr">{alias(i)}</small>}
              </div>
              <Badge item={i} />
              <div className="actions">
                <button
                  className="icononly"
                  title="نسخ رابط الصفحة"
                  onClick={() => copy(address(i), notify)}
                >
                  <Copy />
                </button>
                {!!i.subdomain && (
                  <button
                    className="icononly"
                    title="نسخ الدومين الفرعي"
                    onClick={() => copy(alias(i), notify)}
                  >
                    <Globe />
                  </button>
                )}
                {!i.builtin && (
                  <>
                    <button
                      className="icononly"
                      title="تعديل"
                      onClick={() => {
                        error("");
                        editing({
                          ...i,
                          lessons: i.lessons.length
                            ? i.lessons
                            : [emptyLesson()],
                        });
                      }}
                    >
                      <Pencil />
                    </button>
                    <button
                      className="icononly red"
                      title="حذف"
                      disabled={processing}
                      onClick={() => remove(i)}
                    >
                      <Trash2 />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {tab === "people" && <Members issue={issue} />}
      {tab === "codes" && (
        <>
          <div className="box">
            <h2>إنشاء أكواد تفعيل</h2>
            {items.some((i) => i.paid) ? (
              <form
                className="actions generate"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget),
                    item = data.get("item");
                  act(async () => {
                    const result = await api("admin/generate", {
                      item,
                      count: +data.get("count"),
                    });
                    show({
                      title: items.find((i) => i.id === item).title,
                      codes: result.codes,
                    });
                  });
                }}
              >
                <label className="grow">
                  المحتوى المدفوع
                  <select name="item" required>
                    {items
                      .filter((i) => i.paid)
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.title}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  العدد
                  <input
                    name="count"
                    type="number"
                    min="1"
                    max="50"
                    defaultValue="10"
                    required
                  />
                </label>
                <button className="btn" disabled={processing}>
                  <KeyRound />
                  إنشاء الأكواد
                </button>
              </form>
            ) : (
              <p>أضف محتوى مدفوع الأول.</p>
            )}
            <small>
              كل كود لحساب واحد ومحتوى محدد. بعد استلام الدفع خارج المنصة ابعت
              الكود للمشتري.
            </small>
          </div>
          <div className="box">
            <h2>آخر الأكواد</h2>
            <div className="tableClip">
              <table>
                <thead>
                  <tr>
                    <th>آخر الرموز</th>
                    <th>المحتوى</th>
                    <th>الحالة</th>
                    <th>المستخدم</th>
                    <th>التاريخ</th>
                    <th>الإجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {codes.map((c) => (
                    <tr key={c.ref}>
                      <td dir="ltr">…{c.hint}</td>
                      <td>{items.find((i) => i.id === c.item)?.title}</td>
                      <td>
                        {c.revoked ? "ملغي" : c.claimed ? "مستخدم" : "متاح"}
                      </td>
                      <td>{c.email || "—"}</td>
                      <td>{date(c.claimed || c.created)}</td>
                      <td>
                        {!c.revoked && (
                          <button
                            className="red"
                            disabled={processing}
                            onClick={() => {
                              if (
                                confirm("إلغاء الكود وسحب أي وصول مرتبط بيه؟")
                              )
                                act(() => api("admin/revoke", { ref: c.ref }));
                            }}
                          >
                            إلغاء
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!codes.length && <p>مافيش أكواد لسه.</p>}
            <small>يُعرض آخر 500 كود.</small>
          </div>
        </>
      )}
      {edit && (
        <Editor
          initial={edit}
          busy={processing}
          error={problem}
          close={() => editing(null)}
          save={(value) =>
            act(async () => {
              await api("admin/save", value);
              editing(null);
              notify("تم حفظ المحتوى");
            })
          }
        />
      )}
      {batch && (
        <Dialog
          title={"أكواد " + batch.title}
          close={() => {
            if (confirm("حفظت الأكواد؟ مش هتقدر تعرضها بالكامل تاني."))
              show(null);
          }}
        >
          <p>احتفظ بالأكواد دلوقتي. بتظهر كاملة المرة دي بس.</p>
          <textarea
            rows={8}
            readOnly
            dir="ltr"
            value={batch.codes.join("\n")}
          />
          <div className="actions">
            <button
              className="btn"
              onClick={() =>
                saveFile(
                  new Blob(
                    ["\uFEFF", batch.title, "\r\n", batch.codes.join("\r\n")],
                    { type: "text/plain" },
                  ),
                  "Kimo-codes.txt",
                )
              }
            >
              <Download />
              تحميل الأكواد
            </button>
            <button
              className="light"
              onClick={() => copy(batch.codes.join("\n"), notify)}
            >
              <Copy />
              نسخ الكل
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
function Members({ issue }) {
  const [page, setPage] = useState(0),
    [query, search] = useState(""),
    [data, set] = useState(null);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(
      () =>
        api("admin/members?q=" + encodeURIComponent(query) + "&page=" + page)
          .then((r) => {
            if (live) set(r);
          })
          .catch(issue),
      200,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [page, query]);
  return (
    <div className="box">
      <h2>الأعضاء المسجلون</h2>
      <input
        className="memberSearch"
        type="search"
        placeholder="ابحث بالاسم أو الإيميل"
        value={query}
        onChange={(e) => {
          search(e.target.value);
          setPage(0);
        }}
      />
      {data ? (
        <>
          <div className="tableClip">
            <table>
              <thead>
                <tr>
                  <th>الاسم</th>
                  <th>البريد</th>
                  <th>تاريخ التسجيل</th>
                  <th>آخر ظهور</th>
                  <th>التفعيلات</th>
                </tr>
              </thead>
              <tbody>
                {data.list.map((u, i) => (
                  <tr key={i}>
                    <td>{u.name}</td>
                    <td dir="ltr">{u.email}</td>
                    <td>{date(u.joined)}</td>
                    <td>{date(u.seen)}</td>
                    <td>{u.n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="line">
            <button
              className="light"
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              السابق
            </button>
            <small>{data.total} حساب</small>
            <button
              className="light"
              disabled={(page + 1) * 50 >= data.total}
              onClick={() => setPage(page + 1)}
            >
              التالي
            </button>
          </div>
        </>
      ) : (
        <Spinner />
      )}
    </div>
  );
}
async function compressCover(file) {
  const bitmap = await createImageBitmap(file);
  const maxWidth = 960;
  const scale = Math.min(1, maxWidth / bitmap.width);
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const webp = canvas.toDataURL("image/webp", 0.78);
  return webp.startsWith("data:image/webp")
    ? webp
    : canvas.toDataURL("image/jpeg", 0.78);
}
function Editor({ initial, error, close, busy, save }) {
  const [v, change] = useState(initial);
  const patch = (o) => change((old) => ({ ...old, ...o }));
  function lesson(i, o) {
    patch({ lessons: v.lessons.map((l, n) => (i === n ? { ...l, ...o } : l)) });
  }
  async function pickCover(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      patch({ cover: await compressCover(file) });
    } catch {}
  }
  return (
    <Dialog title={v.id ? "تعديل المحتوى" : "إضافة محتوى"} wide close={close}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          save(v);
        }}
      >
        <div className="pair">
          <label>
            النوع
            <select
              disabled={!!v.id}
              value={v.kind}
              onChange={(e) =>
                patch({
                  kind: e.target.value,
                  icon: { tool: "bolt", course: "book", site: "globe" }[
                    e.target.value
                  ],
                })
              }
            >
              {Object.entries(types).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            الاسم
            <input
              required
              value={v.title}
              minLength={2}
              maxLength={75}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
        </div>
        <label>
          وصف مختصر
          <textarea
            required
            rows={2}
            minLength={5}
            maxLength={220}
            value={v.summary}
            onChange={(e) => patch({ summary: e.target.value })}
          />
        </label>
        <div className="form">
          <label>
            صورة الغلاف / الخلفية (اختياري)
            <input
              type={isStatic ? "text" : "url"}
              dir="ltr"
              placeholder="https://example.com/cover.jpg"
              value={v.cover || ""}
              onChange={(e) => patch({ cover: e.target.value })}
            />
          </label>
          <div className="actions coverTools">
            {isStatic && (
              <label className="light fileBtn">
                <ImagePlus />
                رفع صورة من الجهاز
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={pickCover}
                />
              </label>
            )}
            {v.cover && (
              <button
                type="button"
                className="red"
                onClick={() => patch({ cover: "" })}
              >
                إزالة الصورة
              </button>
            )}
          </div>
          {v.cover && (
            <div className="coverPreview">
              <img src={v.cover} alt="معاينة صورة الغلاف" />
            </div>
          )}
          <small>
            {isStatic
              ? "تقدر تحط رابط صورة HTTPS أو ترفع صورة من جهازك مباشرة للمعاينة."
              : "أضف رابط صورة HTTPS (بمقاس 16:9 يطلع أفضل شكل على البطاقة وصفحة الكورس)."}
          </small>
        </div>
        <label>
          اسم الرابط بالإنجليزية
          <input
            dir="ltr"
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            required
            minLength={2}
            maxLength={48}
            placeholder="my-tool"
            value={v.slug}
            onChange={(e) =>
              patch({ slug: e.target.value.toLowerCase().trim() })
            }
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={!!v.subdomain}
            onChange={(e) => patch({ subdomain: e.target.checked })}
          />
          تفعيل رابط فرعي على الدومين
        </label>
        {!!v.subdomain && (
          <small>
            بعد ربط DNS، هيوجّه <bdi>{alias(v)}</bdi> لصفحة المحتوى.
          </small>
        )}
        <div className="iconpick">
          {Object.keys(icons).map((icon, i) => (
            <button
              type="button"
              aria-pressed={icon === v.icon}
              key={icon}
              title={labels[i]}
              onClick={() => patch({ icon })}
            >
              <Tile icon={icon} />
            </button>
          ))}
        </div>
        {v.kind === "course" ? (
          <>
            <h3>الدروس</h3>
            {v.lessons.map((l, i) => (
              <div className="lessonedit form" key={i}>
                <div className="line">
                  <strong>درس {i + 1}</strong>
                  <button
                    className="red"
                    type="button"
                    disabled={v.lessons.length === 1}
                    onClick={() =>
                      patch({ lessons: v.lessons.filter((_, k) => k !== i) })
                    }
                  >
                    حذف الدرس
                  </button>
                </div>
                <input
                  placeholder="عنوان الدرس"
                  value={l.title}
                  required
                  maxLength={120}
                  onChange={(e) => lesson(i, { title: e.target.value })}
                />
                <textarea
                  placeholder="محتوى الدرس"
                  value={l.body}
                  required={!l.url}
                  maxLength={8000}
                  onChange={(e) => lesson(i, { body: e.target.value })}
                />
                <input
                  type="url"
                  dir="ltr"
                  placeholder="https://… رابط فيديو (YouTube / Vimeo / MP4) أو رابط الدرس"
                  value={l.url || ""}
                  onChange={(e) => lesson(i, { url: e.target.value })}
                />
              </div>
            ))}
            <button
              type="button"
              className="light"
              disabled={v.lessons.length >= 40}
              onClick={() => patch({ lessons: [...v.lessons, emptyLesson()] })}
            >
              <Plus />
              إضافة درس
            </button>
            {v.id && (
              <small>تعديل الدروس بيصفّر تقدّم الأعضاء في الكورس.</small>
            )}
          </>
        ) : (
          <label>
            رابط الوجهة
            <input
              type="url"
              dir="ltr"
              placeholder="https://example.com"
              value={v.target}
              required
              onChange={(e) => patch({ target: e.target.value })}
            />
          </label>
        )}
        <div className="pair">
          <label>
            الوصول
            <select
              value={v.paid ? "paid" : "free"}
              onChange={(e) => patch({ paid: e.target.value === "paid" })}
            >
              <option value="free">مجاني</option>
              <option value="paid">مدفوع بكود</option>
            </select>
          </label>
          {!!v.paid && (
            <label>
              السعر بالجنيه (اختياري)
              <input
                type="number"
                min="0"
                max="1000000"
                value={v.price}
                onChange={(e) => patch({ price: e.target.value })}
              />
            </label>
          )}
        </div>
        {!!v.paid && (
          <small>
            الكود يحمي عرض المحتوى في المنصة. أي رابط خارجي يحتاج حماية منفصلة
            عند مزوّد الموقع لو مطلوب منع مشاركته.
          </small>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={!!v.hidden}
            onChange={(e) => patch({ hidden: e.target.checked })}
          />
          إخفاء المحتوى عن الجمهور
        </label>
        {error && <span role="alert">{error}</span>}
        <button className="btn" disabled={busy}>
          <Save />
          حفظ المحتوى
        </button>
      </form>
    </Dialog>
  );
}
