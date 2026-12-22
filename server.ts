import express, { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ExamEngine, ExamEngineError } from './server/examEngine';
import { BOOTSTRAP_TEACHER_EMAIL } from './src/constants/assets';
import { examSchema, questionSchema, roomSchema } from './src/utils/validation';

const app = express();
app.use(express.json({ limit: '1mb' }));

// Load Firebase projectId without crashing if config is missing
let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { projectId?: string };
    firebaseProjectId = cfg.projectId || firebaseProjectId;
  }
} catch {
  // Keep env fallback
}

const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

interface AuthedUser {
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
  isTeacher: boolean;
}

interface AuthedRequest extends Request {
  user?: AuthedUser;
}

const persistPath = path.resolve(process.cwd(), '.data', 'bitxanh-store.json');
const engine = new ExamEngine(persistPath);

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Vui lòng đăng nhập để thực hiện thao tác này.', code: 'UNAUTHENTICATED' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.', code: 'UNAUTHENTICATED' });
    return;
  }

  try {
    if (!firebaseProjectId) {
      res.status(503).json({ error: 'Chưa cấu hình dự án Firebase.', code: 'CONFIG_MISSING' });
      return;
    }
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${firebaseProjectId}`,
      audience: firebaseProjectId,
    });

    const uid = String(payload.sub || payload.user_id || '');
    const email = String(payload.email || '');
    const emailVerified = Boolean(payload.email_verified);
    const name = String(payload.name || email.split('@')[0] || 'Học sinh');

    if (!uid) {
      res.status(401).json({ error: 'Token xác thực không hợp lệ.', code: 'UNAUTHENTICATED' });
      return;
    }

    req.user = {
      uid,
      email,
      name,
      emailVerified,
      isTeacher: emailVerified && email.toLowerCase() === BOOTSTRAP_TEACHER_EMAIL.toLowerCase(),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', code: 'INVALID_TOKEN' });
  }
}

function requireTeacher(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user?.isTeacher) {
    res.status(403).json({
      error: 'Chức năng này chỉ dành cho tài khoản giáo viên đã xác minh.',
      code: 'TEACHER_ONLY',
    });
    return;
  }
  next();
}

function handleError(res: Response, err: unknown): void {
  if (err instanceof ExamEngineError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  console.error('[API Error]', err instanceof Error ? err.message : err);
  res.status(500).json({ error: 'Đã có lỗi xảy ra trên máy chủ. Vui lòng thử lại.', code: 'INTERNAL_ERROR' });
}

// ---- Health ----
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// ---- Public / Student Safe Practice Questions ----
app.get('/api/practice-questions', (_req, res) => {
  res.json({ questions: engine.listPracticeQuestions() });
});

// ---- Open Exam Rooms (NO answer keys leaked) ----
app.get('/api/rooms', requireAuth, (_req: AuthedRequest, res) => {
  res.json({ rooms: engine.listRooms(), serverNowMs: Date.now() });
});

app.get('/api/rooms/lookup/:code', requireAuth, (req: AuthedRequest, res) => {
  const room = engine.findRoomByCodeOrId(String(req.params.code || ''));
  if (!room) {
    res.status(404).json({ error: 'Không tìm thấy phòng thi với mã này.', code: 'ROOM_NOT_FOUND' });
    return;
  }
  res.json({ room, serverNowMs: Date.now() });
});

// ---- Student Exam Lifecycle (Server-Authoritative Timing & Grading) ----
app.post('/api/exams/start', requireAuth, (req: AuthedRequest, res) => {
  try {
    const roomCodeOrId = String(req.body?.roomCodeOrId || req.body?.roomCode || '').trim();
    const studentName = String(req.body?.studentName || req.user?.name || 'Học sinh').trim().slice(0, 100);
    const className = String(req.body?.className || '').trim().slice(0, 40);
    if (!roomCodeOrId) {
      res.status(400).json({ error: 'Vui lòng nhập mã phòng thi.', code: 'MISSING_CODE' });
      return;
    }
    const result = engine.startOrResumeAttempt({
      roomCodeOrId,
      userId: req.user!.uid,
      studentName,
      className,
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/exams/autosave', requireAuth, (req: AuthedRequest, res) => {
  try {
    const attemptId = String(req.body?.attemptId || '');
    const answers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const flaggedIds = Array.isArray(req.body?.flaggedIds) ? req.body.flaggedIds.map(String) : [];
    const result = engine.autosaveAttempt({
      attemptId,
      userId: req.user!.uid,
      answers,
      flaggedIds,
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/exams/submit', requireAuth, (req: AuthedRequest, res) => {
  try {
    const attemptId = String(req.body?.attemptId || '');
    const answers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : undefined;
    const flaggedIds = Array.isArray(req.body?.flaggedIds) ? req.body.flaggedIds.map(String) : undefined;
    const isAutoSubmit = Boolean(req.body?.isAutoSubmit);
    const attempt = engine.submitAttempt({
      attemptId,
      userId: req.user!.uid,
      answers,
      flaggedIds,
      isAutoSubmit,
    });
    res.json({ attempt, serverNowMs: Date.now() });
  } catch (err) {
    handleError(res, err);
  }
});

app.get('/api/attempts/me', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json({ attempts: engine.listStudentAttempts(req.user!.uid) });
  } catch (err) {
    handleError(res, err);
  }
});

app.get('/api/attempts/:attemptId', requireAuth, (req: AuthedRequest, res) => {
  try {
    const attempt = engine.getAttemptForStudent(String(req.params.attemptId), req.user!.uid);
    res.json({ attempt, serverNowMs: Date.now() });
  } catch (err) {
    handleError(res, err);
  }
});

// ---- Teacher Protected Routes ----
app.get('/api/teacher/questions', requireAuth, requireTeacher, (_req, res) => {
  res.json({ questions: engine.listAllQuestions() });
});

app.post('/api/teacher/questions', requireAuth, requireTeacher, (req: AuthedRequest, res) => {
  try {
    const parsed = questionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu câu hỏi không hợp lệ.' });
      return;
    }
    const id = String(req.body?.id || `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`).replace(
      /[^a-zA-Z0-9_-]/g,
      '',
    );
    const saved = engine.upsertQuestion({
      id,
      ...parsed.data,
      stageId: typeof req.body?.stageId === 'number' ? req.body.stageId : undefined,
      createdBy: req.user!.uid,
    });
    res.json({ question: saved });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/teacher/questions/import', requireAuth, requireTeacher, (req: AuthedRequest, res) => {
  try {
    const items = Array.isArray(req.body?.questions) ? req.body.questions : [];
    const imported = [];
    for (const item of items.slice(0, 100)) {
      const parsed = questionSchema.safeParse(item);
      if (parsed.success) {
        const id = `imp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        imported.push(
          engine.upsertQuestion({
            id,
            ...parsed.data,
            createdBy: req.user!.uid,
          }),
        );
      }
    }
    res.json({ importedCount: imported.length, questions: imported });
  } catch (err) {
    handleError(res, err);
  }
});

app.delete('/api/teacher/questions/:id', requireAuth, requireTeacher, (req, res) => {
  engine.deleteQuestion(String(req.params.id));
  res.json({ ok: true });
});

app.get('/api/teacher/exams', requireAuth, requireTeacher, (_req, res) => {
  res.json({ exams: engine.listExams() });
});

app.post('/api/teacher/exams', requireAuth, requireTeacher, (req: AuthedRequest, res) => {
  try {
    const parsed = examSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu đề thi không hợp lệ.' });
      return;
    }
    const id = String(req.body?.id || `exam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`).replace(
      /[^a-zA-Z0-9_-]/g,
      '',
    );
    const saved = engine.upsertExam({
      id,
      ...parsed.data,
      teacherId: req.user!.uid,
    });
    res.json({ exam: saved });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/teacher/exams/:id/duplicate', requireAuth, requireTeacher, (req: AuthedRequest, res) => {
  try {
    const copy = engine.duplicateExam(String(req.params.id), req.user!.uid);
    res.json({ exam: copy });
  } catch (err) {
    handleError(res, err);
  }
});

app.delete('/api/teacher/exams/:id', requireAuth, requireTeacher, (req, res) => {
  engine.deleteExam(String(req.params.id));
  res.json({ ok: true });
});

app.post('/api/teacher/rooms', requireAuth, requireTeacher, (req: AuthedRequest, res) => {
  try {
    const parsed = roomSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Cấu hình phòng thi không hợp lệ.' });
      return;
    }
    const room = engine.createRoom({
      ...parsed.data,
      teacherId: req.user!.uid,
    });
    res.json({ room });
  } catch (err) {
    handleError(res, err);
  }
});

app.patch('/api/teacher/rooms/:roomId/status', requireAuth, requireTeacher, (req, res) => {
  try {
    const status = req.body?.status === 'closed' ? 'closed' : 'open';
    const room = engine.setRoomStatus(String(req.params.roomId), status);
    res.json({ room });
  } catch (err) {
    handleError(res, err);
  }
});

app.get('/api/teacher/rooms/:roomId/monitor', requireAuth, requireTeacher, (req, res) => {
  try {
    const data = engine.getRoomMonitor(String(req.params.roomId));
    res.json(data);
  } catch (err) {
    handleError(res, err);
  }
});

// ---- Serve Vite Dev Middleware or Static Production Build ----
async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';
  const PORT = Number(process.env.PORT || 3000);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BitXanh 12 server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
