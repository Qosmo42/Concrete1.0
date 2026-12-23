import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const prisma = new PrismaClient();

function hashStatement(text: string): string {
  return crypto.createHash('sha256').update(text.trim().toLowerCase().replace(/\s+/g, ' ')).digest('hex');
}

async function main() {
  console.log('Seeding LMS database...');

  const rolesData = [
    { name: 'SUPER_ADMIN', description: 'Full platform control including system settings and user roles' },
    { name: 'ADMIN', description: 'Manage courses, users, assessments, and analytics' },
    { name: 'CONTENT_MANAGER', description: 'Manage courses, chapters, topics, learning materials, and questions' },
    { name: 'ASSESSMENT_MANAGER', description: 'Create, configure, and publish assessments' },
    { name: 'EVALUATOR', description: 'Evaluate theory responses and publish results' },
    { name: 'STUDENT', description: 'Access enrolled courses, learning materials, assessments, and results' },
  ];

  const roles: Record<string, number> = {};
  for (const r of rolesData) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description },
      create: r,
    });
    roles[r.name] = role.id;
  }

  const adminPass = await bcrypt.hash('Admin@123', 10);
  const studentPass = await bcrypt.hash('Student@123', 10);

  const usersData = [
    { name: 'Dr. Vikram Mehta', email: 'superadmin@lms.edu', passwordHash: adminPass, roleId: roles.SUPER_ADMIN, department: 'Administration' },
    { name: 'Ananya Rao', email: 'admin@lms.edu', passwordHash: adminPass, roleId: roles.ADMIN, department: 'Computer Science' },
    { name: 'Rohan Kulkarni', email: 'content@lms.edu', passwordHash: adminPass, roleId: roles.CONTENT_MANAGER, department: 'Computer Science' },
    { name: 'Sneha Iyer', email: 'assessment@lms.edu', passwordHash: adminPass, roleId: roles.ASSESSMENT_MANAGER, department: 'Examinations' },
    { name: 'Prof. Karthik Subramanian', email: 'evaluator@lms.edu', passwordHash: adminPass, roleId: roles.EVALUATOR, department: 'Computer Science' },
    { name: 'Aarav Sharma', email: 'student1@lms.edu', passwordHash: studentPass, roleId: roles.STUDENT, department: 'CSE', rollNumber: 'CS2024001' },
    { name: 'Priya Nair', email: 'student2@lms.edu', passwordHash: studentPass, roleId: roles.STUDENT, department: 'CSE', rollNumber: 'CS2024002' },
  ];

  const users: Record<string, number> = {};
  for (const u of usersData) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: u,
    });
    users[u.email] = user.id;
  }

  // Create sample course if not exists
  let course = await prisma.course.findUnique({ where: { code: 'CS301' } });
  if (!course) {
    course = await prisma.course.create({
      data: {
        code: 'CS301',
        name: 'Computer Networks',
        description: 'Comprehensive study of network architectures, OSI & TCP/IP models, routing, and transport protocols.',
        category: 'Computer Science',
        isAvailable: true,
        isActive: true,
        createdBy: users['admin@lms.edu'],
      },
    });

    const ch1 = await prisma.chapter.create({
      data: {
        courseId: course.id,
        chapterNumber: 1,
        title: 'Introduction to Networks',
        description: 'Foundational concepts of computer networking, topologies, and layered architectures.',
        sequenceOrder: 1,
        createdBy: users['admin@lms.edu'],
      },
    });

    const ch2 = await prisma.chapter.create({
      data: {
        courseId: course.id,
        chapterNumber: 2,
        title: 'Data Link & Network Layer',
        description: 'Framing, error detection, MAC protocols, and IP addressing.',
        sequenceOrder: 2,
        createdBy: users['admin@lms.edu'],
      },
    });

    const t1 = await prisma.topic.create({
      data: { chapterId: ch1.id, name: 'Network Fundamentals', description: 'LAN, WAN, MAN, switching, and bandwidth concepts.', sequenceOrder: 1 },
    });
    const t2 = await prisma.topic.create({
      data: { chapterId: ch1.id, name: 'Network Topologies', description: 'Bus, Star, Ring, Mesh, and Hybrid topologies.', sequenceOrder: 2 },
    });
    const t3 = await prisma.topic.create({
      data: { chapterId: ch1.id, name: 'OSI Reference Model', description: 'Seven layers of the OSI model and their responsibilities.', sequenceOrder: 3 },
    });
    const t4 = await prisma.topic.create({
      data: { chapterId: ch1.id, name: 'TCP/IP Architecture', description: 'Four-layer TCP/IP suite and protocol mapping.', sequenceOrder: 4 },
    });
    const t5 = await prisma.topic.create({
      data: { chapterId: ch2.id, name: 'Error Detection & Framing', description: 'Parity, CRC, checksum, and framing techniques.', sequenceOrder: 1 },
    });

    // Enroll students
    await prisma.courseEnrollment.createMany({
      data: [
        { courseId: course.id, studentId: users['student1@lms.edu'], createdBy: users['admin@lms.edu'] },
        { courseId: course.id, studentId: users['student2@lms.edu'], createdBy: users['admin@lms.edu'] },
      ],
    });

    // Seed MCQ & Theory questions
    const mcqs = [
      {
        topicId: t1.id,
        chapterId: ch1.id,
        statement: 'Which network type typically spans a city or metropolitan area?',
        difficulty: 'EASY',
        marks: 2,
        explanation: 'MAN (Metropolitan Area Network) covers a city or large campus.',
        options: [
          { label: 'A', text: 'PAN', isCorrect: false },
          { label: 'B', text: 'LAN', isCorrect: false },
          { label: 'C', text: 'MAN', isCorrect: true },
          { label: 'D', text: 'BAN', isCorrect: false },
        ],
      },
      {
        topicId: t2.id,
        chapterId: ch1.id,
        statement: 'In which topology does every node have a dedicated point-to-point link to every other node?',
        difficulty: 'EASY',
        marks: 2,
        explanation: 'A full mesh topology connects every device directly to every other device.',
        options: [
          { label: 'A', text: 'Star', isCorrect: false },
          { label: 'B', text: 'Mesh', isCorrect: true },
          { label: 'C', text: 'Bus', isCorrect: false },
          { label: 'D', text: 'Ring', isCorrect: false },
        ],
      },
      {
        topicId: t3.id,
        chapterId: ch1.id,
        statement: 'Which layer of the OSI model is responsible for end-to-end delivery and flow control?',
        difficulty: 'MEDIUM',
        marks: 2,
        explanation: 'The Transport layer (Layer 4) provides end-to-end communication, segmentation, and flow control.',
        options: [
          { label: 'A', text: 'Network Layer', isCorrect: false },
          { label: 'B', text: 'Session Layer', isCorrect: false },
          { label: 'C', text: 'Transport Layer', isCorrect: true },
          { label: 'D', text: 'Data Link Layer', isCorrect: false },
        ],
      },
      {
        topicId: t4.id,
        chapterId: ch1.id,
        statement: 'Which protocol in the TCP/IP suite is connectionless and provides best-effort delivery?',
        difficulty: 'MEDIUM',
        marks: 2,
        explanation: 'UDP (User Datagram Protocol) is connectionless and does not guarantee delivery.',
        options: [
          { label: 'A', text: 'TCP', isCorrect: false },
          { label: 'B', text: 'UDP', isCorrect: true },
          { label: 'C', text: 'FTP', isCorrect: false },
          { label: 'D', text: 'HTTP', isCorrect: false },
        ],
      },
      {
        topicId: t5.id,
        chapterId: ch2.id,
        statement: 'Which error-detection technique uses polynomial division to detect burst errors?',
        difficulty: 'HARD',
        marks: 3,
        explanation: 'CRC (Cyclic Redundancy Check) treats bit strings as polynomials and divides by a generator polynomial.',
        options: [
          { label: 'A', text: 'Single Parity Bit', isCorrect: false },
          { label: 'B', text: 'Cyclic Redundancy Check (CRC)', isCorrect: true },
          { label: 'C', text: 'Byte Stuffing', isCorrect: false },
          { label: 'D', text: 'Manchester Encoding', isCorrect: false },
        ],
      },
    ];

    for (const q of mcqs) {
      await prisma.question.create({
        data: {
          courseId: course.id,
          chapterId: q.chapterId,
          topicId: q.topicId,
          questionType: 'MCQ',
          statement: q.statement,
          statementHash: hashStatement(q.statement),
          difficulty: q.difficulty,
          marks: q.marks,
          explanation: q.explanation,
          createdBy: users['content@lms.edu'],
          options: { create: q.options },
        },
      });
    }

    const theories = [
      {
        topicId: t3.id,
        chapterId: ch1.id,
        statement: 'Explain the responsibilities of the Network Layer and Transport Layer in the OSI Reference Model with examples.',
        difficulty: 'MEDIUM',
        marks: 10,
        expectedAnswer: 'Network Layer (Layer 3) handles logical addressing (IP) and routing packets across networks. Transport Layer (Layer 4) handles process-to-process delivery, port addressing, segmentation, reliability (TCP), and flow/congestion control.',
        evalGuidelines: 'Award 5 marks for Network Layer responsibilities + examples, 5 marks for Transport Layer responsibilities + examples.',
      },
      {
        topicId: t4.id,
        chapterId: ch1.id,
        statement: 'Compare the OSI Reference Model and the TCP/IP Architecture in terms of layers and practical adoption.',
        difficulty: 'HARD',
        marks: 10,
        expectedAnswer: 'OSI has 7 layers (Physical, Data Link, Network, Transport, Session, Presentation, Application) and is a theoretical reference model. TCP/IP has 4 layers (Network Interface, Internet, Transport, Application) and is the practical foundation of the Internet.',
        evalGuidelines: 'Award 4 marks for listing layers of both, 4 marks for comparison points, 2 marks for practical adoption discussion.',
      },
    ];

    for (const tq of theories) {
      await prisma.question.create({
        data: {
          courseId: course.id,
          chapterId: tq.chapterId,
          topicId: tq.topicId,
          questionType: 'THEORY',
          statement: tq.statement,
          statementHash: hashStatement(tq.statement),
          difficulty: tq.difficulty,
          marks: tq.marks,
          expectedAnswer: tq.expectedAnswer,
          evalGuidelines: tq.evalGuidelines,
          createdBy: users['content@lms.edu'],
        },
      });
    }
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
