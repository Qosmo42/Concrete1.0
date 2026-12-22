function moveStick(button, event) {
  const { left, top, width, height } = button.getBoundingClientRect();
  const x = event.clientX - left - width / 2;
  const y = event.clientY - top - height / 2;
  const capWidth = button.firstElementChild.offsetWidth;
  const limit = Math.max(0, (width - capWidth) / 2 - 2);
  const scale = Math.min(1, limit / (Math.hypot(x, y) || 1));
  button.style.setProperty("--dx", x * scale + "px");
  button.style.setProperty("--dy", y * scale + "px");
}

export function initTouchControls() {
  const pad = document.getElementById("touch-pad");
  if (!pad) return;
  const held = new Map();

  function release(pointer) {
    const button = held.get(pointer);
    if (!button) return;
    held.delete(pointer);
    button.removeAttribute("data-pressed");
    button.style.removeProperty("--dx");
    button.style.removeProperty("--dy");
    if (button.hasPointerCapture(pointer))
      button.releasePointerCapture(pointer);
  }

  function reset() {
    for (const pointer of held.keys()) release(pointer);
  }

  // The controls provide tactile feedback over the prerecorded prologue.
  pad.addEventListener("pointerdown", (event) => {
    const button = event.target.closest("button");
    if (
      !button ||
      pad.hidden ||
      button.hasAttribute("data-pressed") ||
      event.button !== 0
    )
      return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    held.set(event.pointerId, button);
    button.setAttribute("data-pressed", "");
    if (button.classList.contains("stick")) moveStick(button, event);
  });
  pad.addEventListener("pointermove", (event) => {
    const button = held.get(event.pointerId);
    if (button?.classList.contains("stick")) moveStick(button, event);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    pad.addEventListener(type, (event) => release(event.pointerId));
  }
  pad.addEventListener("click", (event) => event.stopPropagation());
  for (const type of ["keydown", "keyup"]) {
    pad.addEventListener(type, (event) => {
      if (event.key === " " || event.key === "Enter") event.stopPropagation();
    });
  }
  pad.addEventListener("animationend", (event) => {
    if (event.animationName === "touch-controls-enter")
      pad.setAttribute("data-entered", "");
  });

  window.addEventListener("blur", reset);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) reset();
  });
  matchMedia("(orientation: landscape)").addEventListener("change", reset);
  const visibility = new MutationObserver(() => {
    if (!pad.hidden) return;
    reset();
    pad.removeAttribute("data-entered");
  });
  visibility.observe(pad, { attributes: true, attributeFilter: ["hidden"] });
}
