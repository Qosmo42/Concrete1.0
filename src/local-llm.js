// ============================================================
// Umoni — Gerenciador do Llamafile local integrado (Qwen 2.5 1.5B)
// Baixa automaticamente o motor llamafile.exe + modelo GGUF leve
// na pasta models/ do aplicativo e gerencia o servidor local
// OpenAI-compatível em http://127.0.0.1:8089/v1.
// ============================================================
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { pipeline } = require('stream/promises');
const { Readable } = require('stream');

const LOCAL_LLM_PORT = 8089;
const LOCAL_LLM_URL = `http://127.0.0.1:${LOCAL_LLM_PORT}/v1`;
const LOCAL_MODEL_NAME = 'qwen2.5-1.5b-instruct';

const LLAMAFILE_URL = 'https://github.com/mozilla-ai/llamafile/releases/download/0.10.7/llamafile-0.10.7';
const GGUF_URL = 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf';

const LLAMAFILE_BIN = 'llamafile.exe';
const GGUF_FILE = 'qwen2.5-1.5b-instruct-q4_k_m.gguf';

let serverProc = null;
let startPromise = null;

function resolveModelsDir(app) {
  if (!app || !app.isPackaged) {
    return path.join(__dirname, '..', 'models');
  }
  const besideExe = path.join(path.dirname(process.execPath), 'models');
  try {
    fs.mkdirSync(besideExe, { recursive: true });
    const probe = path.join(besideExe, '.write-test');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return besideExe;
  } catch {
    return path.join(app.getPath('userData'), 'models');
  }
}

async function downloadFile(url, destPath, label, onProgress) {
  const partPath = destPath + '.part';
  const res = await fetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'Umoni-Desktop/1.0' }
  });
  if (!res.ok) {
    throw new Error(`Falha ao baixar ${label}: HTTP ${res.status}`);
  }

  const total = Number(res.headers.get('content-length') || 0);
  let downloaded = 0;
  let lastPct = -1;

  const reader = res.body.getReader();
  const out = fs.createWriteStream(partPath);

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      out.write(Buffer.from(value));
      downloaded += value.byteLength;
      if (total > 0 && onProgress) {
        const pct = Math.min(100, Math.floor((downloaded / total) * 100));
        if (pct !== lastPct && (pct % 2 === 0 || pct === 100)) {
          lastPct = pct;
          const mb = (downloaded / (1024 * 1024)).toFixed(0);
          const totalMb = (total / (1024 * 1024)).toFixed(0);
          onProgress(`Baixando ${label}: ${pct}% (${mb}/${totalMb} MB)`);
        }
      }
    }
    await new Promise((resolve, reject) => {
      out.end(() => resolve());
      out.on('error', reject);
    });
    fs.renameSync(partPath, destPath);
  } catch (e) {
    out.destroy();
    try { if (fs.existsSync(partPath)) fs.unlinkSync(partPath); } catch {}
    throw e;
  }
}

async function isServerHealthy() {
  try {
    const r = await fetch(`http://127.0.0.1:${LOCAL_LLM_PORT}/v1/models`, {
      signal: AbortSignal.timeout(1500)
    });
    return r.ok;
  } catch {
    return false;
  }
}

async function waitForServer(timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isServerHealthy()) return true;
    if (serverProc && serverProc.exitCode !== null) {
      throw new Error(`Llamafile encerrou inesperadamente (código ${serverProc.exitCode}).`);
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  throw new Error('Tempo esgotado aguardando o servidor Llamafile iniciar.');
}

/**
 * Garante que o motor llamafile.exe e o modelo Qwen 2.5 1.5B existam
 * localmente (baixando se necessário) e inicia o servidor na porta 8089.
 */
async function ensureLocalLLM(app, onProgress) {
  if (await isServerHealthy()) {
    return { url: LOCAL_LLM_URL, model: LOCAL_MODEL_NAME };
  }
  if (startPromise) return startPromise;

  startPromise = (async () => {
    const modelsDir = resolveModelsDir(app);
    fs.mkdirSync(modelsDir, { recursive: true });

    const binPath = path.join(modelsDir, LLAMAFILE_BIN);
    const ggufPath = path.join(modelsDir, GGUF_FILE);

    if (!fs.existsSync(binPath)) {
      if (onProgress) onProgress('Baixando motor local Llamafile (primeira vez)…');
      await downloadFile(LLAMAFILE_URL, binPath, 'Llamafile', onProgress);
    }

    if (!fs.existsSync(ggufPath)) {
      if (onProgress) onProgress('Baixando modelo Qwen 2.5 1.5B (primeira vez)…');
      await downloadFile(GGUF_URL, ggufPath, 'Qwen 2.5 1.5B', onProgress);
    }

    if (onProgress) onProgress('Iniciando IA local (Qwen 2.5 1.5B)…');
    console.log(`[Llamafile] Iniciando ${binPath} com ${ggufPath} na porta ${LOCAL_LLM_PORT}`);

    serverProc = spawn(
      binPath,
      [
        '-m', ggufPath,
        '--server',
        '--host', '127.0.0.1',
        '--port', String(LOCAL_LLM_PORT),
        '-c', '4096'
      ],
      {
        cwd: modelsDir,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
      }
    );

    serverProc.stderr.on('data', (d) => {
      const msg = d.toString().trim();
      if (msg && /error|fail|listening/i.test(msg)) {
        console.log('[Llamafile]', msg.slice(0, 200));
      }
    });

    serverProc.on('exit', () => {
      serverProc = null;
      startPromise = null;
    });

    await waitForServer(60000);
    console.log(`[Llamafile] Pronto em ${LOCAL_LLM_URL}`);
    if (onProgress) onProgress('IA local pronta!');
    startPromise = null;
    return { url: LOCAL_LLM_URL, model: LOCAL_MODEL_NAME };
  })().catch((err) => {
    startPromise = null;
    throw err;
  });

  return startPromise;
}

function stopLocalLLM() {
  if (serverProc && !serverProc.killed) {
    try { serverProc.kill(); } catch {}
    serverProc = null;
    startPromise = null;
  }
}

module.exports = {
  LOCAL_LLM_PORT,
  LOCAL_LLM_URL,
  LOCAL_MODEL_NAME,
  resolveModelsDir,
  ensureLocalLLM,
  stopLocalLLM
};
