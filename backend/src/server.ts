import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';

import authRoutes from './routes/auth';
import userRoutes from './routes/users';
import courseRoutes from './routes/courses';
import materialRoutes from './routes/materials';
import questionRoutes from './routes/questions';
import assessmentRoutes from './routes/assessments';
import evaluationRoutes from './routes/evaluations';
import analyticsRoutes from './routes/analytics';
import menuRoutes from './routes/menus';

const app = express();
const PORT = Number(process.env.PORT) || 4000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'LMS Centralized Backend', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/materials', materialRoutes);
app.use('/api/questions', questionRoutes);
app.use('/api/assessments', assessmentRoutes);
app.use('/api/evaluations', evaluationRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/menus', menuRoutes);

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled error:', err.message);
  res.status(400).json({ error: err.message || 'Bad request' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`LMS Centralized Backend running on http://localhost:${PORT}`);
  });
}

export default app;
