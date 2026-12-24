PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role_id INTEGER NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  phone TEXT DEFAULT '',
  department TEXT DEFAULT '',
  avatar_initials TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS applicants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE,
  date_of_birth TEXT DEFAULT '',
  gender TEXT DEFAULT '',
  nationality TEXT DEFAULT '',
  address TEXT DEFAULT '',
  city TEXT DEFAULT '',
  state TEXT DEFAULT '',
  postal_code TEXT DEFAULT '',
  high_school TEXT DEFAULT '',
  graduation_year INTEGER,
  gpa REAL,
  test_score_type TEXT DEFAULT 'SAT',
  test_score TEXT DEFAULT '',
  emergency_contact TEXT DEFAULT '',
  bio TEXT DEFAULT '',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS programs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  degree_level TEXT NOT NULL,
  duration_years REAL NOT NULL,
  tuition_per_year REAL NOT NULL,
  application_fee REAL NOT NULL DEFAULT 75,
  seat_capacity INTEGER NOT NULL DEFAULT 60,
  application_deadline TEXT NOT NULL,
  requirements TEXT NOT NULL,
  description TEXT NOT NULL,
  image_url TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_number TEXT NOT NULL UNIQUE,
  applicant_id INTEGER NOT NULL,
  program_id INTEGER NOT NULL,
  intake_term TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Submitted' CHECK (
    status IN ('Draft', 'Submitted', 'Under Review', 'Approved', 'Rejected', 'Waitlisted', 'Deferred', 'Enrolled')
  ),
  statement_of_purpose TEXT DEFAULT '',
  extracurriculars TEXT DEFAULT '',
  academic_highlights TEXT DEFAULT '',
  fee_status TEXT NOT NULL DEFAULT 'Unpaid' CHECK (fee_status IN ('Unpaid', 'Paid', 'Waiver Requested', 'Waived')),
  fee_waiver_requested INTEGER NOT NULL DEFAULT 0,
  fee_waiver_reason TEXT DEFAULT '',
  submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (applicant_id) REFERENCES applicants(id) ON DELETE CASCADE,
  FOREIGN KEY (program_id) REFERENCES programs(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL,
  applicant_id INTEGER NOT NULL,
  doc_type TEXT NOT NULL,
  original_name TEXT NOT NULL,
  stored_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'Pending' CHECK (verification_status IN ('Pending', 'Verified', 'Missing', 'Rejected')),
  reviewer_note TEXT DEFAULT '',
  uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  FOREIGN KEY (applicant_id) REFERENCES applicants(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS application_checklists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL,
  item_key TEXT NOT NULL,
  item_label TEXT NOT NULL,
  is_required INTEGER NOT NULL DEFAULT 1,
  is_completed INTEGER NOT NULL DEFAULT 0,
  completed_at DATETIME,
  UNIQUE(application_id, item_key),
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reviewers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE,
  specialty TEXT NOT NULL,
  faculty_title TEXT NOT NULL,
  max_assignments INTEGER NOT NULL DEFAULT 15,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reviewer_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL,
  reviewer_id INTEGER NOT NULL,
  assigned_by INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'Assigned' CHECK (status IN ('Assigned', 'In Progress', 'Completed')),
  due_date TEXT DEFAULT '',
  assigned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(application_id, reviewer_id),
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  FOREIGN KEY (reviewer_id) REFERENCES reviewers(id) ON DELETE CASCADE,
  FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assignment_id INTEGER NOT NULL UNIQUE,
  application_id INTEGER NOT NULL,
  reviewer_id INTEGER NOT NULL,
  academic_score INTEGER NOT NULL CHECK (academic_score BETWEEN 1 AND 25),
  essay_score INTEGER NOT NULL CHECK (essay_score BETWEEN 1 AND 25),
  extracurricular_score INTEGER NOT NULL CHECK (extracurricular_score BETWEEN 1 AND 25),
  fit_score INTEGER NOT NULL CHECK (fit_score BETWEEN 1 AND 25),
  total_score INTEGER NOT NULL CHECK (total_score BETWEEN 4 AND 100),
  recommendation TEXT NOT NULL CHECK (recommendation IN ('Approve', 'Waitlist', 'Defer', 'Reject')),
  comments TEXT NOT NULL,
  reviewed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (assignment_id) REFERENCES reviewer_assignments(id) ON DELETE CASCADE,
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  FOREIGN KEY (reviewer_id) REFERENCES reviewers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS admission_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL UNIQUE,
  decided_by INTEGER NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('Approved', 'Rejected', 'Under Review', 'Waitlisted', 'Deferred')),
  offer_letter_code TEXT UNIQUE,
  scholarship_note TEXT DEFAULT '',
  appeal_status TEXT NOT NULL DEFAULT 'None' CHECK (appeal_status IN ('None', 'Requested', 'Under Review', 'Upheld', 'Overturned')),
  appeal_reason TEXT DEFAULT '',
  decision_reason TEXT DEFAULT '',
  decision_date DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS enrollments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL UNIQUE,
  applicant_id INTEGER NOT NULL,
  program_id INTEGER NOT NULL,
  student_id_code TEXT NOT NULL UNIQUE,
  intake_term TEXT NOT NULL,
  deposit_paid INTEGER NOT NULL DEFAULT 0,
  deposit_amount REAL NOT NULL DEFAULT 500,
  enrollment_status TEXT NOT NULL DEFAULT 'Offer Accepted' CHECK (
    enrollment_status IN ('Offer Accepted', 'Deposit Paid', 'Enrolled', 'Withdrawn', 'Deferred')
  ),
  confirmed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  FOREIGN KEY (applicant_id) REFERENCES applicants(id) ON DELETE CASCADE,
  FOREIGN KEY (program_id) REFERENCES programs(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS scholarships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  amount REAL NOT NULL,
  eligibility_criteria TEXT NOT NULL,
  max_recipients INTEGER NOT NULL DEFAULT 10,
  deadline TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS financial_aid (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL,
  applicant_id INTEGER NOT NULL,
  scholarship_id INTEGER,
  household_income REAL DEFAULT 0,
  need_level TEXT NOT NULL DEFAULT 'Medium' CHECK (need_level IN ('Low', 'Medium', 'High', 'Merit')),
  eligibility_status TEXT NOT NULL DEFAULT 'Pending Review' CHECK (eligibility_status IN ('Pending Review', 'Eligible', 'Partially Eligible', 'Not Eligible')),
  requested_amount REAL NOT NULL DEFAULT 0,
  awarded_amount REAL NOT NULL DEFAULT 0,
  award_status TEXT NOT NULL DEFAULT 'Pending' CHECK (award_status IN ('Pending', 'Approved', 'Disbursed', 'Rejected')),
  officer_notes TEXT DEFAULT '',
  reviewed_by INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  FOREIGN KEY (applicant_id) REFERENCES applicants(id) ON DELETE CASCADE,
  FOREIGN KEY (scholarship_id) REFERENCES scholarships(id) ON DELETE SET NULL,
  FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL,
  applicant_id INTEGER NOT NULL,
  payment_type TEXT NOT NULL CHECK (payment_type IN ('Application Fee', 'Enrollment Deposit', 'Tuition Installment')),
  amount REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  method TEXT NOT NULL DEFAULT 'Card',
  receipt_number TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'Completed' CHECK (status IN ('Pending', 'Completed', 'Waived', 'Refunded')),
  paid_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  FOREIGN KEY (applicant_id) REFERENCES applicants(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  channel TEXT NOT NULL,
  lead_source TEXT NOT NULL,
  budget REAL NOT NULL DEFAULT 0,
  target_applicants INTEGER NOT NULL DEFAULT 100,
  leads_generated INTEGER NOT NULL DEFAULT 0,
  conversions INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Planned', 'Active', 'Paused', 'Completed')),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  created_by INTEGER NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS prospective_leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT DEFAULT '',
  program_interest TEXT DEFAULT '',
  lead_source TEXT NOT NULL,
  campaign_id INTEGER,
  engagement_score INTEGER NOT NULL DEFAULT 50,
  stage TEXT NOT NULL DEFAULT 'New' CHECK (stage IN ('New', 'Contacted', 'Event Attended', 'Applied', 'Enrolled')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  event_date TEXT NOT NULL,
  location TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('In-Person', 'Virtual', 'Hybrid')),
  capacity INTEGER NOT NULL DEFAULT 100,
  registration_count INTEGER NOT NULL DEFAULT 0,
  image_url TEXT DEFAULT '',
  created_by INTEGER NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS event_registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL,
  user_id INTEGER,
  attendee_name TEXT NOT NULL,
  attendee_email TEXT NOT NULL,
  check_in_code TEXT NOT NULL UNIQUE,
  attendance_status TEXT NOT NULL DEFAULT 'Registered' CHECK (attendance_status IN ('Registered', 'Checked In', 'Cancelled')),
  registered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  checked_in_at DATETIME,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS message_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id INTEGER NOT NULL,
  recipient_id INTEGER NOT NULL,
  application_id INTEGER,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  template_used TEXT DEFAULT '',
  is_read INTEGER NOT NULL DEFAULT 0,
  sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'info' CHECK (category IN ('info', 'success', 'warning', 'alert')),
  link TEXT DEFAULT '',
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  applicant_id INTEGER NOT NULL,
  officer_id INTEGER NOT NULL,
  appointment_date TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 30,
  topic TEXT NOT NULL,
  meeting_mode TEXT NOT NULL DEFAULT 'Video Call' CHECK (meeting_mode IN ('Video Call', 'In-Person', 'Phone')),
  status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'Completed', 'Cancelled')),
  notes TEXT DEFAULT '',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (applicant_id) REFERENCES applicants(id) ON DELETE CASCADE,
  FOREIGN KEY (officer_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chatbot_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  session_id TEXT NOT NULL,
  sender TEXT NOT NULL CHECK (sender IN ('user', 'assistant')),
  message TEXT NOT NULL,
  intent TEXT DEFAULT 'general',
  escalated INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);
