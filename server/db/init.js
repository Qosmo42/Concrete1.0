const { pool } = require('./pool');

const SQL = `
CREATE TABLE IF NOT EXISTS film_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS films (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category_id TEXT REFERENCES film_categories(id),
  stream_url TEXT NOT NULL,
  description TEXT,
  year INT
);
`;

const CATS = [
  ['sci-fi', 'Sci-Fi'],
  ['animation', 'Animation'],
  ['demo', 'Demo'],
  ['sports-demo', 'Sports Demo'],
];

const FILMS = [
  ['film-tos', 'Tears of Steel', 'sci-fi', 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8', 'Open movie project sci-fi short', 2012],
  ['film-elephant', 'Elephants Dream', 'animation', 'https://playertest.longtailvideo.com/adaptive/elephantsdream/playlist.m3u8', 'Open animation feature', 2006],
  ['film-bipbop', 'BipBop Demo Reel', 'demo', 'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8', 'Apple HLS demo', 2010],
  ['film-mux', 'Mux Test Feature', 'demo', 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', 'Mux public test stream', 2020],
  ['film-wowza', 'Wowza Adaptive Demo', 'sports-demo', 'https://playertest.longtailvideo.com/adaptive/wowzaid3/playlist.m3u8', 'Adaptive sports-style demo', 2018],
  ['film-apple-adv', 'Apple Advanced Stream', 'demo', 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8', 'Advanced fMP4 HLS', 2015],
];

async function main() {
  const client = await pool.connect();
  try {
    await client.query(SQL);
    for (const c of CATS) {
      await client.query(
        `INSERT INTO film_categories (id, name) VALUES ($1,$2) ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name`,
        c
      );
    }
    for (const f of FILMS) {
      await client.query(
        `INSERT INTO films (id, title, category_id, stream_url, description, year)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (id) DO UPDATE SET stream_url=EXCLUDED.stream_url, title=EXCLUDED.title`,
        f
      );
    }
    console.log('red_ring_films DB ready + seeded');
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
