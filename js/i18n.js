// Interface in English, Hindi and Punjabi. Career facts (names, courses, numbers) stay in English, because
// that's how colleges, exams and job ads name them; everything a student reads to get there is translated.
export const LANGS = { en: "EN", hi: "हिं", pa: "ਪੰ" };

const T = {
  nav_galaxy: { en: "Galaxy", hi: "गैलेक्सी", pa: "ਗਲੈਕਸੀ" },
  nav_browse: { en: "All careers", hi: "सभी करियर", pa: "ਸਾਰੇ ਕਰੀਅਰ" },
  nav_compare: { en: "Compare", hi: "तुलना", pa: "ਤੁਲਨਾ" },
  nav_quiz: { en: "Take the quiz", hi: "क्विज़ दें", pa: "ਕਵਿਜ਼ ਦਿਓ" },
  tagline: { en: "Every path, before you take it.", hi: "हर रास्ता, चलने से पहले।", pa: "ਹਰ ਰਾਹ, ਤੁਰਨ ਤੋਂ ਪਹਿਲਾਂ।" },

  hero_title: { en: "See every path <em>before</em> you take it.", hi: "हर रास्ता देखें, उस पर <em>चलने से पहले</em>।", pa: "ਹਰ ਰਾਹ ਵੇਖੋ, ਉਸ 'ਤੇ <em>ਤੁਰਨ ਤੋਂ ਪਹਿਲਾਂ</em>।" },
  hero_sub: { en: "{n} careers after Class 10 and 12, with the real years, cost, entrance exams, salary, and a Plan B for each.", hi: "10वीं और 12वीं के बाद {n} करियर: असली साल, खर्चा, प्रवेश परीक्षाएँ, सैलरी, और हर एक के लिए Plan B।", pa: "10ਵੀਂ ਅਤੇ 12ਵੀਂ ਤੋਂ ਬਾਅਦ {n} ਕਰੀਅਰ: ਅਸਲ ਸਾਲ, ਖਰਚਾ, ਦਾਖ਼ਲਾ ਪ੍ਰੀਖਿਆਵਾਂ, ਤਨਖਾਹ, ਅਤੇ ਹਰ ਇੱਕ ਲਈ Plan B।" },
  cta_quiz: { en: "Find my path · 2 min", hi: "मेरा रास्ता खोजें · 2 मिनट", pa: "ਮੇਰਾ ਰਾਹ ਲੱਭੋ · 2 ਮਿੰਟ" },
  cta_describe: { en: "✨ Describe yourself", hi: "✨ अपने बारे में लिखें", pa: "✨ ਆਪਣੇ ਬਾਰੇ ਲਿਖੋ" },
  stat_careers: { en: "careers mapped", hi: "करियर", pa: "ਕਰੀਅਰ" },
  stat_steps: { en: "courses and steps", hi: "कोर्स और कदम", pa: "ਕੋਰਸ ਅਤੇ ਕਦਮ" },
  stat_exams: { en: "entrance exams", hi: "प्रवेश परीक्षाएँ", pa: "ਦਾਖ਼ਲਾ ਪ੍ਰੀਖਿਆਵਾਂ" },
  stat_free: { en: "free, no sign-up", hi: "मुफ़्त, साइन-अप नहीं", pa: "ਮੁਫ਼ਤ, ਸਾਈਨ-ਅੱਪ ਨਹੀਂ" },
  how: { en: "How it works", hi: "यह कैसे काम करता है", pa: "ਇਹ ਕਿਵੇਂ ਕੰਮ ਕਰਦਾ ਹੈ" },
  how1_t: { en: "1 · Tell us about you", hi: "1 · अपने बारे में बताएँ", pa: "1 · ਆਪਣੇ ਬਾਰੇ ਦੱਸੋ" },
  how1: { en: "Your stream, what you enjoy, your budget and how you feel about tough exams.", hi: "आपकी स्ट्रीम, आपको क्या पसंद है, आपका बजट और कठिन परीक्षाओं के बारे में आपकी राय।", pa: "ਤੁਹਾਡੀ ਸਟ੍ਰੀਮ, ਤੁਹਾਨੂੰ ਕੀ ਪਸੰਦ ਹੈ, ਤੁਹਾਡਾ ਬਜਟ ਅਤੇ ਔਖੀਆਂ ਪ੍ਰੀਖਿਆਵਾਂ ਬਾਰੇ ਤੁਹਾਡੀ ਰਾਇ।" },
  how2_t: { en: "2 · See your best matches", hi: "2 · अपने सबसे अच्छे मैच देखें", pa: "2 · ਆਪਣੇ ਸਭ ਤੋਂ ਵਧੀਆ ਮੇਲ ਵੇਖੋ" },
  how2: { en: "Every match shows exactly why: interest, budget, years, exams, job type.", hi: "हर मैच साफ़ बताता है क्यों: रुचि, बजट, साल, परीक्षाएँ, नौकरी का प्रकार।", pa: "ਹਰ ਮੇਲ ਸਾਫ਼ ਦੱਸਦਾ ਹੈ ਕਿਉਂ: ਰੁਚੀ, ਬਜਟ, ਸਾਲ, ਪ੍ਰੀਖਿਆਵਾਂ, ਨੌਕਰੀ ਦੀ ਕਿਸਮ।" },
  how3_t: { en: "3 · Explore the whole road", hi: "3 · पूरा रास्ता देखें", pa: "3 · ਪੂਰਾ ਰਾਹ ਵੇਖੋ" },
  how3: { en: "The cheapest and fastest route, what it costs, what it pays, and your Plan B.", hi: "सबसे सस्ता और सबसे तेज़ रास्ता, खर्चा, कमाई, और आपका Plan B।", pa: "ਸਭ ਤੋਂ ਸਸਤਾ ਅਤੇ ਸਭ ਤੋਂ ਤੇਜ਼ ਰਾਹ, ਖਰਚਾ, ਕਮਾਈ, ਅਤੇ ਤੁਹਾਡਾ Plan B।" },

  step1: { en: "Step 1", hi: "कदम 1", pa: "ਕਦਮ 1" },
  q_stage: { en: "Where are you right now?", hi: "आप अभी कहाँ हैं?", pa: "ਤੁਸੀਂ ਹੁਣ ਕਿੱਥੇ ਹੋ?" },
  stage10: { en: "In Class 10", hi: "10वीं कक्षा में", pa: "10ਵੀਂ ਜਮਾਤ ਵਿੱਚ" },
  stage10_sub: { en: "Choosing a stream", hi: "स्ट्रीम चुन रहे हैं", pa: "ਸਟ੍ਰੀਮ ਚੁਣ ਰਹੇ ਹੋ" },
  stage11: { en: "In Class 11 or 12", hi: "11वीं या 12वीं में", pa: "11ਵੀਂ ਜਾਂ 12ਵੀਂ ਵਿੱਚ" },
  stage12: { en: "Finished Class 12", hi: "12वीं पूरी हो गई", pa: "12ਵੀਂ ਪੂਰੀ ਹੋ ਗਈ" },
  your_stream: { en: "Your stream", hi: "आपकी स्ट्रीम", pa: "ਤੁਹਾਡੀ ਸਟ੍ਰੀਮ" },
  q_stream: { en: "Which stream are you in?", hi: "आप किस स्ट्रीम में हैं?", pa: "ਤੁਸੀਂ ਕਿਹੜੀ ਸਟ੍ਰੀਮ ਵਿੱਚ ਹੋ?" },
  interests_k: { en: "Interests · {i} of {n}", hi: "रुचियाँ · {n} में से {i}", pa: "ਰੁਚੀਆਂ · {n} ਵਿੱਚੋਂ {i}" },
  q_enjoy: { en: "Would you enjoy {x}?", hi: "क्या आपको {x} पसंद आएगा?", pa: "ਕੀ ਤੁਹਾਨੂੰ {x} ਪਸੰਦ ਆਵੇਗਾ?" },
  yes: { en: "Yes", hi: "हाँ", pa: "ਹਾਂ" },
  maybe: { en: "Maybe", hi: "शायद", pa: "ਸ਼ਾਇਦ" },
  no: { en: "No", hi: "नहीं", pa: "ਨਹੀਂ" },
  back: { en: "← Back", hi: "← पीछे", pa: "← ਪਿੱਛੇ" },

  // the 12 interest items, in quiz order
  i0: { en: "fixing or building things with your hands", hi: "हाथों से चीज़ें ठीक करना या बनाना", pa: "ਹੱਥਾਂ ਨਾਲ ਚੀਜ਼ਾਂ ਠੀਕ ਕਰਨਾ ਜਾਂ ਬਣਾਉਣਾ" },
  i1: { en: "working outdoors or with machines", hi: "बाहर या मशीनों के साथ काम करना", pa: "ਬਾਹਰ ਜਾਂ ਮਸ਼ੀਨਾਂ ਨਾਲ ਕੰਮ ਕਰਨਾ" },
  i2: { en: "solving puzzles and figuring out how things work", hi: "पहेलियाँ सुलझाना और समझना कि चीज़ें कैसे काम करती हैं", pa: "ਬੁਝਾਰਤਾਂ ਹੱਲ ਕਰਨਾ ਅਤੇ ਸਮਝਣਾ ਕਿ ਚੀਜ਼ਾਂ ਕਿਵੇਂ ਕੰਮ ਕਰਦੀਆਂ ਹਨ" },
  i3: { en: "doing experiments or research", hi: "प्रयोग या रिसर्च करना", pa: "ਪ੍ਰਯੋਗ ਜਾਂ ਖੋਜ ਕਰਨਾ" },
  i4: { en: "drawing, designing or writing", hi: "ड्रॉइंग, डिज़ाइन या लिखना", pa: "ਡਰਾਇੰਗ, ਡਿਜ਼ਾਈਨ ਜਾਂ ਲਿਖਣਾ" },
  i5: { en: "making videos, music or performing", hi: "वीडियो, संगीत बनाना या परफ़ॉर्म करना", pa: "ਵੀਡੀਓ, ਸੰਗੀਤ ਬਣਾਉਣਾ ਜਾਂ ਪਰਫ਼ਾਰਮ ਕਰਨਾ" },
  i6: { en: "teaching or explaining things to friends", hi: "दोस्तों को पढ़ाना या चीज़ें समझाना", pa: "ਦੋਸਤਾਂ ਨੂੰ ਪੜ੍ਹਾਉਣਾ ਜਾਂ ਗੱਲਾਂ ਸਮਝਾਉਣਾ" },
  i7: { en: "caring for people or animals", hi: "लोगों या जानवरों की देखभाल करना", pa: "ਲੋਕਾਂ ਜਾਂ ਜਾਨਵਰਾਂ ਦੀ ਦੇਖਭਾਲ ਕਰਨਾ" },
  i8: { en: "leading a team or convincing people", hi: "टीम की अगुवाई करना या लोगों को मनाना", pa: "ਟੀਮ ਦੀ ਅਗਵਾਈ ਕਰਨਾ ਜਾਂ ਲੋਕਾਂ ਨੂੰ ਮਨਾਉਣਾ" },
  i9: { en: "starting a business or selling something", hi: "बिज़नेस शुरू करना या कुछ बेचना", pa: "ਕਾਰੋਬਾਰ ਸ਼ੁਰੂ ਕਰਨਾ ਜਾਂ ਕੁਝ ਵੇਚਣਾ" },
  i10: { en: "organising numbers, lists and records", hi: "नंबर, लिस्ट और रिकॉर्ड व्यवस्थित करना", pa: "ਨੰਬਰ, ਲਿਸਟਾਂ ਅਤੇ ਰਿਕਾਰਡ ਸੰਭਾਲਣਾ" },
  i11: { en: "work with clear rules where accuracy matters", hi: "साफ़ नियमों वाला काम जहाँ सटीकता ज़रूरी हो", pa: "ਸਾਫ਼ ਨਿਯਮਾਂ ਵਾਲਾ ਕੰਮ ਜਿੱਥੇ ਸਹੀ ਹੋਣਾ ਜ਼ਰੂਰੀ ਹੋਵੇ" },

  k_budget: { en: "Money", hi: "पैसा", pa: "ਪੈਸਾ" },
  q_budget: { en: "What's the total budget for your studies?", hi: "आपकी पढ़ाई का कुल बजट कितना है?", pa: "ਤੁਹਾਡੀ ਪੜ੍ਹਾਈ ਦਾ ਕੁੱਲ ਬਜਟ ਕਿੰਨਾ ਹੈ?" },
  b_low: { en: "Under ₹2 lakh", hi: "₹2 लाख से कम", pa: "₹2 ਲੱਖ ਤੋਂ ਘੱਟ" },
  b_mid: { en: "₹2–5 lakh", hi: "₹2–5 लाख", pa: "₹2–5 ਲੱਖ" },
  b_high: { en: "₹5–15 lakh", hi: "₹5–15 लाख", pa: "₹5–15 ਲੱਖ" },
  b_any: { en: "₹15 lakh+ or loan is fine", hi: "₹15 लाख+ या लोन ठीक है", pa: "₹15 ਲੱਖ+ ਜਾਂ ਲੋਨ ਠੀਕ ਹੈ" },
  k_years: { en: "Time", hi: "समय", pa: "ਸਮਾਂ" },
  q_years: { en: "How many years are you willing to study after Class 12?", hi: "12वीं के बाद आप कितने साल पढ़ना चाहते हैं?", pa: "12ਵੀਂ ਤੋਂ ਬਾਅਦ ਤੁਸੀਂ ਕਿੰਨੇ ਸਾਲ ਪੜ੍ਹਨਾ ਚਾਹੁੰਦੇ ਹੋ?" },
  y_short: { en: "3–4 years", hi: "3–4 साल", pa: "3–4 ਸਾਲ" },
  y_medium: { en: "5–6 years", hi: "5–6 साल", pa: "5–6 ਸਾਲ" },
  y_long: { en: "7+ years is fine", hi: "7+ साल भी ठीक है", pa: "7+ ਸਾਲ ਵੀ ਠੀਕ ਹੈ" },
  k_govt: { en: "Job type", hi: "नौकरी का प्रकार", pa: "ਨੌਕਰੀ ਦੀ ਕਿਸਮ" },
  q_govt: { en: "How important is a government job?", hi: "सरकारी नौकरी कितनी ज़रूरी है?", pa: "ਸਰਕਾਰੀ ਨੌਕਰੀ ਕਿੰਨੀ ਜ਼ਰੂਰੀ ਹੈ?" },
  g_yes: { en: "Very important", hi: "बहुत ज़रूरी", pa: "ਬਹੁਤ ਜ਼ਰੂਰੀ" },
  g_any: { en: "Doesn't matter", hi: "फ़र्क नहीं पड़ता", pa: "ਫ਼ਰਕ ਨਹੀਂ ਪੈਂਦਾ" },
  g_private: { en: "I prefer private", hi: "प्राइवेट पसंद है", pa: "ਪ੍ਰਾਈਵੇਟ ਪਸੰਦ ਹੈ" },
  k_location: { en: "Location", hi: "जगह", pa: "ਥਾਂ" },
  q_location: { en: "Where do you want to work?", hi: "आप कहाँ काम करना चाहते हैं?", pa: "ਤੁਸੀਂ ਕਿੱਥੇ ਕੰਮ ਕਰਨਾ ਚਾਹੁੰਦੇ ਹੋ?" },
  l_punjab: { en: "Stay in my state", hi: "अपने राज्य में", pa: "ਆਪਣੇ ਸੂਬੇ ਵਿੱਚ" },
  l_india: { en: "Anywhere in India", hi: "भारत में कहीं भी", pa: "ਭਾਰਤ ਵਿੱਚ ਕਿਤੇ ਵੀ" },
  l_abroad: { en: "Open to abroad", hi: "विदेश भी ठीक है", pa: "ਵਿਦੇਸ਼ ਵੀ ਠੀਕ ਹੈ" },
  k_exams: { en: "Exams", hi: "परीक्षाएँ", pa: "ਪ੍ਰੀਖਿਆਵਾਂ" },
  q_exams: { en: "How do you feel about tough entrance exams (JEE, NEET, UPSC…)?", hi: "कठिन प्रवेश परीक्षाओं (JEE, NEET, UPSC…) के बारे में आप क्या सोचते हैं?", pa: "ਔਖੀਆਂ ਦਾਖ਼ਲਾ ਪ੍ਰੀਖਿਆਵਾਂ (JEE, NEET, UPSC…) ਬਾਰੇ ਤੁਸੀਂ ਕੀ ਸੋਚਦੇ ਹੋ?" },
  e_yes: { en: "Bring it on", hi: "तैयार हूँ", pa: "ਤਿਆਰ ਹਾਂ" },
  e_some: { en: "Some is okay", hi: "थोड़ा ठीक है", pa: "ਥੋੜ੍ਹਾ ਠੀਕ ਹੈ" },
  e_avoid: { en: "Prefer to avoid", hi: "बचना चाहूँगा", pa: "ਬਚਣਾ ਚਾਹਾਂਗਾ" },

  res_title: { en: "Your best-matching paths", hi: "आपके सबसे अच्छे रास्ते", pa: "ਤੁਹਾਡੇ ਸਭ ਤੋਂ ਵਧੀਆ ਰਾਹ" },
  res_ranked: { en: "ranked by interest, budget, time, exams, job type and location", hi: "रुचि, बजट, समय, परीक्षा, नौकरी और जगह के हिसाब से", pa: "ਰੁਚੀ, ਬਜਟ, ਸਮਾਂ, ਪ੍ਰੀਖਿਆ, ਨੌਕਰੀ ਅਤੇ ਥਾਂ ਦੇ ਹਿਸਾਬ ਨਾਲ" },
  res_galaxy: { en: "🌌 See me in the Galaxy", hi: "🌌 गैलेक्सी में मैं कहाँ हूँ", pa: "🌌 ਗਲੈਕਸੀ ਵਿੱਚ ਮੈਂ ਕਿੱਥੇ ਹਾਂ" },
  res_report: { en: "📄 Report for parents", hi: "📄 माता-पिता के लिए रिपोर्ट", pa: "📄 ਮਾਪਿਆਂ ਲਈ ਰਿਪੋਰਟ" },
  res_image: { en: "🖼️ Share as image", hi: "🖼️ फ़ोटो की तरह भेजें", pa: "🖼️ ਫ਼ੋਟੋ ਵਾਂਗ ਭੇਜੋ" },
  res_retake: { en: "Retake quiz", hi: "क्विज़ दोबारा", pa: "ਕਵਿਜ਼ ਦੁਬਾਰਾ" },
  res_share: { en: "Share link", hi: "लिंक भेजें", pa: "ਲਿੰਕ ਭੇਜੋ" },
  whatif: { en: "What if…?", hi: "अगर…?", pa: "ਜੇ…?" },
  whatif_sub: { en: "Change an answer and watch your matches move.", hi: "कोई जवाब बदलें और देखें आपके मैच कैसे बदलते हैं।", pa: "ਕੋਈ ਜਵਾਬ ਬਦਲੋ ਅਤੇ ਵੇਖੋ ਤੁਹਾਡੇ ਮੇਲ ਕਿਵੇਂ ਬਦਲਦੇ ਹਨ।" },
  wi_budget: { en: "Budget", hi: "बजट", pa: "ਬਜਟ" },
  wi_years: { en: "Study time", hi: "पढ़ाई का समय", pa: "ਪੜ੍ਹਾਈ ਦਾ ਸਮਾਂ" },
  wi_exams: { en: "Tough exams", hi: "कठिन परीक्षाएँ", pa: "ਔਖੀਆਂ ਪ੍ਰੀਖਿਆਵਾਂ" },
  wi_govt: { en: "Job type", hi: "नौकरी", pa: "ਨੌਕਰੀ" },
  profile_t: { en: "Your interest profile", hi: "आपकी रुचियाँ", pa: "ਤੁਹਾਡੀਆਂ ਰੁਚੀਆਂ" },
  match: { en: "match", hi: "मैच", pa: "ਮੇਲ" },
  rate_hint: { en: "Tap 👍 or 👎 on a few matches and Pathwise learns what you like.", hi: "कुछ मैच पर 👍 या 👎 दबाएँ, Pathwise सीखेगा कि आपको क्या पसंद है।", pa: "ਕੁਝ ਮੇਲਾਂ 'ਤੇ 👍 ਜਾਂ 👎 ਦਬਾਓ, Pathwise ਸਿੱਖੇਗਾ ਕਿ ਤੁਹਾਨੂੰ ਕੀ ਪਸੰਦ ਹੈ।" },
  rate_tuned: { en: "Tuned to your {n} rating(s), learned on your device.", hi: "आपकी {n} रेटिंग से सीखा गया, आपके फ़ोन पर ही।", pa: "ਤੁਹਾਡੀਆਂ {n} ਰੇਟਿੰਗਾਂ ਤੋਂ ਸਿੱਖਿਆ, ਤੁਹਾਡੇ ਫ਼ੋਨ 'ਤੇ ਹੀ।" },
  rate_reset: { en: "Reset", hi: "रीसेट", pa: "ਰੀਸੈੱਟ" },

  d_kicker: { en: "✨ AI · any language · free", hi: "✨ AI · कोई भी भाषा · मुफ़्त", pa: "✨ AI · ਕੋਈ ਵੀ ਭਾਸ਼ਾ · ਮੁਫ਼ਤ" },
  d_title: { en: "Tell us about yourself, in your own words", hi: "अपने बारे में अपने शब्दों में बताइए", pa: "ਆਪਣੇ ਬਾਰੇ ਆਪਣੇ ਸ਼ਬਦਾਂ ਵਿੱਚ ਦੱਸੋ" },
  d_sub: { en: "What do you enjoy? Which stream are you in? What's your family's budget? Hindi, Punjabi, Hinglish or English all work.", hi: "आपको क्या पसंद है? आप किस स्ट्रीम में हैं? परिवार का बजट कितना है? हिंदी, पंजाबी, हिंग्लिश या अंग्रेज़ी, सब चलेगा।", pa: "ਤੁਹਾਨੂੰ ਕੀ ਪਸੰਦ ਹੈ? ਤੁਸੀਂ ਕਿਹੜੀ ਸਟ੍ਰੀਮ ਵਿੱਚ ਹੋ? ਪਰਿਵਾਰ ਦਾ ਬਜਟ ਕਿੰਨਾ ਹੈ? ਪੰਜਾਬੀ, ਹਿੰਦੀ, ਹਿੰਗਲਿਸ਼ ਜਾਂ ਅੰਗਰੇਜ਼ੀ, ਸਭ ਚੱਲੇਗਾ।" },
  d_go: { en: "Find my paths", hi: "मेरे रास्ते खोजें", pa: "ਮੇਰੇ ਰਾਹ ਲੱਭੋ" },
};

let lang = (() => { try { return globalThis.localStorage?.getItem("pathwise-lang") || "en"; } catch { return "en"; } })();
if (!LANGS[lang]) lang = "en";
export const getLang = () => lang;
export function setLang(l) {
  lang = LANGS[l] ? l : "en";
  try { localStorage.setItem("pathwise-lang", lang); } catch {}
  if (typeof document !== "undefined") document.documentElement.lang = lang;
}
if (typeof document !== "undefined") document.documentElement.lang = lang;

// t("hero_sub", { n: 46 }) → the string in the current language, with {placeholders} filled in.
export function t(key, vars = {}) {
  const entry = T[key];
  const s = entry ? entry[lang] ?? entry.en : key;
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
}
export const KEYS = Object.keys(T);
export const TABLE = T;
