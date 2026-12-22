<div dir="rtl" align="center">
  <img src="./assets/banner.jpg" alt="Launch Shield Pro — Starlake" width="100%" />

  # 🛡️ Launch Shield Pro (`launch-shield-pro`)

  **افحص تطبيقك قبل ما تضغط نشر.**  
  أداة فحص أمان **دفاعية** تغطي **قائمة الـ 27 نقطة قبل الإطلاق** لتطبيقات الويب والمشاريع وملفات `.zip` و`.apk` (فحص سكوني) وترويسات مواقعك المصرّح بها — **بدون أي مكتبات خارجية**، مع واجهة ويب عربية داكنة (`127.0.0.1:8844`) وتصدير تقرير **`ثغرات.txt`** منظّم بفواصل `___`.

  [English](./README.md) • [العربية](./README.ar.md)

  ![Zero Dependencies](https://img.shields.io/badge/deps-zero_mandatory-10b981?style=for-the-badge)
  ![Python](https://img.shields.io/badge/Python-3.9%2B-060a0f?style=for-the-badge&logo=python&logoColor=22d3ee)
  ![Web UI](https://img.shields.io/badge/Web_UI-127.0.0.1%3A8844-22d3ee?style=for-the-badge)
  ![License](https://img.shields.io/badge/License-MIT-060a0f?style=for-the-badge)
</div>

<div dir="rtl">

---

## ✨ المميزات الأساسية

- **قائمة الـ 27 نقطة قبل الإطلاق** — تسجيل الدخول، إخفاء مفاتيح API، صلاحيات قاعدة البيانات، HTTPS، تشفير كلمات المرور، XSS، SQLi، قفل `/admin`، `.env`، CORS، ترويسات الأمان، الكوكيز، CSRF، DEBUG، والملفات المكشوفة.
- **فحص سكوني آمن (`scan`)** — يدعم الملفات، المجلدات، ملفات `.zip`، وإعدادات `.apk` السكونية (`AndroidManifest.xml`) بدون تشغيل الكود.
- **فحص ترويسات موقعك (`url`)** — فحص قراءة فقط (HTTPS وHSTS وCSP وCORS والكوكيز ومسارات حساسة مكشوفة بالخطأ) على المواقع التي تملكها أو تملك تصريحاً بفحصها.
- **تقرير عربي منظّم (`ثغرات.txt`)** — يرتّب كل ملاحظة داخل قسم واضح مفصول بسطر `___` مع الخطورة والمكان والدليل والإصلاح المقترح.
- **واجهة ويب داكنة (`127.0.0.1:8844`)** — فحص وتنزيل `ثغرات.txt` بضغطة واحدة.

---

## 🏗️ المعمارية

<img src="./assets/architecture.jpg" alt="معمارية Launch Shield Pro" width="100%" />

---

## 🖥️ معاينة الواجهة

<img src="./assets/preview.jpg" alt="معاينة واجهة Launch Shield Pro" width="100%" />

---

## 🚀 التشغيل السريع

</div>

```bash
git clone https://github.com/mrxmrx-gsheu3/launch-shield-pro.git
cd launch-shield-pro
bash install.sh

# عرض قائمة الـ 27 نقطة
python3 scripts/shield_audit.py checklist

# فحص مجلد أو ملف أو ZIP أو APK وحفظ تقرير ثغرات.txt
python3 scripts/shield_audit.py scan ./my-app --out-txt ثغرات.txt

# فحص ترويسات موقعك المصرّح به
python3 scripts/shield_audit.py url https://your-own-app.com --out-txt ثغرات.txt

# تشغيل الواجهة العربية الداكنة
bash termux_run.sh
```

<div dir="rtl">

---

## 🛡️ تنبيه الاستخدام المصرح به

هذه الأداة مخصصة **للاستخدام الدفاعي والتعليمي فقط** على مشاريعك وملفاتك ومواقعك التي تملكها أو تملك إذناً صريحاً بفحصها. لا تتضمن أي أدوات هجوم أو تخمين أو استغلال.

---

## 📄 الرخصة

رخصة MIT — **© 2026 Starlake (`mrxmrx-gsheu3`). جميع الحقوق محفوظة.**

</div>
