const icons = {
  trail: '<path d="M2.5 4.5l5-2 5 2 5-2v13l-5 2-5-2-5 2zM7.5 2.5v13m5-11v13"/>',
  letter: '<rect x="2" y="4" width="16" height="12" rx="2"/><path d="m3 5 7 5.5L17 5m-14 10 4.5-5M17 15l-4.5-5"/>',
  boat: '<path d="M2 10.5 10 13l8-2.5-4.5 5.8h-7zM4 11l6-7 5.5 7M10 4v9"/>',
  badge:
    '<circle cx="10" cy="7.3" r="5"/><path d="m6.6 11-2.1 6.5 3.7-1.4 2.1 2 1.2-5.9m2-.9 2.5 6.1-4-1.2m-3.8-9 1.3 1.5 2.7-2.8"/>',
  compass: '<path d="M16.8 2.5 11.5 17l-2-6.5L3 8z"/>',
  step: '<path d="m7.2 4.5 5.6 5.5-5.6 5.5"/>',
  tick: '<path d="m3 10 4.5 4.5L17 5.3"/>',
  clock: '<circle cx="10" cy="10" r="7.5"/><path d="M10 5.7V10l3 2"/>',
  goal: '<path d="M4 18V3c5-3 7 3 12 0v9c-5 3-7-3-12 0"/>',
  sun: '<circle cx="10" cy="10" r="3.6"/><path d="M10 1v2m0 14v2M1 10h2m14 0h2M3.6 3.6 5 5m10 10 1.4 1.4m0-12.8L15 5M5 15l-1.4 1.4"/>',
  people:
    '<circle cx="7.6" cy="6" r="3.2"/><path d="M1.6 17a6 5.5 0 0 1 12 0M14 3a3.1 3.1 0 0 1 0 6M14.9 12a5 5 0 0 1 3.5 5"/>',
  page: '<path d="M3.5 3.5h13v13h-13zM7 3v4m6-4v4m-9.5 0h13M7 10h2m2 0h2M7 13h2"/>',
};
export function glyph(name) {
  return (
    '<svg class="jn-ico" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    (icons[name] || '') +
    '</svg>'
  );
}
