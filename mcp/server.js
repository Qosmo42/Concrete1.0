#!/usr/bin/env node
// Click Recorder MCP server: lets an AI write recordings that people import into the extension.
// No dependencies: MCP over stdio is newline-delimited JSON-RPC.
const fs = require('fs'), os = require('os'), path = require('path'), readline = require('readline');
const { STEP_TYPES, SETTING_KEYS, toProfiles } = require('../format.js');

const FORMAT = fs.readFileSync(path.join(__dirname, '..', 'FORMAT.md'), 'utf8');
const num = { type: 'number' };

const tools = [
  {
    name: 'get_recording_format',
    description: 'How Click Recorder recordings work: step actions, how elements are found by visible text, settings, tips. Read before create_recording.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'create_recording',
    description: '(Beta) Write a Click Recorder recording (e.g. "go to a site, click More, click Delete, confirm") to a .json file the user imports in the extension (Profiles → Import) and plays.',
    inputSchema: {
      type: 'object',
      required: ['name', 'steps'],
      properties: {
        name: { type: 'string', description: 'Profile name shown in the extension' },
        steps: {
          type: 'array',
          items: {
            type: 'object',
            required: ['action'],
            properties: {
              action: { type: 'string', enum: STEP_TYPES },
              url: { type: 'string', description: 'goto: http(s) URL' },
              text: { type: 'string', description: 'Visible text, aria-label or tooltip of the element; for type: the box placeholder/label' },
              selector: { type: 'string', description: 'Optional CSS selector' },
              tag: { type: 'string', description: 'Optional tag to narrow the text search, e.g. button' },
              value: { type: 'string', description: 'type: what to put in the box' },
              wait: { type: 'number', description: 'ms to pause before this step (default 800, goto 0)' },
            },
          },
        },
        settings: { type: 'object', properties: Object.fromEntries(SETTING_KEYS.map(k => [k, num])) },
        output_path: { type: 'string', description: 'Where to write the .json file. Default: the user\'s Downloads folder' },
      },
    },
  },
];

const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'recording';

function call(name, args) {
  if (name === 'get_recording_format') return FORMAT;
  if (name === 'create_recording') {
    const profiles = toProfiles({ profiles: { [args.name]: { steps: args.steps, settings: args.settings } } });
    const downloads = path.join(os.homedir(), 'Downloads');
    let file = path.resolve(args.output_path || path.join(fs.existsSync(downloads) ? downloads : os.homedir(), `${slug(args.name)}.click-recorder.json`));
    if (path.extname(file).toLowerCase() !== '.json') file += '.json'; // never write anything but a .json file
    const json = JSON.stringify({ profiles }, null, 2);
    fs.writeFileSync(file, json);
    const n = Object.values(profiles)[0].clicks.length;
    return `Wrote ${n} steps to ${file}\n\nTell the user: click the Click Recorder icon → Profiles → Import file, pick this file, then press Play.\n\nFile contents (can also be pasted into Import):\n${json}`;
  }
  throw new Error(`Unknown tool: ${name}`);
}

const send = m => process.stdout.write(JSON.stringify(m) + '\n');

readline.createInterface({ input: process.stdin }).on('line', line => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  const { id, method, params } = msg;
  if (id === undefined) return; // notifications need no answer
  const ok = result => send({ jsonrpc: '2.0', id, result });
  if (method === 'initialize') return ok({ protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'click-recorder', version: '1.0.1' } });
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools });
  if (method === 'tools/call') {
    try { return ok({ content: [{ type: 'text', text: call(params?.name, params?.arguments || {}) }] }); }
    catch (e) { return ok({ content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true }); }
  }
  send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
});
