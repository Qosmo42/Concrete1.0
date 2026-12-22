import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPatch, ContentError, parseCoordinates } from "./content.ts";
import { DEFAULT_CONTENT } from "./default-content.ts";
import { detectImageType } from "./image-type.ts";

test("applyPatch hanya mengubah bagian yang dikirim", () => {
  const next = applyPatch(DEFAULT_CONTENT, { hero: { title: "  Judul baru " }, strip: ["A", "B"] });
  assert.equal(next.hero.title, "Judul baru");
  assert.equal(next.hero.lead, DEFAULT_CONTENT.hero.lead);
  assert.deepEqual(next.strip, ["A", "B"]);
  assert.equal(DEFAULT_CONTENT.hero.title, "Turning complex data into");
});

test("applyPatch mengganti seluruh daftar expertise", () => {
  const card = { icon: "◎", title: "Baru", description: "Deskripsi", tags: [] };
  assert.deepEqual(applyPatch(DEFAULT_CONTENT, { expertise: [card] }).expertise, [card]);
});

test("applyPatch mengganti seluruh daftar projects", () => {
  const project = { type: "HYDROLOGY", title: "Baru", description: "Deskripsi", tags: ["GIS"] };
  const next = applyPatch(DEFAULT_CONTENT, { projects: [project] });
  assert.deepEqual(next.projects, [project]);
  assert.deepEqual(next.expertise, DEFAULT_CONTENT.expertise);
});

test("applyPatch mengganti seluruh daftar locations", () => {
  const location = { title: "Baru", location: "Jawa", category: "water", role: "GIS", description: "Deskripsi", coordinates: [-90, 180] };
  const next = applyPatch(DEFAULT_CONTENT, { locations: [location] });
  assert.deepEqual(next.locations, [location]);
  assert.deepEqual(next.projects, DEFAULT_CONTENT.projects);

  const invalid = [
    { category: "toString" },
    { category: undefined },
    { coordinates: undefined },
    { coordinates: [106.27, -6.47] },
    { coordinates: ["-6.47", "106.27"] },
    { coordinates: [null, null] },
    { coordinates: [-6.47] },
    { coordinates: [0, 181] },
    { role: "" },
  ];
  for (const changes of invalid) {
    assert.throws(() => applyPatch(DEFAULT_CONTENT, { locations: [{ ...location, ...changes }] }), ContentError, JSON.stringify(changes));
  }
  assert.throws(() => applyPatch(DEFAULT_CONTENT, { locations: [] }), ContentError);
});

test("applyPatch mengganti seluruh daftar experience", () => {
  const item = { date: "2020 — 2021", title: "Perusahaan", role: "GIS", description: "Deskripsi" };
  const next = applyPatch(DEFAULT_CONTENT, { experience: [item] });
  assert.deepEqual(next.experience, [item]);
  assert.deepEqual(next.locations, DEFAULT_CONTENT.locations);
});

test("applyPatch mengganti seluruh daftar credentials", () => {
  const item = { title: "Sertifikat", detail: "2026" };
  const next = applyPatch(DEFAULT_CONTENT, { credentials: [item] });
  assert.deepEqual(next.credentials, [item]);
  assert.deepEqual(next.experience, DEFAULT_CONTENT.experience);
});

test("applyPatch mengganti email dan media sosial", () => {
  const social = (url: string) => applyPatch(DEFAULT_CONTENT, { socials: [{ title: "X", url }] }).socials[0]?.url;
  assert.equal(applyPatch(DEFAULT_CONTENT, { email: " nama.saya+web@mail.co.id " }).email, "nama.saya+web@mail.co.id");
  assert.deepEqual(applyPatch(DEFAULT_CONTENT, { socials: [] }).socials, []);
  assert.equal(social("https://www.instagram.com/nama?hl=id"), "https://www.instagram.com/nama?hl=id");
  assert.equal(social("linkedin.com/in/nama"), "https://linkedin.com/in/nama");

  for (const email of ["", "nama", "nama@gmail", "a b@mail.com", "a@mail.com?bcc=b@mail.com", 5]) {
    assert.throws(() => applyPatch(DEFAULT_CONTENT, { email }), ContentError, String(email));
  }
  for (const url of ["", "@nama", "nama", "javascript:alert(1)", "javascript://a.com/%0aalert(1)", "data:text/html,a.b", "mailto:a@mail.com", "https://"]) {
    assert.throws(() => social(url), ContentError, url);
  }
});

test("applyPatch mengurutkan, mengganti keterangan, dan menghapus foto", () => {
  const photo = (id: string) => ({ id, url: `/api/photo/${id}`, alt: id });
  const content = { ...DEFAULT_CONTENT, photos: [photo("a"), photo("b"), photo("c")] };
  const next = applyPatch(content, { photos: [{ id: "c", alt: "Baru" }, { id: "a", alt: "a" }] });
  assert.deepEqual(next.photos, [{ ...photo("c"), alt: "Baru" }, photo("a")]);
  assert.throws(() => applyPatch(content, { photos: [{ id: "a", alt: "x" }, { id: "a", alt: "y" }] }), ContentError);
});

test("applyPatch menolak isi yang salah", () => {
  const invalid = [
    null,
    [],
    "teks",
    { photo: null },
    { photos: [{ id: "tidak-ada", alt: "x" }] },
    { hero: null },
    { hero: { judul: "x" } },
    { hero: { title: "" } },
    { hero: { title: 5 } },
    { hero: { title: "x".repeat(81) } },
    { hero: { meta: [] } },
    { strip: ["satu"] },
    { expertise: [] },
    { expertise: [{ icon: "◎", title: "Tanpa deskripsi", tags: [] }] },
    { expertise: [{ icon: "◎", title: "x", description: "x", tags: [""] }] },
    { strip: ["A", "x".repeat(41)] },
    { projects: [] },
    { projects: [{ title: "Tanpa jenis", description: "x", tags: [] }] },
    { projects: [{ number: "01", type: "x", title: "x", description: "x", tags: [] }] },
    { experience: [] },
    { experience: [{ title: "Tanpa tanggal", role: "x", description: "x" }] },
    { experience: [{ date: "x".repeat(41), title: "x", role: "x", description: "x" }] },
    { credentials: [] },
    { credentials: [{ title: "Tanpa keterangan" }] },
    { credentials: [{ title: "x", detail: "x".repeat(61) }] },
  ];
  for (const body of invalid) {
    assert.throws(() => applyPatch(DEFAULT_CONTENT, body), ContentError, JSON.stringify(body));
  }
});

test("detectImageType membaca isi file, bukan namanya", () => {
  const bytes = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));
  assert.equal(detectImageType(bytes("\xff\xd8\xff\xe0")), "image/jpeg");
  assert.equal(detectImageType(bytes("\x89PNG\r\n\x1a\n")), "image/png");
  assert.equal(detectImageType(bytes("RIFF\0\0\0\0WEBPVP8 ")), "image/webp");
  assert.equal(detectImageType(bytes("<svg onload=alert(1)>")), null);
  assert.equal(detectImageType(new Uint8Array()), null);
});

test("parseCoordinates membaca lintang dan bujur, dan menolak yang di luar batas", () => {
  assert.deepEqual(parseCoordinates(" -7.27,112.74 "), [-7.27, 112.74]);
  for (const bad of ["", "abc", "-7.27", "112.74, -7.27", "-7,27, 112,74", "1, 2, 3"]) {
    assert.deepEqual(parseCoordinates(bad), [NaN, NaN]);
  }
});
