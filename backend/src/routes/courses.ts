import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, authorize } from '../middleware/auth';
import { logAudit } from '../lib/audit';

const router = Router();
router.use(authenticate);

// List courses (with optional hierarchy & search)
router.get('/', async (req, res) => {
  try {
    const search = (req.query.search as string) || '';
    const category = (req.query.category as string) || '';
    const includeInactive = req.query.includeInactive === 'true' && req.user!.role !== 'STUDENT';

    const where: Record<string, unknown> = { deletedAt: null };
    if (!includeInactive) {
      where.isActive = true;
    }
    if (req.user!.role === 'STUDENT') {
      where.isAvailable = true;
    }
    if (search) {
      where.OR = [{ name: { contains: search } }, { code: { contains: search } }];
    }
    if (category) {
      where.category = category;
    }

    const courses = await prisma.course.findMany({
      where,
      include: {
        _count: {
          select: {
            chapters: { where: { deletedAt: null } },
            enrollments: true,
            questions: { where: { deletedAt: null } },
            assessments: { where: { deletedAt: null } },
            learningMaterials: { where: { deletedAt: null } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(courses);
  } catch (err) {
    console.error('List courses error:', err);
    res.status(500).json({ error: 'Failed to list courses' });
  }
});

// Student: My enrolled courses with full hierarchy + progress
router.get('/student/my-courses', async (req, res) => {
  try {
    const enrollments = await prisma.courseEnrollment.findMany({
      where: { studentId: req.user!.id, status: 'ACTIVE' },
      include: {
        course: {
          include: {
            chapters: {
              where: { deletedAt: null, isActive: true },
              orderBy: { sequenceOrder: 'asc' },
              include: {
                topics: {
                  where: { deletedAt: null, isActive: true },
                  orderBy: { sequenceOrder: 'asc' },
                  include: {
                    learningMaterials: {
                      where: { deletedAt: null, isActive: true, isPublished: true },
                      orderBy: { createdAt: 'desc' },
                    },
                    topicProgress: {
                      where: { studentId: req.user!.id },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    const data = enrollments
      .filter((e) => e.course.isActive && !e.course.deletedAt)
      .map((e) => e.course);

    res.json(data);
  } catch (err) {
    console.error('My courses error:', err);
    res.status(500).json({ error: 'Failed to fetch enrolled courses' });
  }
});

// Student self-enroll in available course
router.post('/:id/enroll', async (req, res) => {
  try {
    const courseId = Number(req.params.id);
    const course = await prisma.course.findFirst({
      where: { id: courseId, isActive: true, isAvailable: true, deletedAt: null },
    });
    if (!course) return res.status(404).json({ error: 'Course not available' });

    const enrollment = await prisma.courseEnrollment.upsert({
      where: { courseId_studentId: { courseId, studentId: req.user!.id } },
      update: { status: 'ACTIVE' },
      create: { courseId, studentId: req.user!.id, createdBy: req.user!.id },
    });
    res.json(enrollment);
  } catch (err) {
    console.error('Enroll error:', err);
    res.status(500).json({ error: 'Failed to enroll in course' });
  }
});

// Get single course with full Chapter -> Topic -> Materials hierarchy
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const isStudent = req.user!.role === 'STUDENT';

    const course = await prisma.course.findFirst({
      where: { id, deletedAt: null },
      include: {
        chapters: {
          where: { deletedAt: null, ...(isStudent ? { isActive: true } : {}) },
          orderBy: { sequenceOrder: 'asc' },
          include: {
            topics: {
              where: { deletedAt: null, ...(isStudent ? { isActive: true } : {}) },
              orderBy: { sequenceOrder: 'asc' },
              include: {
                learningMaterials: {
                  where: {
                    deletedAt: null,
                    ...(isStudent ? { isActive: true, isPublished: true } : {}),
                  },
                  orderBy: { createdAt: 'desc' },
                },
                ...(isStudent ? { topicProgress: { where: { studentId: req.user!.id } } } : {}),
                _count: { select: { questions: { where: { deletedAt: null } } } },
              },
            },
          },
        },
      },
    });

    if (!course) return res.status(404).json({ error: 'Course not found' });
    res.json(course);
  } catch (err) {
    console.error('Get course error:', err);
    res.status(500).json({ error: 'Failed to fetch course' });
  }
});

// Create course
router.post('/', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const schema = z.object({
      code: z.string().trim().min(1).max(30),
      name: z.string().trim().min(1).max(200),
      description: z.string().optional().nullable(),
      category: z.string().default('General'),
      isAvailable: z.boolean().default(true),
      isActive: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid course data', details: parsed.error.flatten() });
    }

    const existing = await prisma.course.findUnique({ where: { code: parsed.data.code.toUpperCase() } });
    if (existing) return res.status(409).json({ error: 'Course code already exists' });

    const course = await prisma.course.create({
      data: {
        ...parsed.data,
        code: parsed.data.code.toUpperCase(),
        createdBy: req.user!.id,
      },
    });

    await logAudit({ userId: req.user!.id, action: 'CREATE_COURSE', entityType: 'COURSE', entityId: course.id });
    res.status(201).json(course);
  } catch (err) {
    console.error('Create course error:', err);
    res.status(500).json({ error: 'Failed to create course' });
  }
});

// Update course
router.put('/:id', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      code: z.string().trim().min(1).max(30).optional(),
      name: z.string().trim().min(1).max(200).optional(),
      description: z.string().optional().nullable(),
      category: z.string().optional(),
      isAvailable: z.boolean().optional(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid course update payload' });

    const updated = await prisma.course.update({
      where: { id },
      data: {
        ...parsed.data,
        ...(parsed.data.code ? { code: parsed.data.code.toUpperCase() } : {}),
        updatedBy: req.user!.id,
      },
    });
    res.json(updated);
  } catch (err) {
    console.error('Update course error:', err);
    res.status(500).json({ error: 'Failed to update course' });
  }
});

// Soft delete course
router.delete('/:id', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await prisma.course.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, updatedBy: req.user!.id },
    });
    res.json({ message: 'Course deleted' });
  } catch (err) {
    console.error('Delete course error:', err);
    res.status(500).json({ error: 'Failed to delete course' });
  }
});

// ---- CHAPTERS ----

router.get('/:courseId/chapters', async (req, res) => {
  try {
    const courseId = Number(req.params.courseId);
    const chapters = await prisma.chapter.findMany({
      where: { courseId, deletedAt: null },
      orderBy: { sequenceOrder: 'asc' },
      include: {
        _count: { select: { topics: { where: { deletedAt: null } }, questions: { where: { deletedAt: null } } } },
      },
    });
    res.json(chapters);
  } catch (err) {
    res.status(500).json({ error: 'Failed to list chapters' });
  }
});

router.post('/:courseId/chapters', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const courseId = Number(req.params.courseId);
    const schema = z.object({
      chapterNumber: z.number().int().min(1).optional(),
      title: z.string().min(1).max(200),
      description: z.string().optional().nullable(),
      sequenceOrder: z.number().int().min(1).optional(),
      isActive: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid chapter data' });

    const agg = await prisma.chapter.aggregate({
      where: { courseId, deletedAt: null },
      _max: { chapterNumber: true, sequenceOrder: true },
    });

    const nextChapterNumber = parsed.data.chapterNumber ?? (agg._max.chapterNumber ?? 0) + 1;
    const nextSequenceOrder = parsed.data.sequenceOrder ?? (agg._max.sequenceOrder ?? 0) + 1;

    const chapter = await prisma.chapter.create({
      data: {
        courseId,
        chapterNumber: nextChapterNumber,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        sequenceOrder: nextSequenceOrder,
        isActive: parsed.data.isActive,
        createdBy: req.user!.id,
      },
    });
    res.status(201).json(chapter);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create chapter' });
  }
});

router.put('/chapters/:chapterId', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.chapterId);
    const schema = z.object({
      chapterNumber: z.number().int().min(1).optional(),
      title: z.string().min(1).max(200).optional(),
      description: z.string().optional().nullable(),
      sequenceOrder: z.number().int().min(1).optional(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid chapter data' });

    const updated = await prisma.chapter.update({
      where: { id },
      data: { ...parsed.data, updatedBy: req.user!.id },
    });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update chapter' });
  }
});

router.delete('/chapters/:chapterId', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.chapterId);
    await prisma.chapter.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, updatedBy: req.user!.id },
    });
    res.json({ message: 'Chapter deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete chapter' });
  }
});

// ---- TOPICS ----

router.get('/chapters/:chapterId/topics', async (req, res) => {
  try {
    const chapterId = Number(req.params.chapterId);
    const topics = await prisma.topic.findMany({
      where: { chapterId, deletedAt: null },
      orderBy: { sequenceOrder: 'asc' },
      include: {
        _count: {
          select: {
            learningMaterials: { where: { deletedAt: null } },
            questions: { where: { deletedAt: null } },
          },
        },
      },
    });
    res.json(topics);
  } catch (err) {
    res.status(500).json({ error: 'Failed to list topics' });
  }
});

router.post('/chapters/:chapterId/topics', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const chapterId = Number(req.params.chapterId);
    const schema = z.object({
      name: z.string().min(1).max(200),
      description: z.string().optional().nullable(),
      sequenceOrder: z.number().int().min(1).default(1),
      isActive: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid topic data' });

    const topic = await prisma.topic.create({
      data: {
        chapterId,
        name: parsed.data.name,
        description: parsed.data.description ?? null,
        sequenceOrder: parsed.data.sequenceOrder,
        isActive: parsed.data.isActive,
        createdBy: req.user!.id,
      },
    });
    res.status(201).json(topic);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create topic' });
  }
});

router.put('/topics/:topicId', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.topicId);
    const schema = z.object({
      name: z.string().min(1).max(200).optional(),
      description: z.string().optional().nullable(),
      sequenceOrder: z.number().int().min(1).optional(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid topic data' });

    const updated = await prisma.topic.update({
      where: { id },
      data: { ...parsed.data, updatedBy: req.user!.id },
    });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update topic' });
  }
});

router.delete('/topics/:topicId', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.topicId);
    await prisma.topic.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, updatedBy: req.user!.id },
    });
    res.json({ message: 'Topic deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete topic' });
  }
});

// Student topic learning progress
router.post('/topics/:topicId/progress', async (req, res) => {
  try {
    const topicId = Number(req.params.topicId);
    const schema = z.object({ status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid progress status' });

    const progress = await prisma.topicProgress.upsert({
      where: { studentId_topicId: { studentId: req.user!.id, topicId } },
      update: {
        status: parsed.data.status,
        completedAt: parsed.data.status === 'COMPLETED' ? new Date() : null,
      },
      create: {
        studentId: req.user!.id,
        topicId,
        status: parsed.data.status,
        completedAt: parsed.data.status === 'COMPLETED' ? new Date() : null,
      },
    });
    res.json(progress);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update topic progress' });
  }
});

export default router;
