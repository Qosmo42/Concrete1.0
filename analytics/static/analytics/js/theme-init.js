/* Runs before first paint to avoid a theme flash. */
(function () {
  try {
    var t = localStorage.getItem("nova.theme");
    if (!t) t = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", t);
  } catch (e) { /* storage blocked: keep default */ }
})();
