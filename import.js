const $ = id => document.getElementById(id);
const store = chrome.storage.local;
const status = (t, bad) => { $('status').textContent = t; $('status').className = bad ? 'bad' : ''; };

async function importText(txt) {
  let incoming;
  try { incoming = toProfiles(JSON.parse(txt)); }
  catch (e) { return status(e instanceof SyntaxError ? 'That isn’t valid JSON. Check the file or pasted text.' : e.message, true); }
  const { profiles = {} } = await store.get('profiles');
  const names = Object.keys(incoming);
  await store.set({ profiles: Object.assign(profiles, incoming) });
  // One recording: make it the current one so Play works straight away
  if (names.length === 1) await store.set({ clicks: incoming[names[0]].clicks, settings: incoming[names[0]].settings });
  status(`Imported ${names.map(n => `“${n}”`).join(', ')}.` + (names.length === 1 ? ' It’s loaded: open the page and press Play.' : ' Load one from Profiles.'));
}

const readFile = async f => f && importText(await f.text());
$('file').onchange = e => readFile(e.target.files[0]);
$('go').onclick = () => importText($('paste').value);
const drop = $('drop');
drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); readFile(e.dataTransfer.files[0]); };
