const { createDb } = require('./db');
const { createApp } = require('./app');

function parseIntEnv(raw, name, min, max, defaultValue) {
  if (raw === undefined) return defaultValue;
  if (!/^-?\d+$/.test(raw.trim())) {
    throw new Error(`Invalid ${name}="${raw}": must be an integer between ${min} and ${max}`);
  }
  const val = Number(raw.trim());
  if (!Number.isSafeInteger(val) || val < min || val > max) {
    throw new Error(`Invalid ${name}="${raw}": must be between ${min} and ${max}`);
  }
  return val;
}

function parseBoolEnv(raw, name, defaultValue) {
  if (raw === undefined) return defaultValue;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  throw new Error(`Invalid ${name}="${raw}": must be "true" or "false"`);
}

function parseConfig(env = process.env) {
  const port = parseIntEnv(env.PORT, 'PORT', 1, 65535, 3000);
  const openHour = parseIntEnv(env.OPEN_HOUR, 'OPEN_HOUR', 0, 23, 9);
  const closeHour = parseIntEnv(env.CLOSE_HOUR, 'CLOSE_HOUR', 1, 24, 18);
  if (openHour >= closeHour) {
    throw new Error(`Invalid hours: OPEN_HOUR (${openHour}) must be less than CLOSE_HOUR (${closeHour})`);
  }
  const allowPast = parseBoolEnv(env.ALLOW_PAST, 'ALLOW_PAST', false);
  const dbFile = env.DB_FILE === undefined ? 'bookings.db' : env.DB_FILE.trim();
  if (!dbFile) {
    throw new Error('Invalid DB_FILE: must be a non-empty file path');
  }
  return { port, openHour, closeHour, allowPast, dbFile };
}

async function startServer(options = {}) {
  const cfg = parseConfig(options.env ?? process.env);
  const port = options.port ?? cfg.port;
  const dbFile = options.dbFile ?? cfg.dbFile;
  const openHour = options.openHour ?? cfg.openHour;
  const closeHour = options.closeHour ?? cfg.closeHour;
  const allowPast = options.allowPast ?? cfg.allowPast;
  const registerSignals = options.registerSignals ?? true;

  const db = createDb(dbFile);
  const app = createApp(db, { openHour, closeHour, allowPast });

  const server = await new Promise((resolve, reject) => {
    const srv = app.listen(port, () => resolve(srv));
    srv.on('error', (err) => {
      if (db.open) db.close();
      reject(err);
    });
  });

  let shuttingDown = null;
  let draining = false;
  const activeResponses = new Set();
  server.on('request', (_req, res) => {
    activeResponses.add(res);
    const done = () => {
      activeResponses.delete(res);
      if (draining && typeof server.closeIdleConnections === 'function') {
        setImmediate(() => server.closeIdleConnections());
      }
    };
    res.once('finish', done);
    res.once('close', done);
  });

  const shutdownTimeoutMs = options.shutdownTimeoutMs ?? 5000;
  const shutdown = (signal) => {
    if (shuttingDown) return shuttingDown;
    draining = true;
    for (const res of activeResponses) {
      if (!res.headersSent) res.setHeader('Connection', 'close');
    }
    shuttingDown = new Promise((resolve) => {
      const forceTimer = setTimeout(() => {
        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections();
        }
      }, shutdownTimeoutMs);
      forceTimer.unref();

      server.close(() => {
        clearTimeout(forceTimer);
        if (db.open) db.close();
        resolve(signal);
      });
      if (typeof server.closeIdleConnections === 'function') {
        server.closeIdleConnections();
      }
    });
    return shuttingDown;
  };

  if (registerSignals) {
    const onSignal = (sig) => {
      shutdown(sig).then(() => process.exit(0));
    };
    process.once('SIGTERM', onSignal);
    process.once('SIGINT', onSignal);
  }

  return { app, db, server, shutdown, config: { port, openHour, closeHour, allowPast, dbFile } };
}

if (require.main === module) {
  startServer()
    .then(({ server }) => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : addr;
      console.log(`Room booking API listening on http://localhost:${port}`);
    })
    .catch((err) => {
      console.error(`Failed to start server: ${err.message}`);
      process.exit(1);
    });
}

module.exports = { parseConfig, startServer };
