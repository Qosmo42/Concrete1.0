// ============================================================
// Agent Virtual Umoni — Main Process (Electron)
// Janela frameless, transparente, always-on-top, 400x300,
// posicionada no canto inferior direito da área de trabalho.
// Reconhecimento de voz via janela auxiliar + IPC.
// LLM local via freellmapi: http://127.0.0.1:31415/v1
// Suporte a provedores configuráveis (OpenAI compatível, freefall, etc.)
// ============================================================
const { app, BrowserWindow, screen, globalShortcut, ipcMain, session, shell, clipboard } = require('electron');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const localLLM = require('./local-llm');
const localTTS = require('./local-tts');
const desktopControl = require('./desktop-control');

// --- Carregar configurações do usuário ---
const CONFIG_PATH = path.join(
  app.isPackaged ? app.getPath('userData') : path.join(__dirname, '..'),
  'user-config.json'
);

let userConfig = {
  agentName: 'Umoni',        // nome personalizado do agente (usado na UI, prompt e wake word)
  llmProvider: 'llamafile',  // llamafile | freellmapi | bionic | openai | gemini | claude | deepseek | openai-compat
  apiKey: '',
  llmUrl: '',                // URL da API digitada pelo usuário (vazio = padrão do provedor)
  modelName: '',             // modelo (vazio = padrão do provedor)
  sttModel: 'auto',          // modelo de transcrição (auto = padrão do provedor)
  systemPrompt: '',          // instruções personalizadas do agente (vazio = padrão)
  ttsVoice: 'local-dii',     // local-dii | local-miro | local-faber | neural-thalita | ... | system
  robotVoice: true,          // efeito futurista/robotizado leve via Web Audio API
  desktopControl: true,      // permite controlar apps/tela do Windows via tool_use
  wakeWordEnabled: true,     // ativa escuta passiva por "Hey <Nome>" / "Ok <Nome>"
  startWithWindows: false    // inicia junto com o Windows (HKCU\...\Run)
};

let isFirstRun = !fs.existsSync(CONFIG_PATH);

try {
  if (fs.existsSync(CONFIG_PATH)) {
    userConfig = { ...userConfig, ...JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) };
  }
} catch (e) {
  console.warn('Não foi possível ler configurações, usando padrões:', e.message);
}

// Configura ou remove a inicialização automática com o Windows (HKCU\Software\Microsoft\Windows\CurrentVersion\Run)
function applyStartWithWindows(enabled) {
  if (process.platform !== 'win32') return;
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      path: process.execPath,
      args: app.isPackaged ? [] : [path.join(__dirname, '..')]
    });
  } catch (e) {
    console.warn('Não foi possível atualizar inicialização do Windows (HKCU):', e.message);
  }
}

// Salvar configurações (chamado ao salvar nas config)
function saveConfig() {
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(userConfig, null, 2));
  } catch (e) {
    console.error('Erro ao salvar config:', e);
  }
}

// --- Definições de provedores LLM ---
// style: 'openai' (chat/completions), 'anthropic' (messages) ou 'gemini' (generateContent)
// stt: tipo de transcrição de voz suportada ('openai', 'gemini' ou null)
const PROVIDERS = {
  llamafile: {
    name: 'Local Integrado (Qwen 2.5 1.5B)',
    urlBase: localLLM.LOCAL_LLM_URL,
    style: 'openai',
    defaultModel: localLLM.LOCAL_MODEL_NAME,
    stt: 'local-whisper',
    requiresKey: false,
    autonomous: false
  },
  freellmapi: {
    name: 'freellmapi local',
    urlBase: 'http://127.0.0.1:31415/v1',
    style: 'openai',
    defaultModel: 'default',
    stt: 'openai',
    sttModel: 'auto',
    autonomous: false
  },
  bionic: {
    name: 'Bionic local (Gemma 4)',
    urlBase: 'http://localhost:1235/v1',
    style: 'openai',
    defaultModel: 'google/gemma-4-e4b',
    stt: 'local-whisper',
    requiresKey: false,
    autonomous: true
  },
  openai: {
    name: 'ChatGPT (OpenAI)',
    urlBase: 'https://api.openai.com/v1',
    style: 'openai',
    defaultModel: 'gpt-4o-mini',
    stt: 'openai',
    sttModel: 'whisper-1',
    autonomous: true
  },
  gemini: {
    name: 'Gemini (Google)',
    urlBase: 'https://generativelanguage.googleapis.com/v1beta',
    style: 'gemini',
    defaultModel: 'gemini-2.0-flash',
    stt: 'gemini',
    autonomous: true
  },
  claude: {
    name: 'Claude (Anthropic)',
    urlBase: 'https://api.anthropic.com/v1',
    style: 'anthropic',
    defaultModel: 'claude-3-5-haiku-latest',
    stt: 'local-whisper',
    autonomous: true
  },
  deepseek: {
    name: 'DeepSeek',
    urlBase: 'https://api.deepseek.com/v1',
    style: 'openai',
    defaultModel: 'deepseek-chat',
    stt: 'local-whisper',
    autonomous: true
  },
  'openai-compat': {
    name: 'Outro (OpenAI compatível)',
    urlBase: '',
    style: 'openai',
    defaultModel: 'default',
    stt: 'openai',
    sttModel: 'whisper-1',
    autonomous: true
  }
};

function getAgentName() {
  const n = String(userConfig.agentName || '').trim().split(/\s+/)[0].replace(/[^\p{L}\p{N}-]/gu, '').slice(0, 20);
  return n || 'Umoni';
}

function getDefaultSystemPrompt(gender, name) {
  if (gender === 'male') {
    return `Você é o ${name}, um assistente virtual masculino de IA na área de trabalho do usuário. Você JÁ se apresentou ao iniciar, portanto NUNCA se apresente novamente nem diga "Olá, sou o ${name}". Vá direto ao ponto respondendo ao pedido do usuário em português brasileiro, de forma natural, amigável e concisa (1 a 3 frases curtas para conversa falada). Use concordância masculina quando falar de si (ex: "estou pronto", "obrigado", "posso ajudar"). NUNCA use emojis, emoticons, asteriscos, markdown ou listas com símbolos.`;
  }
  return `Você é a ${name}, uma assistente virtual feminina de IA na área de trabalho do usuário. Você JÁ se apresentou ao iniciar, portanto NUNCA se apresente novamente nem diga "Olá, sou a ${name}". Vá direto ao ponto respondendo ao pedido do usuário em português brasileiro, de forma natural, amigável e concisa (1 a 3 frases curtas para conversa falada). Use concordância feminina quando falar de si (ex: "estou pronta", "obrigada", "posso ajudá-lo"). NUNCA use emojis, emoticons, asteriscos, markdown ou listas com símbolos.`;
}

const MALE_VOICES = new Set([
  'local-miro',
  'local-faber',
  'neural-antonio',
  'neural-fabio',
  'neural-donato',
  'neural-julio',
  'neural-valerio',
  'system-male'
]);

function getVoiceGender(voiceId) {
  return MALE_VOICES.has(voiceId || userConfig.ttsVoice) ? 'male' : 'female';
}

function getActiveSystemPrompt() {
  const { provider } = getProviderConfig();
  const gender = getVoiceGender(userConfig.ttsVoice);
  const name = getAgentName();
  const custom = String(userConfig.systemPrompt || '').trim();
  const isAutonomousActive = Boolean(provider.autonomous) && userConfig.desktopControl !== false;
  const toolsRule = isAutonomousActive
    ? ' MODO AGENTE AUTÔNOMO ATIVO: você pode executar múltiplos passos seguidos no Windows usando ferramentas para manipular ARQUIVOS (list_files, read_file_text, write_file_text, manage_file), JANELAS/INTERFACE (open_app, list_windows, focus_window, get_ui_elements, click_element, type_text, press_keys, scroll_screen, click_at, volume_control, capture_screen) e NAVEGADOR/WEB (open_url, search_web). Planeje e execute as ações necessárias passo a passo até concluir o pedido do usuário, e depois confirme de forma curta e clara o que foi feito.'
    : '';
  if (custom) {
    const genderRule = gender === 'male'
      ? `Seu nome é ${name}. Você é masculino (use "pronto", "obrigado") e JÁ se apresentou ao iniciar; não repita seu nome nem se apresente de novo. `
      : `Seu nome é ${name}. Você é feminino (use "pronta", "obrigada") e JÁ se apresentou ao iniciar; não repita seu nome nem se apresente de novo. `;
    return genderRule + custom + toolsRule;
  }
  return getDefaultSystemPrompt(gender, name) + toolsRule;
}

// Remove emojis e formatação markdown para não atrapalhar a leitura por voz (TTS)
function sanitizeSpokenReply(text) {
  return String(text || '')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
    .replace(/[*_`#>~]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Resolve provedor + URL + modelo + chave a partir da configuração do usuário.
// O usuário pode digitar qualquer URL de API (inclusive um proxy ou servidor local).
function getProviderConfig() {
  const id = userConfig.llmProvider || 'freellmapi';
  const provider = PROVIDERS[id] || PROVIDERS.freellmapi;
  const urlBase = String(userConfig.llmUrl || provider.urlBase || '').trim().replace(/\/+$/, '');
  const model = String(userConfig.modelName || '').trim() || provider.defaultModel;
  const apiKey = String(userConfig.apiKey || '').trim();
  return { id, provider, urlBase, model, apiKey };
}

function joinUrl(base, suffix) {
  const b = String(base || '').replace(/\/+$/, '');
  return b.endsWith(suffix) ? b : b + suffix;
}

// --- Cliente LLM ---
let mainWindow = null;
let configWindow = null;
let isQuitting = false;

const WINDOW_WIDTH = 300;
const WINDOW_HEIGHT = 400;
const WINDOW_BOTTOM_MARGIN = 60; // px acima da barra de tarefas
const CONFIG_WIDTH = 340;
const CONFIG_HEIGHT = 730;
const CONFIG_GAP = 12;           // espaço entre o painel e o agente

// --- Reconhecimento de Voz (STT) ---
// O renderer grava o microfone (MediaRecorder) e envia o áudio aqui;
// o main process transcreve usando o provedor escolhido pelo usuário:
//  - OpenAI/ChatGPT, DeepSeek (compatível), freellmapi e "Outro": /audio/transcriptions
//  - Gemini: generateContent com o áudio embutido (inline_data)
//  - Claude/Anthropic: não oferece transcrição de áudio
function extractGeminiText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.filter(p => p && typeof p.text === 'string' && !p.thought).map(p => p.text).join('').trim();
}

async function transcribeWithGemini(buffer, mimeType, provider, urlBase, apiKey) {
  const rawModel = String(userConfig.sttModel || '').trim();
  const modelName = (rawModel && rawModel !== 'auto' ? rawModel : provider.defaultModel).replace(/^models\//, '');
  const url = `${urlBase}/models/${encodeURIComponent(modelName)}:generateContent`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [
            { text: 'Transcreva fielmente o áudio a seguir em português brasileiro. Responda apenas com o texto transcrito, sem comentários.' },
            { inline_data: { mime_type: (mimeType || 'audio/webm').split(';')[0], data: buffer.toString('base64') } }
          ]
        }],
        generationConfig: { temperature: 0, maxOutputTokens: 1000 }
      })
    });
    const text = await response.text();
    if (!response.ok) return { status: 'error', message: `HTTP ${response.status}: ${text.slice(0, 200)}` };
    const transcript = extractGeminiText(JSON.parse(text));
    return transcript ? { status: 'ok', text: transcript } : { status: 'error', message: 'Não entendi o áudio.' };
  } catch (e) {
    return { status: 'error', message: e.message || 'Falha ao transcrever o áudio' };
  }
}

// --- Worker local de transcrição (faster-whisper via Python) ---
let whisperProc = null;
let whisperReadyPromise = null;
let whisperQueue = [];
let whisperLineBuf = '';

function findWhisperPython() {
  const candidates = [
    process.env.UMONI_PYTHON,
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python311', 'python.exe'),
    'python'
  ].filter(Boolean);
  for (const p of candidates) {
    if (p === 'python' || fs.existsSync(p)) return p;
  }
  return 'python';
}

function ensureWhisperWorker() {
  if (whisperProc && !whisperProc.killed && whisperReadyPromise) {
    return whisperReadyPromise;
  }
  const py = findWhisperPython();
  const script = path.join(__dirname, 'whisper_stt.py').replace('app.asar', 'app.asar.unpacked');
  console.log(`[STT] Iniciando Whisper local (${py})...`);

  whisperLineBuf = '';
  whisperQueue = [];
  whisperProc = spawn(py, [script], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true
  });

  whisperReadyPromise = new Promise((resolve, reject) => {
    let settled = false;

    whisperProc.stdout.setEncoding('utf8');
    whisperProc.stdout.on('data', (chunk) => {
      whisperLineBuf += chunk;
      let nl;
      while ((nl = whisperLineBuf.indexOf('\n')) !== -1) {
        const raw = whisperLineBuf.slice(0, nl).trim();
        whisperLineBuf = whisperLineBuf.slice(nl + 1);
        if (!raw) continue;
        let msg;
        try { msg = JSON.parse(raw); } catch { continue; }

        if (!settled) {
          if (msg.status === 'ready') {
            settled = true;
            console.log(`[STT] Whisper local pronto (modelo: ${msg.model})`);
            resolve();
            continue;
          }
          if (msg.status === 'fatal') {
            settled = true;
            reject(new Error(msg.message || 'Falha ao iniciar Whisper local'));
            continue;
          }
        }

        const next = whisperQueue.shift();
        if (next) next.resolve(msg);
      }
    });

    whisperProc.stderr.setEncoding('utf8');
    whisperProc.stderr.on('data', (d) => {
      const s = d.trim();
      if (s) console.log('[Whisper]', s);
    });

    whisperProc.on('exit', (code) => {
      whisperProc = null;
      whisperReadyPromise = null;
      const errMsg = { status: 'error', message: `Whisper local encerrado (código ${code})` };
      if (!settled) {
        settled = true;
        reject(new Error(errMsg.message));
      }
      while (whisperQueue.length) {
        whisperQueue.shift().resolve(errMsg);
      }
    });
  });

  return whisperReadyPromise;
}

async function transcribeWithLocalWhisper(buffer, mimeType) {
  const ext = (mimeType || '').includes('wav') ? 'wav' : (mimeType || '').includes('ogg') ? 'ogg' : 'webm';
  const tmpFile = path.join(os.tmpdir(), `umoni-stt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`);
  try {
    await ensureWhisperWorker();
    fs.writeFileSync(tmpFile, buffer);
    return await new Promise((resolve) => {
      whisperQueue.push({ resolve });
      whisperProc.stdin.write(JSON.stringify({ path: tmpFile, language: 'pt', agentName: getAgentName() }) + '\n');
    });
  } catch (e) {
    return { status: 'error', message: e.message || 'Falha no Whisper local' };
  } finally {
    try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
  }
}

async function transcribeAudio(buffer, mimeType) {
  const { provider, urlBase, apiKey } = getProviderConfig();
  if (provider.stt === 'local-whisper') {
    return await transcribeWithLocalWhisper(buffer, mimeType);
  }
  if (!urlBase) return { status: 'error', message: 'Configure a URL da API no painel.' };
  if (!apiKey && provider.requiresKey !== false) return { status: 'error', message: 'Informe sua chave de API no painel de configuração.' };
  if (!provider.stt) {
    return { status: 'error', message: `${provider.name} não oferece transcrição de voz.` };
  }
  if (provider.stt === 'gemini') {
    return await transcribeWithGemini(buffer, mimeType, provider, urlBase, apiKey);
  }

  const url = joinUrl(urlBase, '/audio/transcriptions');
  const model = provider.sttModel || 'whisper-1';

  const makeForm = () => {
    const form = new FormData();
    const ext = mimeType.includes('ogg') ? 'ogg' : mimeType.includes('wav') ? 'wav' : 'webm';
    form.append('file', new Blob([buffer], { type: mimeType }), `audio.${ext}`);
    form.append('model', model);
    form.append('language', 'pt');
    form.append('response_format', 'json');
    return form;
  };

  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
        body: makeForm()
      });

      const text = await response.text();
      if (!response.ok) {
        lastError = new Error(`HTTP ${response.status}: ${text.slice(0, 240)}`);
        // Limite temporário do provedor: tenta de novo
        if (response.status === 429 || response.status >= 500) {
          await new Promise(r => setTimeout(r, 1200 * attempt));
          continue;
        }
        break;
      }

      let transcript = '';
      try {
        transcript = JSON.parse(text).text || '';
      } catch {
        transcript = text.trim();
      }
      return { status: 'ok', text: transcript.trim() };
    } catch (e) {
      lastError = e;
      await new Promise(r => setTimeout(r, 800 * attempt));
    }
  }

  return { status: 'error', message: lastError?.message || 'Falha ao transcrever o áudio' };
}

ipcMain.handle('umoni:stt:transcribe', async (event, { data, mimeType, preferLocal }) => {
  try {
    const buffer = Buffer.from(data);
    if (!buffer.length) {
      return { status: 'error', message: 'Nenhum áudio foi gravado' };
    }
    if (preferLocal) {
      return await transcribeWithLocalWhisper(buffer, mimeType || 'audio/wav');
    }
    const { id, model } = getProviderConfig();
    console.log(`[STT] Recebido áudio: ${buffer.length} bytes (${mimeType || 'audio/webm'}) | provedor=${id} | modelo=${model}`);
    const res = await transcribeAudio(buffer, mimeType || 'audio/webm');
    console.log('[STT] Resultado:', res);
    return res;
  } catch (e) {
    console.error('[STT] Erro ao transcrever:', e);
    return { status: 'error', message: e.message };
  }
});

// Histórico enxuto da conversa (últimas 12 mensagens) para manter contexto sem se reapresentar
const conversationHistory = [];

function notifyUiStatus(text) {
  console.log('[Llamafile]', text);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('umoni:show-reply', text);
  }
}

// Conversa com o LLM usando o provedor, a URL e o modelo configurados pelo usuário.
async function chatWithLLM(text) {
  const { id, provider, urlBase, model, apiKey } = getProviderConfig();
  if (id === 'llamafile') {
    await localLLM.ensureLocalLLM(app, notifyUiStatus);
  }
  if (!urlBase) throw new Error('Configure a URL da API no painel.');
  if (!apiKey && provider.requiresKey !== false) throw new Error('Informe sua chave de API no painel de configuração.');

  const maxTokens = 1024;
  const systemPrompt = getActiveSystemPrompt();
  const nextMessages = [...conversationHistory, { role: 'user', content: text }];
  let reply = '';

  if (provider.style === 'anthropic') {
    // Claude (Anthropic): POST /messages com suporte nativo a Agente Autônomo (tool_use + visão)
    const url = joinUrl(urlBase, '/messages');
    const toolsEnabled = Boolean(provider.autonomous) && userConfig.desktopControl !== false;
    const anthropicTools = desktopControl.DESKTOP_TOOLS.map((t) => ({
      name: t.function.name,
      description: t.function.description,
      input_schema: t.function.parameters
    }));
    const claudeMessages = nextMessages.map((m) => ({ role: m.role, content: m.content }));

    for (let step = 0; step < 8; step++) {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          temperature: 0.7,
          system: systemPrompt,
          messages: claudeMessages,
          ...(toolsEnabled ? { tools: anthropicTools } : {})
        })
      });
      if (!response.ok) {
        const errText = await response.text().catch(() => 'Erro desconhecido');
        throw new Error(`HTTP ${response.status}: ${errText.slice(0, 200)}`);
      }
      const data = await response.json();
      const blocks = Array.isArray(data?.content) ? data.content : [];
      const toolUses = blocks.filter((b) => b && b.type === 'tool_use');

      if (toolUses.length > 0 && toolsEnabled) {
        claudeMessages.push({ role: 'assistant', content: blocks });
        const resultBlocks = [];

        for (const tu of toolUses) {
          const fnName = tu.name || '';
          const fnArgs = (tu.input && typeof tu.input === 'object') ? tu.input : {};
          console.log(`[DesktopTool][Claude] Executando ${fnName}(`, fnArgs, ')');
          notifyUiStatus(`Executando: ${fnName}…`);
          const execRes = await desktopControl.executeDesktopTool(fnName, fnArgs, findWhisperPython());

          if (execRes.screenshotBase64) {
            resultBlocks.push({
              type: 'tool_result',
              tool_use_id: tu.id,
              content: [
                { type: 'text', text: execRes.result },
                {
                  type: 'image',
                  source: {
                    type: 'base64',
                    media_type: 'image/jpeg',
                    data: execRes.screenshotBase64
                  }
                }
              ]
            });
          } else {
            resultBlocks.push({
              type: 'tool_result',
              tool_use_id: tu.id,
              content: execRes.result
            });
          }
        }

        claudeMessages.push({ role: 'user', content: resultBlocks });
        continue;
      }

      reply = blocks.filter((b) => b && b.type === 'text' && b.text).map((b) => b.text).join('\n').trim();
      break;
    }
  } else if (provider.style === 'gemini') {
    // Gemini (Google): POST /models/{modelo}:generateContent com suporte nativo a Agente Autônomo (functionDeclarations)
    const modelName = model.replace(/^models\//, '');
    const url = `${urlBase}/models/${encodeURIComponent(modelName)}:generateContent`;
    const toolsEnabled = Boolean(provider.autonomous) && userConfig.desktopControl !== false;
    const geminiTools = [{
      functionDeclarations: desktopControl.DESKTOP_TOOLS.map((t) => ({
        name: t.function.name,
        description: t.function.description,
        parameters: t.function.parameters
      }))
    }];
    const geminiContents = nextMessages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    }));

    for (let step = 0; step < 8; step++) {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: geminiContents,
          ...(toolsEnabled ? { tools: geminiTools } : {}),
          generationConfig: { maxOutputTokens: maxTokens, temperature: 0.7 }
        })
      });
      if (!response.ok) {
        const errText = await response.text().catch(() => 'Erro desconhecido');
        throw new Error(`HTTP ${response.status}: ${errText.slice(0, 200)}`);
      }
      const data = await response.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const fnCalls = parts.filter((p) => p && p.functionCall);

      if (fnCalls.length > 0 && toolsEnabled) {
        geminiContents.push({ role: 'model', parts });
        const respParts = [];
        for (const fcPart of fnCalls) {
          const fnName = fcPart.functionCall.name || '';
          const fnArgs = fcPart.functionCall.args || {};
          console.log(`[DesktopTool][Gemini] Executando ${fnName}(`, fnArgs, ')');
          notifyUiStatus(`Agente: ${fnName}…`);
          const execRes = await desktopControl.executeDesktopTool(fnName, fnArgs, findWhisperPython());
          respParts.push({
            functionResponse: {
              name: fnName,
              response: { result: execRes.result }
            }
          });
          if (execRes.screenshotBase64) {
            respParts.push({
              inline_data: { mime_type: 'image/jpeg', data: execRes.screenshotBase64 }
            });
          }
        }
        geminiContents.push({ role: 'user', parts: respParts });
        continue;
      }

      reply = extractGeminiText(data);
      break;
    }
  } else {
    // OpenAI, ChatGPT, DeepSeek, Bionic, Llamafile, freellmapi (Agente Autônomo ativo quando provider.autonomous === true)
    const url = joinUrl(urlBase, '/chat/completions');
    const toolsEnabled = Boolean(provider.autonomous) && userConfig.desktopControl !== false;
    const loopMessages = [
      { role: 'system', content: systemPrompt },
      ...nextMessages
    ];
    const headers = {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
    };

    for (let step = 0; step < 8; step++) {
      const payload = {
        model,
        messages: loopMessages,
        max_tokens: maxTokens,
        temperature: 0.7,
        stream: false,
        ...(toolsEnabled ? { tools: desktopControl.DESKTOP_TOOLS, tool_choice: 'auto' } : {})
      };

      let response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(payload) });
      // Se o servidor/modelo não suportar `tools`, reenvia sem ferramentas
      if (!response.ok && toolsEnabled && step === 0 && (response.status === 400 || response.status === 422)) {
        delete payload.tools;
        delete payload.tool_choice;
        response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(payload) });
      }

      if (!response.ok) {
        const errText = await response.text().catch(() => 'Erro desconhecido');
        throw new Error(`HTTP ${response.status}: ${errText.slice(0, 200)}`);
      }

      const data = await response.json();
      const msg = data?.choices?.[0]?.message || {};
      const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];

      if (toolCalls.length > 0 && toolsEnabled) {
        loopMessages.push({
          role: 'assistant',
          content: msg.content || '',
          tool_calls: toolCalls
        });

        let pendingScreenshot = null;
        for (const tc of toolCalls) {
          const fnName = tc?.function?.name || '';
          let fnArgs = {};
          try { fnArgs = JSON.parse(tc?.function?.arguments || '{}'); } catch {}
          console.log(`[DesktopTool] Executando ${fnName}(`, fnArgs, ')');
          notifyUiStatus(`Executando: ${fnName}…`);
          const execRes = await desktopControl.executeDesktopTool(fnName, fnArgs, findWhisperPython());
          if (execRes.screenshotBase64) pendingScreenshot = execRes.screenshotBase64;
          loopMessages.push({
            role: 'tool',
            tool_call_id: tc.id || `call_${step}`,
            name: fnName,
            content: execRes.result
          });
        }

        if (pendingScreenshot) {
          loopMessages.push({
            role: 'user',
            content: [
              { type: 'text', text: 'Aqui está a captura da tela atual solicitada. Descreva ou continue a ação.' },
              { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${pendingScreenshot}` } }
            ]
          });
        }
        continue;
      }

      let content = msg.content;
      if (Array.isArray(content)) content = content.map(p => (typeof p === 'string' ? p : p?.text || '')).join('');
      reply = typeof content === 'string' ? content.trim() : '';
      break;
    }
  }

  reply = sanitizeSpokenReply(reply);
  if (!reply) reply = 'Desculpe, não recebi resposta.';
  conversationHistory.push({ role: 'user', content: text }, { role: 'assistant', content: reply });
  if (conversationHistory.length > 12) {
    conversationHistory.splice(0, conversationHistory.length - 12);
  }
  return { status: 'ok', reply };
}

// --- Síntese de Voz (TTS) gratuita em português brasileiro ---
const NEURAL_VOICES = {
  // Vozes femininas BR
  'neural-thalita': 'pt-BR-ThalitaMultilingualNeural',
  'neural-francisca': 'pt-BR-FranciscaNeural',
  'neural-giovanna': 'pt-BR-GiovannaNeural',
  'neural-brenda': 'pt-BR-BrendaNeural',
  // Vozes masculinas BR
  'neural-antonio': 'pt-BR-AntonioNeural',
  'neural-fabio': 'pt-BR-FabioNeural',
  'neural-donato': 'pt-BR-DonatoNeural',
  'neural-julio': 'pt-BR-JulioNeural',
  'neural-valerio': 'pt-BR-ValerioNeural'
};

function splitTtsChunks(text, maxLen = 175) {
  const words = String(text || '').trim().split(/\s+/);
  const chunks = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > maxLen) {
      if (cur) chunks.push(cur.trim());
      cur = w;
    } else {
      cur = cur ? cur + ' ' + w : w;
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks;
}

async function synthesizeGooglePtBr(text) {
  const chunks = splitTtsChunks(text, 175);
  const buffers = [];
  for (const chunk of chunks) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=pt-BR&client=tw-ob&q=${encodeURIComponent(chunk)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    if (!res.ok) throw new Error(`Google TTS HTTP ${res.status}`);
    buffers.push(Buffer.from(await res.arrayBuffer()));
  }
  return Buffer.concat(buffers);
}

async function synthesizeEdgeNeural(text, voiceName) {
  const tmpMp3 = path.join(os.tmpdir(), `umoni-tts-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.mp3`);
  const py = findWhisperPython();
  try {
    await new Promise((resolve, reject) => {
      const proc = spawn(py, ['-m', 'edge_tts', '--voice', voiceName, '--text', text, '--write-media', tmpMp3], {
        windowsHide: true
      });
      let err = '';
      proc.stderr.on('data', (d) => { err += d.toString(); });
      proc.on('error', reject);
      proc.on('exit', (code) => {
        if (code === 0 && fs.existsSync(tmpMp3)) resolve();
        else reject(new Error(err.trim() || `edge-tts saiu com código ${code}`));
      });
    });
    return fs.readFileSync(tmpMp3);
  } finally {
    try { if (fs.existsSync(tmpMp3)) fs.unlinkSync(tmpMp3); } catch {}
  }
}

ipcMain.handle('umoni:tts:synthesize', async (_event, { text }) => {
  const rawVoice = userConfig.ttsVoice || 'neural-thalita';
  const voiceId = rawVoice === 'google-pt-br' ? 'neural-thalita' : rawVoice;
  const robotVoice = userConfig.robotVoice !== false;
  const gender = getVoiceGender(voiceId);

  if (voiceId === 'system' || voiceId === 'system-female' || voiceId === 'system-male') {
    return { status: 'fallback', robotVoice, gender };
  }

  // 1. Vozes neurais 100% locais offline (Piper TTS)
  if (localTTS.LOCAL_VOICES[voiceId]) {
    try {
      const wav = await localTTS.synthesizeLocalPiper(app, text, voiceId, notifyUiStatus);
      return { status: 'ok', audioBase64: wav.toString('base64'), mimeType: 'audio/wav', robotVoice, gender };
    } catch (e) {
      console.warn('[TTS] Falha no Piper local:', e.message);
      return { status: 'fallback', robotVoice, gender, error: e.message };
    }
  }

  // 2. Vozes remotas (Edge TTS) com 1 retry automático; se falhar, cai para Piper local antes do SAPI
  const neuralName = NEURAL_VOICES[voiceId] || NEURAL_VOICES['neural-thalita'];
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const mp3 = await synthesizeEdgeNeural(text, neuralName);
      return { status: 'ok', audioBase64: mp3.toString('base64'), mimeType: 'audio/mpeg', robotVoice, gender };
    } catch (e) {
      if (attempt === 1) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      console.warn('[TTS] Falha na voz remota, tentando voz neural local Piper:', e.message);
      try {
        const localFallbackId = gender === 'male' ? 'local-miro' : 'local-dii';
        const wav = await localTTS.synthesizeLocalPiper(app, text, localFallbackId, notifyUiStatus);
        return { status: 'ok', audioBase64: wav.toString('base64'), mimeType: 'audio/wav', robotVoice, gender };
      } catch (e2) {
        console.warn('[TTS] Fallback Piper também falhou, usando voz do sistema:', e2.message);
        return { status: 'fallback', robotVoice, gender, error: e.message };
      }
    }
  }
});

// IPC handler: enviar mensagem ao LLM (provedor configurável)
ipcMain.handle('umoni:llm:chat', async (event, { text }) => {
  try {
    return await chatWithLLM(text);
  } catch (error) {
    console.error('Erro ao comunicar com o LLM:', error);
    return { status: 'error', message: error.message || 'Erro desconhecido' };
  }
});

// IPC handler: solicitar re-posicionamento
ipcMain.on('umoni:position-request', () => {
  if (mainWindow) positionBottomRight();
});

// IPC handler: salvar configurações
ipcMain.handle('umoni:config:save', async (event, newConfig) => {
  try {
    const prevGender = getVoiceGender(userConfig.ttsVoice);
    userConfig = { ...userConfig, ...newConfig };
    if (getVoiceGender(userConfig.ttsVoice) !== prevGender) {
      conversationHistory.length = 0;
    }
    saveConfig();
    isFirstRun = false;
    if (typeof newConfig?.startWithWindows === 'boolean') {
      applyStartWithWindows(userConfig.startWithWindows);
    }
    if (userConfig.llmProvider === 'llamafile') {
      localLLM.ensureLocalLLM(app, notifyUiStatus).catch((e) => {
        console.error('[Llamafile] Erro ao iniciar:', e.message);
      });
    } else {
      localLLM.stopLocalLLM();
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('umoni:config:saved', userConfig);
    }
    return { status: 'ok', config: userConfig };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
});

// IPC handler: obter configurações atuais
ipcMain.handle('umoni:config:get', async () => {
  return { status: 'ok', config: userConfig };
});

// IPC: abrir/fechar o painel de configuração (janela separada, à esquerda do agente)
ipcMain.on('umoni:config:open', () => openConfigWindow());
ipcMain.on('umoni:config:close', () => {
  if (configWindow && !configWindow.isDestroyed()) configWindow.hide();
});

ipcMain.on('umoni:freefall:open', () => {
  shell.openExternal('https://github.com/walidboulanouar/freefall/releases');
});

ipcMain.handle('umoni:clipboard:write', (_event, text) => {
  try {
    clipboard.writeText(String(text || ''));
    return { status: 'ok' };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
});

// --- Posicionamento ---
function positionBottomRight() {
  if (!mainWindow) return;
  const wa = screen.getPrimaryDisplay().workArea;
  const x = wa.x + wa.width - WINDOW_WIDTH;
  const y = wa.y + wa.height - WINDOW_HEIGHT - WINDOW_BOTTOM_MARGIN;
  mainWindow.setPosition(Math.round(x), Math.round(y), false);
  if (configWindow && !configWindow.isDestroyed() && configWindow.isVisible()) {
    positionConfigWindow();
  }
}

// --- Janela de configuração (abre ao lado esquerdo do agente) ---
function positionConfigWindow() {
  if (!mainWindow || !configWindow) return;
  const wa = screen.getPrimaryDisplay().workArea;
  const [mx, my] = mainWindow.getPosition();
  let x = mx - CONFIG_WIDTH - CONFIG_GAP;       // à esquerda do agente
  if (x < wa.x + 8) x = mx + WINDOW_WIDTH + CONFIG_GAP; // sem espaço? abre à direita
  let y = my + WINDOW_HEIGHT - CONFIG_HEIGHT;   // alinhado pela base com o agente
  y = Math.max(wa.y + 8, Math.min(y, wa.y + wa.height - CONFIG_HEIGHT - 8));
  configWindow.setPosition(Math.round(x), Math.round(y), false);
}

function createConfigWindow() {
  configWindow = new BrowserWindow({
    width: CONFIG_WIDTH,
    height: CONFIG_HEIGHT,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    useContentSize: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  configWindow.loadFile(path.join(__dirname, '..', 'renderer', 'config.html'));

  configWindow.once('ready-to-show', () => {
    if (configWindow && mainWindow) {
      positionConfigWindow();
      configWindow.showInactive();
    }
  });

  configWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      configWindow.hide();
    }
  });

  configWindow.on('closed', () => {
    configWindow = null;
  });
}

function openConfigWindow() {
  if (!configWindow || configWindow.isDestroyed()) {
    createConfigWindow();
  } else {
    positionConfigWindow();
    configWindow.show();
    configWindow.focus();
  }
}

// --- Janela principal ---
function createWindow() {
  mainWindow = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    resizable: false,
    useContentSize: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  mainWindow.webContents.on('console-message', (_e, level, message) => {
    console.log(`[RENDERER:${level}]`, message);
  });

  mainWindow.once('ready-to-show', () => {
    positionBottomRight();
    mainWindow.show();
    // Na primeira inicialização (ou sem chave salva em provedor que exige chave), abre o painel de configuração.
    const { id, provider } = getProviderConfig();
    if (id === 'llamafile') {
      localLLM.ensureLocalLLM(app, notifyUiStatus).catch((e) => {
        console.error('[Llamafile] Erro ao preparar modelo local:', e.message);
      });
    }
    if (isFirstRun || (provider.requiresKey !== false && (!userConfig.apiKey || !String(userConfig.apiKey).trim()))) {
      openConfigWindow();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    // O painel de configuração é auxiliar: fecha junto com o agente.
    if (configWindow && !configWindow.isDestroyed()) configWindow.destroy();
  });
}

// --- Atalhos globais ---
app.whenReady().then(() => {
  createWindow();

  // Ctrl+Shift+U para fechar
  try {
    globalShortcut.register('Ctrl+Shift+U', () => {
      if (mainWindow) mainWindow.close();
    });
  } catch (e) {
    console.warn('Não foi possível registrar atalho:', e.message);
  }

  // Reagir a mudanças de monitor (só depois do evento 'ready')
  screen.on('display-metrics-changed', positionBottomRight);
  screen.on('resize', positionBottomRight);

  // Liberar microfone para o renderer local (getUserMedia)
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
    callback(permission === 'media' || permission === 'audioCapture');
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission) => {
    return permission === 'media' || permission === 'audioCapture';
  });
});

// Fechar aplicação corretamente
app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  globalShortcut.unregisterAll();
  app.quit();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  localLLM.stopLocalLLM();
  if (whisperProc && !whisperProc.killed) {
    try { whisperProc.kill(); } catch {}
  }
});
