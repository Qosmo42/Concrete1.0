import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, authorize } from '../middleware/auth';
import { logAudit } from '../lib/audit';

const router = Router();
router.use(authenticate);

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Helper to evaluate and finalize an attempt
export async function finalizeAttempt(attemptId: number, autoSubmitted = false) {
  const attempt = await prisma.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      assessment: {
        include: {
          settings: true,
          questions: {
            include: {
              question: {
                include: { options: true },
              },
            },
          },
        },
      },
      responses: true,
    },
  });

  if (!attempt) throw new Error('Attempt not found');
  if (attempt.status === 'SUBMITTED' || attempt.status === 'AUTO_SUBMITTED' || attempt.status === 'EVALUATED') {
    return prisma.assessmentResult.findUnique({ where: { attemptId } });
  }

  const settings = attempt.assessment.settings;
  const responseMap = new Map(attempt.responses.map((r) => [r.questionId, r]));

  let totalMarks = 0;
  let marksObtained = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  let negativeMarks = 0;
  let hasTheory = false;

  for (const aq of attempt.assessment.questions) {
    totalMarks += aq.marks;
    const resp = responseMap.get(aq.questionId);
    const q = aq.question;

    if (q.questionType === 'THEORY') {
      hasTheory = true;
      if (!resp || !resp.isAttempted || !resp.writtenAnswer?.trim()) {
        unansweredCount++;
      }
      continue;
    }

    // MCQ Evaluation
    if (!resp || !resp.isAttempted || !resp.selectedOptionId) {
      unansweredCount++;
      if (resp) {
        await prisma.studentResponse.update({
          where: { id: resp.id },
          data: { isCorrect: null, marksObtained: 0 },
        });
      }
      continue;
    }

    const correctOpt = q.options.find((o) => o.isCorrect);
    const isCorrect = correctOpt ? resp.selectedOptionId === correctOpt.id : false;

    let qMarks = 0;
    if (isCorrect) {
      correctCount++;
      qMarks = aq.marks;
      marksObtained += qMarks;
    } else {
      incorrectCount++;
      if (settings?.negativeMarkingEnabled) {
        const deduction = aq.marks * (settings.negativeMarkingRatio ?? 0.25);
        negativeMarks += deduction;
        qMarks = -deduction;
        marksObtained -= deduction;
      }
    }

    await prisma.studentResponse.update({
      where: { id: resp.id },
      data: { isCorrect, marksObtained: qMarks },
    });
  }

  marksObtained = Math.max(0, Math.round(marksObtained * 100) / 100);
  const percentage = totalMarks > 0 ? Math.round((marksObtained / totalMarks) * 10000) / 100 : 0;
  const isPassed = marksObtained >= attempt.assessment.passingMarks;

  const isImmediate = !hasTheory && settings?.resultReleaseMode === 'IMMEDIATE';
  const evaluationStatus = hasTheory ? 'PENDING' : isImmediate ? 'PUBLISHED' : 'EVALUATED';

  await prisma.assessmentAttempt.update({
    where: { id: attemptId },
    data: {
      status: autoSubmitted ? 'AUTO_SUBMITTED' : hasTheory ? 'SUBMITTED' : 'EVALUATED',
      submittedAt: new Date(),
    },
  });

  const result = await prisma.assessmentResult.upsert({
    where: { attemptId },
    update: {
      totalMarks,
      marksObtained,
      percentage,
      isPassed,
      correctCount,
      incorrectCount,
      unansweredCount,
      negativeMarks: Math.round(negativeMarks * 100) / 100,
      evaluationStatus,
      isPublished: isImmediate,
      publishedAt: isImmediate ? new Date() : null,
    },
    create: {
      attemptId,
      assessmentId: attempt.assessmentId,
      studentId: attempt.studentId,
      totalMarks,
      marksObtained,
      percentage,
      isPassed,
      correctCount,
      incorrectCount,
      unansweredCount,
      negativeMarks: Math.round(negativeMarks * 100) / 100,
      evaluationStatus,
      isPublished: isImmediate,
      publishedAt: isImmediate ? new Date() : null,
    },
  });

  return result;
}

// ---- ADMIN ENDPOINTS ----

// List assessments
router.get('/', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER', 'EVALUATOR', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const courseId = req.query.courseId ? Number(req.query.courseId) : undefined;
    const status = (req.query.status as string) || undefined;
    const assessmentType = (req.query.assessmentType as string) || undefined;

    const where: Record<string, unknown> = { deletedAt: null };
    if (courseId) where.courseId = courseId;
    if (status) where.status = status;
    if (assessmentType) where.assessmentType = assessmentType;

    const assessments = await prisma.assessment.findMany({
      where,
      include: {
        course: { select: { id: true, code: true, name: true } },
        settings: true,
        _count: { select: { questions: true, attempts: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(assessments);
  } catch (err) {
    console.error('List assessments error:', err);
    res.status(500).json({ error: 'Failed to list assessments' });
  }
});

// Get single assessment with questions & settings
router.get('/:id', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER', 'EVALUATOR', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const assessment = await prisma.assessment.findFirst({
      where: { id, deletedAt: null },
      include: {
        course: true,
        settings: true,
        distributions: { include: { topic: true } },
        questions: {
          orderBy: { orderIndex: 'asc' },
          include: {
            question: {
              include: {
                chapter: { select: { id: true, chapterNumber: true, title: true } },
                topic: { select: { id: true, name: true } },
                options: { orderBy: { label: 'asc' } },
              },
            },
          },
        },
      },
    });
    if (!assessment) return res.status(404).json({ error: 'Assessment not found' });
    res.json(assessment);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch assessment' });
  }
});

// Create assessment
router.post('/', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      courseId: z.number(),
      title: z.string().min(2),
      description: z.string().optional().nullable(),
      assessmentType: z.enum(['MCQ', 'WRITTEN', 'MIXED']),
      startDateTime: z.string(),
      endDateTime: z.string(),
      durationMins: z.number().int().positive(),
      totalMarks: z.number().positive(),
      passingMarks: z.number().min(0),
      maxAttempts: z.number().int().min(1).default(1),
      instructions: z.string().optional().nullable(),
      selectionMode: z.enum(['MANUAL', 'AUTOMATIC']).default('MANUAL'),
      settings: z
        .object({
          displayMode: z.enum(['ONE_BY_ONE', 'ALL_AT_ONCE']).default('ONE_BY_ONE'),
          allowNavigation: z.boolean().default(true),
          allowRevisit: z.boolean().default(true),
          randomizeQuestions: z.boolean().default(false),
          randomizeOptions: z.boolean().default(false),
          negativeMarkingEnabled: z.boolean().default(false),
          negativeMarkingRatio: z.number().min(0).max(1).default(0.25),
          resultReleaseMode: z.enum(['IMMEDIATE', 'MANUAL']).default('IMMEDIATE'),
          showCorrectAnswers: z.boolean().default(true),
          allowMultipleAttempts: z.boolean().default(false),
          allowAttemptReview: z.boolean().default(true),
        })
        .optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid assessment data', details: parsed.error.flatten() });
    }

    const d = parsed.data;
    const assessment = await prisma.assessment.create({
      data: {
        courseId: d.courseId,
        title: d.title,
        description: d.description ?? null,
        assessmentType: d.assessmentType,
        startDateTime: new Date(d.startDateTime),
        endDateTime: new Date(d.endDateTime),
        durationMins: d.durationMins,
        totalMarks: d.totalMarks,
        passingMarks: d.passingMarks,
        maxAttempts: d.maxAttempts,
        instructions: d.instructions ?? null,
        selectionMode: d.selectionMode,
        status: 'DRAFT',
        createdBy: req.user!.id,
        settings: {
          create: d.settings ?? {},
        },
      },
      include: { settings: true },
    });

    await logAudit({ userId: req.user!.id, action: 'CREATE_ASSESSMENT', entityType: 'ASSESSMENT', entityId: assessment.id });
    res.status(201).json(assessment);
  } catch (err) {
    console.error('Create assessment error:', err);
    res.status(500).json({ error: 'Failed to create assessment' });
  }
});

// Update assessment & settings
router.put('/:id', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const {
      title,
      description,
      assessmentType,
      startDateTime,
      endDateTime,
      durationMins,
      totalMarks,
      passingMarks,
      maxAttempts,
      instructions,
      selectionMode,
      settings,
    } = req.body;

    const safeSettings = settings
      ? (() => {
          const { id: _id, assessmentId: _aid, ...rest } = settings;
          return rest;
        })()
      : null;

    const updated = await prisma.assessment.update({
      where: { id },
      data: {
        ...(title !== undefined ? { title } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(assessmentType !== undefined ? { assessmentType } : {}),
        ...(startDateTime !== undefined ? { startDateTime: new Date(startDateTime) } : {}),
        ...(endDateTime !== undefined ? { endDateTime: new Date(endDateTime) } : {}),
        ...(durationMins !== undefined ? { durationMins: Number(durationMins) } : {}),
        ...(totalMarks !== undefined ? { totalMarks: Number(totalMarks) } : {}),
        ...(passingMarks !== undefined ? { passingMarks: Number(passingMarks) } : {}),
        ...(maxAttempts !== undefined ? { maxAttempts: Number(maxAttempts) } : {}),
        ...(instructions !== undefined ? { instructions } : {}),
        ...(selectionMode !== undefined ? { selectionMode } : {}),
        updatedBy: req.user!.id,
        ...(safeSettings
          ? {
              settings: {
                upsert: {
                  create: safeSettings,
                  update: safeSettings,
                },
              },
            }
          : {}),
      },
      include: { settings: true },
    });
    res.json(updated);
  } catch (err) {
    console.error('Update assessment error:', err);
    res.status(500).json({ error: 'Failed to update assessment' });
  }
});

// Manual Question Selection
router.post('/:id/questions/manual', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER'), async (req, res) => {
  try {
    const assessmentId = Number(req.params.id);
    const schema = z.object({
      questions: z.array(
        z.object({
          questionId: z.number(),
          marks: z.number().positive(),
          orderIndex: z.number().int().min(1),
        })
      ),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid manual questions payload' });

    const totalMarks = parsed.data.questions.reduce((acc, q) => acc + q.marks, 0);

    await prisma.$transaction(async (tx) => {
      await tx.assessmentQuestion.deleteMany({ where: { assessmentId } });
      if (parsed.data.questions.length > 0) {
        await tx.assessmentQuestion.createMany({
          data: parsed.data.questions.map((q) => ({
            assessmentId,
            questionId: q.questionId,
            marks: q.marks,
            orderIndex: q.orderIndex,
          })),
        });
      }
      await tx.assessment.update({
        where: { id: assessmentId },
        data: { selectionMode: 'MANUAL', totalMarks },
      });
    });

    res.json({ message: 'Questions saved', count: parsed.data.questions.length, totalMarks });
  } catch (err) {
    console.error('Manual selection error:', err);
    res.status(500).json({ error: 'Failed to assign questions' });
  }
});

// Automatic Question Selection (validates eligible counts & randomly picks)
router.post('/:id/questions/automatic', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER'), async (req, res) => {
  try {
    const assessmentId = Number(req.params.id);
    const assessment = await prisma.assessment.findFirst({ where: { id: assessmentId, deletedAt: null } });
    if (!assessment) return res.status(404).json({ error: 'Assessment not found' });

    const schema = z.object({
      distributions: z.array(
        z.object({
          chapterId: z.number().optional().nullable(),
          topicId: z.number(),
          difficulty: z.enum(['ANY', 'EASY', 'MEDIUM', 'HARD']).default('ANY'),
          questionType: z.enum(['ANY', 'MCQ', 'THEORY']).default('ANY'),
          questionCount: z.number().int().min(1),
        })
      ),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid distribution rules' });

    const selectedQuestions: { questionId: number; marks: number; orderIndex: number }[] = [];
    const usedIds = new Set<number>();
    const shortages: string[] = [];

    for (const dist of parsed.data.distributions) {
      const where: Record<string, unknown> = {
        courseId: assessment.courseId,
        topicId: dist.topicId,
        isActive: true,
        deletedAt: null,
        id: { notIn: Array.from(usedIds) },
      };
      if (dist.chapterId) where.chapterId = dist.chapterId;
      if (dist.difficulty !== 'ANY') where.difficulty = dist.difficulty;
      if (dist.questionType !== 'ANY') where.questionType = dist.questionType;
      else if (assessment.assessmentType === 'MCQ') where.questionType = 'MCQ';
      else if (assessment.assessmentType === 'WRITTEN') where.questionType = 'THEORY';

      const pool = await prisma.question.findMany({ where });
      if (pool.length < dist.questionCount) {
        const topic = await prisma.topic.findUnique({ where: { id: dist.topicId } });
        shortages.push(
          `Topic "${topic?.name || dist.topicId}" (${dist.difficulty}/${dist.questionType}): requested ${dist.questionCount}, available ${pool.length}`
        );
        continue;
      }

      const picked = shuffleArray(pool).slice(0, dist.questionCount);
      for (const q of picked) {
        usedIds.add(q.id);
        selectedQuestions.push({
          questionId: q.id,
          marks: q.marks,
          orderIndex: selectedQuestions.length + 1,
        });
      }
    }

    if (shortages.length > 0) {
      return res.status(400).json({
        error: 'Insufficient eligible questions in question bank',
        shortages,
      });
    }

    const totalMarks = selectedQuestions.reduce((acc, q) => acc + q.marks, 0);

    await prisma.$transaction(async (tx) => {
      await tx.assessmentTopicDistribution.deleteMany({ where: { assessmentId } });
      await tx.assessmentTopicDistribution.createMany({
        data: parsed.data.distributions.map((d) => ({
          assessmentId,
          chapterId: d.chapterId ?? null,
          topicId: d.topicId,
          difficulty: d.difficulty,
          questionType: d.questionType,
          questionCount: d.questionCount,
        })),
      });

      await tx.assessmentQuestion.deleteMany({ where: { assessmentId } });
      await tx.assessmentQuestion.createMany({
        data: selectedQuestions.map((q) => ({
          assessmentId,
          questionId: q.questionId,
          marks: q.marks,
          orderIndex: q.orderIndex,
        })),
      });

      await tx.assessment.update({
        where: { id: assessmentId },
        data: { selectionMode: 'AUTOMATIC', totalMarks },
      });
    });

    res.json({ message: 'Automatic selection completed', count: selectedQuestions.length, totalMarks });
  } catch (err) {
    console.error('Automatic selection error:', err);
    res.status(500).json({ error: 'Failed to auto-select questions' });
  }
});

// Student-wise attempt counts & latest results for an assessment
router.get('/:id/attempts-summary', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER', 'EVALUATOR'), async (req, res) => {
  try {
    const assessmentId = Number(req.params.id);
    const attempts = await prisma.assessmentAttempt.findMany({
      where: { assessmentId },
      include: {
        student: { select: { id: true, name: true, email: true, rollNumber: true } },
        result: { select: { marksObtained: true, totalMarks: true, percentage: true, isPassed: true, evaluationStatus: true } },
      },
      orderBy: [{ studentId: 'asc' }, { attemptNumber: 'desc' }],
    });

    const byStudent = new Map<number, any>();
    for (const a of attempts) {
      const existing = byStudent.get(a.studentId);
      if (!existing) {
        byStudent.set(a.studentId, {
          student: a.student,
          attemptCount: 1,
          latestAttemptNumber: a.attemptNumber,
          latestStatus: a.status,
          latestScore: a.result ? `${a.result.marksObtained}/${a.result.totalMarks} (${a.result.percentage}%)` : '-',
          attempts: [
            {
              attemptId: a.id,
              attemptNumber: a.attemptNumber,
              status: a.status,
              startedAt: a.startedAt,
              submittedAt: a.submittedAt,
              result: a.result,
            },
          ],
        });
      } else {
        existing.attemptCount += 1;
        existing.attempts.push({
          attemptId: a.id,
          attemptNumber: a.attemptNumber,
          status: a.status,
          startedAt: a.startedAt,
          submittedAt: a.submittedAt,
          result: a.result,
        });
      }
    }

    res.json({
      assessmentId,
      totalAttempts: attempts.length,
      uniqueStudents: byStudent.size,
      students: Array.from(byStudent.values()),
    });
  } catch (err) {
    console.error('Attempts summary error:', err);
    res.status(500).json({ error: 'Failed to load attempts summary' });
  }
});

// Soft delete assessment
router.delete('/:id', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await prisma.assessment.update({
      where: { id },
      data: { deletedAt: new Date(), status: 'ARCHIVED', updatedBy: req.user!.id },
    });
    await logAudit({
      userId: req.user!.id,
      action: 'DELETE_ASSESSMENT',
      entityType: 'ASSESSMENT',
      entityId: id,
    });
    res.json({ message: 'Assessment deleted' });
  } catch (err) {
    console.error('Delete assessment error:', err);
    res.status(500).json({ error: 'Failed to delete assessment' });
  }
});

// Lifecycle transition (DRAFT -> PUBLISHED -> ACTIVE -> COMPLETED -> ARCHIVED)
router.patch('/:id/status', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['DRAFT', 'PUBLISHED', 'ACTIVE', 'COMPLETED', 'ARCHIVED']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid status' });

    const assessment = await prisma.assessment.findFirst({
      where: { id, deletedAt: null },
      include: { _count: { select: { questions: true } } },
    });
    if (!assessment) return res.status(404).json({ error: 'Assessment not found' });

    if ((parsed.data.status === 'PUBLISHED' || parsed.data.status === 'ACTIVE') && assessment._count.questions === 0) {
      return res.status(400).json({ error: 'Cannot publish assessment with 0 questions' });
    }

    const updated = await prisma.assessment.update({
      where: { id },
      data: { status: parsed.data.status, updatedBy: req.user!.id },
    });

    await logAudit({
      userId: req.user!.id,
      action: 'ASSESSMENT_STATUS_CHANGE',
      entityType: 'ASSESSMENT',
      entityId: id,
      details: { status: parsed.data.status },
    });

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update assessment status' });
  }
});

// ---- STUDENT ENDPOINTS ----

// List assessments eligible for logged-in student
router.get('/student/available', async (req, res) => {
  try {
    const enrollments = await prisma.courseEnrollment.findMany({
      where: { studentId: req.user!.id, status: 'ACTIVE' },
      select: { courseId: true },
    });
    const courseIds = enrollments.map((e) => e.courseId);

    const assessments = await prisma.assessment.findMany({
      where: {
        courseId: { in: courseIds },
        status: { in: ['PUBLISHED', 'ACTIVE', 'COMPLETED'] },
        deletedAt: null,
      },
      include: {
        course: { select: { id: true, code: true, name: true } },
        settings: true,
        _count: { select: { questions: true } },
        attempts: {
          where: { studentId: req.user!.id },
          include: { result: true },
          orderBy: { attemptNumber: 'desc' },
        },
      },
      orderBy: { startDateTime: 'asc' },
    });

    res.json(assessments);
  } catch (err) {
    console.error('Available assessments error:', err);
    res.status(500).json({ error: 'Failed to fetch assessments' });
  }
});

// Start or resume an assessment attempt
router.post('/:id/start', async (req, res) => {
  try {
    const assessmentId = Number(req.params.id);
    const studentId = req.user!.id;

    const assessment = await prisma.assessment.findFirst({
      where: { id: assessmentId, deletedAt: null, status: { in: ['PUBLISHED', 'ACTIVE'] } },
      include: {
        settings: true,
        questions: {
          orderBy: { orderIndex: 'asc' },
          include: {
            question: {
              include: { options: { orderBy: { label: 'asc' } } },
            },
          },
        },
      },
    });

    if (!assessment) {
      return res.status(404).json({ error: 'Assessment not found or not published' });
    }

    // Check enrollment
    const enrolled = await prisma.courseEnrollment.findUnique({
      where: { courseId_studentId: { courseId: assessment.courseId, studentId } },
    });
    if (!enrolled || enrolled.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'You are not enrolled in this course' });
    }

    // Check availability window
    const now = new Date();
    if (now < assessment.startDateTime || now > assessment.endDateTime) {
      return res.status(403).json({ error: 'Assessment is outside its scheduled availability window' });
    }

    // Check existing in-progress attempt
    let attempt = await prisma.assessmentAttempt.findFirst({
      where: { assessmentId, studentId, status: 'IN_PROGRESS' },
      include: { responses: true },
    });

    if (attempt) {
      // Check if expired server-side
      if (now > attempt.expiresAt) {
        await finalizeAttempt(attempt.id, true);
        return res.status(400).json({ error: 'Your attempt time has expired and was auto-submitted.' });
      }
    } else {
      const attemptCount = await prisma.assessmentAttempt.count({
        where: { assessmentId, studentId },
      });
      const maxAttempts = assessment.settings?.allowMultipleAttempts ? assessment.maxAttempts : 1;
      if (attemptCount >= maxAttempts) {
        return res.status(403).json({ error: `Maximum attempts (${maxAttempts}) reached` });
      }

      const durationEnd = new Date(now.getTime() + assessment.durationMins * 60 * 1000);
      const expiresAt = durationEnd < assessment.endDateTime ? durationEnd : assessment.endDateTime;

      let qIds = assessment.questions.map((aq) => aq.questionId);
      if (assessment.settings?.randomizeQuestions) {
        qIds = shuffleArray(qIds);
      }

      attempt = await prisma.assessmentAttempt.create({
        data: {
          assessmentId,
          studentId,
          attemptNumber: attemptCount + 1,
          status: 'IN_PROGRESS',
          startedAt: now,
          expiresAt,
          questionOrder: JSON.stringify(qIds),
        },
        include: { responses: true },
      });
    }

    // Order questions & strip isCorrect / expectedAnswer!
    const orderIds: number[] = attempt.questionOrder
      ? JSON.parse(attempt.questionOrder)
      : assessment.questions.map((aq) => aq.questionId);

    const aqMap = new Map(assessment.questions.map((aq) => [aq.questionId, aq]));
    const safeQuestions = orderIds
      .map((qId) => aqMap.get(qId))
      .filter(Boolean)
      .map((aq) => {
        const q = aq!.question;
        let opts = q.options.map((o) => ({ id: o.id, label: o.label, text: o.text }));
        if (assessment.settings?.randomizeOptions) {
          opts = shuffleArray(opts);
        }
        return {
          questionId: q.id,
          questionType: q.questionType,
          statement: q.statement,
          difficulty: q.difficulty,
          marks: aq!.marks,
          imageAttachment: q.imageAttachment,
          options: opts,
        };
      });

    res.json({
      attempt: {
        id: attempt.id,
        attemptNumber: attempt.attemptNumber,
        startedAt: attempt.startedAt,
        expiresAt: attempt.expiresAt,
        remainingSeconds: Math.max(0, Math.floor((attempt.expiresAt.getTime() - Date.now()) / 1000)),
      },
      assessment: {
        id: assessment.id,
        title: assessment.title,
        assessmentType: assessment.assessmentType,
        totalMarks: assessment.totalMarks,
        durationMins: assessment.durationMins,
        settings: assessment.settings,
      },
      questions: safeQuestions,
      savedResponses: attempt.responses,
    });
  } catch (err) {
    console.error('Start assessment error:', err);
    res.status(500).json({ error: 'Failed to start assessment' });
  }
});

// Auto-save answer during attempt (with server-side timer validation)
router.post('/attempts/:attemptId/save', async (req, res) => {
  try {
    const attemptId = Number(req.params.attemptId);
    const attempt = await prisma.assessmentAttempt.findFirst({
      where: { id: attemptId, studentId: req.user!.id },
    });

    if (!attempt) return res.status(404).json({ error: 'Attempt not found' });
    if (attempt.status !== 'IN_PROGRESS') {
      return res.status(400).json({ error: 'Cannot modify a submitted attempt' });
    }

    const now = new Date();
    if (now > attempt.expiresAt) {
      const result = await finalizeAttempt(attempt.id, true);
      return res.status(408).json({ error: 'Time expired. Assessment auto-submitted.', autoSubmitted: true, result });
    }

    const schema = z.object({
      questionId: z.number(),
      selectedOptionId: z.number().optional().nullable(),
      selectedLabel: z.string().optional().nullable(),
      writtenAnswer: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid response payload' });

    const { questionId, selectedOptionId, selectedLabel, writtenAnswer } = parsed.data;
    const isAttempted = Boolean(selectedOptionId || (writtenAnswer && writtenAnswer.trim().length > 0));

    const response = await prisma.studentResponse.upsert({
      where: { attemptId_questionId: { attemptId, questionId } },
      update: {
        selectedOptionId: selectedOptionId ?? null,
        selectedLabel: selectedLabel ?? null,
        writtenAnswer: writtenAnswer ?? null,
        isAttempted,
        savedAt: now,
      },
      create: {
        attemptId,
        questionId,
        selectedOptionId: selectedOptionId ?? null,
        selectedLabel: selectedLabel ?? null,
        writtenAnswer: writtenAnswer ?? null,
        isAttempted,
        savedAt: now,
      },
    });

    await prisma.assessmentAttempt.update({
      where: { id: attemptId },
      data: { lastSavedAt: now },
    });

    res.json({
      saved: true,
      response,
      remainingSeconds: Math.max(0, Math.floor((attempt.expiresAt.getTime() - Date.now()) / 1000)),
    });
  } catch (err) {
    console.error('Save response error:', err);
    res.status(500).json({ error: 'Failed to save response' });
  }
});

// Submit assessment attempt
router.post('/attempts/:attemptId/submit', async (req, res) => {
  try {
    const attemptId = Number(req.params.attemptId);
    const attempt = await prisma.assessmentAttempt.findFirst({
      where: { id: attemptId, studentId: req.user!.id },
    });

    if (!attempt) return res.status(404).json({ error: 'Attempt not found' });
    if (attempt.status !== 'IN_PROGRESS') {
      return res.status(409).json({ error: 'Assessment already submitted' });
    }

    const isExpired = new Date() > attempt.expiresAt;
    const result = await finalizeAttempt(attemptId, isExpired);

    res.json({ message: 'Assessment submitted successfully', result });
  } catch (err) {
    console.error('Submit assessment error:', err);
    res.status(500).json({ error: 'Failed to submit assessment' });
  }
});

// Student: My Results
router.get('/student/results', async (req, res) => {
  try {
    const results = await prisma.assessmentResult.findMany({
      where: { studentId: req.user!.id },
      include: {
        assessment: {
          include: {
            course: { select: { id: true, code: true, name: true } },
            settings: true,
          },
        },
        attempt: { select: { id: true, attemptNumber: true, startedAt: true, submittedAt: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Respect release configuration
    const safeResults = results.map((r) => {
      if (!r.isPublished) {
        return {
          id: r.id,
          attemptId: r.attemptId,
          assessmentId: r.assessmentId,
          assessment: r.assessment,
          attempt: r.attempt,
          isPublished: false,
          evaluationStatus: r.evaluationStatus,
          totalMarks: r.totalMarks,
        };
      }
      return r;
    });

    res.json(safeResults);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch results' });
  }
});

// Student: Detailed attempt result (respects showCorrectAnswers & isPublished)
router.get('/attempts/:attemptId/result', async (req, res) => {
  try {
    const attemptId = Number(req.params.attemptId);
    const attempt = await prisma.assessmentAttempt.findFirst({
      where: {
        id: attemptId,
        ...(req.user!.role === 'STUDENT' ? { studentId: req.user!.id } : {}),
      },
      include: {
        assessment: {
          include: {
            course: { select: { id: true, code: true, name: true } },
            settings: true,
            questions: {
              orderBy: { orderIndex: 'asc' },
              include: {
                question: { include: { options: { orderBy: { label: 'asc' } } } },
              },
            },
          },
        },
        responses: { include: { theoryEvaluation: true } },
        result: true,
      },
    });

    if (!attempt) return res.status(404).json({ error: 'Attempt not found' });

    const isStudent = req.user!.role === 'STUDENT';
    if (isStudent && !attempt.result?.isPublished) {
      return res.json({
        isPublished: false,
        evaluationStatus: attempt.result?.evaluationStatus || 'PENDING',
        message: 'Results have not been released by the administrator yet.',
      });
    }

    const showCorrect = !isStudent || (attempt.assessment.settings?.showCorrectAnswers ?? false);
    const respMap = new Map(attempt.responses.map((r) => [r.questionId, r]));

    const breakdown = attempt.assessment.questions.map((aq) => {
      const q = aq.question;
      const resp = respMap.get(q.id);
      return {
        questionId: q.id,
        questionType: q.questionType,
        statement: q.statement,
        maxMarks: aq.marks,
        marksObtained: resp?.marksObtained ?? 0,
        isAttempted: resp?.isAttempted ?? false,
        isCorrect: resp?.isCorrect ?? null,
        selectedOptionId: resp?.selectedOptionId ?? null,
        selectedLabel: resp?.selectedLabel ?? null,
        writtenAnswer: resp?.writtenAnswer ?? null,
        feedback: resp?.theoryEvaluation?.feedback ?? null,
        options: q.options.map((o) => ({
          id: o.id,
          label: o.label,
          text: o.text,
          ...(showCorrect ? { isCorrect: o.isCorrect } : {}),
        })),
        ...(showCorrect ? { explanation: q.explanation, expectedAnswer: q.expectedAnswer } : {}),
      };
    });

    res.json({
      isPublished: attempt.result?.isPublished ?? false,
      result: attempt.result,
      assessment: {
        id: attempt.assessment.id,
        title: attempt.assessment.title,
        course: attempt.assessment.course,
        passingMarks: attempt.assessment.passingMarks,
      },
      attempt: {
        id: attempt.id,
        attemptNumber: attempt.attemptNumber,
        startedAt: attempt.startedAt,
        submittedAt: attempt.submittedAt,
      },
      breakdown,
    });
  } catch (err) {
    console.error('Attempt result detail error:', err);
    res.status(500).json({ error: 'Failed to load result details' });
  }
});

export default router;
