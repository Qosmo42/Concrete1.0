// ============================================================
// Agent Virtual Umoni — Preload Script
// Ponte segura entre processo main e renderer (contextIsolation).
// Expõe APIs via window.umoni.
// ============================================================
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('umoni', {
  // Reconhecimento de voz: o renderer grava e envia o áudio para transcrição
  transcribeAudio: (data, mimeType, preferLocal = false) =>
    ipcRenderer.invoke('umoni:stt:transcribe', { data, mimeType, preferLocal }),

  // Compatibilidade com chamadas antigas
  startListening: () => Promise.resolve({ status: 'use-renderer-recorder' }),
  stopListening: () => Promise.resolve({ status: 'use-renderer-recorder' }),

  // Posicionamento da janela
  requestPosition: () => ipcRenderer.send('umoni:position-request'),

  // Síntese de voz (TTS) — Google pt-BR e vozes neurais gratuitas
  synthesizeSpeech: (text) => ipcRenderer.invoke('umoni:tts:synthesize', { text }),

  // LLM — o main process é quem fala com o freellmapi (evita CORS)
  sendLLMMessage: (text) => ipcRenderer.invoke('umoni:llm:chat', { text }),

  // Configurações LLM — salvar e obter (usam IPC handlers diretos)
  saveConfig: (config) => ipcRenderer.invoke('umoni:config:save', config),
  getConfig: () => ipcRenderer.invoke('umoni:config:get'),
  openConfig: () => ipcRenderer.send('umoni:config:open'),
  closeConfig: () => ipcRenderer.send('umoni:config:close'),
  openFreefallReleases: () => ipcRenderer.send('umoni:freefall:open'),
  copyText: (text) => ipcRenderer.invoke('umoni:clipboard:write', text),

  // Eventos vindos do main (resultados de escuta, respostas, erros)
  on: (channel, listener) => {
    const validChannels = [
      'umoni:listen:result',
      'umoni:show-reply',
      'umoni:config:saved',
      'umoni:error'
    ];
    if (validChannels.includes(channel)) {
      const wrapped = (_event, ...args) => listener(_event, ...args);
      ipcRenderer.on(channel, wrapped);
      return () => ipcRenderer.removeListener(channel, wrapped);
    }
    console.warn(`Canal IPC inválido ignorado: ${channel}`);
    return () => {};
  }
});
