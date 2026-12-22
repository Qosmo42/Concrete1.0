export const PROFILE = {
  shortName: 'Munazza',
  fullName: 'Shaik Amatul Aleem Munazza',
  role: 'Backend-Focused Full Stack Developer',
  heroGreeting: "Hi, I'm Munazza.",
  heroTagline: 'Building practical solutions through code.',
  heroIntro:
    "I'm a Computer Science undergraduate passionate about backend engineering, Java development, and building scalable applications.",
  education: {
    degree: 'B.Tech in Computer Science and Engineering',
    college: 'Prasad V. Potluri Siddhartha Institute of Technology (PVPSIT)',
    graduationYear: '2028',
  },
  goal: 'To grow into a strong software engineer by building practical applications, mastering backend fundamentals, and continuously sharpening problem-solving skills.',
  interests: [
    'Backend Development',
    'Java Development',
    'Spring Framework & Spring Boot',
    'REST API Development',
    'Database Management',
    'Problem Solving',
    'Full Stack Application Development',
  ],
  socials: {
    github: {
      label: 'GitHub',
      handle: '@Munazza-08',
      url: 'https://github.com/Munazza-08',
    },
    linkedin: {
      label: 'LinkedIn',
      handle: 'linkedin.com/in/munazza-shaik08',
      url: 'https://linkedin.com/in/munazza-shaik08',
    },
    email: {
      label: 'Email',
      address: 'munazzashaik.tech@gmail.com',
    },
  },
  resume: {
    pdfPath: '/Shaik_Munazza_Resume.pdf',
    fileName: 'Shaik_Munazza_Resume.pdf',
  },
};

export const ABOUT_COPY = {
  paragraphs: [
    "I'm Shaik Amatul Aleem Munazza, a Computer Science undergraduate at PVPSIT (Class of 2028) who enjoys looking beneath the surface of software to understand how applications actually work behind the scenes.",
    'My primary focus is backend logic, designing clean REST APIs, structuring relational and document databases, and connecting them seamlessly to responsive user interfaces. Rather than stopping at theory, I learn best by building real-world projects, debugging edge cases, and steadily improving through problem-solving.',
  ],
  highlights: [
    { label: 'Full Name', value: 'Shaik Amatul Aleem Munazza' },
    { label: 'Primary Focus', value: 'Backend-Focused Full Stack' },
    { label: 'Degree', value: 'B.Tech in Computer Science & Engineering' },
    { label: 'Institution', value: 'PVPSIT (Graduation: 2028)' },
  ],
};

export const SKILL_CATEGORIES = [
  {
    id: 'programming',
    title: 'Programming',
    subtitle: 'Core languages for problem-solving & engineering',
    accent: 'teal',
    items: [
      { name: 'Java', tag: 'OOP & Backend' },
      { name: 'Python', tag: 'Scripting & ML APIs' },
      { name: 'JavaScript', tag: 'Full Stack Web' },
    ],
  },
  {
    id: 'backend',
    title: 'Backend',
    subtitle: 'Server logic, APIs & enterprise foundations',
    accent: 'sky',
    items: [
      { name: 'Node.js', tag: 'Runtime' },
      { name: 'Express.js', tag: 'Web Framework' },
      { name: 'Java Servlets', tag: 'Web Foundation' },
      { name: 'Spring Framework', tag: 'Exploring & Learning' },
      { name: 'REST APIs', tag: 'Architecture' },
    ],
  },
  {
    id: 'frontend',
    title: 'Frontend',
    subtitle: 'Responsive interfaces & client integration',
    accent: 'indigo',
    items: [
      { name: 'HTML', tag: 'Semantic Markup' },
      { name: 'CSS', tag: 'Responsive Layout' },
      { name: 'React.js', tag: 'Component UI' },
    ],
  },
  {
    id: 'databases',
    title: 'Databases',
    subtitle: 'Relational schemas & document stores',
    accent: 'emerald',
    items: [
      { name: 'MySQL', tag: 'Relational SQL' },
      { name: 'MongoDB', tag: 'NoSQL Document' },
    ],
  },
  {
    id: 'tools',
    title: 'Tools',
    subtitle: 'Version control, API testing & IDEs',
    accent: 'amber',
    items: [
      { name: 'Git', tag: 'Version Control' },
      { name: 'GitHub', tag: 'Collaboration' },
      { name: 'Postman', tag: 'API Testing' },
      { name: 'VS Code', tag: 'Editor' },
      { name: 'Eclipse', tag: 'Java IDE' },
    ],
  },
];

export const PROJECTS = [
  {
    id: 'bloodconnect',
    name: 'BloodConnect',
    status: 'Live & Deployed',
    statusTone: 'live',
    featured: true,
    category: 'Full Stack · Healthcare',
    problem:
      'Emergency blood requests often suffer from fragmented coordination between hospitals, blood banks, and eligible donors, slowing down critical response times.',
    description:
      'A blood donation and emergency blood request management platform connecting hospitals, blood banks, and donors through structured workflows.',
    technologies: ['React', 'Node.js', 'Express.js', 'MongoDB'],
    features: [
      'Role-based authentication',
      'Hospital, donor, blood bank, and admin modules',
      'Blood request management',
      'Admin approval workflow',
      'Blood request urgency prioritization',
      'Donor eligibility tracking',
    ],
    architectureNote:
      'RESTful Express.js API backed by MongoDB collections for role-isolated workflows, request states, and urgency queues.',
    githubUrl: 'https://github.com/Munazza-08/BloodConnect2.0',
    liveUrl: 'https://blood-connect20-44fnjgkdi-munazza5.vercel.app/',
  },
  {
    id: 'smart-attendance-ml',
    name: 'Smart Attendance ML',
    status: 'Completed Prototype',
    statusTone: 'completed',
    featured: false,
    category: 'Backend · ML Integration',
    problem:
      'Students often realize too late that their attendance has dropped below required institutional thresholds, leaving little time for corrective action.',
    description:
      'An attendance prediction application that analyzes attendance records and identifies students who may be at risk of falling below the required attendance percentage.',
    technologies: ['Python', 'FastAPI', 'Node.js', 'Express.js', 'Machine Learning'],
    features: [
      'Attendance record analysis pipeline',
      'At-risk student identification before threshold breach',
      'FastAPI prediction service paired with Node.js/Express.js API layer',
    ],
    architectureNote:
      'Decoupled service design combining a Node.js/Express backend with a Python FastAPI microservice for ML prediction.',
    githubUrl: 'https://github.com/Munazza-08/Smart_Attendance_ML',
    liveUrl: null,
  },
  {
    id: 'student-track',
    name: 'Student Track - Face Attendance System',
    status: 'Collaborative Build',
    statusTone: 'completed',
    featured: false,
    category: 'Full Stack · Computer Vision',
    problem:
      'Manual classroom attendance is time-consuming and prone to proxy entries, while lacking centralized visibility for students and faculty.',
    description:
      'A student attendance management system integrating facial recognition with attendance tracking and role-based dashboards.',
    technologies: ['React', 'Node.js', 'Express.js', 'MongoDB', 'Python', 'Flask', 'OpenCV'],
    features: [
      'Facial recognition capture powered by Python, Flask, and OpenCV',
      'Automated attendance logging to MongoDB via Express.js APIs',
      'Role-based dashboards built with React',
    ],
    architectureNote:
      'Hybrid architecture uniting a React + Express + MongoDB web platform with a Flask/OpenCV computer-vision recognition service.',
    githubUrl: 'https://github.com/venu-06/student_track',
    liveUrl: null,
  },
  {
    id: 'linkshort',
    name: 'LinkShort',
    status: 'In Development',
    statusTone: 'wip',
    featured: false,
    category: 'Backend · URL Service',
    problem:
      'Long, hard-to-share URLs need concise aliases along with lightweight analytics to understand link engagement.',
    description:
      'A URL shortener application that allows users to generate short URLs from long links and track click activity.',
    technologies: ['React', 'Node.js', 'Express.js', 'MySQL'],
    features: [
      'Short URL generation and HTTP redirection workflow',
      'Click activity tracking stored in MySQL',
      'React frontend interface for creating and inspecting links',
    ],
    architectureNote:
      'Express.js routing layer mapped to relational MySQL tables for short codes, target URLs, and click telemetry.',
    githubUrl: null,
    liveUrl: null,
  },
];

export const JOURNEY_MILESTONES = [
  {
    phase: 'Foundation & Full Stack Builds',
    title: 'Hands-On Full-Stack Project Development',
    description:
      'Built end-to-end web applications from database models to React user interfaces, focusing on practical workflows and clean separation of concerns.',
    tags: ['React', 'Node.js', 'Express.js'],
  },
  {
    phase: 'Server & Data Layer',
    title: 'REST APIs & Database Management',
    description:
      'Designed RESTful endpoints, role-based access flows, and schemas across both relational (MySQL) and document-oriented (MongoDB) databases.',
    tags: ['REST APIs', 'MySQL', 'MongoDB', 'Postman'],
  },
  {
    phase: 'Java Ecosystem',
    title: 'Learning Java Enterprise Development',
    description:
      'Strengthening object-oriented programming in Java, working with Java Servlets, and actively exploring Spring Framework and Spring Boot for scalable backend architecture.',
    tags: ['Java', 'Java Servlets', 'Spring Framework', 'Spring Boot'],
  },
  {
    phase: 'Teamwork in Action',
    title: 'Collaborative Hackathon Projects',
    description:
      'Collaborated with teammates on time-boxed builds, integrating multi-service architectures (such as combining Node.js backends with Python ML/vision services) and resolving integration bugs.',
    tags: ['Git', 'GitHub', 'Team Collaboration'],
  },
  {
    phase: 'Continuous Practice',
    title: 'DSA & Problem-Solving Discipline',
    description:
      'Practicing data structures, algorithms, and core computer science logic regularly on coding platforms to write cleaner, more efficient code.',
    tags: ['Data Structures', 'Algorithms', 'Problem Solving'],
  },
];

export const CODING_PROFILES = [
  {
    id: 'leetcode',
    platform: 'LeetCode',
    handle: '@MunazzaSK',
    url: 'https://leetcode.com/u/MunazzaSK/',
    focus: 'Data Structures, Algorithms & Interview Problem Solving',
    accent: 'amber',
  },
  {
    id: 'codechef',
    platform: 'CodeChef',
    handle: '@avid_hearth_15',
    url: 'https://codechef.com/users/avid_hearth_15',
    focus: 'Competitive Programming & Algorithmic Logic',
    accent: 'sky',
  },
  {
    id: 'hackerrank',
    platform: 'HackerRank',
    handle: '@munazzashaik_te1',
    url: 'https://hackerrank.com/profile/munazzashaik_te1',
    focus: 'Java, SQL & Core Programming Practice',
    accent: 'emerald',
  },
];
