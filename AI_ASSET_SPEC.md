# Стандарт подготовки 3D-модели Blender для переноса в 3ds Max (Corona Legacy v2)

> **Памятка для любого ИИ-моделлера.** Прикрепляйте этот файл к промпту, когда просите любую нейросеть построить 3D-модель в Blender по референсу для последующей автоматической конвертации через `blend2corona_v2.exe`.

---

## 1. Обязательная структура папки модели

Модель всегда сдаётся в отдельной папке в следующем виде:

```text
<AssetName>/
├── <AssetName>.blend           # Сцена Blender (метрическая система, 1 ед. = 1 метр, ось Z вверх)
├── asset_materials.json        # Паспорт материалов (схема v1 — обязательно!)
└── textures/                   # Папка с текстурами (для всех материалов с mode = "textured")
    └── <material_slug>/        # Короткое латинское имя (wood_oak, fabric_boucle, leaf_ficus...)
        ├── basecolor.png       # Цвет (sRGB, 8-bit PNG/JPG)
        ├── roughness.png       # Шероховатость (Linear / Non-Color, 8-bit PNG)
        ├── normal.png          # Карта нормалей (Linear, Tangent-space OpenGL +Y)
        ├── bump.png            # Опционально: карта высот (Linear)
        ├── opacity.png         # Опционально (обязательно для FOLIAGE): белое=видно, чёрное=прозрачно
        ├── translucency.png    # Опционально (рекомендуется для FOLIAGE и тонких тканей): sRGB
        └── metallic.png        # Опционально: маска металличности (Linear)
```

---

## 2. Допустимые классы материалов (`class`)

Каждый материал в `asset_materials.json` обязан иметь ровно один из 12 классов:

| `class` | Рекомендуемый `mode` | Назначение | Как собирается в 3ds Max Corona |
|---|---|---|---|
| `METAL` | `parametric` или `textured` | Бронза, хром, латунь, алюминий, сталь | `CoronaLegacyMtl` (Diffuse ≈ 0, Reflect = BaseColor, Fresnel IOR 30–999) |
| `SEMI_METAL` | `parametric` или `textured` | Патинированный/окисленный металл | `CoronaLegacyMtl` (баланс Diffuse + тонированный Reflect) |
| `GLASS` | `parametric` | Стекло, хрусталь, колбы ламп | `CoronaLegacyMtl` (Diffuse 0, Refract 0.9–1.0, IOR 1.45–1.55) |
| `CARPAINT_COAT` | `parametric` или `textured` | Лакированное крыло велосипеда, автоэмаль, лакированная покраска | **`CoronaLayeredMtl`**: база `CoronaLegacyMtl` + прозрачный слой лака с Fresnel-маской `Falloff` |
| `FABRIC` | `textured` | Обивка кресла, букле, велюр, лён, абажур | `CoronaLegacyMtl` + `Falloff` (Sheen-высветление по краям) + карты ткани |
| `WOOD` | `textured` | Деревянные ножки, массив, шпон, кора | `CoronaLegacyMtl` с картами волокон; при `clearcoat > 0.05` оборачивается в лаковый `CoronaLayeredMtl` |
| `FOLIAGE` | `textured` | Листья растений, лепестки, трава | `CoronaLegacyMtl` + `opacityCutout = True` + `thin = True` + `levelTranslucency` + прожилки в `CoronaNormal` |
| `LEATHER` | `textured` | Кожаное седло, диван, ремни | `CoronaLegacyMtl` с картой кожи, Glossiness 0.45–0.75, IOR 1.52 |
| `RUBBER_MATTE` | `textured` или `parametric` | Шины велосипеда, грипсы, резина | `CoronaLegacyMtl` (глубокий тёмный Diffuse, Glossiness 0.25–0.45, протектор) |
| `CERAMIC_STONE` | `textured` или `parametric` | Терракотовый горшок, земля, бетон, камень, глазурованная керамика | `CoronaLegacyMtl` (для глазури задать низкий `roughness` или `clearcoat`) |
| `EMISSIVE` | `parametric` | LED-нити, светящиеся элементы, экраны | `CoronaLegacyMtl` (`levelSelfIllum` + `colorSelfIllum`) |
| `DIELECTRIC` | `parametric` или `textured` | Матовый/сатиновый пластик, краска, прочие диэлектрики | Стандартный диэлектрик `CoronaLegacyMtl` |

---

## 3. Точный формат `asset_materials.json`

Имена ключей внутри `"materials"` **должны в точности совпадать с именами материалов в `.blend`**.
Все числовые цвета `color`, `emission_color`, `translucency_color` задаются в **линейном RGB `[0..1, 0..1, 0..1]`** (как в `Principled BSDF` Blender).

```json
{
  "schema": "blend-corona-asset-materials",
  "version": 1,
  "asset": "Nordic_Corner_Showcase",
  "materials": {
    "Oak_Legs": {
      "class": "WOOD",
      "mode": "textured",
      "description": "Натуральный дуб с лёгким сатиновым маслом",
      "parts": ["Chair_Leg_FL", "Chair_Leg_FR", "Chair_Leg_BL", "Chair_Leg_BR"],
      "roughness": 0.42,
      "ior": 1.5,
      "clearcoat": 0.15,
      "coat_roughness": 0.12,
      "uv_mode": "uv",
      "tile_uv": [1.0, 1.0],
      "normal_strength": 0.65,
      "maps": {
        "basecolor": "textures/wood_oak/basecolor.png",
        "roughness": "textures/wood_oak/roughness.png",
        "normal": "textures/wood_oak/normal.png"
      }
    },
    "Boucle_Beige": {
      "class": "FABRIC",
      "mode": "textured",
      "description": "Светло-бежевая ткань букле для сиденья и спинки",
      "parts": ["Chair_Seat", "Chair_Backrest"],
      "roughness": 0.85,
      "sheen": 0.45,
      "sheen_lift": 0.35,
      "uv_mode": "uv",
      "tile_uv": [3.0, 3.0],
      "normal_strength": 0.85,
      "maps": {
        "basecolor": "textures/fabric_boucle/basecolor.png",
        "roughness": "textures/fabric_boucle/roughness.png",
        "normal": "textures/fabric_boucle/normal.png"
      }
    },
    "Ficus_Leaf": {
      "class": "FOLIAGE",
      "mode": "textured",
      "description": "Лист фикуса с прожилками, альфа-вырезом и просветом",
      "parts": ["Leaf_01", "Leaf_02"],
      "roughness": 0.32,
      "ior": 1.48,
      "thin": true,
      "opacity_cutout": true,
      "translucency": 0.35,
      "uv_mode": "unique",
      "tile_uv": [1.0, 1.0],
      "normal_strength": 0.75,
      "maps": {
        "basecolor": "textures/leaf_ficus/basecolor.png",
        "roughness": "textures/leaf_ficus/roughness.png",
        "normal": "textures/leaf_ficus/normal.png",
        "opacity": "textures/leaf_ficus/opacity.png",
        "translucency": "textures/leaf_ficus/translucency.png"
      }
    },
    "Bike_Fender_Crimson": {
      "class": "CARPAINT_COAT",
      "mode": "parametric",
      "description": "Металлик бордовый под глянцевым прозрачным лаком",
      "parts": ["Accent_Table_Top"],
      "color": [0.36, 0.035, 0.045],
      "metallic": 0.82,
      "roughness": 0.28,
      "clearcoat": 1.0,
      "coat_roughness": 0.03,
      "coat_ior": 1.54
    },
    "Brushed_Brass": {
      "class": "METAL",
      "mode": "parametric",
      "color": [0.76, 0.56, 0.24],
      "metallic": 0.96,
      "roughness": 0.22
    },
    "Clear_Glass": {
      "class": "GLASS",
      "mode": "parametric",
      "color": [0.97, 0.99, 1.0],
      "metallic": 0.0,
      "roughness": 0.02,
      "transmission": 1.0,
      "ior": 1.51,
      "thin": false
    }
  }
}
```

### Поля материала в `asset_materials.json`
- Обязательные: `class`, `mode` (`"parametric"` или `"textured"`).
- Для `mode = "textured"`: обязательно поле `maps` с относительными путями от папки `.blend` (минимум `basecolor`).
- Для всех `textured`-материалов: каждый меш с этим материалом в `.blend` **обязан иметь UV-развёртку** (`uv_layers >= 1`) с ненулевой площадью.
- `uv_mode`: `"uv"` (обычный тайлинг `tile_uv: [u, v]`), `"unique"` (1:1 без тайлинга, например листья) или `"realworld_mm"` (с указанием `tile_mm: [width_mm, height_mm]`).
- Доп. параметры по классам:
  - `CARPAINT_COAT` / лакированное `WOOD` / глазурованная `CERAMIC_STONE`: `clearcoat` (`0..1`), `coat_roughness` (`0.01..0.3`), `coat_ior` (`1.45..1.65`).
  - `FABRIC`: `sheen` (`0..1`), `sheen_lift` (`0.1..0.6` — мягкое высветление контуров ткани через `Falloff`), опционально `translucency`.
  - `FOLIAGE`: `opacity_cutout` (`true`), `thin` (`true`), `translucency` (`0.2..0.5`), карты `opacity` и `translucency`.
  - `EMISSIVE`: `emission_color`, `emission_strength`.

---

## 4. Правила моделирования в Blender для чистой конвертации

1. **Единицы и оси**: метрическая система (`1 BU = 1 м`), Z вверх, лицевая сторона модели смотрит в `-Y`, опора на `Z = 0` (для потолочных люстр — подвес сверху).
2. **Коллекции**:
   - саму модель (и её встроенные лампы) класть в коллекцию с именем модели;
   - студийный свет, пол, камеры и референсы (если создаются для превью в Blender) класть строго в отдельную верхнеуровневую коллекцию **`STUDIO`** или **`REFERENCES`** — экспортёр автоматически пропустит их в режиме `AUTO`.
3. **Никаких сложных Cycles-only процедурных деревьев** для дерева/ткани/листьев/земли: используйте реальные PNG-карты из `textures/<slug>/`, подключённые к `Principled BSDF` через `Image Texture` (`sRGB` для `basecolor`/`translucency`, `Non-Color` для `roughness`/`normal`/`bump`/`opacity`/`metallic`).
4. **Чёткое разделение деталей**: разные материалы назначайте либо на отдельные объекты, либо через чистые слоты материалов (Material IDs).
5. **Обязательная проверка**: перед сдачей убедитесь, что все файлы из `asset_materials.json` реально существуют, имена материалов совпадают 1-в-1, а у каждого текстурированного меша есть корректная UV-развёртка.
