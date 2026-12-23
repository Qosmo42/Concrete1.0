// The app, as a panel in Home Assistant.
import { html, render, useState, useEffect } from './vendor/preact-htm.js';
import { app, connect, disconnect, follow, isAdult, link, useApp } from './store.js';
import { Avatar, Bunny, Icon, Sheet, Toasts } from './ui.js';
import { plural, tr } from './format.js';
import { Today } from './views/today.js';
import { Room, Rooms } from './views/rooms.js';
import { Household } from './views/household.js';
import { Settings } from './views/settings.js';
import { FirstRooms, Stranger, Unreachable } from './views/welcome.js';

const TABS = [['today', 'Today'], ['rooms', 'Rooms'], ['household', 'Household'], ['settings', 'Settings']];
const WIDE = 900; // from this width the tabs move to the side

function Screen({ page, arg }) {
  if (page === 'rooms') return html`<${Rooms} />`;
  if (page === 'room') return html`<${Room} id=${Number(arg)} key=${arg} />`;
  if (page === 'household') return html`<${Household} />`;
  if (page === 'settings') return html`<${Settings} focus=${arg} />`;
  return html`<${Today} />`;
}

/** On a phone, the way back to the rest of Home Assistant. */
const TopBar = ({ onMenu }) => html`<header class="topbar"><button class="icon-button" aria-label=${tr('Open the Home Assistant menu')} onClick=${onMenu}><${Icon} name="menu" size=${24} /></button>
  <a href=${link('today')}><${Bunny} size=${30} />Dustbunny</a></header>`;

function App({ onMenu }) {
  const { s, status, offline, path, menu } = useApp();
  const [page, arg] = path.replace(/^\//, '').split('/');
  const [welcoming, setWelcoming] = useState(0); // the home whose first rooms are being picked
  const empty = status === 'ready' && isAdult() && !s.rooms.length;
  useEffect(() => { if (empty) setWelcoming(s.home.id); }, [status, s?.home?.id, s?.me?.id]);
  useEffect(() => { scrollTo(0, 0); }, [path]);

  const top = menu && html`<${TopBar} onMenu=${onMenu} />`;
  let body;
  if (status === 'loading') body = html`${top}<main class="welcome"><${Bunny} size=${96} /></main>`;
  else if (status === 'stranger') body = html`${top}<${Stranger} />`;
  else if (status === 'unreachable') body = html`${top}<${Unreachable} />`;
  else if (welcoming === s.home.id) body = html`${top}<${FirstRooms} key=${s.home.id} onDone=${() => { setWelcoming(0); scrollTo(0, 0); }} />`;
  else {
    const current = page === 'room' ? 'rooms' : TABS.some(([id]) => id === page) ? page : 'today';
    const waiting = isAdult() ? s.history.filter((h) => h.status === 'pending').length : 0;
    body = html`<div class="shell">
      <nav class="tabs" aria-label="Dustbunny"><a class="brand" href=${link('today')}><${Bunny} size=${40} />Dustbunny</a>
        ${TABS.map(([id, name]) => html`<a key=${id} href=${link(id)} aria-current=${current === id ? 'page' : undefined}><${Icon} name=${id} size=${24} /><span>${tr(name)}</span>
          ${id === 'household' && waiting > 0 && html`<b class="badge" aria-label=${tr('{n} to approve', { n: waiting })}>${waiting}</b>`}</a>`)}
        <a class="whoami" href=${link('household')}><${Avatar} id=${s.me.id} size=${34} title=${false} /><span>${s.people[s.me.id].name}<small>${tr('{points} this week', { points: plural(s.board.week[s.me.id] ?? 0, 'point') })}</small></span></a></nav>
      <main>${top}${offline && html`<p class="offline" role="status">${tr('Can\'t reach Home Assistant. This is what you last saw.')}</p>`}<${Screen} key=${`${s.home.id}:${s.me.id}:${current}`} page=${page} arg=${arg} /></main>
    </div>`;
  }
  return html`${body}<${Sheet} /><${Toasts} />`;
}

// Fonts only load from the page itself, not from inside a shadow root.
const fontFile = (name) => `url("${new URL(`fonts/${name}.woff2`, import.meta.url)}") format("woff2")`;
document.fonts.add(new FontFace('Gabarito', fontFile('gabarito'), { weight: '400 900', display: 'swap' }));
document.fonts.add(new FontFace('Figtree', fontFile('figtree'), { weight: '300 900', display: 'swap' }));

class DustbunnyPanel extends HTMLElement {
  #root = document.createElement('div');
  #size = new ResizeObserver(() => this.#measure());
  #narrow = false;
  #hass = null;

  constructor() {
    super();
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = new URL('app.css', import.meta.url);
    this.#root.className = 'root';
    this.#root.hidden = true; // until the styles are in
    css.onload = css.onerror = () => { this.#root.hidden = false; };
    this.attachShadow({ mode: 'open' }).append(css, this.#root);
  }

  set hass(hass) {
    const before = this.#hass;
    this.#hass = hass;
    if (before?.themes?.darkMode !== hass.themes?.darkMode) this.#root.classList.toggle('dark', !!hass.themes?.darkMode);
    if (before?.dockedSidebar !== hass.dockedSidebar) this.#menu();
    follow(hass);
    if (this.isConnected) connect(hass.connection);
  }
  set narrow(narrow) {
    this.#narrow = narrow;
    this.#menu();
  }
  set route(route) { app.set({ path: route.path }); }

  connectedCallback() {
    this.#size.observe(this);
    render(html`<${App} onMenu=${() => this.dispatchEvent(new Event('hass-toggle-menu', { bubbles: true, composed: true }))} />`, this.#root);
    if (this.#hass) connect(this.#hass.connection);
  }
  disconnectedCallback() {
    this.#size.disconnect();
    disconnect();
    render(null, this.#root);
  }

  #menu() { app.set({ menu: this.#narrow || this.#hass?.dockedSidebar === 'always_hidden' }); }
  /** The sidebar takes a part of the window, so go by the width that is left. */
  #measure() {
    const { left, width } = this.getBoundingClientRect();
    this.#root.classList.toggle('wide', width >= WIDE);
    this.#root.style.setProperty('--left', `${left}px`);
  }
}
if (!customElements.get('dustbunny-panel')) customElements.define('dustbunny-panel', DustbunnyPanel);
