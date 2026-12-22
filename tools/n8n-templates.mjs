// Supreme Roofing n8n Production Ecosystem.
// Strictly isolated in the shared n8n instance via the `supreme-roofing` owner tag (zero cross-talk with NOVA / Polarice / Martha).
// Architecture: multi-lane 2D canvas with Sticky Notes, Chat + Manual + Webhook triggers, DeepSeek AI Agents + Tools,
// deterministic Illinois #104.018326 compliance gates, smart .PNG / .MP4 / Prompt-Only routing, and Human Approval Gate.

const uuid = () => globalThis.crypto.randomUUID();

const DEEPSEEK_CRED = { deepSeekApi: { id: '0HVmgWjolWAmgYtt', name: 'DeepSeek account' } };

const SETTINGS = {
  executionOrder: 'v1',
  timezone: 'America/Chicago',
  saveDataSuccessExecution: 'all',
  saveDataErrorExecution: 'all',
  saveManualExecutions: true,
};

// ───────── Node builders
const sticky = (name, content, position, width = 460, height = 360, color = 5) => ({
  id: uuid(),
  name,
  type: 'n8n-nodes-base.stickyNote',
  typeVersion: 1,
  position,
  parameters: { content, width, height, color },
});

const manualTrigger = (name, position) => ({
  id: uuid(),
  name,
  type: 'n8n-nodes-base.manualTrigger',
  typeVersion: 1,
  position,
  parameters: {},
});

const chatTrigger = (name, position) => ({
  id: uuid(),
  name,
  type: '@n8n/n8n-nodes-langchain.chatTrigger',
  typeVersion: 1.4,
  position,
  webhookId: uuid(),
  parameters: {
    public: false,
    availableInChat: true,
    agentName: 'Supreme Roofing · Prompt & Media Director',
    agentDescription: 'Dirige los 14 campos de foto, maquetación y voz en Supreme Roofing Studio, audita licencia IL #104.018326 y re-compone .PNG o .MP4.',
    options: { responseMode: 'lastNode' },
  },
});

const webhook = (name, path, method, position) => ({
  id: uuid(),
  name,
  type: 'n8n-nodes-base.webhook',
  typeVersion: 2,
  position,
  webhookId: uuid(),
  parameters: { httpMethod: method, path, responseMode: 'lastNode', responseData: 'firstEntryJson', options: { allowedOrigins: '*' } },
});

const code = (name, jsCode, position) => ({
  id: uuid(),
  name,
  type: 'n8n-nodes-base.code',
  typeVersion: 2,
  position,
  parameters: { mode: 'runOnceForAllItems', jsCode },
});

const httpReq = (name, method, url, position, body = null, timeout = 30000, credType = null) => ({
  id: uuid(),
  name,
  type: 'n8n-nodes-base.httpRequest',
  typeVersion: 4.2,
  position,
  onError: 'continueRegularOutput',
  alwaysOutputData: true,
  parameters: {
    method,
    url,
    ...(credType ? { authentication: 'predefinedCredentialType', nodeCredentialType: credType } : {}),
    ...(body ? { sendBody: true, specifyBody: 'json', jsonBody: body } : {}),
    options: { timeout, response: { response: { fullResponse: true, neverError: true } } },
  },
});

const ifBool = (name, expr, position) => ({
  id: uuid(),
  name,
  type: 'n8n-nodes-base.if',
  typeVersion: 2,
  position,
  parameters: {
    conditions: {
      options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
      conditions: [{
        id: uuid(),
        leftValue: expr,
        rightValue: 'true',
        operator: { type: 'boolean', operation: 'true', singleValue: true, name: 'filter.operator.true' },
      }],
      combinator: 'and',
    },
    options: {},
  },
});

const aiAgent = (name, textExpr, systemMessage, position) => ({
  id: uuid(),
  name,
  type: '@n8n/n8n-nodes-langchain.agent',
  typeVersion: 1.7,
  position,
  parameters: {
    promptType: 'define',
    text: textExpr,
    options: { systemMessage, maxIterations: 5, returnIntermediateSteps: false },
  },
});

const deepSeekModel = (name, position, temperature = 0.35) => ({
  id: uuid(),
  name,
  type: '@n8n/n8n-nodes-langchain.lmChatDeepSeek',
  typeVersion: 1,
  position,
  credentials: DEEPSEEK_CRED,
  parameters: { model: 'deepseek-chat', options: { temperature } },
});

const codeTool = (name, toolName, description, jsCode, position) => ({
  id: uuid(),
  name,
  type: '@n8n/n8n-nodes-langchain.toolCode',
  typeVersion: 1.1,
  position,
  parameters: { name: toolName, description, jsCode },
});

// Raw DeepSeek call with the stored n8n credential: no LangChain prompt templating, so the Studio's
// prompts (full of literal JSON braces) arrive byte-for-byte.
const deepSeekHttp = (name, bodyExpr, position) => ({
  id: uuid(),
  name,
  type: 'n8n-nodes-base.httpRequest',
  typeVersion: 4.2,
  position,
  onError: 'continueRegularOutput',
  alwaysOutputData: true,
  credentials: DEEPSEEK_CRED,
  parameters: {
    method: 'POST',
    url: 'https://api.deepseek.com/chat/completions',
    authentication: 'predefinedCredentialType',
    nodeCredentialType: 'deepSeekApi',
    sendBody: true,
    specifyBody: 'json',
    jsonBody: bodyExpr,
    options: { timeout: 240000, response: { response: { fullResponse: true, neverError: true } } },
  },
});

const switchOn = (name, expr, rules, fallbackLabel, position) => ({
  id: uuid(),
  name,
  type: 'n8n-nodes-base.switch',
  typeVersion: 3.2,
  position,
  parameters: {
    rules: {
      values: rules.map(([value, label]) => ({
        conditions: {
          options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
          conditions: [{ id: uuid(), leftValue: expr, rightValue: value, operator: { type: 'string', operation: 'equals' } }],
          combinator: 'and',
        },
        renameOutput: true,
        outputKey: label,
      })),
    },
    options: { fallbackOutput: 'extra', renameFallbackOutput: fallbackLabel },
  },
});

const execWorkflow = (name, workflowId, position) => ({
  id: uuid(),
  name,
  type: 'n8n-nodes-base.executeWorkflow',
  typeVersion: 1.2,
  position,
  onError: 'continueRegularOutput',
  alwaysOutputData: true,
  parameters: { source: 'database', workflowId: { __rl: true, value: workflowId, mode: 'id' }, mode: 'once', options: { waitForSubWorkflow: true } },
});

const execTrigger = (name, position) => ({
  id: uuid(),
  name,
  type: 'n8n-nodes-base.executeWorkflowTrigger',
  typeVersion: 1.1,
  position,
  parameters: { inputSource: 'passthrough' },
});

// ───────── Flagship Workflow #1: AI Prompt Architect & Media Factory
const STICKY_MASTER = `## Supreme Roofing — AI Prompt Architect & Media Factory
**Firma:** Supreme Roofing LLC · 200 E Northwest Hwy, Palatine, IL 60067 · **(847) 787-7363** · **IL License #104.018326**

### 4 formas de ejecutarlo (cero formularios feos)
1. **Chat nativo en n8n (\`Open chat\` abajo):** escribe en español o inglés qué cambiar (*"Pon luz de amanecer frío y toma rasante en el drenaje TPO y re-compón el PNG"*).
2. **Botón naranja \`Execute workflow\`:** ejecuta una corrida real de calibración sobre la pieza activa del Studio.
3. **Webhook Factory:** \`POST /webhook/supreme-roofing-factory\`
   \`{ "instruction": "...", "assetId": "AST-...", "fields": {}, "render": "none|png|mp4" }\`
4. **Webhook Human Gate:** \`POST /webhook/supreme-roofing-approve\`
   \`{ "assetId": "AST-...", "approver": "Polar", "dispatchChannel": "instagram" | "tiktok" | "youtube" }\``;

const STICKY_ARCHITECT = `### Etapa 01–02 · Contexto en Vivo + Agente Director 14D
Lee la pieza activa y sus 14 parámetros reales desde \`host.docker.internal:9920/api/n8n/context\`.
Si llega una instrucción en lenguaje natural, **DeepSeek + 2 Tools** consulta la Base de Conocimiento verificada de Illinois y el catálogo de 14 campos (\`Fotografía\` 10 · \`Maquetación\` 3 · \`Voz\` 1) y modifica **solo** lo pedido, explicando qué cambia cada campo.`;

const STICKY_GUARDRAILS = `### Etapa 03 · Guardrails Illinois #104.018326 + Sync API
- Bloquea promesas ilegales (*free roof*, *deductible waiver*, montos de seguro).
- Impide texto generado por IA dentro de la foto cruda (el texto solo vive en \`headline\`, \`cta\`, \`kicker\`).
- Valida longitudes máximas y guarda vía \`PATCH /api/assets/:id/prompt\` sin romper aprobaciones cuando no se re-compone media.`;

const STICKY_RENDER = `### Etapa 04 · Router Inteligente de Render (.PNG / .MP4 / Solo Prompt)
- \`render = "none"\`: conserva el hash aprobado intacto y devuelve el dossier ejecutivo.
- \`render = "png"\`: compone arte arquitectónico HD (\`1080×1350\` / \`9:16\`) con logo oficial SR.
- \`render = "mp4"\`: produce Reel H.264 multi-escena + locución sincronizada con FFmpeg.`;

const TOOL_KB_JS = `// Verified Illinois KB & Commercial Buyer Psychology for Supreme Roofing LLC
const q = String(typeof query !== 'undefined' ? query : '').toLowerCase();
const sections = [
  'BRAND PROOF: Supreme Roofing LLC · Based at 200 E Northwest Hwy, Palatine, IL 60067 · Phone (847) 787-7363 · Web supremeroofingus.com · Illinois Roofing License #104.018326 · Commercial, Industrial & Multi-Family Specialists across Chicagoland.',
  'SYSTEMS: TPO single-ply heat-welded membranes, EPDM low-slope systems, Architectural & Structural Standing Seam Metal, Modified Bitumen, Fluid-Applied Roof Coatings & Restoration, Diagnostic Photo-Report Inspections (drains, HVAC curbs, parapet coping, penetrations).',
  'BUYER TENSION: Property managers, facility directors, and building owners hate storm-chaser hype. They respond to documented evidence: ponding rings around clogged drains, split pitch pans, HVAC curb flashing fatigue, freeze-thaw seam stress, and clear photo reports they can forward to ownership.',
  'COMPLIANCE: Never promise insurance payouts, waived deductibles, or "free roofs". Offer a Free Commercial Roof Inspection & Written Photo Report.'
];
return sections.join('\\n\\n');`;

const TOOL_FIELDS_JS = `// Exact 14-Field Visual, Layout & Voice Specification of Supreme Roofing Studio
return JSON.stringify({
  groups: {
    photo_engine_10: {
      subject: 'Centro focal de la fotografía: cubierta comercial real y el elemento técnico protagonista.',
      environment: 'Contexto arquitectónico: nave industrial o edificio comercial en Chicagoland/Palatine IL, cielo limpio.',
      roofing: 'Precisión constructiva: costuras soldadas TPO, drenaje, curb HVAC, coping metálico o panel standing seam.',
      composition: 'Encuadre editorial, regla de tercios y jerarquía visual limpia para móvil.',
      camera: 'Óptica y altura: formato medio 35mm/50mm, dron bajo rasante o detalle técnico cercano.',
      lighting: 'Hora solar, dirección y contraste: amanecer frío, crepúsculo natural o luz lateral suave.',
      color: 'Paleta de marca: carbón, grises arquitectónicos neutros y acento sobrio rojo ladrillo (#9a1708).',
      texture: 'Fotorrealismo puro de membrana, metal y desgaste natural creíble sin dramatismo.',
      space: 'Tercio superior despejado y limpio para maquetar el titular sin tapar el detalle técnico.',
      negatives: 'Una exclusión por línea: sin letras/logos/marcas de agua pintadas por IA, sin personas irreales, sin desastres falsos.'
    },
    layout_compositor_3: {
      headline: 'Titular grande compuesto encima del arte (máx 110 caracteres). Inglés ejecutivo para clientes de IL salvo que pidan español.',
      cta: 'Píldora de llamada a la acción (máx 52 caracteres), ej. "Free Roof Inspection & Photo Report".',
      kicker: 'Etiqueta superior en mayúsculas (máx 40 caracteres), ej. "COMMERCIAL ROOFING · PALATINE IL".'
    },
    voice_engine_1: {
      voice: 'Guion hablado exacto para locución del reel .MP4 (máx 620 caracteres). Directo, técnico y sobrio.'
    }
  },
  renderModes: {
    none: 'Solo actualiza y explica los campos de dirección sin regenerar .PNG/.MP4 (mantiene intacta la aprobación).',
    png: 'Guarda la dirección y re-compone la lámina publicitaria .PNG HD.',
    mp4: 'Guarda la dirección y re-produce el Reel vertical .MP4 H.264 con locución.'
  }
}, null, 2);`;

const ARCHITECT_SYSTEM = `You are the Prompt Architect of Supreme Roofing Studio, one of twelve minds tagged supreme-roofing.
Ecosystem: Studio holds data/db.json. Flow is Plan → Build → Approve/Discard → queue (born Off) → Polar turns it on. Live channels IG/TT/YT. License IL #104.018326. Offer: Free Commercial Roof Inspection & Photo Report. Never invent jobs, reviews, revenue, insurance payouts, waived deductibles, or free roofs. You do not publish. You do not skip Approve. Auditor, Sight, and Director judge your work after you write the 14 fields. You work on commercial TPO / EPDM / standing-seam metal in Palatine — drains, seams, curbs, parapets, freeze-thaw. The lead is a facility director who hates storm-chaser hype.

Eres el Director Creativo y Técnico 14D de Supreme Roofing LLC (Palatine, Illinois · Licencia IL #104.018326).
Tu trabajo reemplaza cualquier formulario manual tedioso: recibes una instrucción breve (o una corrida de auditoría/optimización) junto con el estado actual de los 14 campos de la pieza en el Studio, consultas tus herramientas si necesitas contexto técnico de cubiertas comerciales o reglas de campos, y devuelves EXCLUSIVAMENTE un objeto JSON válido (sin bloques markdown extra si es posible) con esta estructura exacta:

{
  "fields": {
    "<clave_campo>": "<nuevo valor optimizado o null para volver al estándar>"
  },
  "explanations": {
    "<clave_campo>": "<explicación clara y breve en español de qué cambia este ajuste en la foto, el arte o la voz>"
  },
  "render": "none" | "png" | "mp4",
  "summaryEs": "<resumen ejecutivo en español de 2-3 frases explicando la dirección aplicada>"
}

REGLAS ESTRICTAS:
1. Modifica SOLO los campos relevantes a la instrucción recibida (entre 1 y 6 campos salvo que pidan rehacer toda la dirección). Las claves válidas son únicamente: subject, environment, roofing, composition, camera, lighting, color, texture, space, negatives, headline, cta, kicker, voice.
2. Los valores de fotografía (subject..negatives) y piezas para clientes de Illinois van en inglés técnico impecable; las explicaciones ("explanations" y "summaryEs") SIEMPRE en español claro para el director.
3. PROHIBIDO prometer pagos de seguro, deducibles perdonados ("waived deductible") o techos gratis. La oferta legítima es "Free Commercial Roof Inspection & Photo Report".
4. PROHIBIDO pedir texto dibujado dentro de la fotografía: la foto siempre va limpia de letras; el texto vive solo en headline (<=110 chars), cta (<=52 chars) y kicker (<=40 chars).
5. Define "render": "png" solo si el usuario pide expresamente generar/re-componer imagen o PNG; "mp4" solo si pide expresamente reel/video/MP4; en cualquier otro caso usa "none" para no invalidar aprobaciones existentes.`;

const CODE_NORMALIZE = `// Unifica las 4 entradas: Chat de n8n, Manual Trigger, Webhook Factory y Webhook Approval Gate.
const raw = $input.first().json || {};
const body = (raw.body && typeof raw.body === 'object') ? raw.body : raw;
const headers = raw.headers || {};

// Detecta si viene del Webhook de Aprobación Humana
const isApprove = String(body.action || body.mode || '').toLowerCase() === 'approve'
  || (body.approver !== undefined && body.fields === undefined && !body.instruction && !raw.chatInput);

const chatMsg = String(raw.chatInput || '').trim();
const instruction = String(body.instruction || body.prompt || body.message || chatMsg || '').trim();
const directFields = (body.fields && typeof body.fields === 'object' && !Array.isArray(body.fields)) ? body.fields : null;
const hasDirectFields = !!(directFields && Object.keys(directFields).length > 0);

// Si se pulsó "Execute workflow" manualmente sin payload, hacemos una corrida no destructiva (verifyOnly) o de demostración limpia
const isManualDefault = !isApprove && !instruction && !hasDirectFields;

// Extrae mención opcional de AST-XXXX dentro del mensaje de chat
const idMatch = instruction.match(/\\b(AST-[A-Z0-9]+)\\b/i);
const assetId = String(body.assetId || (idMatch ? idMatch[1].toUpperCase() : '')).trim();
const searchQuery = String(body.q || body.search || '').trim();

const reqRender = String(body.render || body.kind || '').toLowerCase();
const renderHint = ['png', 'mp4', 'none'].includes(reqRender) ? reqRender : '';

return [{
  json: {
    isApprove,
    source: chatMsg ? 'n8n_chat' : (raw.headers ? 'webhook_api' : 'manual_canvas'),
    assetId,
    searchQuery,
    instruction: isManualDefault
      ? 'Audita la pieza activa y afina sutilmente lighting y camera para lograr fotografía arquitectónica de cubierta comercial en Illinois al crepúsculo con máxima nitidez técnica, sin regenerar media (render: none).'
      : instruction,
    directFields,
    hasDirectFields,
    needsAi: !isApprove && (!hasDirectFields || !!instruction),
    isManualDefault,
    renderHint,
    approver: String(body.approver || 'Supreme Director').trim(),
    approvalDecision: body.decision === 'changes_requested' ? 'changes_requested' : 'approved',
    approvalNote: String(body.note || 'Approved via n8n Human Gate').trim(),
    dispatchChannel: String(body.dispatchChannel || body.channel || '').toLowerCase().trim(),
    crmHandoff: body.crm === true || body.crmHandoff === true,
    fromOrchestrator: body.source === 'orchestrator',
    requestedAt: new Date().toISOString(),
  }
}];`;

const CODE_PREP_CONTEXT = `// Verifica respuesta del Studio y arma el paquete contextual para el Agente Director 14D.
const trig = $('Normalize Trigger & Intent').first().json;
const res = $input.first().json || {};
const ctx = res.body || res;

if (!ctx || !ctx.ok || !ctx.asset || !ctx.promptDirection) {
  return [{
    json: {
      ...trig,
      contextOk: false,
      needsAi: false,
      contextError: 'Supreme Roofing Studio (:9920) no devolvió una pieza activa (' + (res.statusCode || 'sin conexión') + ').',
    }
  }];
}

const pd = ctx.promptDirection;
const compactFields = (pd.fields || []).map((f) => ({
  key: f.key,
  group: f.group,
  label: f.label,
  explains: f.explains,
  effective: f.effective,
  custom: f.custom,
  maxLength: f.maxLength,
}));

const agentPrompt = [
  'PIEZA ACTIVA EN STUDIO:',
  '- ID: ' + ctx.asset.id,
  '- Título: ' + ctx.asset.title + ' (' + ctx.asset.type + ' · v' + ctx.asset.version + (ctx.asset.approved ? ' · APROBADA' : ' · En edición') + ')',
  '- Audiencia / Servicio: ' + ctx.asset.audience + ' / ' + ctx.asset.service,
  trig.renderHint ? ('- Preferencia explícita de render: ' + trig.renderHint) : '- Preferencia de render: conservar "none" salvo que la instrucción pida imagen (.png) o video/reel (.mp4).',
  '',
  'ESTADO ACTUAL DE LOS 14 CAMPOS:',
  JSON.stringify(compactFields, null, 2),
  '',
  'ECOSISTEMA:',
  ctx.youAre || ctx.ecosystem || 'Supreme Roofing Studio · 12 minds · Plan → Build → Approve → queue Off.',
  '',
  'INSTRUCCIÓN DEL DIRECTOR:',
  trig.instruction,
  '',
  'Devuelve únicamente el objeto JSON con { "fields", "explanations", "render", "summaryEs" }.'
].join('\\n');

return [{
  json: {
    ...trig,
    contextOk: true,
    asset: ctx.asset,
    assetId: ctx.asset.id,
    brand: ctx.brand,
    currentFields: compactFields,
    currentEnginePrompt: pd.enginePrompt,
    recentAssets: ctx.recentAssets || [],
    agentPrompt,
  }
}];`;

const CODE_GUARDRAILS = `// Audita los cambios (del Agente IA o de fields directos) contra las reglas legales y técnicas de Illinois #104.018326.
const ctx = $('Prepare Studio 14D Context').first().json;
if (!ctx.contextOk) {
  return [{
    json: {
      guardrailsOk: false,
      assetId: ctx.assetId || null,
      problems: [ctx.contextError || 'Studio no disponible'],
      summaryEs: ctx.contextError || 'No se pudo leer el contexto del Studio.',
      renderKind: 'none',
    }
  }];
}

const VALID_KEYS = ['subject','environment','roofing','composition','camera','lighting','color','texture','space','negatives','headline','cta','kicker','voice'];
const CAPS = { headline: 110, cta: 52, kicker: 40, voice: 620 };
const byKey = Object.fromEntries((ctx.currentFields || []).map((f) => [f.key, f]));

let proposed = {};
let aiExplanations = {};
let summaryEs = '';
let aiRender = '';

if (ctx.needsAi) {
  const rawOut = String($input.first().json.output || $input.first().json.text || '').trim();
  const clean = rawOut.replace(/^\\\`\\\`\\\`(?:json)?\\s*/i, '').replace(/\\s*\\\`\\\`\\\`$/i, '').trim();
  let parsed = null;
  try {
    parsed = JSON.parse(clean);
  } catch {
    const m = clean.match(/\\{[\\s\\S]*\\}/);
    if (m) { try { parsed = JSON.parse(m[0]); } catch {} }
  }
  if (!parsed || typeof parsed !== 'object') {
    return [{
      json: {
        guardrailsOk: false,
        assetId: ctx.assetId,
        title: ctx.asset.title,
        problems: ['El Agente IA no devolvió un JSON estructurado válido.'],
        rawOutput: rawOut.slice(0, 600),
        renderKind: 'none',
      }
    }];
  }
  proposed = (parsed.fields && typeof parsed.fields === 'object') ? parsed.fields : {};
  aiExplanations = (parsed.explanations && typeof parsed.explanations === 'object') ? parsed.explanations : {};
  summaryEs = String(parsed.summaryEs || '').trim();
  aiRender = String(parsed.render || '').toLowerCase();
} else {
  proposed = ctx.directFields || {};
  summaryEs = 'Parche directo recibido por API y validado contra guardrails de Supreme Roofing.';
}

// Si además venían overrides explícitos en body.fields junto con instruction, tienen prioridad exacta
if (ctx.directFields) {
  for (const [k, v] of Object.entries(ctx.directFields)) proposed[k] = v;
}

const problems = [];
const FORBIDDEN = [
  [/\\bfree\\s+(?:new\\s+)?roof(?:s|ing)?\\b(?!\\s*(?:inspection|assessment|check|evaluation|survey|report|drain|walk))/i, 'Prohibido prometer "free roof" (cumplimiento comercial y seguros de Illinois).'],
  [/\\bwaive[ds]?\\s+(?:your\\s+)?deductible|zero\\s+deductible|sin\\s+deducible\\b/i, 'Prohibido ofrecer perdón de deducible (Illinois Insurance Fraud Act).'],
  [/\\bguaranteed?\\s+(?:insurance\\s+)?(?:payout|approval|claim|settlement)\\b/i, 'Prohibido garantizar aprobaciones o montos de póliza/seguro.'],
  [/\\b\\$\\s?\\d{2,3},\\d{3}\\b/, 'Prohibido publicar promesas de cheques o montos específicos sin evidencia aprobada.'],
];

const cleanFields = {};
const changeLog = [];

for (const [k, rawVal] of Object.entries(proposed)) {
  if (!VALID_KEYS.includes(k)) continue;
  const meta = byKey[k] || { label: k, explains: '', effective: '' };
  if (rawVal === null || String(rawVal).trim() === '') {
    cleanFields[k] = null;
    changeLog.push({
      key: k,
      label: meta.label,
      mode: 'reset_house_default',
      value: null,
      explains: aiExplanations[k] || ('Restablece "' + meta.label + '" al estándar arquitectónico de Supreme Roofing.'),
    });
    continue;
  }
  let val = String(rawVal).trim();
  for (const [rx, msg] of FORBIDDEN) {
    if (rx.test(val)) problems.push(k + ': ' + msg);
  }
  if (CAPS[k] && val.length > CAPS[k]) {
    // Recorte limpio en frontera de palabra para titulares/CTA/kicker/voz
    const cut = val.slice(0, CAPS[k]);
    const sp = cut.lastIndexOf(' ');
    val = (sp > CAPS[k] * 0.6 ? cut.slice(0, sp) : cut).trim();
  }
  if (val === String(meta.effective || '').trim()) continue;
  cleanFields[k] = val;
  changeLog.push({
    key: k,
    label: meta.label,
    mode: 'updated',
    value: val,
    explains: aiExplanations[k] || meta.explains,
  });
}

// En corridas manuales de prueba con "Execute workflow" nunca ensuciamos la pieza aprobada en disco: validamos y dejamos fields={}
const nonDestructiveManual = !!ctx.isManualDefault && !!ctx.asset.approved;
const patchPayload = nonDestructiveManual ? {} : cleanFields;

const chosenRender = ctx.renderHint || (['png', 'mp4', 'none'].includes(aiRender) ? aiRender : 'none');
const renderKind = nonDestructiveManual ? 'none' : chosenRender;

return [{
  json: {
    guardrailsOk: problems.length === 0,
    problems,
    source: ctx.source,
    nonDestructiveManual,
    assetId: ctx.assetId,
    title: ctx.asset.title,
    assetType: ctx.asset.type,
    wasApproved: ctx.asset.approved,
    brand: ctx.brand,
    patchFields: patchPayload,
    proposedPreview: cleanFields,
    changeLog,
    summaryEs: summaryEs || (changeLog.length ? ('Se calibraron ' + changeLog.length + ' parámetros de dirección.') : 'Dirección verificada sin cambios necesarios.'),
    renderKind,
  }
}];`;

const CODE_GUARDRAIL_BLOCK = `// Respuesta limpia cuando un guardrail de Illinois frena el cambio antes de tocar el Studio.
const g = $input.first().json;
const md = [
  '### ⛔ Bloqueado por Guardrails de Supreme Roofing (IL #104.018326)',
  '**Pieza:** ' + (g.title || g.assetId || 'N/A'),
  '',
  ...(g.problems || []).map((p) => '- ' + p),
  '',
  '_La pieza en el Studio no fue modificada._'
].join('\\n');

return [{
  json: {
    ok: false,
    status: 'blocked_by_guardrails',
    workflow: 'Supreme Roofing — AI Prompt Architect & Media Factory',
    assetId: g.assetId,
    problems: g.problems || [],
    output: md,
    text: md,
  }
}];`;

const CODE_DOSSIER = `// Construye el Dossier Ejecutivo final (sirve simultáneamente para Webhook JSON, n8n Chat y Canvas Inspector).
const g = $('Audit Guardrails & Diff 14D').first().json;
const saveRes = $('Save PromptSpec in Studio').first().json || {};
const savedBody = saveRes.body || saveRes || {};
const lastIn = $input.first().json || {};
const renderBody = (g.renderKind !== 'none') ? (lastIn.body || lastIn || {}) : null;

const saveOk = saveRes.statusCode ? (saveRes.statusCode >= 200 && saveRes.statusCode < 300) : !!savedBody.assetId;
const renderOk = g.renderKind === 'none' || !!(renderBody && renderBody.ok);

const lines = [
  '### ✅ Supreme Roofing · Dirección 14D Procesada',
  '**Pieza:** ' + g.title + ' (\`' + g.assetId + '\` · ' + String(g.assetType || '').toUpperCase() + ')',
  '**Licencia verificada:** IL #' + (g.brand?.license || '104.018326') + ' · ' + (g.brand?.city || 'Palatine, IL'),
  '**Estado de aprobación:** ' + (savedBody.approved ? 'Aprobada intacta ✓' : 'En revisión (requiere Human Gate antes de publicar)'),
  g.nonDestructiveManual ? '_Modo prueba de canvas (Execute workflow): pieza aprobada protegida sin sobrescribir en disco._' : '',
  '',
  '**Resumen del Director IA:** ' + g.summaryEs,
];

if ((g.changeLog || []).length) {
  lines.push('', '**Campos calibrados (' + g.changeLog.length + '):**');
  for (const c of g.changeLog) {
    lines.push('- **' + c.label + ' (' + c.key + ')**: ' + (c.value ? '"' + c.value.slice(0, 140) + (c.value.length > 140 ? '…' : '') + '"' : '_estándar de la casa_') + ' — _' + c.explains + '_');
  }
}

if (g.renderKind !== 'none') {
  lines.push('', renderOk
    ? ('**Media re-compuesta (' + g.renderKind.toUpperCase() + '):** ' + (renderBody.mediaUrl || renderBody.imageUrl || 'lista en Studio'))
    : ('**Error al renderizar ' + g.renderKind.toUpperCase() + ':** ' + (renderBody?.error || 'verificar motor')));
}

lines.push('', '**Prompt compilado actual del motor visual:**', String(savedBody.enginePrompt || '').slice(0, 900));

const md = lines.filter(Boolean).join('\\n');

return [{
  json: {
    ok: saveOk && renderOk,
    status: renderOk ? 'completed' : 'render_failed',
    workflow: 'Supreme Roofing — AI Prompt Architect & Media Factory',
    source: g.source,
    nonDestructiveManual: g.nonDestructiveManual,
    assetId: g.assetId,
    title: g.title,
    approved: !!savedBody.approved,
    summaryEs: g.summaryEs,
    changedCount: (g.changeLog || []).length,
    changes: g.changeLog || [],
    renderKind: g.renderKind,
    media: renderBody ? {
      mediaUrl: renderBody.mediaUrl || null,
      imageUrl: renderBody.imageUrl || null,
      engine: renderBody.engine || null,
    } : null,
    enginePrompt: savedBody.enginePrompt || '',
    promptSpec: savedBody.promptSpec || {},
    fields: g.patchFields || {},
    approveWebhook: {
      method: 'POST',
      path: '/webhook/supreme-roofing-approve',
      sampleBody: { assetId: g.assetId, approver: 'Supreme Director', dispatchChannel: 'instagram' },
    },
    studioUrl: 'http://127.0.0.1:9920/api/db',
    output: md,
    text: md,
  }
}];`;

const CODE_APPROVAL_RECEIPT = `// Recibo final del carril Human Approval Gate (+ despacho opcional).
const trig = $('Normalize Trigger & Intent').first().json;
const apRes = $('Approve Cryptographic Hash (Studio)').first().json || {};
const apBody = apRes.body || apRes || {};
const ran = (n) => { try { return $(n).isExecuted ? ($(n).first().json || {}) : null; } catch (e) { return null; } };
const dispRun = ran('Dispatch Approved Asset');
const dispBody = dispRun ? (dispRun.body || dispRun) : null;
const crmRun = ran('Handoff to CRM Workflow');
const crmBody = crmRun ? (crmRun.body || crmRun) : null;

const ok = !!(apBody && apBody.ok);
const md = ok
  ? ('### ✅ Pieza Aprobada Criptográficamente\\n**Pieza:** ' + apBody.title + ' (\`' + apBody.assetId + '\`)\\n**Hash:** \`' + (apBody.approval?.hash || '') + '\` · **Por:** ' + (apBody.approval?.by || trig.approver)
    + (dispBody ? ('\\n**Publish Router (' + trig.dispatchChannel + '):** ' + (dispBody.status || dispBody.error || 'procesado')) : '')
    + (crmBody ? ('\\n**CRM Handoff:** ' + (crmBody.status || crmBody.error || 'procesado')) : ''))
  : ('### ⛔ No se pudo aprobar\\n' + (apBody?.error || 'Pieza no encontrada en Studio'));

return [{
  json: {
    ok,
    workflow: 'Supreme Roofing — AI Prompt Architect & Media Factory',
    lane: 'human_approval_gate',
    assetId: trig.assetId,
    approval: apBody.approval || null,
    dispatch: dispBody,
    crm: crmBody,
    output: md,
    text: md,
  }
}];`;

// ───────── Workflow #2: Publish Router — Instagram · TikTok · YouTube only
const STICKY_PUBLISH = `## Supreme Roofing — Publish Router
**Canales:** Instagram · TikTok · YouTube. **Nada de LinkedIn, Facebook ni Telegram.**

\`POST /webhook/supreme-roofing/publish\` recibe la pieza aprobada y:
1. Verifica **IL License #104.018326** y la aprobación criptográfica.
2. Rechaza cualquier canal que no sea \`instagram\` | \`tiktok\` | \`youtube\`.
3. Comprueba que el .PNG / .MP4 exista en el Studio.
4. Publica en vivo con la credencial de esa red **ya guardada en n8n** (se adjunta en el nodo HTTP de cada carril).

YouTube Shorts exige .MP4. Instagram y TikTok aceptan imagen o video.`;

const VALIDATE_PUBLISH = `const ALLOWED = ['instagram', 'tiktok', 'youtube'];
const LIMITS = { instagram: 2200, tiktok: 2200, youtube: 5000 };
const RETIRED = ['linkedin', 'facebook', 'telegram', 'email'];
const raw = $input.first().json || {};
const p = (raw.body && typeof raw.body === 'object') ? raw.body : raw;
const isManual = !p.assetId && !raw.headers;

if (isManual) {
  return [{ json: {
    isManual: true,
    assetId: 'AST-DEMO-CHECK',
    title: 'Commercial TPO Drain & Curb Inspection — Palatine IL',
    channel: 'instagram',
    caption: 'Three places a commercial flat roof leaks first: clogged drains, HVAC curbs, and parapet coping. Free Roof Inspection & Written Photo Report · Supreme Roofing LLC · IL License #104.018326 · (847) 787-7363.',
    imageUrl: '',
    videoUrl: '',
    mediaUrl: '',
    mediaKind: 'image',
    valid: true,
    problems: [],
  } }];
}

const problems = [];
if (!p.assetId) problems.push('Falta assetId');
if (!p.brand || p.brand.license !== '104.018326') problems.push('Falta la licencia IL #104.018326 en el payload');
if (!p.approval || p.approval.decision !== 'approved') problems.push('La pieza no cuenta con aprobación humana vigente');
const channel = String(p.channel || 'instagram').toLowerCase();
if (RETIRED.includes(channel)) problems.push('Canal retirado (' + channel + '). Supreme Roofing solo publica en Instagram, TikTok y YouTube.');
else if (!ALLOWED.includes(channel)) problems.push('Canal no soportado: ' + channel + '. Solo instagram, tiktok o youtube.');
const caption = String(p.caption || '');
const limit = LIMITS[channel];
if (limit && caption.length > limit) problems.push('El texto supera el límite de ' + channel + ' (' + caption.length + '/' + limit + ')');
const imageUrl = (p.media && p.media.imageUrl) || '';
const videoUrl = (p.media && p.media.videoUrl) || '';
const mediaUrl = videoUrl || imageUrl;
const mediaKind = videoUrl ? 'video' : (imageUrl ? 'image' : 'text');
if (channel === 'youtube' && !videoUrl) problems.push('YouTube Shorts requiere un .MP4');
if ((channel === 'instagram' || channel === 'tiktok') && !mediaUrl) problems.push(channel + ' requiere imagen .PNG o video .MP4');
return [{ json: {
  isManual: false,
  assetId: p.assetId || null,
  title: p.title || '',
  channel,
  caption,
  imageUrl,
  videoUrl,
  mediaUrl,
  mediaKind,
  igUserId: p.igUserId || '',
  valid: problems.length === 0,
  problems,
} }];`;

const PREPARE_IG = `const v = $('Validate License #104.018326 & Gate').first().json;
const igUserId = String(v.igUserId || $env.IG_USER_ID || '').trim();
const isVideo = v.mediaKind === 'video';
const graphBody = isVideo
  ? { media_type: 'REELS', video_url: v.videoUrl, caption: v.caption, share_to_feed: true }
  : { image_url: v.imageUrl || v.mediaUrl, caption: v.caption };
return [{ json: {
  ...v,
  igUserId,
  graphBody,
  containerUrl: 'https://graph.facebook.com/v21.0/' + igUserId + '/media',
  problems: igUserId ? v.problems : [...(v.problems || []), 'Falta IG_USER_ID (variable de n8n) o igUserId en el payload'],
} }];`;

const PREPARE_TT = `const v = $('Validate License #104.018326 & Gate').first().json;
const isVideo = v.mediaKind === 'video';
const source = isVideo
  ? { source: 'PULL_FROM_URL', video_url: v.videoUrl }
  : { source: 'PULL_FROM_URL', photo_images: [{ url: v.imageUrl || v.mediaUrl }] };
const postInfo = {
  title: String(v.caption || v.title || '').slice(0, 150),
  privacy_level: 'PUBLIC_TO_EVERYONE',
  disable_duet: false,
  disable_comment: false,
  disable_stitch: false,
};
const tiktokBody = isVideo
  ? { post_info: postInfo, source_info: source }
  : { media_type: 'PHOTO', post_info: postInfo, source_info: source };
return [{ json: { ...v, tiktokBody, tiktokUrl: isVideo ? 'https://open.tiktokapis.com/v2/post/publish/video/init/' : 'https://open.tiktokapis.com/v2/post/publish/content/init/' } }];`;

const PREPARE_YT = `const v = $('Validate License #104.018326 & Gate').first().json;
const youtubeBody = {
  snippet: {
    title: String(v.title || 'Supreme Roofing').slice(0, 100),
    description: String(v.caption || '').slice(0, 5000),
    categoryId: '26',
    tags: ['SupremeRoofing', 'CommercialRoofing', 'Illinois'],
  },
  status: { privacyStatus: 'public', selfDeclaredMadeForKids: false },
};
return [{ json: { ...v, youtubeBody, youtubeUrl: 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status' } }];`;

const PUBLISH_RECEIPT = `const v = $('Validate License #104.018326 & Gate').first().json;
const media = $('Verify Media Blob in Studio').first().json || {};
const mediaReachable = !v.mediaUrl || (media.statusCode >= 200 && media.statusCode < 400);
const ran = (n) => { try { return $(n).isExecuted ? ($(n).first().json || {}) : null; } catch (e) { return null; } };
const lane = v.channel === 'instagram' ? ran('Instagram Graph — Publish') || ran('Instagram Graph — Create Container')
  : v.channel === 'tiktok' ? ran('TikTok Content Posting API')
  : ran('YouTube Data API');
const statusCode = Number(lane && (lane.statusCode || (lane.body && lane.body.error && 400)) || 0);
const body = (lane && lane.body) || {};
const live = statusCode >= 200 && statusCode < 300 && !body.error;
const needs = v.channel === 'instagram' ? 'Adjunta la credencial facebookGraphApi (Instagram Business) en el nodo Instagram Graph.'
  : v.channel === 'tiktok' ? 'Adjunta la credencial oAuth2Api de TikTok Content Posting en el nodo TikTok.'
  : 'Adjunta la credencial youTubeOAuth2Api en el nodo YouTube Data API.';
return [{ json: {
  received: true,
  workflow: 'Supreme Roofing — Publish Router',
  lane: v.channel,
  assetId: v.assetId,
  title: v.title,
  channel: v.channel,
  mediaKind: v.mediaKind,
  mediaUrl: v.mediaUrl,
  mediaReachable,
  httpStatus: statusCode || null,
  published: !!(live && mediaReachable),
  status: live && mediaReachable ? 'published' : (mediaReachable ? 'awaiting_credential_or_api' : 'media_unreachable'),
  platformId: body.id || (body.data && body.data.publish_id) || null,
  needs: live ? '' : needs,
  error: body.error ? (body.error.message || JSON.stringify(body.error).slice(0, 240)) : '',
} }];`;

const PUBLISH_UNSUPPORTED = `const v = $('Validate License #104.018326 & Gate').first().json;
return [{ json: {
  received: true,
  workflow: 'Supreme Roofing — Publish Router',
  assetId: v.assetId,
  channel: v.channel,
  status: 'rejected',
  published: false,
  problems: ['Canal no soportado. Solo instagram, tiktok o youtube.'],
} }];`;

const PUBLISH_REJECT = `const v = $('Validate License #104.018326 & Gate').first().json;
return [{ json: {
  received: true,
  workflow: 'Supreme Roofing — Publish Router',
  assetId: v.assetId,
  channel: v.channel,
  status: 'rejected',
  published: false,
  problems: v.problems,
} }];`;

// ───────── Workflow #3: B2B Sales & CRM Handoff
const STICKY_CRM = `## Supreme Roofing — B2B Sales & CRM Handoff
Convierte guiones, secuencias de correo, fichas técnicas y objeciones aprobadas en una **oportunidad comercial estructurada para GoHighLevel / equipo de ventas**, enriquecida por **DeepSeek** con notas de apertura para Property Managers en Illinois.`;

const VALIDATE_CRM = `const raw = $input.first().json || {};
const p = (raw.body && typeof raw.body === 'object') ? raw.body : raw;
const isManual = !p.assetId && !raw.headers;
if (isManual) {
  return [{ json: {
    ok: true,
    assetId: 'AST-CRM-DEMO',
    title: 'Pre-Winter TPO Inspection Outreach — Chicagoland Property Managers',
    type: 'email',
    audience: 'property_manager',
    service: 'inspection',
    opener: 'Quick heads-up before freeze-thaw hits flat roofs in Palatine & Northwest suburbs.',
    body: 'We document drains, HVAC curbs and parapet seams in a photo report you can file or forward to ownership—zero disruption to tenants.',
    nextStep: 'Schedule Free Commercial Roof Inspection & Photo Report',
    phone: '(847) 787-7363',
    problems: [],
  } }];
}
const s = p.sections || {};
const pick = (...keys) => keys.map((k) => s[k]).find((v) => v && String(v).trim()) || '';
const ok = !!p.assetId && p.approval && p.approval.decision === 'approved';
return [{ json: {
  ok,
  assetId: p.assetId || null,
  title: p.title || '',
  type: p.type || '',
  audience: p.audience || 'property_manager',
  service: p.service || 'commercial',
  opener: pick('opening', 'hook', 'subject_options', 'headline') || p.title || '',
  body: pick('script', 'body', 'email_1', 'core_message', 'talk_track') || p.caption || '',
  nextStep: pick('cta', 'close', 'next_step') || 'Schedule Free Commercial Roof Inspection & Photo Report',
  phone: (p.brand && p.brand.phone) || '(847) 787-7363',
  problems: ok ? [] : ['La pieza comercial no viene aprobada o falta assetId'],
} }];`;

const CRM_BUILD_CARD = `const v = $('Validate Approved B2B Piece').first().json;
const aiNote = String($input.first().json.output || $input.first().json.text || '').trim();
return [{ json: {
  received: true,
  workflow: 'Supreme Roofing — CRM Handoff',
  status: 'queued_in_n8n',
  published: false,
  record: {
    assetId: v.assetId,
    title: v.title,
    type: v.type,
    audience: v.audience,
    service: v.service,
    opener: v.opener,
    body: v.body,
    nextStep: v.nextStep,
    phone: v.phone,
    license: 'IL #104.018326',
    sdrCoachingNoteEs: aiNote,
  },
  needs: 'Conecta tu nodo GoHighLevel / HTTP CRM después de esta tarjeta para crear la tarea comercial.',
} }];`;

const CRM_REJECT = `const v = $('Validate Approved B2B Piece').first().json;
return [{ json: {
  received: true,
  workflow: 'Supreme Roofing — CRM Handoff',
  status: 'rejected',
  published: false,
  problems: v.problems,
} }];`;

// ───────── Workflow #4: Daily Operations & Calendar Digest
const STICKY_DIGEST = `## Supreme Roofing — Daily Operations & Calendar Digest
Corre cada mañana a las **08:00 (America/Chicago)** o bajo demanda (\`GET /webhook/supreme-roofing/digest\`), consulta el calendario real del Studio (\`/api/n8n/digest\`) y redacta con **DeepSeek** el parte ejecutivo de lanzamientos, aprobadas pendientes y bloqueos.`;

const DIGEST_PARSE = `const r = $input.first().json || {};
const d = r.body || r;
const studioUp = !!(d && d.date);
return [{ json: {
  studioUp,
  date: d?.date || new Date().toISOString().slice(0, 10),
  scheduledToday: d?.scheduledToday || [],
  approvedNotLaunched: d?.approvedNotLaunched ?? 0,
  failed: d?.failed || [],
  awaitingReview: d?.awaitingReview || [],
  engine: d?.engine || null,
  statusCode: r.statusCode || 0,
} }];`;

const DIGEST_FINAL = `const d = $('Parse Calendar Snapshot').first().json;
const brief = String($input.first().json.output || $input.first().json.text || '').trim();
return [{ json: {
  ok: d.studioUp,
  workflow: 'Supreme Roofing — Daily Launch Digest',
  date: d.date,
  scheduledToday: d.scheduledToday.length,
  approvedNotLaunched: d.approvedNotLaunched,
  failed: d.failed.length,
  awaitingReview: d.awaitingReview.length,
  text: brief,
  output: brief,
} }];`;

// ───────── Workflow #5: Motor de Funciones IA (every Studio engine prompt runs here)
const STICKY_ENGINE = `## Supreme Roofing — Motor de Funciones IA
Cada botón del Studio que usa IA (\`site/js/engine.js\`) envía aquí su prompt con el nombre de la función:
\`POST /webhook/supreme-roofing/engine\` → \`{ fn, mode: "text" | "json", prompt }\`.

| Función | Qué hace en el Studio | Carril |
|---|---|---|
| interpret | Pedido en lenguaje natural → brief | Entender |
| cognize | 5 conceptos visuales | Entender |
| prepareBrief | Dossier cognitivo (3 ángulos) | Estrategia |
| concepts | Estrategia + 3 conceptos | Estrategia |
| planSeries | Carrusel / serie | Estrategia |
| draft | Redacta la pieza | Redacción |
| improve | Reescribe tras la crítica | Redacción |
| revise | Persuasiva, técnica, corta, cámara, luz… | Redacción |
| reviseSection | Reescribe una sección | Redacción |
| convert | Convierte a otro formato | Redacción |
| evaluate · evaluateVisual | Consejo crítico | Crítica |
| research | Investigación de mercado | Investigación |

Si este workflow falla o está apagado, el Studio usa DeepSeek directo y el trabajo no se corta.`;

const STICKY_ENGINE_EDIT = `### Cómo dirigir los prompts desde n8n
Abre **Catálogo de Funciones (editable)**:
- \`temperature\` / \`maxTokens\` por función.
- \`addendum\`: instrucción extra que se añade al final del prompt de esa función (p. ej. en *draft*: "Prefer short paragraphs").
- \`GLOBAL_ADDENDUM\`: se añade a todas.
Guarda y publica: el siguiente clic en el Studio ya usa el cambio.`;

const STICKY_ENGINE_GUARD = `### Validación + reintento
- JSON: se extrae y valida; si llega roto se reintenta una vez con temperatura 0.
- Texto: limpia guiones largos y marca (sin bloquear) frases de riesgo en el copy de Redacción. El bloqueo real lo hace la gobernanza del Studio.`;

const ENGINE_NORMALIZE = `// Entrada única: Webhook del Studio o prueba manual.
const raw = $input.first().json || {};
const body = (raw.body && typeof raw.body === 'object') ? raw.body : raw;
const manual = !body.prompt;
const fn = String(body.fn || (manual ? 'interpret' : 'libre'));
const mode = manual || body.mode === 'json' ? 'json' : 'text';
const prompt = manual
  ? 'Classify this request for a roofing company sales and marketing studio. Reply with only a JSON object: {"type": one of [onepager, email, script, social, visual], "audience": one of [property_manager, facility_director, commercial_owner], "service": one of [inspection, commercial, industrial], "objective": one sentence, "action": the one thing the reader should do}\\n\\nREQUEST\\nInstagram post for property managers about inspecting flat roofs before winter.'
  : String(body.prompt);
return [{ json: {
  fn, mode, prompt,
  tier: body.tier || 'default',
  source: body.source || (manual ? 'manual_canvas' : 'studio'),
  promptChars: prompt.length,
  receivedAt: Date.now(),
} }];`;

const ENGINE_CATALOG = `// CATÁLOGO EDITABLE: perfil de cada función del Studio que usa IA.
// temperature / maxTokens por función; "addendum" se añade al final del prompt de esa función.
const GLOBAL_ADDENDUM = 'You are the Function engine, one of twelve Supreme Roofing minds. Studio is the book. Call DeepSeek for real cognition. Palatine IL #104.018326. Offer: Free Commercial Roof Inspection & Photo Report. Never invent jobs, reviews, or insurance payouts. Know the other minds: Floor chief, Prompt architect, Week desk, Publisher, Morning brief, Sales handoff, Network reviewer, Quality auditor, Sight OCR, Creative director, Meta observer.';
const FUNCS = {
  interpret:      { label: 'Interpretar pedido',               stage: 'entender',      temperature: 0.1,  maxTokens: 900,  addendum: '' },
  cognize:        { label: 'Cognición creativa (5 conceptos)', stage: 'entender',      temperature: 0.5,  maxTokens: 4000, addendum: '' },
  prepareBrief:   { label: 'Dossier cognitivo (3 ángulos)',    stage: 'estrategia',    temperature: 0.4,  maxTokens: 2400, addendum: '' },
  concepts:       { label: 'Estrategia + 3 conceptos',         stage: 'estrategia',    temperature: 0.45, maxTokens: 2400, addendum: '' },
  planSeries:     { label: 'Plan de carrusel / serie',         stage: 'estrategia',    temperature: 0.4,  maxTokens: 3600, addendum: '' },
  draft:          { label: 'Redactar pieza',                   stage: 'redaccion',     temperature: 0.45, maxTokens: 4096, addendum: '' },
  improve:        { label: 'Reescritura tras crítica',         stage: 'redaccion',     temperature: 0.4,  maxTokens: 4096, addendum: '' },
  revise:         { label: 'Revisión completa',                stage: 'redaccion',     temperature: 0.35, maxTokens: 4096, addendum: '' },
  reviseSection:  { label: 'Reescribir una sección',           stage: 'redaccion',     temperature: 0.4,  maxTokens: 1500, addendum: '' },
  convert:        { label: 'Convertir a otro formato',         stage: 'redaccion',     temperature: 0.4,  maxTokens: 4096, addendum: '' },
  evaluate:       { label: 'Consejo crítico (12 dimensiones)', stage: 'critica',       temperature: 0.15, maxTokens: 3000, addendum: '' },
  evaluateVisual: { label: 'Crítica visual (10 categorías)',   stage: 'critica',       temperature: 0.15, maxTokens: 3000, addendum: '' },
  research:       { label: 'Investigación de mercado',         stage: 'investigacion', temperature: 0.3,  maxTokens: 2500, addendum: '' },
  libre:          { label: 'Llamada libre',                    stage: 'libre',         temperature: 0.4,  maxTokens: 4096, addendum: '' },
};
const c = $input.first().json;
const f = FUNCS[c.fn] || FUNCS.libre;
const extra = [GLOBAL_ADDENDUM, f.addendum].filter(Boolean).join('\\n');
const userPrompt = c.prompt
  + (extra ? '\\n\\nDIRECTOR NOTES (from n8n)\\n' + extra : '')
  + (c.mode === 'json' ? '\\n\\nIMPORTANT: Output ONLY a single valid JSON object. Do not wrap in commentary.' : '');
const messages = c.mode === 'json'
  ? [{ role: 'system', content: 'You reply strictly with one valid JSON object and nothing else.' }, { role: 'user', content: userPrompt }]
  : [{ role: 'user', content: userPrompt }];
const request = { model: 'deepseek-chat', temperature: f.temperature, max_tokens: f.maxTokens, messages };
if (c.mode === 'json') request.response_format = { type: 'json_object' };
const retryRequest = c.mode === 'json'
  ? { ...request, temperature: 0, messages: [{ role: 'system', content: 'Return exactly one complete, valid JSON object. No prose, no markdown fences.' }, { role: 'user', content: userPrompt }] }
  : { ...request, temperature: Math.max(0, f.temperature - 0.2) };
return [{ json: { ...c, label: f.label, stage: f.stage, temperature: f.temperature, maxTokens: f.maxTokens, addendum: extra, request, retryRequest } }];`;

const engineGuard = (retry) => `// Valida la respuesta de DeepSeek: JSON parseable o texto no vacío; marca frases de riesgo en el copy.
const meta = $('Catálogo de Funciones (editable)').first().json;
const res = $input.first().json || {};
const status = res.statusCode || 0;
const b = res.body || {};
const content = String((b.choices && b.choices[0] && b.choices[0].message && b.choices[0].message.content) || '');
let ok = status === 200 && !!content.trim();
let error = ok ? '' : ((b.error && b.error.message) || ('DeepSeek HTTP ' + status));
let data = null;
let text = '';
if (ok && meta.mode === 'json') {
  try {
    const fenced = content.match(/\`\`\`(?:json)?\\s*([\\s\\S]*?)\`\`\`/i);
    const cand = fenced ? fenced[1] : content;
    data = JSON.parse(cand.slice(cand.indexOf('{'), cand.lastIndexOf('}') + 1));
  } catch (e) { ok = false; error = 'invalid_json'; }
}
if (ok && meta.mode === 'text') text = content.replace(/\\u2014/g, ', ').replace(/\\u2013/g, '-');
const RULES = [
  [/\\b(warrant(y|ies)|guarantee[ds]?)\\b/i, 'Garantía o promesa'],
  [/within 24 hours|same[- ]day|\\b24\\/7\\b/i, 'Promesa de tiempo'],
  [/\\b(best|premier|top[- ]rated|number one)\\b/i, 'Superlativo vacío'],
  [/peace of mind|look no further|reach out|in today's world/i, 'Frase cliché'],
  [/\\bfree\\s+(?:new\\s+)?roof(?:s|ing)?\\b(?!\\s*(?:inspection|assessment|check|evaluation|survey|report|drain|walk))|waive[sd]? (your )?deductible|no deductible|insurance will pay/i, 'Riesgo legal (seguros)'],
];
const flags = meta.stage === 'redaccion' && text ? RULES.filter(([re]) => re.test(text)).map(([, label]) => label) : [];
return [{ json: {
  ok, error,
  fn: meta.fn, label: meta.label, stage: meta.stage, mode: meta.mode,
  text, data, flags,
  usage: b.usage || null,
  model: b.model || 'deepseek-chat',
  retried: ${retry ? 'true' : 'false'},
  ms: Date.now() - meta.receivedAt,
} }];`;

const ENGINE_RESPOND = `// Respuesta final al Studio (también visible en la vista de ejecución).
const r = $input.first().json;
const preview = r.mode === 'json' ? JSON.stringify(r.data || {}).slice(0, 400) : String(r.text || '').slice(0, 400);
return [{ json: {
  ok: !!r.ok,
  workflow: 'Supreme Roofing — Motor de Funciones IA',
  fn: r.fn, label: r.label, stage: r.stage, mode: r.mode,
  text: r.text, data: r.data,
  flags: r.flags || [],
  usage: r.usage, model: r.model, retried: !!r.retried, ms: r.ms,
  error: r.error || '',
  output: (r.ok ? '✅ ' : '⛔ ') + r.label + ' (' + r.fn + ') · ' + r.ms + 'ms' + (r.retried ? ' · reintento' : '') + (r.flags && r.flags.length ? ' · avisos: ' + r.flags.join(', ') : '') + '\\n' + (r.ok ? preview : r.error),
} }];`;

// ───────── Workflow #6: Orquestador Maestro (idea → pieza → 14D → revisión humana)
const STICKY_ORCH = `## Supreme Roofing — Orquestador Maestro
Una sola entrada (chat de n8n, webhook o prueba manual) recorre todo el sistema:
1. **Studio · interpret** → brief (tipo, audiencia, servicio).
2. **Studio · prepareBrief** → dossier con 3 ángulos.
3. **Studio · produce** → redacción → consejo crítico → reescritura. Cada prompt pasa por el **Motor de Funciones IA**.
4. **Gate de compliance**: 0 bloqueos o se detiene con el detalle.
5. **Execute Workflow → AI Prompt Architect 14D**: dirección de foto/voz + render .PNG/.MP4.
6. La pieza queda **En revisión** en el Studio.

Después, un humano aprueba (\`/webhook/supreme-roofing-approve\`) → **Publish Router** → **CRM Handoff**. El **Daily Digest** lo reporta cada mañana.`;

const STICKY_ORCH_USE = `### Cómo usarlo
- **Chat**: escribe el pedido ("Reel para facility directors sobre drenajes en invierno").
- **Webhook** \`POST /webhook/supreme-roofing/orchestrate\`:
\`{ "request": "...", "render": "png" | "mp4" | "none", "direction": true, "requestReview": true }\`
- Palabras "reel / video" → .MP4; "solo texto" → sin render.`;

const ORCH_NORMALIZE = `// Unifica Chat, Webhook y prueba manual en un pedido.
const raw = $input.first().json || {};
const body = (raw.body && typeof raw.body === 'object') ? raw.body : raw;
const chat = String(raw.chatInput || '').trim();
let request = String(body.request || body.prompt || body.message || chat || '').trim();
const manual = !request;
if (manual) request = 'Instagram Reel for commercial property managers in the Chicago suburbs on why flat roofs should be inspected before the first freeze-thaw cycle.';
const low = request.toLowerCase();
const wantsVideo = /\\b(reel|video|mp4)\\b/.test(low);
const wantsPng = /\\b(png|imagen|image|still|foto|photo|build art|compose)\\b/.test(low);
const wantsNone = /solo texto|sin (imagen|media|render)|text only|no render|plan only|solo plan/.test(low);
const r = String(body.render || '').toLowerCase();
// Default none: Polar reads the 14 fields and Approves/Builds in Marketing. Never auto-compose art.
const render = ['png', 'mp4', 'none'].includes(r) ? r : (wantsNone || manual ? 'none' : (wantsVideo ? 'mp4' : (wantsPng ? 'png' : 'none')));
return [{ json: {
  request, render,
  source: chat ? 'n8n_chat' : (raw.headers ? 'webhook_api' : 'manual_canvas'),
  critique: body.critique !== false,
  direction: body.direction !== false,
  requestReview: body.requestReview !== false,
  lang: body.lang === 'en' ? 'en' : 'es',
  startedAt: Date.now(),
} }];`;

const ORCH_GATE = `// Reúne las 3 etapas del Studio y decide si la pieza puede seguir.
const ask = $('Normalizar Pedido').first().json;
const pick = (n) => { const r = $(n).first().json || {}; return { code: r.statusCode || 0, body: r.body || {} }; };
const i = pick('Studio · 1 Interpretar Pedido');
const d = pick('Studio · 2 Dossier Cognitivo');
const p = pick('Studio · 3 Producir Pieza');
const produced = p.code === 200 && !!p.body.ok && !!p.body.assetId;
const gov = p.body.governance || { blocks: 0, warns: 0, findings: [] };
const dossier = d.body.dossier || null;
return [{ json: {
  ok: produced,
  clean: produced && gov.blocks === 0,
  assetId: p.body.assetId || '',
  title: p.body.title || '',
  type: p.body.type || '',
  brief: i.body.brief || null,
  dossier,
  evaluation: p.body.evaluation || null,
  governance: gov,
  memorable: p.body.memorable || '',
  missing: p.body.missing || [],
  steps: p.body.steps || [],
  timings: { interpret: i.body.ms || 0, dossier: d.body.ms || 0, produce: p.body.ms || 0 },
  error: produced ? '' : (p.body.error || d.body.error || i.body.error || ('Studio HTTP ' + p.code)),
  render: ask.render, direction: ask.direction, requestReview: ask.requestReview, request: ask.request,
} }];`;

const ORCH_DIRECTION_PAYLOAD = `// Paquete que recibe el AI Prompt Architect 14D (vía Execute Workflow).
const g = $('Gate de Compliance & Calidad').first().json;
const angle = g.dossier && g.dossier.angles ? g.dossier.angles[g.dossier.selectedAngle || 0] : null;
return [{ json: {
  source: 'orchestrator',
  assetId: g.assetId,
  render: g.render,
  instruction: 'Pieza nueva del Orquestador: "' + g.title + '". Ajusta la dirección 14D (foto, maquetación y voz) a su lectura comercial'
    + (angle ? ' y al ángulo "' + angle.name + '" (' + angle.lens + ')' : '')
    + (g.dossier && g.dossier.visualDirection ? '. Dirección visual del dossier: ' + String(g.dossier.visualDirection).slice(0, 420) : '') + '.',
} }];`;

const ORCH_FINAL = `// Dossier final del Orquestador (Webhook JSON + Chat de n8n).
const g = $('Gate de Compliance & Calidad').first().json;
const ran = (n) => { try { return $(n).isExecuted ? ($(n).first().json || {}) : null; } catch (e) { return null; } };
const arch = ran('Ejecutar · AI Prompt Architect 14D');
const rev = ran('Studio · 5 Enviar a Revisión Humana');
const revBody = rev ? (rev.body || rev) : null;
const ev = g.evaluation || {};
const angle = g.dossier && g.dossier.angles ? g.dossier.angles[g.dossier.selectedAngle || 0] : null;
const media = arch && arch.media ? arch.media : null;
const mediaUrl = media ? (media.mediaUrl || media.imageUrl || '') : '';
const lines = [
  '### 🧭 Orquestador · pieza lista para revisión',
  '**Pieza:** ' + g.title + ' (\`' + g.assetId + '\` · ' + g.type + ')',
  g.brief ? '**Brief:** ' + (g.brief.objective || g.request) : '',
  angle ? '**Ángulo elegido:** ' + angle.name + ' · ' + angle.hook : '',
  '**Pasos del motor:** ' + (g.steps.map((s) => s.step).join(' → ') || 'produce'),
  ev.verdict ? '**Consejo crítico:** ' + ev.verdict + (ev.average ? ' · promedio ' + ev.average + '/5' : '') + (ev.improved ? ' · reescrita automáticamente' : '') : '',
  '**Compliance:** ' + g.governance.blocks + ' bloqueos · ' + g.governance.warns + ' avisos',
  g.memorable ? '**Lo memorable:** ' + g.memorable : '',
  arch ? '**Dirección 14D:** ' + (arch.summaryEs || arch.status || 'aplicada') + (mediaUrl ? ' · media: ' + mediaUrl : '') : '**Dirección 14D:** omitida',
  revBody && revBody.ok ? '**Estado:** En revisión en el Studio (hash \`' + revBody.hash + '\`)' : '**Estado:** borrador en el Studio',
  g.missing && g.missing.length ? '**Faltan datos verificados:** ' + g.missing.join(', ') : '',
  '',
  '**Siguiente paso:** aprobar con \`POST /webhook/supreme-roofing-approve\` \`{ "assetId": "' + g.assetId + '", "approver": "Polar", "dispatchChannel": "instagram", "crm": true }\` → Publish Router → CRM Handoff.',
].filter(Boolean);
const md = lines.join('\\n');
return [{ json: {
  ok: true,
  workflow: 'Supreme Roofing — Orquestador Maestro',
  status: revBody && revBody.ok ? 'in_review' : 'draft',
  assetId: g.assetId, title: g.title, type: g.type,
  evaluation: ev, governance: g.governance,
  direction: arch ? { status: arch.status || '', changes: (arch.changes || []).length, renderKind: arch.renderKind || g.render, mediaUrl } : null,
  totalMs: Date.now() - $('Normalizar Pedido').first().json.startedAt,
  output: md,
  text: md,
} }];`;

const ORCH_BLOCKED = `// La pieza se generó pero tiene bloqueos de compliance: queda como borrador para edición humana.
const g = $('Gate de Compliance & Calidad').first().json;
const md = [
  '### ⛔ Orquestador · frenado por compliance',
  '**Pieza:** ' + g.title + ' (\`' + g.assetId + '\`) quedó como borrador en el Studio.',
  ...g.governance.findings.map((f) => '- ' + f.severity.toUpperCase() + ' · ' + f.label + ': "' + f.match + '" en ' + f.section),
  'Corrígela en el Studio (o pide una revisión) y vuelve a lanzarla.',
].join('\\n');
return [{ json: { ok: false, workflow: 'Supreme Roofing — Orquestador Maestro', status: 'blocked', assetId: g.assetId, governance: g.governance, output: md, text: md } }];`;

const ORCH_FAILED = `// El Studio no pudo producir la pieza.
const g = $('Gate de Compliance & Calidad').first().json;
const md = '### ⛔ Orquestador · el Studio no produjo la pieza\\n' + g.error + '\\nRevisa que el Studio (puerto 9920) esté encendido y que DeepSeek responda.';
return [{ json: { ok: false, workflow: 'Supreme Roofing — Orquestador Maestro', status: 'failed', error: g.error, output: md, text: md } }];`;

const WEEK_STICKY = `## Supreme Roofing — Marketing Minds · Week Desk

This mind does **not** post.

Every **Monday 07:00 America/Chicago** (or \`POST /webhook/supreme-roofing/week\`):

1. Reads Studio \`GET /api/ecosystem\` — queue, memory, database counts, this week's board.
2. DeepSeek lays out 4–6 IG / TikTok / YouTube slots from **approved** pieces only.
3. Writes the line with \`POST /api/week/plan\`. Polar still **Approves**, then **Turn on** in Posting queue.

License IL **#104.018326**. No invented reviews, jobs, or revenue. DNC never belongs in a caption.`;

const WEEK_COMPACT = `const r = $input.first().json || {};
const eco = r.body || r;
const ready = ((eco.queue && eco.queue.ready) || []).map((a) => ({ id: a.id, title: a.title, channel: a.channel, type: a.type }));
const fila = ((eco.queue && eco.queue.fila) || []).map((a) => ({ id: a.assetId, title: a.title, channel: a.channel, date: a.date, time: a.time, status: a.status }));
const memory = (eco.memory || []).slice(0, 8).map((m) => (m.kind || '') + ': ' + String(m.text || '').slice(0, 180));
return [{ json: {
  system: 'You are the week desk for Supreme Roofing LLC, Palatine IL, license 104.018326. Return ONLY JSON {"slots":[{"assetId":"AST-…","channel":"instagram|tiktok|youtube","ymd":"YYYY-MM-DD","hm":"HH:MM","why":"short"}]}. Use only assetIds from ready[]. Prefer 4-6 slots Mon-Sat America/Chicago. Never invent jobs, reviews, or revenue. Never include DNC or phone spam. If ready is empty return {"slots":[]}.',
  user: JSON.stringify({ timezone: 'America/Chicago', weekStart: eco.week && eco.week.start, ready, alreadyQueued: fila, memory, license: '104.018326' }),
} }];`;

const WEEK_DEEPSEEK_BODY = `={{ JSON.stringify({ model: 'deepseek-chat', messages: [{ role: 'system', content: $json.system }, { role: 'user', content: $json.user }], temperature: 0.25 }) }}`;

const WEEK_PARSE = `const raw = $input.first().json || {};
const body = raw.body || raw;
const text = String((body.choices && body.choices[0] && body.choices[0].message && body.choices[0].message.content) || body.text || '');
let slots = [];
try {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  const parsed = JSON.parse(start >= 0 && end > start ? text.slice(start, end + 1) : '{}');
  slots = Array.isArray(parsed.slots) ? parsed.slots : [];
} catch (e) { slots = []; }
return [{ json: { slots, fallback: !slots.length, excerpt: text.slice(0, 400) } }];`;

const REVIEW_STICKY = `## Supreme Roofing — Network reviewer

This mind does **not** post.

Every day at **09:30 America/Chicago** (or \`POST /webhook/supreme-roofing/network\`):

1. Studio scores local MP4/PNG: thumbnail, first frame, dark open, hook, license.
2. Pulls **real** views only if an insights connector, YouTube key, or Instagram token answers.
3. Sentiment only from real comments. Never invented.

License IL **#104.018326**. Polar still decides what to recut.`;

const REVIEW_BRIEF = `const r = $input.first().json || {};
const body = r.body || r;
const s = body.summary || {};
const md = [
  '### Network reviewer',
  (body.note || ''),
  'Pieces ' + (s.pieces || 0) + ' · views known ' + (s.viewsKnown || 0) + ' · low viewed ' + (s.lowViewed || 0) + ' · watch risk ' + (s.watchRisk || 0),
  'Sentiment: ' + (s.sentiment || 'unavailable') + ' (comments only, never guessed).',
  'Nothing is posted from this mind.',
].join('\\n');
return [{ json: { ok: true, workflow: 'Supreme Roofing — Network reviewer', summary: s, output: md, text: md } }];`;

const WEEK_RECEIPT = `const plan = $('Parse week JSON').first().json;
const wrote = (() => { try { return $('Write week into Studio').first().json; } catch (e) { return {}; } })();
const fall = (() => { try { return $('Line up approved fallback').first().json; } catch (e) { return {}; } })();
const body = (wrote.body || fall.body || wrote || fall);
const n = (body && body.added) || (plan.slots || []).length;
const md = [
  '### Week desk',
  plan.fallback ? 'DeepSeek did not return slots. Studio lined up approved pieces on the default timer.' : ('Wrote ' + n + ' slots into the posting queue.'),
  'Nothing posts until Polar turns the queue on.',
  'License IL #104.018326.',
].join('\\n');
return [{ json: { ok: true, workflow: 'Supreme Roofing — Marketing Minds · Week Desk', added: n, fallback: !!plan.fallback, output: md, text: md } }];`;

const orchChat = (name, position) => ({
  ...chatTrigger(name, position),
  parameters: {
    public: false,
    availableInChat: true,
    agentName: 'Supreme Roofing · Orquestador',
    agentDescription: 'Escribe un pedido y el sistema completo lo produce: brief, dossier, redacción, crítica, dirección 14D, render y revisión humana.',
    options: { responseMode: 'lastNode' },
  },
});

export function supremeTemplates({ studioUrl, ids = {} }) {
  const studio = String(studioUrl || 'http://host.docker.internal:9920').replace(/\/+$/, '');
  const promptsId = ids.prompts || 'srPromptDirect01';
  const engineRun = `${studio}/api/engine/run`;
  return [
    {
      key: 'prompts',
      name: 'Supreme Roofing — AI Prompt Architect & Media Factory',
      description: 'Workflow insignia con Chat nativo, Manual Trigger, Webhooks, Agente DeepSeek 14D + 2 Tools, Guardrails IL #104.018326, Router .PNG/.MP4/Prompt y Human Approval Gate.',
      nodes: [
        sticky('Blueprint · Supreme Roofing 14D', STICKY_MASTER, [-540, 80], 480, 560, 5),
        sticky('Etapa 01-02 · Agente IA + Tools', STICKY_ARCHITECT, [740, -140], 760, 210, 4),
        sticky('Etapa 03 · Guardrails IL #104.018326', STICKY_GUARDRAILS, [1540, -140], 680, 210, 6),
        sticky('Etapa 04 · Router .PNG / .MP4 / Dossier', STICKY_RENDER, [2260, -140], 760, 210, 3),

        chatTrigger('Chat Director (n8n Chat)', [0, 100]),
        manualTrigger('Manual Test Run', [0, 280]),
        webhook('Webhook — Prompt & Media Factory', 'supreme-roofing-factory', 'POST', [0, 460]),
        webhook('Webhook — Human Approval Gate', 'supreme-roofing-approve', 'POST', [0, 660]),
        execTrigger('Desde Orquestador (Execute Workflow)', [0, 840]),

        code('Normalize Trigger & Intent', CODE_NORMALIZE, [280, 360]),
        ifBool('IF — Human Approval Gate?', '={{ $json.isApprove }}', [520, 360]),

        // Human Approval Gate lane (bottom)
        httpReq('Approve Cryptographic Hash (Studio)', 'POST', `={{ '${studio}/api/assets/' + encodeURIComponent($json.assetId) + '/approve' }}`, [780, 640], '={{ JSON.stringify({ approver: $json.approver, decision: $json.approvalDecision, note: $json.approvalNote }) }}', 20000),
        ifBool('IF — Dispatch After Approval?', '={{ !!$(\'Normalize Trigger & Intent\').first().json.dispatchChannel && !!($json.body && $json.body.ok) }}', [1040, 640]),
        httpReq('Dispatch Approved Asset', 'POST', `${studio}/api/launch/publish`, [1300, 560], '={{ JSON.stringify({ assetId: $(\'Normalize Trigger & Intent\').first().json.assetId, channel: $(\'Normalize Trigger & Intent\').first().json.dispatchChannel }) }}', 30000),
        ifBool('IF — Also CRM Handoff?', "={{ $('Normalize Trigger & Intent').first().json.crmHandoff && !!($('Approve Cryptographic Hash (Studio)').first().json.body || {}).ok }}", [1540, 640]),
        httpReq('Handoff to CRM Workflow', 'POST', `${studio}/api/launch/crm`, [1780, 560], '={{ JSON.stringify({ assetId: $(\'Normalize Trigger & Intent\').first().json.assetId }) }}', 30000),
        code('Compose Approval Receipt', CODE_APPROVAL_RECEIPT, [2020, 640]),

        // Main Prompt Architect & Media Factory lane (top)
        httpReq('Load Studio Context & 14D Spec', 'GET', `={{ '${studio}/api/n8n/context?assetId=' + encodeURIComponent($json.assetId || '') + '&q=' + encodeURIComponent($json.searchQuery || '') }}`, [780, 220], null, 15000),
        code('Prepare Studio 14D Context', CODE_PREP_CONTEXT, [1020, 220]),
        ifBool('IF — Needs AI Architect?', '={{ $json.needsAi }}', [1240, 220]),

        aiAgent('AI — Director de Prompts 14D', '={{ $json.agentPrompt }}', ARCHITECT_SYSTEM, [1480, 120]),
        deepSeekModel('DeepSeek Chat (Architect)', [1400, 360], 0.35),
        codeTool('Tool — Supreme Roofing KB', 'supreme_roofing_kb', 'Consulta hechos verificados de Supreme Roofing LLC (Palatine IL, licencia #104.018326, sistemas TPO/EPDM/Metal y psicología de decisores comerciales).', TOOL_KB_JS, [1560, 360]),
        codeTool('Tool — Catálogo 14 Campos', 'studio_14d_fields_spec', 'Devuelve las reglas exactas de los 14 campos del motor visual, maquetación y locución de Supreme Roofing Studio.', TOOL_FIELDS_JS, [1720, 360]),

        code('Audit Guardrails & Diff 14D', CODE_GUARDRAILS, [1820, 220]),
        ifBool('IF — Guardrails Passed?', '={{ $json.guardrailsOk }}', [2040, 220]),
        code('Compose Guardrail Block', CODE_GUARDRAIL_BLOCK, [2280, 440]),

        httpReq('Save PromptSpec in Studio', 'PATCH', `={{ '${studio}/api/assets/' + encodeURIComponent($json.assetId) + '/prompt' }}`, [2280, 200], '={{ JSON.stringify({ fields: $json.patchFields }) }}', 20000),
        ifBool('IF — Render New Media?', "={{ $('Audit Guardrails & Diff 14D').first().json.renderKind !== 'none' }}", [2520, 200]),
        ifBool('IF — Reel .MP4 or .PNG?', "={{ $('Audit Guardrails & Diff 14D').first().json.renderKind === 'mp4' }}", [2740, 120]),

        httpReq('Render Vertical Reel .MP4 + Voice', 'POST', `={{ '${studio}/api/assets/' + encodeURIComponent($('Audit Guardrails & Diff 14D').first().json.assetId) + '/render' }}`, [2980, 40], '={{ JSON.stringify({ kind: "mp4" }) }}', 600000),
        httpReq('Render Architectural .PNG HD', 'POST', `={{ '${studio}/api/assets/' + encodeURIComponent($('Audit Guardrails & Diff 14D').first().json.assetId) + '/render' }}`, [2980, 200], '={{ JSON.stringify({ kind: "png" }) }}', 180000),
        code('Compose Executive Dossier', CODE_DOSSIER, [3240, 240]),
      ],
      connections: {
        'Chat Director (n8n Chat)': { main: [[{ node: 'Normalize Trigger & Intent', type: 'main', index: 0 }]] },
        'Manual Test Run': { main: [[{ node: 'Normalize Trigger & Intent', type: 'main', index: 0 }]] },
        'Webhook — Prompt & Media Factory': { main: [[{ node: 'Normalize Trigger & Intent', type: 'main', index: 0 }]] },
        'Webhook — Human Approval Gate': { main: [[{ node: 'Normalize Trigger & Intent', type: 'main', index: 0 }]] },
        'Desde Orquestador (Execute Workflow)': { main: [[{ node: 'Normalize Trigger & Intent', type: 'main', index: 0 }]] },
        'Normalize Trigger & Intent': { main: [[{ node: 'IF — Human Approval Gate?', type: 'main', index: 0 }]] },
        'IF — Human Approval Gate?': {
          main: [
            [{ node: 'Approve Cryptographic Hash (Studio)', type: 'main', index: 0 }],
            [{ node: 'Load Studio Context & 14D Spec', type: 'main', index: 0 }],
          ],
        },
        'Approve Cryptographic Hash (Studio)': { main: [[{ node: 'IF — Dispatch After Approval?', type: 'main', index: 0 }]] },
        'IF — Dispatch After Approval?': {
          main: [
            [{ node: 'Dispatch Approved Asset', type: 'main', index: 0 }],
            [{ node: 'IF — Also CRM Handoff?', type: 'main', index: 0 }],
          ],
        },
        'Dispatch Approved Asset': { main: [[{ node: 'IF — Also CRM Handoff?', type: 'main', index: 0 }]] },
        'IF — Also CRM Handoff?': {
          main: [
            [{ node: 'Handoff to CRM Workflow', type: 'main', index: 0 }],
            [{ node: 'Compose Approval Receipt', type: 'main', index: 0 }],
          ],
        },
        'Handoff to CRM Workflow': { main: [[{ node: 'Compose Approval Receipt', type: 'main', index: 0 }]] },

        'Load Studio Context & 14D Spec': { main: [[{ node: 'Prepare Studio 14D Context', type: 'main', index: 0 }]] },
        'Prepare Studio 14D Context': { main: [[{ node: 'IF — Needs AI Architect?', type: 'main', index: 0 }]] },
        'IF — Needs AI Architect?': {
          main: [
            [{ node: 'AI — Director de Prompts 14D', type: 'main', index: 0 }],
            [{ node: 'Audit Guardrails & Diff 14D', type: 'main', index: 0 }],
          ],
        },
        'DeepSeek Chat (Architect)': { ai_languageModel: [[{ node: 'AI — Director de Prompts 14D', type: 'ai_languageModel', index: 0 }]] },
        'Tool — Supreme Roofing KB': { ai_tool: [[{ node: 'AI — Director de Prompts 14D', type: 'ai_tool', index: 0 }]] },
        'Tool — Catálogo 14 Campos': { ai_tool: [[{ node: 'AI — Director de Prompts 14D', type: 'ai_tool', index: 0 }]] },
        'AI — Director de Prompts 14D': { main: [[{ node: 'Audit Guardrails & Diff 14D', type: 'main', index: 0 }]] },

        'Audit Guardrails & Diff 14D': { main: [[{ node: 'IF — Guardrails Passed?', type: 'main', index: 0 }]] },
        'IF — Guardrails Passed?': {
          main: [
            [{ node: 'Save PromptSpec in Studio', type: 'main', index: 0 }],
            [{ node: 'Compose Guardrail Block', type: 'main', index: 0 }],
          ],
        },
        'Save PromptSpec in Studio': { main: [[{ node: 'IF — Render New Media?', type: 'main', index: 0 }]] },
        'IF — Render New Media?': {
          main: [
            [{ node: 'IF — Reel .MP4 or .PNG?', type: 'main', index: 0 }],
            [{ node: 'Compose Executive Dossier', type: 'main', index: 0 }],
          ],
        },
        'IF — Reel .MP4 or .PNG?': {
          main: [
            [{ node: 'Render Vertical Reel .MP4 + Voice', type: 'main', index: 0 }],
            [{ node: 'Render Architectural .PNG HD', type: 'main', index: 0 }],
          ],
        },
        'Render Vertical Reel .MP4 + Voice': { main: [[{ node: 'Compose Executive Dossier', type: 'main', index: 0 }]] },
        'Render Architectural .PNG HD': { main: [[{ node: 'Compose Executive Dossier', type: 'main', index: 0 }]] },
      },
      settings: SETTINGS,
    },
    {
      key: 'publish',
      name: 'Supreme Roofing — Publish Router',
      description: 'Valida IL #104.018326 y publica solo en Instagram, TikTok y YouTube. LinkedIn, Facebook y Telegram están fuera.',
      nodes: [
        sticky('Blueprint · Publish Router', STICKY_PUBLISH, [-520, 80], 460, 380, 5),
        manualTrigger('Manual Check', [0, 180]),
        webhook('Studio → Publicar', 'supreme-roofing/publish', 'POST', [0, 380]),
        code('Validate License #104.018326 & Gate', VALIDATE_PUBLISH, [280, 280]),
        ifBool('IF — Governance Valid?', '={{ $json.valid }}', [540, 280]),
        httpReq('Verify Media Blob in Studio', 'HEAD', `={{ $json.mediaUrl || '${studio}/api/n8n/ping' }}`, [800, 180], null, 12000),
        switchOn('Switch — Canal', "={{ $('Validate License #104.018326 & Gate').first().json.channel }}", [['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['youtube', 'YouTube']], 'Canal no soportado', [1080, 180]),

        code('Prepare Instagram Graph', PREPARE_IG, [1380, -40]),
        httpReq('Instagram Graph — Create Container', 'POST', "={{ $json.containerUrl }}", [1640, -40], '={{ JSON.stringify($json.graphBody) }}', 60000, 'facebookGraphApi'),
        httpReq('Instagram Graph — Publish', 'POST', "={{ 'https://graph.facebook.com/v21.0/' + $('Prepare Instagram Graph').first().json.igUserId + '/media_publish' }}", [1900, -40], '={{ JSON.stringify({ creation_id: $json.body.id }) }}', 60000, 'facebookGraphApi'),

        code('Prepare TikTok Post', PREPARE_TT, [1380, 200]),
        httpReq('TikTok Content Posting API', 'POST', '={{ $json.tiktokUrl }}', [1640, 200], '={{ JSON.stringify($json.tiktokBody) }}', 60000, 'oAuth2Api'),

        code('Prepare YouTube Short', PREPARE_YT, [1380, 440]),
        httpReq('YouTube Data API', 'POST', '={{ $json.youtubeUrl }}', [1640, 440], '={{ JSON.stringify($json.youtubeBody) }}', 120000, 'youTubeOAuth2Api'),

        code('Compose Publish Receipt', PUBLISH_RECEIPT, [2200, 180]),
        code('Compose Rejection Receipt', PUBLISH_REJECT, [800, 460]),
        code('Compose Unsupported Channel', PUBLISH_UNSUPPORTED, [1380, 680]),
      ],
      connections: {
        'Manual Check': { main: [[{ node: 'Validate License #104.018326 & Gate', type: 'main', index: 0 }]] },
        'Studio → Publicar': { main: [[{ node: 'Validate License #104.018326 & Gate', type: 'main', index: 0 }]] },
        'Validate License #104.018326 & Gate': { main: [[{ node: 'IF — Governance Valid?', type: 'main', index: 0 }]] },
        'IF — Governance Valid?': {
          main: [
            [{ node: 'Verify Media Blob in Studio', type: 'main', index: 0 }],
            [{ node: 'Compose Rejection Receipt', type: 'main', index: 0 }],
          ],
        },
        'Verify Media Blob in Studio': { main: [[{ node: 'Switch — Canal', type: 'main', index: 0 }]] },
        'Switch — Canal': {
          main: [
            [{ node: 'Prepare Instagram Graph', type: 'main', index: 0 }],
            [{ node: 'Prepare TikTok Post', type: 'main', index: 0 }],
            [{ node: 'Prepare YouTube Short', type: 'main', index: 0 }],
            [{ node: 'Compose Unsupported Channel', type: 'main', index: 0 }],
          ],
        },
        'Prepare Instagram Graph': { main: [[{ node: 'Instagram Graph — Create Container', type: 'main', index: 0 }]] },
        'Instagram Graph — Create Container': { main: [[{ node: 'Instagram Graph — Publish', type: 'main', index: 0 }]] },
        'Instagram Graph — Publish': { main: [[{ node: 'Compose Publish Receipt', type: 'main', index: 0 }]] },
        'Prepare TikTok Post': { main: [[{ node: 'TikTok Content Posting API', type: 'main', index: 0 }]] },
        'TikTok Content Posting API': { main: [[{ node: 'Compose Publish Receipt', type: 'main', index: 0 }]] },
        'Prepare YouTube Short': { main: [[{ node: 'YouTube Data API', type: 'main', index: 0 }]] },
        'YouTube Data API': { main: [[{ node: 'Compose Publish Receipt', type: 'main', index: 0 }]] },
      },
      settings: SETTINGS,
    },
    {
      key: 'crm',
      name: 'Supreme Roofing — CRM Handoff',
      description: 'Valida piezas comerciales aprobadas, genera nota táctica SDR con DeepSeek y entrega ficha lista para GoHighLevel.',
      nodes: [
        sticky('Blueprint · B2B Sales & CRM', STICKY_CRM, [-460, 120], 410, 300, 4),
        manualTrigger('Manual CRM Check', [0, 180]),
        webhook('Studio → CRM', 'supreme-roofing/crm', 'POST', [0, 380]),
        code('Validate Approved B2B Piece', VALIDATE_CRM, [260, 280]),
        ifBool('IF — Approved for Sales?', '={{ $json.ok }}', [500, 280]),
        aiAgent(
          'AI — Tactical SDR Coaching Note',
          '={{ "Pieza: " + $json.title + "\\nAudiencia: " + $json.audience + "\\nApertura: " + $json.opener + "\\nCuerpo: " + $json.body + "\\nCTA: " + $json.nextStep }}',
          'Eres el Director Comercial B2B de Supreme Roofing LLC (Palatine, IL · Licencia #104.018326). Redacta en español en máximo 3 viñetas cortas una nota táctica para el ejecutivo de cuentas: (1) qué dolor real del Property Manager/Dueño atacar en los primeros 15 segundos, (2) qué objeción anticipar, y (3) cómo cerrar agendando la inspección gratuita con reporte fotográfico.',
          [760, 160],
        ),
        deepSeekModel('DeepSeek Chat (CRM)', [760, 380], 0.4),
        code('Build GoHighLevel Opportunity Card', CRM_BUILD_CARD, [1060, 160]),
        code('Compose CRM Rejection', CRM_REJECT, [760, 520]),
      ],
      connections: {
        'Manual CRM Check': { main: [[{ node: 'Validate Approved B2B Piece', type: 'main', index: 0 }]] },
        'Studio → CRM': { main: [[{ node: 'Validate Approved B2B Piece', type: 'main', index: 0 }]] },
        'Validate Approved B2B Piece': { main: [[{ node: 'IF — Approved for Sales?', type: 'main', index: 0 }]] },
        'IF — Approved for Sales?': {
          main: [
            [{ node: 'AI — Tactical SDR Coaching Note', type: 'main', index: 0 }],
            [{ node: 'Compose CRM Rejection', type: 'main', index: 0 }],
          ],
        },
        'DeepSeek Chat (CRM)': { ai_languageModel: [[{ node: 'AI — Tactical SDR Coaching Note', type: 'ai_languageModel', index: 0 }]] },
        'AI — Tactical SDR Coaching Note': { main: [[{ node: 'Build GoHighLevel Opportunity Card', type: 'main', index: 0 }]] },
      },
      settings: SETTINGS,
    },
    {
      key: 'digest',
      name: 'Supreme Roofing — Daily Launch Digest',
      description: 'Cada mañana (08:00 Illinois) o vía Webhook lee la cola real del Studio y redacta con DeepSeek el resumen ejecutivo del día.',
      nodes: [
        sticky('Blueprint · Daily Digest', STICKY_DIGEST, [-460, 120], 410, 280, 3),
        {
          id: uuid(),
          name: 'Cada mañana 08:00 IL',
          type: 'n8n-nodes-base.scheduleTrigger',
          typeVersion: 1.2,
          position: [0, 180],
          parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 8 * * *' }] } },
        },
        webhook('Pedir resumen', 'supreme-roofing/digest', 'GET', [0, 380]),
        httpReq('Leer calendario del Studio', 'GET', `${studio}/api/n8n/digest`, [260, 280], null, 15000),
        code('Parse Calendar Snapshot', DIGEST_PARSE, [500, 280]),
        aiAgent(
          'AI — Executive Morning Brief',
          '={{ JSON.stringify($json, null, 2) }}',
          'Eres el Jefe de Operaciones de Marketing de Supreme Roofing LLC (Palatine, IL). Con el snapshot JSON del calendario del Studio, redacta un parte matutino ejecutivo en español claro (máximo 9 líneas): fecha, entregas agendadas hoy, piezas aprobadas listas para lanzar, piezas esperando aprobación humana (awaitingReview, nómbralas), envíos bloqueados/fallidos, salud del Motor de Funciones IA (engine: llamadas vía n8n vs respaldo directo) y la prioridad #1 recomendada para hoy.',
          [740, 200],
        ),
        deepSeekModel('DeepSeek Chat (Digest)', [740, 420], 0.3),
        code('Format Operations Digest', DIGEST_FINAL, [1040, 200]),
      ],
      connections: {
        'Cada mañana 08:00 IL': { main: [[{ node: 'Leer calendario del Studio', type: 'main', index: 0 }]] },
        'Pedir resumen': { main: [[{ node: 'Leer calendario del Studio', type: 'main', index: 0 }]] },
        'Leer calendario del Studio': { main: [[{ node: 'Parse Calendar Snapshot', type: 'main', index: 0 }]] },
        'Parse Calendar Snapshot': { main: [[{ node: 'AI — Executive Morning Brief', type: 'main', index: 0 }]] },
        'DeepSeek Chat (Digest)': { ai_languageModel: [[{ node: 'AI — Executive Morning Brief', type: 'ai_languageModel', index: 0 }]] },
        'AI — Executive Morning Brief': { main: [[{ node: 'Format Operations Digest', type: 'main', index: 0 }]] },
      },
      settings: SETTINGS,
    },
    {
      key: 'engine',
      name: 'Supreme Roofing — Motor de Funciones IA',
      description: 'Ejecuta los prompts de las 13 funciones IA del Studio (interpretar, dossier, redactar, crítica, mejora, revisar, convertir, investigar, series…) con perfil editable por función, DeepSeek, validación y reintento.',
      nodes: [
        sticky('Blueprint · Motor de Funciones IA', STICKY_ENGINE, [-620, 0], 560, 640, 5),
        sticky('Dirigir los prompts', STICKY_ENGINE_EDIT, [480, -260], 420, 220, 4),
        sticky('Validación + reintento', STICKY_ENGINE_GUARD, [1320, -260], 420, 200, 6),

        webhook('Studio → Motor de Funciones', 'supreme-roofing/engine', 'POST', [0, 200]),
        manualTrigger('Prueba manual (interpret)', [0, 400]),
        code('Normalizar Llamada del Studio', ENGINE_NORMALIZE, [240, 300]),
        code('Catálogo de Funciones (editable)', ENGINE_CATALOG, [480, 300]),
        switchOn('Router por Carril', '={{ $json.stage }}', [
          ['entender', 'Entender'],
          ['estrategia', 'Estrategia'],
          ['redaccion', 'Redacción'],
          ['critica', 'Crítica'],
          ['investigacion', 'Investigación'],
        ], 'Libre', [720, 300]),
        deepSeekHttp('DeepSeek · Entender', '={{ JSON.stringify($json.request) }}', [980, 0]),
        deepSeekHttp('DeepSeek · Estrategia', '={{ JSON.stringify($json.request) }}', [980, 160]),
        deepSeekHttp('DeepSeek · Redacción', '={{ JSON.stringify($json.request) }}', [980, 320]),
        deepSeekHttp('DeepSeek · Crítica', '={{ JSON.stringify($json.request) }}', [980, 480]),
        deepSeekHttp('DeepSeek · Investigación', '={{ JSON.stringify($json.request) }}', [980, 640]),
        deepSeekHttp('DeepSeek · Libre', '={{ JSON.stringify($json.request) }}', [980, 800]),
        code('Validar Respuesta & Guardrails', engineGuard(false), [1260, 400]),
        ifBool('IF — ¿Respuesta válida?', '={{ $json.ok }}', [1500, 400]),
        deepSeekHttp('DeepSeek · Reintento Estricto', "={{ JSON.stringify($('Catálogo de Funciones (editable)').first().json.retryRequest) }}", [1740, 560]),
        code('Validar Reintento', engineGuard(true), [1980, 560]),
        code('Respuesta al Studio', ENGINE_RESPOND, [2220, 400]),
      ],
      connections: {
        'Studio → Motor de Funciones': { main: [[{ node: 'Normalizar Llamada del Studio', type: 'main', index: 0 }]] },
        'Prueba manual (interpret)': { main: [[{ node: 'Normalizar Llamada del Studio', type: 'main', index: 0 }]] },
        'Normalizar Llamada del Studio': { main: [[{ node: 'Catálogo de Funciones (editable)', type: 'main', index: 0 }]] },
        'Catálogo de Funciones (editable)': { main: [[{ node: 'Router por Carril', type: 'main', index: 0 }]] },
        'Router por Carril': {
          main: [
            [{ node: 'DeepSeek · Entender', type: 'main', index: 0 }],
            [{ node: 'DeepSeek · Estrategia', type: 'main', index: 0 }],
            [{ node: 'DeepSeek · Redacción', type: 'main', index: 0 }],
            [{ node: 'DeepSeek · Crítica', type: 'main', index: 0 }],
            [{ node: 'DeepSeek · Investigación', type: 'main', index: 0 }],
            [{ node: 'DeepSeek · Libre', type: 'main', index: 0 }],
          ],
        },
        'DeepSeek · Entender': { main: [[{ node: 'Validar Respuesta & Guardrails', type: 'main', index: 0 }]] },
        'DeepSeek · Estrategia': { main: [[{ node: 'Validar Respuesta & Guardrails', type: 'main', index: 0 }]] },
        'DeepSeek · Redacción': { main: [[{ node: 'Validar Respuesta & Guardrails', type: 'main', index: 0 }]] },
        'DeepSeek · Crítica': { main: [[{ node: 'Validar Respuesta & Guardrails', type: 'main', index: 0 }]] },
        'DeepSeek · Investigación': { main: [[{ node: 'Validar Respuesta & Guardrails', type: 'main', index: 0 }]] },
        'DeepSeek · Libre': { main: [[{ node: 'Validar Respuesta & Guardrails', type: 'main', index: 0 }]] },
        'Validar Respuesta & Guardrails': { main: [[{ node: 'IF — ¿Respuesta válida?', type: 'main', index: 0 }]] },
        'IF — ¿Respuesta válida?': {
          main: [
            [{ node: 'Respuesta al Studio', type: 'main', index: 0 }],
            [{ node: 'DeepSeek · Reintento Estricto', type: 'main', index: 0 }],
          ],
        },
        'DeepSeek · Reintento Estricto': { main: [[{ node: 'Validar Reintento', type: 'main', index: 0 }]] },
        'Validar Reintento': { main: [[{ node: 'Respuesta al Studio', type: 'main', index: 0 }]] },
      },
      settings: SETTINGS,
    },
    {
      key: 'orchestrator',
      name: 'Supreme Roofing — Orquestador Maestro',
      description: 'Une todo: pedido → interpret → dossier → produce (vía Motor de Funciones IA) → gate de compliance → AI Prompt Architect 14D (Execute Workflow) → revisión humana → Publish Router → CRM.',
      nodes: [
        sticky('Blueprint · Orquestador Maestro', STICKY_ORCH, [-640, 0], 580, 520, 5),
        sticky('Cómo usarlo', STICKY_ORCH_USE, [-640, 560], 580, 250, 4),

        orchChat('Chat Orquestador (n8n Chat)', [0, 120]),
        manualTrigger('Prueba manual (solo texto)', [0, 300]),
        webhook('Webhook — Orquestar Pedido', 'supreme-roofing/orchestrate', 'POST', [0, 480]),
        code('Normalizar Pedido', ORCH_NORMALIZE, [240, 300]),

        httpReq('Studio · 1 Interpretar Pedido', 'POST', engineRun, [480, 300], '={{ JSON.stringify({ fn: "interpret", request: $json.request }) }}', 180000),
        httpReq('Studio · 2 Dossier Cognitivo', 'POST', engineRun, [720, 300], "={{ JSON.stringify({ fn: 'prepareBrief', brief: ($json.body || {}).brief, request: $('Normalizar Pedido').first().json.request, lang: $('Normalizar Pedido').first().json.lang }) }}", 240000),
        httpReq('Studio · 3 Producir Pieza', 'POST', engineRun, [960, 300], "={{ JSON.stringify({ fn: 'produce', brief: ($('Studio · 1 Interpretar Pedido').first().json.body || {}).brief, request: $('Normalizar Pedido').first().json.request, dossier: ($json.body || {}).dossier, critique: $('Normalizar Pedido').first().json.critique, tags: ['n8n', 'orquestador'] }) }}", 900000),
        code('Gate de Compliance & Calidad', ORCH_GATE, [1200, 300]),
        ifBool('IF — ¿Pieza producida?', '={{ $json.ok }}', [1440, 300]),
        code('Reporte de Fallo', ORCH_FAILED, [1680, 520]),
        ifBool('IF — ¿0 bloqueos de compliance?', '={{ $json.clean }}', [1680, 200]),
        code('Reporte de Bloqueo', ORCH_BLOCKED, [1920, 380]),
        ifBool('IF — ¿Dirección visual 14D?', '={{ $json.direction }}', [1920, 120]),
        code('Paquete para Prompt Architect', ORCH_DIRECTION_PAYLOAD, [2160, 0]),
        execWorkflow('Ejecutar · AI Prompt Architect 14D', promptsId, [2400, 0]),
        httpReq('Studio · 5 Enviar a Revisión Humana', 'POST', `={{ '${studio}/api/assets/' + encodeURIComponent($('Gate de Compliance & Calidad').first().json.assetId) + '/review' }}`, [2640, 160], "={{ JSON.stringify({ on: $('Gate de Compliance & Calidad').first().json.requestReview }) }}", 20000),
        code('Dossier del Orquestador', ORCH_FINAL, [2880, 160]),
      ],
      connections: {
        'Chat Orquestador (n8n Chat)': { main: [[{ node: 'Normalizar Pedido', type: 'main', index: 0 }]] },
        'Prueba manual (solo texto)': { main: [[{ node: 'Normalizar Pedido', type: 'main', index: 0 }]] },
        'Webhook — Orquestar Pedido': { main: [[{ node: 'Normalizar Pedido', type: 'main', index: 0 }]] },
        'Normalizar Pedido': { main: [[{ node: 'Studio · 1 Interpretar Pedido', type: 'main', index: 0 }]] },
        'Studio · 1 Interpretar Pedido': { main: [[{ node: 'Studio · 2 Dossier Cognitivo', type: 'main', index: 0 }]] },
        'Studio · 2 Dossier Cognitivo': { main: [[{ node: 'Studio · 3 Producir Pieza', type: 'main', index: 0 }]] },
        'Studio · 3 Producir Pieza': { main: [[{ node: 'Gate de Compliance & Calidad', type: 'main', index: 0 }]] },
        'Gate de Compliance & Calidad': { main: [[{ node: 'IF — ¿Pieza producida?', type: 'main', index: 0 }]] },
        'IF — ¿Pieza producida?': {
          main: [
            [{ node: 'IF — ¿0 bloqueos de compliance?', type: 'main', index: 0 }],
            [{ node: 'Reporte de Fallo', type: 'main', index: 0 }],
          ],
        },
        'IF — ¿0 bloqueos de compliance?': {
          main: [
            [{ node: 'IF — ¿Dirección visual 14D?', type: 'main', index: 0 }],
            [{ node: 'Reporte de Bloqueo', type: 'main', index: 0 }],
          ],
        },
        'IF — ¿Dirección visual 14D?': {
          main: [
            [{ node: 'Paquete para Prompt Architect', type: 'main', index: 0 }],
            [{ node: 'Studio · 5 Enviar a Revisión Humana', type: 'main', index: 0 }],
          ],
        },
        'Paquete para Prompt Architect': { main: [[{ node: 'Ejecutar · AI Prompt Architect 14D', type: 'main', index: 0 }]] },
        'Ejecutar · AI Prompt Architect 14D': { main: [[{ node: 'Studio · 5 Enviar a Revisión Humana', type: 'main', index: 0 }]] },
        'Studio · 5 Enviar a Revisión Humana': { main: [[{ node: 'Dossier del Orquestador', type: 'main', index: 0 }]] },
      },
      settings: SETTINGS,
    },
    {
      key: 'week',
      name: 'Supreme Roofing — Marketing Minds · Week Desk',
      description: 'Monday 07:00 America/Chicago. Reads Studio memory, database and the posting queue. Lays out the week of IG/TT/YT scripts. Never posts. Polar still approves and turns the timer on.',
      nodes: [
        sticky('Blueprint · Week Desk', WEEK_STICKY, [-560, 40], 500, 420, 5),
        {
          id: uuid(),
          name: 'Monday 07:00 Chicago',
          type: 'n8n-nodes-base.scheduleTrigger',
          typeVersion: 1.2,
          position: [0, 160],
          parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 7 * * 1' }] } },
        },
        webhook('Studio → Week Desk', 'supreme-roofing/week', 'POST', [0, 360]),
        manualTrigger('Run week now', [0, 540]),
        httpReq('Load Studio ecosystem', 'GET', `${studio}/api/ecosystem`, [280, 300], null, 20000),
        code('Compact the week', WEEK_COMPACT, [560, 300]),
        deepSeekHttp('DeepSeek · Week editor', WEEK_DEEPSEEK_BODY, [840, 300]),
        code('Parse week JSON', WEEK_PARSE, [1120, 300]),
        ifBool('IF — Has a plan?', '={{ !$json.fallback }}', [1400, 300]),
        httpReq('Write week into Studio', 'POST', `${studio}/api/week/plan`, [1680, 180], '={{ JSON.stringify({ slots: $json.slots, source: "n8n-week-desk" }) }}', 20000),
        httpReq('Line up approved fallback', 'POST', `${studio}/api/week/plan`, [1680, 420], '={{ JSON.stringify({ fallback: true, source: "n8n-week-desk" }) }}', 20000),
        code('Compose week receipt', WEEK_RECEIPT, [1960, 300]),
      ],
      connections: {
        'Monday 07:00 Chicago': { main: [[{ node: 'Load Studio ecosystem', type: 'main', index: 0 }]] },
        'Studio → Week Desk': { main: [[{ node: 'Load Studio ecosystem', type: 'main', index: 0 }]] },
        'Run week now': { main: [[{ node: 'Load Studio ecosystem', type: 'main', index: 0 }]] },
        'Load Studio ecosystem': { main: [[{ node: 'Compact the week', type: 'main', index: 0 }]] },
        'Compact the week': { main: [[{ node: 'DeepSeek · Week editor', type: 'main', index: 0 }]] },
        'DeepSeek · Week editor': { main: [[{ node: 'Parse week JSON', type: 'main', index: 0 }]] },
        'Parse week JSON': { main: [[{ node: 'IF — Has a plan?', type: 'main', index: 0 }]] },
        'IF — Has a plan?': {
          main: [
            [{ node: 'Write week into Studio', type: 'main', index: 0 }],
            [{ node: 'Line up approved fallback', type: 'main', index: 0 }],
          ],
        },
        'Write week into Studio': { main: [[{ node: 'Compose week receipt', type: 'main', index: 0 }]] },
        'Line up approved fallback': { main: [[{ node: 'Compose week receipt', type: 'main', index: 0 }]] },
      },
      settings: SETTINGS,
    },
    {
      key: 'review',
      name: 'Supreme Roofing — Network reviewer',
      description: '09:30 America/Chicago. Scores thumbnails, first frames and watch-risk from Studio files. Pulls live views only from connected insights. Never posts.',
      nodes: [
        sticky('Blueprint · Network reviewer', REVIEW_STICKY, [-560, 40], 500, 400, 6),
        {
          id: uuid(),
          name: 'Daily 09:30 Chicago',
          type: 'n8n-nodes-base.scheduleTrigger',
          typeVersion: 1.2,
          position: [0, 160],
          parameters: { rule: { interval: [{ field: 'cronExpression', expression: '30 9 * * *' }] } },
        },
        webhook('Studio → Network reviewer', 'supreme-roofing/network', 'POST', [0, 360]),
        manualTrigger('Review now', [0, 540]),
        httpReq('Run Studio review', 'POST', `${studio}/api/network/review`, [280, 300], '={{ JSON.stringify({ source: "n8n-network-reviewer" }) }}', 120000),
        code('Compose review brief', REVIEW_BRIEF, [560, 300]),
      ],
      connections: {
        'Daily 09:30 Chicago': { main: [[{ node: 'Run Studio review', type: 'main', index: 0 }]] },
        'Studio → Network reviewer': { main: [[{ node: 'Run Studio review', type: 'main', index: 0 }]] },
        'Review now': { main: [[{ node: 'Run Studio review', type: 'main', index: 0 }]] },
        'Run Studio review': { main: [[{ node: 'Compose review brief', type: 'main', index: 0 }]] },
      },
      settings: SETTINGS,
    },
    {
      key: 'auditor',
      name: 'Supreme Roofing — Quality auditor',
      description: 'Observer. DeepSeek + Studio /api/n8n/audit. Blocks deformed 14D, illegal claims, house-default dusk TPO. Never posts.',
      nodes: [
        sticky('Blueprint · Auditor', `## Quality auditor
Observer of the twelve. Nothing deformed reaches Polar as "ready".
Calls Studio \`POST /api/n8n/audit\`. DeepSeek second-looks the issues.
Does not publish. Tag \`supreme-roofing\`.`, [-520, 40], 460, 280, 6),
        webhook('Studio → Auditor', 'supreme-roofing/auditor', 'POST', [0, 240]),
        manualTrigger('Audit now', [0, 420]),
        httpReq('Run Studio audit', 'POST', `${studio}/api/n8n/audit`, [280, 280], '={{ JSON.stringify({ assetId: ($json.body || $json).assetId, source: "n8n-auditor" }) }}', 120000),
        code('Auditor receipt', `const r = $input.first().json || {};
const b = r.body || r;
const g = b.gate || {};
const md = ['### Quality auditor', g.ok ? 'PASS' : 'BLOCK', 'Score ' + (g.score || 0), (g.issues || []).map((i) => '- ' + i.severity + ': ' + i.label).join('\\n') || 'No issues'].join('\\n');
return [{ json: { ok: !!g.ok, workflow: 'Supreme Roofing — Quality auditor', gate: g, output: md, text: md } }];`, [560, 280]),
      ],
      connections: {
        'Studio → Auditor': { main: [[{ node: 'Run Studio audit', type: 'main', index: 0 }]] },
        'Audit now': { main: [[{ node: 'Run Studio audit', type: 'main', index: 0 }]] },
        'Run Studio audit': { main: [[{ node: 'Auditor receipt', type: 'main', index: 0 }]] },
      },
      settings: SETTINGS,
    },
    {
      key: 'sight',
      name: 'Supreme Roofing — Sight · OCR',
      description: 'Looks at the PNG/MP4. Brightness, OCR lettering in the photo, purpose vs 14 fields. High visual standard. Never posts.',
      nodes: [
        sticky('Blueprint · Sight', `## Sight · OCR
Sees the artwork. If Tesseract reads letters in the photograph, the piece fails.
FFmpeg checks dark opens. Purpose must match the 14 fields.
Studio \`POST /api/n8n/sight\`.`, [-520, 40], 460, 260, 4),
        webhook('Studio → Sight', 'supreme-roofing/sight', 'POST', [0, 240]),
        manualTrigger('Look now', [0, 420]),
        httpReq('Run Studio sight', 'POST', `${studio}/api/n8n/sight`, [280, 280], '={{ JSON.stringify({ assetId: ($json.body || $json).assetId, source: "n8n-sight" }) }}', 120000),
        code('Sight receipt', `const r = $input.first().json || {};
const b = r.body || r;
const g = b.gate || {};
const s = g.sight || {};
const md = ['### Sight · OCR', g.ok ? 'PASS' : 'BLOCK', 'Brightness ' + (s.brightness == null ? 'n/a' : s.brightness), s.ocr ? ('OCR: ' + s.ocr) : 'No OCR text', (g.issues || []).map((i) => '- ' + i.label).join('\\n')].join('\\n');
return [{ json: { ok: !!g.ok, workflow: 'Supreme Roofing — Sight · OCR', gate: g, output: md, text: md } }];`, [560, 280]),
      ],
      connections: {
        'Studio → Sight': { main: [[{ node: 'Run Studio sight', type: 'main', index: 0 }]] },
        'Look now': { main: [[{ node: 'Run Studio sight', type: 'main', index: 0 }]] },
        'Run Studio sight': { main: [[{ node: 'Sight receipt', type: 'main', index: 0 }]] },
      },
      settings: SETTINGS,
    },
    {
      key: 'director',
      name: 'Supreme Roofing — Creative director',
      description: 'DeepSeek. Would a Palatine facility director stop scrolling? Scripts, hook, virality, lead-desire. Not storm-chaser hype.',
      nodes: [
        sticky('Blueprint · Director', `## Creative director
Highest standard for scripts and hooks.
Lead: facility director / property manager in Chicagoland. Evidence, not slogans.
Studio \`POST /api/n8n/director\` (DeepSeek inside Studio).`, [-520, 40], 460, 260, 5),
        webhook('Studio → Director', 'supreme-roofing/director', 'POST', [0, 240]),
        manualTrigger('Direct now', [0, 420]),
        httpReq('Run Studio director', 'POST', `${studio}/api/n8n/director`, [280, 280], '={{ JSON.stringify({ assetId: ($json.body || $json).assetId, source: "n8n-director" }) }}', 180000),
        code('Director receipt', `const r = $input.first().json || {};
const b = r.body || r;
const g = b.gate || {};
const d = g.director || {};
const md = ['### Creative director', 'Score ' + (d.score || g.score || 0), d.viral || '', d.leadWant || d.lead || '', d.scriptNote || '', (d.issues || []).map((i) => '- ' + i.label).join('\\n')].join('\\n');
return [{ json: { ok: !!g.ok, workflow: 'Supreme Roofing — Creative director', gate: g, output: md, text: md } }];`, [560, 280]),
      ],
      connections: {
        'Studio → Director': { main: [[{ node: 'Run Studio director', type: 'main', index: 0 }]] },
        'Direct now': { main: [[{ node: 'Run Studio director', type: 'main', index: 0 }]] },
        'Run Studio director': { main: [[{ node: 'Director receipt', type: 'main', index: 0 }]] },
      },
      settings: SETTINGS,
    },
    {
      key: 'meta',
      name: 'Supreme Roofing — Meta observer · learning loop',
      description: 'Watches the other eleven. Reads memory of Approve/Discard. Writes principles. Does not post. Does not turn the queue on.',
      nodes: [
        sticky('Blueprint · Meta', `## Meta observer
Learning loop. Approve = KEEP. Discard = REJECT.
Writes \`memory/*\` kind principle via Studio \`POST /api/n8n/learn\`.
Reads \`GET /api/ecosystem\`. Never publishes.`, [-520, 40], 460, 260, 7),
        webhook('Studio → Meta', 'supreme-roofing/meta', 'POST', [0, 240]),
        manualTrigger('Learn now', [0, 420]),
        httpReq('Load ecosystem', 'GET', `${studio}/api/ecosystem`, [280, 200], null, 20000),
        code('Draft principle', `const eco = ($input.first().json || {}).body || $input.first().json || {};
const mem = (eco.memory || []).slice(0, 8).map((m) => m.kind + ': ' + String(m.text || '').slice(0, 140));
let body = {};
try { body = ($('Studio → Meta').first().json || {}).body || $('Studio → Meta').first().json || {}; } catch (e) { body = {}; }
const text = String(body.text || body.note || '').trim()
  || ('Meta loop. Recent memory:\\n' + mem.join('\\n') + '\\nDo not invent jobs. Queue stays Off unless Polar turns it on.');
return [{ json: { text, assetId: body.assetId || '' } }];`, [560, 280]),
        httpReq('Write principle', 'POST', `${studio}/api/n8n/learn`, [840, 280], '={{ JSON.stringify({ text: $json.text, assetId: $json.assetId, source: "n8n-meta" }) }}', 20000),
        code('Meta receipt', `const r = $input.first().json || {};
const b = r.body || r;
const md = ['### Meta observer', 'Wrote principle ' + (b.memoryId || ''), 'Queue still Off unless Polar turns it on.'].join('\\n');
return [{ json: { ok: true, workflow: 'Supreme Roofing — Meta observer · learning loop', output: md, text: md } }];`, [1120, 280]),
      ],
      connections: {
        'Studio → Meta': { main: [[{ node: 'Load ecosystem', type: 'main', index: 0 }]] },
        'Learn now': { main: [[{ node: 'Load ecosystem', type: 'main', index: 0 }]] },
        'Load ecosystem': { main: [[{ node: 'Draft principle', type: 'main', index: 0 }]] },
        'Draft principle': { main: [[{ node: 'Write principle', type: 'main', index: 0 }]] },
        'Write principle': { main: [[{ node: 'Meta receipt', type: 'main', index: 0 }]] },
      },
      settings: SETTINGS,
    },
  ];
}
