import type { LanguageCode } from '../types';

export interface LanguageOption {
  code: LanguageCode;
  name: string;
  nativeName: string;
  speechLocale: string;
  rtl?: boolean;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English', speechLocale: 'en-IN' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', speechLocale: 'ta-IN' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', speechLocale: 'hi-IN' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', speechLocale: 'te-IN' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', speechLocale: 'ml-IN' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', speechLocale: 'kn-IN' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', speechLocale: 'bn-IN' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', speechLocale: 'mr-IN' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', speechLocale: 'gu-IN' },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', speechLocale: 'pa-IN' },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', speechLocale: 'or-IN' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', speechLocale: 'ur-IN', rtl: true },
];

export interface TranslationPack {
  brand: string;
  navHome: string;
  navWallet: string;
  navSend: string;
  navReceive: string;
  navScanQr: string;
  navMyQr: string;
  navHistory: string;
  navCards: string;
  navScamAlerts: string;
  navConverter: string;
  navOffline: string;
  navAnalytics: string;
  navNotifications: string;
  navProfile: string;
  navAccessibility: string;
  navLanguages: string;
  navAdmin: string;
  walletBalance: string;
  addMoney: string;
  sendMoney: string;
  receiveMoney: string;
  scanQr: string;
  voiceAssistant: string;
  recentTransactions: string;
  pendingConfirmations: string;
  confirmReceipt: string;
  blueTickLabel: string;
  greenTickLabel: string;
  riskSafe: string;
  riskWarning: string;
  riskHigh: string;
  riskBlockedMsg: string;
  enterPinPrompt: string;
  paymentSuccessTitle: string;
  paymentSuccessSub: string;
  demoDisclaimer: string;
  voiceNeverAutoPay: string;
  logout: string;
  searchPlaceholder: string;
  continueBtn: string;
  cancelBtn: string;
  analyzeRiskBtn: string;
  confirmAndPayBtn: string;
}

const EN: TranslationPack = {
  brand: 'AccessiblePay AI',
  navHome: 'Dashboard',
  navWallet: 'Wallet',
  navSend: 'Send Money',
  navReceive: 'Receive',
  navScanQr: 'Scan QR',
  navMyQr: 'My QR Code',
  navHistory: 'History',
  navCards: 'Cards',
  navScamAlerts: 'Scam Alerts',
  navConverter: 'Currency',
  navOffline: 'Offline Queue',
  navAnalytics: 'Analytics',
  navNotifications: 'Alerts',
  navProfile: 'Profile',
  navAccessibility: 'Accessibility',
  navLanguages: 'Languages',
  navAdmin: 'Admin Console',
  walletBalance: 'Demo Wallet Balance',
  addMoney: 'Add Demo Money',
  sendMoney: 'Send Money',
  receiveMoney: 'Receive Money',
  scanQr: 'Scan QR',
  voiceAssistant: 'Voice Assistant',
  recentTransactions: 'Recent Transactions',
  pendingConfirmations: 'Pending Confirmations',
  confirmReceipt: 'Confirm Receipt',
  blueTickLabel: 'Blue Tick · Sent (Awaiting Receiver Confirmation)',
  greenTickLabel: 'Green Tick · Confirmed by Receiver',
  riskSafe: 'SAFE',
  riskWarning: 'WARNING',
  riskHigh: 'HIGH RISK',
  riskBlockedMsg: 'This demo transfer was blocked automatically for your safety.',
  enterPinPrompt: 'Enter your payment PIN to authorize this demo transfer',
  paymentSuccessTitle: 'Payment Sent Successfully',
  paymentSuccessSub: 'Blue Tick recorded. It turns into a Green Tick once the receiver confirms.',
  demoDisclaimer: 'Demo wallet prototype using simulated INR balances. Not connected to real banks, UPI, or NPCI networks.',
  voiceNeverAutoPay: 'Voice commands never send money automatically. You must confirm and enter your PIN.',
  logout: 'Sign Out',
  searchPlaceholder: 'Search mobile number, name, or transaction ID...',
  continueBtn: 'Continue',
  cancelBtn: 'Cancel',
  analyzeRiskBtn: 'Run AI Risk Check',
  confirmAndPayBtn: 'Confirm & Pay',
};

const PARTIAL_TRANSLATIONS: Record<Exclude<LanguageCode, 'en'>, Partial<TranslationPack>> = {
  ta: {
    navHome: 'முகப்பு',
    navWallet: 'வாலட்',
    navSend: 'பணம் அனுப்பு',
    navReceive: 'பணம் பெறு',
    navScanQr: 'QR ஸ்கேன்',
    navMyQr: 'என் QR',
    navHistory: 'வரலாறு',
    navCards: 'அட்டைகள்',
    navScamAlerts: 'மோசடி எச்சரிக்கை',
    navConverter: 'நாணய மாற்றி',
    navOffline: 'ஆஃப்லைன்',
    navAnalytics: 'பகுப்பாய்வு',
    navNotifications: 'அறிவிப்புகள்',
    navProfile: 'சுயவிவரம்',
    navAccessibility: 'அணுகல்தன்மை',
    navLanguages: 'மொழிகள்',
    navAdmin: 'நிர்வாகி',
    walletBalance: 'டெமோ வாலட் இருப்பு',
    addMoney: 'பணம் சேர்க்க',
    sendMoney: 'பணம் அனுப்புக',
    receiveMoney: 'பணம் பெறுக',
    scanQr: 'QR ஸ்கேன்',
    voiceAssistant: 'குரல் உதவியாளர்',
    recentTransactions: 'சமீபத்திய பரிவர்த்தனைகள்',
    pendingConfirmations: 'உறுதிப்படுத்தல் நிலுவை',
    confirmReceipt: 'பெற்றதை உறுதிப்படுத்து',
    blueTickLabel: 'நீல டிக் · அனுப்பப்பட்டது (பெறுநர் உறுதிப்படுத்தல் காத்திருப்பு)',
    greenTickLabel: 'பச்சை டிக் · பெறுநரால் உறுதிப்படுத்தப்பட்டது',
    riskSafe: 'பாதுகாப்பானது',
    riskWarning: 'எச்சரிக்கை',
    riskHigh: 'அதிக ஆபத்து',
    riskBlockedMsg: 'உங்கள் பாதுகாப்பிற்காக இந்த டெமோ பரிமாற்றம் தானாகவே தடுக்கப்பட்டது.',
    enterPinPrompt: 'பரிமாற்றத்தை அங்கீகரிக்க உங்கள் PIN எண்ணை உள்ளிடவும்',
    paymentSuccessTitle: 'பணம் வெற்றிகரமாக அனுப்பப்பட்டது',
    paymentSuccessSub: 'நீல டிக் பதிவு செய்யப்பட்டது. பெறுநர் உறுதிப்படுத்தியவுடன் பச்சை டிக் ஆக மாறும்.',
    voiceNeverAutoPay: 'குரல் கட்டளைகள் தானாக பணத்தை அனுப்பாது. உறுதிப்படுத்தல் மற்றும் PIN அவசியம்.',
    logout: 'வெளியேறு',
    continueBtn: 'தொடர்க',
    cancelBtn: 'ரத்து செய்',
    analyzeRiskBtn: 'AI ஆபத்து ஆய்வு',
    confirmAndPayBtn: 'உறுதிப்படுத்தி செலுத்து',
  },
  hi: {
    navHome: 'डैशबोर्ड',
    navWallet: 'वॉलेट',
    navSend: 'पैसे भेजें',
    navReceive: 'प्राप्त करें',
    navScanQr: 'QR स्कैन',
    navMyQr: 'मेरा QR',
    navHistory: 'इतिहास',
    navCards: 'कार्ड',
    navScamAlerts: 'धोखाधड़ी अलर्ट',
    navConverter: 'मुद्रा परिवर्तक',
    navOffline: 'ऑफ़लाइन',
    navAnalytics: 'विश्लेषण',
    navNotifications: 'अलर्ट',
    navProfile: 'प्रोफ़ाइल',
    navAccessibility: 'सुगम्यता',
    navLanguages: 'भाषाएं',
    navAdmin: 'एडमिन',
    walletBalance: 'डेमो वॉलेट बैलेंस',
    addMoney: 'पैसे जोड़ें',
    sendMoney: 'पैसे भेजें',
    receiveMoney: 'पैसे प्राप्त करें',
    voiceAssistant: 'वॉइस असिस्टेंट',
    recentTransactions: 'हाल के लेनदेन',
    pendingConfirmations: 'पुष्टि लंबित',
    confirmReceipt: 'प्राप्ति की पुष्टि करें',
    blueTickLabel: 'नीला टिक · भेजा गया (प्राप्तकर्ता की पुष्टि बाकी)',
    greenTickLabel: 'हरा टिक · प्राप्तकर्ता द्वारा पुष्टि की गई',
    riskSafe: 'सुरक्षित',
    riskWarning: 'चेतावनी',
    riskHigh: 'उच्च जोखिम',
    riskBlockedMsg: 'आपकी सुरक्षा के लिए यह डेमो ट्रांसफ़र रोक दिया गया है।',
    enterPinPrompt: 'इस डेमो भुगतान को प्रमाणित करने के लिए अपना PIN दर्ज करें',
    paymentSuccessTitle: 'भुगतान सफलतापूर्वक भेजा गया',
    paymentSuccessSub: 'नीला टिक दर्ज हो गया है। प्राप्तकर्ता द्वारा पुष्टि होने पर यह हरा टिक बन जाएगा।',
    voiceNeverAutoPay: 'वॉइस कमांड कभी भी अपने आप पैसे नहीं भेजते। PIN और पुष्टि अनिवार्य है।',
    logout: 'लॉग आउट',
    continueBtn: 'आगे बढ़ें',
    cancelBtn: 'रद्द करें',
    analyzeRiskBtn: 'AI जोखिम जांच',
    confirmAndPayBtn: 'पुष्टि और भुगतान करें',
  },
  te: {
    navHome: 'డ్యాష్‌బోర్డ్',
    navWallet: 'వాలెట్',
    navSend: 'డబ్బు పంపండి',
    navReceive: 'స్వీకరించండి',
    navHistory: 'చరిత్ర',
    navAccessibility: 'అందుబాటు',
    navLanguages: 'భాషలు',
    walletBalance: 'డెమో వాలెట్ బ్యాలెన్స్',
    voiceAssistant: 'వాయిస్ అసిస్టెంట్',
    confirmReceipt: 'స్వీకరణను నిర్ధారించండి',
    riskSafe: 'సురక్షితం',
    riskWarning: 'హెచ్చరిక',
    riskHigh: 'అధిక ప్రమాదం',
    logout: 'సైన్ అవుట్',
  },
  ml: {
    navHome: 'ഡാഷ്‌ബോർഡ്',
    navWallet: 'വാലറ്റ്',
    navSend: 'പണം അയയ്ക്കുക',
    navReceive: 'സ്വീകരിക്കുക',
    navHistory: 'ചരിത്രം',
    navAccessibility: 'പ്രവേശനക്ഷമത',
    navLanguages: 'ഭാഷകൾ',
    walletBalance: 'ഡെമോ വാലറ്റ് ബാലൻസ്',
    voiceAssistant: 'വോയ്‌സ് അസിസ്റ്റന്റ്',
    confirmReceipt: 'ലഭിച്ചതായി സ്ഥിരീകരിക്കുക',
    riskSafe: 'സുരക്ഷിതം',
    riskWarning: 'മുന്നറിയിപ്പ്',
    riskHigh: 'ഉയർന്ന അപകടസാധ്യത',
    logout: 'പുറത്തുകടക്കുക',
  },
  kn: {
    navHome: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    navWallet: 'ವ್ಯಾಲೆಟ್',
    navSend: 'ಹಣ ಕಳುಹಿಸಿ',
    navReceive: 'ಸ್ವೀಕರಿಸಿ',
    navHistory: 'ಇತಿಹಾಸ',
    navLanguages: 'ಭಾಷೆಗಳು',
    walletBalance: 'ಡೆಮೊ ವ್ಯಾಲೆಟ್ ಬ್ಯಾಲೆನ್ಸ್',
    voiceAssistant: 'ಧ್ವನಿ ಸಹಾಯಕ',
    riskSafe: 'ಸುರಕ್ಷಿತ',
    riskWarning: 'ಎಚ್ಚರಿಕೆ',
    riskHigh: 'ಹೆಚ್ಚಿನ ಅಪಾಯ',
  },
  bn: {
    navHome: 'ড্যাশবোর্ড',
    navWallet: 'ওয়ালেট',
    navSend: 'টাকা পাঠান',
    navReceive: 'গ্রহণ করুন',
    navHistory: 'ইতিহাস',
    navLanguages: 'ভাষা',
    walletBalance: 'ডেমো ওয়ালেট ব্যালেন্স',
    voiceAssistant: 'ভয়েস সহকারী',
    riskSafe: 'নিরাপদ',
    riskWarning: 'সতর্কতা',
    riskHigh: 'উচ্চ ঝুঁকি',
  },
  mr: {
    navHome: 'डॅशबोर्ड',
    navWallet: 'वॉलेट',
    navSend: 'पैसे पाठवा',
    navReceive: 'स्वीकारा',
    navHistory: 'इतिहास',
    navLanguages: 'भाषा',
    walletBalance: 'डेमो वॉलेट शिल्लक',
    voiceAssistant: 'व्हॉइस असिस्टंट',
    riskSafe: 'सुरक्षित',
    riskWarning: 'इशारा',
    riskHigh: 'उच्च धोका',
  },
  gu: {
    navHome: 'ડેશબોર્ડ',
    navWallet: 'વોલેટ',
    navSend: 'પૈસા મોકલો',
    navReceive: 'મેળવો',
    navHistory: 'ઇતિહાસ',
    navLanguages: 'ભાષાઓ',
    walletBalance: 'ડેમો વોલેટ બેલેન્સ',
    riskSafe: 'સુરક્ષિત',
    riskWarning: 'ચેતવણી',
    riskHigh: 'ઉચ્ચ જોખમ',
  },
  pa: {
    navHome: 'ਡੈਸ਼ਬੋਰਡ',
    navWallet: 'ਵਾਲਿਟ',
    navSend: 'ਪੈਸੇ ਭੇਜੋ',
    navReceive: 'ਪ੍ਰਾਪਤ ਕਰੋ',
    navHistory: 'ਇਤਿਹਾਸ',
    navLanguages: 'ਭਾਸ਼ਾਵਾਂ',
    walletBalance: 'ਡੈਮੋ ਵਾਲਿਟ ਬੈਲੇਂਸ',
    riskSafe: 'ਸੁਰੱਖਿਅਤ',
    riskWarning: 'ਚੇਤਾਵਨੀ',
    riskHigh: 'ਉੱਚ ਖਤਰਾ',
  },
  or: {
    navHome: 'ଡ୍ୟାଶବୋର୍ଡ',
    navWallet: 'ୱାଲେଟ',
    navSend: 'ଟଙ୍କା ପଠାନ୍ତୁ',
    navReceive: 'ଗ୍ରହଣ କରନ୍ତୁ',
    navHistory: 'ଇତିହାସ',
    navLanguages: 'ଭାଷା',
    walletBalance: 'ଡେମୋ ୱାଲେଟ ବାଲାନ୍ସ',
    riskSafe: 'ସୁରକ୍ଷିତ',
  },
  ur: {
    navHome: 'ڈیش بورڈ',
    navWallet: 'والیٹ',
    navSend: 'پیسے بھیجیں',
    navReceive: 'وصول کریں',
    navHistory: 'تاریخچہ',
    navLanguages: 'زبانیں',
    walletBalance: 'ڈیمو والیٹ بیلنس',
    voiceAssistant: 'وائس اسسٹنٹ',
    riskSafe: 'محفوظ',
    riskWarning: 'انتباہ',
    riskHigh: 'زیادہ خطرہ',
    logout: 'لاگ آؤٹ',
  },
};

export function getTranslations(code: LanguageCode): TranslationPack {
  if (code === 'en') return EN;
  return { ...EN, ...(PARTIAL_TRANSLATIONS[code] || {}) };
}

export function getSpeechLocale(code: LanguageCode): string {
  return LANGUAGES.find((l) => l.code === code)?.speechLocale || 'en-IN';
}

export function isRtlLanguage(code: LanguageCode): boolean {
  return Boolean(LANGUAGES.find((l) => l.code === code)?.rtl);
}
