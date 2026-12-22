// Small progressive enhancements — the app works fully without JS.
document.addEventListener("DOMContentLoaded", function () {
  var form = document.getElementById("analyse-form");
  var button = document.getElementById("submit-btn");
  if (form && button) {
    form.addEventListener("submit", function () {
      button.disabled = true;
      button.textContent = "Analysing…";
    });
  }
});
