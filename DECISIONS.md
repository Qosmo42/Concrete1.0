# DECISIONS.md: Həftə 5 qərar jurnalı (ID 2026201210)

## Qərar 1. Partition sayı: `spark.sql.shuffle.partitions` = 8
- **Seçilən:** 8 (kompüterdə 8 nüvə var).
- **Rədd edilən:** standart 200.
- **Səbəb:** rayon × gün aqreqasiyasının nəticəsində cəmi 1008 qrup var. 200 partition-da hər task-a bir neçə sətir düşür və task-ları işə salmaq işin özündən baha başa gəlir. Ölçmə (AQE söndürülüb, 3 run orta): 200 partition 1,75 san, 8 partition 0,72 san (təxminən 2,4 dəfə sürətli).
- **Məhdudiyyət:** böyük data üçün 200 və ya daha çox məntiqli ola bilər.

## Qərar 2. Join strategiyası: zonalar cədvəli üçün broadcast join
- **Seçilən:** `F.broadcast(zones)`, plan `BroadcastHashJoin ... BuildRight`.
- **Rədd edilən:** SortMergeJoin (`autoBroadcastJoinThreshold = -1`).
- **Səbəb:** zonalar cədvəli cəmi 130 sətirdir, 5,18 milyon sətirlik cədvəli shuffle etmək lazım deyil. Ölçmə: broadcast ≈ 1,2 san, sortmerge ≈ 3,4 san (təxminən 2,8 dəfə). Sortmerge planında hər iki tərəf 200 partition-a shuffle və sort olunur.

## Qərar 3. Partition açarı: data lake üçün `day`
- **Seçilən:** `partitionBy("day")`, nəticədə 84 qovluq və 168 fayl.
- **Rədd edilən:** `pickup_zone` ilə partitionlama.
- **Səbəb:** zona açarı skew-lidir: zona 5 datanın 45,44 %-ni təşkil edir, yəni bir qovluq çox böyük, qalanları çox kiçik olardı. Gün açarı bərabər paylanır (hər gün təxminən 62 000 sətir) və sorğular çox vaxt tarix üzrə filtrlənir. Planda `PartitionFilters: [(day = 2026-02-10)]` pruning-i göstərir.
- **Qeyd:** hər fayl cəmi 0,45 MB-dır (kiçik fayl problemi). `repartition("day")` ilə hər gün üçün 1 fayl almaq olardı.

## Qərar 4. Təmizləmə: mənfi `fare` və sıfır məsafəli gedişlər silinir
- **Seçilən:** `fare < 0` (10 591 sətir) və `distance_km <= 0` (11 sətir) silinir. `payment` üçün `lower(trim(...))`.
- **Rədd edilən:** `abs(fare)` ilə düzəltmək.
- **Səbəb:** mənfi işarənin səhv olduğunu bilmirik, düzəltmək məlumat uydurmaq olardı. UDF istifadə olunmayıb, Spark-ın hazır funksiyaları yetərlidir.

## Qərar 5. Skew həlli: salting, N = 16
- **Seçilən:** `salt = int(rand * 16)`, zonalar cədvəli 16 dəfə çoxaldılır, iki mərhələli aqreqasiya. Orta məsafə cəm / say kimi hesablanır.
- **Rədd edilən:** ortalamaların ortalamasını götürmək (səhv nəticə verərdi), N = 200 (zonalar cədvəli çox şişərdi).
- **Nəticə:** ən yavaş task 2 s-dən 0,3 s-ə, max sətir sayı 2 355 653-dən 169 646-ya endi. Amma ümumi müddət 1,9 san-dən 4,3 san-ə çıxdı, çünki bu kiçik datada əlavə iş skew-un cəriməsindən böyükdür.

## Qərar 6. `cache()` istifadə olunmur
- **Seçilən:** keşsiz.
- **Rədd edilən:** `cache()` ilə.
- **Səbəb:** keş doldurulanda 154 MiB yaddaş tutur və ilk tur 3,7 san əlavə xərc yaradır, sonrakı turda qazanc cəmi ≈ 0,15 san-dir. İki aqreqasiya üçün keş özünü ödəmir.