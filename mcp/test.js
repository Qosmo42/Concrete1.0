// Self-check: node mcp/test.js  (talks to server.js the way an AI app would)
const { spawn } = require('child_process'), assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { toProfiles } = require('../format.js');

// format.js
assert.throws(() => toProfiles({ steps: [{ action: 'goto', url: 'javascript:alert(1)' }] }), /http/);
assert.throws(() => toProfiles({ steps: [{ action: 'click' }] }), /text/);
assert.throws(() => toProfiles({ hello: 1 }), /Expected/);
const p = toProfiles({ profiles: { A: { clicks: [{ sel: '#a', wait: 5 }, { sel: 'x', wait: 'bad' }, { type: 'goto', url: 'javascript:x', sel: '', wait: 0 }], settings: { repeat: '3', evil: 1 } } } });
assert.deepStrictEqual(p.A.settings, { repeat: 3 });
assert.strictEqual(p.A.clicks.length, 1);

// server
const out = path.join(os.tmpdir(), `cr-test-${process.pid}.json`);
const srv = spawn(process.execPath, [path.join(__dirname, 'server.js')]);
let buf = '';
const replies = {};
srv.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); replies[m.id] = m; buf = buf.slice(i + 1); } });
const rpc = (id, method, params) => srv.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
rpc(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } });
srv.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
rpc(2, 'tools/list');
rpc(3, 'tools/call', { name: 'create_recording', arguments: { name: 'Delete chat', output_path: out, settings: { repeat: 2 }, steps: [
  { action: 'goto', url: 'https://example.com/chats' }, { action: 'click', text: 'More options', wait: 1500 },
  { action: 'click', text: 'Delete' }, { action: 'click', text: 'Yes, delete', tag: 'button' } ] } });
rpc(4, 'tools/call', { name: 'create_recording', arguments: { name: 'x', steps: [{ action: 'fly' }] } });
rpc(5, 'nope');

setTimeout(() => {
  srv.kill();
  assert.strictEqual(replies[1].result.serverInfo.name, 'click-recorder');
  assert.deepStrictEqual(replies[2].result.tools.map(t => t.name), ['get_recording_format', 'create_recording']);
  assert.match(replies[3].result.content[0].text, /Wrote 4 steps/);
  const file = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.strictEqual(file.profiles['Delete chat'].clicks[1].text, 'More options');
  assert.strictEqual(file.profiles['Delete chat'].settings.repeat, 2);
  assert.deepStrictEqual(toProfiles(file), file.profiles); // the extension imports it unchanged
  assert.strictEqual(replies[4].result.isError, true);
  assert.strictEqual(replies[5].error.code, -32601);
  fs.unlinkSync(out);
  console.log('all MCP + format checks passed');
}, 1500);
