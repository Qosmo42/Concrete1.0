# Kişi-4 test verisi üreticisi: normal + hatalı ERP dışa aktarımları
# Kullanım: python test/veri-uret.py   (proje kökünden)
import os, shutil, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'public', 'data')
OUT = os.path.join(ROOT, 'test', 'veri')
if os.path.isdir(OUT): shutil.rmtree(OUT)

def kopya(ad, sablon='metal'):
    d = os.path.join(OUT, ad); shutil.copytree(os.path.join(SRC, sablon), d); return d
def oku(d, f): return open(os.path.join(d, f), encoding='utf-8').read()
def yaz(d, f, s, enc='utf-8'): open(os.path.join(d, f), 'w', encoding=enc, newline='').write(s)
def satir_degis(d, f, eski, yeni):
    s = oku(d, f); assert eski in s, (f, eski); yaz(d, f, s.replace(eski, yeni, 1))

ACIKLAMA = {}
# ── Normal setler ──
kopya('N1-normal-metal'); ACIKLAMA['N1-normal-metal'] = 'Örnek metal verisi, değişiklik yok'
kopya('N2-normal-gida', 'gida'); ACIKLAMA['N2-normal-gida'] = 'Örnek gıda verisi, değişiklik yok'

# ── Hatalı setler (gerçek ERP/Excel dışa aktarımlarında sık görülenler) ──
d = kopya('H01-binlik-ayrac')
satir_degis(d, 'urun.csv', 'KM-200;Konveyör Modülü KM-200;14500;12400;4300', 'KM-200;Konveyör Modülü KM-200;14.500,00;12.400,00;4.300')
ACIKLAMA['H01-binlik-ayrac'] = 'Fiyat ve talepte binlik ayraç: 14.500,00 (Excel TR varsayılanı)'

d = kopya('H02-iso-tarih')
satir_degis(d, 'is_emri.csv', '19.12.2026 18:00', '2026-12-19 18:00')
ACIKLAMA['H02-iso-tarih'] = 'İş emri termini ISO biçiminde: 2026-12-19 18:00'

d = kopya('H03-bos-rota'); yaz(d, 'rota.csv', 'urun_kodu;sira;istasyon;sure_dk\n')
ACIKLAMA['H03-bos-rota'] = 'rota.csv yalnızca başlık satırı (operasyon süresi yok)'

d = kopya('H04-bilinmeyen-makine'); satir_degis(d, 'rota.csv', 'KM-200;2;M02;3', 'KM-200;2;M99;3')
ACIKLAMA['H04-bilinmeyen-makine'] = 'Rotada makine listesinde olmayan istasyon: M99'

d = kopya('H05-bilinmeyen-raf'); satir_degis(d, 'stok.csv', ';C-01-2;', ';E-01-2;')
ACIKLAMA['H05-bilinmeyen-raf'] = 'Stokta depoda olmayan lokasyon: E-01-2 (satır sessizce düşer mi?)'

d = kopya('H06-negatif-stok')
s = oku(d, 'stok.csv').splitlines(); h = s[0].split(';'); i = h.index('miktar')
r = s[1].split(';'); r[i] = '-5'; s[1] = ';'.join(r); yaz(d, 'stok.csv', '\n'.join(s) + '\n')
ACIKLAMA['H06-negatif-stok'] = 'Negatif stok miktarı: -5'

d = kopya('H07-bilinmeyen-urun'); satir_degis(d, 'is_emri.csv', 'IE-24081;Yıldız Otomotiv;KM-200', 'IE-24081;Yıldız Otomotiv;XX-999')
ACIKLAMA['H07-bilinmeyen-urun'] = 'İş emrinde ürün listesinde olmayan ürün: XX-999'

d = kopya('H08-farkli-baslik'); satir_degis(d, 'stok.csv', 'stok_kodu;stok_adi;birim', 'Stok Kodu;Stok Adı;Birim')
ACIKLAMA['H08-farkli-baslik'] = 'ERP başlıkları farklı yazılmış: "Stok Kodu", "Stok Adı"'

d = kopya('H09-virgul-ayrac'); yaz(d, 'is_emri.csv', oku(d, 'is_emri.csv').replace(';', ','))
ACIKLAMA['H09-virgul-ayrac'] = 'is_emri.csv ; yerine , ile ayrılmış'

d = kopya('H10-tamamlanan-fazla'); satir_degis(d, 'is_emri.csv', 'IE-24081;Yıldız Otomotiv;KM-200;60;22', 'IE-24081;Yıldız Otomotiv;KM-200;60;75')
ACIKLAMA['H10-tamamlanan-fazla'] = 'Tamamlanan (75) sipariş miktarından (60) fazla'

d = kopya('H11-tirnakli-alan')
s = oku(d, 'stok.csv'); first = s.splitlines()[1]; parts = first.split(';'); parts[1] = '"Konveyör; Modül KM-200"'
yaz(d, 'stok.csv', s.replace(first, ';'.join(parts), 1))
ACIKLAMA['H11-tirnakli-alan'] = 'Excel tırnaklı alan, içinde ayraç var: "Konveyör; Modül"'

d = kopya('H12-ansi-turkce')
yaz(d, 'musteri.csv', oku(d, 'musteri.csv'), enc='cp1254')
yaz(d, 'is_emri.csv', oku(d, 'is_emri.csv'), enc='cp1254')
ACIKLAMA['H12-ansi-turkce'] = 'Excel "CSV (noktalı virgülle ayrılmış)" ANSI/Windows-1254 kaydı (UTF-8 değil)'

d = kopya('H13-bos-makine'); yaz(d, 'makine.csv', 'makine_kodu;makine_adi;tip;operator;guc_kw\n')
ACIKLAMA['H13-bos-makine'] = 'makine.csv boş'

d = kopya('H14-sifir-sure'); satir_degis(d, 'rota.csv', 'KM-200;1;M01;3,5', 'KM-200;1;M01;0')
ACIKLAMA['H14-sifir-sure'] = 'Operasyon süresi 0 dk'

d = kopya('H15-yinelenen-is-emri')
s = oku(d, 'is_emri.csv'); l = s.splitlines()[1]; yaz(d, 'is_emri.csv', s.rstrip('\n') + '\n' + l + '\n')
ACIKLAMA['H15-yinelenen-is-emri'] = 'Aynı iş emri numarası iki kez'

d = kopya('H16-gecmis-termin'); satir_degis(d, 'is_emri.csv', '19.12.2026 18:00', '10.12.2026 18:00')
ACIKLAMA['H16-gecmis-termin'] = 'Termini 9 gün önce geçmiş sipariş'

d = kopya('H17-satinalma-gecmisi-yok'); yaz(d, 'satinalma_gecmisi.csv', ''); yaz(d, 'tedarikci.csv', 'tedarikci;soz_verilen_teslim_gun;fiyat_farki_yuzde\n')
ACIKLAMA['H17-satinalma-gecmisi-yok'] = 'Satınalma geçmişi ve tedarikçi listesi boş (yeni müşteri)'

d = kopya('H18-buyuk-veri')
s = oku(d, 'is_emri.csv').rstrip('\n').splitlines(); base = s[1].split(';')
for k in range(40):
    r = base[:]; r[0] = f'IE-9{k:04d}'; r[4] = '0'; r[6] = str(100 + k); s.append(';'.join(r))
yaz(d, 'is_emri.csv', '\n'.join(s) + '\n')
ACIKLAMA['H18-buyuk-veri'] = '40 ek iş emri (performans; 100+ iş emrinde analiz 24 sn sürüyor, ayrıca ölçüldü)'

with open(os.path.join(OUT, 'ACIKLAMA.txt'), 'w', encoding='utf-8') as f:
    for k, v in ACIKLAMA.items(): f.write(f'{k}\t{v}\n')
print(len(ACIKLAMA), 'set üretildi ->', OUT)
