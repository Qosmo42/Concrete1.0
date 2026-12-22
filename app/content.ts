// All the text on the site, in English and Arabic.
// To change any wording, edit it here: the components read from this file.
// `ar` must have exactly the same structure as `en` (TypeScript checks this for you).

const en = {
  nav: {
    about: "About",
    projects: "Projects",
    experience: "Experience",
    contact: "Contact",
  },
  toggleLang: "العربية",
  toggleTheme: "Switch light or dark mode",

  hero: {
    greeting: "Hi, I'm",
    name: "Alanood Alshunaishini",
    altName: "العنود مشعل الشنيشيني",
    title: "Software Developer · Front End & Databases",
    intro:
      "Software engineering student at the University of Hail, graduating in June 2027. I build clear, bilingual web interfaces and turn real-world documents into structured data.",
    ctaProjects: "View my projects",
    ctaCv: "Download CV",
  },

  about: {
    title: "About me",
    text: "During a six-month co-op at Prince Sultan Armed Forces Hospital, I organized the hospital's policy documents into structured data and built the user interface of AccrediTrack, a bilingual platform that helps teams prepare for CBAHI accreditation. For my graduation project, ReqFlow AI, I am designing an NLP pipeline that turns project descriptions into structured software requirements.",
    skillsTitle: "Skills",
    skills: [
      { group: "Languages", items: ["TypeScript", "JavaScript", "Java", "SQL", "HTML", "CSS"] },
      { group: "Front end", items: ["Next.js", "React", "Tailwind CSS", "RTL layouts"] },
      { group: "Databases", items: ["SQLite", "Prisma ORM", "Database design"] },
      { group: "AI / NLP", items: ["BERT", "SBERT", "DeBERTa", "LLM-based extraction"] },
    ],
  },

  projects: {
    title: "Projects",
    items: [
      {
        name: "AccrediTrack",
        tag: "Co-op project · 2026",
        description:
          "A bilingual web platform that helps hospital teams prepare for CBAHI accreditation across 12 standards and 34 sub-standards.",
        highlights: [
          "Organized paper policy documents into structured data",
          "Built the front end across nine modules, with full Arabic RTL and dark mode",
          "Worked on the Prisma and SQLite data model",
        ],
        stack: ["Next.js", "React", "TypeScript", "Tailwind CSS", "Prisma"],
        image: "/projects/dashboard.png",
        link: "https://github.com/alanood-alshunaishni/accreditrack",
      },
      {
        name: "ReqFlow AI",
        tag: "Graduation project · 2026–2027",
        description:
          "An AI tool that turns unstructured project descriptions into structured software requirements and detects out-of-scope change requests.",
        highlights: [
          "Designed the hybrid NLP pipeline",
          "Prepared five public requirements datasets",
          "Wrote the project risk management plan",
        ],
        stack: ["BERT", "SBERT", "DeBERTa-v3", "LLMs"],
        image: "",
        link: "",
      },
    ],
    viewProject: "View on GitHub",
  },

  experience: {
    title: "Experience",
    items: [
      {
        role: "Software Developer (Co-op Intern)",
        org: "Prince Sultan Armed Forces Hospital, Madinah",
        period: "Jun 2026 – Dec 2026",
        points: [
          "Reviewed and organized the hospital's policy documents and mapped them to the CBAHI standards.",
          "Built the front end of a bilingual web application across nine modules.",
          "Worked on the database with Prisma and SQLite.",
          "Delivered features in Agile Scrum iterations and tested each workflow end to end.",
        ],
      },
    ],
    educationTitle: "Education",
    education: {
      degree: "Bachelor of Science in Software Engineering",
      school: "University of Hail",
      period: "2022 – June 2027",
    },
  },

  contact: {
    title: "Let's talk",
    text: "I am looking for graduate software engineering roles. The best way to reach me is by email.",
    email: "alanoodmeshal14@outlook.com",
    linkedin: "https://www.linkedin.com/in/alanood-alshunaishni",
    github: "https://github.com/alanood-alshunaishni",
    cv: "Download CV",
  },

  footer: "Designed and built by Alanood Meshal Alshunaishini",
};

const ar: typeof en = {
  nav: {
    about: "نبذة",
    projects: "المشاريع",
    experience: "الخبرة",
    contact: "تواصل",
  },
  toggleLang: "English",
  toggleTheme: "تبديل الوضع الفاتح والداكن",

  hero: {
    greeting: "مرحباً، أنا",
    name: "العنود الشنيشيني",
    altName: "Alanood Meshal Alshunaishini",
    title: "مطوّرة برمجيات · الواجهات الأمامية وقواعد البيانات",
    intro:
      "طالبة هندسة برمجيات في جامعة حائل، أتخرج في يونيو 2027. أبني واجهات ويب واضحة بالعربية والإنجليزية، وأحوّل المستندات الواقعية إلى بيانات منظمة.",
    ctaProjects: "شاهد مشاريعي",
    ctaCv: "تحميل السيرة الذاتية",
  },

  about: {
    title: "نبذة عني",
    text: "خلال تدريبي التعاوني لمدة ستة أشهر في مستشفى الأمير سلطان للقوات المسلحة، نظّمت مستندات سياسات المستشفى وحوّلتها إلى بيانات منظمة، وبنيت واجهة منصة AccrediTrack، وهي منصة ثنائية اللغة تساعد الفرق على الاستعداد لاعتماد سباهي. وفي مشروع تخرجي ReqFlow AI، أصمم نموذجاً لمعالجة اللغة الطبيعية يحوّل أوصاف المشاريع إلى متطلبات برمجية منظمة.",
    skillsTitle: "المهارات",
    skills: [
      { group: "لغات البرمجة", items: ["TypeScript", "JavaScript", "Java", "SQL", "HTML", "CSS"] },
      { group: "الواجهات الأمامية", items: ["Next.js", "React", "Tailwind CSS", "واجهات RTL"] },
      { group: "قواعد البيانات", items: ["SQLite", "Prisma ORM", "تصميم قواعد البيانات"] },
      { group: "الذكاء الاصطناعي", items: ["BERT", "SBERT", "DeBERTa", "الاستخراج بالنماذج اللغوية"] },
    ],
  },

  projects: {
    title: "المشاريع",
    items: [
      {
        name: "AccrediTrack",
        tag: "مشروع التدريب التعاوني · 2026",
        description:
          "منصة ويب ثنائية اللغة تساعد فرق المستشفى على الاستعداد لاعتماد سباهي، وتغطي 12 معياراً و34 معياراً فرعياً.",
        highlights: [
          "نظّمت مستندات السياسات الورقية وحوّلتها إلى بيانات منظمة",
          "بنيت الواجهة الأمامية لتسع وحدات مع دعم كامل للعربية والوضع الداكن",
          "عملت على نموذج البيانات باستخدام Prisma و SQLite",
        ],
        stack: ["Next.js", "React", "TypeScript", "Tailwind CSS", "Prisma"],
        image: "/projects/dashboard.png",
        link: "https://github.com/alanood-alshunaishni/accreditrack",
      },
      {
        name: "ReqFlow AI",
        tag: "مشروع التخرج · 2026–2027",
        description:
          "أداة ذكاء اصطناعي تحوّل أوصاف المشاريع غير المنظمة إلى متطلبات برمجية منظمة، وتكشف طلبات التغيير الخارجة عن نطاق المشروع.",
        highlights: [
          "صممت خط المعالجة الهجين لمعالجة اللغة الطبيعية",
          "جهّزت خمس مجموعات بيانات عامة للمتطلبات",
          "كتبت خطة إدارة مخاطر المشروع",
        ],
        stack: ["BERT", "SBERT", "DeBERTa-v3", "LLMs"],
        image: "",
        link: "",
      },
    ],
    viewProject: "عرض على GitHub",
  },

  experience: {
    title: "الخبرة",
    items: [
      {
        role: "مطوّرة برمجيات (متدربة تدريب تعاوني)",
        org: "مستشفى الأمير سلطان للقوات المسلحة، المدينة المنورة",
        period: "يونيو 2026 – ديسمبر 2026",
        points: [
          "راجعت مستندات سياسات المستشفى ونظّمتها وربطتها بمعايير سباهي.",
          "بنيت الواجهة الأمامية لتطبيق ويب ثنائي اللغة يتكون من تسع وحدات.",
          "عملت على قاعدة البيانات باستخدام Prisma و SQLite.",
          "سلّمت الميزات على دورات Agile Scrum واختبرت كل سير عمل من البداية للنهاية.",
        ],
      },
    ],
    educationTitle: "التعليم",
    education: {
      degree: "بكالوريوس العلوم في هندسة البرمجيات",
      school: "جامعة حائل",
      period: "2022 – يونيو 2027",
    },
  },

  contact: {
    title: "لنتواصل",
    text: "أبحث عن وظائف هندسة برمجيات لحديثي التخرج. أفضل طريقة للتواصل معي هي البريد الإلكتروني.",
    email: "alanoodmeshal14@outlook.com",
    linkedin: "https://www.linkedin.com/in/alanood-alshunaishni",
    github: "https://github.com/alanood-alshunaishni",
    cv: "تحميل السيرة الذاتية",
  },

  footer: "صمّمته وبنته العنود مشعل الشنيشيني",
};

export const content = { en, ar };
export type Lang = keyof typeof content;
export type SiteText = typeof en;
