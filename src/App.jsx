import { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ThemeProvider } from "./context/ThemeContext";
import { useTheme } from "./context/useTheme";
import {
  ShieldCheck,
  Server,
  Download,
  ArrowUpRight,
  Sun,
  Moon,
  Menu,
  X,
  Mail,
  Phone,
  MapPin,
  Trophy,
  CodeXml,
  ChevronLeft,
  ChevronRight,
  Images,
  FileText,
  ArrowUp,
} from "lucide-react";

const ids = [
  "profil",
  "experience",
  "competences",
  "projets",
  "formation",
  "contact",
];
const pdf = "./CV_Tokinirina_Reseaux.pdf";
const linkedin =
  "https://www.linkedin.com/in/tokinirina-jean-robert-randrianandrasana-b9aa01379/";
const covers = [
  [],
  [],
  [],
  [
    "IHM/home",
    "IHM/Lot",
    "IHM/Commande",
    "IHM/Mvt",
    "IHM/Alerte",
    "IHM/facture",
  ],
  ["Etud", "Etud1"],
  Array.from({ length: 6 }, (_, i) => "City/signal" + (i + 1)),
];
function Circuit() {
  return (
    <div className="portrait" aria-hidden="true">
      <svg
        className="mesh"
        viewBox="0 0 800 600"
        fill="none"
        stroke="currentColor"
      >
        {[0, 1, 2, 3].map((i) => (
          <g
            key={i}
            transform={
              "translate(400 300) scale(" +
              (i % 2 ? -1 : 1) +
              " " +
              (i > 1 ? -1 : 1) +
              ")"
            }
          >
            <path d="M120 80H240L308 148H480M100 125H221L285 189H375L440 254M70 165H185L280 260H420M50 200H164L254 290V335M173 28H325L364 67H470" />
            <path className="packet" style={{animationDelay: (-1.35 * i) + "s"}}
              d="M120 80H240L308 148H480M100 125H221L285 189H375L440 254M70 165H185L280 260H420M50 200H164L254 290V335M173 28H325L364 67H470" />
            {[
              [308, 148],
              [240, 80],
              [285, 189],
              [185, 165],
              [280, 260],
              [164, 200],
              [325, 28],
            ].map(([x, y]) => (
              <circle key={x} cx={x} cy={y} r="4" fill="currentColor" />
            ))}
          </g>
        ))}
      </svg>
      <div className="orbit" />
      <img src="./tokijr.jpeg" alt="" />
    </div>
  );
}
function Gallery({ files, title, fr }) {
  const dialog = useRef(null);
  const [pos, set] = useState(0);
  const move = (step) => set((p) => (p + step + files.length) % files.length);
  return (
    <>
      <button className="inline" onClick={() => dialog.current.showModal()}>
        <Images size={17} />
        {fr ? "Voir les captures" : "View screenshots"}
      </button>
      <dialog
        aria-label={title}
        ref={dialog}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") move(1);
          if (e.key === "ArrowLeft") move(-1);
        }}
      >
        <div className="row">
          <b>{title}</b>
          <button
            aria-label={fr ? "Fermer" : "Close"}
            onClick={() => dialog.current.close()}
          >
            <X />
          </button>
        </div>
        <img
          loading="lazy"
          src={"./" + files[pos] + ".png"}
          alt={title + " " + (pos + 1)}
        />
        <div className="row">
          <button
            aria-label={fr ? "Précédent" : "Previous"}
            onClick={() => move(-1)}
          >
            <ChevronLeft />
          </button>
          {pos + 1} / {files.length}
          <button aria-label={fr ? "Suivant" : "Next"} onClick={() => move(1)}>
            <ChevronRight />
          </button>
        </div>
      </dialog>
    </>
  );
}
function Portfolio() {
  const { t, i18n } = useTranslation();
  const fr = i18n.language === "fr";
  const { isDark, toggleTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("");
  useEffect(() => {
    if (!window.IntersectionObserver || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("entered");
          observer.unobserve(entry.target);
        }
      }
    });
    document.querySelectorAll("section h2, .split, .job, .grid article").forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [fr]);
  const data = t("portfolio", { returnObjects: true });
  useEffect(() => {
    document.documentElement.lang = i18n.language;
    localStorage.setItem("lang", i18n.language);
  }, [i18n.language]);
  useEffect(() => {
    const update = () =>
      setActive(
        window.innerHeight + window.scrollY >=
          document.documentElement.scrollHeight - 5
          ? "contact"
          : ids
              .filter(
                (id) =>
                  document.getElementById(id).getBoundingClientRect().top < 150,
              )
              .at(-1) || "",
      );
    update();
    window.addEventListener("scroll", update);
    return () => window.removeEventListener("scroll", update);
  }, []);
  const heading = (i) => (
    <h2>
      <span>0{i + 1} /</span>
      {data.nav[i]}
    </h2>
  );
  const cv = (
    <a className="primary" href={pdf} download>
      <Download size={18} />
      {fr ? "Télécharger mon CV" : "Download CV (FR)"}
    </a>
  );
  return (
    <div
      id="top"
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <header>
        <div className="wrap row">
          <a className="brand" href="#top" onClick={() => setOpen(false)}>
            <ShieldCheck />
            Toki<span>Jr</span>
          </a>
          <nav className={open ? "show" : ""}>
            {ids.map((id, i) => (
              <a
                key={id}
                href={"#" + id}
                aria-current={active === id ? "location" : undefined}
                onClick={() => setOpen(false)}
              >
                {data.nav[i]}
              </a>
            ))}
          </nav>
          <div className="tools">
            <button
              onClick={() => i18n.changeLanguage(fr ? "en" : "fr")}
              aria-label={fr ? "English" : "Français"}
            >
              {fr ? "EN" : "FR"}
            </button>
            <button
              onClick={toggleTheme}
              aria-label={isDark ? t("theme.light") : t("theme.dark")}
            >
              {isDark ? <Sun /> : <Moon />}
            </button>
            <button
              className="menu"
              aria-label="Menu"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {open ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main onClick={() => setOpen(false)}>
        <div className="hero">
          <div className="wrap intro">
            <div className="copy">
              <h1>
                Tokinirina Jean Robert
                <br />
                <strong>Randrianandrasana</strong>
              </h1>
              <h3 className="role" key={data.role} aria-label={data.role}>
                {Array.from(data.role).map((letter, index) => (
                  <span key={index} aria-hidden="true" style={{animationDelay: index * 65 + "ms"}}>
                    {letter === " " ? "\u00a0" : letter}
                  </span>
                ))}
              </h3>
              <p>{data.pitch}</p>
              <div className="actions">
                {cv}
                <a className="secondary" href="#contact">
                  {fr ? "Me contacter" : "Contact me"}
                  <ArrowUpRight size={18} />
                </a>
              </div>
              <small>
                <MapPin size={16} />
                Fianarantsoa, Madagascar
              </small>
            </div>
            <Circuit />
          </div>
        </div>
        <div className="wrap">
          <section id="profil">
            {heading(0)}
            <div className="split">
              <div>
                <p>{data.bio}</p>
                <p>{data.interests}</p>
              </div>
              <article className="awards">
                <h3>
                  <Trophy />
                  {fr ? "Compétitions" : "Competitions"} · 2026
                </h3>
                {data.awards.map(([r, name]) => (
                  <div key={name}>
                    <b>{r}</b>
                    {name}
                  </div>
                ))}
              </article>
            </div>
          </section>
          <section id="experience">
            {heading(1)}
            {data.jobs.map(([date, org, role, text, tools]) => (
              <div className="job" key={org}>
                <div>
                  <b>{date}</b>
                  <h3>{org}</h3>
                </div>
                <div>
                  <h3>{role}</h3>
                  <p>{text}</p>
                  <small>{tools}</small>
                </div>
              </div>
            ))}
          </section>
          <section id="competences">
            {heading(2)}
            <div className="grid">
              {data.skills.map(([name, list], i) => {
                const Icon = [ShieldCheck, Server, CodeXml][i];
                return (
                  <article key={name}>
                    <Icon />
                    <h3>{name}</h3>
                    <p>{list}</p>
                  </article>
                );
              })}
            </div>
          </section>
          <section id="projets">
            {heading(3)}
            <div className="grid">
              {data.projects.map(([title, text, stack], i) => (
                <article key={title}>
                  <small>{stack}</small>
                  <h3>{title}</h3>
                  <p>{text}</p>
                  {covers[i].length > 0 && (
                    <Gallery files={covers[i]} title={title} fr={fr} />
                  )}
                </article>
              ))}
            </div>
          </section>
          <section id="formation">
            {heading(4)}
            <div className="split">
              <div>
                {data.study.map(([year, course, school]) => (
                  <div key={year}>
                    <small>{year}</small>
                    <h3>{course}</h3>
                    <p>{school}</p>
                  </div>
                ))}
              </div>
              <div>
                <h3>Orange Digital Center · Fianarantsoa</h3>
                {data.certs.map((cert, i) => (
                  <a
                    className="cert"
                    key={cert}
                    href={"./certificates/Formation" + (i + 1) + ".pdf"}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <FileText />
                    {cert}
                    <ArrowUpRight />
                  </a>
                ))}
              </div>
            </div>
          </section>
          <section id="contact">
            {heading(5)}
            <div className="split">
              <div>
                <p>{data.contact}</p>
                {cv}
              </div>
              <div className="links">
                <a href="mailto:roberttokinirina@gmail.com">
                  <Mail />
                  roberttokinirina@gmail.com
                </a>
                <a href="tel:+261383014295">
                  <Phone />
                  +261 38 30 142 95
                </a>
                <div className="actions">
                  {[
                    ["LinkedIn", linkedin],
                    ["GitHub", "https://github.com/Toki-Jr"],
                    [
                      "Facebook",
                      "https://www.facebook.com/profile.php?id=61550603194732",
                    ],
                  ].map(([label, url]) => (
                    <a key={label} href={url} rel="noreferrer" target="_blank">
                      {label}
                      <ArrowUpRight size={15} />
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </section>
          <footer className="row">
            © 2026 Tokinirina Jean Robert Randrianandrasana
            <a href="#top" aria-label={fr ? "Retour en haut" : "Back to top"}>
              <ArrowUp />
            </a>
          </footer>
        </div>
      </main>
    </div>
  );
}
export default function App() {
  return (
    <ThemeProvider>
      <Portfolio />
    </ThemeProvider>
  );
}
