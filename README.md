# Rim Light

[rim-light.vercel.app](https://rim-light.vercel.app)

Glowing shapes for dark pages: a dark shape with light along its edge, crisp on one side and melting into a soft blur on the other. Pick one of eight shapes or let Surprise me roll one, drag, resize and turn it in the frame, tune it, then take it as a prompt for a coding agent, as a React component, as plain CSS, as a 4K picture or as a 4K video. With No fill it has no background, in the files and in the code.

## Run it

```bash
npm install
npm run dev
```

It opens on `http://localhost:3480`. `npm run build` writes a static site to `out/`.

## Where things live

- `src/light/rim-light.tsx`: the React component, one file with no packages beyond React. The site draws with it and hands out this very file.
- `src/light/shapes.ts`: the same outlines as SVG paths.
- `src/light/css.ts`: the same light as plain CSS. One `blur()` cannot vary across a shape, so it stacks the outline at five softnesses and masks each to its stretch.
- `src/light/recipes.ts`: the prompt and the React usage line.
- `src/light/looks.ts`: the ready-made lights, Surprise me, and the travel from one light to the next.
- `src/light/share.ts`: the settings in a link. Their order is the link's format, so add new ones to the end.
- `src/site/video.ts`: the light as an MP4, or as a WebM where it is transparent, made in the browser with WebCodecs and packed by [Mediabunny](https://mediabunny.dev). It loads on the first press. `video-size.ts` picks the biggest size the browser can write, and the button hides where there is none.
- `src/bento/`: the bento grids at `/bento`. `boards.ts` holds every grid as data, so a new grid is a new entry there. `code.ts` writes the React file people copy.
- `src/site/`: the page. `site.ts` holds the site's address and the author, the one place to change with the domain.
- `src/site/llms.ts`: what AI tools read, served as `/llms.txt` and, with the component's code, `/llms-full.txt`. Its settings come from the code, so they cannot go stale.

The shader and the CSS draw the same picture from the same numbers. Change a curve in one and change it in the other.

To add a shape, add its name to the end of `SHAPES`, then its outline in the shader and in `shapes.ts`, its proportions in `looks.ts` and its wording in `recipes.ts`. `looks.ts` and `recipes.ts` are typed maps, so typecheck catches a missing one.

## Checks

```bash
npm run typecheck
npm run lint
npm run format:check
npm run build
```

## Licence

MIT. Use it in anything, paid work included. The site's video export uses Mediabunny, which is MPL-2.0; the component does not.

Designed and built by [Eugen Eşanu](https://eugenesanu.com), in the look of [Agent Parts](https://agentsparts.com).
