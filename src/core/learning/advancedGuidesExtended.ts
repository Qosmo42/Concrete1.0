/**
 * CircuitLoft — Phase 53 Page 1 / Page 2 / Page 3 Advanced Engineering Guides (Lessons 17–32)
 * + Cinematic Module Zoom Tours (`arduino-uno`, `esp32-devkit`, `lcd-oled-displays`, `rfid-rc522`)
 */

import type { LearningComponentId, LessonAdvancedGuide, ModuleGuidedTourStep } from './types';
import { ADVANCED_GUIDES_CORE } from './advancedGuidesCore';

export const ARDUINO_UNO_TOUR_STEPS: ModuleGuidedTourStep[] = [
  {
    id: 'uno-mcu',
    badgeLtr: 'ATmega328P',
    titleFa: 'میکروکنترلر مرکزی ATmega328P (8-bit AVR)',
    titleEn: 'ATmega328P Central Microcontroller (8-bit AVR)',
    bodyFa: 'مغز اصلی برد با حافظه ۳۲ کیلوبایت Flash، ۲ کیلوبایت SRAM و ۱ کیلوبایت EEPROM که کد C++ شما را با فرکانس ۱۶ مگاهرتز اجرا می‌کند.',
    bodyEn: 'The 8-bit AVR brain running at 16 MHz with 32 KB Flash, 2 KB SRAM, and 1 KB EEPROM executing your compiled C++ sketches.',
    tipFa: 'چون آی‌سی روی سوکت DIP-28 قرار دارد، در صورت آسیب دیدن به‌راحتی قابل تعویض است.',
    tipEn: 'Socketed DIP-28 packaging lets you swap or extract the programmed MCU onto a standalone PCB.',
    focusLocal: [0.18, 0.35, 0.25],
    cameraOffset: [0.02, 0.088, 0.095],
    ringRadius: 0.017,
    accentHex: '#38bdf8',
  },
  {
    id: 'uno-xtal',
    badgeLtr: '16 MHz XTAL',
    titleFa: 'کریستال کوارتز ۱۶ مگاهرتز (ساعت سیستم)',
    titleEn: '16 MHz Quartz Crystal System Clock',
    bodyFa: 'پالس ساعت فوق‌دقیق را برای اجرای ۱۶ میلیون دستور در ثانیه، تایمرهای PWM و نرخ باد سریال UART فراهم می‌کند.',
    bodyEn: 'Provides a ±30 ppm 16 MHz clock driving instruction execution, hardware timers, PWM, and UART baud accuracy.',
    tipFa: 'بدون کلاک دقیق کریستال، ارتباط سریال ۱১৫۲۰۰ بیتی دچار خطای فریم می‌شود.',
    tipEn: 'Accurate crystal timing is vital for glitch-free 115200 baud Serial communication.',
    focusLocal: [-0.24, 0.35, 0.08],
    cameraOffset: [-0.015, 0.075, 0.078],
    ringRadius: 0.009,
    accentHex: '#a78bfa',
  },
  {
    id: 'uno-reg',
    badgeLtr: '5V / 3.3V REG',
    titleFa: 'طبقه رگولاتور ولتاژ ۵ ولت و ۳.۳ ولت + جک DC',
    titleEn: '5V & 3.3V Linear Regulators + Barrel Jack',
    bodyFa: 'ولتاژ ورودی ۷ تا ۱۲ ولت از جک آداپتور یا پین VIN را به ریل پایدار ۵ ولت (تا ۵۰۰ میلی‌آمپر) و ۳.۳ ولت (تا ۵۰ میلی‌آمپر) تبدیل می‌کند.',
    bodyEn: 'Steps 7–12 V barrel-jack/VIN input down to regulated 5 V and 3.3 V rails with automatic USB/VIN power switching.',
    tipFa: 'موتورهای پرجریان را هرگز مستقیم از پین ۵ ولت برد تغذیه نکنید؛ رگولاتور داغ شده و برد ریست می‌شود.',
    tipEn: 'Never power high-current motors directly from the onboard 5 V pin — use an external supply.',
    focusLocal: [-0.62, 0.42, 0.58],
    cameraOffset: [-0.028, 0.085, 0.092],
    ringRadius: 0.014,
    accentHex: '#f59e0b',
  },
  {
    id: 'uno-digital',
    badgeLtr: 'D0–D13 · PWM~',
    titleFa: 'پین‌های دیجیتال D0–D13 و خروجی‌های PWM~',
    titleEn: 'Digital I/O Pins D0–D13 & Hardware PWM~',
    bodyFa: '۱۴ پین ورودی/خروجی ۵ ولتی؛ پین‌های علامت‌دار با موج (3, 5, 6, 9, 10, 11) قادر به تولید PWM سخت‌افزاری برای دیمر LED و کنترل سروو/موتور هستند.',
    bodyEn: '14 digital 5 V GPIO pins; tilde-marked pins (3, 5, 6, 9, 10, 11) generate hardware PWM for dimming and motor control.',
    tipFa: 'حداکثر جریان ایمن هر پین ۲۰ میلی‌آمپر (مطلق ۴۰ میلی‌آمپر) است؛ برای بارهای سنگین از ماسفت یا L293D استفاده کنید.',
    tipEn: 'Keep per-pin current under 20 mA (40 mA absolute max) — use a MOSFET or L293D for heavy loads.',
    focusLocal: [0.12, 0.45, -0.78],
    cameraOffset: [0.01, 0.082, 0.105],
    ringRadius: 0.022,
    accentHex: '#22c55e',
  },
  {
    id: 'uno-analog',
    badgeLtr: 'ADC A0–A5',
    titleFa: 'ورودی‌های آنالوگ A0–A5 (مبدل ۱۰بیتی ADC)',
    titleEn: 'Analog Inputs A0–A5 (10-Bit ADC & I2C)',
    bodyFa: 'ولتاژهای ۰ تا ۵ ولت حسگرها (NTC، LDR، پتانسیومتر) را به عدد دیجیتال ۰ تا ۱۰۲۳ تبدیل می‌کنند؛ A4 و A5 همچنین خطوط I2C (SDA/SCL) هستند.',
    bodyEn: 'Convert 0–5 V analog sensor voltages into 0–1023 digital readings; A4 (SDA) and A5 (SCL) also serve as the hardware I2C bus.',
    tipFa: 'دقت هر پله ADC روی مرجع ۵ ولت دقیقاً ۴.۸۸ میلی‌ولت است.',
    tipEn: '10-bit resolution at 5 V reference yields 4.88 mV per LSB step.',
    focusLocal: [0.46, 0.45, 0.78],
    cameraOffset: [0.025, 0.08, 0.095],
    ringRadius: 0.017,
    accentHex: '#ec4899',
  },
  {
    id: 'uno-usb-rst',
    badgeLtr: 'USB · RESET · L13',
    titleFa: 'پورت USB، دکمه Reset و LED داخلی پین ۱۳',
    titleEn: 'USB-B Programming Port, Reset Button & Pin-13 LED',
    bodyFa: 'پورت USB برای آپلود کد و ارتباط سریال، دکمه Reset برای اجرای مجدد برنامه و LED داخلی پین ۱۳ برای تست سریع بدون سیم‌کشی اضافی است.',
    bodyEn: 'USB provides 5 V power, sketch upload, and Serial Monitor; Reset restarts execution, while the built-in L13 LED aids instant diagnostics.',
    tipFa: 'چشمک زدن RX/TX کنار پورت USB نشان‌دهنده انتقال زنده داده با کامپیوتر است.',
    tipEn: 'Blinking RX/TX LEDs verify active USB-UART serial traffic.',
    focusLocal: [-0.72, 0.55, -0.35],
    cameraOffset: [-0.035, 0.085, 0.092],
    ringRadius: 0.015,
    accentHex: '#38bdf8',
  },
];

export const ESP32_DEVKIT_TOUR_STEPS: ModuleGuidedTourStep[] = [
  {
    id: 'esp-rf',
    badgeLtr: 'Wi-Fi / BT 2.4GHz',
    titleFa: 'ماژول بی‌سیم ESP-WROOM-32 و آنتن PCB',
    titleEn: 'ESP-WROOM-32 RF Shield & 2.4 GHz PCB Antenna',
    bodyFa: 'شیلد فلزی حاوی دو هسته ۳۲بیتی Xtensa با کلاک ۲۴۰ مگاهرتز، وای‌فای b/g/n و بلوتوث BLE همراه با آنتن چاپی ۲.۴ گیگاهرتز است.',
    bodyEn: 'EMI-shielded module housing a dual-core 240 MHz 32-bit Xtensa MCU, Wi-Fi, Bluetooth/BLE, and meandered 2.4 GHz PCB antenna.',
    tipFa: 'در طراحی PCB هیچ مسیر مسی یا صفحه زمین زیر ناحیه آنتن نکشید تا برد بی‌سیم افت نکند.',
    tipEn: 'Keep copper planes clear underneath the PCB antenna keep-out zone for full RF range.',
    focusLocal: [-0.52, 0.55, 0.0],
    cameraOffset: [-0.025, 0.082, 0.088],
    ringRadius: 0.017,
    accentHex: '#22d3ee',
  },
  {
    id: 'esp-adc-dac',
    badgeLtr: 'ADC / DAC / Touch',
    titleFa: 'پین‌های چندمنظوره ADC ۱۲بیتی، DAC واقعی و لمسی',
    titleEn: '12-Bit ADC, True 8-Bit DAC & Capacitive Touch Pins',
    bodyFa: 'برخلاف آردوینو، ESP32 دارای دو خروجی آنالوگ واقعی DAC (پین ۲۵ و ۲۶)، ۱۸ کانال ADC ۱۲بیتی و ۱۰ پین لمسی خازنی است.',
    bodyEn: 'Features 18× 12-bit ADC channels, two true analog DAC outputs (GPIO25/26), and 10 capacitive touch inputs.',
    tipFa: 'همه پین‌های GPIO در ESP32 فقط ۳.۳ ولتی هستند! اعمال ۵ ولت مستقیم به ورودی آن باعث سوختن دائمی تراشه می‌شود.',
    tipEn: 'ESP32 GPIOs are strictly 3.3 V ONLY — never apply 5 V directly without a voltage divider or shifter.',
    focusLocal: [0.05, 0.35, -0.78],
    cameraOffset: [0.0, 0.078, 0.095],
    ringRadius: 0.02,
    accentHex: '#34d399',
  },
  {
    id: 'esp-pwm-bus',
    badgeLtr: 'PWM · I2C · SPI',
    titleFa: 'ماتریس آزاد باس‌های I2C، SPI، UART و ۱۶ کانال PWM',
    titleEn: 'Remappable I2C, SPI, UART & 16-Channel LEDC PWM',
    bodyFa: 'ماتریس داخلی پین‌ها اجازه می‌دهد گذرگاه‌های I2C و SPI و ۱۶ کانال PWM دقیق را تقریباً روی هر پین خروجی نگاشت کنید.',
    bodyEn: 'Flexible GPIO matrix lets you route I2C, SPI, UART, and 16 high-resolution PWM channels to nearly any output pin.',
    tipFa: 'پین‌های ۳۴ تا ۳۹ فقط ورودی (Input-Only) هستند و مقاومت Pull-Up داخلی ندارند.',
    tipEn: 'GPIO34–39 are input-only and lack internal pull-up/pull-down resistors.',
    focusLocal: [0.08, 0.35, 0.78],
    cameraOffset: [0.01, 0.078, 0.095],
    ringRadius: 0.02,
    accentHex: '#a78bfa',
  },
  {
    id: 'esp-boot-en',
    badgeLtr: 'BOOT & EN',
    titleFa: 'دکمه‌های BOOT (فلش) و EN (ریست سخت‌افزاری)',
    titleEn: 'BOOT (Flash Mode) & EN (Hardware Reset) Buttons',
    bodyFa: 'دکمه EN میکروکنترلر را ریست می‌کند و نگه‌داشتن BOOT (متصل به GPIO0) هنگام ریست، تراشه را وارد حالت برنامه‌ریزی بوت‌لودر می‌کند.',
    bodyEn: 'EN resets the chip; holding BOOT (GPIO0 LOW) during reset forces UART serial bootloader mode for firmware flashing.',
    tipFa: 'در حالت Deep Sleep جریان کل برد به زیر ۱۰ میکروآمپر می‌رسد و برای پروژه‌های باتری‌خور عالی است.',
    tipEn: 'Deep Sleep cuts core current below 10 µA for multi-month battery-powered IoT nodes.',
    focusLocal: [0.62, 0.45, 0.35],
    cameraOffset: [0.025, 0.075, 0.082],
    ringRadius: 0.012,
    accentHex: '#f59e0b',
  },
  {
    id: 'esp-usb-ldo',
    badgeLtr: 'USB · 3.3V LDO',
    titleFa: 'پورت Micro-USB، پل سریال CP2102 و رگولاتور 3.3V',
    titleEn: 'USB Bridge (CP2102) & 3.3V LDO Regulator',
    bodyFa: 'مبدل USB به سریال ارتباط با کامپیوتر را برقرار می‌کند و رگولاتور AMS1117-3.3 جریان پیک لحظه‌ای ۲۴۰ میلی‌آمپری ارسال وای‌فای را تأمین می‌کند.',
    bodyEn: 'USB-UART bridge handles flashing/console while the onboard 3.3 V LDO supplies 240 mA Wi-Fi TX bursts.',
    tipFa: 'اگر تغذیه USB ضعیف باشد، هنگام روشن شدن رادیوی Wi-Fi خطای Brownout Detector رخ می‌دهد.',
    tipEn: 'Weak USB cables cause Brownout resets during 240 mA Wi-Fi transmission bursts.',
    focusLocal: [0.76, 0.45, -0.05],
    cameraOffset: [0.032, 0.076, 0.085],
    ringRadius: 0.013,
    accentHex: '#38bdf8',
  },
];

export const DISPLAY_TOUR_STEPS: ModuleGuidedTourStep[] = [
  {
    id: 'disp-matrix',
    badgeLtr: '128×64 OLED / 16×4 LCD',
    titleFa: 'ماتریس پیکسل‌های خودنور OLED در برابر کریستال مایع LCD',
    titleEn: 'Self-Emissive OLED Pixel Matrix vs Backlit LCD',
    bodyFa: 'در OLED هر پیکسل یک دیود نوری مستقل است (کنتراست بی‌نهایت و مصرف متناسب با پیکسل‌های روشن)؛ اما LCD نور پس‌زمینه ثابت دارد و پیکسل‌ها فقط نور را مسدود می‌کنند.',
    bodyEn: 'Every OLED pixel emits its own light (infinite contrast, pixel-dependent current), whereas LCDs modulate a constant LED backlight.',
    tipFa: 'برای نمایشگر همیشه-روشن در زیر نور مستقیم خورشید، LCD کاراکتری با کنتراست بالا خواناتر از OLED است.',
    tipEn: 'Reflective/transflective LCDs stay crisp in direct sunlight, while OLEDs shine indoors.',
    focusLocal: [0.0, 0.55, 0.1],
    cameraOffset: [0.0, 0.085, 0.095],
    ringRadius: 0.022,
    accentHex: '#38bdf8',
  },
  {
    id: 'disp-driver',
    badgeLtr: 'SSD1306 / HD44780',
    titleFa: 'تراشه درایور داخلی و حافظه نمایش (GDDRAM)',
    titleEn: 'On-Glass Controller IC & Frame Buffer RAM',
    bodyFa: 'تراشه SSD1306 (برای OLED) یا HD44780 (برای LCD) حافظه فریم داخلی دارد؛ میکروکنترلر فقط دستورات و پیکسل‌ها را یک‌بار می‌فرستد و نمایشگر تصویر را پایدار نگه می‌دارد.',
    bodyEn: 'The SSD1306 / HD44780 controller stores the entire frame buffer internally so the MCU only sends updates when content changes.',
    tipFa: 'مبدل Charge-Pump داخلی SSD1306 ولتاژ ۳.۳ ولت را برای راه‌اندازی دیودهای OLED به ۷.۵ ولت می‌رساند.',
    tipEn: 'SSD1306 uses an internal charge pump to boost 3.3 V up to ~7.5 V for the OLED panel.',
    focusLocal: [0.0, -0.35, 0.48],
    cameraOffset: [0.015, 0.076, 0.088],
    ringRadius: 0.014,
    accentHex: '#a78bfa',
  },
  {
    id: 'disp-bus',
    badgeLtr: 'I2C (SDA/SCL) · 4-Bit Bus',
    titleFa: 'هدر ارتباطی I2C چهارپایه (یا باس موازی LCD)',
    titleEn: '4-Pin I2C Header (VCC, GND, SCL, SDA)',
    bodyFa: 'ماژول OLED تنها با ۲ سیم داده (SDA و SCL) و آدرس 0x3C به میکروکنترلر متصل می‌شود و در پین‌ها صرفه‌جویی عظیمی می‌کند.',
    bodyEn: 'I2C needs only two shared bus wires (SDA/SCL, address 0x3C) with 4.7 kΩ pull-ups, saving precious MCU pins.',
    tipFa: 'جابهجا بستن SDA و SCL یا قطع بودن یکی از مقاومت‌های Pull-Up صفحه نمایش را کاملاً سیاه نگه می‌دارد.',
    tipEn: 'Swapping SDA/SCL or omitting pull-ups leaves the display completely blank.',
    focusLocal: [0.0, 0.45, -0.78],
    cameraOffset: [0.0, 0.075, 0.088],
    ringRadius: 0.013,
    accentHex: '#34d399',
  },
  {
    id: 'disp-power',
    badgeLtr: '3.3V – 5V · V0 Contrast',
    titleFa: 'تغذیه، تنظیم کنتراست و بهینه‌سازی مصرف',
    titleEn: 'Power Supply, Contrast V0 & Power Optimization',
    bodyFa: 'در OLED صفحه تیره با متن روشن کمترین جریان (~۵ میلی‌آمپر) را می‌کشد؛ در LCD پایه V0 با پتانسیومتر ۱۰ کیلواهم کنتراست کاراکترها را تنظیم می‌کند.',
    bodyEn: 'Dark themes minimize OLED current (~5 mA), while LCD character visibility depends on tuning the V0 contrast pin.',
    tipFa: 'نمایش طولانی‌مدت تصویر ثابت با حداکثر روشنایی روی OLED باعث سوختگی پیکسل (Burn-In) می‌شود.',
    tipEn: 'Avoid static full-brightness graphics for months on OLEDs to prevent pixel burn-in.',
    focusLocal: [0.52, 0.25, -0.35],
    cameraOffset: [0.025, 0.078, 0.088],
    ringRadius: 0.013,
    accentHex: '#f59e0b',
  },
];

export const RFID_RC522_TOUR_STEPS: ModuleGuidedTourStep[] = [
  {
    id: 'rfid-ant',
    badgeLtr: '13.56 MHz COIL',
    titleFa: 'آنتن سیم‌پیچ چاپی ۱۳.۵۶ مگاهرتز (کوپلاژ القایی)',
    titleEn: '13.56 MHz Printed Spiral Loop Antenna',
    bodyFa: 'میدان مغناطیسی ۱۳.۵۶ مگاهرتز تولید می‌کند که هم انرژی تگ بدون‌باتری MIFARE را از راه دور تأمین کرده و هم داده‌های UID را تبادل می‌کند.',
    bodyEn: 'Generates an alternating 13.56 MHz magnetic field that wirelessly powers passive MIFARE cards and modulates UID data.',
    tipFa: 'نصب ماژول مستقیم روی سطح فلزی میدان مغناطیسی را تضعیف کرده و برد خواندن را به صفر می‌رساند.',
    tipEn: 'Mounting the PCB coil flush against metal detunes the antenna and collapses read range.',
    focusLocal: [-0.35, 0.45, 0.0],
    cameraOffset: [-0.02, 0.085, 0.095],
    ringRadius: 0.024,
    accentHex: '#38bdf8',
  },
  {
    id: 'rfid-ic',
    badgeLtr: 'MFRC522 IC',
    titleFa: 'تراشه فرستنده-گیرنده MFRC522 (QFN-32)',
    titleEn: 'MFRC522 ISO14443A Transceiver Chip',
    bodyFa: 'مدولاسیون ۱۰۰٪ ASK، رمزگشایی فریم‌های ISO14443A، چک‌سام CRC و کشف تصادم چند کارت همزمان را در سخت‌افزار انجام می‌دهد.',
    bodyEn: 'Handles 100% ASK modulation, ISO14443A framing, hardware CRC, and multi-card anti-collision.',
    tipFa: 'این تراشه اکیداً ۳.۳ ولتی است! اتصال پین ۳.۳V آن به ۵ ولت آردوینو بلافاصله تراشه را می‌سوزاند.',
    tipEn: 'Strictly 3.3 V supply! Connecting VCC to 5 V permanently destroys the MFRC522.',
    focusLocal: [0.22, 0.45, 0.0],
    cameraOffset: [0.012, 0.075, 0.082],
    ringRadius: 0.011,
    accentHex: '#a78bfa',
  },
  {
    id: 'rfid-xtal',
    badgeLtr: '27.12 MHz XTAL',
    titleFa: 'کریستال مرجع ۲۷.۱۲ مگاهرتز و شبکه تطبیق LC',
    titleEn: '27.12 MHz Crystal & EMC Matching Network',
    bodyFa: 'فرکانس ۲۷.۱۲ مگاهرتز دقیقاً ۲ برابر حامل ۱۳.۵۶ مگاهرتز است و همراه با فیلتر پایینی LC هارمونیک‌های مزاحم آنتن را حذف می‌کند.',
    bodyEn: 'Generates exactly 2× the 13.56 MHz carrier, paired with an LC matching filter to maximize power transfer to the loop.',
    tipFa: 'تطبیق دقیق شبکه LC بین تراشه و سیم‌پیچ، برد خواندن را از ۲ سانتی‌متر به ۵ سانتی‌متر ارتقا می‌دهد.',
    tipEn: 'Proper LC impedance matching boosts reliable card read distance to ~4–5 cm.',
    focusLocal: [0.35, 0.4, 0.42],
    cameraOffset: [0.02, 0.074, 0.082],
    ringRadius: 0.01,
    accentHex: '#f59e0b',
  },
  {
    id: 'rfid-spi',
    badgeLtr: 'SPI (SDA/SCK/MOSI/MISO)',
    titleFa: 'هدر ۸پایه گذرگاه پرسرعت SPI و پایه IRQ',
    titleEn: '8-Pin High-Speed SPI Interface & IRQ Pin',
    bodyFa: 'از طریق ۴ سیم SPI (CS/SDA, SCK, MOSI, MISO) با سرعت تا ۱۰ مگابیت‌برثانیه با آردوینو یا ESP32 ارتباط برقرار می‌کند و پایه IRQ حضور کارت را اعلام می‌نماید.',
    bodyEn: 'Communicates at up to 10 Mbps over SPI (CS, SCK, MOSI, MISO) and asserts active-LOW IRQ when a tag enters the field.',
    tipFa: 'اگر هر یک از سیم‌های SPI (به‌ویژه MISO یا SCK) قطع شود، خواندن UID بلافاصله متوقف می‌شود.',
    tipEn: 'A single broken SPI wire immediately halts UID polling and firmware self-test.',
    focusLocal: [0.76, 0.45, 0.0],
    cameraOffset: [0.032, 0.078, 0.09],
    ringRadius: 0.016,
    accentHex: '#34d399',
  },
];

export const ADVANCED_GUIDES_EXTENDED: Partial<Record<LearningComponentId, LessonAdvancedGuide>> = {
  'counter-cd4026': {
    lessonId: 'counter-cd4026',
    page2Mode: 'breadboard',
    page2MeterKind: 'scope',
    page2CircuitTitleFa: 'مدار شمارنده-دیکدر یکپارچه CD4026 متصل به سون‌سگمنت',
    page2CircuitTitleEn: 'CD4026 Integrated Counter + 7-Segment Driver',
    page2CircuitDescFa: 'پالس شمارش، فعال‌ساز نمایشگر و توقف کلاک را تغییر دهید و ببینید چگونه CD4026 کار دو آی‌سی 74HC90 و CD4511 را همزمان انجام می‌دهد.',
    page2CircuitDescEn: 'Step counts and toggle Display Enable & Clock Inhibit to watch CD4026 count and decode 7-segment outputs in a single DIP-16.',
    pinout: [
      { pin: '1 (CLK) / 2 (INH)', roleFa: 'ورودی پالس ساعت و توقف کلاک (Clock Inhibit)', roleEn: 'Clock input & Clock Inhibit freeze control', colorHex: '#38bdf8' },
      { pin: '3 (DE) / 15 (RST)', roleFa: 'فعال‌ساز نمایشگر و ریست صفر', roleEn: 'Display Enable & Reset-to-0', colorHex: '#f59e0b' },
      { pin: '5 (CO) / a–g', roleFa: 'خروجی نقلی ÷10 برای رقم بعدی و ۷ خروجی سگمنت', roleEn: 'Carry-Out (÷10) for cascading + 7 segment pins', colorHex: '#22c55e' },
    ],
    applicationsFa: ['ساخت کرنومتر و شمارنده ۲رقمی با کمترین سیم‌کشی', 'نمایشگر تعداد قطعات خط تولید بدون میکروکنترلر', 'زنجیره‌سازی چند رقم تنها با اتصال CO به CLK بعدی'],
    applicationsEn: ['Minimal-wiring 2-digit stopwatches & tally counters', 'Discrete production line event counters', 'Simple multi-digit cascading via CO → next CLK'],
    scenarios: [
      { id: 'run', labelFa: 'شمارش عادی (رقم ۳)', labelEn: 'Normal Count (3)', tone: 'ok', controls: { countVal: 3, displayEnable: true, clockInhibit: false }, boardXray: 0.65 },
      { id: 'pause', labelFa: 'توقف کلاک (INH=1)', labelEn: 'Clock Inhibit', tone: 'warn', controls: { countVal: 7, displayEnable: true, clockInhibit: true }, boardXray: 0.65 },
      { id: 'blank', labelFa: 'خاموش‌سازی نمایشگر', labelEn: 'Display Blanked', tone: 'info', controls: { countVal: 7, displayEnable: false, clockInhibit: false }, boardXray: 0.65 },
    ],
    comparisonColumns: [
      { key: 'rating', labelFa: 'عملکرد', labelEn: 'Function' },
      { key: 'vmax', labelFa: 'حداکثر VDD', labelEn: 'Max VDD' },
      { key: 'imax', labelFa: 'جریان سگمنت', labelEn: 'I_seg' },
      { key: 'pkg', labelFa: 'پکیج', labelEn: 'Package' },
    ],
    datasheetParams: [
      { id: 'c4026-co', symbolLtr: 'CO (÷10)', nameFa: 'خروجی نقلی برای زنجیره‌سازی ارقام', nameEn: 'Divide-by-10 Carry Out', typicalRangeLtr: 'HIGH for 0–4 · LOW for 5–9', explanationFa: 'لبه بالارونده CO هنگام گذار از ۹ به ۰ مستقیماً رقم دهگان بعدی را یک واحد اضافه می‌کند.', explanationEn: 'CO rises cleanly on 9→0 rollover to clock the next cascaded digit.', pitfallFa: 'برای شمارش تا ۵۹ (ثانیه)، رقم دهگان نیاز به گیت ریست خارجی روی عدد ۶ دارد.', pitfallEn: 'Mod-60 clocks need an external AND reset on digit 6 for the tens place.', formulaLtr: '$f_{\\text{CO}} = \\frac{f_{\\text{CLK}}}{10}$' },
      { id: 'c4026-io', symbolLtr: '$I_{OH}$', nameFa: 'محدودیت جریان داخلی CMOS در ۵ ولت', nameEn: 'Intrinsic CMOS Output Drive', typicalRangeLtr: '3 – 6 mA (@ 5 V)', explanationFa: 'خروجی CD4026 نسبت به CD4511 جریان کمتری دارد و در ۵ ولت LED را به‌طور ایمن روشن می‌کند.', explanationEn: 'Modest CMOS drive limits segment current gracefully at 5 V.', pitfallFa: 'در تغذیه ۹ تا ۱۲ ولت حتماً مقاومت سری سگمنت اضافه کنید تا چیپ داغ نشود.', pitfallEn: 'At 9–12 V supply, always add series segment resistors to prevent overheating.', formulaLtr: '$P_{\\text{IC}} = \\sum_{k=a}^{g} (V_{DD} - V_F) I_k$' },
      { id: 'c4026-de', symbolLtr: 'DE / INH', nameFa: 'صرفه‌جویی مصرف با Display Enable', nameEn: 'Power Saving via Display Enable', typicalRangeLtr: 'DE=1 Active · INH=1 Hold', explanationFa: 'با صفر کردن DE شمارنده در پس‌زمینه به کار ادامه می‌دهد ولی LEDها برای حفظ باتری خاموش می‌شوند.', explanationEn: 'Lowering DE blanks the LEDs for battery savings while counting continues internally.', pitfallFa: 'فراموش کردن اتصال DE به VCC صفحه را کاملاً خاموش نگه می‌دارد.', pitfallEn: 'Leaving DE disconnected or LOW leaves all segments dark.', formulaLtr: '$I_{\\text{quiescent}} < 5\\,\\mu\\text{A} \\;(\\text{DE} = 0)$' },
      { id: 'c4026-fmax', symbolLtr: '$f_{\\max}$', nameFa: 'حداکثر فرکانس شمارش وابسته به ولتاژ', nameEn: 'Voltage-Dependent Max Clock', typicalRangeLtr: '2.5 MHz @ 5 V · 5 MHz @ 10 V', explanationFa: 'در خانواده CD4000، بالا رفتن ولتاژ تغذیه سرعت سوییچینگ داخلی را افزایش می‌دهد.', explanationEn: 'Higher VDD reduces internal MOSFET resistance and increases maximum clock speed.', pitfallFa: 'لبه‌های کند کلاک (مانند خازن بدون اشمیت‌تریگر) باعث شمارش دوگانه می‌شوند.', pitfallEn: 'Slow clock rise times (>15 µs) cause erratic double-counting.', formulaLtr: '$t_{r,\\max} \\le 15\\,\\mu\\text{s} \\;(@\\,5\\,\\text{V})$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر حداکثر عدد قابل نمایش در زنجیره CD4026',
      titleEn: 'Cascaded CD4026 Max Count Calculator',
      formulaLtr: '$N_{\\max} = 10^D - 1$',
      inputs: [{ key: 'd', labelFa: 'تعداد آی‌سی (ارقام)', labelEn: 'Number of Digits', unitLtr: 'digit', min: 1, max: 6, step: 1, defaultValue: 3 }],
      compute: ({ d = 3 }) => {
        const digits = Math.round(d);
        const maxVal = Math.pow(10, digits) - 1;
        return {
          labelFa: 'بازه شمارش پیوسته',
          labelEn: 'Continuous Display Range',
          valueLtr: `0 – ${maxVal.toLocaleString('en-US')}`,
          noteFa: `نیازمند ${digits} عدد CD4026 و ${digits} نمایشگر سون‌سگمنت کاتد مشترک.`,
          noteEn: `Requires ${digits}× CD4026 ICs and ${digits}× Common-Cathode 7-seg displays.`,
        };
      },
    },
    extraQuiz: [
      {
        questionFa: 'چرا CD4026 در مدارهای شمارنده ساده نسبت به ترکیب 74HC90 + CD4511 سیم‌کشی کمتری دارد؟',
        questionEn: 'Why does a CD4026 need far fewer wires than a 74HC90 + CD4511 pair?',
        optionsFa: ['چون بدون برق کار می‌کند', 'چون شمارنده دهدهی و دیکدر ۷سگمنت هر دو داخل یک آی‌سی واحد ادغام شده‌اند', 'چون فقط تا عدد ۳ می‌شمارد', 'چون خروجی آنالوگ دارد'],
        optionsEn: ['Needs no power', 'It integrates both the decade counter and 7-segment decoder in one DIP-16', 'Counts only to 3', 'Outputs analog voltage'],
        correctIndex: 1,
        explanationFa: 'CD4026 نیازی به ۴ خط رابط BCD خارجی ندارد و مستقیم ۷ سگمنت را درایو می‌کند.',
        explanationEn: 'Integrating counter + decoder removes all 4 intermediate BCD wires.',
      },
    ],
  },

  'seven-seg-5161as': {
    lessonId: 'seven-seg-5161as',
    page2Mode: 'breadboard',
    page2MeterKind: 'dmm',
    page2CircuitTitleFa: 'مدار درایو سون‌سگمنت کاتد مشترک (5161AS) با مقاومت‌های محافظ سگمنت',
    page2CircuitTitleEn: 'Common-Cathode 7-Segment LED Display Circuit',
    page2CircuitDescFa: 'رقم نمایشی و حالت مقاومت محافظ را عوض کنید؛ ببینید چرا گذاشتن یک مقاومت روی پایه مشترک باعث کم‌نور شدن رقم ۸ نسبت به رقم ۱ می‌شود.',
    page2CircuitDescEn: 'Compare per-segment resistors vs a single shared cathode resistor to see why digit 8 dims relative to digit 1 without individual resistors.',
    pinout: [
      { pin: '3 & 8 (COM)', roleFa: 'کاتد مشترک (وصل به GND در 5161AS)', roleEn: 'Common Cathode pins (tied to GND)', colorHex: '#38bdf8' },
      { pin: 'a – g, DP', roleFa: 'آند هر سگمنت LED (هرکدام با مقاومت ۳۳۰ اهم مجزا)', roleEn: 'Individual segment anodes (each via 330 Ω resistor)', colorHex: '#ef4444' },
    ],
    applicationsFa: ['ساعت دیجیتال ۶رقمی و کرنومتر', 'نمایشگر عددی ولت‌متر و فرکانس‌متر', 'تابلوهای صنعتی پرنور و خوانا از فاصله دور'],
    applicationsEn: ['6-digit digital clocks & stopwatches', 'Benchtop voltmeter & counter readouts', 'High-visibility industrial numeric indicators'],
    scenarios: [
      { id: 'd8', labelFa: 'رقم ۸ (مقاومت مجزا)', labelEn: 'Digit 8 (Per-Seg R)', tone: 'ok', controls: { digit: 8, driveMode: 0, supplyV: 5 }, boardXray: 0.65 },
      { id: 'shared', labelFa: 'خطا: یک مقاومت مشترک', labelEn: 'Shared R Dimming', tone: 'warn', controls: { digit: 8, driveMode: 1, supplyV: 5 }, boardXray: 0.65 },
      { id: 'd1', labelFa: 'رقم ۱ (کمترین مصرف)', labelEn: 'Digit 1 (Low Power)', tone: 'info', controls: { digit: 1, driveMode: 0, supplyV: 5 }, boardXray: 0.65 },
    ],
    comparisonColumns: [
      { key: 'rating', labelFa: 'نوع نمایشگر', labelEn: 'Display Type' },
      { key: 'vmax', labelFa: 'ولتاژ معکوس', labelEn: 'Max V_R' },
      { key: 'imax', labelFa: 'جریان سگمنت', labelEn: 'I_seg' },
      { key: 'pkg', labelFa: 'پکیج', labelEn: 'Package' },
    ],
    datasheetParams: [
      { id: 's7-res', symbolLtr: '$R_{\\text{seg}} \\times 7$', nameFa: 'چرا هر سگمنت مقاومت مجزا می‌خواهد؟', nameEn: 'Per-Segment vs Shared Common Resistor', typicalRangeLtr: '220 – 470 Ω per segment', explanationFa: 'با یک مقاومت مشترک روی کاتد، رقم ۱ (۲ سگمنت) بسیار پرنور و رقم ۸ (۷ سگمنت) بسیار کم‌نور می‌شود.', explanationEn: 'A shared cathode resistor splits constant current across active segments, making "1" bright and "8" dim.', pitfallFa: 'حذف مقاومت‌ها باعث سوختن فوری سگمنت‌ها در ۵ ولت می‌شود.', pitfallEn: 'Omitting resistors burns out segments immediately on a 5 V rail.', formulaLtr: '$I_{\\text{seg,shared}} = \\frac{V_{CC} - V_F}{N_{\\text{lit}} \\cdot R_{\\text{com}}}$' },
      { id: 's7-mux', symbolLtr: 'MUX $f_{\\text{scan}}$', nameFa: 'مالتی‌پلکس زمانی چندرقم (Persistence of Vision)', nameEn: 'Time-Division Multiplexing', typicalRangeLtr: '60 – 200 Hz refresh', explanationFa: 'در نمایشگر ۴رقمی، ارقام یکی‌یکی با فرکانس بالای ۱۰۰ هرتز روشن می‌شوند تا با کمترین تعداد پین، هر ۴ عدد ثابت دیده شوند.', explanationEn: 'Scanning 4 digits above 100 Hz exploits human vision to display all digits with just 11 pins.', pitfallFa: 'در مالتی‌پلکس ۱ به ۴، جریان پیک سگمنت برای حفظ روشنایی باید بیشتر باشد (زیر حد پالسی دیتاشیت).', pitfallEn: '1:4 multiplexing reduces average brightness to 25% unless peak pulse current is increased within spec.', formulaLtr: '$I_{\\text{avg}} = \\frac{1}{N_{\\text{digits}}} \\cdot I_{\\text{peak}}$' },
      { id: 's7-ccca', symbolLtr: 'CC vs CA', nameFa: 'تفاوت کاتد مشترک (5161AS) و آند مشترک (5161BS)', nameEn: 'Common Cathode (AS) vs Common Anode (BS)', typicalRangeLtr: 'AS = Cathode · BS = Anode', explanationFa: 'حرف A در انتهای شماره قطعه نشانه کاتد مشترک (درایو با منطق ۱) و حرف B نشانه آند مشترک (درایو با منطق ۰) است.', explanationEn: 'Suffix AS denotes Common Cathode (active-HIGH), while BS denotes Common Anode (active-LOW).', pitfallFa: 'به‌کارگیری آند مشترک با CD4511 باعث نمایش معکوس و غلط تمام ارقام می‌شود.', pitfallEn: 'Using a CA display with an active-HIGH decoder like CD4511 inverts every digit.', formulaLtr: '$P_{\\max} = 8 \\cdot V_F \\cdot I_{\\text{seg}}$' },
      { id: 's7-iv', symbolLtr: '$I_v$', nameFa: 'شدت روشنایی نوری و زاویه دید', nameEn: 'Luminous Intensity (mcd)', typicalRangeLtr: '8 – 25 mcd @ 10 mA', explanationFa: 'نمایشگرهای مدرن Ultra-Bright حتی با ۵ میلی‌آمپر کاملاً درخشان هستند و مصرف مدار را نصف می‌کنند.', explanationEn: 'High-efficiency dies reach crisp indoor brightness at just 5–10 mA per segment.', pitfallFa: 'عدم اتصال هر دو پایه مشترک (۳ و ۸) ممکن است روشنایی نابرابر ایجاد کند.', pitfallEn: 'Connecting both common pins (3 & 8) lowers internal bus voltage drop.', formulaLtr: '$I_{\\text{total}} = N_{\\text{lit}} \\cdot \\frac{V_{CC} - V_F}{R_{\\text{seg}}}$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر مصرف جریان سون‌سگمنت',
      titleEn: '7-Segment Total Current Calculator',
      formulaLtr: '$I_{\\text{total}} = N_{\\text{seg}} \\cdot \\frac{V_{CC} - 2.0}{R_{\\text{seg}}}$',
      inputs: [
        { key: 'n', labelFa: 'تعداد سگمنت روشن', labelEn: 'Lit Segments', unitLtr: 'seg', min: 1, max: 8, step: 1, defaultValue: 7 },
        { key: 'r', labelFa: 'مقاومت سگمنت', labelEn: 'R_seg', unitLtr: 'Ω', min: 150, max: 1000, step: 10, defaultValue: 330 },
      ],
      compute: ({ n = 7, r = 330 }) => {
        const iseg = (3.0 / r) * 1000;
        return {
          labelFa: 'جریان کل نمایشگر روی ۵ ولت',
          labelEn: 'Total Display Current at 5 V',
          valueLtr: `${(iseg * n).toFixed(1)} mA  (${iseg.toFixed(1)} mA/seg)`,
          noteFa: 'رقم ۸ با ۷ سگمنت روشن بیشترین جریان را می‌کشد.',
          noteEn: 'Digit 8 (7 lit segments) defines worst-case supply current.',
        };
      },
    },
    extraQuiz: [
      {
        questionFa: 'اگر برای یک نمایشگر سون‌سگمنت کاتد مشترک فقط یک مقاومت روی پایه GND مشترک بگذاریم چه مشکلی پیش می‌آید؟',
        questionEn: 'What happens if you use a single shared resistor on the common cathode pin instead of 7 individual resistors?',
        optionsFa: ['نمایشگر اصلاً روشن نمی‌شود', 'روشنایی اعداد بسته به تعداد سگمنت روشن تغییر می‌کند (عدد ۱ پرنور و عدد ۸ کم‌نور)', 'اعداد برعکس نمایش داده می‌شوند', 'فرکانس مدار کم می‌شود'],
        optionsEn: ['Display stays off', 'Brightness varies by digit ("1" is bright, "8" is dim)', 'Digits invert', 'Frequency drops'],
        correctIndex: 1,
        explanationFa: 'جریان ثابت عبوری از مقاومت مشترک بین سگمنت‌های روشن تقسیم می‌شود؛ پس هرچه سگمنت بیشتری روشن باشد نور کمتر است.',
        explanationEn: 'Constant current through the shared resistor splits across active segments, dimming multi-segment digits.',
      },
    ],
  },

  'rgb-led': {
    lessonId: 'rgb-led',
    page2Mode: 'breadboard',
    page2MeterKind: 'dmm',
    page2CircuitTitleFa: 'مدار ترکیب رنگ افزایشی RGB با سه کانال PWM روی بردبورد',
    page2CircuitTitleEn: '3-Channel PWM Additive RGB Color Mixer',
    page2CircuitDescFa: 'سه کانال قرمز، سبز و آبی را مستقل تنظیم کنید تا ترکیب نوری افزایشی داخل حباب ۵ میلی‌متری و جریان هر کانال را زنده ببینید.',
    page2CircuitDescEn: 'Mix Red, Green, and Blue PWM channels independently to synthesize any color inside the diffused 5 mm dome.',
    pinout: [
      { pin: 'R / G / B', roleFa: 'سه آند مستقل قرمز (2.0V)، سبز (3.1V) و آبی (3.2V)', roleEn: 'Independent R (2.0V), G (3.1V) & B (3.2V) channels', colorHex: '#ec4899' },
      { pin: 'COM (−)', roleFa: 'پایه بلندتر — کاتد مشترک متصل به GND', roleEn: 'Longest pin — Common Cathode tied to GND', colorHex: '#38bdf8' },
    ],
    applicationsFa: ['نشانگرهای هوشمند وضعیت چندرنگ IoT', 'نورپردازی محیطی و رباتیک با PWM', 'آزمایش مدل رنگ افزایشی (R+G+B = White)'],
    applicationsEn: ['Multi-state IoT status indicators', 'PWM ambient lighting and robotics', 'Additive RGB color mixing demos'],
    scenarios: [
      { id: 'cyan', labelFa: 'فیروزه‌ای (G+B)', labelEn: 'Cyan (G+B)', tone: 'info', controls: { redPct: 0, greenPct: 90, bluePct: 100 }, boardXray: 0.7 },
      { id: 'amber', labelFa: 'طلایی گرم (R+G)', labelEn: 'Warm Gold (R+G)', tone: 'warn', controls: { redPct: 100, greenPct: 65, bluePct: 0 }, boardXray: 0.7 },
      { id: 'white', labelFa: 'سفید کامل (R+G+B)', labelEn: 'Full White', tone: 'ok', controls: { redPct: 100, greenPct: 100, bluePct: 100 }, boardXray: 0.75 },
    ],
    comparisonColumns: [
      { key: 'rating', labelFa: 'کانال‌ها', labelEn: 'Channels' },
      { key: 'vmax', labelFa: 'ولتاژ معکوس', labelEn: 'Max V_R' },
      { key: 'imax', labelFa: 'جریان هر کانال', labelEn: 'I_ch' },
      { key: 'pkg', labelFa: 'پکیج', labelEn: 'Package' },
    ],
    datasheetParams: [
      { id: 'rgb-vf', symbolLtr: '$V_{F,R} \\ne V_{F,B}$', nameFa: 'تفاوت ولتاژ مستقیم سه تراشه رنگی', nameEn: 'Different Forward Voltages per Die', typicalRangeLtr: 'R: 2.0 V · G: 3.1 V · B: 3.2 V', explanationFa: 'چون افت ولتاژ قرمز ۱.۲ ولت کمتر از آبی است، کانال قرمز به مقاومت محدودکننده بزرگ‌تری برای تعادل سفید نیاز دارد.', explanationEn: 'Red’s 2.0 V drop is ~1.2 V lower than Blue/Green, so Red needs a larger series resistor for balanced white.', pitfallFa: 'استفاده از یک مقاومت مشترک روی کاتد باعث می‌شود فقط تراشه قرمز روشن شود و سبز/آبی خاموش بمانند!', pitfallEn: 'One shared cathode resistor clamps voltage at 2.0 V, preventing 3.2 V Blue and Green dies from turning on!', formulaLtr: '$R_R = \\frac{V_{CC}-2.0}{I}, \\quad R_{G,B} = \\frac{V_{CC}-3.2}{I}$' },
      { id: 'rgb-pwm', symbolLtr: 'PWM $D_{R,G,B}$', nameFa: 'عمق رنگ ۲۴بیتی با کلیدزنی PWM', nameEn: '24-Bit Color Depth via 8-Bit PWM', typicalRangeLtr: '256³ = 16.7M colors', explanationFa: 'با ۸ بیت PWM روی هر سه کانال بیش از ۱۶ میلیون طیف رنگی پیوسته تولید می‌شود.', explanationEn: '8-bit PWM per channel yields 16.7 million distinct blended colors.', pitfallFa: 'فرکانس PWM زیر ۱۰۰ هرتز هنگام حرکت چشم اثر چشمک‌زدن (Flicker) ایجاد می‌کند.', pitfallEn: 'PWM below 100 Hz causes visible flicker.', formulaLtr: '$I_{\\text{total}} = I_R D_R + I_G D_G + I_B D_B$' },
      { id: 'rgb-gamma', symbolLtr: '$\\gamma \\approx 2.2$', nameFa: 'اصلاح گامای ادراک روشنایی چشم', nameEn: 'Perceptual Gamma Correction', typicalRangeLtr: 'γ ≈ 2.2', explanationFa: 'چشم انسان تغییر نور در سطوح تاریک را بسیار دقیق‌تر از سطوح روشن حس می‌کند.', explanationEn: 'Human brightness perception is nonlinear, requiring gamma correction for smooth fades.', pitfallFa: 'تغییر خطی Duty Cycle از ۵۰٪ به ۱۰۰٪ به چشم تقریباً ناچیز می‌آید.', pitfallEn: 'Linear PWM fades look stepped at low duty cycles and flat near 100%.', formulaLtr: '$D_{\\text{corr}} = \\left(\\frac{L}{100}\\right)^{2.2}$' },
      { id: 'rgb-diff', symbolLtr: 'Diffused', nameFa: 'حباب مات پخش‌کننده برای همگنی رنگ', nameEn: 'Diffused Lens for Color Blending', typicalRangeLtr: '60° – 120° viewing angle', explanationFa: 'بدنه مات نور سه دای مجزا را مخلوط می‌کند تا یک رنگ یکنواخت دیده شود.', explanationEn: 'Milky epoxy mixes the 3 separated dies into one uniform hue.', pitfallFa: 'در حباب شفاف (Clear)، سه نقطه مجزای قرمز و سبز و آبی به‌جای رنگ ترکیبی دیده می‌شوند.', pitfallEn: 'Water-clear domes show three separate colored dots instead of a smooth blend.', formulaLtr: '$P_{\\text{tot}} = V_{F,R}I_R + V_{F,G}I_G + V_{F,B}I_B$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر مقاومت متعادل‌ساز ۳ کانال RGB',
      titleEn: 'Balanced 3-Channel RGB Resistor Calculator',
      formulaLtr: '$R_k = \\frac{V_{CC} - V_{F,k}}{I_{\\text{target}}}$',
      inputs: [
        { key: 'vcc', labelFa: 'ولتاژ تغذیه', labelEn: 'Supply V_CC', unitLtr: 'V', min: 3.6, max: 12, step: 0.1, defaultValue: 5 },
        { key: 'i', labelFa: 'جریان هر کانال', labelEn: 'Channel Current', unitLtr: 'mA', min: 5, max: 20, step: 1, defaultValue: 15 },
      ],
      compute: ({ vcc = 5, i = 15 }) => {
        const rr = Math.round(((vcc - 2.0) / i) * 1000);
        const rgb = Math.round(((vcc - 3.2) / i) * 1000);
        return {
          labelFa: 'مقاومت کانال قرمز / سبز و آبی',
          labelEn: 'Red vs Green/Blue Resistors',
          valueLtr: `R_Red = ${rr} Ω  ·  R_G/B = ${rgb} Ω`,
          noteFa: 'استفاده از سه مقاومت مجزا کلید رسیدن به سفید خالص است.',
          noteEn: 'Three dedicated resistors ensure balanced white without red clamping.',
        };
      },
    },
    extraQuiz: [
      {
        questionFa: 'اگر روی کاتد مشترک LED سه‌رنگ RGB فقط یک مقاومت مشترک بگذاریم و هر سه کانال را به ۵ ولت وصل کنیم چه می‌شود؟',
        questionEn: 'What happens if all three RGB channels share one single cathode resistor on 5 V?',
        optionsFa: ['نور سفید پرنور تولید می‌شود', 'کانال قرمز ولتاژ را روی ۲ ولت قفل می‌کند و سبز و آبی روشن نمی‌شوند', 'فقط آبی روشن می‌شود', 'ولتاژ به ۱۵ ولت می‌رسد'],
        optionsEn: ['Bright pure white', 'Red clamps voltage at ~2.0 V, starving the 3.2 V green & blue dies', 'Only blue lights', 'Voltage triples'],
        correctIndex: 1,
        explanationFa: 'تراشه قرمز در ۲ ولت شروع به هدایت شدید کرده و اجازه نمی‌دهد ولتاژ دو سر دیود به ۳.۲ ولت برسد.',
        explanationEn: 'The lower-Vf red die clamps the shared node below green/blue turn-on voltage.',
      },
    ],
  },

  'ldr-gl5528': {
    lessonId: 'ldr-gl5528',
    page2Mode: 'breadboard',
    page2MeterKind: 'dmm',
    page2CircuitTitleFa: 'مدار مقسم ولتاژ فتورزیستور LDR (کلید شب‌به‌روز خودکار) روی بردبورد',
    page2CircuitTitleEn: 'LDR Light-Activated Voltage Divider Circuit',
    page2CircuitDescFa: 'شدت نور محیط (Lux) را از تاریکی مطلق تا نور روز تغییر دهید تا افت مقاومت CdS، تغییر ولتاژ خروجی مقسم و روشن شدن چراغ شب را زنده ببینید.',
    page2CircuitDescEn: 'Vary ambient illuminance from dark to bright daylight to watch CdS resistance drop and trigger the dusk-to-dawn divider output.',
    pinout: [
      { pin: '1 / 2', roleFa: 'دو پایه بدون قطبیت (مقاومت نوری CdS)', roleEn: 'Non-polarized CdS photoresistor terminals', colorHex: '#f59e0b' },
    ],
    applicationsFa: ['چراغ معابر و نورپردازی خودکار شب‌به‌روز', 'تنظیم خودکار روشنایی نمایشگرها', 'تشخیص عبور اجسام با پرتو لیزر و شمارنده نوری'],
    applicationsEn: ['Automatic dusk-to-dawn street lighting', 'Ambient auto-brightness control', 'Laser tripwires & optical object counters'],
    scenarios: [
      { id: 'dark', labelFa: 'تاریکی شب (2 Lux)', labelEn: 'Night Dark (2 Lux)', tone: 'info', controls: { lux: 2, rFixedOhms: 10000 }, boardXray: 0.7 },
      { id: 'room', labelFa: 'نور اتاق (100 Lux)', labelEn: 'Room Light (100 Lux)', tone: 'ok', controls: { lux: 100, rFixedOhms: 10000 }, boardXray: 0.7 },
      { id: 'sun', labelFa: 'نور شدید (900 Lux)', labelEn: 'Bright Light (900 Lux)', tone: 'warn', controls: { lux: 900, rFixedOhms: 10000 }, boardXray: 0.75 },
    ],
    comparisonColumns: [
      { key: 'rating', labelFa: 'مقاومت ۱۰ لوکس', labelEn: 'R @ 10 Lux' },
      { key: 'vmax', labelFa: 'حداکثر ولتاژ', labelEn: 'Max V' },
      { key: 'imax', labelFa: 'حداکثر جریان', labelEn: 'Max I' },
      { key: 'pkg', labelFa: 'پکیج', labelEn: 'Package' },
    ],
    datasheetParams: [
      { id: 'ldr-gamma', symbolLtr: '$\\gamma$', nameFa: 'رابطه توانی مقاومت با شدت نور (قانون گاما)', nameEn: 'Illuminance Power-Law Exponent (Gamma)', typicalRangeLtr: 'γ ≈ 0.6 – 0.8 (GL5528)', explanationFa: 'مقاومت LDR به‌صورت نمایی معکوس با شدت نور افت می‌کند (از ۱ مگااهم در تاریکی به زیر ۱ کیلواهم در نور شدید).', explanationEn: 'CdS resistance follows an inverse power law from >1 MΩ in dark down to <1 kΩ in bright light.', pitfallFa: 'LDR خطی نیست؛ برای اندازه‌گیری دقیق لوکس باید تبدیل لگاریتمی یا جدول کالیبراسیون اعمال شود.', pitfallEn: 'LDR response is nonlinear; use log conversion or a lookup table for lux metering.', formulaLtr: '$R_{\\text{LDR}}(E) = R_{10} \\cdot \\left(\\frac{10}{E_{\\text{lux}}}\\right)^\\gamma$' },
      { id: 'ldr-rfix', symbolLtr: '$R_{\\text{fixed}}$', nameFa: 'انتخاب بهینه مقاومت سری مقسم', nameEn: 'Optimal Divider Pairing Resistor', typicalRangeLtr: '4.7 kΩ – 22 kΩ', explanationFa: 'بیشترین حساسیت مقسم دقیقاً در نقطه نوری رخ می‌دهد که مقاومت ثابت برابر با مقاومت LDR باشد.', explanationEn: 'Maximum voltage sensitivity occurs at the light threshold where R_fixed equals R_LDR.', pitfallFa: 'انتخاب مقاومت خیلی کوچک (مثلاً ۱۰۰ اهم) باعث می‌شود خروجی همیشه چسبیده به یک ریل بماند.', pitfallEn: 'An undersized divider resistor compresses output swing near one rail.', formulaLtr: '$V_{\\text{out}} = V_{CC} \\cdot \\frac{R_{\\text{fixed}}}{R_{\\text{LDR}} + R_{\\text{fixed}}}$' },
      { id: 'ldr-resp', symbolLtr: '$t_r, t_f$', nameFa: 'زمان پاسخ کند (۲۰ تا ۳۰ میلی‌ثانیه)', nameEn: 'Slow Photo-Response Time', typicalRangeLtr: '20 – 30 ms', explanationFa: 'LDR برای سنجش نور محیط عالی است اما برای گیرنده مخابراتی نوری پرسرعت بسیار کند است.', explanationEn: 'Ideal for ambient light sensing, but far too slow for high-speed optical data links.', pitfallFa: 'برای دریافت سیگنال کنترل تلویزیون (38 kHz) باید از فتودیود استفاده کرد نه LDR.', pitfallEn: 'Use a photodiode/phototransistor, not an LDR, for kHz–MHz optical modulation.', formulaLtr: '$f_{-3\\text{dB}} \\approx \\frac{1}{2\\pi t_{\\text{resp}}} \\approx 5\\text{–}10\\,\\text{Hz}$' },
      { id: 'ldr-hyst', symbolLtr: 'Hysteresis', nameFa: 'لزوم پسماند (اشمیت‌تریگر) در کلید شب', nameEn: 'Hysteresis Against Dusk Chatter', typicalRangeLtr: '±0.3 V hysteresis band', explanationFa: 'افزودن فیدبک مثبت کوچک روی مقایسه‌گر از روشن-خاموش شدن مکرر چراغ هنگام غروب جلوگیری می‌کند.', explanationEn: 'Positive hysteresis stops dusk-triggered lamps from oscillating near the threshold.', pitfallFa: 'نور خود چراغ اگر روی LDR بیفتد بدون پسماند مدار را به فلاشر تبدیل می‌کند!', pitfallEn: 'Optical feedback from the lamp onto the LDR causes rapid cycling without hysteresis.', formulaLtr: '$\\Delta V_{\\text{hyst}} = V_{TH+} - V_{TH-}$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر خروجی مقسم LDR',
      titleEn: 'LDR Divider Voltage Calculator',
      formulaLtr: '$R_{\\text{LDR}} \\approx 15\\,\\text{k}\\Omega \\cdot (10/\\text{Lux})^{0.7}$',
      inputs: [
        { key: 'lux', labelFa: 'شدت نور محیط', labelEn: 'Ambient Light', unitLtr: 'Lux', min: 1, max: 1000, step: 5, defaultValue: 50 },
        { key: 'rf', labelFa: 'مقاومت ثابت مقسم', labelEn: 'Divider R_fixed', unitLtr: 'kΩ', min: 1, max: 100, step: 1, defaultValue: 10 },
      ],
      compute: ({ lux = 50, rf = 10 }) => {
        const rLdrK = 15 * Math.pow(10 / Math.max(1, lux), 0.7);
        const vOut = 5 * (rf / (rLdrK + rf));
        return {
          labelFa: 'مقاومت LDR و ولتاژ خروجی (منبع 5V)',
          labelEn: 'LDR Resistance & Output (5V Supply)',
          valueLtr: `R = ${rLdrK.toFixed(1)} kΩ  ·  V_out = ${vOut.toFixed(2)} V`,
          noteFa: 'با افزایش نور، مقاومت کاهش و ولتاژ روی مقاومت پایین افزایش می‌یابد.',
          noteEn: 'Brighter light lowers R_LDR and raises V_out across the bottom fixed resistor.',
        };
      },
    },
    extraQuiz: [
      {
        questionFa: 'برای بیشترین حساسیت تغییر ولتاژ در آستانه روشنایی هدف، مقدار مقاومت ثابت مقسم باید چقدر انتخاب شود؟',
        questionEn: 'For maximum voltage sensitivity at the target light level, how should R_fixed be chosen?',
        optionsFa: ['برابر با مقاومت LDR در همان نقطه آستانه', '۱۰ برابر کمتر از مقاومت LDR', '۱۰۰ برابر بیشتر از مقاومت LDR', 'صفر اهم'],
        optionsEn: ['Equal to R_LDR at that target illuminance', '10× smaller than R_LDR', '100× larger than R_LDR', 'Zero ohms'],
        correctIndex: 0,
        explanationFa: 'مشتق ولتاژ مقسم نسبت به تغییر نسبی مقاومت دقیقاً در نقطه برابری دو مقاومت بیشینه است.',
        explanationEn: 'Divider sensitivity peaks mathematically right where R_fixed = R_LDR.',
      },
    ],
  },

  'ntc-mf52': {
    lessonId: 'ntc-mf52',
    page2Mode: 'breadboard',
    page2MeterKind: 'dmm',
    page2CircuitTitleFa: 'مدار حسگر دمای ترمیستور NTC 10k و آژیر دمای بالا روی بردبورد',
    page2CircuitTitleEn: 'NTC 10k Thermistor Temperature-Sensing Divider',
    page2CircuitDescFa: 'دمای محیط را بالا ببرید و کاهش نمایی مقاومت ترمیستور، افزایش ولتاژ خروجی و فعال شدن هشدار گرما را روی بردبورد ببینید.',
    page2CircuitDescEn: 'Raise ambient temperature to see the NTC thermistor resistance drop exponentially and shift the divider output across the over-temp alarm.',
    pinout: [
      { pin: '1 / 2', roleFa: 'دو پایه بدون قطبیت — مقاومت کاهنده با دما (NTC)', roleEn: 'Non-polarized Negative Temperature Coefficient leads', colorHex: '#f59e0b' },
    ],
    applicationsFa: ['پایش دمای باتری لیتیومی و هیت‌سینک منابع تغذیه', 'ترموستات دیجیتال و کنترل فن خنک‌کننده BLDC', 'جبران‌سازی دمایی مدارهای آنالوگ و اسیلاتورها'],
    applicationsEn: ['Li-ion battery & power heatsink thermal monitoring', 'Digital thermostats & BLDC cooling fan control', 'Temperature compensation in precision analog circuits'],
    scenarios: [
      { id: 'room', labelFa: 'دمای اتاق (25°C)', labelEn: 'Room (25°C)', tone: 'ok', controls: { ambientTempC: 25, supplyV: 5.0 }, boardXray: 0.7 },
      { id: 'hot', labelFa: 'داغ (70°C)', labelEn: 'Hot (70°C)', tone: 'warn', controls: { ambientTempC: 70, supplyV: 5.0 }, boardXray: 0.8 },
      { id: 'cold', labelFa: 'سرد (0°C)', labelEn: 'Cold (0°C)', tone: 'info', controls: { ambientTempC: 0, supplyV: 5.0 }, boardXray: 0.7 },
    ],
    comparisonColumns: [
      { key: 'rating', labelFa: 'مقاومت ۲۵°C', labelEn: 'R_25' },
      { key: 'vmax', labelFa: 'حداکثر ولتاژ', labelEn: 'Max V' },
      { key: 'imax', labelFa: 'حداکثر جریان', labelEn: 'Max I' },
      { key: 'pkg', labelFa: 'پکیج', labelEn: 'Package' },
    ],
    datasheetParams: [
      { id: 'ntc-beta', symbolLtr: '$B_{25/85}$', nameFa: 'ثابت بتا (B-Value) و معادله نمایی NTC', nameEn: 'Beta Constant (B25/85) Equation', typicalRangeLtr: 'B = 3435 K – 3950 K', explanationFa: 'ثابت B شیب افت مقاومت بر حسب کلوین را تعیین می‌کند؛ هرچه B بزرگ‌تر باشد، حساسیت دمایی بیشتر است.', explanationEn: 'The material constant B sets the exponential sensitivity of resistance to Kelvin temperature.', pitfallFa: 'فراموش کردن تبدیل سانتی‌گراد به کلوین (T + 273.15) در محاسبه فرمول بتا نتیجه را کاملاً خراب می‌کند!', pitfallEn: 'Always convert Celsius to Kelvin (+273.15) before applying the Beta equation.', formulaLtr: '$R(T) = R_{25} \\exp\\!\\left[B\\left(\\frac{1}{T} - \\frac{1}{298.15}\\right)\\right]$' },
      { id: 'ntc-sh', symbolLtr: 'Steinhart-Hart', nameFa: 'دقت بالای مدل اشتاین‌هارت-هارت', nameEn: 'Steinhart–Hart High-Accuracy Fit', typicalRangeLtr: '±0.05 °C over 0–100 °C', explanationFa: 'برای اندازه‌گیری دقیق پزشکی و آزمایشگاهی، رابطه سه‌جمله‌ای اشتاین‌هارت خطای غیرخطی بودن را به زیر ۰.۱ درجه می‌رساند.', explanationEn: 'Three-term cubic log fit achieves ±0.05 °C accuracy across wide temperature spans.', pitfallFa: 'تخمین خطی ساده در بازه ۰ تا ۱۰۰ درجه بیش از ۵ درجه خطا تولید می‌کند.', pitfallEn: 'Linear approximations suffer >5 °C error across 0–100 °C.', formulaLtr: '$\\frac{1}{T} = A + B\\ln R + C(\\ln R)^3$' },
      { id: 'ntc-self', symbolLtr: '$\\delta_{\\text{th}}$', nameFa: 'خطای خودگرمایش (Self-Heating Error)', nameEn: 'Self-Heating Dissipation Factor', typicalRangeLtr: '2 – 5 mW/°C', explanationFa: 'جریان اندازه‌گیری خود باعث گرم شدن مهره NTC و قرائت دمای کاذب بالاتر می‌شود.', explanationEn: 'Measurement excitation power warms the bead slightly above true ambient.', pitfallFa: 'تغذیه NTC با مقاومت مقسم کوچک (مثلاً ۱۰۰ اهم) باعث خودگرمایش چند درجه‌ای می‌شود؛ همیشه از ۱۰ کیلواهم استفاده کنید.', pitfallEn: 'Keep excitation power under 0.5 mW using a 10 kΩ divider.', formulaLtr: '$\\Delta T_{\\text{err}} = \\frac{P_{\\text{NTC}}}{\\delta_{\\text{th}}}$' },
      { id: 'ntc-rt', symbolLtr: '$\\alpha_T$', nameFa: 'ضریب دمایی منفی قوی (حدود -۴٪ بر درجه)', nameEn: 'Strong Negative Tempco (~ -4%/°C)', typicalRangeLtr: '-3.5% to -5.0% / °C', explanationFa: 'حساسیت NTC حدود ۱۰ برابر بیشتر از سنسور پلاتینیوم PT100 است و سیگنال بزرگی به ADC می‌دهد.', explanationEn: 'NTC sensitivity is ~10× higher than platinum RTDs, giving large ADC voltage swings.', pitfallFa: 'از ۲ تا ۵ درصد تلورانس در R25 می‌تواند در مدار بدون کالیبراسیون ۱ درجه خطا ایجاد کند.', pitfallEn: 'Choose 1% R25 and 1% B-value parts for calibration-free accuracy.', formulaLtr: '$\\alpha_T = -\\frac{B}{T^2} \\approx -4.4\\%/^\\circ\\text{C}$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر مقاومت NTC 10k (B = 3950 K)',
      titleEn: 'NTC 10k Resistance Calculator (B = 3950 K)',
      formulaLtr: '$R(T) = 10\\,\\text{k}\\Omega \\cdot e^{3950(1/T - 1/298.15)}$',
      inputs: [{ key: 'tc', labelFa: 'دما', labelEn: 'Temperature', unitLtr: '°C', min: -10, max: 110, step: 1, defaultValue: 50 }],
      compute: ({ tc = 50 }) => {
        const tk = tc + 273.15;
        const rK = 10 * Math.exp(3950 * (1 / tk - 1 / 298.15));
        const vDiv = 5 * (10 / (rK + 10));
        return {
          labelFa: 'مقاومت NTC و خروجی مقسم ۱۰k (روی 5V)',
          labelEn: 'NTC Resistance & 10k Divider Out (5V)',
          valueLtr: `R = ${rK.toFixed(2)} kΩ  ·  V_out = ${vDiv.toFixed(2)} V`,
          noteFa: 'با هر ۲۵ درجه افزایش دما، مقاومت NTC تقریباً یک‌سوم می‌شود.',
          noteEn: 'Roughly every +25 °C cuts NTC resistance to one-third.',
        };
      },
    },
    extraQuiz: [
      {
        questionFa: 'چرا در مدار اندازه‌گیری NTC 10k معمولاً مقاومت سری مقسم را ۱۰ کیلواهم انتخاب می‌کنند و نه ۲۰۰ اهم؟',
        questionEn: 'Why is a 10 kΩ divider resistor preferred over 200 Ω for an NTC 10k sensor?',
        optionsFa: ['برای جلوگیری از خودگرمایش ترمیستور و بیشینه کردن حساسیت در دمای اتاق', 'چون ۲۰۰ اهم در ۵ ولت کار نمی‌کند', 'چون NTC به جریان ۱ آمپر نیاز دارد', 'برای کاهش ولتاژ به صفر'],
        optionsEn: ['Prevents self-heating error and maximizes sensitivity near 25 °C', '200 Ω fails at 5 V', 'NTC needs 1 A', 'Forces output to 0 V'],
        correctIndex: 0,
        explanationFa: 'مقاومت ۱۰ کیلواهم جریان را زیر ۰.۵ میلی‌آمپر نگه داشته (صفر خودگرمایش) و در دمای ۲۵ درجه دقیقاً نیمه ولتاژ تغذیه را می‌دهد.',
        explanationEn: '10 kΩ keeps excitation power tiny (avoiding self-heating) and centers the divider at 25 °C.',
      },
    ],
  },

  'reg-lm7805': {
    lessonId: 'reg-lm7805',
    page2Mode: 'breadboard',
    page2MeterKind: 'dmm',
    page2CircuitTitleFa: 'مدار منبع تغذیه رگوله ۵ ولت خطی با خازن‌های ورودی/خروجی روی بردبورد',
    page2CircuitTitleEn: 'Linear 5 V Regulated Power Supply Circuit',
    page2CircuitDescFa: 'ولتاژ ورودی و جریان بار را تغییر دهید؛ خروج از ناحیه Dropout، تثبیت دقیق ۵.۰۰ ولت و تلفات حرارتی (V_in - V_out) × I را زنده ببینید.',
    page2CircuitDescEn: 'Vary V_in and load current to observe dropout below ~7 V, rock-solid 5.00 V regulation above 7 V, and linear heat dissipation.',
    pinout: [
      { pin: '1 (IN)', roleFa: 'ورودی رگوله‌نشده (حداقل ۲ ولت بالاتر از خروجی)', roleEn: 'Unregulated input (at least V_out + 2 V)', colorHex: '#ef4444' },
      { pin: '2 (GND / ADJ)', roleFa: 'زمین مرجع (در LM317 پایه تنظیم ADJ است)', roleEn: 'Ground reference (or ADJ pin on LM317T)', colorHex: '#38bdf8' },
      { pin: '3 (OUT)', roleFa: 'خروجی پایدار ۵ ولت (یا ۱۲ ولت / قابل تنظیم)', roleEn: 'Regulated stable DC output rail', colorHex: '#22c55e' },
    ],
    applicationsFa: ['تأمین ریل ۵ ولت کم‌نویز برای منطق 74HC و میکروکنترلر', 'تغذیه دوگانه آنالوگ و صوتی بدون ریپل سوییچینگ', 'منبع متغیر آزمایشگاهی با LM317T و مرجع دقیق TL431'],
    applicationsEn: ['Low-noise 5 V rails for 74HC logic & MCUs', 'Ripple-free analog & audio power supplies', 'Adjustable bench rails with LM317T & TL431'],
    scenarios: [
      { id: 'reg', labelFa: 'تثبیت دقیق (9V / 200mA)', labelEn: 'Regulated (9V / 200mA)', tone: 'ok', controls: { vinV: 9, loadMa: 200 }, boardXray: 0.7 },
      { id: 'drop', labelFa: 'افت Dropout (5.8V)', labelEn: 'Dropout (5.8V)', tone: 'info', controls: { vinV: 5.8, loadMa: 200 }, boardXray: 0.7 },
      { id: 'hot', labelFa: 'داغ شدن خطی (18V / 600mA)', labelEn: 'Linear Heat (18V)', tone: 'danger', controls: { vinV: 18, loadMa: 600 }, boardXray: 0.85 },
    ],
    comparisonColumns: [
      { key: 'vout', labelFa: 'ولتاژ خروجی', labelEn: 'V_out' },
      { key: 'vinMax', labelFa: 'حداکثر V_in', labelEn: 'Max V_in' },
      { key: 'imax', labelFa: 'حداکثر جریان', labelEn: 'Max I' },
      { key: 'pkg', labelFa: 'پکیج', labelEn: 'Package' },
    ],
    datasheetParams: [
      { id: 'reg-drop', symbolLtr: '$V_{\\text{dropout}}$', nameFa: 'حداقل افت ولتاژ (Dropout Headroom)', nameEn: 'Minimum Dropout Voltage', typicalRangeLtr: '2.0 V (7805) · 0.3 V (LDO)', explanationFa: 'رگولاتور خطی معمولی برای تثبیت دقیق ۵ ولت حداقل به ۷ ولت در ورودی نیاز دارد.', explanationEn: 'Classic 78xx regulators require V_in ≥ V_out + 2 V to stay in regulation.', pitfallFa: 'تغذیه LM7805 با باتری ۶ ولتی یا آداپتور ۵ ولت خروجی را روی ۳.۸ تا ۴.۲ ولت رگوله‌نشده می‌اندازد!', pitfallEn: 'Feeding 6 V into an LM7805 drops output out of regulation; use an LDO when headroom is tight.', formulaLtr: '$V_{\\text{in,min}} = V_{\\text{out}} + V_{\\text{dropout}}$' },
      { id: 'reg-heat', symbolLtr: '$P_{\\text{diss}}$', nameFa: 'تلفات حرارتی و بازده رگولاتور خطی', nameEn: 'Linear Power Dissipation & Efficiency', typicalRangeLtr: 'η ≈ V_out / V_in', explanationFa: 'کل اختلاف ولتاژ ورودی و خروجی مستقیماً به گرما تبدیل می‌شود؛ بنابراین در ولتاژ ورودی بالا بازده پایین و گرما بسیار زیاد است.', explanationEn: 'Excess voltage is burned off directly as heat; efficiency roughly equals V_out / V_in.', pitfallFa: 'تبدیل ۲۴ ولت به ۵ ولت در جریان ۵۰۰ میلی‌آمپر ۹.۵ وات گرما می‌سازد و بدون هیت‌سینک بزرگ فوری وارد قطع حرارتی می‌شود.', pitfallEn: 'Stepping 24 V down to 5 V at 0.5 A wastes 9.5 W as heat; use a Buck SMPS for big step-downs.', formulaLtr: '$P_{\\text{diss}} = (V_{\\text{in}} - V_{\\text{out}}) \\cdot I_{\\text{load}}, \\quad \\eta \\approx \\frac{V_{\\text{out}}}{V_{\\text{in}}}$' },
      { id: 'reg-psrr', symbolLtr: 'PSRR', nameFa: 'نسبت حذف ریپل تغذیه (Ripple Rejection)', nameEn: 'Power Supply Rejection Ratio (PSRR)', typicalRangeLtr: '62 – 78 dB @ 120 Hz', explanationFa: 'نشان می‌دهد رگولاتور چه میزان از ریپل ۱۰۰ هرتزی پل دیودی را در خروجی سرکوب می‌کند (۶۰ dB یعنی کاهش ۱۰۰۰ برابری!).', explanationEn: 'Quantifies how strongly input rectifier ripple is attenuated at the output (60 dB = 1000× reduction).', pitfallFa: 'اگر دره ریپل ورودی حتی لحظه‌ای زیر ۷ ولت بیفتد، ریپل مستقیم به خروجی ۵ ولت نفوذ می‌کند.', pitfallEn: 'If input ripple valleys dip below 7 V, ripple punches straight through to the 5 V rail.', formulaLtr: '$\\text{PSRR}_{\\text{dB}} = 20 \\log_{10}\\!\\left(\\frac{\\Delta V_{\\text{in}}}{\\Delta V_{\\text{out}}}\\right)$' },
      { id: 'reg-317', symbolLtr: 'LM317 / TL431', nameFa: 'برنامه‌ریزی ولتاژ با مقسم مقاومت', nameEn: 'Programmable Output (LM317 / TL431)', typicalRangeLtr: 'V_ref = 1.25 V (317) · 2.495 V (TL431)', explanationFa: 'رگولاتور قابل تنظیم با دو مقاومت R1 و R2 هر ولتاژ دلخواهی را دقیق تولید می‌کند.', explanationEn: 'Adjustable references regulate any voltage above V_ref using two feedback resistors.', pitfallFa: 'نبود خازن‌های ۰.۳۳µF در ورودی و ۰.۱µF در خروجی می‌تواند باعث نوسان فرکانس بالای رگولاتور شود.', pitfallEn: 'Always mount input/output bypass capacitors close to the regulator pins to prevent oscillation.', formulaLtr: '$V_{\\text{out}} = V_{\\text{ref}} \\left(1 + \\frac{R_2}{R_1}\\right)$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر گرما و بازده LM7805',
      titleEn: 'LM7805 Thermal Loss & Efficiency Calculator',
      formulaLtr: '$P = (V_{\\text{in}} - 5) I, \\quad \\eta = \\frac{5}{V_{\\text{in}}}$',
      inputs: [
        { key: 'vin', labelFa: 'ولتاژ ورودی', labelEn: 'Input Voltage', unitLtr: 'V', min: 7, max: 24, step: 0.5, defaultValue: 12 },
        { key: 'ima', labelFa: 'جریان بار', labelEn: 'Load Current', unitLtr: 'mA', min: 20, max: 1000, step: 20, defaultValue: 300 },
      ],
      compute: ({ vin = 12, ima = 300 }) => {
        const p = (vin - 5) * (ima * 1e-3);
        const eff = (5 / vin) * 100;
        return {
          labelFa: 'تلفات گرمایی و بازده انرژی',
          labelEn: 'Heat Loss & Efficiency',
          valueLtr: `P = ${p.toFixed(2)} W  ·  η = ${eff.toFixed(1)}%`,
          noteFa: p > 1.2 ? 'نیاز قطعی به هیت‌سینک آلومینیومی روی TO-220!' : 'بدون هیت‌سینک در محدوده ایمن است.',
          noteEn: p > 1.2 ? 'Aluminum heatsink mandatory on the TO-220 tab!' : 'Safe for bare TO-220 operation.',
        };
      },
    },
    extraQuiz: [
      {
        questionFa: 'اگر LM7805 از منبع ۱۲ ولت تغذیه شود و ۵۰۰ میلی‌آمپر جریان به بار بدهد، چقدر توان به صورت گرما در رگولاتور تلف می‌شود؟',
        questionEn: 'How much heat does an LM7805 dissipate when dropping 12 V to 5 V at 500 mA?',
        optionsFa: ['۲.۵ وات', '۳.۵ وات', '۶ وات', '۰.۵ وات'],
        optionsEn: ['2.5 W', '3.5 W', '6.0 W', '0.5 W'],
        correctIndex: 1,
        explanationFa: 'تلفات خطی برابر (12 − 5) × 0.5 A = 3.5 W است که بدون هیت‌سینک فوری وارد قطع حرارتی می‌شود.',
        explanationEn: 'Linear dissipation is (12 V − 5 V) × 0.5 A = 3.5 W.',
      },
    ],
  },

  'battery-9v': {
    lessonId: 'battery-9v',
    page2Mode: 'breadboard',
    page2MeterKind: 'dmm',
    page2CircuitTitleFa: 'مدار آزمون مقاومت داخلی و افت ولتاژ تحت بار باتری کتابی ۹ ولت',
    page2CircuitTitleEn: '9 V Battery Internal Resistance & Load Sag Test',
    page2CircuitDescFa: 'مقاومت بار و درصد شارژ باتری را تغییر دهید تا ببینید چگونه مقاومت داخلی ۶ سلول سری باعث افت ولتاژ ترمینال در بارهای سنگین می‌شود.',
    page2CircuitDescEn: 'Sweep load resistance and state-of-charge to observe internal cell resistance causing terminal voltage sag under heavy current.',
    pinout: [
      { pin: '+ (Small Snap)', roleFa: 'قطب مثبت ۹ ولت (کلید کوچک شش‌ضلعی)', roleEn: 'Positive +9 V terminal (smaller circular snap)', colorHex: '#ef4444' },
      { pin: '− (Large Snap)', roleFa: 'قطب منفی GND (پد بزرگ شش‌ضلعی)', roleEn: 'Negative GND terminal (larger flared hex snap)', colorHex: '#38bdf8' },
    ],
    applicationsFa: ['تغذیه قابل‌حمل مولتی‌مترها و مدارهای کم‌مصرف صوتی', 'تست میدانی بردبورد بدون آداپتور برقی', 'تغذیه ورودی رگولاتور LM7805 برای مدارهای ۵۰ میلی‌آمپری'],
    applicationsEn: ['Portable multimeters & low-current audio pedals', 'Untethered breadboard prototyping', 'Input source for low-current LM7805 circuits'],
    scenarios: [
      { id: 'fresh', labelFa: 'باتری نو · بار سبک', labelEn: 'Fresh · Light Load', tone: 'ok', controls: { loadOhms: 200, socPct: 100 }, boardXray: 0.7 },
      { id: 'heavy', labelFa: 'بار سنگین (افت ولتاژ)', labelEn: 'Heavy Load Sag', tone: 'warn', controls: { loadOhms: 25, socPct: 80 }, boardXray: 0.8 },
      { id: 'depleted', labelFa: 'باتری نیمه‌خالی (20%)', labelEn: 'Low SoC (20%)', tone: 'danger', controls: { loadOhms: 50, socPct: 20 }, boardXray: 0.85 },
    ],
    comparisonColumns: [
      { key: 'rating', labelFa: 'ولتاژ نامی', labelEn: 'Nominal V' },
      { key: 'vmax', labelFa: 'حداکثر V', labelEn: 'Max V' },
      { key: 'imax', labelFa: 'جریان ایمن', labelEn: 'Safe I' },
      { key: 'pkg', labelFa: 'پکیج', labelEn: 'Package' },
    ],
    datasheetParams: [
      { id: 'bat-rint', symbolLtr: '$R_{\\text{int}}$', nameFa: 'مقاومت داخلی سلول‌های سری', nameEn: 'Internal Series Resistance (6×1.5V)', typicalRangeLtr: '1.5 Ω (Fresh) – 12 Ω (Depleted)', explanationFa: 'باتری ۹ ولت از ۶ سلول کوچک ۱.۵ ولتی سری تشکیل شده که مقاومت داخلی بالایی دارند و هنگام کشیدن جریان بالا، ولتاژ ترمینال را می‌اندازند.', explanationEn: 'Six miniature 1.5 V cells in series yield high internal resistance that sags terminal voltage under load.', pitfallFa: 'تغذیه موتور DC یا ماژول Wi-Fi با باتری ۹ ولت کتابی باعث افت شدید ولتاژ و ریست شدن فوری میکروکنترلر می‌شود.', pitfallEn: '9 V batteries sag severely on motors or ESP32 Wi-Fi bursts — use Li-ion or AA packs instead.', formulaLtr: '$V_{\\text{term}} = V_{\\text{OC}} - I_{\\text{load}} \\cdot R_{\\text{int}}$' },
      { id: 'bat-mah', symbolLtr: 'mAh', nameFa: 'ظرفیت انرژی و تخمین زمان کارکرد', nameEn: 'Capacity & Runtime Estimation', typicalRangeLtr: '500 – 600 mAh (Alkaline)', explanationFa: 'حاصل‌ضرب جریان در زمان کارکرد؛ هرچه جریان تخلیه بیشتر باشد، ظرفیت مؤثر باتری به دلیل تلفات داخلی کمتر می‌شود.', explanationEn: 'Nominal charge capacity; higher discharge currents reduce effective usable mAh.', pitfallFa: 'اتصال‌کوتاه دو سر باتری در جیب (با کلید یا سکه) دمای آن را به‌سرعت بالا برده و خطر نشتی ایجاد می‌کند.', pitfallEn: 'Shorting terminals externally overheats cells rapidly.', formulaLtr: '$t_{\\text{hours}} \\approx \\frac{\\text{Capacity}_{\\text{mAh}}}{I_{\\text{load,mA}}}$' },
      { id: 'bat-soc', symbolLtr: 'SoC', nameFa: 'منحنی تخلیه و ولتاژ قطع', nameEn: 'Discharge Curve & Cutoff Voltage', typicalRangeLtr: '9.5 V (Full) → 6.0 V (Empty)', explanationFa: 'ولتاژ باتری آلکالاین به‌تدریج از ۹.۵ ولت تا ۶ ولت افت می‌کند؛ به همین دلیل مدارهای حساس نیاز به رگولاتور دارند.', explanationEn: 'Alkaline terminal voltage slopes smoothly from 9.5 V down to ~6.0 V over discharge.', pitfallFa: 'خواندن ۹ ولت بی‌بار با مولتی‌متر به معنای سالم بودن باتری نیست؛ باید زیر بار تست شود.', pitfallEn: 'Open-circuit voltage can read 8.5 V even on a weak battery that collapses under load.', formulaLtr: '$P_{\\text{int}} = I_{\\text{load}}^2 \\cdot R_{\\text{int}}$' },
      { id: 'bat-mpt', symbolLtr: '$P_{\\max}$', nameFa: 'قضیه انتقال توان بیشینه و بازده', nameEn: 'Max Power Transfer vs Efficiency', typicalRangeLtr: 'R_load >> R_int for high η', explanationFa: 'در حالی که توان حداکثر در R_load = R_int رخ می‌دهد، بازده آن فقط ۵۰٪ است؛ منبع تغذیه باید همیشه R_load ≫ R_int داشته باشد.', explanationEn: 'Efficiency is only 50% when R_load = R_int; power sources should operate with R_load >> R_int.', pitfallFa: 'بار سنگین نیمی از انرژی باتری را درون خود باتری به گرما تبدیل می‌کند.', pitfallEn: 'Heavy loads waste a huge fraction of stored chemical energy as internal heat.', formulaLtr: '$\\eta = \\frac{R_{\\text{load}}}{R_{\\text{load}} + R_{\\text{int}}}$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر افت ولتاژ و عمر باتری ۹ ولت',
      titleEn: '9 V Battery Sag & Runtime Calculator',
      formulaLtr: '$V_t = 9.0 - I R_{\\text{int}}, \\quad t = 550 / I_{\\text{mA}}$',
      inputs: [{ key: 'ima', labelFa: 'جریان مصرفی مدار', labelEn: 'Circuit Current', unitLtr: 'mA', min: 5, max: 400, step: 5, defaultValue: 50 }],
      compute: ({ ima = 50 }) => {
        const vt = 9.0 - (ima * 1e-3) * 2.5;
        const hrs = 550 / Math.max(1, ima);
        return {
          labelFa: 'ولتاژ زیر بار و عمر تخمینی (550 mAh)',
          labelEn: 'Loaded Terminal V & Runtime',
          valueLtr: `V_t = ${vt.toFixed(2)} V  ·  ${hrs.toFixed(1)} h`,
          noteFa: ima <= 100 ? 'مناسب برای باتری کتابی ۹ ولت.' : 'جریان زیاد — باتری ۹ ولت سریع خالی و دچار افت ولتاژ می‌شود.',
          noteEn: ima <= 100 ? 'Well suited for a 9 V alkaline battery.' : 'High draw — prefer AA or Li-ion cells.',
        };
      },
    },
    extraQuiz: [
      {
        questionFa: 'چرا باتری کتابی ۹ ولت برای راه‌اندازی موتورهای DC پرجریان انتخاب ضعیفی است؟',
        questionEn: 'Why is a 9 V rectangular battery poorly suited to power high-current DC motors?',
        optionsFa: ['چون ولتاژ آن AC است', 'چون مقاومت داخلی بالای ۶ سلول کوچک آن باعث افت شدید ولتاژ ترمینال زیر بار می‌شود', 'چون قطبیت ندارد', 'چون فقط در دمای زیر صفر کار می‌کند'],
        optionsEn: ['It outputs AC', 'Its 6 tiny series cells have high internal resistance causing severe voltage sag', 'It has no polarity', 'Only works below 0 °C'],
        correctIndex: 1,
        explanationFa: 'افت ولتاژ I × R_int در جریان‌های چندصد میلی‌آمپری چند ولت از خروجی باتری را می‌بلعد.',
        explanationEn: 'High internal resistance drops several volts internally during heavy motor draw.',
      },
    ],
  },

  'switches-spdt-dip': {
    lessonId: 'switches-spdt-dip',
    page2Mode: 'breadboard',
    page2MeterKind: 'dmm',
    page2CircuitTitleFa: 'مدار انتخاب‌گر دوحالته SPDT و دیپ‌سوئیچ ۴بیتی آدرس‌دهی روی بردبورد',
    page2CircuitTitleEn: 'SPDT Selector & 4-Bit DIP Binary Address Circuit',
    page2CircuitDescFa: 'ترکیب ۴بیتی دیپ‌سوئیچ (۰ تا ۱۵) و کلید کشویی SPDT را تغییر دهید تا مقدار باینری و مسیر جریان روی بردبورد را زنده ببینید.',
    page2CircuitDescEn: 'Toggle the 4-bit DIP nibble (0–15) and SPDT slide switch to configure binary addresses and route signals cleanly.',
    pinout: [
      { pin: 'COM / 1 / 2', roleFa: 'کلید SPDT: پایه مشترک بین دو مسیر مجزا جابه‌جا می‌شود', roleEn: 'SPDT: common wiper switches between throw 1 and 2', colorHex: '#f59e0b' },
      { pin: '1A–4A / 1B–4B', roleFa: 'دیپ‌سوئیچ ۴تایی: ۴ کلید مستقل کنار هم برای تنظیم باینری', roleEn: '4-way DIP: 4 independent switches for binary config', colorHex: '#38bdf8' },
    ],
    applicationsFa: ['تنظیم آدرس سخت‌افزاری I2C و مد کاری دستگاه', 'وارد کردن عدد ۴بیتی مستقیم به رمزگشا و مالتی‌پلکسر', 'انتخاب منبع تغذیه یا مسیر سیگنال با کلید SPDT'],
    applicationsEn: ['Hardware I2C address & operating-mode selection', '4-bit manual binary input to decoders & MUXes', 'Dual-path signal or supply rail selection via SPDT'],
    scenarios: [
      { id: 'n5', labelFa: 'کد باینری 0101 (5)', labelEn: 'Binary 0101 (5)', tone: 'ok', controls: { dipNibble: 5, spdtPos: false, supplyV: 5.0 }, boardXray: 0.65 },
      { id: 'n15', labelFa: 'همه روشن 1111 (15)', labelEn: 'All ON 1111 (15)', tone: 'info', controls: { dipNibble: 15, spdtPos: true, supplyV: 5.0 }, boardXray: 0.7 },
    ],
    comparisonColumns: [
      { key: 'rating', labelFa: 'پیکربندی', labelEn: 'Config' },
      { key: 'vmax', labelFa: 'حداکثر ولتاژ', labelEn: 'Max V' },
      { key: 'imax', labelFa: 'جریان کنتاکت', labelEn: 'Contact I' },
      { key: 'pkg', labelFa: 'پکیج', labelEn: 'Package' },
    ],
    datasheetParams: [
      { id: 'dip-sip', symbolLtr: 'SIP-9 Pull-Up', nameFa: 'جفت استاندارد دیپ‌سوئیچ با آرایه مقاومت SIP-9', nameEn: 'Pairing DIP Switches with SIP-9 Resistor Arrays', typicalRangeLtr: '8×10 kΩ common-bus array', explanationFa: 'در PCBهای حرفه‌ای، یک آرایه مقاومت Pull-Up کنار دیپ‌سوئیچ از شناور شدن تک‌تک بیت‌ها جلوگیری می‌کند.', explanationEn: 'A single SIP-9 pull-up array cleanly terminates all DIP switch lines without 8 loose resistors.', pitfallFa: 'نبود مقاومت Pull-Up/Down روی بیت‌های خاموش دیپ‌سوئیچ ورودی آی‌سی را شناور می‌کند.', pitfallEn: 'Open DIP switches leave downstream CMOS inputs floating unless pulled up/down.', formulaLtr: '$\\text{States} = 2^N \\;(\\text{4-bit DIP} = 16\\text{ states})$' },
      { id: 'dip-bbm', symbolLtr: 'BBM / MBB', nameFa: 'قطع پیش از وصل (Break-Before-Make)', nameEn: 'Break-Before-Make Contact Action', typicalRangeLtr: 'Standard on SPDT slide', explanationFa: 'کلید SPDT استاندارد ابتدا اتصال مسیر قبلی را قطع و سپس مسیر جدید را وصل می‌کند تا دو منبع به هم اتصال‌کوتاه نشوند.', explanationEn: 'Breaks the prior contact before closing the next, preventing temporary source shorts.', pitfallFa: 'در تغییر منبع با SPDT یک خازن کوچک برای جلوگیری از قطع لحظه‌ای برق در لحظه جابه‌جایی لازم است.', pitfallEn: 'Add a small hold-up capacitor if switching power rails with a BBM SPDT.', formulaLtr: '$t_{\\text{transfer}} \\approx 1\\text{–}3\\,\\text{ms}$' },
      { id: 'dip-gold', symbolLtr: 'Au Plating', nameFa: 'آبکاری طلای کنتاکت در سیگنال‌های کم‌جریان', nameEn: 'Gold Contact Plating for Dry Circuits', typicalRangeLtr: 'R_contact < 50 mΩ', explanationFa: 'در جریان‌های میکروآمپری دیجیتال، کنتاکت طلایی اکسید نمی‌شود و تماس پایدار می‌ماند.', explanationEn: 'Gold-plated contacts prevent oxidation in low-current dry digital circuits.', pitfallFa: 'سوییچ کردن جریان‌های بالا روی کنتاکت طلایی، لایه نازک طلا را می‌سوزاند.', pitfallEn: 'Switching high currents erodes thin gold plating.', formulaLtr: '$I_{\\text{switch,max}} \\approx 25\\text{–}100\\,\\text{mA}$' },
      { id: 'dip-pitch', symbolLtr: '2.54 mm', nameFa: 'گام استاندارد بردبورد و DIP', nameEn: '2.54 mm Breadboard Pitch', typicalRangeLtr: '7.62 mm row span', explanationFa: 'دیپ‌سوئیچ دقیقاً روی شکاف میانی بردبورد می‌نشیند و دو طرف آن کاملاً ایزوله است.', explanationEn: 'Straddles the center breadboard trench cleanly just like a standard DIP IC.', pitfallFa: 'نصب هر دو ردیف پایه در یک سمت شکاف باعث اتصال‌کوتاه دائمی تمام کلیدها می‌شود.', pitfallEn: 'Never plug both sides of a DIP switch into the same connected vertical strip.', formulaLtr: '$V_{\\text{bit}} \\in \\{0\\,\\text{V},\\; V_{CC}\\}$' },
    ],
    calculator: {
      titleFa: 'مبدل باینری به ده‌دهی دیپ‌سوئیچ ۴بیتی',
      titleEn: '4-Bit DIP Binary Decoder',
      formulaLtr: '$D = 8 b_3 + 4 b_2 + 2 b_1 + b_0$',
      inputs: [{ key: 'val', labelFa: 'عدد تنظیمی (۰ تا ۱۵)', labelEn: 'Decimal Value', unitLtr: 'dec', min: 0, max: 15, step: 1, defaultValue: 10 }],
      compute: ({ val = 10 }) => {
        const v = Math.max(0, Math.min(15, Math.round(val)));
        return {
          labelFa: 'الگوی ۴ کلید دیپ‌سوئیچ (B3..B0) و هگز',
          labelEn: '4-Bit DIP Pattern & Hex',
          valueLtr: `${v.toString(2).padStart(4, '0')}₂  ·  0x${v.toString(16).toUpperCase()}`,
          noteFa: 'بیت ۱ یعنی کلید در وضعیت ON و بیت ۰ یعنی OFF.',
          noteEn: '1 = switch ON (closed), 0 = switch OFF (open).',
        };
      },
    },
    extraQuiz: [
      {
        questionFa: 'منظور از عملکرد Break-Before-Make در کلیدهای کشویی SPDT چیست؟',
        questionEn: 'What does Break-Before-Make mean on an SPDT slide switch?',
        optionsFa: ['ابتدا مسیر قبلی کاملاً قطع شده و سپس مسیر جدید وصل می‌شود تا اتصال‌کوتاه رخ ندهد', 'هر دو مسیر همزمان وصل می‌شوند', 'کلید فقط یک‌بار کار می‌کند', 'فقط در ولتاژ AC کار می‌کند'],
        optionsEn: ['Disconnects the first throw before connecting the second to prevent shorts', 'Shorts both throws together', 'One-time fuse action', 'AC only'],
        correctIndex: 0,
        explanationFa: 'قطع پیش از وصل مانع از اتصال لحظه‌ای دو منبع یا دو خط سیگنال به یکدیگر می‌شود.',
        explanationEn: 'Opening the old path before closing the new prevents momentary rail shorts.',
      },
    ],
  },

  'motor-dc': {
    lessonId: 'motor-dc',
    page2Mode: 'breadboard',
    page2MeterKind: 'dmm',
    page2CircuitTitleFa: 'مدار درایور موتور با دیود هرزگرد و کنترل سرعت/گشتاور روی بردبورد',
    page2CircuitTitleEn: 'Motor Driver Circuit with Live Speed & Load Telemetry',
    page2CircuitDescFa: 'ولتاژ (از جمله قطبیت منفی برای چرخش معکوس) و بار مکانیکی را تغییر دهید؛ سرعت چرخش واقعی، ضدنیروی محرکه (Back-EMF) و جهش جریان در حالت قفل (Stall) را ببینید.',
    page2CircuitDescEn: 'Vary supply polarity/voltage and mechanical load to observe live shaft rotation speed, back-EMF, and stall current rise.',
    pinout: [
      { pin: '+ / − (DC/BLDC)', roleFa: 'تغذیه دوطرفه در DC (معکوس‌سازی جهت)؛ قطبی در فن BLDC 12V', roleEn: 'Reversible polarity on DC/TT; polarized on 12V BLDC fan', colorHex: '#ef4444' },
      { pin: 'COM, IN1–IN4', roleFa: 'پنج پایه ۴فاز استپر 28BYJ-48 برای حرکت زاویه‌ای پله‌به‌پله', roleEn: '5-pin 4-phase coils on 28BYJ-48 stepper motor', colorHex: '#38bdf8' },
    ],
    applicationsFa: ['موتور سریع FA-130 برای پروانه و پمپ‌های کوچک', 'موتور گیربکس زرد TT (1:48) برای چرخ ربات با گشتاور بالا', 'استپر 28BYJ-48 برای زاویه‌دهی دقیق CNC و دریچه', 'فن براشلس 12V BLDC و درایور پل-H (L293D) برای خنک‌کاری و کنترل دوجهته'],
    applicationsEn: ['High-RPM FA-130 brushed DC miniature drives', 'High-torque 1:48 TT gearbox wheels for robotics', 'Precision step-angle positioning via 28BYJ-48 stepper', '12 V BLDC cooling fans & L293D dual H-bridge control'],
    scenarios: [
      { id: 'cruise', labelFa: 'دور عادی (6V)', labelEn: 'Normal Cruise (6V)', tone: 'ok', controls: { voltageV: 6, mechLoadPct: 20 }, boardXray: 0.6 },
      { id: 'slow', labelFa: 'دور آهسته (2V)', labelEn: 'Slow Crawl (2V)', tone: 'info', controls: { voltageV: 2, mechLoadPct: 10 }, boardXray: 0.6 },
      { id: 'stall', labelFa: 'بار سنگین / قفل (90%)', labelEn: 'Heavy Stall Load', tone: 'danger', controls: { voltageV: 9, mechLoadPct: 90 }, boardXray: 0.85 },
    ],
    comparisonColumns: [
      { key: 'vnom', labelFa: 'ولتاژ نامی', labelEn: 'Rated V' },
      { key: 'imax', labelFa: 'جریان حداکثر', labelEn: 'Max I' },
      { key: 'power', labelFa: 'توان', labelEn: 'Power' },
      { key: 'pkg', labelFa: 'پکیج', labelEn: 'Package' },
    ],
    datasheetParams: [
      { id: 'mot-bemf', symbolLtr: '$E_{\\text{back}} = K_e \\omega$', nameFa: 'ضدنیروی محرکه (Back-EMF) و خودتنظیمی جریان', nameEn: 'Back-EMF & Natural Current Limiting', typicalRangeLtr: 'Proportional to RPM', explanationFa: 'چرخش سیم‌پیچ در میدان مغناطیسی ولتاژی مخالف تغذیه تولید می‌کند که جریان بی‌باری موتور را پایین نگه می‌دارد.', explanationEn: 'Spinning windings generate opposing back-EMF that drops no-load current dramatically.', pitfallFa: 'اگر شفت موتور قفل شود (Stall)، Back-EMF صفر شده و جریان به چندین برابر (V / R_a) جهش یافته و سیم‌پیچ یا درایور را می‌سوزاند!', pitfallEn: 'A stalled rotor drops back-EMF to 0 V, spiking current to V/R_armature and overheating windings.', formulaLtr: '$I_a = \\frac{V - K_e \\omega}{R_a}, \\quad \\tau = K_t \\cdot I_a$' },
      { id: 'mot-gear', symbolLtr: 'Gear $N:1$', nameFa: 'نسبت گیربکس کاهنده (گشتاور در برابر سرعت)', nameEn: 'Gearbox Reduction (Torque vs Speed)', typicalRangeLtr: 'TT 1:48 (~200 RPM) vs FA-130 (12,000 RPM)', explanationFa: 'گیربکس سرعت را N برابر کاهش ولی گشتاور خروجی را تقریباً N برابر افزایش می‌دهد تا ربات روی زمین حرکت کند.', explanationEn: 'Gear reduction trades high free RPM for high wheel torque in robotics.', pitfallFa: 'چرخاندن اجباری شفت موتور گیربکس با دست ممکن است دنده‌های پلاستیکی را بشکند.', pitfallEn: 'Forcing a high-ratio gearbox shaft externally can strip nylon gear teeth.', formulaLtr: '$\\omega_{\\text{out}} = \\frac{\\omega_{\\text{motor}}}{N}, \\quad \\tau_{\\text{out}} = \\eta \\cdot N \\cdot \\tau_{\\text{motor}}$' },
      { id: 'mot-step', symbolLtr: '$\\Delta\\theta_{\\text{step}}$', nameFa: 'گام زاویه‌ای دقیق در استپر 28BYJ-48', nameEn: 'Discrete Step Angle in 28BYJ-48 Stepper', typicalRangeLtr: '2048 steps/rev (Full) · 4096 (Half)', explanationFa: 'تحریک ترتیبی ۴ فاز (IN1→IN2→IN3→IN4) روتور را گام‌به‌گام بدون نیاز به انکودر دقیق جابه‌جا می‌کند.', explanationEn: 'Sequencing 4 coil phases advances the shaft by exact repeatable angles with open-loop precision.', pitfallFa: 'تغذیه مستقیم ۴ سیم‌پیچ از پین‌های آردوینو مجاز نیست؛ از آرایه ULN2003 یا پل-H مثل L293D استفاده کنید.', pitfallEn: 'Never drive stepper coils directly from MCU pins — use a ULN2003 or L293D driver.', formulaLtr: '$\\theta = N_{\\text{steps}} \\cdot \\frac{360^\\circ}{2048} \\approx 0.176^\\circ/\\text{step}$' },
      { id: 'mot-fly', symbolLtr: 'Flyback / H-Bridge', nameFa: 'حفاظت دیود هرزگرد و کنترل دوجهته L293D', nameEn: 'Flyback Clamping & L293D H-Bridge Control', typicalRangeLtr: '4–12 V · PWM 1–20 kHz', explanationFa: 'پل-H (مثل L293D) اجازه می‌دهد با دو سیگنال منطقی IN1/IN2 جهت چرخش را معکوس و با PWM روی EN سرعت را پیوسته کنترل کنید.', explanationEn: 'An H-bridge reverses motor polarity digitally and modulates speed smoothly via PWM on Enable.', pitfallFa: 'فن براشلس BLDC دارای مدار کنترلر داخلی است و معکوس بستن قطبیت آن را می‌سوزاند (برخلاف موتور DC جاروبکی).', pitfallEn: 'BLDC fans have internal electronics and MUST NOT be reverse-polarized.', formulaLtr: '$V_{\\text{eff}} = D_{\\text{PWM}} \\cdot V_{\\text{supply}}$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر جریان کار و جریان قفل (Stall) موتور DC',
      titleEn: 'DC Motor Cruise vs Stall Current Calculator',
      formulaLtr: '$I_{\\text{stall}} = \\frac{V}{R_a}, \\quad I_{\\text{run}} = \\frac{V - E_{\\text{back}}}{R_a}$',
      inputs: [
        { key: 'v', labelFa: 'ولتاژ تغذیه موتور', labelEn: 'Motor Voltage', unitLtr: 'V', min: 1.5, max: 12, step: 0.5, defaultValue: 6 },
        { key: 'ra', labelFa: 'مقاومت آرمیچر R_a', labelEn: 'Armature R_a', unitLtr: 'Ω', min: 1, max: 30, step: 0.5, defaultValue: 4.5 },
      ],
      compute: ({ v = 6, ra = 4.5 }) => {
        const iStall = v / ra;
        const iCruise = (v * 0.25) / ra; // ~75% back-EMF at light cruise
        return {
          labelFa: 'جریان بی‌باری در برابر جریان لحظه قفل (Stall)',
          labelEn: 'Cruise Current vs Locked-Rotor Stall Current',
          valueLtr: `I_run ≈ ${(iCruise * 1000).toFixed(0)} mA  ·  I_stall = ${iStall.toFixed(2)} A`,
          noteFa: 'درایور ماسفت یا L293D را همیشه بر اساس جریان قفل (Stall) انتخاب کنید نه جریان بی‌باری!',
          noteEn: 'Always size MOSFETs and H-bridge drivers for Stall current, not free-running current!',
        };
      },
    },
    extraQuiz: [
      {
        questionFa: 'چرا هنگام قفل شدن ناگهانی شفت یک موتور DC در حال کار، جریان کشیده‌شده از منبع تغذیه ناگهان چند برابر می‌شود؟',
        questionEn: 'Why does DC motor current surge dramatically when the spinning rotor is suddenly locked?',
        optionsFa: ['چون مقاومت سیم‌پیچ صفر می‌شود', 'چون با توقف چرخش، ضدنیروی محرکه (Back-EMF) صفر شده و کل ولتاژ روی مقاومت کوچک آرمیچر می‌افتد', 'چون آهنربای دائمی ناپدید می‌شود', 'چون فرکانس برق تغییر می‌کند'],
        optionsEn: ['Winding resistance drops to 0', 'Zero speed eliminates opposing Back-EMF, leaving only small armature resistance', 'Magnets demagnetize', 'Supply frequency rises'],
        correctIndex: 1,
        explanationFa: 'در سرعت صفر، E_back = 0 می‌شود و جریان به حداکثر مقدار V / R_a می‌رسد.',
        explanationEn: 'At zero RPM, E_back collapses to zero, driving current straight to V / R_a.',
      },
    ],
  },

  'arduino-uno': {
    lessonId: 'arduino-uno',
    page2Mode: 'guided-tour',
    page2MeterKind: 'dmm',
    page2CircuitTitleFa: 'تور زوم سینمایی بخش‌های سخت‌افزاری برد Arduino Uno R3',
    page2CircuitTitleEn: 'Cinematic Hardware Zoom Tour of Arduino Uno R3',
    page2CircuitDescFa: 'دوربین روی تک‌تک بخش‌های کلیدی برد (میکروکنترلر، کریستال، رگولاتور، پین‌های PWM و ADC) زوم می‌کند.',
    page2CircuitDescEn: 'Step smoothly through every key hardware block on the Arduino Uno R3 board.',
    pinout: [
      { pin: 'D0–D13 (PWM~)', roleFa: '۱۴ پین ورودی/خروجی ۵V دیجیتال (۶ کانال PWM~ سخت‌افزاری)', roleEn: '14× 5 V digital GPIO pins (6 hardware PWM~)', colorHex: '#22c55e' },
      { pin: 'A0–A5 (ADC/I2C)', roleFa: '۶ ورودی آنالوگ ۱۰بیتی (0–1023) + گذرگاه I2C روی A4/A5', roleEn: '6× 10-bit ADC inputs + hardware I2C on A4/A5', colorHex: '#ec4899' },
      { pin: 'VIN / 5V / 3.3V / GND', roleFa: 'ورودی ۷–۱۲ ولت آداپتور و ریل‌های تغذیه رگوله‌شده', roleEn: '7–12 V VIN input & regulated 5 V / 3.3 V power rails', colorHex: '#f59e0b' },
    ],
    applicationsFa: ['کنترل هوشمند ربات، حسگرها و عملگرها با زبان C++', 'خواندن سنسورهای آنالوگ و ارسال به سریال مانیتور', 'ساخت نمونه‌اولیه سریع پروژه‌های آموزشی و صنعتی'],
    applicationsEn: ['Robotics, sensor acquisition & actuator automation in C++', 'Analog sensor digitization and Serial Monitor logging', 'Rapid hardware/firmware prototyping'],
    scenarios: [
      { id: 'pwm', labelFa: 'PWM ۵۰٪ + ADC میانه', labelEn: '50% PWM + Mid ADC', tone: 'ok', controls: { pwmDutyPct: 50, adcInputV: 2.5, ioLoadMa: 15 } },
      { id: 'overload', labelFa: 'اضافه‌جریان پین (38mA)', labelEn: 'Pin Overload (38mA)', tone: 'danger', controls: { pwmDutyPct: 90, adcInputV: 4.5, ioLoadMa: 38 } },
    ],
    comparisonColumns: [
      { key: 'rating', labelFa: 'معماری', labelEn: 'Core' },
      { key: 'vmax', labelFa: 'منطق IO', labelEn: 'IO Logic' },
      { key: 'imax', labelFa: 'جریان پین', labelEn: 'Pin I_max' },
      { key: 'pkg', labelFa: 'پکیج', labelEn: 'Board' },
    ],
    datasheetParams: [
      { id: 'uno-adc', symbolLtr: '10-bit ADC', nameFa: 'تفکیک‌پذیری مبدل آنالوگ به دیجیتال (ADC)', nameEn: '10-Bit ADC Quantization Resolution', typicalRangeLtr: '0 – 1023 (4.88 mV/step @ 5 V)', explanationFa: 'مبدل SAR ده-بیتی ولتاژ ۰ تا ۵ ولت را به ۱۰۲۴ سطح دیجیتال گسسته تبدیل می‌کند.', explanationEn: '10-bit SAR ADC maps 0–5 V into 1024 discrete codes (4.88 mV per LSB).', pitfallFa: 'تغییر کوچک ریل ۵ ولت USB مستقیماً روی مرجع پیش‌فرض ADC خطا می‌اندازد؛ برای دقت بالا از مرجع داخلی ۱.۱ ولت استفاده کنید.', pitfallEn: 'Noisy USB 5 V rails shift default ADC readings; use the internal 1.1 V reference for precision.', formulaLtr: '$\\text{Code} = \\left\\lfloor \\frac{V_{\\text{in}}}{V_{\\text{ref}}} \\cdot 1023 \\right\\rfloor, \\quad \\text{LSB} = \\frac{V_{\\text{ref}}}{1024}$' },
      { id: 'uno-io', symbolLtr: '$I_{\\text{pin}} \\le 20\\,\\text{mA}$', nameFa: 'محدودیت جریان تک‌پین و کل پورت', nameEn: 'Per-Pin & Total Package Current Budget', typicalRangeLtr: '20 mA rec · 40 mA abs max · 200 mA total', explanationFa: 'هر پین فقط برای درایو یک LED یا گیت ماسفت طراحی شده و مجموع کل پین‌ها نباید از ۲۰۰ میلی‌آمپر عبور کند.', explanationEn: 'GPIOs drive logic and indicator LEDs only; total chip VCC/GND current must stay under 200 mA.', pitfallFa: 'وصل مستقیم بوبین رله یا موتور به پین D9 باعث سوختن دائمی بافر خروجی ATmega328P می‌شود.', pitfallEn: 'Connecting a motor or relay coil directly to a GPIO destroys the pin driver.', formulaLtr: '$\\sum I_{\\text{GPIO}} \\le 200\\,\\text{mA}$' },
      { id: 'uno-pwm', symbolLtr: 'PWM 490/980 Hz', nameFa: 'مدولاسیون عرض پالس ۸بیتی سخت‌افزاری', nameEn: '8-Bit Hardware Timer PWM', typicalRangeLtr: '0 – 255 Duty · 490 Hz / 980 Hz', explanationFa: 'تابع analogWrite با تغییر عرض پالس ۰ تا ۲۵۵ میانگین ولتاژ مؤثر روی بار را کنترل می‌کند.', explanationEn: 'Hardware timers vary duty cycle across 0–255 to control average LED brightness or motor power.', pitfallFa: 'خروجی PWM موج مربعی است نه ولتاژ آنالوگ صاف؛ برای تولید DC صاف نیاز به فیلتر پایین‌گذر RC دارد.', pitfallEn: 'PWM is a square wave, not true DC; add an RC low-pass filter if smooth analog voltage is needed.', formulaLtr: '$V_{\\text{avg}} = \\frac{\\text{duty}_{8\\text{bit}}}{255} \\cdot V_{CC}$' },
      { id: 'uno-mem', symbolLtr: '32 KB / 2 KB', nameFa: 'معماری حافظه هاوارد (Flash vs SRAM)', nameEn: 'Harvard Memory Architecture (Flash vs SRAM)', typicalRangeLtr: '32 KB Flash · 2 KB SRAM · 1 KB EEPROM', explanationFa: 'کد برنامه در Flash ذخیره می‌شود اما متغیرها و پشته (Stack) فقط ۲ کیلوبایت SRAM در اختیار دارند.', explanationEn: 'Program code resides in 32 KB Flash while runtime variables share just 2 KB SRAM.', pitfallFa: 'آرایه‌های بزرگ یا رشته‌های String پویا خیلی سریع ۲ کیلوبایت SRAM را پر کرده و برد را کرش/ریست می‌کنند.', pitfallEn: 'Large arrays or dynamic Strings exhaust 2 KB SRAM quickly, causing silent resets.', formulaLtr: '$f_{\\text{CPU}} = 16\\,\\text{MHz} \\Rightarrow T_{\\text{cycle}} = 62.5\\,\\text{ns}$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر کد ADC ده-بیتی آردوینو',
      titleEn: 'Arduino 10-Bit ADC Code Calculator',
      formulaLtr: '$\\text{ADC} = \\text{round}(1023 \\cdot V_{\\text{in}} / 5.0)$',
      inputs: [{ key: 'vin', labelFa: 'ولتاژ ورودی پایه A0', labelEn: 'Analog A0 Voltage', unitLtr: 'V', min: 0, max: 5, step: 0.05, defaultValue: 2.5 }],
      compute: ({ vin = 2.5 }) => {
        const code = Math.round((vin / 5) * 1023);
        return {
          labelFa: 'عدد خروجی analogRead(A0)',
          labelEn: 'analogRead(A0) Digital Result',
          valueLtr: `${code}  (0x${code.toString(16).toUpperCase().padStart(3, '0')})`,
          noteFa: `معادل ${((vin / 5) * 100).toFixed(1)}٪ از مقیاس کامل ۵ ولت.`,
          noteEn: `${((vin / 5) * 100).toFixed(1)}% of full-scale 5.0 V reference.`,
        };
      },
    },
    guidedTourSteps: ARDUINO_UNO_TOUR_STEPS,
    extraQuiz: [
      {
        questionFa: 'در آردوینو Uno با مرجع ۵ ولت، اگر ولتاژ ۲.۵ ولت به پایه A0 اعمال شود، تابع analogRead چه عددی برمی‌گرداند؟',
        questionEn: 'With a 5 V reference on Arduino Uno, what value does analogRead(A0) return for a 2.5 V input?',
        optionsFa: ['۲۵۵', 'حدود ۵۱۲', '۱۰۲۳', '۴۰۹۵'],
        optionsEn: ['255', 'Approximately 512', '1023', '4095'],
        correctIndex: 1,
        explanationFa: 'مبدل ۱۰بیتی بازه ۰ تا ۵ ولت را به ۰ تا ۱۰۲۳ نگاشت می‌کند؛ بنابراین نیمه ولتاژ برابر ۵۱۱–۵۱۲ است.',
        explanationEn: 'Mid-scale of a 10-bit ADC (0–1023) is ~512.',
      },
    ],
  },

  'esp32-devkit': {
    lessonId: 'esp32-devkit',
    page2Mode: 'guided-tour',
    page2MeterKind: 'dmm',
    page2CircuitTitleFa: 'تور زوم سینمایی بخش‌های سخت‌افزاری برد ESP32 DevKit V1',
    page2CircuitTitleEn: 'Cinematic Hardware Zoom Tour of ESP32 DevKit V1',
    page2CircuitDescFa: 'بخش‌های بی‌سیم Wi-Fi/BT، دو هسته Xtensa، پین‌های ADC/DAC، دکمه‌های BOOT/EN و رگولاتور 3.3V را گام‌به‌گام بررسی کنید.',
    page2CircuitDescEn: 'Zoom cleanly into the RF shield, dual-core Xtensa MCU, ADC/DAC headers, BOOT/EN buttons, and 3.3 V power stage.',
    pinout: [
      { pin: 'GPIO (3.3V ONLY)', roleFa: 'ورودی/خروجی اکیداً ۳.۳ ولتی با ماتریس آزاد I2C/SPI/PWM', roleEn: 'Strictly 3.3 V GPIOs with remappable I2C/SPI/PWM', colorHex: '#34d399' },
      { pin: 'DAC1/2 (25, 26)', roleFa: 'دو کانال خروجی آنالوگ واقعی ۸بیتی', roleEn: 'Two true 8-bit analog DAC outputs', colorHex: '#a78bfa' },
      { pin: 'VIN (5V) / 3V3 / GND', roleFa: 'تغذیه ۵V ورودی رگولاتور و ریل ۳.۳V سیستم', roleEn: '5 V regulator input & 3.3 V system rail', colorHex: '#f59e0b' },
    ],
    applicationsFa: ['گره‌های اینترنت اشیا (IoT) با Wi-Fi و بلوتوث BLE', 'پردازش صوتی و سیگنال با دو هسته ۲۴۰ مگاهرتزی', 'کنترل بی‌سیم وب‌سرور و داشبوردهای تله‌متری زنده'],
    applicationsEn: ['Wi-Fi & Bluetooth BLE IoT sensor nodes', 'Dual-core 240 MHz DSP & audio processing', 'Embedded web servers & wireless telemetry dashboards'],
    scenarios: [
      { id: 'active', labelFa: 'وای‌فای فعال (3.3V)', labelEn: 'Wi-Fi Active (3.3V)', tone: 'ok', controls: { powerMode: 2, gpioInV: 3.3, pwmDutyPct: 60 } },
      { id: 'sleep', labelFa: 'خواب عمیق (10 µA)', labelEn: 'Deep Sleep (10 µA)', tone: 'info', controls: { powerMode: 0, gpioInV: 1.5, pwmDutyPct: 0 } },
      { id: 'ov5v', labelFa: 'خطر: ورودی ۵ ولت!', labelEn: 'Danger: 5 V on GPIO!', tone: 'danger', controls: { powerMode: 1, gpioInV: 5.0, pwmDutyPct: 60 } },
    ],
    comparisonColumns: [
      { key: 'rating', labelFa: 'هسته', labelEn: 'Core' },
      { key: 'vmax', labelFa: 'سطح منطقی', labelEn: 'Logic V' },
      { key: 'imax', labelFa: 'پیک Wi-Fi', labelEn: 'TX Peak' },
      { key: 'pkg', labelFa: 'ماژول', labelEn: 'Module' },
    ],
    datasheetParams: [
      { id: 'esp-3v3', symbolLtr: '$V_{\\text{GPIO}} \\le 3.6\\,\\text{V}$', nameFa: 'تحمل اکید ۳.۳ ولت روی تمام پین‌های GPIO', nameEn: 'Strict 3.3 V GPIO Tolerance (Not 5 V Tolerant)', typicalRangeLtr: '3.3 V nom · 3.6 V abs max', explanationFa: 'برخلاف برخی بردهای قدیمی، پین‌های ESP32 تحمل ۵ ولت ندارند و سنسورهای ۵ ولتی باید با مقسم مقاومتی وصل شوند.', explanationEn: 'ESP32 pins are NOT 5 V tolerant; always divide down 5 V sensor outputs like HC-SR04 ECHO.', pitfallFa: 'وصل مستقیم پایه ECHO پنج‌ولتی سنسور HC-SR04 به GPIO باعث آسیب دیود محافظ ورودی می‌شود.', pitfallEn: 'Wiring a 5 V HC-SR04 ECHO directly into ESP32 GPIO damages the input clamp diode.', formulaLtr: '$V_{\\text{GPIO}} = V_{\\text{5V}} \\cdot \\frac{2\\,\\text{k}\\Omega}{1\\,\\text{k}\\Omega + 2\\,\\text{k}\\Omega} = 3.33\\,\\text{V}$' },
      { id: 'esp-adc12', symbolLtr: '12-bit ADC', nameFa: 'مبدل ۱۲بیتی ADC (۴۰۹۶ سطح)', nameEn: '12-Bit ADC Resolution (0 – 4095)', typicalRangeLtr: '0 – 4095 (~0.8 mV/step)', explanationFa: 'تفکیک‌پذیری ۴ برابر دقیق‌تر از آردوینو Uno؛ اما توجه کنید ADC2 هنگام روشن بودن Wi-Fi غیرفعال است و باید از پین‌های ADC1 استفاده کرد!', explanationEn: '4× finer resolution than Uno; always use ADC1 pins (GPIO32–39) when Wi-Fi is active because ADC2 is shared with Wi-Fi.', pitfallFa: 'استفاده از پین‌های ADC2 همزمان با Wi-Fi باعث شکست خواندن آنالوگ می‌شود.', pitfallEn: 'ADC2 channels cannot be read reliably while Wi-Fi is enabled.', formulaLtr: '$\\text{LSB}_{12\\text{bit}} = \\frac{3.3\\,\\text{V}}{4096} \\approx 0.806\\,\\text{mV}$' },
      { id: 'esp-tx', symbolLtr: '$I_{\\text{TX}} \\approx 240\\,\\text{mA}$', nameFa: 'پیک جریان ارسال وای‌فای و خازن دکوپلاژ', nameEn: 'Wi-Fi TX Current Bursts & Brownout', typicalRangeLtr: '10 µA (Deep Sleep) → 240 mA (TX)', explanationFa: 'نسبت جریان کار به خواب بیش از ۲۴٬۰۰۰ برابر است؛ منبع تغذیه ۳.۳ ولت باید حداقل ۵۰۰ میلی‌آمپر با خازن محلی تأمین کند.', explanationEn: 'Dynamic current spans 4 orders of magnitude; supply at least 500 mA with bulk local capacitance.', pitfallFa: 'سیم‌های باریک بردبورد باعث افت لحظه‌ای تغذیه و پیام Brownout Detector Was Triggered می‌شوند.', pitfallEn: 'High-resistance breadboard jumpers trigger brownout resets during Wi-Fi transmit bursts.', formulaLtr: '$I_{\\text{avg}} = D_{\\text{wake}} I_{\\text{active}} + (1 - D_{\\text{wake}}) I_{\\text{sleep}}$' },
      { id: 'esp-strap', symbolLtr: 'Strapping Pins', nameFa: 'پین‌های بوت (GPIO0, GPIO2, GPIO12, GPIO15)', nameEn: 'Boot Strapping Pin Constraints', typicalRangeLtr: 'GPIO0=HIGH for normal boot', explanationFa: 'تراشه هنگام روشن شدن سطح چند پین خاص را می‌خواند تا تصمیم بگیرد برنامه اجرا شود یا وارد حالت فلش شود.', explanationEn: 'Specific strapping pins dictate flash voltage and boot mode on power-up.', pitfallFa: 'بستن کلید یا مقاومت Pull-Down روی GPIO0 یا Pull-Up روی GPIO12 مانع بوت شدن عادی ESP32 می‌شود.', pitfallEn: 'External pull resistors on GPIO0 or GPIO12 can prevent normal firmware boot.', formulaLtr: '$f_{\\text{CPU}} = 240\\,\\text{MHz} \\times 2\\text{ Cores}$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر عمر باتری IoT در حالت Deep Sleep',
      titleEn: 'ESP32 Deep-Sleep Battery Life Calculator',
      formulaLtr: '$I_{\\text{avg}} = \\frac{t_{\\text{on}} \\cdot 120\\,\\text{mA} + t_{\\text{sleep}} \\cdot 0.01\\,\\text{mA}}{t_{\\text{on}} + t_{\\text{sleep}}}$',
      inputs: [
        { key: 'wakeS', labelFa: 'زمان بیداری در هر چرخه', labelEn: 'Wake Time', unitLtr: 's', min: 1, max: 30, step: 1, defaultValue: 3 },
        { key: 'sleepMin', labelFa: 'زمان خواب عمیق', labelEn: 'Sleep Interval', unitLtr: 'min', min: 1, max: 60, step: 1, defaultValue: 10 },
      ],
      compute: ({ wakeS = 3, sleepMin = 10 }) => {
        const sleepS = sleepMin * 60;
        const iAvgMa = (wakeS * 120 + sleepS * 0.01) / (wakeS + sleepS);
        const days = 2000 / Math.max(iAvgMa, 0.01) / 24;
        return {
          labelFa: 'میانگین جریان و عمر باتری ۲۰۰۰ mAh',
          labelEn: 'Average Current & 2000 mAh Runtime',
          valueLtr: `I_avg = ${iAvgMa.toFixed(2)} mA  ·  ≈ ${Math.round(days)} days`,
          noteFa: 'با خواب عمیق، یک باتری لیتیومی ساده ماه‌ها یک گره حسگر بی‌سیم را روشن نگه می‌دارد.',
          noteEn: 'Duty-cycled Deep Sleep extends a single 18650 cell from hours to months.',
        };
      },
    },
    guidedTourSteps: ESP32_DEVKIT_TOUR_STEPS,
    extraQuiz: [
      {
        questionFa: 'چرا هنگام فعال بودن Wi-Fi در ESP32 باید سنسورهای آنالوگ را به پین‌های ADC1 وصل کرد و نه ADC2؟',
        questionEn: 'Why should analog sensors use ADC1 instead of ADC2 when Wi-Fi is active on an ESP32?',
        optionsFa: ['چون ADC2 فقط ۵ ولتی است', 'چون سخت‌افزار ADC2 با ماژول Wi-Fi اشتراکی است و هنگام فعال بودن Wi-Fi قابل خواندن نیست', 'چون ADC2 فقط ۲بیتی است', 'هیچ تفاوتی ندارند'],
        optionsEn: ['ADC2 is 5 V only', 'ADC2 hardware is shared with the Wi-Fi radio and unavailable during Wi-Fi operation', 'ADC2 is 2-bit', 'No difference'],
        correctIndex: 1,
        explanationFa: 'بلوک ADC2 توسط درایور وای‌فای اشغال می‌شود؛ بنابراین برای پروژه‌های IoT همیشه از GPIO32–39 (ADC1) استفاده کنید.',
        explanationEn: 'Wi-Fi locks the ADC2 peripheral; use ADC1 pins (GPIO32–39) for Wi-Fi-connected sensors.',
      },
    ],
  },

  hcsr04: {
    lessonId: 'hcsr04',
    page2Mode: 'breadboard',
    page2MeterKind: 'scope',
    page2CircuitTitleFa: 'مدار سنجش فاصله التراسونیک HC-SR04 (پالس TRIG و عرض ECHO) روی بردبورد',
    page2CircuitTitleEn: 'HC-SR04 Ultrasonic Time-of-Flight Measurement Circuit',
    page2CircuitDescFa: 'فاصله جسم و دمای هوا را تغییر دهید تا پهنای پالس برگشتی ECHO روی اسیلوسکوپ زنده و فاصله محاسبه‌شده را ببینید.',
    page2CircuitDescEn: 'Move the target object and vary air temperature to see the live ECHO pulse width scale linearly with distance.',
    pinout: [
      { pin: 'VCC (5V) / GND', roleFa: 'تغذیه ۵ ولت برای تولید موج فراصوت ۴۰ کیلوهرتز', roleEn: '5 V supply driving the 40 kHz ultrasonic transducer', colorHex: '#ef4444' },
      { pin: 'TRIG', roleFa: 'ورودی پالس شروع ۱۰ میکروثانیه‌ای از میکروکنترلر', roleEn: '10 µs trigger pulse input from MCU', colorHex: '#38bdf8' },
      { pin: 'ECHO', roleFa: 'خروجی پالس ۵ ولتی با پهنای متناسب با زمان رفت‌وبرگشت صوت', roleEn: '5 V output pulse whose width equals round-trip echo time', colorHex: '#22c55e' },
    ],
    applicationsFa: ['اجتناب از موانع در ربات‌های خودران', 'اندازه‌گیری بدون تماس سطح مایعات مخازن', 'سنسور پارک خودرو و تشخیص حضور نزدیک'],
    applicationsEn: ['Autonomous robot obstacle avoidance', 'Non-contact liquid tank level gauging', 'Parking assist & proximity detection'],
    scenarios: [
      { id: 'near', labelFa: 'مانع نزدیک (10 cm)', labelEn: 'Close Object (10 cm)', tone: 'warn', controls: { distanceCm: 10, airTempC: 20 }, boardXray: 0.65 },
      { id: 'mid', labelFa: 'فاصله میانی (50 cm)', labelEn: 'Mid Range (50 cm)', tone: 'ok', controls: { distanceCm: 50, airTempC: 20 }, boardXray: 0.65 },
      { id: 'far', labelFa: 'دور (200 cm)', labelEn: 'Far Range (200 cm)', tone: 'info', controls: { distanceCm: 200, airTempC: 20 }, boardXray: 0.65 },
    ],
    comparisonColumns: [
      { key: 'rating', labelFa: 'بازه سنجش', labelEn: 'Range' },
      { key: 'vmax', labelFa: 'تغذیه', labelEn: 'Supply' },
      { key: 'imax', labelFa: 'جریان کاری', labelEn: 'Current' },
      { key: 'pkg', labelFa: 'پکیج', labelEn: 'Module' },
    ],
    datasheetParams: [
      { id: 'sr-tof', symbolLtr: '$d = \\frac{v_s \\cdot t_{\\text{echo}}}{2}$', nameFa: 'معادله زمان پرواز رفت‌وبرگشت صوت (ToF)', nameEn: 'Acoustic Time-of-Flight Equation', typicalRangeLtr: '2 cm – 400 cm · ±3 mm', explanationFa: 'موج صوتی باید تا مانع برود و برگردد، پس مسافت دقیقاً نصف زمان اندازه‌گیری‌شده ضربدر سرعت صوت (~۵۸ میکروثانیه بر سانتی‌متر) است.', explanationEn: 'Because sound travels round-trip, distance equals half of speed × echo duration (~58 µs/cm).', pitfallFa: 'فاصله کمتر از ۲ سانتی‌متر داخل ناحیه کور سنسور می‌افتد و عدد اشتباه برمی‌گرداند.', pitfallEn: 'Targets closer than 2 cm sit inside the transducer blanking blind zone.', formulaLtr: '$d_{\\text{cm}} \\approx \\frac{t_{\\text{echo}}(\\mu\\text{s})}{58.3}$' },
      { id: 'sr-temp', symbolLtr: '$v_s(T)$', nameFa: 'وابستگی سرعت صوت به دمای هوا', nameEn: 'Air Temperature Compensation', typicalRangeLtr: '331.3 + 0.606·T m/s', explanationFa: 'با هر ۱۰ درجه گرم شدن هوا، سرعت صوت حدود ۶ متر بر ثانیه افزایش می‌یابد که در اندازه‌گیری‌های دقیق باید جبران شود.', explanationEn: 'Speed of sound rises by 0.606 m/s per °C, affecting long-range precision.', pitfallFa: 'سطوح نرم مثل پارچه یا سطوح زاویه‌دار موج ۴۰ کیلوهرتز را جذب یا منحرف می‌کنند.', pitfallEn: 'Soft fabrics or angled walls scatter 40 kHz waves away from the receiver.', formulaLtr: '$v_s(T) = 331.3 + 0.606 \\cdot T(^\\circ\\text{C})\\;\\text{m/s}$' },
      { id: 'sr-cycle', symbolLtr: '$T_{\\text{cycle}} \\ge 60\\,\\text{ms}$', nameFa: 'حداقل فاصله زمانی بین دو پینگ متوالی', nameEn: 'Minimum Inter-Measurement Delay', typicalRangeLtr: '≥ 60 ms between triggers', explanationFa: 'برای محو شدن پژواک‌های مزاحم دیوارها، نباید سریع‌تر از هر ۶۰ میلی‌ثانیه پالس TRIG فرستاد.', explanationEn: 'Wait ≥60 ms between triggers so room reverberations die out cleanly.', pitfallFa: 'خواندن پیاپی بدون تأخیر باعث تداخل پژواک قبلی با اندازه‌گیری جدید می‌شود.', pitfallEn: 'Triggering too rapidly causes false ghost readings from lingering echoes.', formulaLtr: '$t_{\\text{TRIG}} \\ge 10\\,\\mu\\text{s}, \\quad f_{\\text{ping}} \\le 16\\,\\text{Hz}$' },
      { id: 'sr-5v', symbolLtr: '5 V ECHO', nameFa: 'تطبیق سطح ۵ ولت به ۳.۳ ولت برای ESP32', nameEn: '5 V ECHO Level Shifting for 3.3 V MCUs', typicalRangeLtr: '1 kΩ + 2 kΩ divider', explanationFa: 'پالس ECHO خروجی ۵ ولتی است و هنگام اتصال به ESP32 باید با مقسم مقاومتی به ۳.۳ ولت کاهش یابد.', explanationEn: 'HC-SR04 outputs 5 V on ECHO; step it down via a 1 kΩ/2 kΩ divider before 3.3 V GPIOs.', pitfallFa: 'تغذیه خود ماژول HC-SR04 با ۳.۳ ولت برد آن را از کار می‌اندازد (نیازمند ۵ ولت است).', pitfallEn: 'Standard HC-SR04 boards require 5 V VCC to fire the 40 kHz burst reliably.', formulaLtr: '$V_{\\text{ESP}} = 5\\,\\text{V} \\cdot \\frac{2\\,\\text{k}\\Omega}{3\\,\\text{k}\\Omega} = 3.33\\,\\text{V}$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر پهنای پالس ECHO با تصحیح دما',
      titleEn: 'Temperature-Compensated ECHO Pulse Calculator',
      formulaLtr: '$t_{\\text{echo}} = \\frac{2 d}{331.3 + 0.606 T}$',
      inputs: [
        { key: 'dcm', labelFa: 'فاصله جسم', labelEn: 'Target Distance', unitLtr: 'cm', min: 2, max: 350, step: 1, defaultValue: 50 },
        { key: 'tc', labelFa: 'دمای هوا', labelEn: 'Air Temp', unitLtr: '°C', min: -10, max: 50, step: 1, defaultValue: 25 },
      ],
      compute: ({ dcm = 50, tc = 25 }) => {
        const vs = 331.3 + 0.606 * tc;
        const echoUs = ((2 * (dcm / 100)) / vs) * 1e6;
        return {
          labelFa: 'سرعت صوت و پهنای پالس ECHO',
          labelEn: 'Sound Speed & ECHO Pulse Width',
          valueLtr: `t = ${Math.round(echoUs)} µs  ·  v_s = ${vs.toFixed(1)} m/s`,
          noteFa: 'در دمای ۲۵ درجه هر سانتی‌متر حدود ۵۷.۸ میکروثانیه پالس تولید می‌کند.',
          noteEn: 'At 25 °C each centimeter generates ~57.8 µs of ECHO pulse duration.',
        };
      },
    },
    extraQuiz: [
      {
        questionFa: 'چرا در فرمول محاسبه فاصله سنسور التراسونیک HC-SR04، حاصل‌ضرب سرعت صوت در زمان ECHO بر ۲ تقسیم می‌شود؟',
        questionEn: 'Why is speed × echo time divided by 2 when calculating distance on an HC-SR04?',
        optionsFa: ['چون موج صوتی فقط یک‌طرف می‌رود', 'چون زمان ECHO شامل مسیر رفت به مانع و مسیر برگشت پژواک به گیرنده است', 'چون سنسور دو باتری دارد', 'چون فرکانس آن ۲۰ کیلوهرتز است'],
        optionsEn: ['Sound travels one way', 'The measured pulse spans the round-trip outbound + reflected return path', 'Dual batteries', '20 kHz carrier'],
        correctIndex: 1,
        explanationFa: 'فاصله فیزیکی مانع دقیقاً نصف مسافت کل رفت‌وبرگشت موج ۴۰ کیلوهرتز است.',
        explanationEn: 'One-way distance is half the total round-trip acoustic travel distance.',
      },
    ],
  },

  'dht22-soil-pir': {
    lessonId: 'dht22-soil-pir',
    page2Mode: 'breadboard',
    page2MeterKind: 'dmm',
    page2CircuitTitleFa: 'مدار هوشمند پایش محیط (DHT22 / PIR حرکتی / رطوبت خاک) روی بردبورد',
    page2CircuitTitleEn: 'Environmental Sensor Breadboard Circuit (DHT22 / PIR / Soil)',
    page2CircuitDescFa: 'دما، رطوبت خاک و حضور سوژه متحرک مقابل لنز PIR را تغییر دهید و تریگر خروجی دیجیتال و روشن شدن نشانگر آلارم را زنده ببینید.',
    page2CircuitDescEn: 'Vary temperature, soil moisture, and PIR motion detection to see sensor thresholds trigger the output alert LED live.',
    pinout: [
      { pin: 'VCC / GND', roleFa: 'تغذیه ۳.۳ تا ۵ ولت سنسور محیطی', roleEn: '3.3–5 V sensor module power rails', colorHex: '#ef4444' },
      { pin: 'DATA / OUT / AO', roleFa: 'باس تک‌سیمه DHT22، خروجی حرکتی PIR یا ولتاژ رطوبت خاک', roleEn: '1-Wire digital bus, PIR motion digital out, or analog AO', colorHex: '#22c55e' },
    ],
    applicationsFa: ['گلخانه هوشمند و آبیاری خودکار با سنسور رطوبت خاک', 'سیستم دزدگیر و روشنایی راهرو با PIR HC-SR501', 'ایستگاه هواشناسی و دیتالاگر دما/رطوبت DHT22'],
    applicationsEn: ['Smart greenhouse irrigation via soil moisture sensors', 'Motion-activated security & lighting via PIR HC-SR501', 'Weather stations & climate loggers via DHT22'],
    scenarios: [
      { id: 'dry', labelFa: 'خاک خشک (آبیاری ON)', labelEn: 'Dry Soil (Pump ON)', tone: 'warn', controls: { tempC: 28, moisturePct: 18, pirMotion: false }, boardXray: 0.65 },
      { id: 'wet', labelFa: 'خاک مرطوب (عادی)', labelEn: 'Moist Soil (OK)', tone: 'ok', controls: { tempC: 24, moisturePct: 75, pirMotion: false }, boardXray: 0.65 },
      { id: 'pir', labelFa: 'تشخیص حرکت PIR!', labelEn: 'PIR Motion Trigger!', tone: 'danger', controls: { tempC: 24, moisturePct: 50, pirMotion: true }, boardXray: 0.75 },
    ],
    comparisonColumns: [
      { key: 'rating', labelFa: 'نوع سنسور', labelEn: 'Sensor' },
      { key: 'vmax', labelFa: 'تغذیه', labelEn: 'Supply' },
      { key: 'imax', labelFa: 'مصرف', labelEn: 'Current' },
      { key: 'pkg', labelFa: 'پکیج', labelEn: 'Module' },
    ],
    datasheetParams: [
      { id: 'env-dht', symbolLtr: '40-bit 1-Wire', nameFa: 'پروتکل تک‌سیمه و نرخ نمونه‌برداری DHT22', nameEn: 'DHT22 40-Bit Single-Wire Bus & 0.5 Hz Rate', typicalRangeLtr: '±0.5 °C · ±2% RH · 2 s interval', explanationFa: 'DHT22 یک فریم ۴۰بیتی شامل رطوبت ۱۶بیتی، دما ۱۶بیتی و چک‌سام ۸بیتی می‌فرستد و هر ۲ ثانیه یک‌بار قابل خواندن است.', explanationEn: 'Transmits 40 bits (16-bit RH + 16-bit Temp + 8-bit checksum) at max 0.5 Hz sample rate.', pitfallFa: 'فراموش کردن مقاومت Pull-Up 4.7k–10k روی خط DATA یا خواندن سریع‌تر از ۲ ثانیه خطای Timeout می‌دهد.', pitfallEn: 'Polling faster than every 2 s or omitting the 4.7 kΩ DATA pull-up causes read timeouts.', formulaLtr: '$\\text{Checksum} = (\\text{RH}_H + \\text{RH}_L + T_H + T_L) \\bmod 256$' },
      { id: 'env-pir', symbolLtr: 'PIR Fresnel', nameFa: 'حسگر فروسرخ پیروالکتریک و لنز فرنل', nameEn: 'Pyroelectric IR Dual-Element & Fresnel Lens', typicalRangeLtr: '3–7 m range · 3.3 V OUT', explanationFa: 'PIR فقط تغییرات گرمای فروسرخ (بدن انسان در حال حرکت) بین دو ناحیه لنز فرنل را حس می‌کند؛ فرد بی‌حرکت را تشخیص نمی‌دهد.', explanationEn: 'Detects differential IR thermal movement across Fresnel lens zones; static heat sources are ignored.', pitfallFa: 'ماژول HC-SR501 پس از روشن شدن ۳۰ تا ۶۰ ثانیه زمان کالیبراسیون اولیه دارد.', pitfallEn: 'Allow 30–60 s warm-up after power-on for PIR ambient stabilization.', formulaLtr: '$V_{\\text{OUT,PIR}} = 3.3\\,\\text{V}\\;(\\text{Motion}),\\; 0\\,\\text{V}\\;(\\text{Idle})$' },
      { id: 'env-soil', symbolLtr: 'AO / DO', nameFa: 'خروجی آنالوگ معکوس و خوردگی پراب رطوبت خاک', nameEn: 'Soil Moisture Analog Output & Probe Corrosion', typicalRangeLtr: 'Dry ≈ 4.5 V → Wet ≈ 1.2 V', explanationFa: 'با افزایش رطوبت خاک، رسانایی بین دو تیغه زیاد شده و ولتاژ آنالوگ خروجی کاهش می‌یابد.', explanationEn: 'Higher soil moisture raises conductivity, pulling the analog voltage output lower.', pitfallFa: 'تغذیه دائمی پراب مقاومتی باعث الکترولیز و زنگ‌زدگی سریع مس می‌شود؛ پراب را فقط هنگام اندازه‌گیری روشن کنید.', pitfallEn: 'Power resistive probes only briefly during reads (or use capacitive probes) to prevent electrolysis.', formulaLtr: '$\\text{Moisture}\\% \\approx \\frac{V_{\\text{dry}} - V_{\\text{AO}}}{V_{\\text{dry}} - V_{\\text{wet}}} \\times 100\\%$' },
      { id: 'env-comp', symbolLtr: 'LM393 DO', nameFa: 'آستانه دیجیتال با مقایسه‌گر LM393 روی ماژول', nameEn: 'Onboard LM393 Threshold Comparator', typicalRangeLtr: 'Adjustable via blue trimpot', explanationFa: 'مقایسه‌گر LM393 ولتاژ پراب را با تریمر آبی مقایسه کرده و خروجی DO تمیز ۰ یا ۱ تولید می‌کند.', explanationEn: 'Onboard LM393 compares probe voltage against the trimpot threshold to output a crisp digital trigger.', pitfallFa: 'خروجی DO در بسیاری از ماژول‌ها Active-LOW است (باید در کد بررسی شود).', pitfallEn: 'Verify whether DO triggers Active-LOW or Active-HIGH before wiring a relay.', formulaLtr: '$\\text{DO} = \\begin{cases} 1 & V_{\\text{AO}} > V_{\\text{ref}} \\\\ 0 & V_{\\text{AO}} < V_{\\text{ref}} \\end{cases}$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر درصد رطوبت خاک از ولتاژ AO',
      titleEn: 'Soil Moisture % from Analog Voltage Calculator',
      formulaLtr: '$M\\% = \\frac{4.5 - V_{\\text{AO}}}{4.5 - 1.2} \\times 100$',
      inputs: [{ key: 'vao', labelFa: 'ولتاژ خوانده‌شده AO', labelEn: 'Measured V_AO', unitLtr: 'V', min: 1.2, max: 4.5, step: 0.1, defaultValue: 2.8 }],
      compute: ({ vao = 2.8 }) => {
        const pct = Math.max(0, Math.min(100, ((4.5 - vao) / (4.5 - 1.2)) * 100));
        return {
          labelFa: 'رطوبت محاسبه‌شده خاک',
          labelEn: 'Calibrated Soil Moisture',
          valueLtr: `${pct.toFixed(1)}%`,
          noteFa: pct < 30 ? 'خاک خشک است — فرمان پمپ آبیاری صادر شود.' : 'رطوبت خاک در بازه مطلوب قرار دارد.',
          noteEn: pct < 30 ? 'Dry soil — activate irrigation pump.' : 'Healthy soil moisture level.',
        };
      },
    },
    extraQuiz: [
      {
        questionFa: 'چرا توصیه می‌شود تغذیه پراب مقاومتی رطوبت خاک به‌جای اتصال دائم به ۵ ولت، فقط لحظه اندازه‌گیری از یک پین GPIO وصل شود؟',
        questionEn: 'Why should resistive soil moisture probes be powered intermittently only during reads?',
        optionsFa: ['برای جلوگیری از الکترولیز و خوردگی سریع تیغه‌های مسی در خاک مرطوب', 'چون در ۵ ولت کار نمی‌کند', 'برای افزایش ولتاژ به ۱۲ ولت', 'برای تبدیل آن به PIR'],
        optionsEn: ['Prevents rapid galvanic electrolysis & copper corrosion in wet soil', 'Does not work on 5 V', 'Boosts voltage to 12 V', 'Turns it into a PIR'],
        correctIndex: 0,
        explanationFa: 'جریان DC مداوم در خاک مرطوب فلز آند را ظرف چند روز حل و اکسید می‌کند.',
        explanationEn: 'Continuous DC excitation dissolves exposed copper tracks in damp soil within days.',
      },
    ],
  },

  'rfid-rc522': {
    lessonId: 'rfid-rc522',
    page2Mode: 'guided-tour',
    page2MeterKind: 'dmm',
    page2CircuitTitleFa: 'تور زوم سینمایی ماژول RFID RC522 (۱۳.۵۶ مگاهرتز)',
    page2CircuitTitleEn: 'Cinematic Zoom Tour of RFID RC522 Module (13.56 MHz)',
    page2CircuitDescFa: 'آنتن سیم‌پیچ چاپی، تراشه MFRC522، کریستال ۲۷.۱۲ مگاهرتز و گذرگاه SPI را در نمای ماکرو بررسی کنید.',
    page2CircuitDescEn: 'Inspect the 13.56 MHz printed loop antenna, MFRC522 transceiver, 27.12 MHz crystal, and 8-pin SPI header.',
    pinout: [
      { pin: '3.3V / GND', roleFa: 'تغذیه اکیداً ۳.۳ ولتی (۵ ولت تراشه را می‌سوزاند!)', roleEn: 'Strictly 3.3 V supply (5 V destroys the chip!)', colorHex: '#ef4444' },
      { pin: 'SDA, SCK, MOSI, MISO', roleFa: 'باس پرسرعت SPI چهارسیمه به میکروکنترلر', roleEn: '4-wire SPI bus to Arduino / ESP32', colorHex: '#38bdf8' },
      { pin: 'RST / IRQ', roleFa: 'ریست سخت‌افزاری و وقفه حضور کارت', roleEn: 'Hardware Reset & active-LOW card interrupt', colorHex: '#22c55e' },
    ],
    applicationsFa: ['قفل هوشمند در و کنترل تردد با کارت MIFARE', 'سیستم حضور و غیاب و انبارداری بدون تماس', 'پرداخت خرد و احراز هویت تجهیزات آزمایشگاهی'],
    applicationsEn: ['Smart door locks & MIFARE access control', 'Contactless attendance & inventory tracking', 'Short-range NFC/RFID authentication'],
    scenarios: [
      { id: 'ok', labelFa: 'کارت مجاز نزدیک (2 cm)', labelEn: 'Authorized Card (2 cm)', tone: 'ok', controls: { cardDistanceCm: 2.0, cardType: 1, supplyV: 3.3 } },
      { id: 'ov5', labelFa: 'خطا: تغذیه ۵ ولت!', labelEn: 'Fault: 5 V Burnout!', tone: 'danger', controls: { cardDistanceCm: 2.0, cardType: 1, supplyV: 5.0 } },
    ],
    comparisonColumns: [
      { key: 'rating', labelFa: 'فرکانس حامل', labelEn: 'Carrier' },
      { key: 'vmax', labelFa: 'حداکثر VCC', labelEn: 'Max VCC' },
      { key: 'imax', labelFa: 'جریان RF', labelEn: 'RF Current' },
      { key: 'pkg', labelFa: 'رابط', labelEn: 'Interface' },
    ],
    datasheetParams: [
      { id: 'rf-freq', symbolLtr: '$f_c = 13.56\\,\\text{MHz}$', nameFa: 'کوپلاژ القایی میدان نزدیک (HF RFID)', nameEn: '13.56 MHz Near-Field Inductive Coupling', typicalRangeLtr: '2 – 5 cm read range', explanationFa: 'آنتن کارت و آنتن ماژول مانند اولیه و ثانویه یک ترانس هسته‌هوایی عمل می‌کنند؛ توان و داده هر دو از طریق همین میدان مغناطیسی منتقل می‌شوند.', explanationEn: 'Reader and card coils form a weakly coupled air-core transformer transferring both energy and data.', pitfallFa: 'قرار دادن کارت پشت بدنه فلزی تلفن یا قاب آلومینیومی میدان مغناطیسی را شیلد کرده و خواندن را متوقف می‌کند.', pitfallEn: 'Metal backing induces eddy currents that collapse the 13.56 MHz field.', formulaLtr: '$B(z) \\propto \\frac{R^2}{(R^2 + z^2)^{3/2}}$' },
      { id: 'rf-3v3', symbolLtr: '$V_{DD} = 3.3\\,\\text{V}$', nameFa: 'تغذیه اکید ۳.۳ ولت و محدودیت مطلق ۳.۶ ولت', nameEn: 'Strict 3.3 V Power Rail Specification', typicalRangeLtr: '2.5 – 3.6 V (Max 4.0 V)', explanationFa: 'محدودیت ولتاژ تراشه MFRC522 حداکثر ۳.۶ ولت است و اتصال به ۵ ولت بلافاصله آسیب دائمی می‌زند.', explanationEn: 'Absolute max VDD is 3.6–4.0 V; always connect to the 3.3 V pin, never 5 V.', pitfallFa: 'بسیاری از مبتدی‌ها پین 3.3V روی RC522 را به اشتباه به ریل ۵ ولت بردبورد وصل کرده و ماژول را می‌سوزانند.', pitfallEn: 'Accidentally powering RC522 from a 5 V rail destroys the transceiver immediately.', formulaLtr: '$P_{\\text{RF}} = V_{DD} \\cdot I_{\\text{TX}} \\approx 3.3\\,\\text{V} \\times 26\\,\\text{mA} = 86\\,\\text{mW}$' },
      { id: 'rf-spi', symbolLtr: 'SPI Mode 0', nameFa: 'ارتباط تمام‌دوطرفه SPI تا ۱۰ مگابیت‌برثانیه', nameEn: 'Full-Duplex SPI Bus (Up to 10 Mbps)', typicalRangeLtr: 'CS · SCK · MOSI · MISO', explanationFa: 'خواندن UID چهاربایتی یا هفت‌بایتی کارت و بلوک‌های ۱ کیلوبایتی MIFARE 1K از طریق رجیسترهای SPI انجام می‌شود.', explanationEn: 'Host MCU reads card UIDs and 1 KB MIFARE sectors over SPI Mode 0.', pitfallFa: 'اشتباه بستن MOSI به MISO (برخلاف UART که TX به RX است!) ارتباط SPI را کاملاً قطع می‌کند.', pitfallEn: 'SPI connects MOSI→MOSI and MISO→MISO (never cross them like UART TX/RX).', formulaLtr: '$T_{\\text{byte}} = \\frac{8}{f_{\\text{SCK}}} = 2\\,\\mu\\text{s} \\;(@\\,4\\,\\text{MHz})$' },
      { id: 'rf-load', symbolLtr: 'Load Mod.', nameFa: 'مدولاسیون بار و زیرحامل ۸۴۷.۵ کیلوهرتز', nameEn: 'Tag Load Modulation (847.5 kHz Subcarrier)', typicalRangeLtr: '106 kbps ISO14443A', explanationFa: 'کارت بدون باتری برای ارسال پاسخ، مقاومت بار سیم‌پیچ خودش را کلیدزنی می‌کند تا تغییر امپدانس روی آنتن RC522 حس شود.', explanationEn: 'Passive tags reply by switching an internal load resistor, reflecting impedance ripples back to the reader.', pitfallFa: 'قرار دادن دو کارت دقیقاً روی هم نیازمند الگوریتم Anti-Collision است تا UIDها قاطی نشوند.', pitfallEn: 'Stacked tags require ISO14443A anti-collision selection.', formulaLtr: '$f_{\\text{sub}} = \\frac{13.56\\,\\text{MHz}}{16} = 847.5\\,\\text{kHz}$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر افت شدت میدان مغناطیسی با فاصله کارت',
      titleEn: 'RFID Magnetic Field Falloff Calculator',
      formulaLtr: '$B_{\\text{rel}}(z) = \\frac{1}{(1 + (z/R)^2)^{3/2}}$',
      inputs: [{ key: 'z', labelFa: 'فاصله کارت از آنتن', labelEn: 'Card Distance z', unitLtr: 'cm', min: 0.5, max: 8, step: 0.5, defaultValue: 2.5 }],
      compute: ({ z = 2.5 }) => {
        const r = 2.2; // ~2.2 cm effective coil radius
        const rel = 100 / Math.pow(1 + (z / r) * (z / r), 1.5);
        return {
          labelFa: 'شدت میدان نسبی و وضعیت خواندن',
          labelEn: 'Relative Field Strength & Read Status',
          valueLtr: `${rel.toFixed(1)}%  ·  ${rel >= 12 ? 'READ OK' : 'OUT OF RANGE'}`,
          noteFa: 'شدت میدان نزدیک با توان سوم فاصله افت می‌کند؛ به همین دلیل برد RFID HF حدود ۴–۵ سانتی‌متر است.',
          noteEn: 'Near-field magnetic flux drops as 1/z³, naturally capping HF RFID read range to ~4–5 cm.',
        };
      },
    },
    guidedTourSteps: RFID_RC522_TOUR_STEPS,
    extraQuiz: [
      {
        questionFa: 'چرا کارت‌های RFID بدون داشتن هیچ باتری داخلی هنگام نزدیک شدن به ماژول RC522 روشن شده و کد UID ارسال می‌کنند؟',
        questionEn: 'How does a battery-free RFID card power itself when held near an RC522 reader?',
        optionsFa: ['از نور اتاق انرژی می‌گیرد', 'از طریق کوپلاژ القایی میدان مغناطیسی ۱۳.۵۶ مگاهرتز آنتن RC522 برق تولید می‌کند', 'از الکتریسیته ساکن دست', 'دارای باتری مخفی است'],
        optionsEn: ['Ambient light', 'Harvests power wirelessly via 13.56 MHz inductive coupling from the reader coil', 'Static electricity', 'Hidden lithium battery'],
        correctIndex: 1,
        explanationFa: 'سیم‌پیچ داخل کارت مانند ثانویه ترانس هسته‌هوایی انرژی میدان ۱۳.۵۶ مگاهرتز را دریافت و یکسو می‌کند.',
        explanationEn: 'The card’s internal loop rectifies the 13.56 MHz RF magnetic field to power its chip.',
      },
    ],
  },

  'lcd-oled-displays': {
    lessonId: 'lcd-oled-displays',
    page2Mode: 'guided-tour',
    page2MeterKind: 'dmm',
    page2CircuitTitleFa: 'تور زوم سینمایی نمایشگرهای OLED 0.96" I2C و LCD 16×4',
    page2CircuitTitleEn: 'Cinematic Zoom Tour of OLED 0.96" I2C & LCD 16×4 Displays',
    page2CircuitDescFa: 'ماتریس پیکسل خودنور OLED، کنترلر داخلی SSD1306/HD44780، گذرگاه I2C و مقایسه مصرف آن‌ها را گام‌به‌گام ببینید.',
    page2CircuitDescEn: 'Explore the self-emissive pixel matrix, on-glass driver IC, I2C bus header, and backlight/contrast subsystems.',
    pinout: [
      { pin: 'VCC / GND', roleFa: 'تغذیه ۳.۳–۵V در OLED و ۵V در LCD 16×4', roleEn: '3.3–5 V supply on OLED; 5 V on LCD 16×4', colorHex: '#ef4444' },
      { pin: 'SCL / SDA (OLED)', roleFa: 'گذرگاه ۲سیمه I2C (آدرس 0x3C) با سرعت ۴۰۰ kHz', roleEn: '2-wire I2C bus (0x3C, up to 400 kHz)', colorHex: '#38bdf8' },
      { pin: 'RS, E, D4–D7 (LCD)', roleFa: 'گذرگاه ۴بیتی استاندارد HD44780 + پایه کنتراست V0', roleEn: '4-bit parallel HD44780 bus + V0 contrast pin', colorHex: '#22c55e' },
    ],
    applicationsFa: ['نمایش زنده سنسورها، گراف و منوهای تعاملی در IoT', 'نمایشگر متنی خوانا در دستگاه‌های آزمایشگاهی (LCD 16×4)', 'داشبورد کم‌مصرف با سیم‌کشی تنها ۴ سیم (OLED I2C)'],
    applicationsEn: ['Live telemetry, waveform plots & interactive IoT menus', 'High-contrast alphanumeric lab instrument readouts', 'Ultra-clean 4-wire I2C graphical dashboards'],
    scenarios: [
      { id: 'oled', labelFa: 'OLED (۳۵٪ پیکسل روشن)', labelEn: 'OLED (35% Lit)', tone: 'ok', controls: { displayTech: 0, litPixelsPct: 35, backlightOn: true } },
      { id: 'lcd', labelFa: 'LCD 16×4 (نور پس‌زمینه)', labelEn: 'LCD 16×4 Backlit', tone: 'info', controls: { displayTech: 1, litPixelsPct: 35, backlightOn: true } },
    ],
    comparisonColumns: [
      { key: 'rating', labelFa: 'رزولوشن', labelEn: 'Resolution' },
      { key: 'vmax', labelFa: 'تغذیه', labelEn: 'Supply' },
      { key: 'imax', labelFa: 'حداکثر جریان', labelEn: 'Max I' },
      { key: 'pkg', labelFa: 'رابط', labelEn: 'Interface' },
    ],
    datasheetParams: [
      { id: 'disp-pwr', symbolLtr: '$I_{\\text{OLED}} \\propto \\text{Lit}\\%$', nameFa: 'مصرف متغیر OLED در برابر مصرف ثابت LCD', nameEn: 'Pixel-Proportional OLED vs Constant LCD Current', typicalRangeLtr: 'OLED: 2–20 mA · LCD: ~25 mA constant', explanationFa: 'در OLED پیکسل‌های مشکی کاملاً خاموش‌اند و هیچ جریانی نمی‌کشند؛ اما در LCD نور پس‌زمینه ثابت همیشه روشن است.', explanationEn: 'Black OLED pixels draw zero current, whereas LCD backlights consume constant power regardless of text.', pitfallFa: 'نمایش پس‌زمینه کاملاً سفید روی OLED هم مصرف باتری را ۴ برابر می‌کند و هم عمر دیودهای ارگانیک را کم می‌کند.', pitfallEn: 'Full-white OLED backgrounds quadruple power draw and accelerate organic emitter aging.', formulaLtr: '$I_{\\text{OLED}} = I_{\\text{base}} + \\frac{\\text{Lit}\\%}{100} \\cdot I_{\\text{full}}$' },
      { id: 'disp-i2c', symbolLtr: 'I2C 100/400 kHz', nameFa: 'سرعت باس I2C و نرخ فریم نمایشگر', nameEn: 'I2C Bus Bandwidth & Frame Refresh Rate', typicalRangeLtr: '1024 bytes/frame (128×64 ÷ 8)', explanationFa: 'کل بافر یک صفحه OLED 128×64 دقیقاً ۱۰۲۴ بایت است که در سرعت ۴۰۰ کیلوهرتز ظرف ۲۳ میلی‌ثانیه (~۴۰ FPS) بازنویسی می‌شود.', explanationEn: 'A 128×64 monochrome frame is exactly 1024 bytes, transferring in ~23 ms at 400 kHz Fast-Mode I2C.', pitfallFa: 'در سرعت ۱۰۰ کیلوهرتز پیش‌فرض، نرخ فریم به حدود ۱۰ فریم‌برثانیه محدود می‌شود؛ از Wire.setClock(400000) استفاده کنید.', pitfallEn: 'Standard 100 kHz I2C caps full-screen updates near 10 FPS; enable 400 kHz fast mode for fluid animation.', formulaLtr: '$\\text{Frame Size} = \\frac{128 \\times 64}{8} = 1024\\,\\text{Bytes}$' },
      { id: 'disp-v0', symbolLtr: 'V0 Contrast', nameFa: 'تنظیم کنتراست پایه V0 در LCD کاراکتری', nameEn: 'LCD Character Contrast Pin V0', typicalRangeLtr: '0.4 – 1.2 V optimal on V0', explanationFa: 'اگر ولتاژ V0 بیش از حد بالا باشد صفحه کاملاً خالی و اگر صفر باشد تمام خانه‌ها مربع سیاه می‌شوند.', explanationEn: 'V0 sets liquid-crystal twist bias; too high looks blank, too low shows solid black blocks.', pitfallFa: 'رایج‌ترین دلیل «LCD روشن است ولی چیزی نشان نمی‌دهد» وصل نکردن پتانسیومتر کنتراست به پایه V0 است!', pitfallEn: 'Leaving V0 unconnected makes a working LCD appear completely blank.', formulaLtr: '$V_{\\text{LCD}} = V_{DD} - V_0 \\approx 4.2\\,\\text{V}$' },
      { id: 'disp-addr', symbolLtr: '0x3C / 0x3D', nameFa: 'آدرس‌دهی ۷بیتی I2C و مقاومت Pull-Up', nameEn: '7-Bit I2C Addressing & Pull-Up Sizing', typicalRangeLtr: '0x3C (default) · R_pu = 4.7 kΩ', explanationFa: 'چندین ماژول I2C می‌توانند روی دو سیم مشترک SDA/SCL کار کنند به شرطی که آدرس ۷بیتی متفاوت داشته باشند.', explanationEn: 'Multiple I2C devices share SDA/SCL cleanly as long as each holds a unique 7-bit address.', pitfallFa: 'خازن کابل‌های بلند روی خط I2C لبه‌ها را گرد کرده و ارتباط را قطع می‌کند.', pitfallEn: 'Long unshielded wires add bus capacitance that degrades 400 kHz rise times.', formulaLtr: '$t_r \\approx 0.847 \\cdot R_{\\text{pu}} \\cdot C_{\\text{bus}}$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر نرخ فریم OLED روی باس I2C',
      titleEn: 'OLED I2C Full-Frame Refresh Calculator',
      formulaLtr: '$\\text{FPS}_{\\max} \\approx \\frac{f_{\\text{I2C}}}{9 \\times 1024}$',
      inputs: [{ key: 'khz', labelFa: 'کلاک I2C', labelEn: 'I2C Clock', unitLtr: 'kHz', min: 50, max: 1000, step: 50, defaultValue: 400 }],
      compute: ({ khz = 400 }) => {
        const fps = (khz * 1000) / (9 * 1024);
        const ms = 1000 / Math.max(fps, 0.1);
        return {
          labelFa: 'حداکثر نرخ فریم و زمان ارسال یک صفحه',
          labelEn: 'Max Full-Screen FPS & Transfer Time',
          valueLtr: `${fps.toFixed(1)} FPS  (${ms.toFixed(1)} ms/frame)`,
          noteFa: 'هر بایت در I2C معادل ۹ بیت (۸ بیت داده + ۱ بیت ACK) زمان می‌برد.',
          noteEn: 'Each I2C byte takes 9 clock ticks (8 data bits + 1 ACK bit).',
        };
      },
    },
    guidedTourSteps: DISPLAY_TOUR_STEPS,
    extraQuiz: [
      {
        questionFa: 'چرا یک نمایشگر OLED 0.96" در تم تیره (پس‌زمینه مشکی) جریان بسیار کمتری نسبت به تم روشن می‌کشد؟',
        questionEn: 'Why does a 0.96" OLED draw significantly less current displaying a dark theme than a bright white screen?',
        optionsFa: ['چون پیکسل‌های مشکی در OLED کاملاً خاموش هستند و جریانی مصرف نمی‌کنند', 'چون نور پس‌زمینه OLED در حالت مشکی دو برابر می‌شود', 'چون کلاک I2C متوقف می‌شود', 'چون مقاومت سگمنت تغییر می‌کند'],
        optionsEn: ['Black OLED pixels are physically turned off and draw zero current', 'Backlight doubles', 'I2C clock stops', 'Supply drops to 0 V'],
        correctIndex: 0,
        explanationFa: 'در OLED هر پیکسل دیود نورانی مستقل است؛ خاموش بودن پیکسل مشکی یعنی جریان صفر و کنتراست بی‌نهایت.',
        explanationEn: 'Each OLED pixel is self-emissive, so off (black) pixels consume zero current.',
      },
    ],
  },

  'actuators-servo-relay-buzzer': {
    lessonId: 'actuators-servo-relay-buzzer',
    page2Mode: 'breadboard',
    page2MeterKind: 'scope',
    page2CircuitTitleFa: 'مدار عملگرهای سروو SG90 (PWM)، رله ۵ ولت ایزوله و بازر فعال روی بردبورد',
    page2CircuitTitleEn: 'SG90 Servo PWM, 5V Relay & Active Buzzer Actuator Circuit',
    page2CircuitDescFa: 'بین سروو، رله و بازر جابه‌جا شوید؛ تغییر عرض پالس ۰.۵ تا ۲.۵ میلی‌ثانیه روی زاویه شاخک سروو، جریان بوبین رله و آژیر بازر را زنده ببینید.',
    page2CircuitDescEn: 'Switch between SG90 servo angle PWM (0.5–2.5 ms), 5 V relay coil switching, and active 2.4 kHz buzzer output live on the breadboard.',
    pinout: [
      { pin: 'VCC / GND', roleFa: 'تغذیه ۵ ولت مجزا برای سروو/رله (با زمین مشترک MCU)', roleEn: 'Dedicated 5 V actuator power (sharing common GND with MCU)', colorHex: '#ef4444' },
      { pin: 'PWM / IN / IO', roleFa: 'فرمان کنترلی ۵۰ هرتز سروو یا تریگر دیجیتال رله/بازر', roleEn: '50 Hz PWM signal (servo) or logic trigger (relay/buzzer)', colorHex: '#f59e0b' },
      { pin: 'COM / NO / NC', roleFa: 'کنتاکت‌های ایزوله رله برای کلیدزنی بارهای جریان/ولتاژ بالا', roleEn: 'Galvanically isolated relay contacts for high-power loads', colorHex: '#22c55e' },
    ],
    applicationsFa: ['بازوهای رباتیک و فرمان دقیق زاویه با سروو SG90', 'کلیدزنی بارهای AC و ۲۲۰ ولت ایزوله با رله ۵ ولت', 'آژیر هشدار دما، خطا و تأیید کارت RFID با بازر ۵ ولت'],
    applicationsEn: ['Robotic arms & steering actuators via SG90 servos', 'Isolated AC/high-power switching via 5 V relays', 'Audible alerts & RFID feedback via 5 V buzzers'],
    scenarios: [
      { id: 'srv90', labelFa: 'سروو مرکز ۹۰° (1.5ms)', labelEn: 'Servo 90° (1.5ms)', tone: 'ok', controls: { actuatorMode: 0, pulseWidthMs: 1.5, triggerActive: true }, boardXray: 0.65 },
      { id: 'srv180', labelFa: 'سروو انتها ۱۸۰° (2.5ms)', labelEn: 'Servo 180° (2.5ms)', tone: 'info', controls: { actuatorMode: 0, pulseWidthMs: 2.5, triggerActive: true }, boardXray: 0.65 },
      { id: 'relay', labelFa: 'رله ۵ ولت فعال (ON)', labelEn: '5V Relay Active', tone: 'warn', controls: { actuatorMode: 1, pulseWidthMs: 1.5, triggerActive: true }, boardXray: 0.75 },
    ],
    comparisonColumns: [
      { key: 'rating', labelFa: 'نوع عملگر', labelEn: 'Actuator' },
      { key: 'vmax', labelFa: 'تغذیه', labelEn: 'Supply' },
      { key: 'imax', labelFa: 'جریان تحریک', labelEn: 'Drive I' },
      { key: 'pkg', labelFa: 'پکیج', labelEn: 'Module' },
    ],
    datasheetParams: [
      { id: 'act-pwm', symbolLtr: '0.5 – 2.5 ms @ 50 Hz', nameFa: 'پروتکل زاویه‌دهی پالس ۵۰ هرتز سروو', nameEn: '50 Hz Servo Pulse-Width Position Control', typicalRangeLtr: '0.5 ms (0°) · 1.5 ms (90°) · 2.5 ms (180°)', explanationFa: 'مدار کنترل حلقه بسته داخلی سروو با پتانسیومتر فیدبک، زاویه شفت را دقیقاً متناسب با عرض پالس ورودی قفل می‌کند.', explanationEn: 'Internal closed-loop potentiometer feedback locks horn angle linearly to the 0.5–2.5 ms pulse width.', pitfallFa: 'تغذیه همزمان ۲ سروو از پین ۵ ولت USB آردوینو باعث افت شدید ولتاژ و لرزش یا ریست برد می‌شود.', pitfallEn: 'Powering multiple servos from Arduino’s 5 V pin causes jitter and resets; use an external 5 V supply.', formulaLtr: '$\\theta = \\frac{t_{\\text{pulse}} - 0.5\\,\\text{ms}}{2.0\\,\\text{ms}} \\times 180^\\circ$' },
      { id: 'act-fly', symbolLtr: 'Flyback 1N4007', nameFa: 'دیود هرزگرد بوبین رله (حفاظت قطع القایی)', nameEn: 'Relay Coil Flyback Diode Protection', typicalRangeLtr: 'I_coil ≈ 71 mA (5 V / 70 Ω)', explanationFa: 'بوبین رله یک سلف واقعی است که در لحظه خاموش شدن، اسپایک معکوس بیش از ۱۰۰ ولت تولید می‌کند؛ دیود هرزگرد این انرژی را ایمن تخلیه می‌کند.', explanationEn: 'A relay coil produces >100 V reverse kickback on turn-off unless clamped by an anti-parallel flyback diode.', pitfallFa: 'بستن دیود هرزگرد در جهت اشتباه باعث اتصال‌کوتاه مستقیم منبع تغذیه ۵ ولت می‌شود.', pitfallEn: 'Orient the flyback diode cathode toward +5 V (reverse-biased during normal ON operation).', formulaLtr: '$I_{\\text{coil}} = \\frac{V_{\\text{coil}}}{R_{\\text{coil}}} \\approx \\frac{5\\,\\text{V}}{70\\,\\Omega} = 71.4\\,\\text{mA}$' },
      { id: 'act-iso', symbolLtr: 'COM / NO / NC', nameFa: 'ایزولاسیون کامل کنتاکت قدرت رله', nameEn: 'Galvanic Contact Isolation & Contact Rating', typicalRangeLtr: '10 A @ 250 VAC / 30 VDC', explanationFa: 'مسیر کنتاکت رله کاملاً از مدار کنترلی ۵ ولت جداست و می‌تواند بارهای سنگین AC/DC را بی‌خطر قطع و وصل کند.', explanationEn: 'Mechanical contacts isolate low-voltage logic completely from high-voltage mains loads.', pitfallFa: 'رله مکانیکی برای PWM سریع مناسب نیست (حداکثر چند بار در ثانیه و عمر ۱۰۰ هزار سوییچ).', pitfallEn: 'Never PWM a mechanical relay; use a MOSFET or TRIAC for fast switching.', formulaLtr: '$t_{\\text{operate}} \\approx 5\\text{–}10\\,\\text{ms}$' },
      { id: 'act-buz', symbolLtr: 'Active vs Passive', nameFa: 'تفاوت بازر فعال (نوسان‌ساز داخلی) و پسیو', nameEn: 'Active (Self-Oscillating) vs Passive Buzzer', typicalRangeLtr: 'Active: 2.4 kHz @ 5 V DC', explanationFa: 'بازر فعال با اعمال ساده ۵ ولت DC فوری بوق می‌زند؛ اما بازر پسیو برای تولید نت‌های موسیقی مختلف به موج مربعی (tone) نیاز دارد.', explanationEn: 'Active buzzers sound on plain DC power, while passive piezo buzzers need an external square-wave frequency to play melodies.', pitfallFa: 'بازر فعال قطبی است (+) و اتصال معکوس آن صدا تولید نمی‌کند.', pitfallEn: 'Active buzzers are polarized — check the + marking on the housing.', formulaLtr: '$P_{\\text{buz}} = 5\\,\\text{V} \\times 25\\,\\text{mA} = 125\\,\\text{mW}$' },
    ],
    calculator: {
      titleFa: 'محاسبه‌گر عرض پالس سروو SG90 برای زاویه دلخواه',
      titleEn: 'SG90 Servo Pulse-Width Calculator',
      formulaLtr: '$t_{\\text{pulse}} = 0.5 + \\frac{\\theta}{180^\\circ} \\cdot 2.0\\,\\text{ms}$',
      inputs: [{ key: 'deg', labelFa: 'زاویه هدف سروو', labelEn: 'Target Angle', unitLtr: '°', min: 0, max: 180, step: 5, defaultValue: 90 }],
      compute: ({ deg = 90 }) => {
        const pwMs = 0.5 + (deg / 180) * 2.0;
        const duty = (pwMs / 20) * 100;
        return {
          labelFa: 'عرض پالس و Duty Cycle روی ۵۰ هرتز (T=20ms)',
          labelEn: 'Pulse Width & 50 Hz Duty Cycle',
          valueLtr: `${pwMs.toFixed(2)} ms  ·  Duty = ${duty.toFixed(1)}%`,
          noteFa: 'دوره تناوب استاندارد سروو ۲۰ میلی‌ثانیه (۵۰ هرتز) است.',
          noteEn: 'Standard hobby servos expect a 20 ms (50 Hz) frame period.',
        };
      },
    },
    extraQuiz: [
      {
        questionFa: 'چرا برای کنترل سرعت یک موتور با فرکانس ۱ کیلوهرتز PWM از ماسفت استفاده می‌کنند نه از رله مکانیکی؟',
        questionEn: 'Why is a MOSFET used instead of a mechanical relay for 1 kHz PWM speed control?',
        optionsFa: ['چون رله مکانیکی زمان پاسخ ۵–۱۰ میلی‌ثانیه دارد، با ۱ کیلوهرتز نمی‌چرخد و کنتاکتش فوری فرسوده می‌شود', 'چون رله فقط در DC کار نمی‌کند', 'چون ماسفت ایزولاسیون مکانیکی دارد', 'چون رله به برق نیاز ندارد'],
        optionsEn: ['Mechanical relays take 5–10 ms to switch and wear out rapidly', 'Relays cannot switch DC', 'MOSFETs have mechanical contacts', 'Relays need no power'],
        correctIndex: 0,
        explanationFa: 'رله برای کلیدزنی کم‌فرکانس (چند بار در دقیقه) ساخته شده در حالی که ماسفت میلیون‌ها بار در ثانیه بدون استهلاک سوییچ می‌کند.',
        explanationEn: 'Mechanical contacts are limited to low-Hz switching, whereas MOSFETs switch at kHz–MHz without wear.',
      },
    ],
  },
};

export const ALL_LESSON_ADVANCED_GUIDES: Record<LearningComponentId, LessonAdvancedGuide> = {
  ...(ADVANCED_GUIDES_CORE as Record<LearningComponentId, LessonAdvancedGuide>),
  ...(ADVANCED_GUIDES_EXTENDED as Record<LearningComponentId, LessonAdvancedGuide>),
};

export function getLessonAdvancedGuide(lessonId: LearningComponentId): LessonAdvancedGuide {
  return ALL_LESSON_ADVANCED_GUIDES[lessonId];
}

export function isGuidedTourLesson(lessonId: LearningComponentId): boolean {
  return ALL_LESSON_ADVANCED_GUIDES[lessonId]?.page2Mode === 'guided-tour';
}
