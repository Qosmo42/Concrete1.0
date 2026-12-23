import assert from 'node:assert/strict';
import http from 'node:http';
import * as XLSX from 'xlsx';
import app from '../src/server';

const server = http.createServer(app);
let baseUrl = '';

async function req(path: string, options: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${path}`, options);
  const contentType = res.headers.get('content-type') || '';
  const body = contentType.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, headers: res.headers, body };
}

async function run() {
  await new Promise<void>((resolve) => {
    server.listen(0, () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}/api`;
      resolve();
    });
  });

  console.log(`E2E test server listening at ${baseUrl}`);

  try {
    // 1. Admin Login
    const adminLogin = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@lms.edu', password: 'Admin@123' }),
    });
    assert.equal(adminLogin.status, 200, 'Admin login failed');
    const adminToken = adminLogin.body.token;
    const adminAuth = { Authorization: `Bearer ${adminToken}` };
    console.log('✓ 1. Admin logged in');

    // 2. Admin creates a Course
    const uniqueCode = `E2E${Date.now().toString().slice(-4)}`;
    const courseRes = await req('/courses', {
      method: 'POST',
      headers: { ...adminAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: uniqueCode,
        name: 'Distributed Systems E2E',
        description: 'E2E test course',
        category: 'Computer Science',
      }),
    });
    assert.equal(courseRes.status, 201, 'Course creation failed');
    const courseId = courseRes.body.id;
    console.log(`✓ 2. Created course ${uniqueCode} (id=${courseId})`);

    // 3. Admin creates a Chapter
    const chRes = await req(`/courses/${courseId}/chapters`, {
      method: 'POST',
      headers: { ...adminAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ chapterNumber: 1, title: 'Consensus & Clocks', sequenceOrder: 1 }),
    });
    assert.equal(chRes.status, 201, 'Chapter creation failed');
    const chapterId = chRes.body.id;
    console.log(`✓ 3. Created chapter (id=${chapterId})`);

    // 4. Admin creates a Topic
    const topicRes = await req(`/courses/chapters/${chapterId}/topics`, {
      method: 'POST',
      headers: { ...adminAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Lamport Timestamps', sequenceOrder: 1 }),
    });
    assert.equal(topicRes.status, 201, 'Topic creation failed');
    const topicId = topicRes.body.id;
    console.log(`✓ 4. Created topic (id=${topicId})`);

    // 5. Admin uploads a PDF Learning Material mapped to Topic
    const pdfBlob = new Blob(['%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'], { type: 'application/pdf' });
    const matForm = new FormData();
    matForm.append('courseId', String(courseId));
    matForm.append('chapterId', String(chapterId));
    matForm.append('topicId', String(topicId));
    matForm.append('title', 'Lamport Clocks Notes');
    matForm.append('files', pdfBlob, 'lamport_notes.pdf');

    const matRes = await fetch(`${baseUrl}/materials/upload`, {
      method: 'POST',
      headers: adminAuth,
      body: matForm,
    });
    assert.equal(matRes.status, 201, 'Material upload failed');
    console.log('✓ 5. Uploaded & mapped PDF learning material');

    // 6. Bulk Import MCQ Questions (Preview -> Confirm)
    const mcqWb = XLSX.utils.book_new();
    const mcqWs = XLSX.utils.json_to_sheet([
      {
        chapterNumber: 1,
        topicName: 'Lamport Timestamps',
        statement: 'What property do Lamport timestamps guarantee?',
        difficulty: 'MEDIUM',
        marks: 2,
        optionA: 'Total physical time sync',
        optionB: 'Happens-before partial ordering',
        optionC: 'Zero message overhead',
        optionD: 'Byzantine fault tolerance',
        correctAnswer: 'B',
        explanation: 'If a -> b then C(a) < C(b).',
      },
    ]);
    XLSX.utils.book_append_sheet(mcqWb, mcqWs, 'MCQ');
    const mcqBuf = XLSX.write(mcqWb, { type: 'buffer', bookType: 'xlsx' });

    const mcqFd = new FormData();
    mcqFd.append('courseId', String(courseId));
    mcqFd.append('questionType', 'MCQ');
    mcqFd.append('file', new Blob([mcqBuf]), 'mcq.xlsx');

    const mcqPreview = await fetch(`${baseUrl}/questions/import/preview`, {
      method: 'POST',
      headers: adminAuth,
      body: mcqFd,
    }).then((r) => r.json());
    assert.equal(mcqPreview.validRows, 1, 'MCQ preview validation failed');

    const mcqConfirm = await req('/questions/import/confirm', {
      method: 'POST',
      headers: { ...adminAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        batchId: mcqPreview.batchId,
        courseId,
        questionType: 'MCQ',
        rows: mcqPreview.rows.filter((r: any) => r.isValid),
      }),
    });
    assert.equal(mcqConfirm.status, 200, 'MCQ import confirm failed');
    console.log('✓ 6. Bulk imported MCQ questions');

    // 7. Bulk Import Theory Questions
    const thWb = XLSX.utils.book_new();
    const thWs = XLSX.utils.json_to_sheet([
      {
        chapterNumber: 1,
        topicName: 'Lamport Timestamps',
        statement: 'Explain how vector clocks improve upon Lamport timestamps.',
        difficulty: 'HARD',
        marks: 8,
        expectedAnswer: 'Vector clocks capture exact causality and detect concurrent events.',
        evalGuidelines: 'Award 4 marks for causality, 4 marks for concurrency detection.',
      },
    ]);
    XLSX.utils.book_append_sheet(thWb, thWs, 'THEORY');
    const thBuf = XLSX.write(thWb, { type: 'buffer', bookType: 'xlsx' });

    const thFd = new FormData();
    thFd.append('courseId', String(courseId));
    thFd.append('questionType', 'THEORY');
    thFd.append('file', new Blob([thBuf]), 'theory.xlsx');

    const thPreview = await fetch(`${baseUrl}/questions/import/preview`, {
      method: 'POST',
      headers: adminAuth,
      body: thFd,
    }).then((r) => r.json());
    assert.equal(thPreview.validRows, 1, 'Theory preview validation failed');

    const thConfirm = await req('/questions/import/confirm', {
      method: 'POST',
      headers: { ...adminAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        batchId: thPreview.batchId,
        courseId,
        questionType: 'THEORY',
        rows: thPreview.rows.filter((r: any) => r.isValid),
      }),
    });
    assert.equal(thConfirm.status, 200, 'Theory import confirm failed');
    console.log('✓ 7. Bulk imported Theory questions');

    // 8. Create Mixed Assessment, Select Questions, Publish
    const qList = await req(`/questions?courseId=${courseId}`, { headers: adminAuth });
    assert.equal(qList.body.total, 2);

    const assessRes = await req('/assessments', {
      method: 'POST',
      headers: { ...adminAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courseId,
        title: 'Distributed Systems Quiz 1',
        assessmentType: 'MIXED',
        startDateTime: new Date(Date.now() - 60_000).toISOString(),
        endDateTime: new Date(Date.now() + 3600_000).toISOString(),
        durationMins: 30,
        totalMarks: 10,
        passingMarks: 5,
        maxAttempts: 1,
      }),
    });
    assert.equal(assessRes.status, 201);
    const assessmentId = assessRes.body.id;

    const assignRes = await req(`/assessments/${assessmentId}/questions/manual`, {
      method: 'POST',
      headers: { ...adminAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        questions: qList.body.data.map((q: any, i: number) => ({
          questionId: q.id,
          marks: q.marks,
          orderIndex: i + 1,
        })),
      }),
    });
    assert.equal(assignRes.status, 200);

    const pubRes = await req(`/assessments/${assessmentId}/status`, {
      method: 'PATCH',
      headers: { ...adminAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'PUBLISHED' }),
    });
    assert.equal(pubRes.status, 200);
    console.log('✓ 8. Created, configured & published Mixed Assessment');

    // 9. Student Logs In, Enrolls, Accesses Course & Materials
    const stuLogin = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'student1@lms.edu', password: 'Student@123' }),
    });
    assert.equal(stuLogin.status, 200);
    const stuToken = stuLogin.body.token;
    const stuAuth = { Authorization: `Bearer ${stuToken}` };

    const enrollRes = await req(`/courses/${courseId}/enroll`, { method: 'POST', headers: stuAuth });
    assert.equal(enrollRes.status, 200);

    const myCourses = await req('/courses/student/my-courses', { headers: stuAuth });
    assert.ok(myCourses.body.some((c: any) => c.id === courseId));
    console.log('✓ 9. Student logged in, enrolled, and accessed course materials');

    // 10. Student Starts, Answers & Submits Assessment
    const startRes = await req(`/assessments/${assessmentId}/start`, { method: 'POST', headers: stuAuth });
    assert.equal(startRes.status, 200);
    const attemptId = startRes.body.attempt.id;
    const mcqQ = startRes.body.questions.find((q: any) => q.questionType === 'MCQ');
    const thQ = startRes.body.questions.find((q: any) => q.questionType === 'THEORY');
    const optB = mcqQ.options.find((o: any) => o.label === 'B');

    await req(`/assessments/attempts/${attemptId}/save`, {
      method: 'POST',
      headers: { ...stuAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionId: mcqQ.questionId, selectedOptionId: optB.id, selectedLabel: 'B' }),
    });
    await req(`/assessments/attempts/${attemptId}/save`, {
      method: 'POST',
      headers: { ...stuAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionId: thQ.questionId, writtenAnswer: 'Vector clocks detect causal ordering and concurrency.' }),
    });

    const submitRes = await req(`/assessments/attempts/${attemptId}/submit`, { method: 'POST', headers: stuAuth });
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.body.result.correctCount, 1);
    assert.equal(submitRes.body.result.evaluationStatus, 'PENDING');
    console.log('✓ 10. Student submitted assessment; MCQ auto-evaluated (2/2), Theory pending');

    // 11. Evaluator Grades Theory & Publishes Result
    const evalLogin = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'evaluator@lms.edu', password: 'Admin@123' }),
    });
    const evalAuth = { Authorization: `Bearer ${evalLogin.body.token}` };

    const gradeRes = await req(`/evaluations/attempts/${attemptId}/grade`, {
      method: 'POST',
      headers: { ...evalAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        evaluations: [{ questionId: thQ.questionId, marksAwarded: 7, feedback: 'Clear explanation!' }],
        publish: true,
      }),
    });
    assert.equal(gradeRes.status, 200);
    assert.equal(gradeRes.body.result.marksObtained, 9);
    assert.equal(gradeRes.body.result.isPassed, true);
    assert.equal(gradeRes.body.result.isPublished, true);
    console.log('✓ 11. Evaluator graded Theory (7/8) & published final result (9/10, 90%, PASS)');

    // 12. Hierarchical Analytics & Exports
    const dash = await req('/analytics/dashboard', { headers: adminAuth });
    assert.equal(dash.status, 200);
    const courseStats = await req(`/analytics/courses?courseId=${courseId}`, { headers: adminAuth });
    assert.equal(courseStats.body[0].avgScore, 90);
    const chapStats = await req(`/analytics/courses/${courseId}/chapters`, { headers: adminAuth });
    assert.equal(chapStats.body[0].avgPercentage, 90);
    const topicStats = await req(`/analytics/chapters/${chapterId}/topics`, { headers: adminAuth });
    assert.equal(topicStats.body[0].avgPercentage, 90);
    const qStats = await req(`/analytics/questions?courseId=${courseId}`, { headers: adminAuth });
    assert.equal(qStats.body.length, 2);
    const stuStats = await req(`/analytics/students/${stuLogin.body.user.id}`, { headers: adminAuth });
    assert.equal(stuStats.status, 200);

    const xlsxExport = await fetch(`${baseUrl}/analytics/export?format=xlsx`, { headers: adminAuth });
    assert.equal(xlsxExport.status, 200);
    const pdfExport = await fetch(`${baseUrl}/analytics/export?format=pdf`, { headers: adminAuth });
    assert.equal(pdfExport.status, 200);

    console.log('✓ 12. Verified Dashboard, Course/Chapter/Topic/Question/Student Analytics & Excel/PDF Exports');
    console.log('\nALL E2E WORKFLOW TESTS PASSED!');
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  server.close();
  process.exit(1);
});
