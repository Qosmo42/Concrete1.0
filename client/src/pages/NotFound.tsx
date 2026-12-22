import { useEffect } from "react";

export default function NotFound() {
  useEffect(() => {
    const robots = document.createElement("meta");
    robots.name = "robots"; robots.content = "noindex"; document.head.appendChild(robots);
    if (window.location.pathname !== "/404") window.location.replace("/404");
    return () => robots.remove();
  }, []);
  return <main className="site-shell"><div className="paper"><div className="content"><div className="screen"><span className="eyebrow">404 / NOT IN THE GUIDE</span><h1>This page<br /><em>isn’t here.</em></h1><p className="lede">Check the sorting guide instead.</p><a className="primary-button" href="/">Back to Bin-Truth</a></div></div></div></main>;
}
