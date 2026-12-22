import { io } from 'socket.io-client';

const [email, password, projectId] = process.argv.slice(2);
if (!email || !password || !projectId) {
  console.log('Usage: npx tsx scripts/watch.ts <email> <password> <projectId>');
  process.exit(1);
}

const BASE = 'http://localhost:5000';

async function main() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`Login failed (${res.status})`);

  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');

  const socket = io(BASE, { extraHeaders: { cookie } });

  socket.on('connect', () => {
    console.log('Connected:', socket.id);
    socket.emit('project:join', projectId, (r: any) => console.log('Join result:', r));
  });

  socket.on('connect_error', (err) => console.log('Connect error:', err.message));

  socket.onAny((event, payload) => {
    console.log(`\n[${event}]`, JSON.stringify(payload, null, 2));
  });
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});