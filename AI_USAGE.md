# AI_USAGE.md

## İstifadə olunan alət
Claude (Anthropic), söhbət interfeysi vasitəsilə.

## AI-nın etdiyi iş
- Tapşırığın addımlara bölünməsi və ardıcıllığı.
- Skriptlərin kodu: step1.py, step2.py, step2_clean.py, step3.py, step3b.py, step4.py, step4b.py, step5.py, step6.py, step6b.py (PySpark və DuckDB).
- Təmizləmə qaydalarının, salting yanaşmasının və ölçmə metodunun təklifi.
- DECISIONS.md mətninin qaralaması.
- Xətaların izahı (məsələn, Windows-da winutils.exe / hadoop.dll problemi, Java 8 ilə uyğun PySpark 3.5.3 versiyası).
- Git əmrləri və .gitignore-un düzəldilməsi.

## Mənim etdiyim iş
- Mühitin qurulması: PySpark 3.5.3, winutils.exe və hadoop.dll, Git repo.
- Datanın öz ID-mlə (2026201210) yaradılması.
- Bütün skriptlərin öz kompüterimdə (8 nüvə, ~8 GB RAM) işə salınması, çıxışların yoxlanması, tapılan xətanın (.gitignore-da data qovluğunun Git-ə düşməsi) düzəldilməsi.
- Spark UI-da skew və keş nəticələrinin baxılması, bütün screenshot-ların çəkilməsi.
- Bütün commit-lərin edilməsi.
- Hesabatda yazılan bütün müddətlər mənim kompüterimdəki ölçmələrdir.

## Anlama
Kodun hissələrini izah etməyi şifahi müdafiəyə hazırlaşaraq öyrənirəm.