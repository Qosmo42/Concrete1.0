import { DISTRICTS, JOURNEY_TITLES, pageKeys, cityNotesSummary, boatId } from '../../game/CityNotes.js';
import { inLiudong } from '../../map/landmarks/liudong/LiudongPlan.js';
import { recommendPage, destination } from './WalkGuide.js';
import { areaIndex, journalTop, letterPage, routePage, titlePage } from './JournalPages.js';
import { mountGoals } from './PersonalGoals.js';
import { STYLE } from './NotebookStyle.js';

function installStyle() {
  if (document.getElementById('lz-journal-style')) return;
  const tag = document.createElement('style');
  tag.id = 'lz-journal-style';
  tag.textContent = STYLE;
  document.head.appendChild(tag);
}

export function journalHome(ctx) {
  const { worldClock: clock, player, engine, hud, sound, progressStore: store, missionManager, indoorManager } = ctx;
  const wet = () => clock.getWeather().rainIntensity > 0.15;
  function mount(host, opts, hub) {
    installStyle();
    let area = DISTRICTS.includes(opts.place)
      ? opts.place
      : recommendPage(player.position, clock.getTimeHours(), wet(), new Set(store.getCityNotes()));
    let section = opts.letter ? 'letters' : opts.goals ? 'goals' : 'walk';
    let first = Boolean(opts.first),
      timer,
      closeGoals = null,
      preview = null,
      removed = false;
    let lastTime = '',
      dark = false;
    const root = document.createElement('div');
    root.className = 'jn-root';
    host.appendChild(root);

    function go(id) {
      const place = DISTRICTS.find((k) => pageKeys(k).includes(id));
      const target = destination(place, id);
      if (!target) return;
      const inside = indoorManager?.isIndoors?.();
      const crossing = inLiudong(target.x, target.z) !== inLiudong(player.position.x, player.position.z);
      const active = missionManager?.getActiveMission?.();
      hub.close();
      ctx.day1Director.clearNavigationBeacon();
      hud.setWaypoint(target);
      const info = active
        ? '任务路线优先，目的地已标在地图上'
        : inside
          ? '先从门口出发'
          : hud.waypoint?.lift === 'down'
            ? '先乘电梯下山'
            : crossing
              ? '先到免费接驳站'
              : hud.waypoint?.lift === 'up'
                ? '先乘北门电梯'
                : place === 'port' && id === 'port-boat'
                  ? '从西天井下到江边'
                  : '已导航';
      hud.toast(info + ' · ' + target.name, 3800);
    }

    function wear(title) {
      const change = store.setActiveTitle(title);
      hud.toast(change.ok ? '已佩戴「' + title + '」' : change.error);
      render();
    }

    function click(e) {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled || !root.contains(btn) || (section === 'goals' && btn.closest('[data-goals]'))) return;
      const cmd = btn.dataset;
      sound?.playUiClick?.();
      if ('nav' in cmd) return go(cmd.nav);
      if ('invite' in cmd) {
        hub.close();
        return ctx.invite(area);
      }
      if ('original' in cmd) return wear('柳州新市民');
      if ('wear' in cmd) return wear(JOURNEY_TITLES[Number(cmd.wear)]?.title);
      if ('light' in cmd) {
        dark = !dark;
        preview?.lights(dark);
        btn.setAttribute('aria-pressed', String(dark));
        return;
      }
      if ('place' in cmd) area = cmd.place;
      else if ('section' in cmd) section = cmd.section;
      else if ('read' in cmd) section = 'letters';
      else return;
      first = false;
      render(true);
    }

    function updateClock() {
      const h = clock.getTimeHours();
      const status = Math.floor(h * 2) + '/' + wet();
      if (lastTime && status !== lastTime && section === 'walk') {
        lastTime = status;
        render();
        return;
      }
      lastTime = status;
      const nodes = root.querySelectorAll('[data-time]');
      const text = '柳州 ' + clock.getFormattedTime() + ' · ' + (clock.getWeather().label || '晴');
      for (const node of nodes) if (node.textContent !== text) node.textContent = text;
    }
    async function showBoat(container) {
      try {
        const { unfold } = await import('./PaperDisplay.js');
        if (!root.contains(container) || removed) return;
        preview = unfold(container, engine);
        if (preview) {
          preview.lights(dark);
          const btn = root.querySelector('[data-light]');
          btn.hidden = false;
          btn.setAttribute('aria-pressed', String(dark));
        }
      } catch (e) {
        console.warn('手记暂用街景封面', e);
      }
    }
    function teardown() {
      closeGoals?.();
      closeGoals = null;
      preview?.dispose();
      preview = null;
    }
    function render(scroll = false) {
      teardown();
      if (removed) return;
      const owned = new Set(store.getCityNotes());
      const state = {
        area,
        section,
        first,
        hour: clock.getTimeHours(),
        wet: wet(),
        owned,
        active: store.getLevelMilestonesState().activeTitle,
        stats: cityNotesSummary(owned),
      };
      const list = section === 'letters' || section === 'walk';
      const current = root.querySelector('.jn-grid');
      const left = current?.scrollLeft || 0;
      const content = list
        ? `<div class="jn-book">${areaIndex(state)}${section === 'letters' ? letterPage(state) : routePage(state)}</div>`
        : section === 'awards'
          ? titlePage(state)
          : '<div data-goals></div>';
      root.innerHTML = journalTop(state) + content;
      lastTime = '';
      updateClock();
      if (section === 'goals') closeGoals = mountGoals(root.querySelector('[data-goals]'), ctx, hub, opts);
      if (section === 'letters' && owned.has(boatId(area))) void showBoat(root.querySelector('[data-stage]'));
      const index = root.querySelector('.jn-grid');
      if (scroll) root.scrollTop = 0;
      if (index && index.scrollWidth > index.clientWidth) {
        index.scrollLeft = left;
        const selected = index.querySelector('[aria-pressed=true]');
        if (selected) {
          const rect = selected.getBoundingClientRect(),
            frame = index.getBoundingClientRect();
          if (rect.left < frame.left || rect.right > frame.right) index.scrollLeft += rect.left - frame.left - 10;
        }
      }
    }
    render();
    timer = setInterval(updateClock, 725);
    root.addEventListener('click', click);
    const off = store.onChange((p, m) => {
      if (m?.reason === 'hydrateFromServer' || m?.reason === 'reset') hub.close();
      else if (section !== 'goals' && m?.reason?.startsWith('cityNote:')) render();
    });
    return () => {
      removed = true;
      off?.();
      clearInterval(timer);
      root.removeEventListener('click', click);
      teardown();
      root.remove();
    };
  }
  return { mount };
}
