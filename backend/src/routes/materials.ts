import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { prisma } from '../lib/prisma';
import { authenticate, authorize } from '../middleware/auth';
import { logAudit } from '../lib/audit';
import { isSupabaseConfigured, uploadToSupabaseStorage, getSupabaseSignedUrl } from '../lib/supabase';

const router = Router();

const uploadDir = path.resolve(process.env.UPLOAD_DIR || './uploads', 'materials');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e6)}-${safeName}`);
  },
});

const allowedExt = new Set(['.pdf', '.doc', '.docx']);
const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedExt.has(ext)) {
      return cb(new Error('Only PDF, DOC, and DOCX files are allowed'));
    }
    cb(null, true);
  },
});

function getFileType(originalName: string): string {
  return path.extname(originalName).replace('.', '').toUpperCase();
}

router.use(authenticate);

// List learning materials with filters
router.get('/', async (req, res) => {
  try {
    const courseId = req.query.courseId ? Number(req.query.courseId) : undefined;
    const chapterId = req.query.chapterId ? Number(req.query.chapterId) : undefined;
    const topicId = req.query.topicId ? Number(req.query.topicId) : undefined;
    const search = (req.query.search as string) || '';
    const isStudent = req.user!.role === 'STUDENT';

    const where: Record<string, unknown> = { deletedAt: null };
    if (courseId) where.courseId = courseId;
    if (chapterId) where.chapterId = chapterId;
    if (topicId) where.topicId = topicId;
    if (search) where.title = { contains: search };
    if (isStudent) {
      where.isActive = true;
      where.isPublished = true;
    }

    const materials = await prisma.learningMaterial.findMany({
      where,
      include: {
        course: { select: { id: true, code: true, name: true } },
        chapter: { select: { id: true, chapterNumber: true, title: true } },
        topic: { select: { id: true, name: true } },
        uploadedBy: { select: { id: true, name: true, email: true } },
        versions: { orderBy: { version: 'desc' } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(materials);
  } catch (err) {
    console.error('List materials error:', err);
    res.status(500).json({ error: 'Failed to list learning materials' });
  }
});

// Upload single or multiple learning materials
router.post(
  '/upload',
  authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'),
  upload.array('files', 10),
  async (req, res) => {
    try {
      const files = req.files as Express.Multer.File[];
      if (!files || files.length === 0) {
        return res.status(400).json({ error: 'At least one PDF, DOC, or DOCX file is required' });
      }

      const courseId = Number(req.body.courseId);
      const chapterId = Number(req.body.chapterId);
      const topicId = Number(req.body.topicId);
      const titleInput = (req.body.title as string) || '';
      const description = (req.body.description as string) || null;
      const isPublished = req.body.isPublished !== 'false';

      if (!courseId || !chapterId || !topicId) {
        return res.status(400).json({ error: 'courseId, chapterId, and topicId are required' });
      }

      const topic = await prisma.topic.findFirst({
        where: { id: topicId, chapterId, deletedAt: null },
        include: { chapter: true },
      });
      if (!topic || topic.chapter.courseId !== courseId) {
        return res.status(400).json({ error: 'Invalid Course -> Chapter -> Topic hierarchy' });
      }

      const created = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const title =
          files.length === 1 && titleInput.trim()
            ? titleInput.trim()
            : path.basename(f.originalname, path.extname(f.originalname));

        const storagePath = `courses/${courseId}/chapters/${chapterId}/topics/${topicId}/v1_${f.filename}`;
        if (isSupabaseConfigured) {
          const buffer = fs.readFileSync(f.path);
          await uploadToSupabaseStorage({
            bucket: 'learning-materials',
            path: storagePath,
            buffer,
            contentType: f.mimetype,
          });
        }

        const mat = await prisma.learningMaterial.create({
          data: {
            courseId,
            chapterId,
            topicId,
            title,
            description,
            fileName: f.filename,
            originalName: f.originalname,
            fileType: getFileType(f.originalname),
            mimeType: f.mimetype,
            fileSize: f.size,
            filePath: f.path,
            currentVersion: 1,
            isActive: true,
            isPublished,
            uploadedById: req.user!.id,
            createdBy: req.user!.id,
            versions: {
              create: {
                version: 1,
                fileName: f.filename,
                originalName: f.originalname,
                fileType: getFileType(f.originalname),
                mimeType: f.mimetype,
                fileSize: f.size,
                filePath: f.path,
                changeNote: 'Initial upload',
                uploadedById: req.user!.id,
              },
            },
          },
          include: {
            course: { select: { id: true, code: true, name: true } },
            chapter: { select: { id: true, chapterNumber: true, title: true } },
            topic: { select: { id: true, name: true } },
            uploadedBy: { select: { id: true, name: true } },
          },
        });
        created.push(mat);
      }

      await logAudit({
        userId: req.user!.id,
        action: 'UPLOAD_MATERIAL',
        entityType: 'LEARNING_MATERIAL',
        details: { count: created.length, topicId },
      });

      res.status(201).json(created);
    } catch (err) {
      console.error('Upload material error:', err);
      res.status(500).json({ error: 'Failed to upload learning material' });
    }
  }
);

// Replace existing document (adds new version)
router.post(
  '/:id/replace',
  authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'),
  upload.single('file'),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const file = req.file;
      if (!file) return res.status(400).json({ error: 'Replacement file is required' });

      const existing = await prisma.learningMaterial.findFirst({ where: { id, deletedAt: null } });
      if (!existing) return res.status(404).json({ error: 'Material not found' });

      const nextVersion = existing.currentVersion + 1;
      const changeNote = (req.body.changeNote as string) || `Updated to version ${nextVersion}`;

      const updated = await prisma.learningMaterial.update({
        where: { id },
        data: {
          fileName: file.filename,
          originalName: file.originalname,
          fileType: getFileType(file.originalname),
          mimeType: file.mimetype,
          fileSize: file.size,
          filePath: file.path,
          currentVersion: nextVersion,
          updatedBy: req.user!.id,
          versions: {
            create: {
              version: nextVersion,
              fileName: file.filename,
              originalName: file.originalname,
              fileType: getFileType(file.originalname),
              mimeType: file.mimetype,
              fileSize: file.size,
              filePath: file.path,
              changeNote,
              uploadedById: req.user!.id,
            },
          },
        },
        include: { versions: { orderBy: { version: 'desc' } } },
      });

      res.json(updated);
    } catch (err) {
      console.error('Replace material error:', err);
      res.status(500).json({ error: 'Failed to replace material' });
    }
  }
);

// Update metadata, status, or topic mapping
router.patch('/:id', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { title, description, isActive, isPublished, courseId, chapterId, topicId } = req.body;

    const updated = await prisma.learningMaterial.update({
      where: { id },
      data: {
        ...(title !== undefined ? { title } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
        ...(isPublished !== undefined ? { isPublished: Boolean(isPublished) } : {}),
        ...(courseId !== undefined ? { courseId: Number(courseId) } : {}),
        ...(chapterId !== undefined ? { chapterId: Number(chapterId) } : {}),
        ...(topicId !== undefined ? { topicId: Number(topicId) } : {}),
        updatedBy: req.user!.id,
      },
    });
    res.json(updated);
  } catch (err) {
    console.error('Update material error:', err);
    res.status(500).json({ error: 'Failed to update material' });
  }
});

// Soft delete material
router.delete('/:id', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await prisma.learningMaterial.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, updatedBy: req.user!.id },
    });
    res.json({ message: 'Material deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete material' });
  }
});

// Preview or Download file (uses Supabase Storage Signed URL when configured)
router.get('/:id/file', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const mode = req.query.mode === 'download' ? 'attachment' : 'inline';
    const mat = await prisma.learningMaterial.findFirst({ where: { id, deletedAt: null } });

    if (!mat) return res.status(404).json({ error: 'Material not found' });
    if (req.user!.role === 'STUDENT' && (!mat.isActive || !mat.isPublished)) {
      return res.status(403).json({ error: 'Material is not published' });
    }

    if (isSupabaseConfigured) {
      const storagePath = `courses/${mat.courseId}/chapters/${mat.chapterId}/topics/${mat.topicId}/v${mat.currentVersion}_${mat.fileName}`;
      const signedUrl = await getSupabaseSignedUrl({
        bucket: 'learning-materials',
        path: storagePath,
        expiresInSeconds: 900,
        downloadName: mode === 'attachment' ? mat.originalName : undefined,
      });
      if (signedUrl) return res.redirect(signedUrl);
    }

    if (!fs.existsSync(mat.filePath)) {
      return res.status(404).json({ error: 'File missing on disk' });
    }

    res.setHeader('Content-Type', mat.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${mode}; filename="${encodeURIComponent(mat.originalName)}"`);
    fs.createReadStream(mat.filePath).pipe(res);
  } catch (err) {
    console.error('Download material error:', err);
    res.status(500).json({ error: 'Failed to serve file' });
  }
});

export default router;
