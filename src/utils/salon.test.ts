import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getSalonOpenStatus,
  getAvailableCategories,
  getCategoryCounts,
  filterGalleryItems,
  wrapLightboxIndex,
  buildWhatsAppBooking,
} from './salon';
import { GALLERY_ITEMS } from '../data/salonData';

test('getSalonOpenStatus reflects SAST operating hours accurately', () => {
  // Tuesday 09:30 SAST (07:30 UTC) -> Open
  const tueOpen = new Date('2026-12-22T07:30:00Z');
  const statusOpen = getSalonOpenStatus(tueOpen);
  assert.equal(statusOpen.isOpen, true);
  assert.equal(statusOpen.label, 'Open now');
  assert.equal(statusOpen.detail, 'Closes at 6:00 pm today');

  // Sunday 12:00 SAST (10:00 UTC) -> Closed, opens Tuesday 8:00 am
  const sunClosed = new Date('2026-12-20T10:00:00Z');
  const statusSun = getSalonOpenStatus(sunClosed);
  assert.equal(statusSun.isOpen, false);
  assert.equal(statusSun.detail, 'Opens 8:00 am Tuesday');

  // Saturday 07:15 SAST (05:15 UTC) -> Open with holiday warning
  const satOpen = new Date('2026-12-26T05:15:00Z');
  const statusSat = getSalonOpenStatus(satOpen);
  assert.equal(statusSat.isOpen, true);
  assert.equal(statusSat.detail, 'Closes at 5:00 pm today');
  assert.equal(statusSat.hasHolidayWarning, true);

  // Thursday 18:10 SAST (16:10 UTC) -> Closed, opens 8:00 am tomorrow
  const thuAfter = new Date('2026-12-24T16:10:00Z');
  const statusThu = getSalonOpenStatus(thuAfter);
  assert.equal(statusThu.isOpen, false);
  assert.equal(statusThu.detail, 'Opens 8:00 am tomorrow');
});

test('gallery filtering and honest category counts match uploaded assets', () => {
  const categories = getAvailableCategories(GALLERY_ITEMS);
  assert.deepEqual(categories, ['All', 'Nails & Toes', 'Hair', 'Lashes']);

  const counts = getCategoryCounts(GALLERY_ITEMS);
  assert.equal(counts.All, 17);
  assert.equal(counts['Nails & Toes'], 10);
  assert.equal(counts.Hair, 6);
  assert.equal(counts.Lashes, 1);

  assert.equal(filterGalleryItems(GALLERY_ITEMS, 'All').length, 17);
  assert.equal(filterGalleryItems(GALLERY_ITEMS, 'Hair').length, 6);
  assert.equal(filterGalleryItems(GALLERY_ITEMS, 'Lashes').length, 1);
});

test('wrapLightboxIndex wraps safely in both directions', () => {
  assert.equal(wrapLightboxIndex(0, -1, 5), 4);
  assert.equal(wrapLightboxIndex(4, 1, 5), 0);
  assert.equal(wrapLightboxIndex(2, 1, 5), 3);
  assert.equal(wrapLightboxIndex(0, 1, 0), 0);
});

test('buildWhatsAppBooking validates required fields and encodes message', () => {
  const invalid = buildWhatsAppBooking({
    name: '   ',
    service: '',
    preferredDay: '',
    preferredTime: 'Flexible',
    note: '',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.name);
  assert.ok(invalid.errors.service);
  assert.ok(invalid.errors.preferredDay);
  assert.equal(invalid.whatsappUrl, '');

  const valid = buildWhatsAppBooking({
    name: 'Nandi',
    service: 'Nails & Toes',
    preferredDay: 'Friday',
    preferredTime: 'Morning (Opening – 11:30 am)',
    note: 'French tips with silver line',
  });
  assert.equal(valid.valid, true);
  assert.match(valid.whatsappUrl, /^https:\/\/wa\.me\/27731728925\?text=/);
  assert.ok(decodeURIComponent(valid.whatsappUrl).includes('Nandi'));
  assert.ok(decodeURIComponent(valid.whatsappUrl).includes('French tips with silver line'));
});
