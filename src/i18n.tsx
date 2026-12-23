import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'ar';

const STORAGE_KEY = 'fazal-lang';

const AR: Record<string, string> = {
  // Navigation
  About: 'حول',
  Repairs: 'الإصلاحات',
  'How it works': 'كيف نعمل',
  Help: 'المساعدة',
  'Experience and customer satisfaction': 'الخبرة ورضا العملاء',
  'Explore our service': 'تعرّف على خدماتنا',
  'Common washing machine faults': 'أعطال الغسالات الشائعة',
  'Drainage or spin problems': 'مشاكل التصريف أو العصر',
  'Water leaks': 'تسريب المياه',
  'Drum noise or vibration': 'ضجيج أو اهتزاز الحلة',
  'Automatic washer faults': 'أعطال الغسالات الأوتوماتيكية',
  'Washer types': 'أنواع الغسالات',
  'From pickup to payment': 'من الاستلام حتى الدفع',
  'The repair journey': 'رحلة الإصلاح',
  'Repair checklist': 'قائمة التحضير للإصلاح',
  'Frequently asked questions': 'الأسئلة الشائعة',
  'What to prepare': 'ما الذي تجهّزه',
  'Customer care & contact form': 'خدمة العملاء ونموذج التواصل',
  Search: 'بحث',
  'Search services and FAQs': 'ابحث في الخدمات والأسئلة الشائعة',
  'Try “water leaks” or “pickup”': 'جرّب «تسريب المياه» أو «الاستلام»',
  'Quick links': 'روابط سريعة',
  'No matches. Try “leaks” or “pickup”.': 'لا توجد نتائج. جرّب «تسريب» أو «الاستلام».',
  'Search results: {count}': 'نتائج البحث: {count}',
  'Open menu': 'افتح القائمة',
  'Close menu': 'أغلق القائمة',
  'Prepare for repair': 'جهّز طلب الإصلاح',
  'Main navigation': 'التنقل الرئيسي',
  'Mobile navigation': 'قائمة الجوال',
  'Switch language': 'تغيير اللغة',

  // Hero
  '50+ years': 'أكثر من 50 عامًا',
  'Washing machine': 'إصلاح الغسالات',
  'Repair in Sharjah': 'في الشارقة',
  'Call to book': 'اتصل للحجز',
  WhatsApp: 'واتساب',
  '50+ years of repair experience': 'أكثر من 50 عامًا من خبرة الإصلاح',
  '80%+ customer satisfaction · Flexible pickup and return':
    'رضا عملاء يتجاوز 80% · استلام وإرجاع مرن',
  'Repair journey': 'رحلة الإصلاح',
  'Pickup to payment': 'من الاستلام حتى الدفع',
  Pickup: 'الاستلام',
  Repair: 'الإصلاح',
  Deliver: 'التسليم',
  'We collect your washer in Sharjah.': 'نستلم غسالتك في الشارقة.',
  'We find the fault and fix it after your approval.': 'نحدد العطل ونصلحه بعد موافقتك.',
  'We test it and bring it back to your home.': 'نجرّبها ونعيدها إلى منزلك.',
  'Chat on WhatsApp at {phone}': 'راسلنا على واتساب {phone}',
  'Skip the scroll animation': 'تخطَّ الحركة',

  // Services
  'Washing machine repair in Sharjah': 'إصلاح الغسالات في الشارقة',
  'Washing machine repair': 'إصلاح الغسالة',
  'What’s wrong with your washer?': 'ما مشكلة غسالتك؟',
  'Choose the symptom that best matches your washer.': 'اختر العطل الأقرب لحالة غسالتك.',
  'Won’t drain or spin': 'لا تصرّف أو لا تعصر',
  'Water leak': 'تسريب المياه',
  'Noise or vibration': 'ضجيج أو اهتزاز',
  'Stops or shows an error': 'تتوقف أو يظهر خطأ',
  'Choose a washer problem': 'اختر مشكلة الغسالة',
  'Washer not draining or spinning?': 'الغسالة لا تصرّف أو لا تعصر؟',
  'If clothes come out soaked or water stays in the drum, we check the filter, drain hose, pump, and spin system.':
    'إذا خرجت الملابس مبللة أو بقي الماء في الحلة، نفحص الفلتر وخرطوم التصريف والمضخة ونظام العصر.',
  'Water leak repair': 'إصلاح تسريب المياه',
  'We trace the leak to the hose, door seal, pump, or another connection and explain what needs fixing.':
    'نتتبع التسريب إلى الخرطوم أو إطار الباب أو المضخة أو أي وصلة أخرى ونشرح ما يحتاج إلى إصلاح.',
  'Washing machine drum repair': 'إصلاح حلة الغسالة',
  'If the drum bangs, grinds, or shakes, we check the bearings, supports, and other moving parts before recommending a repair.':
    'إذا كانت الحلة تطرق أو تصدر صريرًا أو تهتز، نفحص المحامل والدعامات والأجزاء المتحركة قبل التوصية بالإصلاح.',
  'Automatic washing machine repair': 'إصلاح الغسالات الأوتوماتيكية',
  "We inspect front-load and top-load automatic washers that won't start, stop mid-cycle, or show an error code.":
    'نفحص الغسالات الأوتوماتيكية الأمامية والعلوية التي لا تعمل أو تتوقف في منتصف الدورة أو تظهر رمز خطأ.',
  'What we check': 'ماذا نفحص',
  'Select the plus button on a card to see the details.':
    'اضغط زر + في البطاقة لعرض التفاصيل.',
  'See what to prepare': 'شاهد ما يجب تجهيزه',
  'Show details: {label}': 'عرض التفاصيل: {label}',
  'Hide details: {label}': 'إخفاء التفاصيل: {label}',

  // Brands
  'Brands we repair': 'الماركات التي نصلحها',
  'Service and repairs across major washing machine brands in Sharjah.':
    'خدمة وإصلاح لأشهر ماركات الغسالات في الشارقة.',

  // Roadmap
  'See how your washing machine repair works in five steps.':
    'تعرّف على خطوات إصلاح غسالتك في خمس خطوات.',
  Updates: 'التحديثات',
  Return: 'الإرجاع',
  Payment: 'الدفع',
  'We identify the fault and fix it once you approve the quote.':
    'نحدد العطل ونصلحه بعد موافقتك على السعر.',
  'We keep you updated on the repair.': 'نبقيك على اطلاع بحالة الإصلاح.',
  'We test your washer and bring it back to you.': 'نجرّب غسالتك ونعيدها إليك.',
  'Review the invoice and pay at handover.': 'راجع الفاتورة وادفع عند التسليم.',
  Start: 'البداية',
  End: 'النهاية',

  // Machine types
  'Choose your washer type': 'اختر نوع غسالتك',
  'Washing machine types': 'أنواع الغسالات',
  'Front-load washers': 'الغسالات الأمامية',
  'Door, drum, and drainage faults': 'أعطال الباب والحلة والتصريف',
  "We check for leaking door seals, cycles that won't finish, and water left in the drum.":
    'نفحص إطار الباب المتسرب والدورات التي لا تكتمل والماء المتبقي في الحلة.',
  'Top-load washers': 'الغسالات العلوية',
  'Filling, agitation, and spin faults': 'أعطال التعبئة والتقليب والعصر',
  'Note whether the washer fills, agitates the clothes, and spins. That helps us narrow down the fault.':
    'لاحظ هل تعبئ الغسالة الماء وتقلّب الملابس وتعصر؛ فهذا يساعدنا في تحديد العطل.',
  'Washer-dryer combos': 'غسالات مع مجفف',
  'Washing or drying problems': 'مشاكل الغسيل أو التجفيف',
  'Tell us where the cycle stops and whether an error code appears on the display.':
    'أخبرنا أين تتوقف الدورة وهل يظهر رمز خطأ على الشاشة.',

  // About + FAQs
  'Experienced washer repair in Sharjah': 'خبرة في إصلاح الغسالات في الشارقة',
  'Years of repair experience': 'سنوات خبرة الإصلاح',
  'Customer satisfaction': 'رضا العملاء',
  'Do you collect and return washers in Sharjah?': 'هل تستلمون الغسالات وتعيدونها في الشارقة؟',
  'Yes. We arrange pickup and return with you. Have your neighbourhood, building access details, and preferred time ready.':
    'نعم. نرتّب الاستلام والإرجاع معك. جهّز اسم منطقتك وتفاصيل الدخول للبناية والوقت المناسب.',
  'Will I get a quote before the repair?': 'هل أحصل على تسعيرة قبل الإصلاح؟',
  'Yes. We inspect the washer, explain the work, and give you a quote. We only start repairs after you approve it.':
    'نعم. نفحص الغسالة ونشرح العمل ونعطيك تسعيرة، ولا نبدأ الإصلاح إلا بعد موافقتك.',
  'How long does a repair take?': 'كم يستغرق الإصلاح؟',
  "It depends on the fault and parts availability. We'll give you an estimate after inspection and let you know if it changes.":
    'يعتمد على العطل وتوفّر قطع الغيار. نعطيك تقديرًا بعد الفحص ونخبرك إذا تغيّر.',
  'What should I do if my washer is leaking?': 'ماذا أفعل إذا كانت الغسالة تسرّب الماء؟',
  "Stop using it. Turn off the water supply only if you can do so safely from a dry area. Don't touch the plug or controls if the area is wet.":
    'توقف عن استخدامها. أغلق مصدر الماء فقط إذا كان ذلك آمنًا من مكان جاف، ولا تلمس القابس أو الأزرار إذا كانت المنطقة مبللة.',
  'When do I pay?': 'متى أدفع؟',
  'You pay at handover, after reviewing the completed work and final invoice. Confirm the payment method with our team beforehand.':
    'تدفع عند التسليم بعد مراجعة العمل المُنجز والفاتورة النهائية. أكّد طريقة الدفع مع فريقنا مسبقًا.',

  // Checklist
  'Before you call': 'قبل الاتصال',
  'Prepare for your repair': 'جهّز طلب الإصلاح',
  'Choose the problem and have these three details ready so the technician can help on the first call.':
    'اختر المشكلة وجهّز هذه التفاصيل الثلاثة ليتمكن الفني من المساعدة من أول اتصال.',
  'This checklist doesn’t send a booking request or take payment.':
    'هذه القائمة لا ترسل طلب حجز ولا تستلم أي دفعة.',
  'What problem have you noticed?': 'ما المشكلة التي لاحظتها؟',
  'What you noticed': 'ما لاحظته',
  'Note whether water stays in the drum, whether the spin starts, and which cycle is affected.':
    'لاحظ هل يبقى الماء في الحلة وهل يبدأ العصر وأي دورة تتأثر.',
  'Note where the water appears and whether it leaks while filling, washing, or draining.':
    'لاحظ مكان ظهور الماء وهل يتسرب أثناء التعبئة أو الغسيل أو التصريف.',
  'Note whether the washer bangs, grinds, or shakes, and when it happens in the cycle.':
    'لاحظ هل تطرق الغسالة أو تصرّ أو تهتز ومتى يحدث ذلك في الدورة.',
  'Write down the exact error code or note which lights come on when you try to start a cycle.':
    'اكتب رمز الخطأ بدقة أو لاحظ الأضواء التي تعمل عند محاولة بدء الدورة.',
  'Make and model': 'الماركة والطراز',
  'Look for the make and model on the washer’s label.':
    'ابحث عن الماركة والطراز على ملصق الغسالة.',
  'Pickup area and time': 'منطقة الاستلام والوقت',
  'Have your Sharjah neighbourhood and preferred pickup time ready.':
    'جهّز اسم منطقتك في الشارقة ووقت الاستلام المفضل.',
  'Ready to call': 'جاهز للاتصال',
  '{done} of {total} ready': '{done} من {total} جاهزة',
  'Call the shop': 'اتصل بالورشة',

  // Customer care
  'Customer care': 'خدمة العملاء',
  'How can we help your washer?': 'كيف نساعد غسالتك؟',
  'Send us the details below and we’ll arrange pickup in Sharjah. Prefer to talk? Call, WhatsApp, or email us directly.':
    'أرسل لنا التفاصيل أدناه وسنرتّب الاستلام في الشارقة. تفضّل التحدث؟ اتصل بنا أو راسلنا على واتساب أو البريد الإلكتروني.',
  'Google Map showing Fazal A/C Shop, Al Shahba, Sharjah':
    'خريطة جوجل تُظهر فضل لصيانة المكيفات، الشهباء، الشارقة',
  'Get directions': 'الاتجاهات',
  'Send a repair request': 'أرسل طلب إصلاح',
  'Fields marked * are needed so we can call you back.':
    'الحقول المعلّمة بـ * ضرورية لنتمكن من معاودة الاتصال بك.',
  'Your name *': 'الاسم *',
  'e.g. Ahmed Khan': 'مثال: أحمد خان',
  'Phone / WhatsApp *': 'الهاتف / واتساب *',
  'Area in Sharjah': 'المنطقة في الشارقة',
  'e.g. Al Shahba': 'مثال: الشهباء',
  'Washer type': 'نوع الغسالة',
  'Select washer type (optional)': 'اختر نوع الغسالة (اختياري)',
  'Front-load washer': 'غسالة أمامية',
  'Top-load washer': 'غسالة علوية',
  'Washer-dryer combo': 'غسالة مع مجفف',
  'Not sure': 'لا أعرف',
  'What’s wrong with your washer? *': 'ما مشكلة الغسالة؟ *',
  'e.g. Not draining, leaking from the bottom, or showing error code E03':
    'مثال: لا تصرّف، تسريب من الأسفل، أو ظهور رمز الخطأ E03',
  'Send request on WhatsApp': 'أرسل الطلب عبر واتساب',
  'Prefer email?': 'تفضّل البريد الإلكتروني؟',
  'Send these details to': 'أرسل هذه التفاصيل إلى',
  'We only use these details to help with your repair. This form opens WhatsApp or your email app — nothing is stored on this website.':
    'نستخدم هذه التفاصيل فقط للمساعدة في إصلاح غسالتك. يفتح هذا النموذج واتساب أو تطبيق البريد لديك، ولا يُخزَّن أي شيء على هذا الموقع.',
  'Please enter your name.': 'يرجى إدخال الاسم.',
  'Enter a phone or WhatsApp number we can reach you on.':
    'أدخل رقم هاتف أو واتساب يمكننا التواصل عليه.',
  'Tell us briefly what the washer is doing.': 'أخبرنا باختصار ما الذي تفعله الغسالة.',
  'Your request is ready': 'طلبك جاهز',
  'We opened WhatsApp with your details — press send there to reach our team. If nothing opened, use one of the buttons below.':
    'فتحنا واتساب مع تفاصيلك — اضغط إرسال هناك للوصول إلى فريقنا. إذا لم يُفتح شيء فاستخدم أحد الأزرار أدناه.',
  'Send on WhatsApp': 'أرسل عبر واتساب',
  'Send by email': 'أرسل بالبريد الإلكتروني',
  'Call instead': 'اتصل بدلًا من ذلك',
  'Edit my request': 'تعديل طلبي',
  'Hello Fazal A/C Shop, I need washing machine repair in Sharjah.':
    'مرحبًا فضل لصيانة المكيفات، أحتاج إلى إصلاح غسالة في الشارقة.',
  'Name:': 'الاسم:',
  'Phone:': 'الهاتف:',
  'Area:': 'المنطقة:',
  'Washer type:': 'نوع الغسالة:',
  'Problem:': 'المشكلة:',
  'Washing machine repair request': 'طلب إصلاح غسالة',

  // Footer
  'Washing machine repair in Sharjah, UAE': 'إصلاح الغسالات في الشارقة، الإمارات',

  // Assistant widget
  'Fazal Assistant': 'مساعد فضل',
  'Text & voice · Sharjah': 'نص وصوت · الشارقة',
  Chat: 'محادثة',
  Voice: 'صوت',
  'Ask by text or voice in English, Urdu, Hindi, or Arabic.':
    'اسأل كتابةً أو صوتًا بالإنجليزية أو الأردية أو الهندية أو العربية.',
  "My washer isn't draining": 'غسالتي لا تصرّف',
  'How does pickup & payment work?': 'كيف يتم الاستلام والدفع؟',
  'Water is leaking from the bottom': 'هناك تسريب مياه من الأسفل',
  'Start voice talk': 'ابدأ المحادثة الصوتية',
  'Message Fazal Assistant…': 'اكتب رسالة إلى مساعد فضل…',
  'Voice reply on': 'الرد الصوتي مفعّل',
  'Voice reply off': 'الرد الصوتي متوقف',
  Listen: 'استمع',
  Stop: 'إيقاف',
  'Loading audio…': 'جارٍ تحميل الصوت…',
  'New conversation': 'محادثة جديدة',
  'Close assistant': 'إغلاق المساعد',
  'Dismiss error': 'إغلاق',
  'Record a voice message': 'سجّل رسالة صوتية',
  'Record voice message': 'تسجيل رسالة صوتية',
  'Send message': 'إرسال الرسالة',
  'Open voice talk mode': 'فتح المحادثة الصوتية',
  Call: 'اتصال',
  'English, Urdu, Hindi & Arabic': 'الإنجليزية والأردية والهندية والعربية',
  'Ask anything about your washing machine fault, pickup, or repair quote in Sharjah.':
    'اسأل عن عطل غسالتك أو الاستلام أو تسعيرة الإصلاح في الشارقة.',
  'You:': 'أنت:',
  'Fazal:': 'فضل:',
  'Tap mic to speak': 'اضغط الميكروفون للتحدث',
  'Listening… {time}': 'جارٍ الاستماع… {time}',
  'Thinking…': 'جارٍ التفكير…',
  'Speaking… tap to stop': 'يتحدث… اضغط للإيقاف',
  'Start speaking': 'ابدأ التحدث',
  'Stop recording and send': 'أوقف التسجيل وأرسل',
  'Stop assistant voice': 'أوقف صوت المساعد',
  'Cancel recording': 'إلغاء التسجيل',
  'Stop speaking': 'إيقاف الصوت',
  'Reset conversation': 'محادثة جديدة',
  'Switch to text chat': 'التحويل إلى المحادثة الكتابية',
  'Cancel voice recording': 'إلغاء تسجيل الصوت',
  'Send voice message': 'إرسال الرسالة الصوتية',
  Message: 'رسالة',
};

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (text: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nValue>({
  lang: 'en',
  setLang: () => {},
  t: (text) => text,
});

function readStoredLang(): Lang {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'ar' ? 'ar' : 'en';
  } catch {
    return 'en';
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() =>
    typeof window === 'undefined' ? 'en' : readStoredLang()
  );

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang === 'ar' ? 'ar' : 'en-AE';
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // storage can be unavailable in private mode; the toggle still works for this visit
    }
  }, [lang]);

  const t = useCallback(
    (text: string, vars?: Record<string, string | number>) => {
      const template = lang === 'ar' ? (AR[text] ?? text) : text;
      if (!vars) return template;
      return Object.entries(vars).reduce(
        (result, [key, value]) => result.replaceAll(`{${key}}`, String(value)),
        template
      );
    },
    [lang]
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
