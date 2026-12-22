import { useState } from 'react';

export function localDay(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

const groups = { gratitude: ['smile','grateful','self'], thoughts: ['journal'] };
const fields = [...groups.gratitude, ...groups.thoughts];
const keyFor = day => 'little-pause-' + day;

function load(day) {
  const record = JSON.parse(localStorage.getItem(keyFor(day)) || '{}');
  if (!record || typeof record !== 'object' || Array.isArray(record)) throw Error('Invalid entry');
  return record;
}

export function read(day) {
  try {
    const record = load(day);
    const entry = {}, draft = {};
    for (const field of [...fields,'mood']) {
      if (typeof record[field] === 'string') entry[field] = record[field];
      if (typeof record.draft?.[field] === 'string') draft[field] = record.draft[field];
    }
    return { entry, draft, status: 'Your words stay in this browser.' };
  } catch {
    return { entry: {}, draft: {}, status: 'Storage unavailable. Keep a copy of your words.' };
  }
}

export default function useJournal() {
  const [date, setDate] = useState(localDay);
  const [data, setData] = useState(() => read(localDay()));

  function update(field, value) {
    const draft = { ...data.draft, [field]: value };
    try {
      const record = load(date);
      record.draft = { ...record.draft, [field]: value };
      localStorage.setItem(keyFor(date), JSON.stringify(record));
      setData({draft, status:'Draft saved in this browser.'});
    } catch {
      setData({draft, status:'Could not save draft. Keep a copy of your words.'});
    }
  }

  function save(tab) {
    const active = groups[tab];
    if (!active.some(field => data.draft[field]?.trim())) {
      setData({...data, status:'Write a few words to add a page to your book.'});
      return false;
    }
    try {
      const record = load(date);
      const draft = {...data.draft};
      // Commit the active form and clear its draft in one storage write.
      for (const field of active) {
        const text = draft[field]?.trim();
        if (text) record[field] = [record[field],text].filter(Boolean).join('\n\n');
        delete draft[field];
        if (record.draft) delete record.draft[field];
      }
      if (!hasWords(record.draft)) delete record.draft;
      localStorage.setItem(keyFor(date), JSON.stringify(record));
      setData({draft, status:'Saved to My book.'});
      return true;
    } catch {
      setData({...data, status:'Could not save. Your draft is still here.'});
      return false;
    }
  }

  function deletePage(page, selected) {
    const record = load(page.day);
    if (selected.some(field => record[field] !== page[field])) throw Error('Page changed');
    for (const field of selected) delete record[field];
    if (Object.keys(record).length) localStorage.setItem(keyFor(page.day), JSON.stringify(record));
    else localStorage.removeItem(keyFor(page.day));
    if (page.day === date) setData({...data,status:'Page deleted.'});
  }

  function changeDate(next) {
    if (!next) return;
    setDate(next);
    setData(read(next));
  }
  return {date, entry:data.draft, status:data.status, deletePage, changeDate, save, update};
}

export function hasWords(entry) {
  return fields.some(field => entry?.[field]?.trim());
}
