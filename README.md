# Pixel Folk

Pixel Folk draws animated characters for 2D games from small JSON recipes. The maker includes 37 presets across people, aliens, critters, animals and flyers. The engine has no runtime dependencies or image files.

## Make a character

Open [index.html](index.html) directly in a browser. Keep the JavaScript, CSS and fonts beside it. Editing and downloading work offline.

- Select a preset or use **Randomise**. Edit the name in the scene. Each family keeps its current character while the page is open. The last character is restored on reload when browser storage is available.
- Choose a move under **Animations**. Flip its direction, change speed, pause or drag the timeline to inspect a frame. The picture button cycles through daylight, night and a transparency grid.
- Scroll inside **Customise** for more options. The + swatch opens a custom colour picker. Undo and redo are available in the header and with Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z.
- For larger people and aliens, increase **Body → Size** (`giant` in the recipe). From 1.75×, the engine draws curved eyes, lids, mouths and tapered teeth at the new resolution. Display zoom and the actor's `scale` setting magnify the existing pixels.
- **Playtest** opens the level. Use touch controls or the arrow keys, Space to jump, Shift to run and X for the character's action.
- **Export** saves the current frame, a transparent sprite sheet or a game kit. To edit an earlier character, paste its JSON in the recipe field and select **Load recipe**.

## Use it in a game

The game kit contains a playable demo, a copy of the engine, a JSON recipe, a PNG sheet and a matching atlas. Open demo.html to try it. The maker also provides a standalone Canvas example and snippets for Phaser and PixiJS.

```html
<script src="pixelfolk.js"></script>
<script>
  const hero = PixelFolk.create(PixelFolk.presets.santa);

  // Call once per tick. Time is in seconds and velocity in unscaled pixels per second.
  function drawHero(ctx, dt, x, y, vx, vy, grounded) {
    hero.update(dt, { vx, vy, grounded });
    hero.draw(ctx, x, y, { scale: 3 }); // x and y mark the feet
  }
</script>
```

Version 1.12 changes the artwork, body measurements and movement speeds. Earlier recipes still load. Regenerate sheets and atlases together and check any hard-coded collision boxes or animation rates. Use the actor's width, height and speeds for live rendering. The atlas includes frame anchors and playback rates in meta.anims.

## Development

The engine lives in pixelfolk.js and can also be loaded in Node with require(). The maker uses index.html, maker.css, maker.js and scenery.js.

```sh
npm test                         # motion, stored frame references and clipping
npm run test:quick               # stored frame references only
npm ci
npx playwright install chromium webkit
npm run test:page                # offline workflows and character sweep in Chromium
npm run test:safari              # same checks in WebKit
```

Inspect drawings without a browser. The optional trim flag removes empty margins shared by all frames.

```sh
node tools/snap.cjs santa,elf walk,run --trim --zoom 3 --out walk.png
node tools/snap.cjs krag,yeti idle --frames 0,12,16 --giant 2 --trim --out faces.png
```

Review intentional changes visually before updating tests/golden.json with `npm run golden`.

## Licences

Figtree and Pixelify Sans are distributed under the SIL Open Font License. Licence texts are in fonts/.
