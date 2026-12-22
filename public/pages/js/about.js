/*
  about.js: the contact form on the About page.
  The form is checked here first, then sent to the server (POST /api/messages),
  which checks it again and stores it in MongoDB.
*/
document.addEventListener("DOMContentLoaded", function () {
  const form = document.getElementById("contact-form");
  const status = document.getElementById("contact-status");
  const sendButton = document.getElementById("contact-send");

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  form.addEventListener("submit", async function (e) {
    e.preventDefault();

    const name = document.getElementById("contact-name").value.replace(/^\s+|\s+$/g, "");
    const email = document.getElementById("contact-email").value.replace(/^\s+|\s+$/g, "");
    const text = document.getElementById("contact-text").value.replace(/^\s+|\s+$/g, "");

    // Check the fields and collect the problems
    const problems = [];
    if (name.length < 2 || name.length > 60) {
      problems.push("Name must be 2 to 60 characters.");
    }
    if (!emailPattern.test(email)) {
      problems.push("Enter a valid email address.");
    }
    if (text.length < 5 || text.length > 1000) {
      problems.push("Message must be 5 to 1000 characters.");
    }

    if (problems.length > 0) {
      status.className = "form-status error";
      status.textContent = problems.join(" ");
      return;
    }

    sendButton.disabled = true;
    status.className = "form-status";
    status.textContent = "Sending...";
    try {
      await api("/api/messages", jsonRequest("POST", { name: name, email: email, text: text }));
      form.reset();
      status.className = "form-status success";
      status.textContent = "Thank you. Your message was sent.";
    } catch (error) {
      status.className = "form-status error";
      status.textContent = error.message;
    }
    sendButton.disabled = false;
  });
});
