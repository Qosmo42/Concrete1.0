// /api/events: Server-Sent Events stream of inbox changes for the logged-in agent.
import { Router } from 'express';
import { subscribe } from '../../events.js';

const HEARTBEAT_MS = 25_000; // keeps proxies from closing an idle connection

function stream(req, res) {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // nginx: do not buffer the stream
  });
  res.flushHeaders();
  res.write('retry: 3000\n\n'); // browser reconnects after 3 s if the stream drops

  const unsubscribe = subscribe((event) => res.write(`data: ${JSON.stringify(event)}\n\n`));
  const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
}

export function eventRoutes() {
  const router = Router();
  router.get('/', stream);
  return router;
}
