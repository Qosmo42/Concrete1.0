import { createNoteWalk, neighbourMoment, findPaperBoat } from './NotesWalk.js';
import { NOTE_LABELS } from './NotesTitles.js';
import { cityNotesSummary } from './CityNotes.js';
import { createRiverLetter } from '../map/urban/RiverLetter.js';

export function createCityNotebook({ lib, player, city, progressStore: store, sound, toast, open, blocked }) {
  const walk = createNoteWalk(store, record);
  let boat = null;
  const reset = store.onChange((p, meta) => {
    if (meta?.reason === 'hydrateFromServer' || meta?.reason === 'reset') {
      walk.clear();
      city.piano?.clear();
    }
  });

  function record(id) {
    if (!id || store.hasCityNote(id)) return false;
    const before = cityNotesSummary(store.getCityNotes());
    if (!store.noteMoment(id)) return false;
    const after = cityNotesSummary(store.getCityNotes());
    const next = after.titles.find((t) => !before.titles.includes(t));
    const reminder = next ? '新称号「' + next + '」' : after.moments === 1 ? '在生活中心翻阅' : '已写进柳州手记';
    toast(NOTE_LABELS[id] + ' · ' + reminder, 3150);
    return true;
  }

  function onMusic(moment) {
    if (moment === 'keys') toast('四个音了！再试试走完两端的琴键');
    if (moment === 'octave' && !record(moment)) toast('八个琴键都点亮过了');
    if (moment === 'duet' && !record(moment)) toast('合奏成功 · 两个人的脚步就是和声');
  }

  function prompt() {
    const page = findPaperBoat(player.position);
    if (!page || blocked()) return null;
    const found = store.hasCityNote(page.id);
    return {
      id: 'river-letter',
      key: 'F',
      label: found ? '重读纸船里的信' : '展开纸船 · 读一封信',
      execute: () => {
        if (blocked() || player.mode !== 'foot' || page !== findPaperBoat(player.position)) return false;
        const first = store.noteMoment(page.id);
        if (first) sound?.playScenicChime?.('telescope');
        return open('notes', { place: page.place, letter: true, first });
      },
    };
  }
  function update(dt, elapsed, outdoors, peers) {
    const active = outdoors && player.enabled;
    if (!boat && active) boat = createRiverLetter(city.city, lib);
    boat?.update(elapsed, active ? player.position : null, store);
    player.setFocusProp(boat?.inFocus);
    walk.update(dt, player, active);
    if (active) city.piano?.update(dt, player, peers, sound, onMusic);
    else city.piano?.clear();
  }
  return {
    update,
    prompt,
    record,
    walk: walk.read,
    onGreet: (person) => record(neighbourMoment(person?.id)),
    dispose: reset,
  };
}
