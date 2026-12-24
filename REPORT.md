# REPORT.md: Həftə 5, PySpark, skew və data lake (ID 2026201210)

## Mühit
Windows, 8 nüvə, 7 958 MB RAM (~8 GB), Java 1.8.0_431, Python 3.10.7, PySpark 3.5.3, `spark.driver.memory=4g`. Sessiya adı `w5_2026201210`. Bütün müddətlər mənim kompüterimdə ölçülüb və hər dəfə bir qədər dəyişir.

## 1. Hazırlıq
- Sətir sayı: **5 194 970**, partition sayı: **8**, zona sayı: **130**.
- Sxem: `trip_id` long, `pickup_ts` timestamp_ntz, `pickup_zone` long, `distance_km` double, `fare` double, `payment` string.

## 2. Təmizləmə (UDF-siz)
| Problem | Say | Qayda |
|---|---|---|
| `payment` yazılışı (`CARD ` ≠ `card`) | 1 297 534 | `lower(trim(...))` |
| `fare < 0` | 10 591 | sətir silinir |
| `distance_km <= 0` | 11 | sətir silinir |
| null, təkrar `trip_id`, `fare = 0` | 0 | tələb olunmur |

Silinən: 10 602 sətir. Təmiz data: **5 184 368** sətir. `payment` dəyərləri: app 1 297 593, card 2 591 862, cash 1 294 913.

## 3. Join və aqreqasiya
- `explain()` planında: `BroadcastHashJoin ... Inner, BuildRight`. Nəticə: 1008 sətir (12 rayon × 84 gün), cəmi 5 184 368 gediş. Spark SQL və DataFrame nəticələri eynidir.
- Müddət: broadcast ≈ 1,2 san, broadcast-sız (`SortMergeJoin`, hər iki tərəf 200 partition-a shuffle) ≈ 3,4 san, yəni təxminən 2,8 dəfə fərq.

## 4. Skew
- Skew zonası: **5**, 2 355 652 gediş = **45,44 %**. İkinci zona 0,43 %, bərabər paylanmada hər zona 0,77 % olardı.
- Spark UI (AQE söndürülüb), join + groupBy zona, Stage 21: Duration median 16 ms, **max 2 s**. Shuffle Read median 0 sətir, **max 2 355 653 sətir**.
- Salting (N = 16), Stage 29: Duration median 84 ms, **max 0,3 s**. Shuffle Read max **169 646 sətir**.
- Nəticələr eynidir: bütün zonalar üçün gediş sayı, gəlir və orta məsafə bərabərdir.
- Divar saatı müddəti: baza ≈ 1,9 san, salting ≈ 4,3 san (salting daha yavaş). Bütün task-ların cəmi vaxtı 8 s-dən 19 s-ə çıxıb. Səbəb: zonalar cədvəli 130-dan 2080 sətirə çoxalır, ikinci mərhələ əlavə olunur. Bu kiçik datada skew-un cəriməsi cəmi ~2 saniyədir və salting-in əlavə xərci onu üstələyir.

## 5. Performans parametrləri
| Ölçmə | Müddət (3 run orta) |
|---|---|
| `shuffle.partitions` = 200 | 1,75 san |
| `shuffle.partitions` = 8 | 0,72 san |
| İki aqreqasiya, keşsiz | 1,95 san |
| Keşli, 1-ci tur (keşi doldurur) | 5,61 san |
| Keşli, 2-ci tur | 1,80 san |

8 partition 2,4 dəfə sürətlidir, çünki nəticədə cəmi 1008 qrup var və 200 task-ın planlaşdırma xərci işdən böyükdür. Keş 154 MiB yaddaş tutur, ilk tur 3,7 san əlavə xərc yaradır, sonrakı turda qazanc ≈ 0,15 san-dir. İki aqreqasiya üçün `cache()` özünü ödəmir.

## 6. Data lake
- `partitionBy("day")`: **84 qovluq, 168 fayl** (hər qovluqda 2), cəmi 75,3 MB, orta fayl 0,45 MB (kiçik fayl problemi).
- Planda `PartitionFilters: [isnotnull(day), (day = 2026-02-10)]`: partition pruning işləyir.
- Bir gün sorğusu: lake 0,17 san, partitionsız `clean_` 0,23 san.

### Spark lazım idimi, yoxsa DuckDB kifayət edərdi?
| Ölçmə | Spark | DuckDB |
|---|---|---|
| Rayon × gün aqreqasiya, isinmiş | ≈ 1,0 san (0,72 san ilə 8 partition) | 0,15 san |
| İlk işə salma | 3,7 san | 0,28 san |
| Bir günün sorğusu | 0,17 san | 0,02 san |

DuckDB eyni nəticəni (1008 sətir, 5 184 368 gediş, eyni ilk sətir) 5-8 dəfə sürətli verdi. Data cəmi 75 MB Parquet-dir və bir kompüterin yaddaşına sığır, ona görə **bu data üçün DuckDB kifayət edərdi**. Spark-ın üstünlüyü data bir maşına sığmayanda və cluster-də işləyəndə görünür.

## Maraqlı məsləhətlər (öz sözünlə dəyiş)
- `setJobDescription`: Spark UI-da onlarla job arasında hansının hansı addım olduğunu dərhal tapmağa imkan verdi.
- AQE-ni söndürmək: AQE açıq olanda Spark partition sayını və skew-u özü düzəldə bilir, ona görə söndürməsəm skew-u UI-da görə və `shuffle.partitions` fərqini ölçə bilməzdim.
- DuckDB ilə müqayisə: "böyük data" anlayışı kompüterdən asılıdır, 5 milyon sətir bu kompüter üçün Spark tələb etmir.

## Maraqlı sual: 16 nüvə, 1 task 30 san, 15 task 1 san
İş **≈ 30 saniyə** çəkir. Stage bütün task-lar bitəndə tamamlanır, 15 nüvə 1 saniyədən sonra boş qalır və ən yavaş task-ı gözləyir. Bu, mənim datamda da görünür: ən yavaş task median-dan təxminən 125 dəfə uzun çəkdi.