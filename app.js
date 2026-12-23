const $ = id => document.getElementById(id);
const genres = ['All', 'Sci-Fi', 'Action', 'Drama', 'Comedy', 'Adventure', 'Fantasy', 'Mystery', 'Romance', 'Horror', 'Animation', 'Thriller', 'Crime', 'Family', 'Music', 'History', 'Documentary', 'Western', 'War', 'TV Movie'];
let state = { view: 'discover', genre: 'All', movies: [], mode: 'demo', title: '', request: 0 };
let catalog = [];
let saved = [];
try { saved = JSON.parse(localStorage.getItem('framefinder-watchlist') || '[]'); } catch (_) {}
if (!Array.isArray(saved)) saved = [];
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));

function artwork(movie, index) {
  const g = movie.genres[0];
  const palettes = {
    'Sci-Fi': ['#273558','#a45e67','#ffba86'], 'Action': ['#27354a','#5a7187','#f1a06f'],
    'Drama': ['#40314e','#a16a79','#f7bd8f'], 'Comedy': ['#71465a','#d98a79','#ffd09b'],
    'Adventure': ['#244953','#61928a','#f1c48a'], 'Fantasy': ['#342d59','#795b94','#e9a0a2'],
    'Mystery': ['#26394d','#586981','#d8a389'], 'Romance': ['#59354f','#bc7184','#ffd0a4'],
    'Horror': ['#27283a','#713e53','#eb826c'], 'Animation': ['#3c5263','#8ba39a','#ffd194'],
    'Thriller': ['#25344a','#596980','#e99577'], 'Crime': ['#30344a','#67647d','#e4a17e'],
    'Family': ['#365365','#8ca698','#ffd094'], 'Music': ['#543653','#a76580','#ffc493']
  };
  const [dark, mid, light] = palettes[g] || palettes.Drama;
  const id = 'art' + index;
  let scene = '';
  if (g === 'Sci-Fi' || g === 'Fantasy' || g === 'Animation') {
    scene = `<circle cx="210" cy="46" r="33" fill="${light}"/>
      <ellipse cx="210" cy="46" rx="55" ry="10" transform="rotate(-18 210 46)" fill="none" stroke="${light}" stroke-width="2" opacity=".75"/>
      <path d="M0 116 42 89 72 103 114 71 151 101 184 87 225 111 265 83 320 105V178H0Z" fill="${dark}" opacity=".72"/>
      <path d="M0 135 53 116 92 125 141 104 195 132 242 111 320 129V178H0Z" fill="${dark}"/> `;
  } else if (['Crime','Mystery','Thriller','Action','Horror'].includes(g)) {
    const buildings = Array.from({length: 13}, (_, i) => {
      const h = 26 + ((i * 37 + movie.title.length * 7) % 62);
      const x = i * 26 - 5;
      return `<rect x="${x}" y="${139-h}" width="23" height="${h+39}" fill="${dark}"/>
        <path d="M${x+5} ${145-h}v16m7-16v16m7-16v16" stroke="${light}" stroke-width="2" opacity=".48" stroke-dasharray="3 4"/>`;
    }).join('');
    scene = `<circle cx="235" cy="40" r="24" fill="${light}" opacity=".85"/>${buildings}
      <path d="M0 157 Q160 144 320 154V178H0Z" fill="${dark}"/>`;
  } else {
    scene = `<circle cx="221" cy="47" r="29" fill="${light}"/>
      <path d="M0 119 45 86 78 102 125 65 177 111 222 88 264 103 320 79V178H0Z" fill="${mid}"/>
      <path d="M0 131 40 111 89 126 138 99 198 132 247 108 320 124V178H0Z" fill="${dark}" opacity=".8"/>
      <path d="M0 151 Q70 126 143 147 T320 139V178H0Z" fill="${dark}"/>`;
  }
  return `<svg viewBox="0 0 320 178" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" x2="0.8" y1="0" y2="1"><stop stop-color="${dark}"/><stop offset="1" stop-color="${mid}"/></linearGradient></defs>
    <rect width="320" height="178" fill="url(#${id})"/>
    <g fill="${light}" opacity=".65"><circle cx="28" cy="25" r="1.3"/><circle cx="76" cy="39" r="1"/><circle cx="110" cy="17" r="1.4"/><circle cx="156" cy="48" r="1"/><circle cx="281" cy="19" r="1.1"/></g>
    ${scene}
    <path d="M0 168H320" stroke="${light}" opacity=".16"/></svg>`;
}

function isSaved(id) { return saved.some(m => m.id === id); }
function storeSaved() {
  try { localStorage.setItem('framefinder-watchlist', JSON.stringify(saved)); } catch (_) {}
  $('saved-count').textContent = saved.length;
}
function card(movie, index) {
  const id = escapeHtml(movie.id);
  const selected = isSaved(movie.id);
  const image = movie.poster
    ? `<img src="${escapeHtml(movie.poster)}" alt="" loading="lazy">`
    : artwork(movie, index);
  return `<article class="movie-card">
    <div class="art">${image}<span class="art-tag">${escapeHtml(movie.genres[0] || 'Movie')}</span>
      <button class="save ${selected ? 'saved' : ''}" data-save="${id}" aria-label="${selected ? 'Remove from' : 'Add to'} watchlist: ${escapeHtml(movie.title)}" aria-pressed="${selected}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v16l-6-4-6 4z" stroke-linejoin="round"/></svg>
      </button>
    </div>
    <div class="card-body"><h3 class="card-title">${escapeHtml(movie.title)}</h3>
      <div class="meta"><span>${escapeHtml(movie.year || '—')}</span><span>·</span><span class="rating">${movie.rating ? '★ ' + escapeHtml(movie.rating) : 'Unrated'}</span></div>
      <button class="similar" data-similar="${id}">Find similar <span aria-hidden="true">→</span></button>
    </div></article>`;
}
function render() {
  $('saved-count').textContent = saved.length;
  $('discover-nav').classList.toggle('active', state.view !== 'saved');
  $('saved-nav').classList.toggle('active', state.view === 'saved');
  $('section-kicker').textContent = state.view === 'saved' ? 'YOUR COLLECTION' : state.view === 'similar' ? 'RECOMMENDATIONS' : state.view === 'search' ? 'SEARCH' : 'THE COLLECTION';
  $('section-title').textContent = state.view === 'saved' ? 'Your watchlist' : state.view === 'similar' ? `Like ${state.title}` : state.view === 'search' ? `Results for “${state.title}”` : 'Explore movies';
  $('mode').textContent = state.mode === 'live' ? 'TMDB live' : state.mode === 'public' ? 'Public search' : 'Demo catalog';
  $('mode').classList.toggle('live', state.mode === 'live');
  const filterable = state.view === 'discover' || state.view === 'saved';
  $('filters').hidden = !filterable;
  $('filters').innerHTML = filterable ? genres.filter(g => g === 'All' || state.movies.some(m => m.genres.includes(g))).map(g =>
    `<button class="chip ${g === state.genre ? 'active' : ''}" data-genre="${escapeHtml(g)}" aria-pressed="${g === state.genre}">${escapeHtml(g)}</button>`).join('') : '';
  const visible = state.movies.filter(m => state.genre === 'All' || m.genres.includes(state.genre));
  $('grid').innerHTML = visible.map(card).join('');
  $('status').textContent = visible.length ? '' : state.view === 'saved' ? 'Your watchlist is empty. Save a movie using its bookmark.' : 'No movies found. Try another title.';
}
async function getData(url) {
  const response = await fetch(url);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}
function loading() {
  $('status').textContent = 'Loading movies…';
  $('grid').innerHTML = '';
}
function showError(error, request) {
  if (request === state.request) $('status').textContent = error.message;
}
async function discover() {
  const request = ++state.request;
  state.view = 'discover'; state.genre = 'All';
  loading();
  try {
    const data = await getData('/api/movies');
    if (request !== state.request) return;
    catalog = data.movies;
    state.movies = catalog; state.mode = data.mode;
    render();
    if (data.notice) $('status').textContent = data.notice;
  } catch (e) { showError(e, request); }
}
function showSaved() {
  ++state.request;
  state.view = 'saved'; state.genre = 'All'; state.movies = saved;
  render();
}
$('search-form').addEventListener('submit', async event => {
  event.preventDefault();
  const query = $('search').value.trim();
  if (!query) return;
  const request = ++state.request;
  state.view = 'search'; state.genre = 'All'; state.title = query; state.movies = [];
  render(); loading();
  try {
    const data = await getData('/api/search?q=' + encodeURIComponent(query));
    if (request !== state.request) return;
    state.movies = data.movies; render();
    if (data.notice) $('status').textContent = data.notice + ' Showing built-in matches.';
  } catch (e) { showError(e, request); }
});
$('discover-nav').addEventListener('click', discover);
$('saved-nav').addEventListener('click', showSaved);
$('filters').addEventListener('click', event => {
  const button = event.target.closest('[data-genre]');
  if (!button) return;
  state.genre = button.dataset.genre; render();
});
$('grid').addEventListener('click', async event => {
  const save = event.target.closest('[data-save]');
  if (save) {
    const id = save.dataset.save;
    const movie = state.movies.find(m => m.id === id);
    if (!movie) return;
    saved = isSaved(id) ? saved.filter(m => m.id !== id) : [...saved, movie];
    storeSaved();
    if (state.view === 'saved') state.movies = saved;
    render();
    return;
  }
  const similar = event.target.closest('[data-similar]');
  if (!similar) return;
  const movie = state.movies.find(m => m.id === similar.dataset.similar);
  if (!movie) return;
  const request = ++state.request;
  state.view = 'similar'; state.genre = 'All'; state.title = movie.title; state.movies = [];
  render(); loading();
  try {
    const data = await getData('/api/recommend?id=' + encodeURIComponent(movie.id));
    if (request !== state.request) return;
    state.movies = data.movies; render();
    if (!data.movies.length) $('status').textContent = 'No similar movies found.';
    document.querySelector('.collection').scrollIntoView({behavior:'smooth', block:'start'});
  } catch (e) { showError(e, request); }
});
storeSaved();
discover();
