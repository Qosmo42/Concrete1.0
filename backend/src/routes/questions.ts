import { Router } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, authorize } from '../middleware/auth';
import { logAudit } from '../lib/audit';

const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

function hashStatement(text: string): string {
  return crypto.createHash('sha256').update(text.trim().toLowerCase().replace(/\s+/g, ' ')).digest('hex');
}

router.use(authenticate);

// ---- MARKING CONFIGS (Course -> Chapter -> Topic -> Type -> Part -> Marks -> Questions Needed) ----

router.get('/marking-configs', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER', 'ASSESSMENT_MANAGER'), async (req, res) => {
  try {
    const courseId = req.query.courseId ? Number(req.query.courseId) : undefined;
    const chapterId = req.query.chapterId ? Number(req.query.chapterId) : undefined;
    const topicId = req.query.topicId ? Number(req.query.topicId) : undefined;

    const configs = await (prisma as any).markingConfig.findMany({
      where: {
        isActive: true,
        ...(courseId ? { courseId } : {}),
        ...(chapterId ? { chapterId } : {}),
        ...(topicId ? { topicId } : {}),
      },
      orderBy: { id: 'desc' },
    });
    res.json(configs);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load marking configs' });
  }
});

router.post('/marking-configs', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      courseId: z.number().int().positive(),
      chapterId: z.number().int().positive(),
      topicId: z.number().int().positive(),
      questionType: z.enum(['MCQ', 'THEORY']),
      partName: z.string().trim().min(1).default('Part A'),
      marksPerQuestion: z.number().positive(),
      questionsNeeded: z.number().int().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid marking config', details: parsed.error.flatten() });
    }
    const created = await (prisma as any).markingConfig.create({ data: parsed.data });
    await logAudit({
      userId: req.user!.id,
      action: 'CREATE_MARKING_CONFIG',
      entityType: 'MARKING_CONFIG',
      entityId: created.id,
      details: parsed.data,
    });
    res.status(201).json(created);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to save marking config' });
  }
});

router.delete('/marking-configs/:id', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await (prisma as any).markingConfig.delete({ where: { id } });
    res.json({ message: 'Marking config deleted' });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to delete marking config' });
  }
});

// List & filter questions
router.get('/', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER', 'ASSESSMENT_MANAGER', 'EVALUATOR'), async (req, res) => {
  try {
    const courseId = req.query.courseId ? Number(req.query.courseId) : undefined;
    const chapterId = req.query.chapterId ? Number(req.query.chapterId) : undefined;
    const topicId = req.query.topicId ? Number(req.query.topicId) : undefined;
    const questionType = (req.query.questionType as string) || undefined;
    const difficulty = (req.query.difficulty as string) || undefined;
    const marks = req.query.marks ? Number(req.query.marks) : undefined;
    const isActiveParam = req.query.isActive as string | undefined;
    const search = (req.query.search as string) || '';
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 25));

    const where: Record<string, unknown> = { deletedAt: null };
    if (courseId) where.courseId = courseId;
    if (chapterId) where.chapterId = chapterId;
    if (topicId) where.topicId = topicId;
    if (questionType) where.questionType = questionType;
    if (difficulty) where.difficulty = difficulty;
    if (marks !== undefined && !Number.isNaN(marks)) where.marks = marks;
    if (isActiveParam === 'true' || isActiveParam === 'false') where.isActive = isActiveParam === 'true';
    if (search) where.statement = { contains: search };

    const [total, questions] = await Promise.all([
      prisma.question.count({ where }),
      prisma.question.findMany({
        where,
        include: {
          course: { select: { id: true, code: true, name: true } },
          chapter: { select: { id: true, chapterNumber: true, title: true } },
          topic: { select: { id: true, name: true } },
          options: { orderBy: { label: 'asc' } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({ data: questions, total, page, limit });
  } catch (err) {
    console.error('List questions error:', err);
    res.status(500).json({ error: 'Failed to list questions' });
  }
});

// Download sample import template (MCQ or THEORY, xlsx or csv)
router.get('/import/template', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), (req, res) => {
  const type = ((req.query.type as string) || 'MCQ').toUpperCase();
  const format = ((req.query.format as string) || 'xlsx').toLowerCase();

  const rows =
    type === 'THEORY'
      ? [
          {
            chapterNumber: 1,
            topicName: 'OSI Reference Model',
            statement: 'Explain the 7 layers of the OSI Reference Model and their key protocols.',
            difficulty: 'MEDIUM',
            marks: 10,
            expectedAnswer: 'Physical, Data Link, Network, Transport, Session, Presentation, Application...',
            evalGuidelines: 'Award 1.5 marks per layer with accurate responsibilities.',
            isActive: 'true',
          },
        ]
      : [
          {
            chapterNumber: 1,
            topicName: 'Network Fundamentals',
            statement: 'Which device operates at Layer 3 of the OSI model?',
            difficulty: 'EASY',
            marks: 2,
            optionA: 'Hub',
            optionB: 'Switch',
            optionC: 'Router',
            optionD: 'Repeater',
            correctAnswer: 'C',
            explanation: 'Routers forward packets using logical IP addresses at Layer 3.',
            isActive: 'true',
          },
        ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, type);

  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(ws);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${type.toLowerCase()}_import_template.csv"`);
    return res.send(csv);
  }

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${type.toLowerCase()}_import_template.xlsx"`);
  res.send(buf);
});

// Export existing questions to Excel
router.get('/export', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER', 'ASSESSMENT_MANAGER'), async (req, res) => {
  try {
    const courseId = req.query.courseId ? Number(req.query.courseId) : undefined;
    const questionType = (req.query.questionType as string) || undefined;

    const where: Record<string, unknown> = { deletedAt: null };
    if (courseId) where.courseId = courseId;
    if (questionType) where.questionType = questionType;

    const questions = await prisma.question.findMany({
      where,
      include: {
        course: true,
        chapter: true,
        topic: true,
        options: { orderBy: { label: 'asc' } },
      },
      orderBy: { id: 'asc' },
    });

    const rows = questions.map((q) => {
      const optMap: Record<string, string> = {};
      let correct = '';
      for (const o of q.options) {
        optMap[o.label] = o.text;
        if (o.isCorrect) correct = o.label;
      }
      return {
        ID: q.id,
        Course: q.course.code,
        Chapter: q.chapter.title,
        Topic: q.topic.name,
        Type: q.questionType,
        Difficulty: q.difficulty,
        Marks: q.marks,
        Statement: q.statement,
        OptionA: optMap['A'] || '',
        OptionB: optMap['B'] || '',
        OptionC: optMap['C'] || '',
        OptionD: optMap['D'] || '',
        CorrectAnswer: correct,
        Explanation: q.explanation || '',
        ExpectedAnswer: q.expectedAnswer || '',
        EvaluationGuidelines: q.evalGuidelines || '',
        Active: q.isActive ? 'Yes' : 'No',
      };
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Questions');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="question_bank_export.xlsx"');
    res.send(buf);
  } catch (err) {
    console.error('Export questions error:', err);
    res.status(500).json({ error: 'Failed to export questions' });
  }
});

// Bulk import history
router.get('/import/history', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (_req, res) => {
  const batches = await prisma.questionImportBatch.findMany({
    include: {
      course: { select: { id: true, code: true, name: true } },
      uploadedBy: { select: { id: true, name: true, email: true } },
      _count: { select: { errors: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  res.json(batches);
});

// Download error report for a batch
router.get('/import/:batchId/errors', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  const batchId = Number(req.params.batchId);
  const errors = await prisma.questionImportError.findMany({
    where: { batchId },
    orderBy: { rowNumber: 'asc' },
  });

  const rows = errors.map((e) => ({
    RowNumber: e.rowNumber,
    ErrorType: e.errorType,
    ErrorMessage: e.errorMessage,
    RawData: e.rawData,
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Errors');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="import_errors_batch_${batchId}.xlsx"`);
  res.send(buf);
});

// Step 1 of Bulk Import: Parse & Validate file (preview without inserting)
router.post(
  '/import/preview',
  authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'),
  upload.single('file'),
  async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'Excel or CSV file is required' });
      const courseId = Number(req.body.courseId);
      const lockedChapterId = req.body.chapterId ? Number(req.body.chapterId) : null;
      const lockedTopicId = req.body.topicId ? Number(req.body.topicId) : null;
      const allowedMarksRaw = String(req.body.allowedMarks || '').trim();
      const allowedMarks = allowedMarksRaw
        ? allowedMarksRaw.split(',').map((m) => Number(m.trim())).filter((n) => !Number.isNaN(n) && n > 0)
        : [];
      const questionType = ((req.body.questionType as string) || 'MCQ').toUpperCase();
      if (!courseId || !['MCQ', 'THEORY'].includes(questionType)) {
        return res.status(400).json({ error: 'Valid courseId and questionType (MCQ or THEORY) are required' });
      }

      const chapters = await prisma.chapter.findMany({
        where: { courseId, deletedAt: null },
        include: { topics: { where: { deletedAt: null } } },
      });

      const existingQuestions = await prisma.question.findMany({
        where: { courseId, deletedAt: null },
        select: { statementHash: true },
      });
      const existingHashes = new Set(existingQuestions.map((q) => q.statementHash));
      const seenInFile = new Set<string>();

      const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

      const previewRows: Record<string, unknown>[] = [];
      const errors: { rowNumber: number; errorType: string; errorMessage: string; rawData: string }[] = [];

      let validCount = 0;
      let invalidCount = 0;
      let duplicateCount = 0;

      for (let i = 0; i < rawRows.length; i++) {
        const rowNum = i + 2;
        const r = rawRows[i];
        const statement = String(r.statement || r.Statement || r.question || r.Question || '').trim();
        const chapterNum = Number(r.chapterNumber || r.ChapterNumber || r.chapter || 0);
        const topicName = String(r.topicName || r.TopicName || r.topic || '').trim();
        const difficulty = String(r.difficulty || r.Difficulty || 'MEDIUM').trim().toUpperCase();
        const marks = Number(r.marks || r.Marks || 1);
        const isActive = String(r.isActive ?? r.IsActive ?? 'true').toLowerCase() !== 'false';

        const rowErrors: string[] = [];
        let errorType = 'VALIDATION';

        if (!statement) rowErrors.push('Question statement is required');
        if (!['EASY', 'MEDIUM', 'HARD'].includes(difficulty)) rowErrors.push('Difficulty must be EASY, MEDIUM, or HARD');
        if (Number.isNaN(marks) || marks <= 0) rowErrors.push('Marks must be a positive number');

        // Match Chapter & Topic
        const chapter = lockedChapterId
          ? chapters.find((c) => c.id === lockedChapterId)
          : chapters.find((c) => c.chapterNumber === chapterNum || c.title.toLowerCase() === String(r.chapterNumber || '').toLowerCase());
        if (!chapter) rowErrors.push(`Chapter "${r.chapterNumber || ''}" not found in course`);
        if (lockedChapterId && r.chapterNumber !== undefined && chapter && Number(r.chapterNumber) !== chapter.chapterNumber) {
          rowErrors.push(`Row chapter (${r.chapterNumber}) does not match selected Chapter ${chapter.chapterNumber}`);
        }

        const topic = lockedTopicId
          ? chapter?.topics.find((t) => t.id === lockedTopicId)
          : chapter?.topics.find((t) => t.name.toLowerCase() === topicName.toLowerCase());
        if (chapter && !topic) {
          rowErrors.push(
            lockedTopicId
              ? 'Selected topic not found in chapter'
              : topicName
              ? `Topic "${topicName}" not found in Chapter ${chapter.chapterNumber}`
              : 'Topic column (topicName) is required when importing for All Topics'
          );
        }

        // Strict Allowed Marks validation (Question Bank Profile rule)
        if (allowedMarks.length > 0 && !allowedMarks.includes(marks)) {
          rowErrors.push(`Marks (${marks}) not allowed. Allowed marks: ${allowedMarks.join(', ')}`);
        }

        const hash = statement ? hashStatement(statement) : '';
        if (hash && (existingHashes.has(hash) || seenInFile.has(hash))) {
          rowErrors.push('Duplicate question statement detected');
          errorType = 'DUPLICATE';
          duplicateCount++;
        } else if (hash) {
          seenInFile.add(hash);
        }

        const optionA = String(r.optionA || r.OptionA || '').trim();
        const optionB = String(r.optionB || r.OptionB || '').trim();
        const optionC = String(r.optionC || r.OptionC || '').trim();
        const optionD = String(r.optionD || r.OptionD || '').trim();
        const correctAnswer = String(r.correctAnswer || r.CorrectAnswer || '').trim().toUpperCase();
        const explanation = String(r.explanation || r.Explanation || '').trim();
        const expectedAnswer = String(r.expectedAnswer || r.ExpectedAnswer || '').trim();
        const evalGuidelines = String(r.evalGuidelines || r.EvalGuidelines || '').trim();

        if (questionType === 'MCQ') {
          if (!optionA || !optionB) rowErrors.push('At least Option A and Option B are required');
          if (!['A', 'B', 'C', 'D'].includes(correctAnswer)) rowErrors.push('CorrectAnswer must be A, B, C, or D');
        } else {
          if (!expectedAnswer) rowErrors.push('ExpectedAnswer is required for Theory questions');
        }

        const isValid = rowErrors.length === 0;
        if (isValid) validCount++;
        else {
          invalidCount++;
          errors.push({
            rowNumber: rowNum,
            errorType,
            errorMessage: rowErrors.join('; '),
            rawData: JSON.stringify(r),
          });
        }

        previewRows.push({
          rowNumber: rowNum,
          chapterNumber: chapterNum,
          chapterId: chapter?.id ?? null,
          topicName,
          topicId: topic?.id ?? null,
          statement,
          difficulty,
          marks,
          isActive,
          optionA,
          optionB,
          optionC,
          optionD,
          correctAnswer,
          explanation,
          expectedAnswer,
          evalGuidelines,
          isValid,
          errorType: isValid ? null : errorType,
          errors: rowErrors,
        });
      }

      const batch = await prisma.questionImportBatch.create({
        data: {
          courseId,
          questionType,
          fileName: req.file.originalname,
          totalRows: rawRows.length,
          validRows: validCount,
          invalidRows: invalidCount,
          duplicateRows: duplicateCount,
          status: 'PREVIEW',
          uploadedById: req.user!.id,
          errors: { create: errors },
        },
      });

      res.json({
        batchId: batch.id,
        courseId,
        questionType,
        totalRows: rawRows.length,
        validRows: validCount,
        invalidRows: invalidCount,
        duplicateRows: duplicateCount,
        rows: previewRows,
      });
    } catch (err) {
      console.error('Import preview error:', err);
      res.status(500).json({ error: 'Failed to parse import file' });
    }
  }
);

// Step 2 of Bulk Import: Confirm import of validated rows
router.post('/import/confirm', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      batchId: z.number(),
      courseId: z.number(),
      questionType: z.enum(['MCQ', 'THEORY']),
      rows: z.array(
        z.object({
          chapterId: z.number(),
          topicId: z.number(),
          statement: z.string().min(1),
          difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).default('MEDIUM'),
          marks: z.number().positive(),
          isActive: z.boolean().default(true),
          optionA: z.string().optional(),
          optionB: z.string().optional(),
          optionC: z.string().optional(),
          optionD: z.string().optional(),
          correctAnswer: z.string().optional(),
          explanation: z.string().optional(),
          expectedAnswer: z.string().optional(),
          evalGuidelines: z.string().optional(),
        })
      ),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid import confirmation payload', details: parsed.error.flatten() });
    }

    const { batchId, courseId, questionType, rows } = parsed.data;
    if (rows.length === 0) {
      return res.status(400).json({ error: 'No valid rows selected for import' });
    }

    const existingHashes = new Set(
      (
        await prisma.question.findMany({
          where: { courseId, deletedAt: null },
          select: { statementHash: true },
        })
      ).map((q) => q.statementHash)
    );

    let importedCount = 0;
    await prisma.$transaction(
      async (tx) => {
        for (const r of rows) {
          const hash = hashStatement(r.statement);
          if (existingHashes.has(hash)) continue;
          existingHashes.add(hash);

          if (questionType === 'MCQ') {
            const opts = [
              { label: 'A', text: r.optionA || '', isCorrect: r.correctAnswer === 'A' },
              { label: 'B', text: r.optionB || '', isCorrect: r.correctAnswer === 'B' },
              ...(r.optionC ? [{ label: 'C', text: r.optionC, isCorrect: r.correctAnswer === 'C' }] : []),
              ...(r.optionD ? [{ label: 'D', text: r.optionD, isCorrect: r.correctAnswer === 'D' }] : []),
            ];
            await tx.question.create({
              data: {
                courseId,
                chapterId: r.chapterId,
                topicId: r.topicId,
                questionType: 'MCQ',
                statement: r.statement,
                statementHash: hash,
                difficulty: r.difficulty,
                marks: r.marks,
                explanation: r.explanation || null,
                isActive: r.isActive,
                createdBy: req.user!.id,
                options: { create: opts },
              },
            });
          } else {
            await tx.question.create({
              data: {
                courseId,
                chapterId: r.chapterId,
                topicId: r.topicId,
                questionType: 'THEORY',
                statement: r.statement,
                statementHash: hash,
                difficulty: r.difficulty,
                marks: r.marks,
                expectedAnswer: r.expectedAnswer || null,
                evalGuidelines: r.evalGuidelines || null,
                isActive: r.isActive,
                createdBy: req.user!.id,
              },
            });
          }
          importedCount++;
        }

        await tx.questionImportBatch.update({
          where: { id: batchId },
          data: { importedCount, status: 'COMPLETED' },
        });
      },
      { maxWait: 10000, timeout: 120000 }
    );

    await logAudit({
      userId: req.user!.id,
      action: 'BULK_IMPORT_QUESTIONS',
      entityType: 'QUESTION_IMPORT_BATCH',
      entityId: batchId,
      details: { importedCount, questionType },
    });

    res.json({ message: `Successfully imported ${importedCount} questions`, importedCount });
  } catch (err) {
    console.error('Confirm import error:', err);
    res.status(500).json({ error: 'Failed to confirm question import' });
  }
});

// Create single question (MCQ or THEORY)
router.post('/', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      courseId: z.number(),
      chapterId: z.number(),
      topicId: z.number(),
      questionType: z.enum(['MCQ', 'THEORY']),
      statement: z.string().min(3),
      difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).default('MEDIUM'),
      marks: z.number().positive(),
      explanation: z.string().optional().nullable(),
      expectedAnswer: z.string().optional().nullable(),
      evalGuidelines: z.string().optional().nullable(),
      imageAttachment: z.string().optional().nullable(),
      isActive: z.boolean().default(true),
      options: z
        .array(
          z.object({
            label: z.string().min(1),
            text: z.string().min(1),
            isCorrect: z.boolean(),
          })
        )
        .optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid question data', details: parsed.error.flatten() });
    }

    const data = parsed.data;
    if (data.questionType === 'MCQ' && (!data.options || data.options.length < 2 || !data.options.some((o) => o.isCorrect))) {
      return res.status(400).json({ error: 'MCQ requires at least 2 options and 1 correct option' });
    }

    const question = await prisma.question.create({
      data: {
        courseId: data.courseId,
        chapterId: data.chapterId,
        topicId: data.topicId,
        questionType: data.questionType,
        statement: data.statement,
        statementHash: hashStatement(data.statement),
        difficulty: data.difficulty,
        marks: data.marks,
        explanation: data.explanation ?? null,
        expectedAnswer: data.expectedAnswer ?? null,
        evalGuidelines: data.evalGuidelines ?? null,
        imageAttachment: data.imageAttachment ?? null,
        isActive: data.isActive,
        createdBy: req.user!.id,
        ...(data.questionType === 'MCQ' && data.options ? { options: { create: data.options } } : {}),
      },
      include: { options: true },
    });

    res.status(201).json(question);
  } catch (err) {
    console.error('Create question error:', err);
    res.status(500).json({ error: 'Failed to create question' });
  }
});

// Update question
router.put('/:id', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const {
      courseId,
      chapterId,
      topicId,
      statement,
      difficulty,
      marks,
      explanation,
      expectedAnswer,
      evalGuidelines,
      isActive,
      options,
    } = req.body;

    const updated = await prisma.$transaction(async (tx) => {
      if (Array.isArray(options)) {
        await tx.questionOption.deleteMany({ where: { questionId: id } });
        await tx.questionOption.createMany({
          data: options.map((o: { label: string; text: string; isCorrect: boolean }) => ({
            questionId: id,
            label: o.label,
            text: o.text,
            isCorrect: Boolean(o.isCorrect),
          })),
        });
      }

      return tx.question.update({
        where: { id },
        data: {
          ...(courseId !== undefined ? { courseId: Number(courseId) } : {}),
          ...(chapterId !== undefined ? { chapterId: Number(chapterId) } : {}),
          ...(topicId !== undefined ? { topicId: Number(topicId) } : {}),
          ...(statement !== undefined ? { statement, statementHash: hashStatement(statement) } : {}),
          ...(difficulty !== undefined ? { difficulty } : {}),
          ...(marks !== undefined ? { marks: Number(marks) } : {}),
          ...(explanation !== undefined ? { explanation } : {}),
          ...(expectedAnswer !== undefined ? { expectedAnswer } : {}),
          ...(evalGuidelines !== undefined ? { evalGuidelines } : {}),
          ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
          updatedBy: req.user!.id,
        },
        include: { options: { orderBy: { label: 'asc' } } },
      });
    });

    res.json(updated);
  } catch (err) {
    console.error('Update question error:', err);
    res.status(500).json({ error: 'Failed to update question' });
  }
});

// Bulk edit questions (activate, deactivate, delete)
router.post('/bulk-action', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      ids: z.array(z.number()).min(1),
      action: z.enum(['ACTIVATE', 'DEACTIVATE', 'DELETE']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid bulk action payload' });

    const { ids, action } = parsed.data;
    if (action === 'ACTIVATE') {
      await prisma.question.updateMany({ where: { id: { in: ids } }, data: { isActive: true } });
    } else if (action === 'DEACTIVATE') {
      await prisma.question.updateMany({ where: { id: { in: ids } }, data: { isActive: false } });
    } else if (action === 'DELETE') {
      await prisma.question.updateMany({ where: { id: { in: ids } }, data: { deletedAt: new Date(), isActive: false } });
    }

    res.json({ message: `Bulk action ${action} applied to ${ids.length} questions` });
  } catch (err) {
    res.status(500).json({ error: 'Bulk action failed' });
  }
});

// Soft delete question
router.delete('/:id', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await prisma.question.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, updatedBy: req.user!.id },
    });
    res.json({ message: 'Question deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete question' });
  }
});

export default router;
