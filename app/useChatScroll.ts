import type { Ref } from "vue";

// Reflow can come from the keyboard, the composer, font loading or a new line.
// Only move a reader who was already following the newest message.
export function useChatScroll(
  pane: Ref<HTMLElement | undefined>,
  following: () => boolean,
) {
  function align() {
    const el = pane.value;
    if (el?.isConnected && el.clientHeight && following()) {
      el.scrollTop = el.scrollHeight;
    }
  }
  watch(
    pane,
    (el, _, cleanup) => {
      if (!el) return;
      const observer = new ResizeObserver(align);
      observer.observe(el);
      if (el.firstElementChild) observer.observe(el.firstElementChild);
      cleanup(() => observer.disconnect());
    },
    { flush: "post" },
  );
  return align;
}
