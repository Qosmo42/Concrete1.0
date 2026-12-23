// ============================================================
// Umoni — Módulo de Controle Nativo da Área de Trabalho (Windows)
// Executa ações solicitadas pelo LLM via tool_use:
// abrir apps, abrir sites, digitar texto (com acentos), atalhos,
// rolar página, clicar, controlar volume e capturar a tela.
// ============================================================
const { shell, net } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const APP_ALIASES = {
  'bloco de notas': 'notepad',
  'notepad': 'notepad',
  'calculadora': 'calc',
  'calc': 'calc',
  'explorador': 'explorer',
  'arquivos': 'explorer',
  'explorer': 'explorer',
  'chrome': 'chrome',
  'google chrome': 'chrome',
  'navegador': 'chrome',
  'edge': 'msedge',
  'microsoft edge': 'msedge',
  'firefox': 'firefox',
  'paint': 'mspaint',
  'word': 'winword',
  'excel': 'excel',
  'powerpoint': 'powerpnt',
  'vscode': 'code',
  'vs code': 'code',
  'code': 'code',
  'terminal': 'wt',
  'cmd': 'cmd',
  'powershell': 'powershell',
  'spotify': 'spotify',
  'whatsapp': 'whatsapp:',
  'configuracoes': 'ms-settings:',
  'configurações': 'ms-settings:'
};

const DESKTOP_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'search_web',
      description: 'Pesquisa informações atualizadas na internet (notícias, clima, cotações, fatos recentes) e retorna os resumos encontrados para você responder ao usuário.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Termo de pesquisa em português.' }
        },
        required: ['query']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_files',
      description: 'Lista arquivos e pastas de um diretório do Windows. Aceita atalhos como "desktop", "downloads", "documentos" ou caminho completo.',
      parameters: {
        type: 'object',
        properties: {
          dir_path: { type: 'string', description: 'Pasta a listar (ex: "desktop", "downloads", "documentos" ou "C:\\...").' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'read_file_text',
      description: 'Lê o conteúdo de um arquivo de texto (txt, md, json, csv, etc.).',
      parameters: {
        type: 'object',
        properties: {
          file_path: { type: 'string', description: 'Caminho do arquivo (pode usar "desktop/arquivo.txt").' }
        },
        required: ['file_path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'write_file_text',
      description: 'Cria ou edita um arquivo de texto no computador (ex: salvar anotações, listas ou scripts na área de trabalho).',
      parameters: {
        type: 'object',
        properties: {
          file_path: { type: 'string', description: 'Caminho do arquivo (ex: "desktop/notas.txt").' },
          content: { type: 'string', description: 'Conteúdo de texto a gravar.' },
          append: { type: 'boolean', description: 'Se true, adiciona ao final do arquivo em vez de sobrescrever.' }
        },
        required: ['file_path', 'content']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'manage_file',
      description: 'Cria pasta (mkdir), copia (copy) ou move/renomeia (move) arquivos e pastas.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['mkdir', 'copy', 'move'], description: 'Ação a executar.' },
          source_path: { type: 'string', description: 'Caminho de origem (ou pasta a criar no caso de mkdir).' },
          dest_path: { type: 'string', description: 'Caminho de destino (necessário para copy e move).' }
        },
        required: ['action', 'source_path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'open_app',
      description: 'Abre um aplicativo do Windows (ex: chrome, notepad, calc, explorer, code, spotify, edge, configurações).',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Nome do aplicativo a abrir.' }
        },
        required: ['name']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'open_url',
      description: 'Abre um site ou pesquisa no navegador padrão do usuário.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'URL completa (https://...) ou termo de busca.' }
        },
        required: ['url']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'type_text',
      description: 'Digita um texto na janela ativa atual (suporta acentos em português).',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'Texto a digitar.' },
          press_enter: { type: 'boolean', description: 'Se deve pressionar Enter após digitar.' }
        },
        required: ['text']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'press_keys',
      description: 'Pressiona uma tecla ou combinação de atalho (ex: ["ctrl","c"], ["alt","tab"], ["win","d"], ["enter"]).',
      parameters: {
        type: 'object',
        properties: {
          keys: {
            type: 'array',
            items: { type: 'string' },
            description: 'Lista de teclas do atalho.'
          }
        },
        required: ['keys']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'scroll_screen',
      description: 'Rola a tela para cima (positivo) ou para baixo (negativo).',
      parameters: {
        type: 'object',
        properties: {
          amount: { type: 'number', description: 'Quantidade de rolagem (ex: -500 para descer, 500 para subir).' }
        },
        required: ['amount']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'click_at',
      description: 'Move o mouse e clica em uma posição (x, y) da tela em pixels.',
      parameters: {
        type: 'object',
        properties: {
          x: { type: 'number', description: 'Coordenada X em pixels.' },
          y: { type: 'number', description: 'Coordenada Y em pixels.' },
          button: { type: 'string', enum: ['left', 'right'], description: 'Botão do mouse (padrão: left).' }
        },
        required: ['x', 'y']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'volume_control',
      description: 'Controla o volume do Windows (up, down ou mute).',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['up', 'down', 'mute'], description: 'Ação de volume.' }
        },
        required: ['action']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_windows',
      description: 'Lista os títulos das janelas abertas e visíveis no Windows.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'focus_window',
      description: 'Traz uma janela aberta para frente pelo título (ou parte do título).',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Parte do título da janela (ex: Chrome, Bloco de Notas, Calculadora).' }
        },
        required: ['title']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_ui_elements',
      description: 'Lê os botões, campos de texto, abas e menus visíveis na janela ativa atual do Windows (via UI Automation). Use antes de clicar em um botão pelo nome.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'click_element',
      description: 'Clica em um botão, campo de texto, aba ou item de menu na janela ativa pelo nome/texto visível (via UI Automation). Muito mais preciso que click_at.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Nome ou texto visível do botão/campo a clicar.' }
        },
        required: ['name']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'capture_screen',
      description: 'Captura uma imagem da tela atual do usuário para que você possa ver o que está aberto.',
      parameters: {
        type: 'object',
        properties: {}
      }
    }
  }
];

function runPython(pythonPath, code, args = []) {
  return new Promise((resolve, reject) => {
    const proc = spawn(pythonPath, ['-c', code, ...args], { windowsHide: true });
    let out = '';
    let err = '';
    proc.stdout.on('data', (d) => { out += d.toString(); });
    proc.stderr.on('data', (d) => { err += d.toString(); });
    proc.on('error', reject);
    proc.on('exit', (codeExit) => {
      if (codeExit === 0) resolve(out.trim());
      else reject(new Error(err.trim() || `Python saiu com código ${codeExit}`));
    });
  });
}

function runPowerShell(cmd) {
  return new Promise((resolve, reject) => {
    const proc = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', cmd], { windowsHide: true });
    let out = '';
    let err = '';
    proc.stdout.on('data', (d) => { out += d.toString(); });
    proc.stderr.on('data', (d) => { err += d.toString(); });
    proc.on('error', reject);
    proc.on('exit', (codeExit) => {
      if (codeExit === 0) resolve(out.trim());
      else reject(new Error(err.trim() || `PowerShell saiu com código ${codeExit}`));
    });
  });
}

async function webSearch(query) {
  const q = String(query || '').trim();
  const doFetch = (net && typeof net.fetch === 'function') ? net.fetch.bind(net) : fetch;
  const headers = {
    'User-Agent': 'UmoniDesktop/1.0 (+https://local.umoni)',
    'Accept-Language': 'pt-BR,pt;q=0.9'
  };
  const results = [];

  // 1. Google News RSS (pt-BR) — título + link real
  try {
    const res = await doFetch(
      `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`,
      { headers, signal: AbortSignal.timeout(8000) }
    );
    if (res.ok) {
      const xml = await res.text();
      const matches = [...xml.matchAll(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>/g)];
      for (const m of matches.slice(0, 4)) {
        const title = String(m[1] || '')
          .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
          .replace(/\s+/g, ' ').trim();
        const link = String(m[2] || '').trim();
        if (title) results.push(link ? `${title} (${link})` : title);
      }
    }
  } catch {}

  // Se o usuário pediu YouTube / vídeo, inclui link direto de busca no YouTube
  if (/youtube|v[ií]deo/i.test(q)) {
    const cleanQ = q.replace(/youtube|no youtube|do youtube/gi, '').trim() || q;
    results.unshift(`Busca no YouTube para "${cleanQ}": https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}`);
  }

  // 2. Wikipedia PT — ótimo para conceitos, pessoas, lugares e definições
  if (results.length < 2) {
    try {
      const wRes = await doFetch(
        `https://pt.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&utf8=&format=json&srlimit=3`,
        { headers, signal: AbortSignal.timeout(6000) }
      );
      if (wRes.ok) {
        const data = await wRes.json();
        const items = data?.query?.search || [];
        for (const it of items) {
          const sn = String(it.snippet || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
          results.push(`${it.title}: ${sn}`);
        }
      }
    } catch {}
  }

  return results;
}

function resolveUserPath(rawPath) {
  let p = String(rawPath || '').trim();
  const home = os.homedir();
  const map = {
    'desktop': path.join(home, 'Desktop'),
    'area de trabalho': path.join(home, 'Desktop'),
    'área de trabalho': path.join(home, 'Desktop'),
    'downloads': path.join(home, 'Downloads'),
    'documentos': path.join(home, 'Documents'),
    'documents': path.join(home, 'Documents')
  };
  if (!p) return map.desktop;
  const norm = p.replace(/\\/g, '/');
  const lower = norm.toLowerCase();
  for (const [alias, realBase] of Object.entries(map)) {
    if (lower === alias) return realBase;
    if (lower.startsWith(alias + '/')) {
      return path.join(realBase, norm.slice(alias.length + 1));
    }
  }
  return path.isAbsolute(p) ? p : path.join(map.desktop, p);
}

async function executeDesktopTool(name, args = {}, pythonPath = 'python') {
  try {
    if (name === 'list_files') {
      const targetDir = resolveUserPath(args.dir_path || 'desktop');
      if (!fs.existsSync(targetDir)) return { ok: false, result: `Pasta não encontrada: ${targetDir}` };
      const entries = fs.readdirSync(targetDir, { withFileTypes: true }).slice(0, 40);
      const list = entries.map((e) => (e.isDirectory() ? `[Pasta] ${e.name}` : e.name));
      return { ok: true, result: list.length ? `Conteúdo de ${targetDir}:\n${list.join(', ')}` : `A pasta ${targetDir} está vazia.` };
    }

    if (name === 'read_file_text') {
      const target = resolveUserPath(args.file_path);
      if (!fs.existsSync(target)) return { ok: false, result: `Arquivo não encontrado: ${target}` };
      const text = fs.readFileSync(target, 'utf8');
      return { ok: true, result: `Conteúdo de ${path.basename(target)}:\n${text.slice(0, 4000)}` };
    }

    if (name === 'write_file_text') {
      const target = resolveUserPath(args.file_path);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const content = String(args.content ?? '');
      if (args.append) fs.appendFileSync(target, content, 'utf8');
      else fs.writeFileSync(target, content, 'utf8');
      return { ok: true, result: `Arquivo salvo em: ${target}` };
    }

    if (name === 'manage_file') {
      const action = String(args.action || '').toLowerCase();
      const src = resolveUserPath(args.source_path);
      if (action === 'mkdir') {
        fs.mkdirSync(src, { recursive: true });
        return { ok: true, result: `Pasta criada: ${src}` };
      }
      const dst = resolveUserPath(args.dest_path);
      if (!args.dest_path) return { ok: false, result: 'Caminho de destino não informado.' };
      if (!fs.existsSync(src)) return { ok: false, result: `Origem não encontrada: ${src}` };
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      if (action === 'copy') {
        fs.cpSync(src, dst, { recursive: true });
        return { ok: true, result: `Copiado de ${src} para ${dst}` };
      }
      if (action === 'move') {
        fs.renameSync(src, dst);
        return { ok: true, result: `Movido de ${src} para ${dst}` };
      }
      return { ok: false, result: `Ação inválida: ${action}` };
    }

    if (name === 'search_web') {
      const query = String(args.query || '').trim();
      if (!query) return { ok: false, result: 'Termo de pesquisa não informado.' };
      const items = await webSearch(query);
      if (!items.length) {
        return { ok: false, result: `Não encontrei resultados na web para "${query}".` };
      }
      return { ok: true, result: `Resultados da web para "${query}":\n- ` + items.slice(0, 5).join('\n- ') };
    }

    if (name === 'open_app') {
      const raw = String(args.name || '').trim();
      if (!raw) return { ok: false, result: 'Nome do aplicativo não informado.' };
      const key = raw.toLowerCase();
      const target = APP_ALIASES[key] || raw;
      if (target.endsWith(':')) {
        await shell.openExternal(target);
      } else {
        const safe = target.replace(/'/g, "''");
        await runPowerShell(`Start-Process '${safe}'`);
      }
      return { ok: true, result: `Aplicativo "${raw}" aberto com sucesso.` };
    }

    if (name === 'open_url') {
      let url = String(args.url || '').trim();
      if (!url) return { ok: false, result: 'URL não informada.' };
      if (!/^https?:\/\//i.test(url)) {
        if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(url)) {
          url = 'https://' + url;
        } else {
          url = 'https://www.google.com/search?q=' + encodeURIComponent(url);
        }
      }
      await shell.openExternal(url);
      return { ok: true, result: `Aberto no navegador: ${url}` };
    }

    if (name === 'type_text') {
      const text = String(args.text || '');
      const pressEnter = Boolean(args.press_enter);
      // Usa clipboard via PowerShell + Ctrl+V para suportar 100% acentos pt-BR
      const b64 = Buffer.from(text, 'utf8').toString('base64');
      await runPowerShell(`$t=[System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64}')); Set-Clipboard -Value $t`);
      const pyCode = [
        'import pyautogui, time',
        'time.sleep(0.15)',
        'pyautogui.hotkey("ctrl", "v")',
        pressEnter ? 'time.sleep(0.1); pyautogui.press("enter")' : ''
      ].filter(Boolean).join('; ');
      await runPython(pythonPath, pyCode);
      return { ok: true, result: `Texto digitado (${text.length} caracteres).` };
    }

    if (name === 'press_keys') {
      const keys = Array.isArray(args.keys) ? args.keys.map((k) => String(k).toLowerCase().trim()).filter(Boolean) : [];
      if (!keys.length) return { ok: false, result: 'Nenhuma tecla informada.' };
      const pyCode = 'import sys, json, pyautogui; ks=json.loads(sys.argv[1]); pyautogui.hotkey(*ks) if len(ks)>1 else pyautogui.press(ks[0])';
      await runPython(pythonPath, pyCode, [JSON.stringify(keys)]);
      return { ok: true, result: `Atalho pressionado: ${keys.join('+')}` };
    }

    if (name === 'scroll_screen') {
      const amount = Number(args.amount) || -400;
      await runPython(pythonPath, `import pyautogui; pyautogui.scroll(${Math.round(amount)})`);
      return { ok: true, result: `Tela rolada (${amount}).` };
    }

    if (name === 'click_at') {
      const x = Math.round(Number(args.x) || 0);
      const y = Math.round(Number(args.y) || 0);
      const button = args.button === 'right' ? 'right' : 'left';
      await runPython(pythonPath, `import pyautogui; pyautogui.click(${x}, ${y}, button='${button}')`);
      return { ok: true, result: `Clique (${button}) executado em (${x}, ${y}).` };
    }

    if (name === 'volume_control') {
      const action = String(args.action || 'mute').toLowerCase();
      const key = action === 'up' ? 'volumeup' : action === 'down' ? 'volumedown' : 'volumemute';
      const times = action === 'mute' ? 1 : 5;
      await runPython(pythonPath, `import pyautogui; [pyautogui.press('${key}') for _ in range(${times})]`);
      return { ok: true, result: `Volume ajustado (${action}).` };
    }

    if (name === 'list_windows') {
      const pyCode = [
        'import uiautomation as auto, json',
        'root = auto.GetRootControl()',
        'wins = []',
        'for c in root.GetChildren():',
        '    n = (c.Name or "").strip()',
        '    if n and c.BoundingRectangle.width() > 0 and c.BoundingRectangle.height() > 0:',
        '        wins.append(n)',
        'print(json.dumps(wins[:25], ensure_ascii=False))'
      ].join('\n');
      const out = await runPython(pythonPath, pyCode);
      const list = JSON.parse(out || '[]');
      return { ok: true, result: list.length ? `Janelas abertas: ${list.join(' | ')}` : 'Nenhuma janela visível encontrada.' };
    }

    if (name === 'focus_window') {
      const title = String(args.title || '').trim();
      if (!title) return { ok: false, result: 'Título da janela não informado.' };
      const pyCode = [
        'import sys, uiautomation as auto',
        'q = sys.argv[1].lower()',
        'root = auto.GetRootControl()',
        'found = None',
        'for c in root.GetChildren():',
        '    n = (c.Name or "").strip()',
        '    if q in n.lower():',
        '        found = c; break',
        'if not found:',
        '    print("NOT_FOUND")',
        'else:',
        '    try: found.SetActive()',
        '    except: pass',
        '    try: found.SetFocus()',
        '    except: pass',
        '    print("OK:" + found.Name)'
      ].join('\n');
      const out = await runPython(pythonPath, pyCode, [title]);
      if (out.startsWith('OK:')) return { ok: true, result: `Janela focada: ${out.slice(3)}` };
      return { ok: false, result: `Não encontrei janela com "${title}".` };
    }

    if (name === 'get_ui_elements') {
      const pyCode = [
        'import uiautomation as auto, json',
        'win = auto.GetForegroundControl()',
        'if not win:',
        '    print("[]")',
        'else:',
        '    types = {"ButtonControl","EditControl","MenuItemControl","TabItemControl","ListItemControl","HyperlinkControl","CheckBoxControl","ComboBoxControl"}',
        '    items = []',
        '    seen = set()',
        '    def walk(ctrl, depth=0):',
        '        if depth > 6 or len(items) >= 35: return',
        '        for ch in ctrl.GetChildren():',
        '            if len(items) >= 35: return',
        '            n = (ch.Name or "").strip()',
        '            t = ch.ControlTypeName',
        '            if n and t in types:',
        '                key = (t, n)',
        '                if key not in seen:',
        '                    seen.add(key)',
        '                    items.append(f"{t.replace(\'Control\',\'\')}: {n}")',
        '            walk(ch, depth + 1)',
        '    walk(win)',
        '    print(json.dumps({"window": win.Name, "elements": items}, ensure_ascii=False))'
      ].join('\n');
      const out = await runPython(pythonPath, pyCode);
      const data = JSON.parse(out || '{}');
      const els = Array.isArray(data.elements) ? data.elements : [];
      return {
        ok: true,
        result: els.length
          ? `Janela ativa "${data.window || ''}": ${els.join('; ')}`
          : `Janela ativa "${data.window || ''}" sem botões nomeados acessíveis.`
      };
    }

    if (name === 'click_element') {
      const targetName = String(args.name || '').trim();
      if (!targetName) return { ok: false, result: 'Nome do elemento não informado.' };
      const pyCode = [
        'import sys, uiautomation as auto',
        'q = sys.argv[1].lower()',
        'win = auto.GetForegroundControl()',
        'found = None',
        'def walk(ctrl, depth=0):',
        '    global found',
        '    if found or depth > 7: return',
        '    for ch in ctrl.GetChildren():',
        '        n = (ch.Name or "").strip()',
        '        if n and q in n.lower():',
        '            rect = ch.BoundingRectangle',
        '            if rect.width() > 0 and rect.height() > 0:',
        '                found = ch; return',
        '        walk(ch, depth + 1)',
        'if win: walk(win)',
        'if not found:',
        '    print("NOT_FOUND")',
        'else:',
        '    found.Click(simulateMove=False)',
        '    print("OK:" + found.Name)'
      ].join('\n');
      const out = await runPython(pythonPath, pyCode, [targetName]);
      if (out.startsWith('OK:')) return { ok: true, result: `Cliquei em "${out.slice(3)}" com sucesso.` };
      return { ok: false, result: `Não encontrei o elemento "${targetName}" na janela ativa.` };
    }

    if (name === 'capture_screen') {
      const tmpImg = path.join(os.tmpdir(), `umoni-screen-${Date.now()}.jpg`);
      const pyCode = [
        'import sys',
        'from PIL import ImageGrab',
        'img = ImageGrab.grab()',
        'img.thumbnail((1280, 720))',
        'img.convert("RGB").save(sys.argv[1], "JPEG", quality=72)'
      ].join('; ');
      try {
        await runPython(pythonPath, pyCode, [tmpImg]);
        const b64 = fs.readFileSync(tmpImg).toString('base64');
        return { ok: true, result: 'Captura de tela realizada com sucesso.', screenshotBase64: b64 };
      } finally {
        try { if (fs.existsSync(tmpImg)) fs.unlinkSync(tmpImg); } catch {}
      }
    }

    return { ok: false, result: `Ferramenta desconhecida: ${name}` };
  } catch (e) {
    return { ok: false, result: `Erro ao executar ${name}: ${e.message}` };
  }
}

module.exports = {
  DESKTOP_TOOLS,
  executeDesktopTool
};
