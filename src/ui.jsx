import React, { useRef, useEffect } from "react";
import {
  Clapperboard,
  QrCode,
  ImageDown,
  Type,
  BookOpen,
  CodeXml,
  Globe,
  Palette,
  Zap,
  ChartNoAxesCombined,
  Film,
  Layers,
  X,
  Ticket,
  LoaderCircle,
  Bookmark,
  BookOpenCheck,
} from "lucide-react";
import { linkTo } from "./client";
export const icons = {
  video: Clapperboard,
  qr: QrCode,
  photo: ImageDown,
  text: Type,
  book: BookOpen,
  code: CodeXml,
  globe: Globe,
  brush: Palette,
  bolt: Zap,
  chart: ChartNoAxesCombined,
  film: Film,
  layers: Layers,
};
export const types = { course: "كورس", site: "موقع", tool: "أداة" };
export function Tile({ icon }) {
  const Icon = icons[icon] || Globe;
  return (
    <span className={"tile tile-" + icon}>
      <Icon />
    </span>
  );
}
export function Badge({ item, open = false }) {
  return item.paid ? (
    <span className={"badge " + (open ? "free" : "premium")}>
      {open ? (
        <>
          <BookOpenCheck />
          مفعّل
        </>
      ) : (
        <>
          <Ticket />
          {item.price ? item.price + " ج.م" : "بكود"}
        </>
      )}
    </span>
  ) : (
    <span className="badge free">مجاني</span>
  );
}
export function Spinner() {
  return (
    <div className="loading" role="status">
      <LoaderCircle /> جارٍ التحميل
    </div>
  );
}
export function Dialog({ close, title, children, wide = false }) {
  const el = useRef();
  useEffect(() => {
    const d = el.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={el}
      className={wide ? "wide" : ""}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === el.current) close();
      }}
    >
      <div className="dialog">
        <div className="line">
          <h2>{title}</h2>
          <button className="icononly" title="إغلاق" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Card({ item, unlocked, saved, toggle }) {
  const isCourse = item.kind === "course";
  return (
    <article
      className={
        "card " +
        (isCourse ? "course-card " : "") +
        (item.cover ? "has-cover" : "")
      }
    >
      {item.cover && (
        <a className="cardCover" href={linkTo("/p/" + item.slug)}>
          <img src={item.cover} alt="" loading="lazy" />
        </a>
      )}
      <div className="line">
        <Tile icon={item.icon} />
        <button
          className={"icononly save " + (saved ? "marked" : "")}
          onClick={() => toggle(item.id)}
          title={saved ? "إزالة من مكتبتي" : "حفظ في مكتبتي"}
          aria-pressed={saved}
        >
          <Bookmark />
        </button>
      </div>
      <h3 dir="auto">
        <a href={linkTo("/p/" + item.slug)}>{item.title}</a>
      </h3>
      <p>{item.summary}</p>
      <div className="cardFoot">
        <Badge item={item} open={unlocked} />
        <span>
          {isCourse ? (
            <>
              <BookOpen />
              {item.lessonCount} دروس
            </>
          ) : item.kind === "site" ? (
            "فتح الموقع"
          ) : (
            "فتح الأداة"
          )}
        </span>
      </div>
    </article>
  );
}
export function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285f4"
        d="M22.7 12.3q0-1.1-.2-2H12v4h6.1c-.3 1.4-1.2 2.5-2.4 3.3v2.8h3.6q3.4-3.1 3.4-8.1Z"
      />
      <path
        fill="#34a853"
        d="M12 23a10.7 10.7 0 0 0 7.3-2.6l-3.6-2.8c-1 .6-2.2 1-3.7 1-3 0-5.4-2-6.4-4.7H2v2.9A11 11 0 0 0 12 23Z"
      />
      <path fill="#fbbc05" d="M5.6 14a7 7 0 0 1 0-4.1V7H2a11 11 0 0 0 0 10Z" />
      <path
        fill="#ea4335"
        d="M12 5.4c1.7 0 3.2.5 4.4 1.7l3.2-3.2A10.9 10.9 0 0 0 2 7l3.6 3a6.7 6.7 0 0 1 6.4-4.6Z"
      />
    </svg>
  );
}
