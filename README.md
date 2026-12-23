# Blend2Corona v2 — Карманная 3D-фабрика: Blender → 3ds Max (Corona Legacy)

![Blend2Corona v2 — Карманный 3D-комбайн на флешке](illustrations/01_usb_combine_hero.png)

**Blend2Corona v2** — автономная настольная утилита на Rust (`blend2corona_v2.exe`, один файл ~7.6 МБ), которая превращает связку **ИИ-моделирование в Blender → 3ds Max + Chaos Corona** в воспроизводимый конвейер в один клик.

> **Скачать готовый `blend2corona_v2.exe` и иллюстрированный PDF-гайд (`Blend2Corona_v2_Guide.pdf`) → [GitHub Releases (v2.0.0)](https://github.com/LAPTOPDDD/blend2corona-v2/releases/latest)**

Не нужно открывать окна Blender и 3ds Max, вручную пересобирать материалы, исправлять сломанную триангулированную сетку или заново объяснять ИИ правила моделирования на новом компьютере — **и скрипты конвертации, и все 3D-скиллы для ИИ вшиты прямо внутрь одного `.exe`**.

---

## Зачем это нужно

В типовом рабочем процессе между Blender и 3ds Max / Corona постоянно возникают одни и те же проблемы:
- при обычном экспорте теряются модификаторы `Subsurf` (либо сетка запекается в сотни тысяч треугольников вместо лёгкого `Editable Poly` + `TurboSmooth`);
- материалы `Principled BSDF` и процедурные шейдеры Cycles не переносятся в **`CoronaLegacyMtl`** — металл превращается в матовый пластик, лак исчезает, листья теряют просвет и вырез;
- при работе с ИИ на разных компьютерах приходится каждый раз заново объяснять требования к квад-топологии, UV-развёртке и текстурам.

**Blend2Corona v2** решает все три задачи сразу.

![Конвейер от Blender SubD и PBR-карт до готового рендера Corona](illustrations/02_pipeline_workflow.png)

---

## Ключевые возможности

### 1. Чистая геометрия 1-в-1 (без триангуляции и запекания SubD)
- Автоматически распознаёт замыкающий модификатор `Subsurf` (Catmull-Clark) в Blender, временно отключает его на момент экспорта и переносит в FBX **исходную базовую квад-сетку и UV-развёртку без изменений** (`use_triangles=False`).
- В 3ds Max объекты приходят как чистый **`Editable Poly`** с точным совпадением количества квадов, иерархии, инстансов, Material ID и габаритов (автопроверка до `0.0001 мм`), а сверху автоматически навешивается неразрушающий **`TurboSmooth`** с теми же итерациями и `isolineDisplay = True`.

### 2. 12 классов материалов для `CoronaLegacyMtl` и `CoronaLayeredMtl`
Конвертер поддерживает строгий стандарт паспорта **`asset_materials.json`** (плюс 100% обратную совместимость в режиме `AUTO` для обычных `.blend` без паспорта):

| Класс | Сборка в 3ds Max / Chaos Corona |
|---|---|
| `METAL` / `SEMI_METAL` | `CoronaLegacyMtl` с точным физическим расчётом `Diffuse / Reflect / Fresnel IOR (7..999)` и `Glossiness = 1 − Roughness` |
| `GLASS` | `CoronaLegacyMtl` (`Diffuse 0`, `Refract`, `IOR`, `Glossiness`, `Thin`) |
| `CARPAINT_COAT` | Двухслойный **`CoronaLayeredMtl`**: металлик/эмаль в базе + прозрачный глянцевый лак через Fresnel-маску `Falloff` |
| `WOOD` | `CoronaLegacyMtl` с картами волокон + авто-слой лака `CoronaLayeredMtl` при `clearcoat > 0` |
| `FABRIC` | `CoronaLegacyMtl` + тканевый **`Falloff` (Perpendicular/Parallel)** в Diffuse для мягкого контурного пуха (`Sheen`) |
| `FOLIAGE` | `CoronaLegacyMtl` с `opacityCutout = True`, `thin = True`, просветом `levelTranslucency` и прожилками в `CoronaNormal` |
| `LEATHER` / `RUBBER_MATTE` / `CERAMIC_STONE` | Настроенные пресеты `CoronaLegacyMtl` (с опциональной глазурью) |
| `EMISSIVE` / `DIELECTRIC` | Самоосвещение `levelSelfIllum` и стандартные диэлектрики |

- Все созданные материалы сразу раскладываются в слоты Material Editor (1–24) и включают `showTextureMap` для отображения текстур во вьюпорте 3ds Max.
- Прямо в окне программы на вкладке **«Материалы»** можно сменить класс любого материала перед запуском.

### 3. Автоматическая HDRI-студия и контрольный рендер
- В фоне (`3dsmaxbatch.exe`) настраивает Corona Renderer (фильтр `Tent` + Intel OIDN AI Denoiser + мягкий Bloom & Glare), подключает сферическую HDRI-карту, ставит авто-камеру `BCB_Preview_Camera` (3/4, заполнение кадра ~80%) на отдельный слой `BCB_Studio`, сохраняет `.max` и рендерит контрольный PNG в ту же папку.
- В интерфейсе доступны выбор любой HDRI (`.exr`/`.hdr`), режим фона (**Тёмный / Светлый / Белый / HDRI**), яркость/поворот HDRI, экспозиция, число пассов и разрешение.
- Рядом со сценой сохраняются `materials.md`, `materials_table.csv` (UTF-8 BOM для Excel) и `import_report.json`.

### 4. Портативные 3D-скиллы для ИИ прямо внутри `.exe`
![Подключение флешки к новому ПК и мгновенное развёртывание 3D-скиллов](illustrations/03_new_pc_usb_magic.png)

Внутри `blend2corona_v2.exe` вшиты 3 специализированных скилла для ИИ-агентов (**OpenCode, Codex, Cursor, Claude Code** и др.):
1. **`blend-corona-asset-pack`** — стандарт паспорта `asset_materials.json`, генератор бесшовных PBR-карт `pbr_map_gen.py` (**работает даже на чистом ПК без системного Python и Pillow** — через встроенный Python самого Blender) и валидатор UV `validate_asset_pack.py`.
2. **`professional-subd-topology`** — правила 100% квад-топологии под SubD/TurboSmooth, `check_obj.py` и все 5 визуальных схем-шпаргалок.
3. **`procedural-product-modeling`** — методика параметрического моделирования по референсу и сверки пропорций.

По нажатию **«ИИ-скиллы»** в окне программы они разворачиваются за долю секунды:
- **Локально в папку проекта** → `.opencode/skills/` *(максимальный приоритет в OpenCode — перебивает старые глобальные скиллы)* + `.agents/skills/` *(кросс-агентный стандарт)* + `AGENTS.md` + `AI_ASSET_SPEC.md`.
- **Глобально на новый ПК** → `~/.config/opencode/skills/` и `~/.agents/skills/` (OpenCode V2 подхватывает их сразу без перезапуска).

---

## Быстрый старт на новом компьютере

### Требования
- **Windows 10 / 11 (x64)**
- **Blender 4.2 – 5.2+** (определяется автоматически в `C:\Program Files\Blender Foundation\...` или через `BLENDER_EXE`)
- **3ds Max 2024+ с Chaos Corona** (`3dsmaxbatch.exe`, определяется автоматически в `C:\Program Files\Autodesk\...` или через `MAXBATCH_EXE`)
- *(Опционально)* Папка с HDRI-картами (`.exr`/`.hdr`), по умолчанию `D:\HDRI` — можно выбрать любую папку в окне программы.

### Развёртывание за 3 шага
1. Скопируйте **`blend2corona_v2.exe`** в удобную папку (или запускайте прямо с флешки).
2. Нажмите в верхней панели **«ИИ-скиллы»** → **«Сгенерировать скиллы в папку проекта»** (для одного проекта) или **«Установить глобально на этот ПК»** (один раз для всех будущих проектов).
3. *(Опционально)* Нажмите **«+ Меню ПКМ v2»** — добавит пункт *«Конвертировать в 3ds Max (Corona Legacy v2)»* в контекстное меню Windows для `.blend`-файлов и папок (без прав администратора, в `HKCU`).

### Использование
- Кликните **ПКМ по `.blend`-файлу** → *«Конвертировать в 3ds Max (Corona Legacy v2)»*, **или** перетащите `.blend` (или папку с моделью) прямо в открытое окно `blend2corona_v2.exe`.
- Если рядом лежит `asset_materials.json`, появится зелёный бейдж `✓ Паспорт asset_materials.json`.
- Выберите HDRI, фон и пассы и нажмите **«▶ Старт»**.
- Результат появится рядом с `.blend` в папке `<ИмяМодели>_Corona\`:
  - `<ИмяМодели>_CoronaLegacy.max` — готовая сцена 3ds Max;
  - `<ИмяМодели>_preview.png` — контрольный рендер из Corona;
  - `geometry.fbx` + `maps\` — экспортированная квад-геометрия и текстуры;
  - `materials.md`, `materials_table.csv`, `import_report.json`.

### Консольные флаги `blend2corona_v2.exe`
```powershell
# Развернуть все 3D-скиллы в указанную папку проекта (.opencode + .agents + AGENTS.md + AI_ASSET_SPEC.md)
blend2corona_v2.exe --deploy-skills "D:\Projects\MyChair"

# Установить 3D-скиллы глобально на текущий ПК
blend2corona_v2.exe --install-skills-global

# Добавить / удалить пункт в контекстном меню Windows (ПКМ)
blend2corona_v2.exe --install-menu
blend2corona_v2.exe --uninstall-menu

# Запустить автоконвертацию конкретного .blend с последними сохранёнными настройками
blend2corona_v2.exe "D:\Projects\MyChair\Chair.blend" --auto
```

---

## Стандарт пакета модели (для любого ИИ)

Полная спецификация для сторонних нейросетей (ChatGPT, Claude, Cursor и др.) находится в файле **[`AI_ASSET_SPEC.md`](AI_ASSET_SPEC.md)** — его можно просто прикладывать в чат вместе с референсом:

```text
MyModel/
├── MyModel.blend              # Чистая квад-сетка SubD + UV на всех текстурных объектах
├── asset_materials.json       # Паспорт материалов (классы, режимы, параметры, пути к картам)
└── textures/
    └── <material_slug>/
        ├── basecolor.png      # sRGB
        ├── roughness.png      # Linear
        ├── normal.png         # Linear (OpenGL +Y)
        ├── opacity.png        # Опционально (для FOLIAGE)
        └── translucency.png   # Опционально (для FOLIAGE / FABRIC)
```

---

## Структура репозитория и сборка из исходников

```text
.
├── blend2corona_v2.exe        # Готовый автономный бинарник (Windows x64)
├── Blend2Corona_v2_Guide.pdf  # Иллюстрированное руководство пользователя
├── AI_ASSET_SPEC.md           # Спецификация пакета модели для сторонних ИИ
├── blender_export.py          # Скрипт экспорта для Blender (также вшит в .exe)
├── max_import.py              # Скрипт импорта + CoronaLegacyMtl/LayeredMtl (также вшит в .exe)
├── blend_to_corona_v2.cmd     # Batch-обёртка для консольного запуска без GUI
├── illustrations/             # Иллюстрации проекта
└── rust_app/                  # Исходный код Rust GUI (eframe/egui) + bundled_skills/
```

### Сборка `blend2corona_v2.exe` (Rust 1.85+)
```powershell
cd rust_app
cargo build --release
copy target\release\blend2corona_v2.exe ..\blend2corona_v2.exe
```
При сборке `blender_export.py`, `max_import.py`, иконка и все 3 скилла из `rust_app/bundled_skills/` автоматически вшиваются внутрь `.exe`.
