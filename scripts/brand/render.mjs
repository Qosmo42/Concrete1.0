// Renders the brand images from the HTML beside this file. Run with `npm run brand`, then commit
// the PNGs. Needs Chromium: `npx playwright install chromium`.
import { chromium } from "@playwright/test";
import { renderAvatarSvg } from "@winkfold/avatars/core";

const here = (file) => new URL(file, import.meta.url).href;
const out = (file) => new URL(`../../${file}`, import.meta.url).pathname;

// The same paper tones and glyph paths as src/ui/Avatar.tsx and src/ui/icons.tsx.
const FACE_COLOURS = ["#eadfcc", "#e3d6bf", "#f0e7d8"];
const GLYPHS = {
  free: "m3 8.5 3.5 3.5L13 4.5",
  maybe: "M2.5 9.5c1.5-3 3.5-3 5.5-1.5s4 1.5 5.5-1.5",
  busy: "m4 4 8 8M12 4l-8 8",
};

// [page, CSS width, CSS height, pixel ratio, output]
const SHOTS = [
  ["og.html", 600, 315, 2, "public/og.png"], // 1200 x 630, for link previews
  ["og.html", 640, 320, 2, "docs/social-preview.png"], // 1280 x 640, for the GitHub repository
  ["icon.html", 180, 180, 1, "public/apple-touch-icon.png"],
  ["icon.html", 192, 192, 1, "public/icon-192.png"],
  ["icon.html", 512, 512, 1, "public/icon-512.png"],
];

const faces = Object.fromEntries(
  ["Maya", "Tom", "Priya", "You"].map((name) => [
    name,
    renderAvatarSvg({ variant: "blocks", name, size: 20, shape: "squircle", colors: FACE_COLOURS }),
  ]),
);

const browser = await chromium.launch();
try {
  for (const [page, width, height, deviceScaleFactor, file] of SHOTS) {
    const tab = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
    await tab.goto(here(page));
    await tab.evaluate(
      ({ faces, glyphs }) => {
        for (const li of document.querySelectorAll("[data-face]")) {
          li.insertAdjacentHTML("afterbegin", faces[li.dataset.face]);
        }
        for (const svg of document.querySelectorAll("svg[data-glyph]")) {
          svg.outerHTML = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"
            stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[svg.dataset.glyph]}"/></svg>`;
        }
        return document.fonts.ready;
      },
      { faces, glyphs: GLYPHS },
    );
    await tab.screenshot({ path: out(file) });
    await tab.close();
    console.log(file);
  }
} finally {
  await browser.close();
}
