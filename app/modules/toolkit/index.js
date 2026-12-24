// 小工具合集：计数器、随机数、骰子、答案之书、塔罗抽牌。
// 计数器沿用存档里的 tools.counter；其余工具只做轻量交互，不碰计时器。
import { el, clear, toast, trapTab } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { secureRandomBetween, secureBool, secureShuffle } from '../../core/random.js';
import { TAROT_CARDS, TAROT_PICKS } from '../../data/tarot.js';

const MAX_COUNTER = 999999999;

const ANSWER_BOOK = [
  '先迈出最小的一步，答案会在路上出现。',
  '今天适合把复杂的事拆成三件小事。',
  '别急着下结论，再等一个晚上。',
  '你心里其实已经有偏向，只是需要一点确认。',
  '把注意力放回今天，明天会自己长出来。',
  '这件事值得做，但不值得把自己耗空。',
  '先完成，再完美；第一版不需要惊艳。',
  '问自己：如果失败也没关系，我会怎么选？',
  '暂时放一放，答案可能在散步时冒出来。',
  '找一个人把问题讲一遍，你会听见自己的答案。',
  '现在不是缺方法，是缺一次安静的尝试。',
  '先把能控制的部分做好，剩下的交给时间。',
  '你可以慢一点，但不要停在原地。',
  '这件事的答案，藏在你愿意重复做的那件小事里。',
  '今天先做 20 分钟，别用想象代替开始。',
  '如果两个选择都差不多，选那个更像你的。',
  '先照顾好自己的睡眠，很多问题会变小。',
  '不必让所有人满意，先让自己站得住。',
  '把“我应该”换成“我想要”，再看看答案。',
  '先写下来，混乱写出来就会变得可处理。',
  '答案不在更远的未来，在你下一次行动里。',
  '给自己设一个截止时间，犹豫也需要成本。',
  '你不需要一次选对，只需要保留调整的余地。',
  '先做完眼前这一格，别把整张地图看完。',
  '这次可以先问“什么最重要”，而不是“什么都有”。',
  '别用别人的进度表，量自己的路。',
  '把今天过好，就是对这个问题的回答。',
  '允许自己暂时不知道，答案也需要时间发芽。',
  '先试着拒绝一件不重要的事，空间会回来。',
  '这不是终点，只是一次可以修正的选择。',
  '如果声音太杂，先关掉外面的声音。',
  '你需要的不是更多选项，是更清楚的标准。',
  '先去睡一觉，醒来再看同一道题。',
  '把大问题拆成一个今天能做完的小实验。',
  '你的犹豫在提醒你：这件事对你很重要。',
  '先做那个让你心里安静一点的选项。',
  '答案可能不是“选哪个”，而是“先试试看”。',
  '把最坏的结果写出来，它通常没有想象中可怕。',
  '今天只解决一个问题，其他的明天再说。',
  '先承认自己累了，再决定要不要继续。',
  '去做一件具体的小事，焦虑会松开一点。',
  '你已经在路上了，不用每一步都证明自己。',
  '答案会在你真正开始之后，慢慢变得清楚。',
  '先问问自己：一年后还会在意吗？',
  '如果现在很难，先把标准降到“能开始”。',
  '这次不一定要赢，先保证自己还在场上。',
  '把选择写下来，过一天再读一遍。',
  '你不需要更努力地证明，先更诚实地感受。',
  '去做那件让你眼睛亮一下的事。',
];

const DOTS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const TAROT_TIPS = [
  '先在心里把问题说清楚，越具体越好。',
  '同一件事一天抽一次就够了，别用抽牌代替行动。',
  '逆位不是坏牌，它只是提醒你哪里卡住了。',
  '牌面是一面镜子，不是命令；决定仍然在你手里。',
];

let disposeToolkit = null;

function dieFace(value) {
  const face = el('div', { class: 'die-face', role: 'img', 'aria-label': '骰子 ' + value, dataset: { value } });
  const on = DOTS[value] || DOTS[1];
  for (let i = 0; i < 9; i++) face.append(el('span', { class: 'die-dot' + (on.includes(i) ? ' is-on' : '') }));
  return face;
}

function setDie(host, value) {
  clear(host);
  host.append(dieFace(value));
}

function answerFor(page) {
  const index = ((page - 1) * 17 + 11) % ANSWER_BOOK.length;
  return ANSWER_BOOK[index];
}

function orientText(reversed) {
  return reversed ? '逆位' : '正位';
}

function tarotBack() {
  return el('div', { class: 'tarot-back' }, [
    el('span', { class: 'tarot-back-mark', text: '✦' }),
    el('span', { class: 'tarot-back-label', text: '塔罗' }),
  ]);
}

function tarotFace(card, reversed) {
  const suitClass = 'tarot-face-' + card.suit + (reversed ? ' is-reversed' : '');
  return el('div', { class: 'tarot-face ' + suitClass }, [
    el('span', { class: 'tarot-corner top', text: card.symbol }),
    el('span', { class: 'tarot-corner bottom', text: card.symbol }),
    el('div', { class: 'tarot-face-center' }, [
      el('span', { class: 'tarot-glyph', text: card.glyph }),
      el('span', { class: 'tarot-name', text: card.name }),
      el('span', { class: 'tarot-arcana', text: card.arcana }),
    ]),
    el('span', { class: 'tarot-orient-badge', text: orientText(reversed) }),
  ]);
}

export default {
  id: 'toolkit',
  title: '小工具',
  icon: 'toolbox',
  order: 7,
  canDisable: true,
  desc: '随机数、骰子、答案之书和塔罗抽牌；独立小工具，关掉不影响计时',
  styles: ['./modules/toolkit/view.css'],

  mount(root, ctx) {
    const tarot = {
      open: false,
      phase: 'pick',
      picks: [],
      selected: null,
    };

    const overlay = el('div', { class: 'tarot-overlay', 'data-ref': 'tarotOverlay', 'aria-hidden': 'true' });
    const opener = el('button', {
      class: 'btn btn-primary tarot-open-btn',
      'data-ref': 'tarotOpen',
      html: icon('tarot') + '<span>洗牌，抽一张</span>',
      onclick: () => openTarot(),
    });

    function shuffleTarot() {
      tarot.picks = secureShuffle(TAROT_CARDS).slice(0, TAROT_PICKS).map((card) => ({
        card,
        reversed: secureBool(),
      }));
      tarot.selected = null;
      tarot.phase = 'pick';
    }

    function closeTarot() {
      tarot.open = false;
      overlay.classList.remove('is-open');
      overlay.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('tarot-open');
      try { opener.focus(); } catch (e) { /* ignore */ }
    }

    function openTarot() {
      tarot.open = true;
      shuffleTarot();
      overlay.classList.add('is-open');
      overlay.setAttribute('aria-hidden', 'false');
      document.body.classList.add('tarot-open');
      renderTarot();
      const closeBtn = overlay.querySelector('.tarot-close');
      if (closeBtn) closeBtn.focus();
    }

    function pickTarot(index) {
      const pick = tarot.picks[index];
      if (!pick) return;
      tarot.selected = pick;
      tarot.phase = 'reveal';
      renderTarot();
    }

    function renderPick() {
      const cards = tarot.picks.map((pick, index) => el('button', {
        class: 'tarot-pick-card',
        type: 'button',
        'aria-label': '翻开第 ' + (index + 1) + ' 张牌',
        style: '--rot:' + ((index - 3) * 4) + 'deg;--lift:' + (Math.abs(index - 3) * 9) + 'px',
        onclick: () => pickTarot(index),
      }, [tarotBack()]));

      return el('div', { class: 'tarot-pick-area' }, [
        el('div', { class: 'tarot-stage-head' }, [
          el('span', { class: 'tarot-step', text: '第 1 步' }),
          el('p', { text: '已经随机洗好 7 张牌，凭直觉点一张翻开。' }),
        ]),
        el('div', { class: 'tarot-fan', 'data-ref': 'tarotFan' }, cards),
        el('p', { class: 'tarot-pick-hint', text: '正逆位在点开前已经随机定好，不会因为你看不看而改变。' }),
      ]);
    }

    function renderReveal() {
      const { card, reversed } = tarot.selected;
      const meaning = reversed ? card.reversed : card.upright;
      return el('div', { class: 'tarot-reveal' }, [
        el('div', { class: 'tarot-stage-head' }, [
          el('span', { class: 'tarot-step', text: '第 2 步' }),
          el('p', { text: '牌已经翻开，先看第一眼的感觉，再读下面的提示。' }),
        ]),
        el('div', { class: 'tarot-read-layout' }, [
          el('div', { class: 'tarot-reveal-card' }, [tarotFace(card, reversed)]),
          el('div', { class: 'tarot-reading', tabindex: '-1' }, [
            el('div', { class: 'tarot-reading-head' }, [
              el('span', { class: 'tag ' + (reversed ? 'tag-warn' : 'tag-muted'), text: orientText(reversed) }),
              el('h3', { text: card.name }),
            ]),
            el('p', { class: 'tarot-keywords', text: card.keywords }),
            el('p', { class: 'tarot-meaning', text: meaning }),
            el('div', { class: 'tarot-advice' }, [
              el('span', { class: 'tarot-advice-label', text: '给你的提示' }),
              el('p', { text: card.advice }),
            ]),
            el('div', { class: 'tarot-actions' }, [
              el('button', {
                class: 'btn btn-primary btn-sm',
                type: 'button',
                text: '再洗一张',
                onclick: () => { shuffleTarot(); renderTarot(); },
              }),
              el('button', {
                class: 'btn btn-ghost btn-sm',
                type: 'button',
                text: '收好牌',
                onclick: () => closeTarot(),
              }),
            ]),
            el('p', { class: 'tarot-fineprint', text: '塔罗是自我反思的镜子，不替代医疗、法律、财务等专业意见。' }),
          ]),
        ]),
      ]);
    }

    function renderTarot() {
      clear(overlay);
      const stage = tarot.phase === 'reveal' ? renderReveal() : renderPick();
      overlay.append(el('div', { class: 'tarot-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': '塔罗抽牌' }, [
        el('header', { class: 'tarot-top' }, [
          el('div', {}, [
            el('span', { class: 'tarot-kicker', text: '塔罗 · 一张牌' }),
            el('h2', { text: tarot.phase === 'reveal' ? '牌已经翻开' : '洗牌，然后选一张' }),
          ]),
          el('button', {
            class: 'icon-btn tarot-close',
            type: 'button',
            'aria-label': '关闭塔罗抽牌',
            html: icon('close'),
            onclick: () => closeTarot(),
          }),
        ]),
        el('div', { class: 'tarot-stage' }, [stage]),
        el('aside', { class: 'tarot-tips' }, [
          el('span', { class: 'tarot-tips-title', text: '选牌小贴士' }),
          el('ul', {}, TAROT_TIPS.map((tip) => el('li', { text: tip }))),
        ]),
      ]));
      if (tarot.phase === 'reveal') {
        const reading = overlay.querySelector('.tarot-reading');
        if (reading) reading.focus();
      }
    }

    function onKey(e) {
      if (!tarot.open) return;
      // 弹层里 Tab 不能跑到后面的页面上；和其它弹窗保持同一套焦点陷阱
      if (trapTab(e, overlay)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeTarot();
      }
    }
    document.addEventListener('keydown', onKey);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeTarot();
    });

    // ---------- 计数器 ----------
    const counterNum = el('strong', { class: 'tool-counter-num num', text: '0' });
    const counterCard = el('section', { class: 'card card-pad tool-card tool-counter-card' }, [
      el('div', { class: 'tool-head' }, [
        el('h3', { class: 'card-title' }, [el('span', { html: icon('plus') }), el('span', { text: '计数器' })]),
        el('span', { class: 'tag tag-muted', text: '点一下 +1' }),
      ]),
      el('div', { class: 'tool-counter-main' }, [
        counterNum,
        el('span', { class: 'tool-counter-unit', text: '次' }),
      ]),
      el('div', { class: 'tool-counter-actions' }, [
        el('button', {
          class: 'btn btn-primary tool-counter-add',
          type: 'button',
          html: icon('plus') + '<span>点一下 +1</span>',
        }),
        el('button', { class: 'btn btn-ghost btn-sm tool-counter-minus', type: 'button', text: '−1' }),
        el('button', { class: 'btn btn-ghost btn-sm tool-counter-clear', type: 'button', text: '清零' }),
      ]),
      el('p', { class: 'tool-note', text: '计数保存在本地，不计入专注分钟，也不影响小森林。' }),
    ]);

    function counterValue() {
      return Math.max(0, Math.min(MAX_COUNTER,
        Math.round(Number(ctx.data.tools && ctx.data.tools.counter && ctx.data.tools.counter.value) || 0)));
    }

    function renderCounter() {
      const value = counterValue();
      if (counterNum.textContent !== String(value)) counterNum.textContent = String(value);
      counterNum.classList.toggle('is-zero', value === 0);
    }

    function changeCounter(delta) {
      const ok = ctx.save('counter:change', (d) => {
        if (!d.tools) d.tools = {};
        if (!d.tools.counter) d.tools.counter = { value: 0, updatedAt: 0 };
        d.tools.counter.value = Math.max(0, Math.min(MAX_COUNTER,
          Math.round(Number(d.tools.counter.value) || 0) + delta));
        d.tools.counter.updatedAt = Date.now();
      });
      if (!ok) { toast('计数值没保存成功，请再试一次', 2200); return; }
      renderCounter();
    }

    async function clearCounter() {
      const value = counterValue();
      if (value <= 0) return;
      const ok = await ctx.confirm({
        title: '清零计数器？',
        body: '当前计数值 ' + value + ' 会归零，这个操作不能撤回。',
        okText: '清零',
        danger: true,
      });
      if (!ok) return;
      const cleared = ctx.save('counter:clear', (d) => {
        if (!d.tools) d.tools = {};
        d.tools.counter = { value: 0, updatedAt: Date.now() };
      });
      if (!cleared) { toast('计数器没清零成功，请再试一次', 2400); return; }
      renderCounter();
      toast('计数器已清零');
    }

    counterCard.querySelector('.tool-counter-add').addEventListener('click', () => changeCounter(1));
    counterCard.querySelector('.tool-counter-minus').addEventListener('click', () => changeCounter(-1));
    counterCard.querySelector('.tool-counter-clear').addEventListener('click', clearCounter);
    ctx.on('data', renderCounter);
    renderCounter();

    root.append(el('div', { class: 'page toolkit-page' }, [
      el('header', { class: 'page-head' }, [
        el('h1', { text: '小工具' }),
        el('p', { text: '做实验时记个数，做决定卡住、想抽个签、需要一点随机感的时候，来这里按一下。' }),
      ]),

      el('div', { class: 'tool-grid' }, [
        // 随机数
        el('section', { class: 'card card-pad tool-card' }, [
          el('div', { class: 'tool-head' }, [
            el('h3', { class: 'card-title' }, [el('span', { html: icon('spark') }), el('span', { text: '随机数' })]),
            el('span', { class: 'tag tag-muted', text: '0–100' }),
          ]),
          el('div', { class: 'tool-number is-empty', 'data-ref': 'randomResult', text: '?' }),
          el('p', { class: 'tool-note', text: '点一下，给你一个 0 到 100 之间的整数。' }),
          el('button', {
            class: 'btn btn-primary tool-action',
            'data-ref': 'randomBtn',
            html: icon('spark') + '<span>生成一个随机数</span>',
            onclick: () => {
              const value = secureRandomBetween(0, 100);
              const out = root.querySelector('[data-ref="randomResult"]');
              if (out) { out.textContent = String(value); out.classList.remove('is-empty'); }
            },
          }),
        ]),

        // 单骰子
        el('section', { class: 'card card-pad tool-card' }, [
          el('div', { class: 'tool-head' }, [
            el('h3', { class: 'card-title' }, [el('span', { html: icon('target') }), el('span', { text: '掷单骰子' })]),
            el('span', { class: 'tag tag-muted', text: '1–6' }),
          ]),
          el('div', { class: 'die-stage', 'data-ref': 'singleDie' }, [dieFace(1)]),
          el('p', { class: 'tool-note', 'data-ref': 'singleText', text: '点一下，掷出一颗六面骰。' }),
          el('button', {
            class: 'btn btn-primary tool-action',
            'data-ref': 'singleBtn',
            html: icon('target') + '<span>掷骰子</span>',
            onclick: () => {
              const value = secureRandomBetween(1, 6);
              setDie(root.querySelector('[data-ref="singleDie"]'), value);
              const text = root.querySelector('[data-ref="singleText"]');
              if (text) text.textContent = '掷出了 ' + value + ' 点。';
            },
          }),
        ]),

        // 双骰子
        el('section', { class: 'card card-pad tool-card' }, [
          el('div', { class: 'tool-head' }, [
            el('h3', { class: 'card-title' }, [el('span', { html: icon('target') }), el('span', { text: '掷双骰子' })]),
            el('span', { class: 'tag tag-muted', text: '2–12' }),
          ]),
          el('div', { class: 'die-stage double', 'data-ref': 'doubleDice' }, [dieFace(1), dieFace(1)]),
          el('p', { class: 'tool-note', 'data-ref': 'doubleText', text: '两颗骰子一起掷，顺便看个合计。' }),
          el('button', {
            class: 'btn btn-primary tool-action',
            'data-ref': 'doubleBtn',
            html: icon('target') + '<span>掷双骰</span>',
            onclick: () => {
              const a = secureRandomBetween(1, 6);
              const b = secureRandomBetween(1, 6);
              const host = root.querySelector('[data-ref="doubleDice"]');
              clear(host);
              host.append(dieFace(a), dieFace(b));
              const text = root.querySelector('[data-ref="doubleText"]');
              if (text) text.textContent = '掷出了 ' + a + ' + ' + b + ' = ' + (a + b) + '。';
            },
          }),
        ]),

        // 计数器：放在双骰子右侧，作为同一行的轻量工具
        counterCard,

        // 答案之书
        el('section', { class: 'card card-pad tool-card answer-card' }, [
          el('div', { class: 'tool-head' }, [
            el('h3', { class: 'card-title' }, [el('span', { html: icon('book') }), el('span', { text: '答案之书' })]),
            el('span', { class: 'tag tag-muted', text: '1–500 页' }),
          ]),
          el('div', { class: 'answer-layout' }, [
            el('div', { class: 'answer-book' }, [
              el('span', { class: 'answer-page-label', text: '第' }),
              el('strong', { class: 'answer-page', 'data-ref': 'answerPage', text: '—' }),
              el('span', { class: 'answer-page-label', text: '页' }),
            ]),
            el('div', { class: 'answer-main' }, [
              el('p', { class: 'answer-text', 'data-ref': 'answerText', text: '输入一个页码，或者让书自己翻一页。' }),
              el('div', { class: 'answer-controls' }, [
                el('input', {
                  class: 'input answer-input',
                  type: 'number',
                  min: '1',
                  max: '500',
                  value: '1',
                  'data-ref': 'answerInput',
                  'aria-label': '答案之书页码，1 到 500',
                }),
                el('button', { class: 'btn btn-primary btn-sm', 'data-ref': 'answerOpen', text: '翻到这一页' }),
                el('button', { class: 'btn btn-ghost btn-sm', 'data-ref': 'answerRandom', text: '随便翻一页' }),
              ]),
              el('p', { class: 'answer-note', text: '答案只是给自己的一个提示，不替你做决定。' }),
            ]),
          ]),
        ]),
      ]),

      // 塔罗：放在小工具最下面，单独一张宽卡
      el('section', { class: 'card card-pad tarot-entry' }, [
        el('div', { class: 'tarot-entry-main' }, [
          el('div', { class: 'tool-head' }, [
            el('h3', { class: 'card-title' }, [el('span', { html: icon('tarot') }), el('span', { text: '塔罗抽牌' })]),
            el('span', { class: 'tag tag-muted', text: '78 张 · 随机正逆位' }),
          ]),
          el('p', { class: 'tarot-entry-lead', text: '把问题先放在心里，洗牌后自己翻一张。牌只给你一个停顿和视角，不替你做决定。' }),
          el('div', { class: 'tarot-entry-tips' }, [
            el('span', { text: '先想清楚问题' }),
            el('span', { text: '凭第一直觉选牌' }),
            el('span', { text: '逆位也是线索' }),
          ]),
          opener,
        ]),
        el('div', { class: 'tarot-entry-deck', 'aria-hidden': 'true' }, [
          el('div', { class: 'tarot-entry-card back-3' }, [tarotBack()]),
          el('div', { class: 'tarot-entry-card back-2' }, [tarotBack()]),
          el('div', { class: 'tarot-entry-card back-1' }, [tarotBack()]),
        ]),
      ]),
    ]));

    root.append(overlay);

    const refs = {
      input: root.querySelector('[data-ref="answerInput"]'),
      page: root.querySelector('[data-ref="answerPage"]'),
      text: root.querySelector('[data-ref="answerText"]'),
    };

    function showPage(page, auto) {
      if (!refs.page || !refs.text) return;
      refs.page.textContent = String(page);
      refs.text.textContent = answerFor(page);
      if (!auto) refs.input.value = String(page);
    }

    function openByInput() {
      const value = Math.round(Number(refs.input.value));
      if (!Number.isInteger(value) || value < 1 || value > 500) {
        toast('答案之书只有 1–500 页，换一个页码试试');
        refs.input.focus();
        return;
      }
      showPage(value, false);
    }

    root.querySelector('[data-ref="answerOpen"]').addEventListener('click', openByInput);
    refs.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); openByInput(); }
    });
    root.querySelector('[data-ref="answerRandom"]').addEventListener('click', () => {
      const page = secureRandomBetween(1, 500);
      showPage(page, true);
      refs.input.value = String(page);
    });

    // 让首屏有一点内容，但不替用户做选择：打开页面只展示第 1 页。
    showPage(1, true);

    disposeToolkit = () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('tarot-open');
    };
  },

  unmount() {
    if (disposeToolkit) {
      disposeToolkit();
      disposeToolkit = null;
    }
  },
};
