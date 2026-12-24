import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { resolveRoles } from "../src/theme/discovery";
import { SHARED_HERO, SHARED_HERO_SOURCE } from "../src/theme/artRoute";
import { HomeBackdrop } from "../src/theme/homeBackdrop";

const first = "https://fixture.invalid/steam/apps/111/library_hero.jpg";
const selected = "https://fixture.invalid/custom/selected.jpg";
const marker = "data-ff-home-return-art";
const outgoing = "data-ff-home-return-outgoing";
const still = "data-ff-home-return-still";

function fixture() {
  const dom = new JSDOM("<main></main>");
  const doc = dom.window.document;
  const main = doc.querySelector("main")!;
  const markup = (returning: boolean) => `<div class="TDMpZDgcBTU- BigArtMode" data-ff-native-home>
    <div class="Ii-H-52Dzjw-"><img id="active" class="_--wf8MurgEk-" src="${returning ? first : selected}"><img id="preload" class="_--wf8MurgEk-" src="${returning ? selected : first}"></div>
    <div class="eOVDqb2TKgI-"><div class="fM-KufRuWbQ-" data-appid="111"></div>
      <div class="fM-KufRuWbQ-${returning ? "" : " gpfocus"}" data-appid="222"></div>
      <div class="fM-KufRuWbQ-" data-appid="333"></div>
    </div></div>`;
  const mount = (returning: boolean) => {
    main.innerHTML = markup(returning);
    for (const img of main.querySelectorAll("img")) {
      Object.defineProperties(img, {
        complete: { value: true, configurable: true },
        naturalWidth: { value: 1920 },
      });
    }
  };
  mount(false);
  const guard = new HomeBackdrop(doc, resolveRoles({}, "11347972"));
  guard.onRoute("/library/home");
  const depart = () => {
    guard.onRoute("/library/app/222");
    main.innerHTML = "";
  };
  const back = async () => {
    guard.onRoute("/library/home");
    mount(true);
    await Promise.resolve();
  };
  const close = () => {
    guard.dispose();
    dom.window.close();
  };
  return { doc, main, mount, guard, depart, back, close };
}

test("Home return paints the held custom hero, without rewriting src or forcing focus", async () => {
  const { doc, main, depart, back, close } = fixture();
  try {
    depart();
    await back();
    const image = doc.querySelector<HTMLImageElement>("#active")!;
    assert.ok(image.hasAttribute(marker));
    assert.equal(image.src, first);
    assert.equal(image.style.getPropertyValue("--ff-home-return-art"), `url("${selected}")`);
    assert.equal(doc.querySelector(".gpfocus"), null);
    const preload = doc.querySelector<HTMLImageElement>("#preload")!;
    image.parentElement!.prepend(preload);
    doc.querySelector('[data-appid="222"]')!.classList.add("gpfocus");
    await Promise.resolve();
    assert.ok(image.hasAttribute(marker), "Wrong outgoing artwork remains held through crossfade");
    assert.ok(!preload.hasAttribute(marker));
    assert.ok(image.hasAttribute(outgoing), "Hide the redundant outgoing copy");
    assert.ok(preload.hasAttribute(still), "Settle the real, now-ready incoming art");
    assert.ok(!preload.parentElement!.hasAttribute(still), "Do not touch the shared hero");
    image.remove();
    await Promise.resolve();
    assert.equal(image.hasAttribute(marker), false);
    assert.ok(!image.hasAttribute(outgoing));
    assert.ok(!main.querySelector(`[${marker}]`));
    await new Promise<void>((resolve) => doc.defaultView!.setTimeout(resolve, 450));
    assert.ok(!preload.hasAttribute(still));
  } finally {
    close();
  }
});

test("selection change, route change and disposal release the temporary override", async () => {
  for (const reason of ["selection", "route", "dispose"]) {
    const { doc, guard, depart, back, close } = fixture();
    try {
      depart();
      await back();
      const image = doc.querySelector<HTMLImageElement>("#active")!;
      assert.ok(image.hasAttribute(marker));
      if (reason === "selection") doc.querySelector('[data-appid="333"]')!.classList.add("gpfocus");
      else if (reason === "route") guard.onRoute("/settings");
      else guard.dispose();
      await Promise.resolve();
      assert.ok(!image.hasAttribute(marker), reason);
      assert.equal(image.style.getPropertyValue("--ff-home-return-art"), "");
      assert.equal(image.src, first);
    } finally {
      close();
    }
  }
});

test("entering the first game shares only its positively identified loaded artwork", async () => {
  const { doc, main, guard, back, close } = fixture();
  try {
    doc.querySelector(".gpfocus")!.classList.remove("gpfocus");
    doc.querySelector('[data-appid="111"]')!.classList.add("gpfocus");
    doc.querySelector<HTMLImageElement>("#active")!.src = first;
    guard.onRoute("/library/app/111");
    assert.equal(doc.documentElement.style.getPropertyValue(SHARED_HERO_SOURCE), `url("${first}")`);
    assert.ok(doc.documentElement.hasAttribute(SHARED_HERO));
    main.innerHTML = "";
    await back();
    assert.equal(doc.querySelector(`[${marker}]`), null);
    guard.onRoute("/settings");
    assert.equal(doc.documentElement.hasAttribute(SHARED_HERO), false);
  } finally {
    close();
  }
});

test("handoff settles a dedicated native wrapper and releases immediately on new focus", async () => {
  const { doc, depart, back, close } = fixture();
  try {
    depart();
    await back();
    const wrong = doc.querySelector<HTMLImageElement>("#active")!;
    const right = doc.querySelector<HTMLImageElement>("#preload")!;
    const hero = wrong.parentElement!;
    const wrapper = doc.createElement("div");
    hero.prepend(wrapper);
    wrapper.append(right);
    doc.querySelector('[data-appid="222"]')!.classList.add("gpfocus");
    await Promise.resolve();
    assert.ok(right.hasAttribute(still));
    assert.ok(wrapper.hasAttribute(still));
    assert.ok(!hero.hasAttribute(still));
    assert.ok(wrong.hasAttribute(outgoing));
    doc.querySelector('[data-appid="222"]')!.classList.remove("gpfocus");
    doc.querySelector('[data-appid="333"]')!.classList.add("gpfocus");
    await Promise.resolve();
    assert.ok(!doc.querySelector(`[${still}],[${outgoing}],[${marker}]`));
  } finally {
    close();
  }
});

test("when Steam reuses the held image, the loaded correct art never hides itself", async () => {
  const { doc, depart, back, close } = fixture();
  try {
    depart();
    await back();
    const image = doc.querySelector<HTMLImageElement>("#active")!;
    image.src = selected;
    // A native img request can lag behind the src update.
    Object.defineProperty(image, "currentSrc", { value: first, configurable: true });
    await Promise.resolve();
    assert.ok(image.hasAttribute(marker));
    Object.defineProperty(image, "currentSrc", { value: selected });
    image.dispatchEvent(new doc.defaultView!.Event("load"));
    assert.ok(!image.hasAttribute(marker));
    assert.ok(!image.hasAttribute(outgoing));
    assert.ok(image.hasAttribute(still));
  } finally {
    close();
  }
});

test("shared art is scoped to the selected game and cleared on departure to another game", () => {
  const { doc, guard, depart, close } = fixture();
  try {
    depart();
    assert.ok(doc.documentElement.hasAttribute(SHARED_HERO));
    assert.equal(
      doc.documentElement.style.getPropertyValue(SHARED_HERO_SOURCE),
      `url("${selected}")`,
    );
    guard.onRoute("/library/app/333");
    assert.ok(!doc.documentElement.hasAttribute(SHARED_HERO));
    assert.equal(doc.documentElement.style.getPropertyValue(SHARED_HERO_SOURCE), "");
  } finally {
    close();
  }
});

test("a mismatched, unloaded, outgoing or preload-only hero is not carried to details", () => {
  for (const kind of ["mismatched", "unloaded", "outgoing", "preload"]) {
    const { doc, guard, close } = fixture();
    try {
      const active = doc.querySelector<HTMLImageElement>("#active")!;
      if (kind === "mismatched") active.src = first;
      if (kind === "unloaded") Object.defineProperty(active, "complete", { value: false });
      if (kind === "outgoing") active.classList.add("NXfsmc--N-U-");
      if (kind === "preload") active.classList.add("MPzbSlU5BHs-");
      guard.onRoute("/library/app/222");
      assert.ok(!doc.documentElement.hasAttribute(SHARED_HERO), kind);
    } finally {
      close();
    }
  }
});
