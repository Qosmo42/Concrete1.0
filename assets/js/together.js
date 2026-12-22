/* Live "together" counter: days, hours, minutes and seconds since
   11 February 2025 (when Alex & Chloe started dating).
   The cells are built once and their text is updated every second. */

(function () {
  'use strict';

  var SHOW_SECONDS = true; // Set to false to go back to minutes only.
  var START = new Date(2025, 1, 11, 0, 0, 0); // month is 0-based: 1 = February

  var targets = document.querySelectorAll('[data-together]');
  if (!targets.length) return;

  // The units in display order: days, hours, minutes, and seconds unless
  // SHOW_SECONDS is false.
  var UNITS = [
    { key: 'days', ms: 86400000, pad: false },
    { key: 'hours', ms: 3600000, pad: true },
    { key: 'minutes', ms: 60000, pad: true },
    { key: 'seconds', ms: 1000, pad: true }
  ].slice(0, SHOW_SECONDS ? 4 : 3);

  function pad(value) {
    return value < 10 ? '0' + value : String(value);
  }

  // time is the elapsed milliseconds, so each unit is a column of it.
  function timeFor(unit, time) {
    return unit.key === 'days'
      ? Math.floor(time / unit.ms)
      : Math.floor(time / unit.ms) % (unit.key === 'hours' ? 24 : 60);
  }

  function labelFor(unit, value) {
    return unit.key === 'days' && value === 1 ? 'day' : unit.key;
  }

  function format(unit, value) {
    return unit.pad ? pad(value) : String(value);
  }

  // Build the cells once, then keep them and update only their text.
  // The structure (span.unit[data-unit] > span.num + span.label) is the
  // same as the page has always had.
  function build(target) {
    target.classList.remove('is-loading');
    // Clear the skeleton placeholder the page shipped with, so it does
    // not sit next to the cells (the old build replaced the whole target).
    target.replaceChildren();
    var cells = {};
    UNITS.forEach(function (unit) {
      var cell = document.createElement('span');
      cell.className = 'unit';
      cell.dataset.unit = unit.key;
      var num = document.createElement('span');
      num.className = 'num';
      var label = document.createElement('span');
      label.className = 'label';
      cell.append(num, label);
      target.appendChild(cell);
      cells[unit.key] = { num: num, label: label };
    });
    return cells;
  }

  var views = Array.from(targets).map(function (target) {
    return build(target);
  });

  function render() {
    // Render the real values straight away: the old count-up from zero
    // took 1.4s to settle on the true number, so the first thing the
    // user read was wrong. The seconds still tick every second below.
    var time = Math.max(0, Date.now() - START.getTime());
    views.forEach(function (cells) {
      UNITS.forEach(function (unit) {
        cells[unit.key].num.textContent = format(unit, timeFor(unit, time));
        cells[unit.key].label.textContent = labelFor(unit, timeFor(unit, time));
      });
    });
  }

  render();
  setInterval(render, SHOW_SECONDS ? 1000 : 30000);
})();
