/* Muhammad Hussnain (04072413015): independent recipe-club validation. */
document.addEventListener("DOMContentLoaded", function () {
  const form = document.querySelector("#hussnain-form");
  const summary = document.querySelector("#form-summary");
  const success = document.querySelector("#success");
  // Two required regular expressions: email format and custom PP-1234 reference.
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const referenceRegex = /^PP-\d{4}$/;
  const checks = [
    { id: "member-name", error: "name-error", valid: x => x.length >= 3, message: "Enter at least three characters for your name." },
    { id: "member-email", error: "email-error", valid: x => emailRegex.test(x), message: "Enter an email such as name@example.com." },
    { id: "reference", error: "ref-error", valid: x => referenceRegex.test(x), message: "Reference must match PP-1234 (PP- plus four digits)." },
    { id: "years", error: "years-error", valid: x => x !== "" && Number.isInteger(Number(x)) && Number(x) >= 0 && Number(x) <= 50, message: "Experience must be a whole number from 0 to 50." },
    { id: "favorite-meal", error: "meal-error", valid: x => x !== "", message: "Select a favorite meal category." }
  ];
  function clearOrShow(field, errorId, message) {
    field.classList.toggle("is-invalid", Boolean(message));
    field.setAttribute("aria-invalid", String(Boolean(message)));
    document.getElementById(errorId).textContent = message;
  }
  function verifyField(rule) {
    const field = document.getElementById(rule.id);
    const value = field.value.trim();
    const error = rule.valid(value) ? "" : rule.message;
    clearOrShow(field, rule.error, error);
    return error;
  }
  checks.forEach(function (rule) {
    const field = document.getElementById(rule.id);
    field.addEventListener("focus", function () { field.classList.add("focused"); });
    field.addEventListener("blur", function () { field.classList.remove("focused"); verifyField(rule); });
    field.addEventListener("input", function () { if (field.classList.contains("is-invalid")) verifyField(rule); });
    field.addEventListener("change", function () { verifyField(rule); });
  });
  function checkSelections() {
    const level = form.querySelector('input[name="level"]:checked');
    const agreement = document.getElementById("club-agreement").checked;
    document.getElementById("level-error").textContent = level ? "" : "Choose your cooking level.";
    document.getElementById("level-group").classList.toggle("is-invalid", !level);
    document.getElementById("agree-error").textContent = agreement ? "" : "Please confirm your details.";
    return [level ? "" : "Select a cooking level.", agreement ? "" : "Confirm your details."].filter(Boolean);
  }
  form.querySelectorAll('input[name="level"], #club-agreement').forEach(input => input.addEventListener("change", checkSelections));
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    const problems = checks.map(verifyField).filter(Boolean).concat(checkSelections());
    success.textContent = "";
    if (problems.length) {
      summary.textContent = "The form contains " + problems.length + " error(s). Please review the highlighted fields.";
      alert("Please review: " + problems[0]);
      return;
    }
    summary.textContent = "";
    const notice = document.createElement("p");
    notice.className = "success-message";
    notice.textContent = "Your recipe club details look good. Reference: " + document.getElementById("reference").value + ". Nothing has been submitted online.";
    success.appendChild(notice);
  });
  form.addEventListener("reset", function () {
    checks.forEach(rule => clearOrShow(document.getElementById(rule.id), rule.error, ""));
    document.getElementById("level-error").textContent = "";
    document.getElementById("agree-error").textContent = "";
    document.getElementById("level-group").classList.remove("is-invalid");
    summary.textContent = ""; success.textContent = "";
  });
});
