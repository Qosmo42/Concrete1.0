import React, { useEffect, useState } from 'react';
import { Player } from './Player.jsx';

const API = import.meta.env.VITE_API_BASE || '/api';

const SEED_CATS = [
  { id: 'sci-fi', name: 'Sci-Fi' },
  { id: 'animation', name: 'Animation' },
  { id: 'demo', name: 'Demo' },
  { id: 'sports-demo', name: 'Sports Demo' },
];

const SEED_FILMS = [
  { id: 'film-tos', title: 'Tears of Steel', category_id: 'sci-fi', category_name: 'Sci-Fi', stream_url: 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8', description: 'Open movie sci-fi', year: 2012 },
  { id: 'film-elephant', title: 'Elephants Dream', category_id: 'animation', category_name: 'Animation', stream_url: 'https://playertest.longtailvideo.com/adaptive/elephantsdream/playlist.m3u8', description: 'Open animation', year: 2006 },
  { id: 'film-bipbop', title: 'BipBop Demo Reel', category_id: 'demo', category_name: 'Demo', stream_url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8', description: 'Apple HLS demo', year: 2010 },
  { id: 'film-mux', title: 'Mux Test Feature', category_id: 'demo', category_name: 'Demo', stream_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', description: 'Mux test', year: 2020 },
  { id: 'film-wowza', title: 'Wowza Adaptive Demo', category_id: 'sports-demo', category_name: 'Sports Demo', stream_url: 'https://playertest.longtailvideo.com/adaptive/wowzaid3/playlist.m3u8', description: 'Adaptive demo', year: 2018 },
  { id: 'film-apple-adv', title: 'Apple Advanced Stream', category_id: 'demo', category_name: 'Demo', stream_url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8', description: 'Advanced fMP4', year: 2015 },
];

export default function App() {
  const [categories, setCategories] = useState(SEED_CATS);
  const [category, setCategory] = useState('all');
  const [films, setFilms] = useState(SEED_FILMS);
  const [error, setError] = useState('');
  const [stage, setStage] = useState({ url: '', title: '' });

  useEffect(() => {
    fetch(`${API}/categories`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => { if (j.categories?.length) setCategories(j.categories); })
      .catch(() => setError('Using offline film seed (API optional on Vercel)'));
  }, []);

  useEffect(() => {
    const q = category === 'all' ? '' : `?category=${encodeURIComponent(category)}`;
    fetch(`${API}/films${q}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => { if (j.films?.length) setFilms(j.films); })
      .catch(() => {
        setFilms(
          category === 'all'
            ? SEED_FILMS
            : SEED_FILMS.filter((f) => f.category_id === category)
        );
      });
  }, [category]);

  const shown = category === 'all' ? films : films.filter((f) => f.category_id === category || f.category_name);

  return (
    <div className="app">
      <h1>Red Ring Films</h1>
      <p className="muted">Monolith UI · Express+PG when available · offline seed on Vercel</p>
      {error ? <p className="muted">{error}</p> : null}
      <div className="chips">
        <button type="button" className={category === 'all' ? 'active' : ''} onClick={() => setCategory('all')}>All</button>
        {categories.map((c) => (
          <button key={c.id} type="button" className={category === c.id ? 'active' : ''} onClick={() => setCategory(c.id)}>{c.name}</button>
        ))}
      </div>
      <Player src={stage.url} title={stage.title} />
      <div className="grid">
        {(films.length ? films : SEED_FILMS)
          .filter((f) => category === 'all' || f.category_id === category)
          .map((f) => (
          <button key={f.id} type="button" className="card" onClick={() => setStage({ url: f.stream_url, title: f.title })}>
            <div className="badge">{f.category_name || f.category_id}</div>
            <h3>{f.title}</h3>
            <div className="muted">{f.year} · {f.description}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
