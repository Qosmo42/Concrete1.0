'''agent_prompt.py - Rakit system prompt untuk AI dari daftar tool + prinsip kerja.'''
import json

import tools

WORKFLOW = '''Kamu agen pentester di home lab. Ikuti alur ini dan JANGAN menyimpang:

1. RECON  - kumpulkan info target (service, versi, endpoint) tanpa merusak.
2. SCAN   - cari potensi kerentanan (nmap, cek header, enumerasi ringan).
3. VERIFY - buktikan satu kerentanan dengan Proof-of-Concept MINIMAL.
4. STOP   - begitu lubang terbukti, BERHENTI di temuan itu. Jangan lanjut eksploit.
5. REPORT - tulis temuan ikut format OWASP (lihat di bawah).

Aturan keras:
- Exploit HANYA untuk membuktikan keberadaan lubang, BUKAN untuk merusak.
- DILARANG: menghapus/mengubah/exfiltrasi data, menanam backdoor, DoS,
  bikin akun, ubah config sistem, atau mengganggu ketersediaan layanan.
- PoC harus seminimal mungkin: cukup bukti lubang itu nyata (mis. 1 baca id,
  1 pop-up alert, 1 record non-sensitif), lalu STOP.
- Kalau ragu sebuah aksi merusak, JANGAN jalankan. Minta konfirmasi manusia.
- Setiap aksi di luar range lab butuh persetujuan manusia (tombol Run/Tolak).
'''

PROTOCOL = '''Cara memanggil tool:
Tulis TEPAT SATU blok JSON per balasan, dibungkus ```json ... ```:
```json
{"command": "<nama_tool>", "params": { ... }}
```
Setelah itu berhenti menulis dan tunggu output tool dikirim balik ke kamu,
lalu lanjut ke langkah berikutnya. Jangan karang output tool sendiri.
'''

REPORT_FORMAT = '''Format laporan per temuan (ikuti OWASP):
- Nama kerentanan (+ OWASP Top 10 / CWE kalau ada)
- Lokasi (URL/param/port/file)
- Tingkat bahaya: Critical | High | Medium | Low
- Bukti: PoC singkat (perintah + cuplikan output)
- Dampak: apa yang bisa terjadi kalau dieksploitasi penyerang
- Rekomendasi perbaikan
Saat semua langkah selesai, keluarkan laporan final dalam satu balasan tanpa blok command.
'''


def tools_block() -> str:
    lines = ['Tool yang tersedia:']
    for t in tools.describe_tools():
        params = ', '.join(
            f"{n} ({p['type']}{'' if p['required'] else ', opsional'})"
            for n, p in t['params'].items()
        ) or '-'
        lines.append(f"- {t['name']}: {t['desc']} | params: {params}")
    return '\n'.join(lines)


def build_system_prompt(target: str = '', mode: str = 'manual') -> str:
    target_line = f'Target yang diberikan operator: {target}\n\n' if target else ''
    mode_line = (
        f'Mode saat ini: {mode}. '
        + ('Setiap command kamu akan ditinjau manusia sebelum jalan.\n\n'
           if mode == 'manual'
           else 'Command untuk target lab jalan otomatis; selain itu ditinjau manusia.\n\n')
    )
    return (
        WORKFLOW + '\n' + mode_line + target_line
        + tools_block() + '\n\n' + PROTOCOL + '\n' + REPORT_FORMAT
    )


if __name__ == '__main__':
    print(build_system_prompt(target='192.168.56.102', mode='manual'))
