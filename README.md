# Agent Virtual Umoni

**Umoni** é um assistente virtual de inteligência artificial para área de trabalho (Windows) que vive flutuando em uma janela transparente *always-on-top*, com avatar androide futurista animado, reconhecimento de voz local (**Whisper**), vozes neurais brasileiras **100% offline (Piper TTS)** ou online, modelo de IA local integrado (**Llamafile + Qwen 2.5 1.5B**) e **Modo Agente Autônomo** capaz de manipular arquivos, janelas do Windows e navegador por comandos de voz.

---

## Demonstração

<p align="center">
  <img src="assets/docs/umoni-demo.gif" alt="Demonstração do Agent Virtual Umoni em funcionamento" width="540">
</p>

| Avatar Androide na Área de Trabalho | Painel de Configurações |
| :---: | :---: |
| <img src="assets/docs/umoni-avatar.png" alt="Avatar Umoni pronto na área de trabalho" width="260"> | <img src="assets/docs/umoni-config.jpg" alt="Janela de configurações do Umoni" width="420"> |

---

## Principais Recursos

- **Avatar Androide Futurista (Feminino e Masculino):** troca automaticamente de aparência e identidade conforme a voz escolhida (feminino cromado com circuitos ciano ou masculino com crânio translúcido e cérebro digital), anel HUD giratório, olhos **laranja neon** enquanto pensa/processa, olhos ciano e equalizador vocal sincronizado em tempo real ao falar.
- **Ativação por Voz (*Wake Word*) + Silêncio Automático (VAD):** basta dizer **`"Hey Umoni"`** ou **`"Ok Umoni"`** (ou o nome personalizado que você definir) sem precisar clicar. Ao terminar de falar, o envio acontece automaticamente após ~1,6 segundo de silêncio.
- **Nome Personalizável:** renomeie o agente pela janela de configurações (apenas 1 nome, ex.: `Umoni`, `Jarvis`, `Maya`) — o status, o prompt da IA e o detector de voz se adaptam automaticamente.
- **100% Local e Gratuito (Zero Chave de API):**
  - **IA Local Integrada:** baixa e executa automaticamente o `llamafile.exe` + `Qwen 2.5 1.5B Instruct (Q4_K_M)` na pasta `models/` na primeira execução.
  - **Transcrição de Voz Local:** `faster-whisper` (`base`, int8 na CPU) em português brasileiro.
  - **Voz Neural Local Offline:** `Piper TTS` (`piper.exe`) com vozes brasileiras feminina (**Dii**) e masculinas (**Miro** e **Faber**), sem depender de internet.
- **Modo Agente Autônomo (Windows):** quando usado com um provedor compatível, executa até 8 passos encadeados para manipular arquivos, controlar janelas/botões reais via **Windows UI Automation**, capturar a tela (visão) e pesquisar na web.
- **Interface Prática:** balão de resposta compacto com rolagem lenta vertical (*marquee*) para textos longos, menu no botão **`📋`** para copiar a última ou escolher entre as últimas 3 respostas, e opção de iniciar automaticamente junto com o Windows (`HKCU\...\Run`).

---

## Tecnologias Utilizadas

| Camada | Tecnologias |
| :--- | :--- |
| **Aplicativo Desktop** | [Electron](https://www.electronjs.org/) (`BrowserWindow` transparente, frameless, `alwaysOnTop`, IPC seguro via `preload.js`) e `electron-builder` (instalador NSIS Windows) |
| **Avatar & Áudio UI** | HTML5 Canvas 2D (sprites PNG transparentes + VFX em tempo real) e Web Audio API (`AnalyserNode` para sincronia labial, VAD de silêncio e filtro futurista/robotizado opcional) |
| **Reconhecimento de Voz (STT)** | `faster-whisper` (Python, modelo `base` offline em CPU) com fallback para APIs OpenAI Whisper / Gemini |
| **Síntese de Voz (TTS)** | **Piper TTS** (`piper.exe` + modelos ONNX `pt-BR` 100% offline), **Edge Neural TTS** (`pt-BR` online) e Web Speech API como último fallback |
| **Motor LLM Local** | [Llamafile](https://github.com/mozilla-ai/llamafile) (`0.10.7`) executando `Qwen 2.5 1.5B Instruct (Q4_K_M)` em servidor OpenAI-compatível local (`127.0.0.1:8089`) |
| **Automação Windows** | Python `uiautomation` (Windows UI Automation), `pyautogui`, `Pillow` (`ImageGrab`), PowerShell e Node `fs`/`shell` |

---

## Modelos e Provedores Suportados

Na janela de configurações (ícone de engrenagem **`⚙`**), os provedores com suporte ao **Modo Agente Autônomo** aparecem marcados com **`[Agente Autônomo]`**:

| Provedor | Modelo Padrão | Chave API | Modo Agente Autônomo | Transcrição (STT) |
| :--- | :--- | :---: | :---: | :--- |
| **Local Integrado (Llamafile)** | `qwen2.5-1.5b-instruct` | Não | Chat leve | Whisper local |
| **Bionic local (LM Studio)** | `google/gemma-4-e4b` | Não | **Sim** (`tool_use` + visão) | Whisper local |
| **ChatGPT (OpenAI)** | `gpt-4o-mini` | Sim | **Sim** | OpenAI Whisper |
| **Gemini (Google)** | `gemini-2.0-flash` | Sim | **Sim** (`functionCall` + visão) | Gemini multimodal |
| **Claude (Anthropic)** | `claude-3-5-haiku-latest` | Sim | **Sim** (`tool_use` + visão) | Whisper local |
| **DeepSeek** | `deepseek-chat` | Sim | **Sim** | Whisper local |
| **freellmapi local** | `default` | Sim | Chat leve | freellmapi |
| **Outro (OpenAI compatível)** | Personalizável | Opcional | **Sim** | OpenAI compatível |

> Também há um atalho opcional no painel de configurações para baixar o [Freefall](https://github.com/walidboulanouar/freefall) pelo GitHub, caso deseje testá-lo em conjunto.

---

## Como Funciona o Assistente de Voz

1. **Acionamento (Mãos Livres ou Clique):**
   - **Por voz (*Wake Word*):** um monitor leve de volume (VAD) analisa o microfone localmente. Ao detectar fala, um pequeno trecho é verificado pelo **Whisper local** (custo zero). Se reconhecer **`"Hey <Nome>"`**, **`"Ok <Nome>"`**, **`"Ei <Nome>"`** ou **`"Oi <Nome>"`**, toca um sinal sonoro e ativa a escuta — ou executa imediatamente se você já falou o comando na mesma frase (ex.: *"Ok Umoni, abre a calculadora"*).
   - **Manual:** clique em qualquer ponto do avatar ou pressione a tecla **`Espaço`**.
2. **Detecção Automática de Silêncio:**
   - Após você terminar de falar e permanecer **1,6 segundo em silêncio**, a gravação encerra sozinha, converte o áudio para WAV 16 kHz e envia para transcrição.
3. **Processamento e Ações Autônomas (Olhos Laranja Neon):**
   - Enquanto transcreve, pensa ou executa ferramentas no Windows, os olhos do androide mudam para **laranja neon pulsante**.
   - Se o **Modo Agente Autônomo** estiver ativo, o modelo pode encadear ferramentas como:
     - **Arquivos:** `list_files`, `read_file_text`, `write_file_text`, `manage_file` (`mkdir`, `copy`, `move`)
     - **Janelas e UI:** `open_app`, `list_windows`, `focus_window`, `get_ui_elements`, `click_element`, `type_text`, `press_keys`, `scroll_screen`, `click_at`, `volume_control`, `capture_screen`
     - **Navegador e Web:** `open_url` e `search_web`
4. **Resposta Falada e Visual:**
   - A resposta é limpa de emojis/markdown para uma leitura natural, sintetizada pela voz escolhida (**Piper local offline** ou **Neural BR online**) com filtro futurista opcional e equalizador vocal sincronizado aos lábios do avatar.
   - Respostas longas rolam automaticamente de baixo para cima no balão inferior e podem ser copiadas a qualquer momento pelo botão **`📋`**.

---

## Instalação e Execução

### Pré-requisitos (Desenvolvimento)
- **Windows 10/11 (x64)**
- **Node.js 18+**
- **Python 3.11** (para Whisper local e automação Windows):
  ```bash
  pip install faster-whisper pyautogui pillow uiautomation edge-tts
  ```

### Rodar em Modo Desenvolvimento
```bash
npm install
npm start
```

### Gerar o Instalador Windows (`.exe`)
```bash
npm run build
```
O instalador NSIS (com ícone personalizado e atalho automático na Área de Trabalho) será gerado em `dist/Agent Virtual Umoni Setup 1.0.0.exe`.

> **Atalho útil:** pressione **`Ctrl + Shift + U`** a qualquer momento para fechar o aplicativo.

---

## Estrutura do Projeto

```text
agent-virtual-umoni/
├── assets/
│   ├── icon.ico               # Ícone multi-tamanho do executável e instalador
│   ├── umoni-robot.png        # Sprite transparente do avatar feminino
│   ├── umoni-robot-male.png   # Sprite transparente do avatar masculino
│   └── docs/                  # Imagens e GIF de demonstração para o README
├── renderer/
│   ├── index.html             # Interface principal, VAD, Wake Word, TTS Web Audio e UI
│   ├── face.js                # Animação 2.5D do avatar, olhos e equalizador vocal
│   └── config.html            # Janela de configurações do agente
├── src/
│   ├── main.js                # Processo principal Electron, IPC, LLMs, TTS e HKCU startup
│   ├── preload.js             # Ponte segura contextIsolation
│   ├── local-llm.js           # Download automático e servidor Llamafile (Qwen 2.5 1.5B)
│   ├── local-tts.js           # Download automático e síntese offline Piper TTS
│   ├── desktop-control.js     # Ferramentas do Agente Autônomo (arquivos, UIA, web)
│   └── whisper_stt.py         # Worker residente local de transcrição (faster-whisper)
├── electron-builder.json      # Configuração do instalador Windows (NSIS)
└── package.json
```

---

## Licença

MIT — desenvolvido por **Eder Moraes**.
