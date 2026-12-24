// Printed artwork is cosmetic. Keep these numbers out of ownership, pricing
// and network state. The garage and speed camera can show the same artwork.
export const bikePlateCodes = Object.freeze({
  supercub: 'A110C',
  vespa: 'V150S',
  cb400: 'C400F',
  fatboy: 'F1800',
  ninjah2: 'H200R',
});

export const modelPlates = Object.freeze({
  ninebot: '桂B·09266',
  miniev: '桂B·D50888',
  ae86: '桂B·AE86',
  e100: '桂B·D03100',
  yepcamp: '桂B·D07218',
  nightvan: '桂B·G5817',
  flowertruck: '桂B·H0520',
  rx7: '桂B·FD307',
  r34: '桂B·R3402',
  countach: '桂B·LP400',
  nvision74: '桂B·N0074',
  citymoto: '桂B·CT081',
  silvershuttle: '桂B·Y3001',
  ...Object.fromEntries(Object.entries(bikePlateCodes).map(([id, number]) => [id, '桂B·' + number])),
});

export function modelPlateStyle(id) {
  if (Object.hasOwn(bikePlateCodes, id)) return 'motorcycle';
  if (id === 'ae86') return 'panda';
  if (['miniev', 'ninebot', 'e100', 'yepcamp'].includes(id)) return 'emerald_gold';
  return 'blue';
}

// Current saves store the active number as a string and its style in the
// owned record. Some preview adapters provide a complete object instead.
export function readVehiclePlate(store, id) {
  const active = id && store?.getActivePlate?.(id);
  if (!active) return { plateText: '', plateStyle: 'blue' };
  const plateText = typeof active === 'string' ? active : String(active.text || active.plateText || '');
  const record =
    typeof active === 'string' ? store?.getOwnedPlates?.()?.find((p) => p?.plateText === active) : active;
  return { plateText, plateStyle: String(record?.style || record?.plateStyle || 'blue') };
}
