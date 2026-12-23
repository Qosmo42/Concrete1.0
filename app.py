"""FrameFinder — a small content-based movie recommender."""
import json
import os
import re
import sys
import threading
import webbrowser
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
GENRES = {12: 'Adventure', 16: 'Animation', 18: 'Drama', 27: 'Horror',
          28: 'Action', 35: 'Comedy', 80: 'Crime', 878: 'Sci-Fi',
          9648: 'Mystery', 10749: 'Romance', 53: 'Thriller', 14: 'Fantasy',
          10751: 'Family', 36: 'History', 99: 'Documentary', 10402: 'Music', 37: 'Western', 10752: 'War', 10770: 'TV Movie'}


def movie(id, title, year, rating, genres, tags, overview):
    return dict(id=f'demo-{id}', title=title, year=year, rating=rating,
                genres=genres, tags=tags.split(), overview=overview, poster=None)


CATALOG = [
    movie(1, 'Interstellar', '2014', 8.7, ['Sci-Fi', 'Adventure', 'Drama'], 'space time planets family', 'A team of explorers travels through a wormhole to find a new home for humanity.'),
    movie(2, 'Inception', '2010', 8.4, ['Sci-Fi', 'Thriller', 'Action'], 'dream mind time heist', 'A skilled thief enters dreams to plant an idea in someone’s mind.'),
    movie(3, 'The Martian', '2015', 8.0, ['Sci-Fi', 'Adventure', 'Drama'], 'space planets survival science', 'An astronaut stranded on Mars uses science to survive.'),
    movie(4, 'Arrival', '2016', 7.9, ['Sci-Fi', 'Drama', 'Mystery'], 'space time aliens language', 'A linguist tries to communicate with mysterious visitors from space.'),
    movie(5, 'Blade Runner 2049', '2017', 8.0, ['Sci-Fi', 'Thriller', 'Drama'], 'future detective robots mystery', 'A detective uncovers a secret that could change society.'),
    movie(6, 'The Grand Budapest Hotel', '2014', 8.1, ['Comedy', 'Adventure', 'Drama'], 'hotel friendship heist history', 'A concierge and his young protégé become caught up in a stolen painting and a family fortune.'),
    movie(7, 'Spirited Away', '2001', 8.6, ['Animation', 'Fantasy', 'Adventure'], 'magic spirits family journey', 'A girl enters a world of spirits and must find a way to save her parents.'),
    movie(8, 'Knives Out', '2019', 7.9, ['Mystery', 'Crime', 'Comedy'], 'detective murder family investigation', 'A detective investigates the mysterious death of a famous novelist.'),
    movie(9, 'The Dark Knight', '2008', 9.0, ['Action', 'Crime', 'Thriller'], 'city detective superhero crime', 'Batman faces a criminal mastermind who throws Gotham into chaos.'),
    movie(10, 'La La Land', '2016', 8.0, ['Romance', 'Music', 'Drama'], 'love jazz dream city', 'A jazz pianist and an aspiring actress fall in love in Los Angeles.'),
    movie(11, 'The Lord of the Rings: The Fellowship of the Ring', '2001', 8.9, ['Fantasy', 'Adventure', 'Action'], 'magic journey friendship quest', 'A young hobbit sets out with companions to destroy a powerful ring.'),
    movie(12, 'Get Out', '2017', 7.7, ['Horror', 'Mystery', 'Thriller'], 'suspense family secrets', 'A visit to his girlfriend’s family reveals unsettling secrets.'),
    movie(13, 'The Matrix', '1999', 8.7, ['Sci-Fi', 'Action', 'Thriller'], 'future mind robots reality', 'A hacker discovers that his world is a simulation.'),
    movie(14, 'Paddington 2', '2017', 7.8, ['Comedy', 'Family', 'Adventure'], 'friendship london kindness', 'A kindhearted bear gets caught up in a mystery over a stolen book.'),
    movie(15, 'Pride & Prejudice', '2005', 7.8, ['Romance', 'Drama'], 'love family history', 'Elizabeth Bennet and Mr. Darcy challenge their first impressions.'),
    movie(16, 'The Shining', '1980', 8.4, ['Horror', 'Thriller', 'Mystery'], 'hotel suspense family spirits', 'A winter caretaker and his family settle into an isolated hotel.'),
    movie(17, 'Iron Man', '2008', 7.9, ['Action', 'Adventure', 'Sci-Fi'], 'superhero technology robots inventor', 'An inventor builds a powered suit and becomes a superhero.'),
    movie(18, 'Iron Man 2', '2010', 7.0, ['Action', 'Adventure', 'Sci-Fi'], 'superhero technology robots inventor', 'Tony Stark faces new rivals as he struggles with the demands of being Iron Man.'),
    movie(19, 'Iron Man 3', '2013', 7.1, ['Action', 'Adventure', 'Sci-Fi'], 'superhero technology inventor', 'Tony Stark faces a dangerous enemy and rebuilds his life.'),
    movie(20, 'The Avengers', '2012', 8.0, ['Action', 'Adventure', 'Sci-Fi'], 'superhero team aliens technology', 'A team of superheroes comes together to defend Earth.'),
    movie(21, 'Avengers: Infinity War', '2018', 8.4, ['Action', 'Adventure', 'Sci-Fi'], 'superhero team aliens space', 'The Avengers unite against a powerful cosmic threat.'),
    movie(22, 'Avengers: Endgame', '2019', 8.4, ['Action', 'Adventure', 'Sci-Fi'], 'superhero team time space', 'The remaining Avengers work together to restore what was lost.'),
    movie(23, 'Spider-Man: Homecoming', '2017', 7.4, ['Action', 'Adventure', 'Sci-Fi'], 'superhero technology friendship school', 'Peter Parker balances school life with becoming a superhero.'),
    movie(24, 'Black Panther', '2018', 7.3, ['Action', 'Adventure', 'Sci-Fi'], 'superhero technology king', 'T’Challa returns to Wakanda to take his place as king.'),
]


def read_token():
    token = os.environ.get('TMDB_TOKEN', '').strip()
    if token:
        return token
    config = ROOT / 'settings.json'
    if config.exists():
        try:
            return str(json.loads(config.read_text(encoding='utf-8')).get('tmdb_token', '')).strip()
        except (ValueError, OSError, AttributeError):
            pass
    return ''


@lru_cache(maxsize=64)
def tmdb(path, params=()):
    token = read_token()
    if not token:
        raise ValueError('Add a TMDB read access token in settings.json to use live search.')
    url = 'https://api.themoviedb.org/3/' + path
    if params:
        url += '?' + urlencode(params)
    request = Request(url, headers={'Authorization': 'Bearer ' + token, 'Accept': 'application/json'})
    try:
        with urlopen(request, timeout=8) as response:
            return json.load(response)
    except (HTTPError, URLError, TimeoutError, ValueError) as exc:
        raise ValueError('TMDB is unavailable or the token is invalid. Check settings and try again.') from exc


def normalize(item):
    poster = item.get('poster_path')
    return dict(id=str(item['id']), title=item.get('title', 'Untitled'),
                year=(item.get('release_date') or '')[:4], rating=round(item.get('vote_average') or 0, 1),
                genres=[GENRES[g] for g in item.get('genre_ids', []) if g in GENRES],
                tags=[], overview=item.get('overview') or '',
                poster='https://image.tmdb.org/t/p/w500' + poster if poster and poster.startswith('/') else None)


def search_local(query):
    return [m for m in CATALOG if query.casefold() in m['title'].casefold()]


@lru_cache(maxsize=128)
def wikidata(params):
    """Read public Wikidata records. Parameters are an immutable tuple for caching."""
    url = 'https://www.wikidata.org/w/api.php?' + urlencode(params)
    request = Request(url, headers={'User-Agent': 'FrameFinderClassDemo/1.0', 'Accept': 'application/json'})
    try:
        with urlopen(request, timeout=8) as response:
            data = json.load(response)
        if 'error' in data:
            raise ValueError('Wikidata query failed.')
        return data
    except (HTTPError, URLError, TimeoutError, ValueError) as exc:
        raise ValueError('Public movie search is unavailable. Check your internet connection.') from exc


def wd_request(**params):
    return wikidata(tuple(sorted({**params, 'format': 'json'}.items())))


def wd_entities(ids):
    if not ids:
        return {}
    return wd_request(action='wbgetentities', ids='|'.join(ids[:50]),
                      props='labels|descriptions|claims', languages='en').get('entities', {})


def claim_values(entity, prop):
    values = []
    for claim in entity.get('claims', {}).get(prop, []):
        value = claim.get('mainsnak', {}).get('datavalue', {}).get('value')
        if value is not None:
            values.append(value)
    return values


def wd_id_values(entity, prop):
    return [v['id'] for v in claim_values(entity, prop) if isinstance(v, dict) and 'id' in v]


def genre_names(labels):
    mapping = [('science fiction', 'Sci-Fi'), ('sci-fi', 'Sci-Fi'), ('superhero', 'Action'),
               ('action', 'Action'), ('adventure', 'Adventure'), ('comedy', 'Comedy'),
               ('drama', 'Drama'), ('horror', 'Horror'), ('thriller', 'Thriller'),
               ('mystery', 'Mystery'), ('crime', 'Crime'), ('romance', 'Romance'),
               ('romantic', 'Romance'), ('fantasy', 'Fantasy'), ('animation', 'Animation'),
               ('animated', 'Animation'), ('documentary', 'Documentary'), ('western', 'Western'),
               ('musical', 'Music'), ('music', 'Music'), ('war', 'War'), ('historical', 'History'),
               ('family', 'Family')]
    result = []
    for label in labels:
        for word, name in mapping:
            if word in label.casefold() and name not in result:
                result.append(name)
    return result


def wd_movies(entities):
    film_types = {'Q11424', 'Q24869', 'Q202866', 'Q506240', 'Q15416', 'Q93204', 'Q229390'}
    films = []
    for ident, entity in entities.items():
        desc = entity.get('descriptions', {}).get('en', {}).get('value', '')
        types = set(wd_id_values(entity, 'P31'))
        if not (types & film_types or re.search(r'\b\d{4}\b.*\b(film|movie|documentary)\b', desc, re.I)):
            continue
        title = entity.get('labels', {}).get('en', {}).get('value')
        if title:
            films.append((ident, entity, title, desc))
    genre_ids = list(dict.fromkeys(g for _, e, _, _ in films for g in wd_id_values(e, 'P136')))[:50]
    labels = wd_entities(genre_ids)
    movies = []
    for ident, entity, title, desc in films:
        raw_genres = [labels.get(g, {}).get('labels', {}).get('en', {}).get('value', '')
                      for g in wd_id_values(entity, 'P136')]
        dates = claim_values(entity, 'P577')
        date = dates[0].get('time', '') if dates and isinstance(dates[0], dict) else ''
        year = date[1:5] if date.startswith('+') else ''
        movies.append(dict(id='wd:' + ident, title=title, year=year, rating=0,
                           genres=genre_names(raw_genres), tags=raw_genres,
                           overview=desc, poster=None))
    return movies


def wd_search(query):
    found = wd_request(action='wbsearchentities', search=query, language='en',
                       type='item', limit='20').get('search', [])
    ids = [item['id'] for item in found if re.fullmatch(r'Q\d+', item.get('id', ''))]
    entities = wd_entities(ids)
    # Preserve the search engine's relevance order.
    return wd_movies({ident: entities[ident] for ident in ids if ident in entities})


def wd_recommend(ident):
    entity = wd_entities([ident])
    seeds = wd_movies(entity)
    if not seeds:
        raise ValueError('Movie not found.')
    seed = seeds[0]
    genre_ids = wd_id_values(entity[ident], 'P136')
    if not genre_ids:
        return {'seed': seed, 'movies': rank_movies(seed, CATALOG)}
    query = 'haswbstatement:P31=Q11424 haswbstatement:P136=' + genre_ids[0]
    found = wd_request(action='query', list='search', srsearch=query,
                       srlimit='25').get('query', {}).get('search', [])
    ids = [item['title'] for item in found if re.fullmatch(r'Q\d+', item.get('title', ''))]
    candidates = wd_movies(wd_entities(ids))
    return {'seed': seed, 'movies': rank_movies(seed, candidates + CATALOG)}


def rank_movies(seed, candidates):
    """Content similarity using weighted Jaccard overlap, with rating as a tie-breaker."""
    def overlap(a, b):
        a, b = set(a), set(b)
        return len(a & b) / len(a | b) if a or b else 0
    def score(m):
        return (3 * overlap(seed['genres'], m['genres']) +
                overlap(seed.get('tags', []), m.get('tags', [])), m['rating'])
    matches = [m for m in candidates if m['id'] != seed['id'] and score(m)[0] > 0]
    seen = {(seed['title'].casefold(), seed['year'])}
    ranked = []
    for m in sorted(matches, key=score, reverse=True):
        key = (m['title'].casefold(), m['year'])
        if key not in seen:
            seen.add(key)
            ranked.append(m)
    return ranked


def api_response(path, query):
    if path == '/api/movies':
        if read_token():
            try:
                items = tmdb('movie/popular', (('language', 'en-US'),))['results']
                return {'movies': [normalize(m) for m in items if not m.get('adult')], 'mode': 'live'}
            except ValueError as exc:
                return {'movies': CATALOG, 'mode': 'demo', 'notice': str(exc)}
        return {'movies': CATALOG, 'mode': 'public'}
    if path == '/api/search':
        q = query.get('q', [''])[0].strip()[:100]
        if not q:
            return {'movies': []}
        if read_token():
            items = tmdb('search/movie', (('query', q), ('include_adult', 'false')))['results']
            return {'movies': [normalize(m) for m in items if not m.get('adult')]}
        local = search_local(q)
        try:
            remote = wd_search(q)
        except ValueError as exc:
            return {'movies': local, 'notice': str(exc)}
        seen = {(m['title'].casefold(), m['year']) for m in local}
        return {'movies': local + [m for m in remote if (m['title'].casefold(), m['year']) not in seen]}
    if path == '/api/recommend':
        ident = query.get('id', [''])[0]
        seed = next((m for m in CATALOG if m['id'] == ident), None)
        if seed:
            if not read_token():
                try:
                    match = next((m for m in wd_search(seed['title'])
                                  if m['title'].casefold() == seed['title'].casefold() and m['year'] == seed['year']), None)
                    if match:
                        remote = wd_recommend(match['id'][3:])['movies']
                        return {'seed': seed, 'movies': rank_movies(seed, remote + CATALOG)}
                except ValueError:
                    pass
            return {'seed': seed, 'movies': rank_movies(seed, CATALOG)}
        if re.fullmatch(r'wd:Q\d+', ident):
            return wd_recommend(ident[3:])
        if not ident.isdigit() or not read_token():
            raise ValueError('Movie not found.')
        detail = tmdb('movie/' + ident)
        detail['genre_ids'] = [g['id'] for g in detail.get('genres', [])]
        seed = normalize(detail)
        genre_ids = detail['genre_ids'][:2]
        if not genre_ids:
            return {'seed': seed, 'movies': []}
        items = tmdb('discover/movie', (('with_genres', ','.join(map(str, genre_ids))),
                                      ('sort_by', 'vote_count.desc'), ('include_adult', 'false')))['results']
        return {'seed': seed, 'movies': rank_movies(seed, [normalize(m) for m in items if not m.get('adult')])}
    raise ValueError('Endpoint not found.')


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlparse(self.path)
        if url.path.startswith('/api/'):
            try:
                data = api_response(url.path, parse_qs(url.query))
                status = 200
            except ValueError as exc:
                data, status = {'error': str(exc)}, 400
            body = json.dumps(data).encode('utf-8')
            content_type = 'application/json; charset=utf-8'
        else:
            files = {'/': ('index.html', 'text/html'), '/style.css': ('style.css', 'text/css'),
                     '/app.js': ('app.js', 'text/javascript')}
            if url.path not in files:
                self.send_error(404)
                return
            name, content_type = files[url.path]
            body = (ROOT / name).read_bytes()
            status = 200
            content_type += '; charset=utf-8'
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == '__main__':
    print('FrameFinder is running at http://127.0.0.1:8000  (Ctrl+C to stop)', flush=True)
    server = ThreadingHTTPServer(('127.0.0.1', 8000), Handler)
    if '--open' in sys.argv:
        threading.Timer(0.5, lambda: webbrowser.open('http://127.0.0.1:8000')).start()
    server.serve_forever()
