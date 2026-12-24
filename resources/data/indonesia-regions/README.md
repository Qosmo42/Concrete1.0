# Indonesian administrative regions

Province and regency/city CSV files are copied from the `clean/` dataset at
https://github.com/prodhokter/dataset-wilayah-indonesia/tree/6c3b0fab94d4600cf33a428753d8df5cbe592b75.
The upstream project identifies Kepmendagri 2025 as its source; its MIT licence
is reproduced in this directory. On 17 December 2026, the codes and names were
compared with the annex to Kepmendagri 300.2.2-2138/2025, as published by the
Blitar district government:
https://data.blitarkab.go.id/public/assets/upload/pdf/regulasi/Keputusan_Menteri_Dalam_Negeri_Nomor_300.2.2-2138_Tahun_2025.pdf
(PDF SHA-256 `4a40e41cc2be515ca5b88df17a91e3f7ac6161ce7326a9fd38691753efa6b3fd`).
All 38 province codes and names and all 514 regency codes and names matched;
each regency code's first two digits matched its province. For two entries,
the decree's `Kab` abbreviation was expanded to `Kabupaten` before comparison.
The amendment 300.2.2-2430/2025, as published by the North Sumatra provincial
legal documentation service, changes the Aceh and North Sumatra summary and
island sections, not the regency/city detail section. Its amended province
summary retains the same province codes and names:
https://jdih.sumutprov.go.id/assets/reg/1753776905441_KEPMEN_NOMOR_300222430_TAHUN_2025.pdf
(PDF SHA-256 `4b5fd2023b8fc0efd4910c5490997c93107d227937536e6cfef414d05f315886`).
This verifies the copy against the cited 2025 decrees, not any later changes.

SHA-256: `provinces.csv` 44526346cd05cb64a502336ae81a34ebb782f61f603b0ce051c34c94f58e1fbd;
`regencies.csv` b5d59362e312b490cd96aad0236d20cb10684b0af7cabef94cf5b7589cc0a2a8.
