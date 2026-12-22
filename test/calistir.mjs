// Kişi-4 otomatik veri testi. Kullanım (proje kökünden): node test/calistir.mjs
// Önce: python test/veri-uret.py
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
const root = path.join(here, 'veri');
const desc = Object.fromEntries(fs.readFileSync(path.join(root, 'ACIKLAMA.txt'), 'utf8').trim().split('\n').map((l) => l.split('\t')));
const results = [];
for (const set of fs.readdirSync(root).filter((d) => fs.statSync(path.join(root, d)).isDirectory()).sort()) {
  let r;
  try { r = JSON.parse(execFileSync(process.execPath, [path.join(here, 'tek-set.mjs'), path.join(root, set)], { encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] })); }
  catch (e) { r = { set, hatalar: [`süreç çöktü: ${(e.stderr || e.message).toString().split('\n').find((l) => /Error/.test(l)) ?? e.message}`], uyarilar: [], ozet: {} }; }
  r.aciklama = desc[set] ?? '';
  r.sonuc = r.hatalar.length ? 'ÇÖKTÜ' : r.uyarilar.length ? 'SESSİZ HATA' : r.ozet.veriSorunu ? 'UYARDI' : 'TEMİZ';
  results.push(r);
  console.log(`${r.sonuc.padEnd(12)} ${set.padEnd(28)} ${r.aciklama}`);
  r.hatalar.forEach((h) => console.log(`    ✗ ${h}`));
  r.uyarilar.slice(0, 6).forEach((u) => console.log(`    ! ${u}`));
  (r.veriSorunlari ?? []).slice(0, 3).forEach((u) => console.log(`    ✓ uyarı: ${u}`));
}
fs.writeFileSync(path.join(here, 'sonuc.json'), JSON.stringify(results, null, 2));
