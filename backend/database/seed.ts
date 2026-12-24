import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { get, run } from './db.ts';
import { UPLOADS_DIR } from '../config/env.ts';

function ensureSampleFile(filename: string, content: string): number {
  const filePath = path.join(UPLOADS_DIR, filename);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, content, 'utf-8');
  }
  return Buffer.byteLength(content, 'utf-8');
}

export async function seedDatabase(): Promise<void> {
  const existingRole = await get<{ count: number }>('SELECT COUNT(*) as count FROM roles');
  if (existingRole && existingRole.count > 0) {
    return;
  }

  // 1. Roles
  const roleDefs = [
    ['Admin', 'Full system administration, user and program management, analytics'],
    ['Admission Officer', 'Manage applications, checklists, reviewer assignments, decisions, events'],
    ['Reviewer / Faculty', 'Evaluate assigned applications with rubric scores and recommendations'],
    ['Student / Applicant', 'Submit applications, upload documents, track status, apply for scholarships'],
    ['Financial Aid Officer', 'Evaluate financial aid eligibility, manage scholarships and deposits'],
  ];
  for (const [name, description] of roleDefs) {
    await run('INSERT INTO roles (name, description) VALUES (?, ?)', [name, description]);
  }

  const roles = {
    admin: (await get<{ id: number }>('SELECT id FROM roles WHERE name = ?', ['Admin']))!.id,
    officer: (await get<{ id: number }>('SELECT id FROM roles WHERE name = ?', ['Admission Officer']))!.id,
    reviewer: (await get<{ id: number }>('SELECT id FROM roles WHERE name = ?', ['Reviewer / Faculty']))!.id,
    student: (await get<{ id: number }>('SELECT id FROM roles WHERE name = ?', ['Student / Applicant']))!.id,
    finaid: (await get<{ id: number }>('SELECT id FROM roles WHERE name = ?', ['Financial Aid Officer']))!.id,
  };

  // 2. Users (passwords hashed via bcryptjs)
  const adminHash = await bcrypt.hash('Admin@123', 10);
  const officerHash = await bcrypt.hash('Officer@123', 10);
  const reviewerHash = await bcrypt.hash('Reviewer@123', 10);
  const finaidHash = await bcrypt.hash('FinAid@123', 10);
  const studentHash = await bcrypt.hash('Student@123', 10);

  const insertUser = async (
    roleId: number,
    fullName: string,
    email: string,
    hash: string,
    phone: string,
    department: string,
    initials: string
  ) => {
    const res = await run(
      `INSERT INTO users (role_id, full_name, email, password_hash, phone, department, avatar_initials)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [roleId, fullName, email, hash, phone, department, initials]
    );
    return res.lastID;
  };

  const adminId = await insertUser(roles.admin, 'Dr. Eleanor Vance', 'admin@nexgile-edusage.edu', adminHash, '+1 (555) 210-1001', 'Office of the Provost', 'EV');
  const officerId = await insertUser(roles.officer, 'Marcus Sterling', 'officer@nexgile-edusage.edu', officerHash, '+1 (555) 210-1002', 'Undergraduate Admissions', 'MS');
  const officer2Id = await insertUser(roles.officer, 'Hannah Alverez', 'halverez@nexgile-edusage.edu', officerHash, '+1 (555) 210-1003', 'Graduate Admissions', 'HA');
  const reviewer1UserId = await insertUser(roles.reviewer, 'Prof. Arvind Patel', 'reviewer@nexgile-edusage.edu', reviewerHash, '+1 (555) 210-2001', 'Computer Science', 'AP');
  const reviewer2UserId = await insertUser(roles.reviewer, 'Dr. Claire Beaumont', 'cbeaumont@nexgile-edusage.edu', reviewerHash, '+1 (555) 210-2002', 'Business & Economics', 'CB');
  const reviewer3UserId = await insertUser(roles.reviewer, 'Dr. Samuel Okafor', 'sokafor@nexgile-edusage.edu', reviewerHash, '+1 (555) 210-2003', 'Life Sciences', 'SO');
  const finaidId = await insertUser(roles.finaid, 'Nadia Kowalski', 'finaid@nexgile-edusage.edu', finaidHash, '+1 (555) 210-3001', 'Student Financial Services', 'NK');

  const studentUsers = [
    { name: 'Priya Sharma', email: 'priya.sharma@student.edu', phone: '+1 (555) 401-8821', initials: 'PS', dob: '2005-04-12', gender: 'Female', nation: 'United States', city: 'Austin', state: 'TX', hs: 'Westlake High School', grad: 2026, gpa: 3.92, sat: '1480', bio: 'Robotics team captain focused on applied machine learning and civic tech.' },
    { name: 'Daniel Kim', email: 'daniel.kim@student.edu', phone: '+1 (555) 401-8822', initials: 'DK', dob: '2005-09-23', gender: 'Male', nation: 'South Korea', city: 'Seattle', state: 'WA', hs: 'Bellevue Preparatory', grad: 2026, gpa: 3.81, sat: '1430', bio: 'Debate society president interested in sustainable finance and analytics.' },
    { name: 'Amara Mensah', email: 'amara.mensah@student.edu', phone: '+1 (555) 401-8823', initials: 'AM', dob: '2004-11-08', gender: 'Female', nation: 'Canada', city: 'Boston', state: 'MA', hs: 'Cambridge Latin School', grad: 2026, gpa: 3.96, sat: '1510', bio: 'Biomedical research intern investigating cellular protein folding.' },
    { name: 'Lucas Fernandez', email: 'lucas.fernandez@student.edu', phone: '+1 (555) 401-8824', initials: 'LF', dob: '2005-01-30', gender: 'Male', nation: 'Spain', city: 'Miami', state: 'FL', hs: 'Coral Gables Academy', grad: 2026, gpa: 3.55, sat: '1320', bio: 'Varsity swimmer and aspiring structural engineer.' },
    { name: 'Mei-Ling Zhou', email: 'meiling.zhou@student.edu', phone: '+1 (555) 401-8825', initials: 'MZ', dob: '2004-07-19', gender: 'Female', nation: 'United States', city: 'San Jose', state: 'CA', hs: 'Lynbrook High School', grad: 2026, gpa: 3.88, sat: '1460', bio: 'Statistical modeling enthusiast and school newspaper data editor.' },
    { name: 'Ethan Brooks', email: 'ethan.brooks@student.edu', phone: '+1 (555) 401-8826', initials: 'EB', dob: '2005-06-02', gender: 'Male', nation: 'United Kingdom', city: 'Chicago', state: 'IL', hs: 'Northside College Prep', grad: 2026, gpa: 3.38, sat: '1260', bio: 'Community volunteer organizing youth coding workshops.' },
    { name: 'Sofia Rossi', email: 'sofia.rossi@student.edu', phone: '+1 (555) 401-8827', initials: 'SR', dob: '2004-12-14', gender: 'Female', nation: 'Italy', city: 'New York', state: 'NY', hs: 'Stuyvesant High School', grad: 2026, gpa: 3.91, sat: '1490', bio: 'Interested in urban sustainability, public policy, and economics.' },
    { name: 'Kabir Mehta', email: 'kabir.mehta@student.edu', phone: '+1 (555) 401-8828', initials: 'KM', dob: '2005-03-07', gender: 'Male', nation: 'India', city: 'Raleigh', state: 'NC', hs: 'Enloe Magnet High School', grad: 2026, gpa: 3.74, sat: '1410', bio: 'Cybersecurity competition finalist and open-source contributor.' },
  ];

  const applicantIds: number[] = [];
  const studentUserIds: number[] = [];
  for (const s of studentUsers) {
    const uid = await insertUser(roles.student, s.name, s.email, studentHash, s.phone, 'Prospective Student', s.initials);
    studentUserIds.push(uid);
    const appRes = await run(
      `INSERT INTO applicants (user_id, date_of_birth, gender, nationality, address, city, state, postal_code, high_school, graduation_year, gpa, test_score_type, test_score, emergency_contact, bio)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uid, s.dob, s.gender, s.nation, '420 Campus View Dr', s.city, s.state, '78701', s.hs, s.grad, s.gpa, 'SAT', s.sat, s.phone, s.bio]
    );
    applicantIds.push(appRes.lastID);
  }

  // 3. Reviewers
  const rev1 = (await run('INSERT INTO reviewers (user_id, specialty, faculty_title, max_assignments) VALUES (?, ?, ?, ?)', [reviewer1UserId, 'Computer Science & Data Systems', 'Associate Professor', 20])).lastID;
  const rev2 = (await run('INSERT INTO reviewers (user_id, specialty, faculty_title, max_assignments) VALUES (?, ?, ?, ?)', [reviewer2UserId, 'Business Analytics & Economics', 'Professor of Management', 18])).lastID;
  const rev3 = (await run('INSERT INTO reviewers (user_id, specialty, faculty_title, max_assignments) VALUES (?, ?, ?, ?)', [reviewer3UserId, 'Biomedical & Life Sciences', 'Senior Faculty Fellow', 15])).lastID;

  // 4. Programs
  const programDefs = [
    {
      code: 'BSCS-2026',
      name: 'B.S. Computer Science',
      department: 'Engineering & Computing',
      degree: 'Undergraduate',
      duration: 4,
      tuition: 34800,
      fee: 75,
      capacity: 120,
      deadline: '2026-06-15',
      req: 'Minimum GPA 3.5, High School Calculus, SAT 1350+ or ACT 29+, Official Transcript, Statement of Purpose, 2 Recommendation Letters.',
      desc: 'Rigorous curriculum covering algorithms, distributed systems, software engineering, and machine intelligence with hands-on capstone labs.',
      img: '/src/assets/images/program_computer_science_1797828090781.jpg',
    },
    {
      code: 'MSDS-2026',
      name: 'M.S. Data Science & Analytics',
      department: 'Engineering & Computing',
      degree: 'Graduate',
      duration: 2,
      tuition: 41200,
      fee: 90,
      capacity: 60,
      deadline: '2026-05-30',
      req: 'Bachelor degree in STEM/Quant field, GPA 3.3+, Linear Algebra & Statistics, Resume, Transcript, Statement of Purpose.',
      desc: 'Applied graduate program combining statistical inference, scalable data pipelines, and real-world industry research projects.',
      img: '/src/assets/images/campus_library_study_1797828088856.jpg',
    },
    {
      code: 'BBA-2026',
      name: 'B.B.A. Global Business Administration',
      department: 'School of Business',
      degree: 'Undergraduate',
      duration: 4,
      tuition: 31500,
      fee: 65,
      capacity: 100,
      deadline: '2026-07-01',
      req: 'Minimum GPA 3.2, Official Transcript, Personal Essay, Leadership Portfolio, 1 Academic Recommendation.',
      desc: 'Interdisciplinary training in corporate finance, operations, global strategy, and ethical organizational leadership.',
      img: '/src/assets/images/program_business_hall_1797828088969.jpg',
    },
    {
      code: 'BSBIO-2026',
      name: 'B.S. Biomedical Sciences',
      department: 'Life & Health Sciences',
      degree: 'Undergraduate',
      duration: 4,
      tuition: 36400,
      fee: 75,
      capacity: 80,
      deadline: '2026-06-01',
      req: 'Minimum GPA 3.4, Lab Biology & Chemistry coursework, Official Transcript, Statement of Purpose, 2 Science Recommendations.',
      desc: 'Laboratory-intensive program preparing students for medical research, biotechnology, and clinical health professions.',
      img: '/src/assets/images/program_life_sciences_1797828089248.jpg',
    },
    {
      code: 'MBA-2026',
      name: 'MBA Executive Strategy',
      department: 'School of Business',
      degree: 'Graduate',
      duration: 2,
      tuition: 48000,
      fee: 110,
      capacity: 50,
      deadline: '2026-05-15',
      req: 'Undergraduate degree, 2+ years work experience, GMAT/GRE or waiver, Resume, 2 Professional References, Essays.',
      desc: 'Cohort-based executive degree emphasizing strategic decision-making, financial stewardship, and global market operations.',
      img: '/src/assets/images/hero_university_campus_1797828086306.jpg',
    },
    {
      code: 'BAEC-2026',
      name: 'B.A. Economics & Public Policy',
      department: 'Social Sciences',
      degree: 'Undergraduate',
      duration: 4,
      tuition: 29800,
      fee: 65,
      capacity: 75,
      deadline: '2026-07-10',
      req: 'Minimum GPA 3.2, Official Transcript, Analytical Writing Sample, Statement of Purpose.',
      desc: 'Analytical study of micro/macroeconomics, econometrics, civic governance, and evidence-based public policy evaluation.',
      img: '/src/assets/images/campus_event_orientation_1797828089934.jpg',
    },
  ];

  const programIds: number[] = [];
  for (const p of programDefs) {
    const res = await run(
      `INSERT INTO programs (code, name, department, degree_level, duration_years, tuition_per_year, application_fee, seat_capacity, application_deadline, requirements, description, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [p.code, p.name, p.department, p.degree, p.duration, p.tuition, p.fee, p.capacity, p.deadline, p.req, p.desc, p.img]
    );
    programIds.push(res.lastID);
  }

  // 5. Applications (spread across months for analytics chart)
  const appSeeds = [
    { num: 'APP-2026-1001', appIdx: 0, progIdx: 0, term: 'Fall 2026', status: 'Approved', feeStatus: 'Paid', waiver: 0, date: '2026-01-14 10:15:00', sop: 'I aim to research accessible robotics and edge computer vision at Nexgile-EduSage.' },
    { num: 'APP-2026-1002', appIdx: 0, progIdx: 1, term: 'Fall 2026', status: 'Under Review', feeStatus: 'Paid', waiver: 0, date: '2026-03-04 14:22:00', sop: 'Combining foundational computer science with applied statistical modeling.' },
    { num: 'APP-2026-1003', appIdx: 1, progIdx: 2, term: 'Fall 2026', status: 'Enrolled', feeStatus: 'Paid', waiver: 0, date: '2026-01-22 09:40:00', sop: 'I want to bridge quantitative analysis and sustainable capital markets.' },
    { num: 'APP-2026-1004', appIdx: 2, progIdx: 3, term: 'Fall 2026', status: 'Enrolled', feeStatus: 'Paid', waiver: 0, date: '2026-02-05 11:05:00', sop: 'My laboratory internship deepened my commitment to molecular diagnostics.' },
    { num: 'APP-2026-1005', appIdx: 3, progIdx: 0, term: 'Fall 2026', status: 'Waitlisted', feeStatus: 'Waived', waiver: 1, date: '2026-02-19 16:30:00', sop: 'Dedicated to building reliable systems software for civic infrastructure.' },
    { num: 'APP-2026-1006', appIdx: 4, progIdx: 1, term: 'Fall 2026', status: 'Approved', feeStatus: 'Paid', waiver: 0, date: '2026-03-11 08:50:00', sop: 'My work in data journalism showed me how clear models inform public choices.' },
    { num: 'APP-2026-1007', appIdx: 5, progIdx: 2, term: 'Fall 2026', status: 'Rejected', feeStatus: 'Paid', waiver: 0, date: '2026-03-28 15:10:00', sop: 'Passionate about nonprofit operations and community entrepreneurship.' },
    { num: 'APP-2026-1008', appIdx: 6, progIdx: 5, term: 'Fall 2026', status: 'Enrolled', feeStatus: 'Paid', waiver: 0, date: '2026-04-03 13:20:00', sop: 'Studying fiscal policy and housing economics to improve urban equity.' },
    { num: 'APP-2026-1009', appIdx: 7, progIdx: 0, term: 'Fall 2026', status: 'Under Review', feeStatus: 'Waiver Requested', waiver: 1, date: '2026-04-16 10:00:00', sop: 'Open-source security researcher eager to pursue formal systems engineering.' },
    { num: 'APP-2026-1010', appIdx: 6, progIdx: 4, term: 'Spring 2027', status: 'Deferred', feeStatus: 'Paid', waiver: 0, date: '2026-05-02 09:15:00', sop: 'Seeking executive management training after completing undergraduate thesis.' },
    { num: 'APP-2026-1011', appIdx: 1, progIdx: 5, term: 'Fall 2026', status: 'Submitted', feeStatus: 'Unpaid', waiver: 0, date: '2026-05-19 17:45:00', sop: 'Exploring macroeconomic trade policy alongside international business.' },
    { num: 'APP-2026-1012', appIdx: 4, progIdx: 0, term: 'Fall 2026', status: 'Submitted', feeStatus: 'Paid', waiver: 0, date: '2026-06-01 12:30:00', sop: 'Applying computational methods to large-scale educational datasets.' },
  ];

  const applicationIds: number[] = [];
  for (const a of appSeeds) {
    const res = await run(
      `INSERT INTO applications (application_number, applicant_id, program_id, intake_term, status, statement_of_purpose, extracurriculars, academic_highlights, fee_status, fee_waiver_requested, fee_waiver_reason, submitted_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        a.num,
        applicantIds[a.appIdx],
        programIds[a.progIdx],
        a.term,
        a.status,
        a.sop,
        'Student council, community tutoring, academic olympiad',
        'AP Scholar with Distinction, Honor Roll (4 semesters)',
        a.feeStatus,
        a.waiver,
        a.waiver ? 'First-generation household financial need' : '',
        a.date,
        a.date,
      ]
    );
    const appId = res.lastID;
    applicationIds.push(appId);

    // Checklist items for every application
    const items = [
      ['profile', 'Complete applicant profile', 1, 1],
      ['transcript', 'Official academic transcript', 1, a.status === 'Submitted' ? 0 : 1],
      ['id_proof', 'Government ID / Passport copy', 1, 1],
      ['sop', 'Statement of purpose', 1, 1],
      ['recommendation', 'Recommendation letter', 1, a.appIdx % 2 === 0 ? 1 : 0],
      ['fee', 'Application fee or waiver approval', 1, a.feeStatus === 'Paid' || a.feeStatus === 'Waived' ? 1 : 0],
    ] as const;
    for (const [key, label, req, done] of items) {
      await run(
        `INSERT INTO application_checklists (application_id, item_key, item_label, is_required, is_completed, completed_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [appId, key, label, req, done, done ? a.date : null]
      );
    }
  }

  // 6. Documents (real placeholder files in backend/uploads so downloads work)
  const docSize1 = ensureSampleFile('sample_transcript_priya.txt', 'OFFICIAL ACADEMIC TRANSCRIPT\nStudent: Priya Sharma\nGPA: 3.92 / 4.00\nWestlake High School - Class of 2026\n');
  const docSize2 = ensureSampleFile('sample_sop_priya.txt', 'STATEMENT OF PURPOSE\nApplicant: Priya Sharma\nProgram: B.S. Computer Science\nFocus: Accessible robotics and edge computer vision.\n');
  const docSize3 = ensureSampleFile('sample_transcript_daniel.txt', 'OFFICIAL ACADEMIC TRANSCRIPT\nStudent: Daniel Kim\nGPA: 3.81 / 4.00\nBellevue Preparatory - Class of 2026\n');
  const docSize4 = ensureSampleFile('sample_transcript_amara.txt', 'OFFICIAL ACADEMIC TRANSCRIPT\nStudent: Amara Mensah\nGPA: 3.96 / 4.00\nCambridge Latin School - Class of 2026\n');
  const docSize5 = ensureSampleFile('sample_cert_meiling.txt', 'AWARD CERTIFICATE\nRecipient: Mei-Ling Zhou\nNational Statistics Olympiad - Gold Distinction\n');

  const docRows = [
    [applicationIds[0], applicantIds[0], 'Transcript', 'Priya_Sharma_Transcript.txt', 'sample_transcript_priya.txt', 'text/plain', docSize1, 'Verified', 'GPA matches applicant record'],
    [applicationIds[0], applicantIds[0], 'Statement of Purpose', 'Priya_Sharma_SOP.txt', 'sample_sop_priya.txt', 'text/plain', docSize2, 'Verified', 'Strong clarity and goals'],
    [applicationIds[1], applicantIds[0], 'ID Proof', 'Priya_Passport_Copy.txt', 'sample_sop_priya.txt', 'text/plain', docSize2, 'Pending', 'Awaiting registrar check'],
    [applicationIds[2], applicantIds[1], 'Transcript', 'Daniel_Kim_Transcript.txt', 'sample_transcript_daniel.txt', 'text/plain', docSize3, 'Verified', 'Verified official copy'],
    [applicationIds[3], applicantIds[2], 'Transcript', 'Amara_Mensah_Transcript.txt', 'sample_transcript_amara.txt', 'text/plain', docSize4, 'Verified', 'Exemplary coursework'],
    [applicationIds[5], applicantIds[4], 'Certificate', 'MeiLing_Zhou_Certificate.txt', 'sample_cert_meiling.txt', 'text/plain', docSize5, 'Verified', 'Competition honor verified'],
    [applicationIds[8], applicantIds[7], 'Transcript', 'Kabir_Transcript_Pending.txt', 'sample_transcript_priya.txt', 'text/plain', docSize1, 'Missing', 'Final semester grade sheet missing'],
  ];
  for (const d of docRows) {
    await run(
      `INSERT INTO documents (application_id, applicant_id, doc_type, original_name, stored_filename, mime_type, file_size, verification_status, reviewer_note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      d
    );
  }

  // 7. Reviewer Assignments & Reviews
  const assignDefs = [
    { appIdx: 0, rev: rev1, status: 'Completed', due: '2026-02-01', scores: [24, 23, 22, 24], rec: 'Approve', note: 'Outstanding quantitative preparation and clear engineering direction.' },
    { appIdx: 1, rev: rev1, status: 'Assigned', due: '2026-06-05', scores: null, rec: '', note: '' },
    { appIdx: 2, rev: rev2, status: 'Completed', due: '2026-02-15', scores: [22, 22, 23, 22], rec: 'Approve', note: 'Strong leadership record and thoughtful interest in finance.' },
    { appIdx: 3, rev: rev3, status: 'Completed', due: '2026-02-20', scores: [25, 23, 22, 25], rec: 'Approve', note: 'Top 1% laboratory research background among incoming applicants.' },
    { appIdx: 4, rev: rev1, status: 'Completed', due: '2026-03-10', scores: [18, 19, 17, 18], rec: 'Waitlist', note: 'Solid potential; quantitative coursework slightly below cohort median.' },
    { appIdx: 5, rev: rev1, status: 'Completed', due: '2026-04-01', scores: [23, 22, 21, 22], rec: 'Approve', note: 'Strong applied statistical work and clear communication.' },
    { appIdx: 6, rev: rev2, status: 'Completed', due: '2026-04-12', scores: [14, 15, 16, 14], rec: 'Reject', note: 'Academic preparation does not yet meet program prerequisites.' },
    { appIdx: 7, rev: rev2, status: 'Completed', due: '2026-04-25', scores: [24, 24, 21, 23], rec: 'Approve', note: 'Exceptional analytical writing and civic engagement.' },
    { appIdx: 8, rev: rev1, status: 'In Progress', due: '2026-06-12', scores: null, rec: '', note: '' },
  ];

  for (const asgn of assignDefs) {
    const aRes = await run(
      `INSERT INTO reviewer_assignments (application_id, reviewer_id, assigned_by, status, due_date)
       VALUES (?, ?, ?, ?, ?)`,
      [applicationIds[asgn.appIdx], asgn.rev, officerId, asgn.status, asgn.due]
    );
    if (asgn.scores) {
      const total = asgn.scores.reduce((s, n) => s + n, 0);
      await run(
        `INSERT INTO reviews (assignment_id, application_id, reviewer_id, academic_score, essay_score, extracurricular_score, fit_score, total_score, recommendation, comments)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [aRes.lastID, applicationIds[asgn.appIdx], asgn.rev, asgn.scores[0], asgn.scores[1], asgn.scores[2], asgn.scores[3], total, asgn.rec, asgn.note]
      );
    }
  }

  // 8. Admission Decisions
  const decisionDefs = [
    [applicationIds[0], officerId, 'Approved', 'OFR-2026-1001', 'Eligible for Dean Merit Scholarship review', 'None', '', 'Strong academic record and faculty endorsement.'],
    [applicationIds[2], officerId, 'Approved', 'OFR-2026-1003', 'Leadership Grant applied', 'None', '', 'Confirmed admission to Fall 2026 cohort.'],
    [applicationIds[3], officer2Id, 'Approved', 'OFR-2026-1004', 'Full Research Honors Award eligible', 'None', '', 'Exceptional biomedical research credentials.'],
    [applicationIds[4], officerId, 'Waitlisted', 'OFR-2026-1005', '', 'Requested', 'Submitted additional spring semester AP Calculus grades for reconsideration.', 'Placed on priority waitlist for Fall 2026.'],
    [applicationIds[5], officer2Id, 'Approved', 'OFR-2026-1006', 'Merit award consideration', 'None', '', 'Excellent data science background.'],
    [applicationIds[6], officerId, 'Rejected', null, '', 'None', '', 'Prerequisites not met for this admission cycle.'],
    [applicationIds[7], officerId, 'Approved', 'OFR-2026-1008', 'Policy Fellows stipend', 'None', '', 'Strong fit for Economics & Public Policy.'],
    [applicationIds[9], officer2Id, 'Deferred', 'OFR-2026-1010', '', 'None', '', 'Deferred to Spring 2027 intake per applicant timeline.'],
  ];
  for (const dec of decisionDefs) {
    await run(
      `INSERT INTO admission_decisions (application_id, decided_by, decision, offer_letter_code, scholarship_note, appeal_status, appeal_reason, decision_reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      dec
    );
  }

  // 9. Enrollments
  await run(
    `INSERT INTO enrollments (application_id, applicant_id, program_id, student_id_code, intake_term, deposit_paid, deposit_amount, enrollment_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [applicationIds[2], applicantIds[1], programIds[2], 'STU-2026-0401', 'Fall 2026', 1, 500, 'Enrolled']
  );
  await run(
    `INSERT INTO enrollments (application_id, applicant_id, program_id, student_id_code, intake_term, deposit_paid, deposit_amount, enrollment_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [applicationIds[3], applicantIds[2], programIds[3], 'STU-2026-0402', 'Fall 2026', 1, 500, 'Enrolled']
  );
  await run(
    `INSERT INTO enrollments (application_id, applicant_id, program_id, student_id_code, intake_term, deposit_paid, deposit_amount, enrollment_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [applicationIds[7], applicantIds[6], programIds[5], 'STU-2026-0403', 'Fall 2026', 1, 500, 'Enrolled']
  );

  // 10. Scholarships
  const s1 = (await run(
    `INSERT INTO scholarships (name, code, description, amount, eligibility_criteria, max_recipients, deadline)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ['Nexgile Merit Excellence Award', 'SCH-MERIT', 'Renewable tuition scholarship recognizing exceptional academic achievement.', 12000, 'GPA 3.8+, SAT 1450+ or equivalent, approved admission offer', 15, '2026-07-01']
  )).lastID;
  const s2 = (await run(
    `INSERT INTO scholarships (name, code, description, amount, eligibility_criteria, max_recipients, deadline)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ['First-Generation Opportunity Grant', 'SCH-FGEN', 'Need-based financial support for first-generation college students.', 8500, 'Demonstrated financial need, household income under $75,000', 25, '2026-07-15']
  )).lastID;
  const s3 = (await run(
    `INSERT INTO scholarships (name, code, description, amount, eligibility_criteria, max_recipients, deadline)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ['STEM Research Fellowship', 'SCH-STEM', 'Awarded to incoming Computing and Life Science researchers.', 10000, 'STEM program applicant, documented lab or open-source project', 12, '2026-06-30']
  )).lastID;
  const s4 = (await run(
    `INSERT INTO scholarships (name, code, description, amount, eligibility_criteria, max_recipients, deadline)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ['Global Leaders Tuition Credit', 'SCH-GLBL', 'Supporting international scholars demonstrating civic leadership.', 7000, 'International citizenship and documented community impact', 10, '2026-07-10']
  )).lastID;

  // 11. Financial Aid applications
  const aidRows = [
    [applicationIds[0], applicantIds[0], s1, 68000, 'Merit', 'Eligible', 12000, 12000, 'Approved', 'Meets full GPA and standardized test criteria.', finaidId],
    [applicationIds[2], applicantIds[1], s4, 82000, 'Medium', 'Eligible', 7000, 7000, 'Disbursed', 'Applied toward Fall 2026 tuition balance.', finaidId],
    [applicationIds[3], applicantIds[2], s3, 54000, 'High', 'Eligible', 10000, 10000, 'Approved', 'Strong research portfolio verified by Life Sciences faculty.', finaidId],
    [applicationIds[4], applicantIds[3], s2, 42000, 'High', 'Eligible', 8500, 0, 'Pending', 'Pending final waitlist resolution.', finaidId],
    [applicationIds[5], applicantIds[4], s1, 95000, 'Merit', 'Partially Eligible', 12000, 8000, 'Approved', 'Partial merit award approved.', finaidId],
    [applicationIds[8], applicantIds[7], s2, 48000, 'High', 'Pending Review', 8500, 0, 'Pending', 'Verifying income documentation.', null],
  ];
  for (const r of aidRows) {
    await run(
      `INSERT INTO financial_aid (application_id, applicant_id, scholarship_id, household_income, need_level, eligibility_status, requested_amount, awarded_amount, award_status, officer_notes, reviewed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      r
    );
  }

  // 12. Payments
  const paymentRows = [
    [applicationIds[0], applicantIds[0], 'Application Fee', 75, 'USD', 'Card', 'RCP-2026-0001', 'Completed', '2026-01-14 10:20:00'],
    [applicationIds[1], applicantIds[0], 'Application Fee', 90, 'USD', 'Card', 'RCP-2026-0002', 'Completed', '2026-03-04 14:25:00'],
    [applicationIds[2], applicantIds[1], 'Application Fee', 65, 'USD', 'Card', 'RCP-2026-0003', 'Completed', '2026-01-22 09:44:00'],
    [applicationIds[2], applicantIds[1], 'Enrollment Deposit', 500, 'USD', 'Bank Transfer', 'RCP-2026-0004', 'Completed', '2026-03-01 11:00:00'],
    [applicationIds[3], applicantIds[2], 'Application Fee', 75, 'USD', 'Card', 'RCP-2026-0005', 'Completed', '2026-02-05 11:10:00'],
    [applicationIds[3], applicantIds[2], 'Enrollment Deposit', 500, 'USD', 'Card', 'RCP-2026-0006', 'Completed', '2026-03-14 15:10:00'],
    [applicationIds[4], applicantIds[3], 'Application Fee', 0, 'USD', 'Fee Waiver', 'RCP-2026-0007', 'Waived', '2026-02-19 16:35:00'],
    [applicationIds[5], applicantIds[4], 'Application Fee', 90, 'USD', 'Card', 'RCP-2026-0008', 'Completed', '2026-03-11 08:55:00'],
    [applicationIds[7], applicantIds[6], 'Enrollment Deposit', 500, 'USD', 'Card', 'RCP-2026-0009', 'Completed', '2026-05-01 10:15:00'],
  ];
  for (const p of paymentRows) {
    await run(
      `INSERT INTO payments (application_id, applicant_id, payment_type, amount, currency, method, receipt_number, status, paid_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p
    );
  }

  // 13. Campaigns & Prospective Leads
  const camp1 = (await run(
    `INSERT INTO campaigns (name, channel, lead_source, budget, target_applicants, leads_generated, conversions, status, start_date, end_date, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['Fall 2026 STEM Outreach', 'Digital Search & Webinars', 'Search Engine', 18000, 250, 640, 118, 'Active', '2026-01-01', '2026-06-30', officerId]
  )).lastID;
  const camp2 = (await run(
    `INSERT INTO campaigns (name, channel, lead_source, budget, target_applicants, leads_generated, conversions, status, start_date, end_date, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['High School Counselor Tour', 'In-Person Visits', 'School Referral', 12500, 150, 320, 76, 'Active', '2026-02-01', '2026-05-30', officerId]
  )).lastID;
  const camp3 = (await run(
    `INSERT INTO campaigns (name, channel, lead_source, budget, target_applicants, leads_generated, conversions, status, start_date, end_date, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['Global Graduate Scholars Fair', 'Virtual Events', 'Partner Network', 9500, 90, 210, 44, 'Planned', '2026-06-01', '2026-09-15', officer2Id]
  )).lastID;

  const leadRows = [
    ['Maya Lin', 'maya.lin@example.org', '+1 (555) 700-1122', 'B.S. Computer Science', 'Search Engine', camp1, 88, 'Event Attended'],
    ['Jordan Reyes', 'jordan.reyes@example.org', '+1 (555) 700-1123', 'B.B.A. Global Business Administration', 'School Referral', camp2, 74, 'Contacted'],
    ['Aisha Al-Mansoor', 'aisha.m@example.org', '+1 (555) 700-1124', 'M.S. Data Science & Analytics', 'Partner Network', camp3, 92, 'Applied'],
    ['Noah Takahashi', 'noah.t@example.org', '+1 (555) 700-1125', 'B.S. Biomedical Sciences', 'Search Engine', camp1, 61, 'New'],
    ['Olivia Grant', 'olivia.grant@example.org', '+1 (555) 700-1126', 'B.A. Economics & Public Policy', 'School Referral', camp2, 85, 'Enrolled'],
  ];
  for (const l of leadRows) {
    await run(
      `INSERT INTO prospective_leads (full_name, email, phone, program_interest, lead_source, campaign_id, engagement_score, stage)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      l
    );
  }

  // 14. Events & Registrations
  const ev1 = (await run(
    `INSERT INTO events (title, category, description, event_date, location, mode, capacity, registration_count, image_url, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['Autumn Campus Open House', 'Open House', 'Tour academic halls, meet department chairs, and attend live admissions workshops.', '2026-05-24 09:30', 'Main Pavilion Courtyard', 'In-Person', 200, 3, '/src/assets/images/campus_event_orientation_1797828089934.jpg', officerId]
  )).lastID;
  const ev2 = (await run(
    `INSERT INTO events (title, category, description, event_date, location, mode, capacity, registration_count, image_url, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['Computer Science Lab Showcase', 'Program Spotlight', 'Live demonstrations of undergraduate robotics, distributed systems, and capstone projects.', '2026-06-08 14:00', 'Turing Engineering Atrium', 'Hybrid', 120, 1, '/src/assets/images/program_computer_science_1797828090781.jpg', officerId]
  )).lastID;
  const ev3 = (await run(
    `INSERT INTO events (title, category, description, event_date, location, mode, capacity, registration_count, image_url, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ['Financial Aid & Scholarship Webinar', 'Financial Aid', 'Understand eligibility rules, merit scholarships, fee waivers, and enrollment deposit steps.', '2026-06-14 17:00', 'Online Broadcast', 'Virtual', 300, 1, '/src/assets/images/campus_library_study_1797828088856.jpg', finaidId]
  )).lastID;

  const regRows = [
    [ev1, studentUserIds[0], 'Priya Sharma', 'priya.sharma@student.edu', 'EVT-CHK-1001', 'Checked In', '2026-05-24 09:15:00'],
    [ev1, studentUserIds[1], 'Daniel Kim', 'daniel.kim@student.edu', 'EVT-CHK-1002', 'Registered', null],
    [ev1, null, 'Maya Lin', 'maya.lin@example.org', 'EVT-CHK-1003', 'Checked In', '2026-05-24 09:22:00'],
    [ev2, studentUserIds[0], 'Priya Sharma', 'priya.sharma@student.edu', 'EVT-CHK-2001', 'Registered', null],
    [ev3, studentUserIds[4], 'Mei-Ling Zhou', 'meiling.zhou@student.edu', 'EVT-CHK-3001', 'Registered', null],
  ];
  for (const r of regRows) {
    await run(
      `INSERT INTO event_registrations (event_id, user_id, attendee_name, attendee_email, check_in_code, attendance_status, checked_in_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      r
    );
  }

  // 15. Message Templates, Messages, Notifications, Appointments
  const templates = [
    ['Missing Document Reminder', 'Checklist', 'Action Needed: Missing Application Document', 'Hello {{name}}, please upload your remaining required document(s) in the portal so your application can proceed to faculty review.'],
    ['Admission Offer Letter', 'Decision', 'Congratulations! Offer of Admission to Nexgile-EduSage', 'Dear {{name}}, we are delighted to extend an offer of admission for the Fall 2026 cohort. Please review your offer letter and confirm your enrollment deposit in the portal.'],
    ['Scholarship Update', 'Financial Aid', 'Update on Your Scholarship & Financial Aid Application', 'Hello {{name}}, your financial aid package has been updated by the Student Financial Services office. Sign in to view your award breakdown.'],
    ['Interview Invitation', 'Review', 'Invitation to Admissions Advising Session', 'Hello {{name}}, our admissions committee would like to schedule a brief 30-minute advising conversation regarding your submitted application.'],
  ];
  for (const t of templates) {
    await run('INSERT INTO message_templates (name, category, subject, body) VALUES (?, ?, ?, ?)', t);
  }

  await run(
    `INSERT INTO messages (sender_id, recipient_id, application_id, subject, body, template_used, is_read)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [officerId, studentUserIds[0], applicationIds[0], 'Congratulations! Offer of Admission to B.S. Computer Science', 'Dear Priya, congratulations on your admission to the Fall 2026 B.S. Computer Science cohort. Your official offer code is OFR-2026-1001.', 'Admission Offer Letter', 0]
  );
  await run(
    `INSERT INTO messages (sender_id, recipient_id, application_id, subject, body, template_used, is_read)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [studentUserIds[0], officerId, applicationIds[0], 'Re: Offer Confirmation & Scholarship Question', 'Thank you very much! I am also reviewing the Nexgile Merit Excellence Award timeline before submitting my deposit.', '', 1]
  );
  await run(
    `INSERT INTO messages (sender_id, recipient_id, application_id, subject, body, template_used, is_read)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [finaidId, studentUserIds[0], applicationIds[0], 'Nexgile Merit Excellence Award Approved', 'Hello Priya, your $12,000 renewable Merit Excellence Award has been approved pending enrollment confirmation.', 'Scholarship Update', 0]
  );

  const notifRows = [
    [studentUserIds[0], 'Admission offer issued', 'Your application APP-2026-1001 (B.S. Computer Science) has been approved.', 'success', '/applications'],
    [studentUserIds[0], 'Merit scholarship approved', 'You have been awarded $12,000 under Nexgile Merit Excellence Award.', 'success', '/scholarships'],
    [studentUserIds[7], 'Missing document alert', 'Please upload your final semester transcript for APP-2026-1009.', 'warning', '/documents'],
    [officerId, 'Appeal submitted', 'Lucas Fernandez requested an appeal review on APP-2026-1005.', 'alert', '/decisions'],
    [reviewer1UserId, '2 reviews assigned', 'You have 2 pending applications assigned for faculty evaluation.', 'info', '/reviewer'],
    [adminId, 'Monthly enrollment report ready', 'Fall 2026 conversion analytics are updated with latest deposit confirmations.', 'info', '/analytics'],
    [finaidId, 'Pending aid review', '1 financial aid application is awaiting eligibility verification.', 'warning', '/scholarships'],
  ];
  for (const n of notifRows) {
    await run(
      'INSERT INTO notifications (user_id, title, message, category, link) VALUES (?, ?, ?, ?, ?)',
      n
    );
  }

  await run(
    `INSERT INTO appointments (applicant_id, officer_id, appointment_date, duration_minutes, topic, meeting_mode, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [applicantIds[0], officerId, '2026-06-03 11:00', 30, 'Enrollment Deposit & Housing Timeline', 'Video Call', 'Scheduled', 'Confirm dual-degree advising options']
  );
  await run(
    `INSERT INTO appointments (applicant_id, officer_id, appointment_date, duration_minutes, topic, meeting_mode, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [applicantIds[3], officerId, '2026-06-06 15:00', 30, 'Waitlist Appeal Discussion', 'Phone', 'Scheduled', 'Review updated AP Calculus transcript']
  );

  // 16. Initial Chatbot greeting log
  await run(
    `INSERT INTO chatbot_messages (user_id, session_id, sender, message, intent, escalated)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [studentUserIds[0], 'default-priya', 'assistant', 'Welcome to Nexgile-EduSage Admissions Support. Ask me about program requirements, application deadlines, your current application status, scholarships, or request a human advisor.', 'greeting', 0]
  );
}
