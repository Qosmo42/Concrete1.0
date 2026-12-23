// ============================================================
// Umoni — Motor de Voz Neural 100% Local e Offline (Piper TTS)
// Baixa automaticamente o binário piper.exe (21 MB) e os modelos
// de voz em Português BR na pasta models/voices/ na primeira vez.
// Zero dependência de internet ou WebSocket após o download!
// ============================================================
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { net } = require('electron');
const localLLM = require('./local-llm');

const PIPER_ZIP_URL = 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip';

const LOCAL_VOICES = {
  'local-dii': {
    label: 'Local Offline — Dii (Feminina BR)',
    gender: 'female',
    onnx: 'dii_pt-BR.onnx',
    json: 'dii_pt-BR.onnx.json',
    onnxUrl: 'https://huggingface.co/OpenVoiceOS/pipertts_pt-BR_dii/resolve/main/dii_pt-BR.onnx',
    jsonUrl: 'https://huggingface.co/OpenVoiceOS/pipertts_pt-BR_dii/resolve/main/dii_pt-BR.onnx.json'
  },
  'local-miro': {
    label: 'Local Offline — Miro (Masculina BR)',
    gender: 'male',
    onnx: 'miro_pt-BR.onnx',
    json: 'miro_pt-BR.onnx.json',
    onnxUrl: 'https://huggingface.co/OpenVoiceOS/pipertts_pt-BR_miro/resolve/main/miro_pt-BR.onnx',
    jsonUrl: 'https://huggingface.co/OpenVoiceOS/pipertts_pt-BR_miro/resolve/main/miro_pt-BR.onnx.json'
  },
  'local-faber': {
    label: 'Local Offline — Faber (Masculina BR)',
    gender: 'male',
    onnx: 'pt_BR-faber-medium.onnx',
    json: 'pt_BR-faber-medium.onnx.json',
    onnxUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx',
    jsonUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx.json'
  }
};

function getVoicesDir(app) {
  return path.join(localLLM.resolveModelsDir(app), 'voices');
}

async function downloadFile(url, destPath, label, onProgress) {
  const doFetch = (net && typeof net.fetch === 'function') ? net.fetch.bind(net) : fetch;
  const partPath = destPath + '.part';
  const res = await doFetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'Umoni-Desktop/1.0' }
  });
  if (!res.ok) throw new Error(`Falha ao baixar ${label}: HTTP ${res.status}`);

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
        if (pct !== lastPct && (pct % 10 === 0 || pct === 100)) {
          lastPct = pct;
          onProgress(`Baixando ${label}: ${pct}%`);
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

async function ensurePiperBinary(app, onProgress) {
  const voicesDir = getVoicesDir(app);
  fs.mkdirSync(voicesDir, { recursive: true });
  const piperExe = path.join(voicesDir, 'piper', 'piper.exe');
  if (fs.existsSync(piperExe)) return piperExe;

  const zipPath = path.join(voicesDir, 'piper_windows_amd64.zip');
  if (onProgress) onProgress('Baixando motor de voz local Piper (21 MB)…');
  await downloadFile(PIPER_ZIP_URL, zipPath, 'Piper TTS', onProgress);

  if (onProgress) onProgress('Extraindo motor de voz local…');
  await new Promise((resolve, reject) => {
    const cmd = `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${voicesDir.replace(/'/g, "''")}' -Force`;
    const proc = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', cmd], { windowsHide: true });
    let err = '';
    proc.stderr.on('data', (d) => { err += d.toString(); });
    proc.on('error', reject);
    proc.on('exit', (code) => {
      if (code === 0 && fs.existsSync(piperExe)) resolve();
      else reject(new Error(err.trim() || `Falha ao extrair Piper (código ${code})`));
    });
  });

  try { if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath); } catch {}
  return piperExe;
}

async function ensureVoiceModel(app, voiceId, onProgress) {
  const spec = LOCAL_VOICES[voiceId] || LOCAL_VOICES['local-dii'];
  const voicesDir = getVoicesDir(app);
  fs.mkdirSync(voicesDir, { recursive: true });

  const onnxPath = path.join(voicesDir, spec.onnx);
  const jsonPath = path.join(voicesDir, spec.json);

  if (!fs.existsSync(onnxPath)) {
    if (onProgress) onProgress(`Baixando voz local ${spec.label}…`);
    await downloadFile(spec.onnxUrl, onnxPath, spec.label, onProgress);
  }
  if (!fs.existsSync(jsonPath)) {
    await downloadFile(spec.jsonUrl, jsonPath, `${spec.label} (config)`, null);
  }
  return onnxPath;
}

async function synthesizeLocalPiper(app, text, voiceId, onProgress) {
  const piperExe = await ensurePiperBinary(app, onProgress);
  const onnxPath = await ensureVoiceModel(app, voiceId, onProgress);
  const tmpWav = path.join(os.tmpdir(), `umoni-piper-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.wav`);

  try {
    await new Promise((resolve, reject) => {
      const proc = spawn(piperExe, ['--model', onnxPath, '--output_file', tmpWav], {
        cwd: path.dirname(piperExe),
        windowsHide: true
      });
      let err = '';
      proc.stderr.on('data', (d) => { err += d.toString(); });
      proc.on('error', reject);
      proc.on('exit', (code) => {
        if (code === 0 && fs.existsSync(tmpWav)) resolve();
        else reject(new Error(err.trim() || `Piper saiu com código ${code}`));
      });
      proc.stdin.write(String(text || '').trim() + '\n', 'utf8');
      proc.stdin.end();
    });
    return fs.readFileSync(tmpWav);
  } finally {
    try { if (fs.existsSync(tmpWav)) fs.unlinkSync(tmpWav); } catch {}
  }
}

module.exports = {
  LOCAL_VOICES,
  synthesizeLocalPiper
};
