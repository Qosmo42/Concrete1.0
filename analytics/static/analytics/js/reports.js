/* Report download links carry the active filters; confirm-before-submit for destructive forms (CSP-safe, no inline handlers). */
(function () {
  "use strict";
  document.querySelectorAll(".js-report").forEach(function (a) {
    a.addEventListener("click", function () {
      var p = new URLSearchParams();
      try { var f = JSON.parse(localStorage.getItem("nova.filters") || "{}"); Object.keys(f).forEach(function (k) { if (f[k]) p.set(k, f[k]); }); } catch (e) { /* ignore */ }
      if (a.dataset.extra) { var e = a.dataset.extra.split("="); p.set(e[0], e[1]); }
      a.href = a.dataset.base + (p.toString() ? "?" + p.toString() : "");
    });
  });
  document.querySelectorAll(".js-confirm-form").forEach(function (f) {
    f.removeAttribute("onsubmit");
    f.addEventListener("submit", function (e) { if (!window.confirm(f.dataset.confirm || "Are you sure?")) e.preventDefault(); });
  });
})();
