import mongoose from 'mongoose';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import net from 'net';
import { fileURLToPath } from 'url';
import { env } from './env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let mongodProcess = null;

function checkPortOpen(host, port, timeoutMs = 800) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

function findMongodBinary() {
  const candidates = [
    'D:\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\7.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\6.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\5.0\\bin\\mongod.exe',
    'mongod',
  ];
  for (const candidate of candidates) {
    if (candidate === 'mongod' || fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function startLocalMongodIfNeeded() {
  const isListening = await checkPortOpen('127.0.0.1', 27017);
  if (isListening) return false;

  const mongodBin = findMongodBinary();
  if (!mongodBin) {
    throw new Error(
      'MongoDB is not running on 127.0.0.1:27017 and mongod binary could not be located.'
    );
  }

  const dataDir = path.resolve(__dirname, '../../.mongodb-data');
  const logFile = path.join(dataDir, 'mongod.log');
  fs.mkdirSync(dataDir, { recursive: true });

  console.log(`[DB] Starting local mongod (${mongodBin}) with dbPath ${dataDir}`);
  mongodProcess = spawn(
    mongodBin,
    [
      '--dbpath',
      dataDir,
      '--port',
      '27017',
      '--bind_ip',
      '127.0.0.1',
      '--logpath',
      logFile,
      '--logappend',
    ],
    { stdio: 'ignore', windowsHide: true }
  );

  let earlyExitCode = null;
  mongodProcess.on('exit', (code) => {
    earlyExitCode = code;
  });
  mongodProcess.on('error', (err) => {
    console.error('[DB] Failed to spawn mongod:', err.message);
  });

  // Wait up to 30s for port 27017 to become reachable
  for (let i = 0; i < 75; i++) {
    if (earlyExitCode !== null) {
      let tail = '';
      if (fs.existsSync(logFile)) {
        const lines = fs.readFileSync(logFile, 'utf8').trim().split('\n');
        tail = lines.slice(-10).join('\n');
      }
      throw new Error(`local mongod exited with code ${earlyExitCode}.\n${tail}`);
    }
    if (await checkPortOpen('127.0.0.1', 27017, 400)) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  throw new Error('Timed out waiting for local mongod to bind port 27017');
}

export async function connectDB() {
  if (env.autoLocalMongod && env.mongodbUri.includes('127.0.0.1:27017')) {
    await startLocalMongodIfNeeded();
  }

  await mongoose.connect(env.mongodbUri, {
    serverSelectionTimeoutMS: 8000,
  });

  console.log(`[DB] Connected to MongoDB at ${env.mongodbUri}`);
}

export async function disconnectDB() {
  await mongoose.disconnect();
  if (mongodProcess && !mongodProcess.killed) {
    mongodProcess.kill();
    mongodProcess = null;
  }
}
