import { TABLE_STAKES, validStake } from '../game/TableRules.js';

// Reused by both tables. A selection is local until the player requests a
// quote. The separate server quote still needs consent from every seat.
export function createStakePicker(prefix, redraw) {
  let wager = 0;
  let editing = false;
  let enabled = false;
  let custom = false;
  function render(canPlay, friends, locked = false) {
    enabled = canPlay;
    custom = enabled && friends;
    if (!enabled || !validStake(wager, custom)) wager = 0;
    if (!custom || locked) editing = false;
    const attr = 'data-' + prefix + '-wager';
    if (editing)
      return `<form class="tb-stakes" data-stake-edit>
        <label>好友局 <input inputmode="numeric" type="number" min="10" max="500" step="1" required aria-label="自定义柳币"
        value="${wager || ''}" placeholder="10–500"> 柳币</label>
        <button type="submit">选定</button><button type="button" data-stake-back>取消</button></form>`;
    const price = (
      value
    ) => `<button type="button" ${attr}="${value}" data-stake="${value}" aria-pressed="${value === wager}"
      ${locked ? 'disabled' : ''}>${value || '友谊局'}</button>`;
    return `<div class="tb-stakes" role="group" aria-label="每局输赢金额">
      ${enabled ? '<small>柳币</small>' : ''}${(enabled ? TABLE_STAKES : [0]).map(price).join('')}
      ${
        custom
          ? `<button type="button" data-stake-edit-open aria-pressed="${!validStake(wager)}" ${locked ? 'disabled' : ''}>
        ${validStake(wager) ? '自定义' : wager + ' · 改'}</button>`
          : ''
      }</div>`;
  }
  function bind(root) {
    root.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (!button || button.disabled) return;
      const d = button.dataset;
      if ('stake' in d) {
        const value = Number(d.stake);
        if (validStake(value) && (enabled || value === 0)) wager = value;
      } else if ('stakeEditOpen' in d && custom) editing = true;
      else if ('stakeBack' in d) editing = false;
      else return;
      e.stopPropagation();
      redraw();
      if (editing) root.querySelector('[data-stake-edit] input')?.select();
    });
    root.addEventListener('submit', (e) => {
      if (!e.target.matches('[data-stake-edit]')) return;
      e.preventDefault();
      const value = e.target.querySelector('input').valueAsNumber;
      if (!custom || !validStake(value, true) || value < 10) return;
      wager = value;
      editing = false;
      redraw();
    });
  }
  return {
    bind,
    render,
    get value() {
      return wager;
    },
    get editing() {
      return editing;
    },
    reset(value = 0) {
      wager = value;
      editing = false;
    },
  };
}
