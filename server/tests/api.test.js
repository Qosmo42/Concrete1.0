const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test_jwt_secret_for_devtrack_suite_12345';
process.env.NODE_ENV = 'test';

const app = require('../app');
const User = require('../models/User');
const Project = require('../models/Project');
const Task = require('../models/Task');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Project.deleteMany({}),
    Task.deleteMany({}),
  ]);
});

afterAll(async () => {
  await mongoose.connection.close();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

const registerUser = async (overrides = {}) => {
  const payload = {
    name: overrides.name || 'Alice Developer',
    email: overrides.email || 'alice@devtrack.test',
    password: overrides.password || 'password123',
  };
  const res = await request(app).post('/api/auth/register').send(payload);
  return { res, payload };
};

describe('DevTrack API Integration Tests', () => {
  describe('Health Check', () => {
    it('GET /api/health returns 200 ok', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.status).toBe('ok');
    });
  });

  describe('Authentication', () => {
    it('registers a new user and hashes password', async () => {
      const { res } = await registerUser();
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.token).toBeDefined();
      expect(res.body.user.email).toBe('alice@devtrack.test');
      expect(res.body.user.password).toBeUndefined();

      const stored = await User.findOne({ email: 'alice@devtrack.test' }).select('+password');
      expect(stored.password).not.toBe('password123');
    });

    it('rejects duplicate email registration with 409', async () => {
      await registerUser();
      const { res } = await registerUser();
      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
    });

    it('logs in with valid credentials and rejects wrong password', async () => {
      await registerUser();

      const okRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@devtrack.test', password: 'password123' });
      expect(okRes.status).toBe(200);
      expect(okRes.body.token).toBeDefined();

      const badRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@devtrack.test', password: 'wrongpassword' });
      expect(badRes.status).toBe(401);
      expect(badRes.body.success).toBe(false);
    });

    it('blocks protected routes without token and returns user with valid token', async () => {
      const unauth = await request(app).get('/api/auth/me');
      expect(unauth.status).toBe(401);

      const { res: reg } = await registerUser();
      const auth = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${reg.body.token}`);
      expect(auth.status).toBe(200);
      expect(auth.body.user.email).toBe('alice@devtrack.test');
    });
  });

  describe('Projects CRUD & Ownership', () => {
    it('creates, reads, updates, filters, and deletes a project', async () => {
      const { res: reg } = await registerUser();
      const token = reg.body.token;

      const createRes = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'API Gateway',
          description: 'Node.js gateway service',
          startDate: '2026-12-01',
          deadline: '2026-12-30',
          status: 'Active',
          priority: 'High',
        });

      expect(createRes.status).toBe(201);
      const projectId = createRes.body.project._id;

      const listRes = await request(app)
        .get('/api/projects?status=Active')
        .set('Authorization', `Bearer ${token}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.projects).toHaveLength(1);

      const updateRes = await request(app)
        .put(`/api/projects/${projectId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'Completed' });
      expect(updateRes.status).toBe(200);
      expect(updateRes.body.project.status).toBe('Completed');

      const invalidIdRes = await request(app)
        .get('/api/projects/not-a-valid-id')
        .set('Authorization', `Bearer ${token}`);
      expect(invalidIdRes.status).toBe(400);

      const deleteRes = await request(app)
        .delete(`/api/projects/${projectId}`)
        .set('Authorization', `Bearer ${token}`);
      expect(deleteRes.status).toBe(200);
    });

    it('rejects project when deadline is earlier than start date', async () => {
      const { res: reg } = await registerUser();
      const res = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${reg.body.token}`)
        .send({
          name: 'Invalid Dates',
          startDate: '2026-12-20',
          deadline: '2026-12-01',
        });
      expect(res.status).toBe(400);
    });

    it('prevents one user from accessing another user’s project', async () => {
      const { res: userA } = await registerUser({ email: 'a@test.com' });
      const { res: userB } = await registerUser({ email: 'b@test.com', name: 'Bob' });

      const projectRes = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${userA.body.token}`)
        .send({
          name: 'Private Project',
          startDate: '2026-12-01',
          deadline: '2026-12-31',
        });

      const projectId = projectRes.body.project._id;

      const accessAttempt = await request(app)
        .get(`/api/projects/${projectId}`)
        .set('Authorization', `Bearer ${userB.body.token}`);
      expect(accessAttempt.status).toBe(404);
    });
  });

  describe('Tasks CRUD, Filtering & Dashboard Stats', () => {
    it('creates tasks, filters them, computes dashboard stats accurately, and cascades delete', async () => {
      const { res: reg } = await registerUser();
      const token = reg.body.token;

      const projectRes = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'DevTrack Core',
          startDate: '2026-11-01',
          deadline: '2027-01-31',
          status: 'Active',
          priority: 'High',
        });
      const projectId = projectRes.body.project._id;

      const yesterday = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
      const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Setup MongoDB Indexes',
          priority: 'Critical',
          status: 'Completed',
          dueDate: yesterday,
          projectId,
        });

      await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Build Auth Middleware',
          priority: 'High',
          status: 'In Progress',
          dueDate: yesterday,
          projectId,
        });

      await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Write README docs',
          priority: 'Medium',
          status: 'To Do',
          dueDate: nextWeek,
          projectId,
        });

      const searchRes = await request(app)
        .get('/api/tasks?search=middleware&status=In%20Progress')
        .set('Authorization', `Bearer ${token}`);
      expect(searchRes.status).toBe(200);
      expect(searchRes.body.tasks).toHaveLength(1);
      expect(searchRes.body.tasks[0].title).toBe('Build Auth Middleware');

      const statsRes = await request(app)
        .get('/api/dashboard/stats')
        .set('Authorization', `Bearer ${token}`);
      expect(statsRes.status).toBe(200);
      expect(statsRes.body.stats).toEqual({
        totalProjects: 1,
        totalTasks: 3,
        completedTasks: 1,
        pendingTasks: 1,
        inProgressTasks: 1,
        overdueTasks: 1,
        completionPercentage: 33,
      });

      const deleteProjectRes = await request(app)
        .delete(`/api/projects/${projectId}`)
        .set('Authorization', `Bearer ${token}`);
      expect(deleteProjectRes.status).toBe(200);
      expect(deleteProjectRes.body.deletedTasksCount).toBe(3);

      const remainingTasks = await Task.countDocuments({});
      expect(remainingTasks).toBe(0);
    });
  });

  describe('User Profile & Password Change', () => {
    it('updates profile and changes password securely', async () => {
      const { res: reg } = await registerUser();
      const token = reg.body.token;

      const updateRes = await request(app)
        .put('/api/users/profile')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Alice Updated',
          roleTitle: 'Senior MERN Engineer',
          bio: 'Building clean APIs',
        });
      expect(updateRes.status).toBe(200);
      expect(updateRes.body.user.name).toBe('Alice Updated');

      const wrongPwdRes = await request(app)
        .put('/api/users/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({
          currentPassword: 'incorrect',
          newPassword: 'newPassword456',
        });
      expect(wrongPwdRes.status).toBe(400);

      const changePwdRes = await request(app)
        .put('/api/users/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({
          currentPassword: 'password123',
          newPassword: 'newPassword456',
        });
      expect(changePwdRes.status).toBe(200);

      const loginNewRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@devtrack.test', password: 'newPassword456' });
      expect(loginNewRes.status).toBe(200);
      expect(loginNewRes.body.token).toBeDefined();
    });
  });
});
