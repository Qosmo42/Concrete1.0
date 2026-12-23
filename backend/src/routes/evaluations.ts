import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, authorize } from '../middleware/auth';
import { logAudit } from '../lib/audit';
import { refreshSupabaseAnalyticsViews } from '../lib/supabase';

const router = Router();
router.use(authenticate);
router.use(authorize('SUPER_ADMIN', 'ADMIN', 'EVALUATOR', 'ASSESSMENT_MANAGER'));

// List submitted attempts (filter by status: PENDING, EVALUATED, PUBLISHED, or assessmentId)
router.get('/attempts', async (req, res) => {
  try {
    const assessmentId = req.query.assessmentId ? Number(req.query.assessmentId) : undefined;
    const evaluationStatus = (req.query.status as string) || undefined;

    const where: Record<string, unknown> = {
      status: { in: ['SUBMITTED', 'AUTO_SUBMITTED', 'EVALUATED'] },
    };
    if (assessmentId) where.assessmentId = assessmentId;
    if (evaluationStatus) {
      where.result = { evaluationStatus };
    }

    const attempts = await prisma.assessmentAttempt.findMany({
      where,
      include: {
        student: { select: { id: true, name: true, email: true, rollNumber: true } },
        assessment: {
          select: {
            id: true,
            title: true,
            assessmentType: true,
            totalMarks: true,
            passingMarks: true,
            course: { select: { id: true, code: true, name: true } },
          },
        },
        result: true,
      },
      orderBy: { submittedAt: 'desc' },
    });

    res.json(attempts);
  } catch (err) {
    console.error('List evaluation attempts error:', err);
    res.status(500).json({ error: 'Failed to list attempts for evaluation' });
  }
});

// Get full attempt details for theory evaluation
router.get('/attempts/:attemptId', async (req, res) => {
  try {
    const attemptId = Number(req.params.attemptId);
    const attempt = await prisma.assessmentAttempt.findUnique({
      where: { id: attemptId },
      include: {
        student: { select: { id: true, name: true, email: true, rollNumber: true, department: true } },
        assessment: {
          include: {
            course: { select: { id: true, code: true, name: true } },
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
    res.json(attempt);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load attempt for evaluation' });
  }
});

// Save marks & feedback for theory questions in an attempt, and optionally publish
router.post('/attempts/:attemptId/grade', async (req, res) => {
  try {
    const attemptId = Number(req.params.attemptId);
    const schema = z.object({
      evaluations: z.array(
        z.object({
          questionId: z.number(),
          marksAwarded: z.number().min(0),
          feedback: z.string().optional().nullable(),
        })
      ),
      publish: z.boolean().default(false),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid evaluation payload', details: parsed.error.flatten() });
    }

    const attempt = await prisma.assessmentAttempt.findUnique({
      where: { id: attemptId },
      include: {
        assessment: { include: { questions: { include: { question: true } } } },
        responses: true,
        result: true,
      },
    });

    if (!attempt) return res.status(404).json({ error: 'Attempt not found' });

    const aqMap = new Map(attempt.assessment.questions.map((aq) => [aq.questionId, aq]));

    await prisma.$transaction(async (tx) => {
      for (const ev of parsed.data.evaluations) {
        const aq = aqMap.get(ev.questionId);
        if (!aq) continue;

        const maxMarks = aq.marks;
        const awarded = Math.min(maxMarks, Math.max(0, ev.marksAwarded));

        // Ensure StudentResponse exists even if unanswered
        const resp = await tx.studentResponse.upsert({
          where: { attemptId_questionId: { attemptId, questionId: ev.questionId } },
          update: {
            marksObtained: awarded,
            isCorrect: awarded >= maxMarks * 0.5,
          },
          create: {
            attemptId,
            questionId: ev.questionId,
            isAttempted: false,
            marksObtained: awarded,
            isCorrect: false,
          },
        });

        await tx.theoryEvaluation.upsert({
          where: { responseId: resp.id },
          update: {
            evaluatorId: req.user!.id,
            marksAwarded: awarded,
            maxMarks,
            feedback: ev.feedback ?? null,
            status: parsed.data.publish ? 'PUBLISHED' : 'EVALUATED',
            evaluatedAt: new Date(),
          },
          create: {
            responseId: resp.id,
            evaluatorId: req.user!.id,
            marksAwarded: awarded,
            maxMarks,
            feedback: ev.feedback ?? null,
            status: parsed.data.publish ? 'PUBLISHED' : 'EVALUATED',
          },
        });
      }

      // Recalculate total marks across all questions in the attempt
      const allResponses = await tx.studentResponse.findMany({ where: { attemptId } });
      const respMap = new Map(allResponses.map((r) => [r.questionId, r]));

      let totalMarks = 0;
      let marksObtained = 0;
      let correctCount = 0;
      let incorrectCount = 0;
      let unansweredCount = 0;

      for (const aq of attempt.assessment.questions) {
        totalMarks += aq.marks;
        const r = respMap.get(aq.questionId);
        if (!r || !r.isAttempted) {
          unansweredCount++;
        } else if (r.isCorrect) {
          correctCount++;
        } else {
          incorrectCount++;
        }
        marksObtained += r?.marksObtained ?? 0;
      }

      marksObtained = Math.max(0, Math.round(marksObtained * 100) / 100);
      const percentage = totalMarks > 0 ? Math.round((marksObtained / totalMarks) * 10000) / 100 : 0;
      const isPassed = marksObtained >= attempt.assessment.passingMarks;

      await tx.assessmentAttempt.update({
        where: { id: attemptId },
        data: { status: 'EVALUATED' },
      });

      await tx.assessmentResult.upsert({
        where: { attemptId },
        update: {
          totalMarks,
          marksObtained,
          percentage,
          isPassed,
          correctCount,
          incorrectCount,
          unansweredCount,
          evaluationStatus: parsed.data.publish ? 'PUBLISHED' : 'EVALUATED',
          isPublished: parsed.data.publish,
          publishedAt: parsed.data.publish ? new Date() : null,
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
          evaluationStatus: parsed.data.publish ? 'PUBLISHED' : 'EVALUATED',
          isPublished: parsed.data.publish,
          publishedAt: parsed.data.publish ? new Date() : null,
        },
      });
    });

    await logAudit({
      userId: req.user!.id,
      action: parsed.data.publish ? 'PUBLISH_EVALUATION' : 'SAVE_EVALUATION',
      entityType: 'ASSESSMENT_ATTEMPT',
      entityId: attemptId,
    });

    await refreshSupabaseAnalyticsViews();
    const updatedResult = await prisma.assessmentResult.findUnique({ where: { attemptId } });
    res.json({ message: parsed.data.publish ? 'Evaluation published' : 'Evaluation saved', result: updatedResult });
  } catch (err) {
    console.error('Grade attempt error:', err);
    res.status(500).json({ error: 'Failed to save evaluation' });
  }
});

// Publish already-evaluated result
router.post('/attempts/:attemptId/publish', async (req, res) => {
  try {
    const attemptId = Number(req.params.attemptId);
    const result = await prisma.assessmentResult.update({
      where: { attemptId },
      data: { evaluationStatus: 'PUBLISHED', isPublished: true, publishedAt: new Date() },
    });
    res.json({ message: 'Result published', result });
  } catch (err) {
    res.status(500).json({ error: 'Failed to publish result' });
  }
});

export default router;
