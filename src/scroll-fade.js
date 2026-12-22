class ScrollFadeContent extends HTMLElement {
  #pane;
  #resize = new ResizeObserver(() => this.#update());

  #update = () => {
    const pane = this.#pane;
    if (!pane) return;

    const limit = Math.max(0, pane.scrollHeight - pane.clientHeight);
    const above = Math.max(0, Math.min(limit, pane.scrollTop));
    const below = limit - above;
    pane.toggleAttribute("data-scrollable", limit > 0);
    pane.style.setProperty("--content-above", `${above < 1 ? 0 : above}px`);
    pane.style.setProperty("--content-below", `${below < 1 ? 0 : below}px`);
  };

  connectedCallback() {
    this.#pane = this.parentElement;
    this.#pane.addEventListener("scroll", this.#update, { passive: true });
    this.#resize.observe(this);
    this.#resize.observe(this.#pane);
    this.#update();
  }

  disconnectedCallback() {
    this.#pane.removeEventListener("scroll", this.#update);
    this.#resize.disconnect();
    this.#pane = null;
  }
}

customElements.define("scroll-fade-content", ScrollFadeContent);
