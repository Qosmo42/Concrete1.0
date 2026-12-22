/* Special-day reminders (shell only).
   - An in-app banner for the nearest special day, shown within a week of it (or
     the person's heads-up setting, whichever is longer).
   - A browser notification, once per reminder, when permission is granted and the
     person's reminder time has passed.
   Dates come from window.CHLOE_ALEX_SPECIAL_DATES (special-dates.js).
   Preferences come from the 'charlotte-preferences' event and
   GET /api/question-room?view=preferences. Banner styles live in site-bundle.css.

   The pure helpers (date maths, banner text, notification keys) are exposed as
   window.SiteReminders, and via module.exports under Node, so tests can check
   them without a DOM. */

(function (root) {
  'use strict';

  const CHECK_EVERY_MS = 60 * 1000;
  const BANNER_MIN_DAYS = 7;
  const DAY_MS = 86400000;
  const DEFAULT_REMINDER_TIME = '09:00';

  // --- Pure helpers ---------------------------------------------------------

  function dateKeyOf(date) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  // Each special date with its next occurrence (`target`) and the whole days
  // until it (`days`), nearest first. A date earlier than today rolls to next year.
  function upcomingDates(dates, now) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return dates.map((item) => {
      const [month, day] = item.date.split('-').map(Number);
      let target = new Date(now.getFullYear(), month - 1, day);
      if (target < today) target = new Date(now.getFullYear() + 1, month - 1, day);
      return { ...item, target, days: Math.round((target - today) / DAY_MS) };
    }).sort((a, b) => a.days - b.days);
  }

  function leadDaysOf(preferences) {
    return Number(preferences.reminderLeadDays) || 0;
  }

  // The banner shows within a week of the date, or the heads-up setting,
  // whichever is longer.
  function shouldShowBanner(nearest, lead) {
    return Boolean(nearest) && nearest.days <= Math.max(lead, BANNER_MIN_DAYS);
  }

  function bannerWhen(days) {
    if (days === 0) return 'Today is our special day';
    if (days === 1) return 'Tomorrow is our special day';
    return `Our special day is in ${days} days`;
  }

  function bannerHeadline(item) {
    return `${bannerWhen(item.days)}: ${item.title}`;
  }

  function bannerHref(item) {
    return `calendar.html#${dateKeyOf(item.target)}`;
  }

  // Minutes after midnight for an "HH:MM" reminder time (default 09:00).
  function minutesOfTime(time) {
    const [hour, minute] = (time || DEFAULT_REMINDER_TIME).split(':').map(Number);
    return hour * 60 + minute;
  }

  // True while the day's reminder time has not been reached yet.
  function isBeforeReminderTime(now, time) {
    return now.getHours() * 60 + now.getMinutes() < minutesOfTime(time);
  }

  // Days-before values that fire a notification: the day itself and the lead.
  function reminderOffsets(lead) {
    return [...new Set([0, lead])];
  }

  // localStorage key that records a notification as already shown.
  function reminderKey(user, item) {
    return `charlotte-reminder-shown-${user}-${item.id}-${item.target.getFullYear()}-${item.days}`;
  }

  function reminderDescription(item) {
    return item.days === 0 ? `${item.title} is today` : `${item.title} is in ${item.days} days`;
  }

  function reminderTitle(item) {
    return `${item.icon} ${reminderDescription(item)}`;
  }

  const api = {
    CHECK_EVERY_MS,
    BANNER_MIN_DAYS,
    dateKeyOf,
    upcomingDates,
    leadDaysOf,
    shouldShowBanner,
    bannerWhen,
    bannerHeadline,
    bannerHref,
    minutesOfTime,
    isBeforeReminderTime,
    reminderOffsets,
    reminderKey,
    reminderDescription,
    reminderTitle
  };

  root.SiteReminders = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  // --- Browser wiring -------------------------------------------------------

  if (typeof document === 'undefined' || typeof localStorage === 'undefined') return;

  const user = localStorage.getItem('charlotte-user');
  const dates = window.CHLOE_ALEX_SPECIAL_DATES || [];
  if (!user || !dates.length) return;

  let preferences = { reminderLeadDays: 1, reminderTime: DEFAULT_REMINDER_TIME };

  // The banner is created once and shown/hidden by check().
  const banner = document.createElement('a');
  banner.id = 'special-date-reminder';
  banner.hidden = true;
  banner.innerHTML = '<span class="special-date-icon"></span><span class="special-date-copy"><strong></strong><small></small></span><span aria-hidden="true">›</span>';
  document.body.append(banner);

  function showBanner(item) {
    banner.href = bannerHref(item);
    banner.querySelector('.special-date-icon').textContent = item.icon;
    banner.querySelector('strong').textContent = bannerHeadline(item);
    banner.querySelector('small').textContent = 'Our reminder is here whenever we open the site.';
    banner.hidden = false;
  }

  function notify(item) {
    const key = reminderKey(user, item);
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, 'shown');
    try {
      new Notification(reminderTitle(item), { body: 'A little heads-up for our special day 💛', tag: key });
    } catch (error) {
      // A browser that refuses the notification should not log an error.
    }
  }

  function check() {
    const now = new Date();
    const items = upcomingDates(dates, now);
    const lead = leadDaysOf(preferences);
    if (shouldShowBanner(items[0], lead)) showBanner(items[0]);
    else banner.hidden = true;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (isBeforeReminderTime(now, preferences.reminderTime)) return;
    const offsets = reminderOffsets(lead);
    items.forEach((item) => {
      if (offsets.includes(item.days)) notify(item);
    });
  }

  window.addEventListener('charlotte-preferences', (event) => {
    preferences = { ...preferences, ...(event.detail || {}) };
    check();
  });

  fetch('/api/question-room?view=preferences&user=' + encodeURIComponent(user), { cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : null))
    .then((value) => { if (value) preferences = { ...preferences, ...value }; check(); })
    .catch(() => { check(); });

  check();
  setInterval(check, CHECK_EVERY_MS);
})(typeof globalThis !== 'undefined' ? globalThis : this);
