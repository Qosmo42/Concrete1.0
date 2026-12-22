import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildShuffledOrder,
  filterTracks,
  formatFileSize,
  formatTime,
  formatTotalDuration,
  getActiveLyricIndex,
  getNextTrackId,
  getPreviousTrackId,
  isSupportedAudioFile,
  parseFilenameMetadata,
  parseLrc,
  reorderArray,
  sortTracks,
} from './formatters';
import { Track } from '../types';

function makeTrack(overrides: Partial<Track>): Track {
  return {
    id: overrides.id ?? 't1',
    fileName: overrides.fileName ?? 'song.mp3',
    title: overrides.title ?? 'Song',
    artist: overrides.artist ?? 'Artist',
    album: overrides.album ?? 'Album',
    genre: overrides.genre ?? 'Pop',
    duration: overrides.duration ?? 180,
    fileBlob: new Blob(['audio'], { type: 'audio/mpeg' }),
    dateAdded: overrides.dateAdded ?? 1000,
    isFavorite: overrides.isFavorite ?? false,
  };
}

test('formatTime formats seconds cleanly into mm:ss and h:mm:ss', () => {
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(7), '00:07');
  assert.equal(formatTime(125), '02:05');
  assert.equal(formatTime(3661), '1:01:01');
  assert.equal(formatTime(-10), '00:00');
  assert.equal(formatTime(Number.NaN), '00:00');
});

test('formatTotalDuration and formatFileSize produce readable summaries', () => {
  assert.equal(formatTotalDuration(45), '45 sec');
  assert.equal(formatTotalDuration(130), '2 min 10 sec');
  assert.equal(formatTotalDuration(3720), '1 hr 2 min');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(formatFileSize(5 * 1024 * 1024), '5.0 MB');
});

test('isSupportedAudioFile accepts all requested audio extensions and rejects non-audio', () => {
  for (const ext of ['.mp3', '.wav', '.flac', '.m4a', '.aac', '.ogg', '.opus']) {
    assert.equal(isSupportedAudioFile({ name: `track${ext}` }), true);
  }
  assert.equal(isSupportedAudioFile({ name: 'notes.txt', type: 'text/plain' }), false);
  assert.equal(isSupportedAudioFile({ name: 'cover.jpg', type: 'image/jpeg' }), false);
});

test('parseFilenameMetadata extracts artist and title with track-number cleanup', () => {
  assert.deepEqual(parseFilenameMetadata('01 - Daft Punk - Digital Love.mp3'), {
    artist: 'Daft Punk',
    title: 'Digital Love',
  });
  assert.deepEqual(parseFilenameMetadata('Midnight Tape.wav'), {
    artist: 'Unknown Artist',
    title: 'Midnight Tape',
  });
});

test('parseLrc parses synced timestamps, sorts multiple tags, and finds active line', () => {
  const raw = [
    '[ti:Sample]',
    '[00:05.00][00:15.50]Repeated chorus',
    '[00:01.25]Opening verse',
  ].join('\n');

  const parsed = parseLrc(raw, 'sample.lrc');
  assert.equal(parsed.isSynced, true);
  assert.equal(parsed.lines.length, 3);
  assert.equal(parsed.lines[0].text, 'Opening verse');
  assert.equal(parsed.lines[1].text, 'Repeated chorus');
  assert.equal(parsed.lines[2].time, 15.5);

  assert.equal(getActiveLyricIndex(parsed.lines, 0.2), -1);
  assert.equal(getActiveLyricIndex(parsed.lines, 2.0), 0);
  assert.equal(getActiveLyricIndex(parsed.lines, 6.0), 1);
  assert.equal(getActiveLyricIndex(parsed.lines, 16.0), 2);
});

test('sortTracks and filterTracks handle columns and search queries accurately', () => {
  const tracks = [
    makeTrack({ id: '1', title: 'Zephyr', artist: 'Bora', album: 'Skies', duration: 210 }),
    makeTrack({ id: '2', title: 'Amber', artist: 'Aria', album: 'Dusk', duration: 120 }),
    makeTrack({ id: '3', title: 'Nocturne', artist: 'Ciro', album: 'Amber Nights', duration: 300 }),
  ];

  const byTitleAsc = sortTracks(tracks, 'title', 'asc');
  assert.deepEqual(byTitleAsc.map((t) => t.id), ['2', '3', '1']);

  const byDurDesc = sortTracks(tracks, 'duration', 'desc');
  assert.deepEqual(byDurDesc.map((t) => t.id), ['3', '1', '2']);

  const filtered = filterTracks(tracks, 'amber');
  assert.deepEqual(filtered.map((t) => t.id), ['2', '3']);
});

test('reorderArray and shuffle/repeat queue helpers behave deterministically', () => {
  assert.deepEqual(reorderArray(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);

  const shuffled = buildShuffledOrder(['a', 'b', 'c', 'd'], 'c', () => 0.4);
  assert.equal(shuffled[0], 'c');
  assert.equal(shuffled.length, 4);

  assert.equal(getNextTrackId(['a', 'b', 'c'], 'b', 'off', true), 'c');
  assert.equal(getNextTrackId(['a', 'b', 'c'], 'c', 'off', true), null);
  assert.equal(getNextTrackId(['a', 'b', 'c'], 'c', 'all', true), 'a');
  assert.equal(getNextTrackId(['a', 'b', 'c'], 'b', 'one', true), 'b');
  assert.equal(getNextTrackId(['a', 'b', 'c'], 'b', 'one', false), 'c');

  assert.equal(getPreviousTrackId(['a', 'b', 'c'], 'a', 'all'), 'c');
  assert.equal(getPreviousTrackId(['a', 'b', 'c'], 'b', 'off'), 'a');
});
