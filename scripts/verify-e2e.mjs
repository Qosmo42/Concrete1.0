import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;

const server = spawn('node', ['backend/server.js'], {
  env: { ...process.env, SADAKSAATHI_API_PORT: String(PORT) },
  stdio: 'pipe',
});

async function waitReady() {
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('API did not start in time');
}

async function req(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

try {
  await waitReady();
  console.log('1. /health OK');

  // Register a fresh citizen
  const email = `test_${Date.now()}@sadaksaathi.in`;
  const reg = await req('/api/auth/register', {
    method: 'POST',
    body: { email, password: 'Password123', full_name: 'Test Citizen', ward: 'Madhapur' },
  });
  assert.equal(reg.status, 201);
  assert.ok(reg.data.token);
  const citizenToken = reg.data.token;
  console.log('2. Citizen register + JWT OK');

  // Role guard check: citizen cannot list all users or verify a complaint
  const forbiddenUsers = await req('/api/users', { token: citizenToken });
  assert.equal(forbiddenUsers.status, 403);
  console.log('3. Role guard blocks citizen from admin/users (403) OK');

  // AI analyze fallback check
  const aiRes = await req('/api/ai/analyze', {
    method: 'POST',
    token: citizenToken,
    body: { category: 'Pothole', severity: 'High', lat: 17.4486, lng: 78.3908 },
  });
  assert.equal(aiRes.status, 200);
  assert.ok(aiRes.data.confidence > 0);
  assert.ok(aiRes.data.source);
  console.log(`4. AI analyze OK (source: ${aiRes.data.source}, conf: ${aiRes.data.confidence}%)`);

  // File complaint
  const cmp1 = await req('/api/complaints', {
    method: 'POST',
    token: citizenToken,
    body: {
      title: 'Test Pothole at Cyber Towers',
      description: 'Deep pothole near Madhapur Metro',
      category: 'Pothole',
      severity: 'High',
      lat: 17.4486,
      lng: 78.3908,
      media_urls: ['/uploads/test.jpg'],
      ai_confidence: 85,
      ai_severity_score: 7.5,
    },
  });
  assert.equal(cmp1.status, 201);
  assert.equal(cmp1.data.zone, 'Serilingampally');
  assert.ok(cmp1.data.authority_chain.length >= 2);
  console.log(`5. Complaint created + routed to ${cmp1.data.authority} OK`);

  // Check XP (+50 file + +30 AI verified = 80)
  const meAfterFile = await req('/api/auth/me', { token: citizenToken });
  assert.equal(meAfterFile.data.xp, 80);
  console.log('6. XP awarded (+50 + +30 = 80 XP) OK');

  // Duplicate detection within 50m
  const cmpDup = await req('/api/complaints', {
    method: 'POST',
    token: citizenToken,
    body: {
      title: 'Duplicate Pothole at Cyber Towers',
      description: 'Same spot',
      category: 'Pothole',
      severity: 'High',
      lat: 17.4487,
      lng: 78.3908,
      media_urls: ['/uploads/test2.jpg'],
    },
  });
  assert.equal(cmpDup.status, 201);
  assert.equal(cmpDup.data.is_duplicate, true);
  console.log('7. Duplicate detection within 50m flagged OK');

  // Junior Officer verifies
  const juniorLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'junior@sadaksaathi.in', password: 'Sadak@2026' },
  });
  assert.equal(juniorLogin.status, 200);
  const verifyRes = await req(`/api/complaints/${cmp1.data.id}`, {
    method: 'PATCH',
    token: juniorLogin.data.token,
    body: { status: 'Under Review', notes: 'Verified by Junior Officer' },
  });
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.data.status, 'Under Review');

  const notifs = await req('/api/notifications', { token: citizenToken });
  assert.ok(notifs.data.length >= 1);
  const detail = await req(`/api/complaints/${cmp1.data.id}`);
  assert.ok(detail.data.timeline.length >= 2);
  console.log('8. Junior Officer verify -> notification + audit log OK');

  // Executive Engineer assigns contractor & resolves
  const engLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'engineer@sadaksaathi.in', password: 'Sadak@2026' },
  });
  const assignRes = await req(`/api/complaints/${cmp1.data.id}`, {
    method: 'PATCH',
    token: engLogin.data.token,
    body: { status: 'Assigned', contractor_id: 'con_01' },
  });
  assert.equal(assignRes.status, 200);
  assert.equal(assignRes.data.contractor_id, 'con_01');

  const resolveRes = await req(`/api/complaints/${cmp1.data.id}`, {
    method: 'PATCH',
    token: engLogin.data.token,
    body: { status: 'Resolved' },
  });
  assert.equal(resolveRes.status, 200);

  const meAfterResolve = await req('/api/auth/me', { token: citizenToken });
  assert.ok(meAfterResolve.data.xp >= 230); // 80 + 50 (dup) + 100 (resolved) + 30 (dup ai)
  console.log(`9. Contractor assigned & Resolved -> citizen XP now ${meAfterResolve.data.xp} OK`);

  // Forum post, vote, comment
  const frm = await req('/api/forums', {
    method: 'POST',
    token: citizenToken,
    body: { title: 'Test Governance Thread', content: 'Testing forum XP', topic: 'Safety' },
  });
  assert.equal(frm.status, 201);
  const vote = await req(`/api/forums/${frm.data.id}/vote`, {
    method: 'POST',
    token: citizenToken,
    body: { direction: 'up' },
  });
  assert.equal(vote.status, 200);
  const cmt = await req(`/api/forums/${frm.data.id}/comments`, {
    method: 'POST',
    token: citizenToken,
    body: { content: 'Test comment' },
  });
  assert.equal(cmt.status, 201);
  console.log('10. Forum post, vote, and comment OK');

  // Analytics drill-down
  const aAll = await req('/api/analytics?state=Telangana');
  const aDist = await req('/api/analytics?state=Telangana&district=Hyderabad');
  const aZone = await req('/api/analytics?state=Telangana&district=Hyderabad&zone=Khairatabad');
  const aWard = await req('/api/analytics?state=Telangana&district=Hyderabad&zone=Khairatabad&ward=Banjara%20Hills');
  assert.ok(aAll.data.totals.roads >= aDist.data.totals.roads);
  assert.ok(aDist.data.totals.roads >= aZone.data.totals.roads);
  assert.ok(aZone.data.totals.roads >= aWard.data.totals.roads);
  console.log(`11. Analytics drill-down OK (State roads: ${aAll.data.totals.roads} -> District: ${aDist.data.totals.roads} -> Zone: ${aZone.data.totals.roads} -> Ward: ${aWard.data.totals.roads})`);

  console.log('\nALL E2E CHECKS PASSED!');
} finally {
  server.kill();
}
