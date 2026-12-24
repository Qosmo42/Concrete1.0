// 首次启动引导：六屏说清主要功能怎么用：专注、任务、倒数日、便签、小森林、挑战中心。
// 只在 settings.app.guideSeen 为 false 时出现；设置页可以重新打开。
import { el } from './dom.js';
import { icon } from './icons.js';

const STEPS = [
  {
    icon: 'timer',
    title: '专注：一次只做一件事',
    body: '专注页是主入口。选一个任务，按空格或点开始就能计时；预设是 50 分钟专注 + 10 分钟休息，也可以在底部改成自己的节奏。专注页还能换背景、开白噪音，让这段时间只属于眼前这件事。',
    tip: '中途停止只要超过 1 分钟，也会按实际时长记下来。',
  },
  {
    icon: 'tasks',
    title: '任务：把要做的事排清楚',
    body: '任务页可以写标题、选标签、安排到今天或明天，也能按本周 / 全部、进行中 / 已完成筛选。大任务适合拆成几条小任务；每天或每周固定要做的事，可以建成重复任务，到点自动出现。',
    tip: '任务卡片上可以直接开专注，专注分钟和番茄数会自动记回这条任务。',
  },
  {
    icon: 'calendar',
    title: '倒数日：重要日期别靠脑子记',
    body: '项目截止、会议汇报、交付节点、阶段检查、重要约会都可以放进倒数日。支持连续多天和每年重复，列表会按「即将到来 / 已经过去」排好，最近的一个节点始终摆在最上面。',
    tip: '常用事项有快捷标题，点一下就能填好，不用每次重新想措辞。',
  },
  {
    icon: 'note',
    title: '便签：想到什么先记下来',
    body: '阅读时的疑问、项目里的参数、突然想到的一句话，都可以先丢进便签。支持轻量 Markdown、置顶和搜索，Ctrl + Enter 直接保存；需要一直看着的内容，可以打开悬浮小窗。',
    tip: '便签只保存在本机，不进统计，也不会上传。',
  },
  {
    icon: 'tree',
    title: '小森林：专注会浇灌植物',
    body: '小森林每天给一颗当季种子，同时只养一株正在生长的植物。专注分钟会累加生长进度，花草一般 1–2 天、树 2–4 天长成，长成后自动收进图鉴。花草花园、溪畔花圃和两座树木园都能自己摆位置，拖到空格即可。',
    tip: '进度会随每次保存落盘，关掉应用再打开不会丢。',
  },
  {
    icon: 'trophy',
    title: '挑战中心：把长期坚持变成奖励',
    body: '小森林里的「挑战中心」集中放长期挑战和段位赛：累计专注、连续天数、时间段专注等 13 类挑战都能在这里看进度、领奖励；段位赛按本赛季专注时长升段，奖励会变成种子包或每日礼物。',
    tip: '种子包先存着，等花园有空地再种；每日礼物可以逐份打开。',
  },
];

export function showGuide({ onDone } = {}) {
  const host = document.getElementById('dialog-host');
  if (!host) { if (onDone) onDone(); return; }

  let index = 0;
  host.innerHTML = '';
  const cardHost = el('div', { class: 'guide-card' });
  const dots = el('div', { class: 'guide-dots' });
  const prevBtn = el('button', { class: 'btn btn-ghost btn-sm', text: '上一步' });
  const nextBtn = el('button', { class: 'btn btn-primary btn-sm', text: '下一步' });
  const skipBtn = el('button', { class: 'btn btn-ghost btn-sm', text: '直接开始' });

  const close = () => {
    host.hidden = true;
    host.innerHTML = '';
    document.removeEventListener('keydown', onKey);
    if (onDone) onDone();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };

  function renderStep() {
    const step = STEPS[index];
    cardHost.innerHTML = '';
    cardHost.append(el('div', { class: 'guide-step' }, [
      el('span', { class: 'guide-ico', html: icon(step.icon) }),
      el('div', { class: 'guide-text' }, [
        el('h3', { text: step.title }),
        el('p', { text: step.body }),
        el('p', { class: 'guide-tip', text: step.tip }),
      ]),
    ]));
    dots.innerHTML = '';
    for (let i = 0; i < STEPS.length; i++) dots.append(el('i', { class: 'guide-dot' + (i === index ? ' is-on' : '') }));
    prevBtn.style.visibility = index === 0 ? 'hidden' : 'visible';
    nextBtn.textContent = index === STEPS.length - 1 ? '开始使用' : '下一步';
  }

  prevBtn.addEventListener('click', () => { if (index > 0) { index--; renderStep(); } });
  nextBtn.addEventListener('click', () => {
    if (index < STEPS.length - 1) { index++; renderStep(); return; }
    close();
  });
  skipBtn.addEventListener('click', close);

  host.append(el('div', { class: 'dialog guide-dialog' }, [
    el('div', { class: 'guide-head' }, [
      el('span', { class: 'guide-brand', text: 'TomaPlan' }),
      el('span', { class: 'guide-sub', text: '第一次使用，六个模块一次看懂' }),
    ]),
    cardHost,
    el('div', { class: 'guide-foot' }, [
      dots,
      el('div', { class: 'guide-actions' }, [skipBtn, prevBtn, nextBtn]),
    ]),
  ]));
  host.hidden = false;
  document.addEventListener('keydown', onKey);
  renderStep();
  setTimeout(() => nextBtn.focus(), 40);
}
