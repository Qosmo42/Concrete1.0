/* EduSphere ERP — Core Frontend Interactivity */
document.addEventListener("DOMContentLoaded", function () {
  // Initialize Lucide Icons
  if (window.lucide) {
    lucide.createIcons();
  }

  // Sidebar collapse (desktop) & slide-over (mobile)
  const toggleBtn = document.getElementById("sidebarToggleBtn");
  const backdrop = document.getElementById("sidebarBackdrop");
  const STORAGE_KEY = "edusphere_sidebar_collapsed";

  if (window.innerWidth >= 992 && localStorage.getItem(STORAGE_KEY) === "1") {
    document.body.classList.add("sidebar-collapsed");
  }

  if (toggleBtn) {
    toggleBtn.addEventListener("click", function () {
      if (window.innerWidth < 992) {
        document.body.classList.toggle("sidebar-mobile-open");
      } else {
        document.body.classList.toggle("sidebar-collapsed");
        localStorage.setItem(
          STORAGE_KEY,
          document.body.classList.contains("sidebar-collapsed") ? "1" : "0"
        );
      }
    });
  }

  if (backdrop) {
    backdrop.addEventListener("click", function () {
      document.body.classList.remove("sidebar-mobile-open");
    });
  }

  // Show/Hide Password toggles
  document.querySelectorAll("[data-toggle-password]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const targetId = btn.getAttribute("data-toggle-password");
      const input = document.getElementById(targetId);
      if (!input) return;
      const isPassword = input.type === "password";
      input.type = isPassword ? "text" : "password";
      btn.innerHTML = isPassword
        ? '<i data-lucide="eye-off" style="width:17px;height:17px;"></i>'
        : '<i data-lucide="eye" style="width:17px;height:17px;"></i>';
      if (window.lucide) lucide.createIcons();
    });
  });

  // Auto-dismiss toasts after 5.5s
  document.querySelectorAll(".erp-toast").forEach(function (toast) {
    setTimeout(function () {
      toast.style.transition = "opacity 300ms ease, transform 300ms ease";
      toast.style.opacity = "0";
      toast.style.transform = "translateX(24px)";
      setTimeout(() => toast.remove(), 320);
    }, 5500);
  });

  // Generic reusable confirmation modal binder
  document.querySelectorAll("[data-confirm-modal]").forEach(function (trigger) {
    trigger.addEventListener("click", function (e) {
      e.preventDefault();
      const modalEl = document.getElementById("erpConfirmModal");
      if (!modalEl) return;

      const actionUrl = trigger.getAttribute("data-action-url") || "";
      const title = trigger.getAttribute("data-title") || "Confirm Action";
      const message = trigger.getAttribute("data-message") || "Are you sure you want to proceed?";
      const btnText = trigger.getAttribute("data-btn-text") || "Confirm";
      const btnClass = trigger.getAttribute("data-btn-class") || "btn-primary";
      const showReason = trigger.getAttribute("data-show-reason") === "1";
      const reasonRequired = trigger.getAttribute("data-reason-required") === "1";
      const reasonLabel = trigger.getAttribute("data-reason-label") || "Reason / Notes";
      const reasonName = trigger.getAttribute("data-reason-name") || "reason";

      document.getElementById("erpConfirmTitle").textContent = title;
      document.getElementById("erpConfirmMessage").textContent = message;
      const submitBtn = document.getElementById("erpConfirmSubmitBtn");
      submitBtn.textContent = btnText;
      submitBtn.className = "btn " + btnClass;

      const form = document.getElementById("erpConfirmForm");
      form.setAttribute("action", actionUrl);

      const reasonGroup = document.getElementById("erpConfirmReasonGroup");
      const reasonInput = document.getElementById("erpConfirmReasonInput");
      const reasonLabelEl = document.getElementById("erpConfirmReasonLabel");
      if (showReason) {
        reasonGroup.classList.remove("d-none");
        reasonLabelEl.textContent = reasonLabel;
        reasonInput.name = reasonName;
        reasonInput.value = "";
        reasonInput.required = reasonRequired;
      } else {
        reasonGroup.classList.add("d-none");
        reasonInput.required = false;
      }

      const nextInput = document.getElementById("erpConfirmNextInput");
      if (nextInput) {
        nextInput.value = window.location.pathname + window.location.search;
      }

      bootstrap.Modal.getOrCreateInstance(modalEl).show();
    });
  });

  // Initialize Bootstrap tooltips
  document.querySelectorAll('[data-bs-toggle="tooltip"]').forEach(function (el) {
    new bootstrap.Tooltip(el);
  });
});
