import request from 'supertest';
import { initDbAndSeed } from '../src/db/index.js';
import { createApp } from '../src/app.js';

/** 每个测试文件使用独立的内存数据库与 app 实例 */
export function setup() {
  const db = initDbAndSeed(':memory:');
  const app = createApp(db, { clientDist: null, corsOrigins: ['https://finflow.example.com'] });
  return { db, app, api: request(app) };
}

export async function register(api, username, password = 'pass123456') {
  const res = await api.post('/api/auth/register').send({ username, password });
  return { token: res.body.token, user: res.body.user, res };
}

export const auth = (token) => ({ Authorization: `Bearer ${token}` });
