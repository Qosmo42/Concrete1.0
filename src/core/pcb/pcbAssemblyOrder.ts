/**
 * CircuitLoft — Phase 34 IPC-A-610 Guided Bare-PCB Assembly Sequencer
 *
 * Produces Step 0 (Bare Empty FR-4 PCB with footprintId: null) followed by Steps 1..N
 * sorted strictly from lowest mechanical profile to tallest (Tier 1 -> Tier 5),
 * with rich bilingual (FA/EN) educational rationale, polarity warnings, and soldering tips.
 */

import type { PcbAssemblyStep, PcbBoardDocument, PcbFootprint } from './types';

function naturalDesignatorCompare(a: string, b: string): number {
  const re = /^([A-Za-z_]+)(\d*)$/;
  const ma = re.exec(a);
  const mb = re.exec(b);
  if (ma && mb) {
    const prefixCmp = ma[1].localeCompare(mb[1]);
    if (prefixCmp !== 0) return prefixCmp;
    const na = ma[2] ? Number(ma[2]) : 0;
    const nb = mb[2] ? Number(mb[2]) : 0;
    if (na !== nb) return na - nb;
  }
  return a.localeCompare(b);
}

function getSubTierRank(fp: PcbFootprint): number {
  const id = fp.catalogId.toLowerCase();
  if (fp.heightTier === 1) {
    if (id.startsWith('res-')) return 1;
    if (id.includes('zener') || id.includes('1n47')) return 2;
    if (id.startsWith('diode-')) return 3;
    if (id.startsWith('ind-')) return 4;
    return 5; // fuse
  }
  if (fp.heightTier === 2) {
    return fp.pads.length; // DIP-8 before DIP-14 before DIP-16
  }
  if (fp.heightTier === 3) {
    if (id.startsWith('cap-')) return 1;
    if (id.startsWith('sw-')) return 2;
    if (id.startsWith('sensor-')) return 3;
    return 4; // TO-92 transistors
  }
  if (fp.heightTier === 4) {
    if (id.startsWith('led-')) return 1;
    if (id.startsWith('cap-')) return 2;
    if (id.startsWith('ind-')) return 3;
    if (id.startsWith('reg-') || id.startsWith('mosfet-') || id.startsWith('bjt-')) return 4;
    return 5;
  }
  // Tier 5
  if (id.startsWith('pcb-header') || id.startsWith('battery-') || id.startsWith('motor-')) return 1;
  if (id.startsWith('pot-')) return 2;
  if (id.startsWith('display-7seg')) return 3;
  if (id.startsWith('xfmr-')) return 4;
  return 5;
}

interface TierTeachingCopy {
  categoryLabelFa: string;
  categoryLabelEn: string;
  titleFa: string;
  titleEn: string;
  rationaleFa: string;
  rationaleEn: string;
  solderTipFa: string;
  solderTipEn: string;
}

function buildStepTeachingCopy(fp: PcbFootprint): TierTeachingCopy {
  const id = fp.catalogId.toLowerCase();

  // Tier 1: Lowest profile axial parts
  if (fp.heightTier === 1) {
    if (id.startsWith('res-')) {
      return {
        categoryLabelFa: 'سطح ۱ • مقاومت محوری کم‌ارتفاع',
        categoryLabelEn: 'Tier 1 • Low-Profile Axial Resistor',
        titleFa: `نصب و لحیم مقاومت ${fp.designator} (${fp.value})`,
        titleEn: `Mount & Solder Resistor ${fp.designator} (${fp.value})`,
        rationaleFa:
          'در استاندارد مونتاژ IPC همیشه از کم‌ارتفاع‌ترین قطعات شروع می‌کنیم. مقاومت‌های محوری ارتفاع بسیار کمی دارند؛ وقتی برد را برای لحیم‌کاری روی میز برمی‌گردانید، بدنه مقاومت کاملاً به سطح برد می‌چسبد و کج نمی‌شود.',
        rationaleEn:
          'IPC through-hole assembly always starts with the shortest components. Axial resistors sit almost flush against the FR-4 surface so they stay flat when you flip the board upside down to solder.',
        solderTipFa:
          'پایه‌ها را با زاویه ۹۰ درجه دقیق خم کنید، پس از عبور از سوراخ‌ها حدود ۳۰ درجه باز کنید تا نیفتد، ۲ تا ۳ ثانیه پد و پایه را گرم کرده و قلع را به صورت مخروط براق تزریق کنید، سپس اضافه پایه را با سیم‌چین تخت بچینید.',
        solderTipEn:
          'Bend leads cleanly at 90 degrees, splay slightly on the bottom to hold, heat pad and lead together for 2–3 seconds to form a shiny concave fillet, then trim flush.',
      };
    }
    if (id.includes('zener') || id.includes('1n47') || id.startsWith('diode-')) {
      const isZener = id.includes('zener') || id.includes('1n47');
      return {
        categoryLabelFa: isZener ? 'سطح ۱ • دیود زنر شیشه‌ای' : 'سطح ۱ • دیود محوری یکسوکننده',
        categoryLabelEn: isZener ? 'Tier 1 • Axial Glass Zener Diode' : 'Tier 1 • Axial Rectifier Diode',
        titleFa: isZener
          ? `نصب دیود زنر ${fp.designator} (${fp.value})`
          : `نصب دیود ${fp.designator} (${fp.partNumber})`,
        titleEn: isZener
          ? `Mount Glass Zener Diode ${fp.designator} (${fp.value})`
          : `Mount Axial Diode ${fp.designator} (${fp.partNumber})`,
        rationaleFa:
          'دیودهای محوری DO-41 هم‌ارتفاع مقاومت‌ها هستند و باید قبل از خازن‌ها و آی‌سی‌ها نصب شوند تا هنگام برگرداندن برد، روی سطح کار تکیه کرده و لحیم‌کاری تمیزی داشته باشند.',
        rationaleEn:
          'Axial DO-41 diodes share the same low profile as resistors and should be soldered before taller capacitors or ICs so they rest flat during bottom-side soldering.',
        solderTipFa:
          'پیش از لحیم‌کاری، جهت نوار کاتد را دوباره چک کنید. از گرم کردن بیش از حد (بیش از ۳ ثانیه) روی بدنه شیشه‌ای زنر خودداری کنید تا به پیوند نیمه‌هادی آسیب نرسد.',
        solderTipEn:
          'Double-check the cathode stripe before soldering. Keep iron dwell under 3 seconds per lead to avoid thermal stress on the semiconductor junction.',
      };
    }
    return {
      categoryLabelFa: 'سطح ۱ • قطعه محوری کم‌ارتفاع',
      categoryLabelEn: 'Tier 1 • Low-Profile Axial Part',
      titleFa: `نصب ${fp.designator} (${fp.value})`,
      titleEn: `Mount ${fp.designator} (${fp.value})`,
      rationaleFa:
        'قطعات محوری کم‌ارتفاع در ردیف نخست مونتاژ قرار می‌گیرند تا پیش از نصب قطعات بلندتر، دسترسی آزاد برای هویه و سیم‌چین فراهم باشد.',
      rationaleEn:
        'Low-profile axial parts go in first while the board surface is completely unobstructed for easy bending, soldering, and lead trimming.',
      solderTipFa:
        'پایه‌ها را کاملاً عمود بر سوراخ عبور دهید و پس از ایجاد اتصال براق مخروطی در لایه زیرین، اضافه پایه‌ها را کوتاه کنید.',
      solderTipEn:
        'Seat the body cleanly against the board, form bright conical joints on B.Cu, and trim excess leads cleanly above the fillet.',
    };
  }

  // Tier 2: DIP ICs (including bare ATmega328P-PU DIP-28 replacing full Arduino Uno prototyping board!)
  if (fp.heightTier === 2) {
    if (id === 'arduino-uno-r3') {
      return {
        categoryLabelFa: 'سطح ۲ • میکروکنترلر خام ATmega328P-PU (DIP-28)',
        categoryLabelEn: 'Tier 2 • Bare ATmega328P-PU DIP-28 MCU',
        titleFa: `نصب میکروکنترلر خام ${fp.designator} (ATmega328P-PU)`,
        titleEn: `Mount Bare ATmega328P-PU MCU ${fp.designator} (DIP-28)`,
        rationaleFa:
          'در طراحی PCB صنعتی هرگز کل برد بزرگ نمونه سازی آردوینو Uno را روی برد لحیم نمی‌کنند؛ بلکه تراشه خام ATmega328P-PU (پکیج DIP-28) یا سوکت ۲۸ پایه آن مستقیماً در سطح ۲ روی برد نصب می‌شود تا حجم، هزینه و نویز مدار به حداقل برسد.',
        rationaleEn:
          'Production PCBs never solder an entire Arduino Uno prototyping board onto a PCB; instead, the bare ATmega328P-PU DIP-28 microcontroller (or a 28-pin socket) mounts directly in Tier 2 for minimal footprint, cost, and EMI.',
        solderTipFa:
          'توصیه حرفه‌ای: ابتدا یک سوکت DIP-28 را با لحیم کردن دو پایه قطری تراز کرده و لحیم نمایید، سپس تراشه برنامه‌ریزی‌شده ATmega328P-PU را با تطبیق ناچ پایه ۱ داخل سوکت جا بزنید.',
        solderTipEn:
          'Pro tip: tack opposite corners of a 28-pin DIP socket first, solder alternating pins to avoid warping, then seat your programmed ATmega328P-PU with Pin 1 aligned to the notch.',
      };
    }
    return {
      categoryLabelFa: `سطح ۲ • آی‌سی ${fp.packageName}`,
      categoryLabelEn: `Tier 2 • ${fp.packageName} Integrated Circuit`,
      titleFa: `جاگذاری و لحیم آی‌سی ${fp.designator} (${fp.partNumber})`,
      titleEn: `Seat & Solder IC ${fp.designator} (${fp.partNumber})`,
      rationaleFa:
        'آی‌سی‌های DIP (یا سوکت آن‌ها) ارتفاع کمی دارند و پس از مقاومت‌ها و دیودها نصب می‌شوند تا پیش از شلوغ شدن برد، همه پایه‌ها هم‌تراز روی برد بنشینند.',
      rationaleEn:
        'DIP ICs (or IC sockets) have a uniform low height and go in immediately after axial passives so every pin seats flush before taller components surround them.',
      solderTipFa:
        'ابتدا فقط دو پایه قطری (مثلاً پایه ۱ و پایه مقابل) را لحیم کنید؛ تراز بودن آی‌سی و جهت ناچ پایه ۱ را چک کرده، سپس بقیه پایه‌ها را یکی‌درمیان لحیم کنید تا گرما در بدنه جمع نشود.',
      solderTipEn:
        'Tack two opposite corner pins first, confirm the IC sits flush and Pin 1 notch matches the silkscreen, then solder remaining pins in alternating order to manage heat.',
    };
  }

  // Tier 3: Ceramic/Film caps, switches, TO-92, sensors, and bare ESP-WROOM-32 RF carrier
  if (fp.heightTier === 3) {
    if (id === 'esp32-devkit-v1') {
      return {
        categoryLabelFa: 'سطح ۳ • ماژول رادیویی SMD خام ESP-WROOM-32',
        categoryLabelEn: 'Tier 3 • Bare SMD Castellated ESP-WROOM-32 Module',
        titleFa: `نصب و لحیم سطحی ماژول ${fp.designator} (ESP-WROOM-32)`,
        titleEn: `Mount & Reflow SMD Module ${fp.designator} (ESP-WROOM-32)`,
        rationaleFa:
          'در بردهای تولیدی واقعی، به‌جای برد آزمایشگاهی ESP32 DevKit از ماژول SMD کاستل‌دار استاندارد Espressif ESP-WROOM-32 (ابعاد ۱۸×۲۵.۵ میلی‌متر با ۳۸ پد لبه‌ای) همراه رگولاتور خطی ۳.۳ ولت استفاده می‌شود تا فضای PCB و کیفیت آنتن ۲.۴ گیگاهرتز بهینه گردد.',
        rationaleEn:
          'Production PCBs embed the real 18.0 × 25.5 mm 38-pin SMD castellated Espressif ESP-WROOM-32 module (paired with a dedicated 3.3 V LDO when fed from 5 V) so the 2.4 GHz PCB antenna radiates freely clear of copper.',
        solderTipFa:
          'پد شماره ۱ (GND) را ابتدا قلع‌اندود کنید، ماژول را دقیقاً روی ۳۸ پد طلایی F.Cu تراز کرده و پایه ۱ و پایه ۲۴ مقابل را فیکس نمایید؛ سپس با فلاکس و نوک ظریف هویه کاستل‌های لبه‌ای را با فیلت یکنواخت لحیم کنید.',
        solderTipEn:
          'Pre-tin Pin 1 (GND) on F.Cu, align all 38 castellated edges with the antenna over the keepout zone, tack opposite corners, then drag-solder each castellated half-hole cleanly with rosin flux.',
      };
    }
    if (id.startsWith('cap-')) {
      return {
        categoryLabelFa: 'سطح ۳ • خازن سرامیکی / فیلم',
        categoryLabelEn: 'Tier 3 • Ceramic / Film Capacitor',
        titleFa: `نصب خازن ${fp.designator} (${fp.value})`,
        titleEn: `Mount Capacitor ${fp.designator} (${fp.value})`,
        rationaleFa:
          'خازن‌های سرامیکی و فیلم ارتفاع متوسطی دارند و بلافاصله پس از آی‌سی‌ها نصب می‌شوند؛ به‌ویژه خازن‌های دکوپلاژ ۱۰۰ نانوفاراد باید با کوتاه‌ترین مسیر پایه نزدیک تغذیه آی‌سی بنشینند.',
        rationaleEn:
          'Ceramic and film capacitors are medium-height parts installed right after ICs; keeping their leads short minimizes parasitic inductance on decoupling rails.',
        solderTipFa:
          'خازن را تا نزدیک بدنه داخل سوراخ‌ها بنشانید (بدون کشیدن شدید روی پوشش عایق) و دو پایه را با زمان حرارت ۲ ثانیه لحیم کنید.',
        solderTipEn:
          'Seat the capacitor low without stressing the epoxy coating, solder both pads briskly (~2 s), and trim excess leads neatly.',
      };
    }
    if (id.startsWith('sw-')) {
      return {
        categoryLabelFa: 'سطح ۳ • کلید مکانیکی',
        categoryLabelEn: 'Tier 3 • Mechanical Switch',
        titleFa: `نصب کلید ${fp.designator} (${fp.partNumber})`,
        titleEn: `Mount Switch ${fp.designator} (${fp.partNumber})`,
        rationaleFa:
          'کلیدهای فشاری و کشویی تحت فشار انگشت قرار می‌گیرند؛ نصب آن‌ها در سطح میانی تضمین می‌کند کاملاً عمود و محکم روی سطح FR-4 قفل شوند.',
        rationaleEn:
          'Mechanical switches experience repeated finger force; installing them in Tier 3 lets you press them dead-flat against the PCB while soldering.',
        solderTipFa:
          'کلید را تا شنیدن کلیک ملایم جا بزنید، یک پایه را لحیم کنید و از هم‌سطح بودن آن مطمئن شوید، سپس سایر پایه‌ها را با قلع کافی برای استحکام مکانیکی لحیم نمایید.',
        solderTipEn:
          'Snap the switch completely flush against the PCB, tack one pin to verify alignment, then give each leg a full fillet for mechanical durability.',
      };
    }
    return {
      categoryLabelFa: 'سطح ۳ • نیمه‌هادی / سنسور میانی',
      categoryLabelEn: 'Tier 3 • Mid-Profile Transistor / Sensor',
      titleFa: `نصب ${fp.designator} (${fp.partNumber})`,
      titleEn: `Mount ${fp.designator} (${fp.partNumber})`,
      rationaleFa:
        'ترانزیستورهای TO-92 و سنسورهای شعاعی ارتفاع متوسطی دارند و پیش از خازن‌های الکترولیتی و قطعات قدرت نصب می‌شوند تا فاصله بین پایه‌های نزدیک ۲.۵۴ میلی‌متری به‌خوبی قابل کنترل باشد.',
      rationaleEn:
        'TO-92 transistors and radial sensors sit at mid-height and go in before bulky electrolytics so their close 2.54 mm leads are easy to inspect for solder bridges.',
      solderTipFa:
        'بدنه را حدود ۲ میلی‌متر بالای سطح برد نگه دارید، بین هر دو پایه مکث کنید تا اتصال پل قلع (Solder Bridge) ایجاد نشود.',
      solderTipEn:
        'Leave ~2 mm lead relief beneath the body, pause briefly between adjacent pins to avoid overheating, and inspect closely for bridges.',
    };
  }

  // Tier 4: Electrolytic caps, LEDs, TO-220 regulators/MOSFETs, bare cube relay & Ø12mm piezo buzzer
  if (fp.heightTier === 4) {
    if (id === 'module-relay-1ch') {
      return {
        categoryLabelFa: 'سطح ۴ • رله ۵ پایه صنعتی SRD-05VDC-SL-C',
        categoryLabelEn: 'Tier 4 • Commercial 5-Pin SRD-05VDC-SL-C Relay',
        titleFa: `نصب رله ۵ پایه ${fp.designator} (SRD-05VDC-SL-C)`,
        titleEn: `Mount 5-Pin Cube Relay ${fp.designator} (SRD-05VDC-SL-C)`,
        rationaleFa:
          'در PCB واقعی به‌جای ماژول رله بردبوردی، رله ۵ پایه صنعتی Songle SRD-05VDC-SL-C همراه طبقه درایور گسسته (ترانزیستور 2N2222A، مقاومت بیس ۱ کیلواهم و دیود هرزگرد 1N4148 برای حفاظت در برابر ولتاژ برگشتی بوبین) مستقیماً روی برد طراحی و لحیم می‌شود.',
        rationaleEn:
          'Real PCBs replace breakout relay modules with the commercial 5-pin Songle SRD-05VDC-SL-C sugar-cube relay driven by a discrete 2N2222A transistor, 1 kΩ base resistor, and 1N4148 flyback diode to clamp inductive coil kickback.',
        solderTipFa:
          'رله را کاملاً چسبیده به برد نگه دارید و هر ۵ پایه (COIL1/COM/COIL2 و کنتاکت‌های قدرت NO/NC) را با فیلت کامل قلع و حرارت ۳ ثانیه‌ای برای تحمل جریان تا ۱۰ آمپر لحیم کنید.',
        solderTipEn:
          'Hold the 5-pin relay body flush against the FR-4 surface and form generous fillets on COIL1/COM/COIL2 and the heavy NO/NC load pins.',
      };
    }
    if (id === 'actuator-buzzer-5v') {
      return {
        categoryLabelFa: 'سطح ۴ • بازر ۲ پایه TMB12A05 (Ø12mm)',
        categoryLabelEn: 'Tier 4 • Commercial 2-Pin TMB12A05 Piezo Buzzer',
        titleFa: `نصب بازر ۲ پایه ${fp.designator} (TMB12A05)`,
        titleEn: `Mount 2-Pin Active Buzzer ${fp.designator} (TMB12A05)`,
        rationaleFa:
          'به‌جای ماژول آزمایشگاهی ۳ پایه KY-012، در PCB واقعی کپسول پیزوی ۲ پایه صنعتی TMB12A05 (گام ۷.۶۲ میلی‌متر) همراه ترانزیستور درایور گسسته 2N2222A و مقاومت ۱ کیلواهم مستقیماً لحیم می‌شود.',
        rationaleEn:
          'Instead of a 3-pin KY-012 breakout board, real PCBs solder the commercial 2-pin TMB12A05 Ø12 mm buzzer (7.62 mm pitch) driven by a discrete 2N2222A + 1 kΩ transistor stage.',
        solderTipFa:
          'جهت علامت مثبت (+) را روی پد مربعی (+) چک کنید و هر ۲ پایه را با حرارت کوتاه لحیم نمایید؛ برچسب محافظ سوراخ صدا را تنها پس از اتمام لحیم‌کاری جدا کنید.',
        solderTipEn:
          'Confirm the plus (+) mark aligns over square pad (+), solder both 7.62 mm-pitch pins cleanly, and peel any protective acoustic sticker after soldering.',
      };
    }
    if (id.startsWith('led-')) {
      return {
        categoryLabelFa: 'سطح ۴ • دیود نورانی LED',
        categoryLabelEn: 'Tier 4 • 5mm Light-Emitting Diode',
        titleFa: `نصب و تراز LED ${fp.designator} (${fp.value})`,
        titleEn: `Mount & Align LED ${fp.designator} (${fp.value})`,
        rationaleFa:
          'ال‌ای‌دی‌ها نسبتاً بلند هستند و در ردیف چهارم نصب می‌شوند تا پس از ثابت شدن قطعات کوتاه‌تر، ارتفاع و زاویه دید حباب LED به شکل تمیز و یکدست تنظیم شود.',
        rationaleEn:
          '5mm LEDs stand taller than passives and ICs, so mounting them in Tier 4 makes it easy to align their lens height and vertical angle cleanly.',
        solderTipFa:
          'حباب LED را عمود نگه دارید، یک پایه را لحیم کرده و تراز بودن آن را چک کنید. زمان تماس هویه را زیر ۲.۵ ثانیه نگه دارید تا لنز اپوکسی آسیب نبیند.',
        solderTipEn:
          'Keep the dome vertical, tack one lead to inspect alignment, and keep iron contact under 2.5 seconds to protect the epoxy lens.',
      };
    }
    if (id.startsWith('cap-')) {
      return {
        categoryLabelFa: 'سطح ۴ • خازن الکترولیتی قطبی',
        categoryLabelEn: 'Tier 4 • Polarized Electrolytic Capacitor',
        titleFa: `نصب خازن الکترولیتی ${fp.designator} (${fp.value})`,
        titleEn: `Mount Electrolytic Capacitor ${fp.designator} (${fp.value})`,
        rationaleFa:
          'خازن‌های الکترولیتی استوانه‌ای بلند هستند و اگر زود نصب شوند، اجازه نمی‌دهند برد هنگام لحیم‌کاری مقاومت‌ها و آی‌سی‌ها صاف روی میز بخوابد.',
        rationaleEn:
          'Tall cylindrical electrolytics would rock the board during earlier soldering steps, so IPC assembly reserves them for Tier 4.',
        solderTipFa:
          'نوار منفی (−) را با هاشور سیلک‌اسکرین تطبیق دهید. پد متصل به ریل زمین (GND) گرمای بیشتری جذب می‌کند؛ حدود ۳ ثانیه حرارت یکنواخت بدهید تا لحیم سرد نشود.',
        solderTipEn:
          'Confirm the minus (−) stripe matches the shaded silkscreen side. Give the GND pad a steady ~3 second heat dwell so the copper pour wets cleanly.',
      };
    }
    return {
      categoryLabelFa: 'سطح ۴ • قطعه قدرت TO-220 / رگولاتور',
      categoryLabelEn: 'Tier 4 • TO-220 Regulator / Power Device',
      titleFa: `نصب قطعه قدرت ${fp.designator} (${fp.partNumber})`,
      titleEn: `Mount Power Device ${fp.designator} (${fp.partNumber})`,
      rationaleFa:
        'رگولاتورهای خطی (مانند LM7805) و ماسفت‌های TO-220 بدنه بلند و فلزی دارند و پس از قطعات کوچک نصب می‌شوند تا مسیر دفع حرارت و فاصله از خازن‌ها کاملاً محفوظ بماند.',
      rationaleEn:
        'TO-220 regulators and power MOSFETs stand tall and carry heavy copper leads, so installing them in Tier 4 keeps earlier low-profile stages unobstructed.',
      solderTipFa:
        'پایه‌های ضخیم TO-220 و مسیرهای پهن ۰.۶۵ میلی‌متری تغذیه به انتقال حرارت بیشتر نیاز دارند؛ از نوک تمیز و قلع‌اندود هویه استفاده کرده و از عدم اتصال کوتاه بین پایه‌های مجاور مطمئن شوید.',
      solderTipEn:
        'Thick TO-220 leads and wide 0.65 mm power traces wick heat quickly—use a clean tinned chisel tip and verify zero solder bridging between adjacent pins.',
    };
  }

  // Tier 5: Tallest components (connectors/headers, 7-seg displays, pots, transformers)
  if (fp.pcbConnectorKind === 'jst-xh') {
    return {
      categoryLabelFa: `سطح ۵ • کانکتور کابلی ${fp.partNumber}`,
      categoryLabelEn: `Tier 5 • Keyed Cable Connector (${fp.partNumber})`,
      titleFa: `نصب کانکتور سنسور ${fp.designator} (${fp.value})`,
      titleEn: `Mount Sensor Connector ${fp.designator} (${fp.value})`,
      rationaleFa:
        'سنسورهای خارجی (مانند PIR، DHT22 و رطوبت خاک) روی بدنه دستگاه یا محیط بیرون نصب می‌شوند و هرگز برد کامل آن‌ها روی PCB اصلی لحیم نمی‌شود؛ به‌جای آن کانکتور استاندارد کلیددار JST-XH در مرحله نهایی برای اتصال ایمن و قابل تعویض کابل لحیم می‌گردد.',
      rationaleEn:
        'External sensors (PIR, DHT22, Soil Moisture) mount on the enclosure or in the field—not soldered flat onto the main PCB. A keyed JST-XH wafer connector in Tier 5 gives a secure, polarized, serviceable cable interface.',
      solderTipFa:
        'شیار قفل کانکتور را رو به لبه بیرونی برد بگیرید، بدنه نایلونی سفید را صاف به برد فشار دهید و ابتدا یک پایه کناری را لحیم کنید تا کاملاً عمود بماند.',
      solderTipEn:
        'Face the keying slot toward the outer PCB edge, hold the nylon housing flush, tack one end pin to confirm squareness, then solder remaining pins cleanly.',
    };
  }

  if (fp.pcbConnectorKind === 'female-header') {
    return {
      categoryLabelFa: `سطح ۵ • سوکت مادگی ${fp.partNumber}`,
      categoryLabelEn: `Tier 5 • Female Socket Header (${fp.partNumber})`,
      titleFa: `نصب سوکت ماژول ${fp.designator} (${fp.value})`,
      titleEn: `Mount Module Socket Header ${fp.designator} (${fp.value})`,
      rationaleFa:
        'نمایشگرها و ماژول‌های جداشدنی (OLED، LCD 16×4، HC-SR04 و RFID) در PCB واقعی روی سوکت مادگی ۲.۵۴ میلی‌متری نصب می‌شوند تا بدون آسیب به برد قابل تعویض، تعمیر یا اتصال با کابل فلت باشند.',
      rationaleEn:
        'Displays and plug-in modules (OLED, 16×4 LCD, HC-SR04, RFID) interface via 2.54 mm female socket headers on real PCBs so they remain removable, serviceable, and mechanically clear of lower components.',
      solderTipFa:
        'ابتدا فقط پین ۱ (پد مربعی) و آخرین پین را لحیم کنید و از کاملاً عمود بودن نوار سوکت مطمئن شوید، سپس بقیه پایه‌ها را با حرکت منظم و بدون ایجاد پل قلع لحیم کنید.',
      solderTipEn:
        'Tack Pin 1 (square pad) and the opposite end pin first to confirm the header strip stands perfectly perpendicular, then solder all middle pins checking for bridges.',
    };
  }

  if (fp.pcbConnectorKind === 'male-servo') {
    return {
      categoryLabelFa: 'سطح ۵ • هدر ۳ پین سروو (HDR-1x3M)',
      categoryLabelEn: 'Tier 5 • 3-Pin Servo Header (HDR-1x3M)',
      titleFa: `نصب هدر سروو ${fp.designator} (${fp.value})`,
      titleEn: `Mount Servo Header ${fp.designator} (${fp.value})`,
      rationaleFa:
        'سروو موتور SG90 قطعه مکانیکی متحرک با کابل ۳ سیم استاندارد است و هرگز روی PCB لحیم نمی‌شود؛ هدر نری ۳ پین GND/VCC/PWM روی برد اتصال استاندارد و ضدخطا برای دوشاخه سروو فراهم می‌کند.',
      rationaleEn:
        'An SG90 servo is a moving mechanical actuator wired via a 3-pin cable—real PCBs provide a standard 2.54 mm 3-pin GND/VCC/PWM male header in Tier 5 for plug-and-play connection.',
      solderTipFa:
        'پین‌های طلایی هدر هنگام لحیم‌کاری سریع داغ می‌شوند؛ با نوار چسب کاغذی هدر را ثابت نگه دارید (با انگشت نگیرید!) و هر ۳ پایه را با فیلت کامل لحیم کنید.',
      solderTipEn:
        'Metal header pins conduct heat rapidly—hold the header steady with tape rather than fingers, verify perpendicular seating on Pin 1, then finish all 3 pins.',
    };
  }

  if (id.startsWith('pcb-header') || id.startsWith('battery-') || id.startsWith('motor-')) {
    return {
      categoryLabelFa: 'سطح ۵ • ترمینال / هدر تغذیه',
      categoryLabelEn: 'Tier 5 • Power Terminal / Connector',
      titleFa: `نصب ترمینال ${fp.designator} (${fp.value})`,
      titleEn: `Mount Power Connector ${fp.designator} (${fp.value})`,
      rationaleFa:
        'کانکتورها و ترمینال‌های تغذیه بلندترین و حجیم‌ترین قطعات لبه برد هستند و در مرحله پایانی مونتاژ نصب می‌شوند تا در تمام مراحل قبل مانع لحیم‌کاری نشوند.',
      rationaleEn:
        'Power terminal blocks and headers are tall edge connectors saved for the final tier so they never obstruct soldering earlier components.',
      solderTipFa:
        'دهانه ترمینال را رو به بیرون لبه برد بگیرید، بدنه را محکم به PCB بچسبانید و هر دو پد پهن تغذیه را با فیلت کامل قلع برای تحمل فشار کشش سیم لحیم کنید.',
      solderTipEn:
        'Face wire openings outward, hold the housing flush to the board, and apply generous fillets to withstand cable torque.',
    };
  }

  if (id.startsWith('display-7seg')) {
    return {
      categoryLabelFa: 'سطح ۵ • نمایشگر سون‌سگمنت',
      categoryLabelEn: 'Tier 5 • 7-Segment LED Display',
      titleFa: `نصب نمایشگر ${fp.designator} (${fp.partNumber})`,
      titleEn: `Mount 7-Segment Display ${fp.designator} (${fp.partNumber})`,
      rationaleFa:
        'نمایشگر سون‌سگمنت بدنه مکعبی بلند و حساس به خط‌وخش دارد؛ نصب آن در آخرین مرحله از ضربه دیدن صفحه جلو و کج شدن برد در مراحل قبلی جلوگیری می‌کند.',
      rationaleEn:
        'The tall 7-segment display has a scratch-sensitive viewing face; installing it last protects the optics and keeps earlier soldering flat.',
      solderTipFa:
        'جهت نقطه اعشار (DP) را چک کنید، ابتدا دو پایه گوشه مخالف را لحیم کرده و هم‌ترازی سطح بالایی نمایشگر را بررسی نمایید، سپس باقی پایه‌ها را لحیم کنید.',
      solderTipEn:
        'Verify the decimal point (DP) orientation, tack two diagonal corners to check level seating, then finish the remaining pins.',
    };
  }

  return {
    categoryLabelFa: 'سطح ۵ • قطعه بلند / ماژول نهایی',
    categoryLabelEn: 'Tier 5 • Tall Component / Module',
    titleFa: `نصب نهایی ${fp.designator} (${fp.partNumber})`,
    titleEn: `Final Mount ${fp.designator} (${fp.partNumber})`,
    rationaleFa:
      'قطعات بلند مانند پتانسیومتر، ترانسفورماتور و هدر ماژول‌ها در آخرین سطح مونتاژ (سطح ۵) نصب می‌شوند تا مرکز ثقل برد در مراحل قبلی کاملاً پایدار بماند.',
    rationaleEn:
      'Tall mechanical parts like potentiometers, transformers, and module headers are mounted last (Tier 5) so the board rests flat throughout all earlier steps.',
    solderTipFa:
      'ابتدا یک پایه را برای تثبیت زاویه لحیم کنید، از صاف نشستن قطعه روی برد مطمئن شوید و سپس تمام پایه‌ها را به صورت کامل لحیم و بازرسی چشمی نمایید.',
    solderTipEn:
      'Tack one pin first to confirm perpendicular seating, solder the remaining pins with clean fillets, and perform a final visual solder-bridge inspection.',
  };
}

/**
 * Sort footprints strictly lowest-to-tallest and build the complete step-by-step guided assembly sequence,
 * ALWAYS starting at Step 0 = Bare Empty FR-4 PCB (`footprintId: null`).
 */
export function buildPcbAssemblySteps(doc: PcbBoardDocument): PcbAssemblyStep[] {
  const sorted = [...doc.footprints].sort((a, b) => {
    if (a.heightTier !== b.heightTier) return a.heightTier - b.heightTier;
    const subA = getSubTierRank(a);
    const subB = getSubTierRank(b);
    if (subA !== subB) return subA - subB;
    return naturalDesignatorCompare(a.designator, b.designator);
  });

  const totalSteps = sorted.length;

  const bareStep: PcbAssemblyStep = {
    stepNumber: 0,
    totalSteps,
    footprintId: null,
    designator: 'PCB',
    value: `${doc.widthMm}×${doc.heightMm} mm FR-4`,
    partNumber: 'FR-4 2-Layer 1.6mm',
    categoryLabelFa: 'مرحله ۰ • برد خام (بدون قطعه)',
    categoryLabelEn: 'Step 0 • Bare Empty FR-4 PCB',
    titleFa: 'بازرسی برد خام FR-4 پیش از شروع مونتاژ',
    titleEn: 'Inspect Bare Empty FR-4 PCB Before Assembly',
    rationaleFa:
      'پیش از لحیم‌کاری اولین قطعه، برد خام دولایه را از نظر سلامت پدهای طلایی، سوراخ‌های متالیزه، مسیرهای مس بالا (F.Cu) و پایین (B.Cu) و علائم قطبیت روی سیلک‌اسکرین بررسی کنید. مونتاژ استاندارد همیشه از کم‌ارتفاع‌ترین قطعه آغاز می‌شود.',
    rationaleEn:
      'Before soldering the first component, inspect the bare 2-layer FR-4 board for clean plated through-holes, intact top (F.Cu) and bottom (B.Cu) copper traces, and clear silkscreen polarity markings. Standard IPC assembly always proceeds from shortest to tallest.',
    polarityNoteFa:
      'جهت برد را طوری قرار دهید که برچسب‌ها و علائم سیلک‌اسکرین خوانا باشند و پدهای مربعی (پایه ۱ / قطب مثبت) را شناسایی کنید.',
    polarityNoteEn:
      'Orient the bare board so silkscreen labels read upright and note the square pads marking Pin 1 or positive terminals.',
    solderTipFa:
      'دمای هویه را روی ۳۲۰ تا ۳۵۰ درجه سانتی‌گراد تنظیم کنید، نوک هویه را تمیز و قلع‌اندود کرده و سیم لحیم ۰.۶ تا ۰.۸ میلی‌متری همراه فلاکس آماده داشته باشید.',
    solderTipEn:
      'Set your soldering iron to 320–350 °C, clean and tin the tip, and prepare 0.6–0.8 mm rosin-core solder wire plus flush cutters.',
    heightTier: 0,
    isPolarized: false,
  };

  const componentSteps: PcbAssemblyStep[] = sorted.map((fp, idx) => {
    const copy = buildStepTeachingCopy(fp);
    return {
      stepNumber: idx + 1,
      totalSteps,
      footprintId: fp.id,
      designator: fp.designator,
      value: fp.value,
      partNumber: fp.partNumber,
      categoryLabelFa: copy.categoryLabelFa,
      categoryLabelEn: copy.categoryLabelEn,
      titleFa: copy.titleFa,
      titleEn: copy.titleEn,
      rationaleFa: copy.rationaleFa,
      rationaleEn: copy.rationaleEn,
      polarityNoteFa: fp.polarityNoteFa,
      polarityNoteEn: fp.polarityNoteEn,
      solderTipFa: copy.solderTipFa,
      solderTipEn: copy.solderTipEn,
      heightTier: fp.heightTier,
      isPolarized: fp.isPolarized,
    };
  });

  return [bareStep, ...componentSteps];
}
