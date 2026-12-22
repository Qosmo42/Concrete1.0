import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export type LeadStatus =
  | 'New'
  | 'Contacted'
  | 'Qualified'
  | 'Proposal Sent'
  | 'Negotiation'
  | 'Won'
  | 'Lost';

export type LeadPriority = 'Hot' | 'Warm' | 'Cold';

export interface LeadRecord {
  id: string;
  name: string;
  company: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
  status: LeadStatus;
  priority: LeadPriority;
  source: string;
  serviceInterest: string;
  estimatedValue: number;
  notes: string;
  nextFollowUp: string;
  lastContactedAt: string;
  googleMapsUrl: string;
  preparedWebsiteUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityRecord {
  id: string;
  leadId: string;
  type: 'call' | 'whatsapp' | 'note' | 'status_change' | 'meeting' | 'created';
  summary: string;
  details: string;
  createdAt: string;
}

export type AttendanceStatus =
  | 'Present'
  | 'WFH'
  | 'Half Day'
  | 'Leave'
  | 'Absent';

export interface AttendanceRecord {
  id: string;
  employeeName: string;
  date: string;
  status: AttendanceStatus;
  checkInTime: string;
  checkOutTime: string;
  notes: string;
  location: string;
  lat: number | null;
  lng: number | null;
  selfieUrl: string;
  shopId: string;
  shopName: string;
  distanceMeters: number | null;
  employeeId?: string;
  visitEarning?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CourseRecord {
  id: string;
  title: string;
  category: 'Web Design' | 'SEO' | 'Web Development' | string;
  description: string;
  instructor: string;
  level: string;
  published: number;
  createdAt: string;
  updatedAt: string;
}

export interface CourseModuleRecord {
  id: string;
  courseId: string;
  title: string;
  sortOrder: number;
  createdAt: string;
}

export interface CourseLessonRecord {
  id: string;
  moduleId: string;
  courseId: string;
  title: string;
  description: string;
  videoUrl: string;
  duration: string;
  sortOrder: number;
  createdAt: string;
}

export interface PaidClientRecord {
  id: string;
  sourceRow: number | null;
  businessName: string;
  contactName: string;
  phone: string;
  whatsapp: string;
  websiteUrl: string;
  monthlyFee: number;
  billingDay: number;
  status: 'Active' | 'Paused';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientPaymentRecord {
  id: string;
  clientId: string;
  amount: number;
  paymentDate: string;
  paymentMonth: string;
  paymentMode: string;
  notes: string;
  createdAt: string;
}

export interface EmployeeRecord {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
  role: 'employee' | 'admin';
  googleSub: string;
  createdAt: string;
}

export interface EmployeeSaleRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  leadId: string;
  shopName: string;
  packageName: string;
  saleAmount: number;
  commissionAmount: number;
  saleDate: string;
  notes: string;
  createdAt: string;
}

export interface EmployeePayoutRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  paidDate: string;
  notes: string;
  createdAt: string;
}

export interface AppSettings {
  agencyName: string;
  logoUrl: string;
  googleMapsApiKey: string;
  whatsappTemplate: string;
  defaultCountryCode: string;
  googleSheetId: string;
  googleSheetAutoSync: string;
  lastSheetSyncAt: string;
  adminPin?: string;
  googleClientId?: string;
  helplineNumber?: string;
  whatsappPhoneNumberId?: string;
  whatsappAccessToken?: string;
  adminEmails?: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  agencyName: 'Big Boss Digital Marketing',
  logoUrl: '/logo.jpg',
  googleMapsApiKey: process.env.VITE_GOOGLE_MAPS_API_KEY || '',
  whatsappTemplate:
    'Hi {{name}}, this is Big Boss Digital Marketing following up regarding {{service}} for {{company}}. When is a good time for a quick call?',
  defaultCountryCode: '91',
  googleSheetId: '1Ni_6ru30heP9I5z5J738dzxGu0APxCqkuxg5yM3-c2o',
  googleSheetAutoSync: 'true',
  lastSheetSyncAt: '',
  adminPin: '1234',
  googleClientId: process.env.VITE_GOOGLE_CLIENT_ID || '',
  helplineNumber: '+91 9477436206',
  whatsappPhoneNumberId: '',
  whatsappAccessToken: '',
  adminEmails: 'bigbossdigitalbusiness@gmail.com',
};

export function getNextNumericLeadId(db: DatabaseSync): string {
  const row = db
    .prepare(
      "SELECT COALESCE(MAX(CAST(id AS INTEGER)), 0) + 1 AS nextId FROM leads WHERE id GLOB '[0-9]*'"
    )
    .get() as { nextId: number } | undefined;
  return String(row?.nextId || 1);
}

export function createDatabase(dbPath?: string): DatabaseSync {
  const resolvedPath =
    dbPath || path.resolve(process.cwd(), 'data', 'bigboss-leads.db');

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS leads (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      company TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL,
      whatsapp TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      lat REAL,
      lng REAL,
      status TEXT NOT NULL DEFAULT 'New',
      priority TEXT NOT NULL DEFAULT 'Warm',
      source TEXT NOT NULL DEFAULT 'Website',
      serviceInterest TEXT NOT NULL DEFAULT 'Full Digital Marketing',
      estimatedValue REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      nextFollowUp TEXT NOT NULL DEFAULT '',
      lastContactedAt TEXT NOT NULL DEFAULT '',
      googleMapsUrl TEXT NOT NULL DEFAULT '',
      preparedWebsiteUrl TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activities (
      id TEXT PRIMARY KEY,
      leadId TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      summary TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sheet_sync_snapshot (
      leadId TEXT PRIMARY KEY,
      rowHash TEXT NOT NULL,
      syncedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id TEXT PRIMARY KEY,
      employeeName TEXT NOT NULL,
      date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Present',
      checkInTime TEXT NOT NULL DEFAULT '',
      checkOutTime TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      lat REAL,
      lng REAL,
      selfieUrl TEXT NOT NULL DEFAULT '',
      shopId TEXT NOT NULL DEFAULT '',
      shopName TEXT NOT NULL DEFAULT '',
      distanceMeters INTEGER,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS courses (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      instructor TEXT NOT NULL DEFAULT 'Big Boss Academy',
      level TEXT NOT NULL DEFAULT 'Beginner to Pro',
      published INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS course_modules (
      id TEXT PRIMARY KEY,
      courseId TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      sortOrder INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS course_lessons (
      id TEXT PRIMARY KEY,
      moduleId TEXT NOT NULL REFERENCES course_modules(id) ON DELETE CASCADE,
      courseId TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      videoUrl TEXT NOT NULL DEFAULT '',
      duration TEXT NOT NULL DEFAULT '',
      sortOrder INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lesson_progress (
      lessonId TEXT PRIMARY KEY REFERENCES course_lessons(id) ON DELETE CASCADE,
      completedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS paid_clients (
      id TEXT PRIMARY KEY,
      sourceRow INTEGER,
      businessName TEXT NOT NULL,
      contactName TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL,
      whatsapp TEXT NOT NULL DEFAULT '',
      websiteUrl TEXT NOT NULL DEFAULT '',
      monthlyFee INTEGER NOT NULL DEFAULT 2500,
      billingDay INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'Active',
      notes TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS client_payments (
      id TEXT PRIMARY KEY,
      clientId TEXT NOT NULL REFERENCES paid_clients(id) ON DELETE CASCADE,
      amount REAL NOT NULL,
      paymentDate TEXT NOT NULL,
      paymentMonth TEXT NOT NULL,
      paymentMode TEXT NOT NULL DEFAULT 'UPI',
      notes TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      avatarUrl TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'employee',
      googleSub TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS employee_sales (
      id TEXT PRIMARY KEY,
      employeeId TEXT NOT NULL,
      employeeName TEXT NOT NULL,
      leadId TEXT NOT NULL DEFAULT '',
      shopName TEXT NOT NULL,
      packageName TEXT NOT NULL DEFAULT 'Website + GMB Profile',
      saleAmount REAL NOT NULL DEFAULT 5000,
      commissionAmount REAL NOT NULL DEFAULT 500,
      saleDate TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS employee_payouts (
      id TEXT PRIMARY KEY,
      employeeId TEXT NOT NULL,
      employeeName TEXT NOT NULL,
      amount REAL NOT NULL,
      paidDate TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status);
    CREATE INDEX IF NOT EXISTS idx_leads_priority ON leads(priority);
    CREATE INDEX IF NOT EXISTS idx_activities_leadId ON activities(leadId);
  `);

  const cols = db.prepare('PRAGMA table_info(leads)').all() as { name: string }[];
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has('googleMapsUrl')) {
    db.exec("ALTER TABLE leads ADD COLUMN googleMapsUrl TEXT NOT NULL DEFAULT ''");
  }
  if (!colNames.has('preparedWebsiteUrl')) {
    db.exec("ALTER TABLE leads ADD COLUMN preparedWebsiteUrl TEXT NOT NULL DEFAULT ''");
  }

  const attCols = db.prepare('PRAGMA table_info(attendance)').all() as { name: string }[];
  const attColNames = new Set(attCols.map((c) => c.name));
  if (!attColNames.has('lat')) {
    db.exec('ALTER TABLE attendance ADD COLUMN lat REAL');
  }
  if (!attColNames.has('lng')) {
    db.exec('ALTER TABLE attendance ADD COLUMN lng REAL');
  }
  if (!attColNames.has('selfieUrl')) {
    db.exec("ALTER TABLE attendance ADD COLUMN selfieUrl TEXT NOT NULL DEFAULT ''");
  }
  if (!attColNames.has('shopId')) {
    db.exec("ALTER TABLE attendance ADD COLUMN shopId TEXT NOT NULL DEFAULT ''");
  }
  if (!attColNames.has('shopName')) {
    db.exec("ALTER TABLE attendance ADD COLUMN shopName TEXT NOT NULL DEFAULT ''");
  }
  if (!attColNames.has('distanceMeters')) {
    db.exec('ALTER TABLE attendance ADD COLUMN distanceMeters INTEGER');
  }
  if (!attColNames.has('employeeId')) {
    db.exec("ALTER TABLE attendance ADD COLUMN employeeId TEXT NOT NULL DEFAULT ''");
  }
  if (!attColNames.has('visitEarning')) {
    db.exec('ALTER TABLE attendance ADD COLUMN visitEarning INTEGER NOT NULL DEFAULT 0');
  }

  seedDefaults(db);
  seedCourses(db);
  seedPaidClients(db);
  return db;
}

function seedDefaults(db: DatabaseSync): void {
  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
  );
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(key, String(value));
  }

  const leadsCount = db
    .prepare('SELECT COUNT(*) as count FROM leads')
    .get() as { count: number };

  if (leadsCount.count === 0) {
    const now = new Date();
    const iso = (offsetHours: number) =>
      new Date(now.getTime() + offsetHours * 3600_000).toISOString();
    const todayDate = now.toISOString().slice(0, 10);
    const tomorrowDate = new Date(now.getTime() + 86400_000)
      .toISOString()
      .slice(0, 10);

    const sampleLeads: Omit<LeadRecord, 'createdAt' | 'updatedAt'>[] = [
      {
        id: crypto.randomUUID(),
        name: 'Aarav Sharma',
        company: 'Apex Fitness Studio',
        phone: '+91 98201 44510',
        whatsapp: '+91 98201 44510',
        email: 'aarav@apexfitness.in',
        address: 'Linking Road, Bandra West, Mumbai',
        city: 'Mumbai',
        lat: 19.0607,
        lng: 72.8362,
        status: 'Qualified',
        priority: 'Hot',
        source: 'Meta Ads',
        serviceInterest: 'Meta Ads & Lead Gen',
        estimatedValue: 45000,
        notes: 'Wants 200+ gym membership leads/month. Ready to review media plan.',
        nextFollowUp: todayDate,
        lastContactedAt: iso(-5),
        googleMapsUrl: '',
        preparedWebsiteUrl: '',
      },
      {
        id: crypto.randomUUID(),
        name: 'Priya Nair',
        company: 'Aura Dental Clinic',
        phone: '+91 98450 77821',
        whatsapp: '+91 98450 77821',
        email: 'dr.priya@auradental.co',
        address: '100 Feet Road, Indiranagar, Bengaluru',
        city: 'Bengaluru',
        lat: 12.9784,
        lng: 77.6408,
        status: 'Proposal Sent',
        priority: 'Hot',
        source: 'Google Ads',
        serviceInterest: 'Google Ads & Local SEO',
        estimatedValue: 60000,
        notes: 'Sent 6-month SEO + Google Maps ranking proposal.',
        nextFollowUp: todayDate,
        lastContactedAt: iso(-18),
        googleMapsUrl: '',
        preparedWebsiteUrl: '',
      },
      {
        id: crypto.randomUUID(),
        name: 'Rohan Mehta',
        company: 'Urban Nest Interiors',
        phone: '+91 98112 33490',
        whatsapp: '+91 98112 33490',
        email: 'rohan@urbannest.design',
        address: 'Cyber Hub, DLF Phase 2, Gurugram',
        city: 'Gurugram',
        lat: 28.495,
        lng: 77.0895,
        status: 'New',
        priority: 'Warm',
        source: 'Website',
        serviceInterest: 'Website Redesign & SEO',
        estimatedValue: 75000,
        notes: 'Requested portfolio + case studies for luxury interior projects.',
        nextFollowUp: tomorrowDate,
        lastContactedAt: '',
        googleMapsUrl: '',
        preparedWebsiteUrl: '',
      },
      {
        id: crypto.randomUUID(),
        name: 'Sneha Kulkarni',
        company: 'Spice Route Kitchen',
        phone: '+91 97654 11208',
        whatsapp: '+91 97654 11208',
        email: 'sneha@spiceroute.in',
        address: 'FC Road, Shivajinagar, Pune',
        city: 'Pune',
        lat: 18.5284,
        lng: 73.8415,
        status: 'Contacted',
        priority: 'Warm',
        source: 'Referral',
        serviceInterest: 'Social Media Management',
        estimatedValue: 30000,
        notes: 'Looking for reels production and weekend footfall campaigns.',
        nextFollowUp: tomorrowDate,
        lastContactedAt: iso(-24),
        googleMapsUrl: '',
        preparedWebsiteUrl: '',
      },
      {
        id: crypto.randomUUID(),
        name: 'Vikram Patel',
        company: 'Solaris EV Motors',
        phone: '+91 99099 55123',
        whatsapp: '+91 99099 55123',
        email: 'vikram@solarisev.com',
        address: 'SG Highway, Bodakdev, Ahmedabad',
        city: 'Ahmedabad',
        lat: 23.0387,
        lng: 72.5117,
        status: 'Won',
        priority: 'Hot',
        source: 'Google Ads',
        serviceInterest: 'Performance Marketing Retainer',
        estimatedValue: 120000,
        notes: 'Signed annual performance marketing retainer. Onboarding this week.',
        nextFollowUp: '',
        lastContactedAt: iso(-48),
        googleMapsUrl: '',
        preparedWebsiteUrl: '',
      },
    ];

    const insertLead = db.prepare(`
      INSERT INTO leads (
        id, name, company, phone, whatsapp, email, address, city, lat, lng,
        status, priority, source, serviceInterest, estimatedValue, notes,
        nextFollowUp, lastContactedAt, googleMapsUrl, preparedWebsiteUrl, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertActivity = db.prepare(`
      INSERT INTO activities (id, leadId, type, summary, details, createdAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    for (let idx = 0; idx < sampleLeads.length; idx++) {
      const lead = sampleLeads[idx];
      const numericId = String(idx + 1);
      const createdAt = iso(-72);
      insertLead.run(
        numericId,
        lead.name,
        lead.company,
        lead.phone,
        lead.whatsapp,
        lead.email,
        lead.address,
        lead.city,
        lead.lat,
        lead.lng,
        lead.status,
        lead.priority,
        lead.source,
        lead.serviceInterest,
        lead.estimatedValue,
        lead.notes,
        lead.nextFollowUp,
        lead.lastContactedAt,
        lead.googleMapsUrl,
        lead.preparedWebsiteUrl,
        createdAt,
        createdAt
      );
      insertActivity.run(
        crypto.randomUUID(),
        numericId,
        'created',
        'Lead added to Big Boss CRM',
        `Source: ${lead.source} • Service: ${lead.serviceInterest}`,
        createdAt
      );
    }
  }
}

function seedCourses(db: DatabaseSync): void {
  const countRow = db
    .prepare('SELECT COUNT(*) as count FROM courses')
    .get() as { count: number };
  if (countRow.count > 0) return;

  const now = new Date().toISOString();
  const insertCourse = db.prepare(
    `INSERT INTO courses (id, title, category, description, instructor, level, published, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );
  const insertModule = db.prepare(
    `INSERT INTO course_modules (id, courseId, title, sortOrder, createdAt)
     VALUES (?, ?, ?, ?, ?)`
  );
  const insertLesson = db.prepare(
    `INSERT INTO course_lessons (id, moduleId, courseId, title, description, videoUrl, duration, sortOrder, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const catalog = [
    {
      title: 'Web Design Mastery',
      category: 'Web Design',
      description:
        'Master UI/UX design, Figma wireframing, HTML5, modern CSS3, Tailwind CSS, and conversion-focused business website design.',
      instructor: 'Big Boss Design Studio',
      level: 'Beginner to Pro',
      modules: [
        {
          title: 'Module 1: UI/UX & Design Fundamentals',
          lessons: [
            {
              title: 'Color Psychology, Typography & Layout Grids',
              description:
                'How to pick agency-grade brand palettes, readable font pairings, and clean spacing.',
              duration: '14:20',
            },
            {
              title: 'Wireframing & Figma Prototyping',
              description:
                'Designing mobile-first landing pages and high-converting hero sections in Figma.',
              duration: '22:10',
            },
          ],
        },
        {
          title: 'Module 2: HTML5, CSS3 & Responsive Design',
          lessons: [
            {
              title: 'Semantic HTML5 & Flexbox / CSS Grid',
              description:
                'Building responsive layouts that look crisp on mobile, tablet, and desktop.',
              duration: '25:40',
            },
            {
              title: 'Tailwind CSS Rapid Agency Workflow',
              description:
                'Speed up client website delivery with utility-first components.',
              duration: '19:15',
            },
          ],
        },
        {
          title: 'Module 3: Client Portfolio & Launch',
          lessons: [
            {
              title: 'Designing Local Business Websites (Live Project)',
              description:
                'End-to-end website design for an EV showroom / local business client.',
              duration: '31:00',
            },
          ],
        },
      ],
    },
    {
      title: 'SEO & Local Ranking Course',
      category: 'SEO',
      description:
        'Learn Keyword Research, On-Page SEO, Technical SEO, Google Business Profile optimization, and ranking local businesses #1 on Google.',
      instructor: 'Big Boss Growth Team',
      level: 'Complete Practical Course',
      modules: [
        {
          title: 'Module 1: SEO & Keyword Research',
          lessons: [
            {
              title: 'How Google Search Works & Search Intent',
              description:
                'Understanding crawling, indexing, and commercial vs informational keywords.',
              duration: '16:30',
            },
            {
              title: 'Local & High-Intent Keyword Research',
              description:
                'Finding profitable "near me" keywords for local service businesses.',
              duration: '21:00',
            },
          ],
        },
        {
          title: 'Module 2: On-Page, Technical & Local SEO',
          lessons: [
            {
              title: 'On-Page Optimization & Schema Markup',
              description:
                'Titles, meta descriptions, headings, internal links, and LocalBusiness schema.',
              duration: '24:10',
            },
            {
              title: 'Google Business Profile (GMB) Map Pack Mastery',
              description:
                'Ranking client shops in the top 3 Google Maps results.',
              duration: '27:45',
            },
          ],
        },
        {
          title: 'Module 3: Off-Page & Reporting',
          lessons: [
            {
              title: 'Backlinks, Citations & Search Console Reporting',
              description:
                'Building local citations and sending monthly ROI reports to clients.',
              duration: '18:50',
            },
          ],
        },
      ],
    },
    {
      title: 'Full-Stack Web Development',
      category: 'Web Development',
      description:
        'Build production websites and web apps with JavaScript, TypeScript, React, Node.js, Databases, and live cloud deployment.',
      instructor: 'Big Boss Engineering',
      level: 'Beginner to Deployment',
      modules: [
        {
          title: 'Module 1: JavaScript & TypeScript Essentials',
          lessons: [
            {
              title: 'Modern JS (ES6+), DOM & Async Fetch',
              description:
                'Variables, functions, promises, API calls, and interactive DOM manipulation.',
              duration: '26:00',
            },
            {
              title: 'TypeScript for Reliable Apps',
              description:
                'Interfaces, types, and catching bugs before deployment.',
              duration: '19:40',
            },
          ],
        },
        {
          title: 'Module 2: React & Backend APIs',
          lessons: [
            {
              title: 'React Components, Hooks & State Management',
              description:
                'Building fast single-page web applications with React.',
              duration: '32:15',
            },
            {
              title: 'Node.js, Express & SQLite/PostgreSQL APIs',
              description:
                'Creating REST endpoints, file uploads, and database storage.',
              duration: '29:30',
            },
          ],
        },
        {
          title: 'Module 3: GitHub, Hosting & Production Launch',
          lessons: [
            {
              title: 'Git, GitHub Pages & Production Deployment',
              description:
                'Deploying client websites and full-stack apps to production.',
              duration: '20:45',
            },
          ],
        },
      ],
    },
  ];

  for (const c of catalog) {
    const courseId = crypto.randomUUID();
    insertCourse.run(
      courseId,
      c.title,
      c.category,
      c.description,
      c.instructor,
      c.level,
      now,
      now
    );

    c.modules.forEach((m, mIdx) => {
      const moduleId = crypto.randomUUID();
      insertModule.run(moduleId, courseId, m.title, mIdx + 1, now);

      m.lessons.forEach((l, lIdx) => {
        insertLesson.run(
          crypto.randomUUID(),
          moduleId,
          courseId,
          l.title,
          l.description,
          '',
          l.duration,
          lIdx + 1,
          now
        );
      });
    });
  }
}

function seedPaidClients(db: DatabaseSync): void {
  const countRow = db
    .prepare('SELECT COUNT(*) as count FROM paid_clients')
    .get() as { count: number };
  if (countRow.count > 0) return;

  const now = new Date().toISOString();
  const insertClient = db.prepare(
    `INSERT INTO paid_clients (
      id, sourceRow, businessName, contactName, phone, whatsapp, websiteUrl,
      monthlyFee, billingDay, status, notes, createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?)`
  );

  const initialPaidClients = [
    {
      id: '1',
      sourceRow: 13,
      businessName: 'UNIQUE COOLING CENTER',
      contactName: '',
      phone: '+91 9038794132',
      whatsapp: '+91 9038794132',
      websiteUrl: 'https://uniquecoolingcenter.netlify.app/',
      monthlyFee: 2500,
      billingDay: 1,
      notes: 'Monthly paid client (Row 13)',
    },
    {
      id: '2',
      sourceRow: 147,
      businessName: 'Trinayani Boutique',
      contactName: '',
      phone: '+91 9804046490',
      whatsapp: '+91 9804046490',
      websiteUrl: 'https://trinayani-boutique.bigbossdigitalbusiness.workers.dev',
      monthlyFee: 2500,
      billingDay: 1,
      notes: 'Monthly paid client • visited (Row 147)',
    },
    {
      id: '3',
      sourceRow: 153,
      businessName: 'Pori Caterers',
      contactName: '',
      phone: '+91 6289379097',
      whatsapp: '+91 6289379097',
      websiteUrl: '',
      monthlyFee: 2500,
      billingDay: 11,
      notes: 'Monthly paid client • 11/7/2026 (Row 153)',
    },
    {
      id: '4',
      sourceRow: 156,
      businessName: 'Yantra Tattoo Ink',
      contactName: 'Suman',
      phone: '+91 86971 72357',
      whatsapp: '+91 86971 72357',
      websiteUrl: 'https://yantra-tattoo-ink.bigbossdigitalbusiness.workers.dev/',
      monthlyFee: 2500,
      billingDay: 1,
      notes: 'Monthly paid client • Contact: Suman (Row 156)',
    },
  ];

  for (const c of initialPaidClients) {
    insertClient.run(
      c.id,
      c.sourceRow,
      c.businessName,
      c.contactName,
      c.phone,
      c.whatsapp,
      c.websiteUrl,
      c.monthlyFee,
      c.billingDay,
      c.notes,
      now,
      now
    );
  }
}
