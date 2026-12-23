# An Evening of Music & Memories: digital invitation

Next.js, Tailwind CSS, GSAP and ScrollTrigger.

    npm install
    npm run dev      # http://localhost:3000
    npm run build    # production build

## Adding the event artwork

Put these files in `public/assets`, then rebuild. Each scene picks up its file by name.
Raster images can be `.webp`, `.avif` or `.png`; logos can also be `.svg`.

| File | Used for | Notes |
| --- | --- | --- |
| `logo.png` | Original Sinhala event logo (opening, hero, finale) | Transparent background, about 1200 px wide |
| `cast/lead.webp`, `cast/band.webp`, `cast/seniors.webp` | Artists in the hero and artist section | Transparent cut-outs. Names and captions: `lib/artists.ts` |
| `byob.webp` | BYOB badge in the venue section | From the event poster |
| `venue/venue.jpg`, `venue/venue.mp4` | Wave Bolgoda | The video plays if present, with the image as its poster |
| `organisers/n-entertainment.png` | Organiser logo | Transparent background |
| `organisers/wave.png` | WAVE logo | Transparent background |

Until a venue file exists, an illustrated lakeside is shown.

## Other settings

- Event details, start time and map link: `lib/event.ts`
- Music: `public/audio/song.m4a`, the supplied song trimmed to a 19-bar loop with a crossfaded seam. If you replace it, set `LOOP` in `lib/score.ts` to the new loop length in seconds.
