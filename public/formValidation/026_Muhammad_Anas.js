/* Muhammad Anas (04072413026): individual form validation, Chapter 9.5–9.6. */
document.addEventListener("DOMContentLoaded", function () {
  const form = document.querySelector("#anas-form");
  const summary = document.querySelector("#form-summary");
  const success = document.querySelector("#success");
  // Regex 1: basic email format. Regex 2: Pakistani mobile number (03 + 9 digits).
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const phonePattern = /^03\d{9}$/;
  const rules = [
    { id: "full-name", error: "name-error", check: value => value.length >= 3, message: "Enter your full name (at least 3 characters)." },
    { id: "email", error: "email-error", check: value => emailPattern.test(value), message: "Enter a valid email, such as name@example.com." },
    { id: "phone", error: "phone-error", check: value => phonePattern.test(value), message: "Use an 11-digit mobile number starting with 03." },
    { id: "servings", error: "servings-error", check: value => value !== "" && Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 12, message: "Servings must be a whole number from 1 to 12." },
    { id: "meal-type", error: "meal-error", check: value => value !== "", message: "Select a meal category." }
  ];
  function showFieldError(element, errorId, message) {
    document.getElementById(errorId).textContent = message;
    element.classList.toggle("is-invalid", message !== "");
    element.setAttribute("aria-invalid", String(message !== ""));
  }
  function validateOne(rule) {
    const element = document.getElementById(rule.id);
    const value = element.value.trim();
    const error = rule.check(value) ? "" : rule.message;
    showFieldError(element, rule.error, error);
    return error;
  }
  rules.forEach(function (rule) {
    const element = document.getElementById(rule.id);
    element.addEventListener("focus", function () { element.classList.add("focused"); });
    element.addEventListener("blur", function () { element.classList.remove("focused"); validateOne(rule); });
    element.addEventListener("input", function () { if (element.classList.contains("is-invalid")) validateOne(rule); });
    element.addEventListener("change", function () { validateOne(rule); });
  });
  function validateChoices() {
    const choice = form.querySelector('input[name="cookTime"]:checked');
    const terms = document.getElementById("terms");
    document.getElementById("time-error").textContent = choice ? "" : "Choose when you want to cook.";
    document.getElementById("time-group").classList.toggle("is-invalid", !choice);
    document.getElementById("terms-error").textContent = terms.checked ? "" : "Please confirm your details.";
    return [choice ? "" : "Choose when to cook.", terms.checked ? "" : "Confirm your details."].filter(Boolean);
  }
  form.querySelectorAll('input[name="cookTime"], #terms').forEach(input => input.addEventListener("change", validateChoices));
  form.addEventListener("submit", function (e) {
    e.preventDefault(); // Keep the form on this page while checking the entries.
    const errors = rules.map(validateOne).filter(Boolean).concat(validateChoices());
    success.textContent = "";
    if (errors.length) {
      summary.textContent = "Please correct " + errors.length + " highlighted item(s) before continuing.";
      alert("Please check your form: " + errors[0]);
      return;
    }
    summary.textContent = "";
    const message = document.createElement("p");
    message.className = "success-message";
    message.textContent = "Your " + document.getElementById("meal-type").value.toLowerCase() + " meal request for " + document.getElementById("servings").value + " serving(s) is ready to review. No information has been sent.";
    success.appendChild(message);
  });
  form.addEventListener("reset", function () {
    // Reset event happens before the browser clears control values.
    rules.forEach(function (rule) { showFieldError(document.getElementById(rule.id), rule.error, ""); });
    document.getElementById("time-error").textContent = "";
    document.getElementById("terms-error").textContent = "";
    document.getElementById("time-group").classList.remove("is-invalid");
    summary.textContent = ""; success.textContent = "";
  });
});
