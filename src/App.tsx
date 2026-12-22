import { useEffect, useLayoutEffect, useState } from "react";
import { AboutPage } from "./components/AboutPage";
import { CatalogPage } from "./components/CatalogPage";
import { ContactPage } from "./components/ContactPage";
import { ProductsPage } from "./components/ProductsPage";
import { FloatingContact } from "./components/FloatingContact";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { Icon } from "./components/Icons";
import { catalogPages, type CatalogPage as CatalogPageData } from "./data/catalog";
import { site } from "./data/site";
import {
  Advantages,
  About,
  Clients,
  Comprehensive,
  CustomerStories,
  FAQ,
  Handyman,
  Hero,
  IntroLight,
  IntroNavy,
  Process,
  Services,
  StoriesHero,
  Testimonial,
} from "./components/Sections";

type Route =
  | { kind: "home"; section?: string }
  | { kind: "about" }
  | { kind: "contact" }
  | { kind: "products" }
  | { kind: "catalog"; page: CatalogPageData };

function normalizePath(pathname: string) {
  const path = pathname.replace(/\/+$/, "");
  return path || "/";
}

function routeFromPath(pathname: string): Route {
  const path = normalizePath(pathname);

  if (path === "/about") return { kind: "about" };
  if (path === "/contact") return { kind: "contact" };
  if (path === "/products") return { kind: "products" };
  if (path === "/services" || path === "/process" || path === "/stories") {
    return { kind: "home", section: path.slice(1) };
  }

  const prefix = "/catalog/";
  if (path.startsWith(prefix)) {
    const page = catalogPages.find((item) => item.slug === path.slice(prefix.length));
    if (page) return { kind: "catalog", page };
  }

  return { kind: "home" };
}

function initialPath() {
  const hash = window.location.hash;
  if (hash.startsWith("#/")) return hash.slice(1);
  if (hash === "#services" || hash === "#process" || hash === "#stories") return hash.slice(1);
  return window.location.pathname;
}

function useCurrentPath() {
  const [path, setPath] = useState(initialPath);

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith("#/") || hash === "#services" || hash === "#process" || hash === "#stories") {
      const nextPath = hash.startsWith("#/") ? hash.slice(1) : `/${hash.slice(1)}`;
      window.history.replaceState({}, "", nextPath);
      setPath(nextPath);
    }
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target as Element | null;
      const anchor = target?.closest("a");
      if (!anchor) return;

      const href = anchor.getAttribute("href");
      if (
        !href ||
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        href.startsWith("http") ||
        href.startsWith("//") ||
        anchor.target === "_blank"
      ) {
        return;
      }

      if (!href.startsWith("/")) return;

      const url = new URL(href, window.location.origin);
      if (url.origin !== window.location.origin) return;

      event.preventDefault();
      const nextPath = url.pathname + url.search;

      if (window.location.pathname + window.location.search === nextPath) {
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      window.history.pushState({}, "", nextPath);
      setPath(url.pathname);
    };

    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return path;
}

function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 500);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      aria-label="Back to top"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      className="fixed bottom-6 right-6 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-navy text-gold shadow-lg transition-colors hover:bg-gold hover:text-navy"
    >
      <Icon name="arrowUp" className="h-5 w-5" />
    </button>
  );
}

export default function App() {
  const path = useCurrentPath();
  const route = routeFromPath(path);
  const routeKey =
    route.kind === "catalog"
      ? `catalog:${route.page.slug}`
      : route.kind === "home"
        ? `home:${route.section ?? ""}`
        : route.kind;

  useEffect(() => {
    if (route.kind === "about") {
      document.title = `About Us | ${site.title}`;
    } else if (route.kind === "contact") {
      document.title = `Contact Us | ${site.title}`;
    } else if (route.kind === "products") {
      document.title = `Products and Services | ${site.title}`;
    } else if (route.kind === "catalog") {
      document.title = `${route.page.title} | ${site.title}`;
    } else {
      document.title = site.title;
    }
  }, [routeKey]);

  useEffect(() => {
    if (history.scrollRestoration) history.scrollRestoration = "manual";

    const sectionId = route.kind === "home" ? route.section : undefined;
    if (!sectionId) {
      window.scrollTo({ top: 0 });
      return;
    }

    let cancelled = false;
    let frame = 0;
    let lastHeight = -1;

    const jumpTo = (top: number) => {
      const root = document.documentElement;
      const previous = root.style.scrollBehavior;
      root.style.scrollBehavior = "auto";
      window.scrollTo(0, top);
      root.style.scrollBehavior = previous;
    };

    const align = () => {
      const target = document.getElementById(sectionId);
      if (!target || cancelled) return;
      const delta = Math.round(target.getBoundingClientRect().top - 150);
      if (Math.abs(delta) > 2) {
        jumpTo(window.scrollY + delta);
      }
    };

    const tick = () => {
      if (cancelled) return;
      const height = document.documentElement.scrollHeight;
      if (height !== lastHeight) {
        lastHeight = height;
        align();
      }
      frame += 1;
      if (frame < 180) window.requestAnimationFrame(tick);
    };

    align();
    window.requestAnimationFrame(tick);
    window.addEventListener("load", align);

    return () => {
      cancelled = true;
      window.removeEventListener("load", align);
    };
  }, [routeKey]);

  useLayoutEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.matchMedia("(min-width: 768px)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(
        "main [data-reveal], main .site-container > *, main .services-container > *, main .card-hover",
      ),
    );
    const targets = candidates.filter(
      (element) => !candidates.some((other) => other !== element && element.contains(other)),
    );
    if (!targets.length) return;

    if (!("IntersectionObserver" in window)) {
      targets.forEach((element) => element.classList.add("reveal", "reveal-in"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("reveal-in");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -8% 0px" },
    );

    targets.forEach((element, index) => {
      element.classList.add("reveal");
      element.style.setProperty("--reveal-delay", `${Math.min(index % 6, 5) * 60}ms`);
      observer.observe(element);
    });

    return () => observer.disconnect();
  }, [routeKey]);

  return (
    <div className="min-h-screen bg-white">
      <Header currentPage={route.kind} />
      <main>
        {route.kind === "catalog" ? (
          <CatalogPage page={route.page} />
        ) : route.kind === "about" ? (
          <AboutPage />
        ) : route.kind === "contact" ? (
          <ContactPage />
        ) : route.kind === "products" ? (
          <ProductsPage />
        ) : (
          <>
            {route.kind === "home" && route.section === "stories" ? <StoriesHero /> : <Hero />}
            <IntroNavy />
            <IntroLight />
            <Services />
            <Handyman />
            <Comprehensive />
            <About />
            <Process />
            <Advantages />
            <Clients />
            <Testimonial />
            <FAQ />
            <CustomerStories />
          </>
        )}
      </main>
      <Footer />
      <FloatingContact />
      <BackToTop />
    </div>
  );
}
