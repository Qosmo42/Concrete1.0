import json
import threading
import unittest
from html.parser import HTMLParser
from http.server import ThreadingHTTPServer
from unittest.mock import patch
from urllib.request import urlopen

import app


class RecommenderTests(unittest.TestCase):
    def test_page_has_unique_element_ids(self):
        class IdCollector(HTMLParser):
            def __init__(self):
                super().__init__()
                self.ids = []

            def handle_starttag(self, tag, attrs):
                self.ids.extend(value for name, value in attrs if name == 'id')

        parser = IdCollector()
        parser.feed((app.ROOT / 'index.html').read_text(encoding='utf-8'))
        self.assertEqual(len(parser.ids), len(set(parser.ids)))

    def test_search_is_case_insensitive(self):
        self.assertEqual(app.search_local('interSTELLAR')[0]['title'], 'Interstellar')
        self.assertEqual(app.search_local('not a real movie'), [])

    def test_iron_man_search_and_recommendations(self):
        results = app.search_local('Iron man')
        self.assertEqual([m['title'] for m in results], ['Iron Man', 'Iron Man 2', 'Iron Man 3'])
        recommendations = app.rank_movies(results[0], app.CATALOG)
        self.assertEqual(recommendations[0]['title'], 'Iron Man 2')
        self.assertNotIn(results[0], recommendations)

    def test_similarity_excludes_seed_and_ranks_related_movies(self):
        seed = app.CATALOG[0]
        results = app.rank_movies(seed, app.CATALOG)
        self.assertNotIn(seed, results)
        self.assertEqual(results[0]['title'], 'The Martian')
        self.assertTrue(all(set(seed['genres']) & set(m['genres']) or
                            set(seed['tags']) & set(m['tags']) for m in results))

    @patch('app.read_token', return_value='')
    def test_demo_endpoints(self, _token):
        self.assertEqual(app.api_response('/api/movies', {})['mode'], 'public')
        with patch('app.wd_search', return_value=[]):
            self.assertEqual(app.api_response('/api/search', {'q': ['Arrival']})['movies'][0]['title'], 'Arrival')
            result = app.api_response('/api/recommend', {'id': ['demo-1']})
        self.assertEqual(result['seed']['title'], 'Interstellar')
        self.assertTrue(result['movies'])

    @patch('app.read_token', return_value='test-token')
    @patch('app.tmdb')
    def test_live_search(self, tmdb, _token):
        tmdb.return_value = {'results': [{'id': 42, 'title': 'Example', 'genre_ids': [878],
                                          'release_date': '2020-01-01', 'vote_average': 7.2}]}
        result = app.api_response('/api/search', {'q': ['Example']})['movies'][0]
        self.assertEqual(result['genres'], ['Sci-Fi'])
        self.assertEqual(result['id'], '42')
        tmdb.assert_called_once()

    def test_unknown_movie(self):
        with self.assertRaises(ValueError):
            app.api_response('/api/recommend', {'id': ['missing']})

    @patch('app.read_token', return_value='')
    @patch('app.wd_search')
    def test_public_search_and_offline_fallback(self, search, _token):
        public = dict(app.CATALOG[0], id='wd:Q123', title='A New Film')
        search.return_value = [public]
        self.assertEqual(app.api_response('/api/search', {'q': ['A New Film']})['movies'], [public])
        search.side_effect = ValueError('Public movie search is unavailable.')
        result = app.api_response('/api/search', {'q': ['Iron Man']})
        self.assertEqual(result['movies'][0]['title'], 'Iron Man')
        self.assertIn('notice', result)

    def test_ranking_removes_duplicate_seed_and_titles(self):
        seed = app.CATALOG[0]
        duplicate_seed = dict(seed, id='wd:Q123')
        duplicate_movie = dict(app.CATALOG[2], id='wd:Q456')
        results = app.rank_movies(seed, [duplicate_seed, app.CATALOG[2], duplicate_movie])
        self.assertEqual([m['title'] for m in results], ['The Martian'])

    @patch('app.read_token', return_value='')
    def test_http_home_and_api(self, _token):
        server = ThreadingHTTPServer(('127.0.0.1', 0), app.Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            base = f'http://127.0.0.1:{server.server_port}'
            with urlopen(base) as response:
                self.assertIn(b'FrameFinder', response.read())
            with urlopen(base + '/api/movies') as response:
                self.assertEqual(json.load(response)['mode'], 'public')
        finally:
            server.shutdown()
            server.server_close()
            thread.join()


if __name__ == '__main__':
    unittest.main()
