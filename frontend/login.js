/**
 * Shiro-ls — Lógica de inicio de sesión contra Moodle local (/auth/login)
 */
(() => {
  "use strict";

  const form = document.getElementById("login-form");
  const userInput = document.getElementById("login-user");
  const passInput = document.getElementById("login-pass");
  const togglePassBtn = document.getElementById("toggle-pass-btn");
  const submitBtn = document.getElementById("login-submit");
  const errorBox = document.getElementById("login-error");
  const shiroLogo = document.getElementById("login-shiro-logo");

  function sanitizarDestino(raw) {
    if (!raw || typeof raw !== "string") return "/";
    const limpio = raw.trim();
    if (!limpio.startsWith("/") || limpio.startsWith("//") || limpio.includes("\\")) {
      return "/";
    }
    return limpio;
  }

  function obtenerDestino() {
    try {
      const params = new URLSearchParams(window.location.search);
      return sanitizarDestino(params.get("next"));
    } catch (_e) {
      return "/";
    }
  }

  function setMood(mood) {
    if (shiroLogo) {
      shiroLogo.setAttribute("data-shiro-mood", mood);
    }
  }

  function mostrarError(msg) {
    errorBox.textContent = msg;
    errorBox.hidden = false;
    setMood("oops");
  }

  function ocultarError() {
    errorBox.textContent = "";
    errorBox.hidden = true;
  }

  if (togglePassBtn && passInput) {
    togglePassBtn.addEventListener("click", () => {
      const visible = passInput.type === "text";
      passInput.type = visible ? "password" : "text";
      togglePassBtn.textContent = visible ? "Mostrar" : "Ocultar";
      togglePassBtn.setAttribute("aria-pressed", String(!visible));
      togglePassBtn.setAttribute("aria-label", visible ? "Mostrar contraseña" : "Ocultar contraseña");
      passInput.focus();
    });
  }

  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      ocultarError();

      const usuario = (userInput.value || "").trim();
      const password = passInput.value || "";

      if (!usuario || !password) {
        mostrarError("Ingresa tu usuario (o correo) y tu contraseña de Moodle.");
        if (!usuario) userInput.focus();
        else passInput.focus();
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = "Verificando...";
      setMood("thinking");

      try {
        const resp = await fetch("/auth/login", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ usuario, password }),
        });

        const data = await resp.json().catch(() => null);
        if (!resp.ok) {
          const detalle =
            (data && data.detail) ||
            (resp.status === 429
              ? "Demasiados intentos fallidos. Espera unos minutos antes de reintentar."
              : resp.status === 503
                ? "El servicio de autenticación de Moodle no responde en este momento."
                : "Usuario o contraseña incorrectos.");
          mostrarError(detalle);
          passInput.value = "";
          passInput.focus();
          return;
        }

        setMood("excited");
        const destino = obtenerDestino();
        window.location.replace(destino);
      } catch (_err) {
        mostrarError("No se pudo conectar con el servidor de Shiro-ls. Verifica tu red.");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Entrar a Shiro-ls";
      }
    });
  }
})();
