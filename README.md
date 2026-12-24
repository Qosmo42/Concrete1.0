
<div align="center">
  <img src="assets/zmax_logo.png" alt="ZMAX Pets logo" width="180">

  # ZMAX Pets 🐾

  **Interactive desktop companions for Windows**  
  **شخصيات تفاعلية لسطح المكتب على Windows**

  ![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?style=for-the-badge&logo=windows&logoColor=white)
  ![Python](https://img.shields.io/badge/Python-3.10%2B-00A8FF?style=for-the-badge&logo=python&logoColor=white)
  ![PySide6](https://img.shields.io/badge/UI-PySide6-0078D4?style=for-the-badge&logo=qt&logoColor=white)
  ![Java](https://img.shields.io/badge/Engine-Java-008CFF?style=for-the-badge)

  [English](#english) · [العربية](#arabic) · [License & credits](#license--credits)
</div>

---

<a id="english"></a>
## English

ZMAX Pets is a Windows desktop companion manager developed by **Eyad Alaa** on top of the open-source Shimeji engine. It combines a black-and-neon-blue PySide6 interface with tools to discover, import, and manage animated desktop characters in Arabic or English.

> **Repository status:** The current repository includes the interface source and Java engine JAR, but not the `characters`, `conf`, `img`, or `lib` data directories. A fresh clone therefore does not contain the character library and may not run the engine until the missing runtime files are supplied. The README does not assume a packaged release is available.

### Contents

- [Features](#features)
- [Visual assets and screenshots](#visual-assets-and-screenshots)
- [Requirements](#requirements)
- [Windows download and setup](#windows-download-and-setup)
- [Usage and controls](#usage-and-controls)
- [Adding characters](#adding-characters)
- [Project structure](#project-structure)
- [Troubleshooting](#troubleshooting)
- [Developer](#developer)
- [License & credits](#license--credits)

### Features

- **Bilingual interface:** Switch between Arabic and English, with RTL and LTR layouts.
- **Character library:** Search and filter characters, preview sprite animations, and enable or disable individual companions.
- **Custom imports:** Add a folder of PNG character frames through the interface.
- **Companion controls:** Configure instance count, scale, speed and self-cloning; start or stop enabled characters.
- **Settings:** Save preferences, manage Windows startup and system-tray options, and edit engine-related settings.
- **Shimeji-based engine:** The Java process manager launches characters using the included `ZMAX.jar` and the required runtime assets.

> The library size depends on the character files actually installed; no character folders are currently tracked in the repository.

### Visual assets and screenshots

The repository contains official artwork, shown below. **These are banners, not screenshots of the running interface.** No interface screenshots were found in the repository.

| English banner | Arabic banner |
| :---: | :---: |
| ![English ZMAX Pets banner](assets/hero_banner_ltr.png) | ![Arabic ZMAX Pets banner](assets/hero_banner_rtl.png) |

### Requirements

- Windows 10 or 11.
- For the source interface: Python 3.10 or newer and PySide6. The existing project README also lists Pillow.
- Java 8 or newer for the engine, according to the existing README. Java must be discoverable by the application.
- The engine's runtime assets and dependencies, including character sprites and the `conf`, `img`, and `lib` directories expected by the project, must be available separately if missing from the checkout.

### Windows download and setup

1. Download the repository using **Code → Download ZIP**, then extract it, or clone it:
   ```powershell
   git clone https://github.com/zm2x1/ZMAX-Pets.git
   cd ZMAX-Pets
   ```
2. Make sure the required runtime data is present; the current repository does not include the directories listed above.
3. Install Python dependencies:
   ```powershell
   py -m pip install PySide6 Pillow
   ```
4. Start the management interface:
   ```powershell
   py zmax_pets_app.py
   ```
5. Install Java if it is not already available, then use the interface to start an installed character.

**Installer:** The repository includes installer source and a build script, but no ready-to-download installer was found in the repository's releases when this README was prepared. The installer build expects additional files, including a packaged executable and runtime data; it is not a substitute for those files.

### Usage and controls

1. Open **Library**, search or filter available characters, and select one to see its preview.
2. Enable the companions you want, then start them from the dashboard or library.
3. Use **Controls** to adjust settings such as instance count, size and speed; use **Settings** for language, tray and startup preferences.
4. The underlying Shimeji project documents dragging characters with the left mouse button and opening a context menu with right-click. Available interactions depend on the engine and runtime configuration.
5. Stop running companions from the interface when finished.

### Adding characters

1. Open the library and choose **Add Custom Character**.
2. Select a folder containing PNG images and enter a name.
3. If the folder contains `shime1.png`, the importer copies files named `shime*.png`. Otherwise, it maps the available PNGs repeatedly to `shime1.png`–`shime46.png`.
4. The application creates the character's folder under `characters/`. Select or enable it in the library.

For proper animation, use a complete compatible Shimeji sprite set. Importing images alone does not supply missing engine libraries or configuration files.

### Project structure

```text
ZMAX-Pets/
├── assets/                 # Logo, icon and visual banners
├── installer/              # Installer source and build script
├── zmax_pets/              # PySide6 interface and application modules
├── zmax_pets_app.py        # Interface entry point
├── ZMAX.jar                # Java engine
├── ZMAX_Pets.spec          # PyInstaller specification
├── launch.bat             # Windows launcher
├── build.bat              # Java build script
├── settings.properties    # Engine settings
├── titles.conf            # Window-title configuration
├── window.conf            # Window offsets
├── LICENSE                # Original license notice
└── README.md
```

`characters/`, `conf/`, `img/`, `lib/` and the Java source directories are referenced by the application or build scripts but are not present in the current repository snapshot. **Do not run `build.bat` until the Java sources and dependencies are restored:** the script deletes the existing `ZMAX.jar` before compiling.

### Troubleshooting

| Problem | What to check |
| --- | --- |
| `No module named PySide6` | Install the dependencies in the same Python environment used to run the app. |
| No characters in the library | Check that `characters/` exists and each character folder has `shime1.png`. The current repository does not include the character library. |
| Java not found | Install Java and check `java -version`; make sure Java is on `PATH` or `JAVA_HOME` points to it. |
| A character does not start | Check `ZMAX.jar` and the missing runtime directories and dependencies; consult the application's error message. |
| No setup download | Check the repository's Releases page; a release may not have been published yet. |

---

<a id="arabic"></a>
## العربية

**ZMAX Pets** برنامج لإدارة الشخصيات المتحركة على سطح مكتب Windows، طوّره **Eyad Alaa** بالاعتماد على محرك Shimeji مفتوح المصدر. يجمع بين واجهة بالأسود والأزرق النيون وأدوات لاختيار الشخصيات واستيرادها والتحكم فيها باللغتين العربية والإنجليزية.

> **حالة المستودع:** يحتوي المستودع الحالي على مصدر الواجهة وملف محرك Java، لكنه لا يتضمن مجلدات البيانات `characters` و`conf` و`img` و`lib`. لذلك لا تحتوي النسخة المحمّلة منه على مكتبة الشخصيات، وقد يحتاج المحرك إلى ملفات التشغيل الناقصة قبل أن يعمل.

### المحتويات

- [المميزات](#arabic-features)
- [الصور والهوية البصرية](#arabic-images)
- [المتطلبات](#arabic-requirements)
- [التحميل والتشغيل على Windows](#arabic-installation)
- [الاستخدام والتحكم](#arabic-usage)
- [إضافة شخصيات](#arabic-characters)
- [هيكل المشروع](#project-structure)
- [حل المشكلات](#arabic-troubleshooting)
- [المطور والترخيص](#license--credits)

<a id="arabic-features"></a>
### المميزات

- واجهة عربية وإنجليزية، مع دعم اتجاهي RTL وLTR.
- البحث عن الشخصيات وتصفيتها ومعاينة إطاراتها وتفعيلها أو إيقافها.
- استيراد شخصيات مخصصة من مجلد صور PNG.
- ضبط عدد النسخ والحجم والسرعة وخيار الاستنساخ التلقائي.
- حفظ الإعدادات وخيارات التشغيل مع Windows والتصغير إلى علبة النظام.
- تشغيل الشخصيات عبر محرك Java المبني على Shimeji، بعد توفير ملفات التشغيل اللازمة.

<a id="arabic-images"></a>
### الصور والهوية البصرية

اللوجو والبنرات المعروضة أعلاه من ملفات المشروع. **البنرات ليست لقطات شاشة للبرنامج**، ولم أجد صورًا فعلية للواجهة داخل المستودع الحالي.

<a id="arabic-requirements"></a>
### المتطلبات

- Windows 10 أو 11.
- Python 3.10 أو أحدث وPySide6 لتشغيل الواجهة من المصدر؛ ويذكر README الأصلي أيضًا مكتبة Pillow.
- Java 8 أو أحدث للمحرك، بحسب README الأصلي.
- ملفات الشخصيات وملفات تشغيل المحرك الناقصة من المستودع الحالي.

<a id="arabic-installation"></a>
### التحميل والتشغيل على Windows

1. من صفحة المستودع اختر **Code ← Download ZIP** وفك الضغط، أو استخدم أمر `git clone` الموضح في القسم الإنجليزي.
2. تأكد من توفر مجلدات وملفات تشغيل المحرك الناقصة والشخصيات.
3. افتح PowerShell داخل مجلد المشروع ونفّذ:
   ```powershell
   py -m pip install PySide6 Pillow
   py zmax_pets_app.py
   ```
4. تأكد من تثبيت Java، ثم اختر شخصية متوفرة وشغّلها من الواجهة.

لم تكن هناك حزمة تثبيت منشورة في Releases وقت إعداد هذا الملف. ملفات بناء المثبّت موجودة، لكنها تحتاج إلى الملف التنفيذي وبيانات التشغيل اللازمة.

<a id="arabic-usage"></a>
### الاستخدام والتحكم

- من **مكتبة الشخصيات** ابحث عن شخصية متوفرة واخترها لمعاينتها، ثم فعّلها وشغّلها.
- من **التحكم** اضبط العدد والحجم والسرعة، ومن **الإعدادات** غيّر اللغة وخيارات بدء التشغيل وعلبة النظام.
- يوثّق مشروع Shimeji الأصلي إمكانية سحب الشخصية بالزر الأيسر وفتح قائمتها بالزر الأيمن؛ تعتمد الخيارات المتاحة على المحرك وإعداداته.
- استخدم الواجهة لإيقاف الشخصيات بعد الانتهاء.

<a id="arabic-characters"></a>
### إضافة شخصية جديدة

1. من المكتبة اختر **إضافة شخصية مخصصة**.
2. اختر مجلدًا يحتوي على صور PNG وأدخل اسم الشخصية.
3. إذا كان المجلد يحتوي على `shime1.png`، ينسخ البرنامج الملفات التي تطابق `shime*.png`. وإلا يوزّع صور PNG الموجودة على الإطارات من `shime1.png` إلى `shime46.png` مع تكرار الصور عند الحاجة.
4. ينشئ البرنامج مجلد الشخصية داخل `characters/`؛ اخترها أو فعّلها من المكتبة.

للحصول على حركة سليمة، استخدم مجموعة إطارات Shimeji متوافقة وكاملة. إضافة الصور لا تغني عن ملفات المحرك وإعداداته الناقصة.

<a id="arabic-troubleshooting"></a>
### حل المشكلات

- **خطأ PySide6:** ثبّت المكتبات باستخدام نفس نسخة Python التي تشغّل بها البرنامج.
- **المكتبة فارغة:** تأكد من وجود `characters/` وملف `shime1.png` داخل مجلد كل شخصية؛ المكتبة غير مرفوعة حاليًا.
- **Java غير موجود:** ثبّته وتحقق بالأمر `java -version`، واضبط `PATH` أو `JAVA_HOME` إذا لزم الأمر.
- **الشخصية لا تبدأ:** تحقق من `ZMAX.jar` ومجلدات وملفات تشغيل المحرك الناقصة، واقرأ رسالة الخطأ.
- **إعادة بناء المحرك:** لا تشغّل `build.bat` قبل استعادة المصدر والاعتماديات؛ لأنه يحذف `ZMAX.jar` الحالي قبل البناء.

---

### Developer

**Developed by Eyad Alaa**

### License & credits

ZMAX Pets is an adapted project built on the original **Shimeji** engine. Original copyright:

> Copyright (c) 2009–2011 Yuki Yamada

The original license notice and its conditions are preserved in the repository's [LICENSE](LICENSE). Please keep that notice intact and follow its terms when modifying or redistributing the software. Additional dependencies and character artwork may have their own licenses or rights; review the notices supplied with them.

يعتمد المشروع على محرك Shimeji الأصلي؛ تظل حقوق **Yuki Yamada** وشروط الترخيص محفوظة كما وردت في ملف [LICENSE](LICENSE). وقد تخضع المكتبات أو رسومات الشخصيات لحقوق وشروط خاصة بها.
