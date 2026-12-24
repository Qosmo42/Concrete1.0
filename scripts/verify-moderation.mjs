#!/usr/bin/env node
/**
 * 网上柳州 · 内容安全双层审核（本地归一化 + 腾讯云 TMS）与免费改名全链路自动化验证
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { WebSocket } from 'ws';
import {
  createContentModerator,
  buildTencentTc3Headers,
  normalizeTextForModeration,
} from '../server/ContentModeration.mjs';
import { createAuthService, getClientIp } from '../server/AuthService.mjs';
import { createMultiplayerServer } from '../server/MultiplayerServer.mjs';

let passed = 0;
function check(label, cond, detail = '') {
  if (!cond) {
    console.error(`  [FAIL] ${label}${detail ? ` — ${detail}` : ''}`);
    process.exitCode = 1;
    throw new Error(`Assertion failed: ${label}`);
  }
  passed++;
  console.log(`  [PASS] ${label}`);
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function jsonReq(baseUrl, pathname, { method = 'POST', token = '', body = null } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null) headers['Content-Type'] = 'application/json';
  const resp = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const data = await resp.json().catch(() => ({}));
  return { status: resp.status, data };
}

function connectWs(wsUrl, helloMsg) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const messages = [];
    const waiters = [];

    function dispatch(msg) {
      for (let i = 0; i < waiters.length; i++) {
        if (waiters[i].pred(msg)) {
          const w = waiters.splice(i, 1)[0];
          clearTimeout(w.timer);
          w.resolve(msg);
          return;
        }
      }
      messages.push(msg);
    }

    function waitFor(pred, timeoutMs = 4000) {
      for (let i = 0; i < messages.length; i++) {
        if (pred(messages[i])) {
          return Promise.resolve(messages.splice(i, 1)[0]);
        }
      }
      return new Promise((res, rej) => {
        const entry = {
          pred,
          resolve: res,
          timer: setTimeout(() => {
            const idx = waiters.indexOf(entry);
            if (idx >= 0) waiters.splice(idx, 1);
            rej(new Error('WS waitFor timeout'));
          }, timeoutMs),
        };
        waiters.push(entry);
      });
    }

    ws.on('open', () => {
      if (helloMsg) ws.send(JSON.stringify(helloMsg));
    });
    ws.on('message', (raw) => {
      try {
        dispatch(JSON.parse(raw.toString('utf8')));
      } catch {}
    });
    ws.on('error', reject);

    waitFor((m) => m.t === 'welcome')
      .then((welcome) => resolve({ ws, welcome, waitFor, send: (o) => ws.send(JSON.stringify(o)) }))
      .catch(reject);
  });
}

async function runUnitTests() {
  console.log('\n=== 1. Local Normalization, Blocklist Hot-Reload & TC3 TMS Mock ===');
  const tmpDir = makeTempDir('lz-mod-unit-');
  try {
    const norm = normalizeTextForModeration('ＣＡＯ．你\u200B媽！！！');
    check('NFKC + Trad->Simp + Invisible strip', norm.compact === 'cao你妈', norm.compact);

    let tmsCalls = 0;
    let simulateOutage = false;
    const mockFetch = async (url, init) => {
      tmsCalls++;
      if (simulateOutage) throw new Error('Simulated TMS network failure');
      check('TMS URL is https://tms.tencentcloudapi.com/', url === 'https://tms.tencentcloudapi.com/');
      check('TMS TC3 headers complete', Boolean(
        init.headers['X-TC-Action'] === 'TextModeration' &&
        init.headers['X-TC-Version'] === '2020-12-29' &&
        init.headers['X-TC-Region'] === 'ap-guangzhou' &&
        String(init.headers.Authorization || '').startsWith('TC3-HMAC-SHA256 Credential=test_sid/')
      ));
      const reqBody = JSON.parse(init.body);
      const decoded = Buffer.from(reqBody.Content, 'base64').toString('utf8');
      if (decoded.includes('MOCK_POLITY_BLOCK')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            Response: { Suggestion: 'Block', Label: 'Polity', SubLabel: 'Sensitive', Score: 99, RequestId: 'req-1' },
          }),
        };
      }
      if (decoded.includes('MOCK_REVIEW_RISK')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            Response: { Suggestion: 'Review', Label: 'Polity', SubLabel: 'Suspect', Score: 75, RequestId: 'req-2' },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          Response: { Suggestion: 'Pass', Label: 'Normal', Score: 0, RequestId: 'req-ok' },
        }),
      };
    };

    const headersSample = buildTencentTc3Headers({
      secretId: 'AKIDtest',
      secretKey: 'SECRETtest',
      payloadStr: '{"Content":"aGVsbG8="}',
      timestampSec: 1700000000,
    });
    check('TC3 signature format valid', /^TC3-HMAC-SHA256 Credential=AKIDtest\/2023-11-14\/tms\/tc3_request, SignedHeaders=content-type;host;x-tc-action, Signature=[0-9a-f]{64}$/.test(headersSample.Authorization));

    const mod = createContentModerator({
      dataDir: tmpDir,
      env: {
        TMS_SECRET_ID: 'test_sid',
        TMS_SECRET_KEY: 'test_skey',
        TMS_REGION: 'ap-guangzhou',
      },
      fetchImpl: mockFetch,
      logger: { warn() {} },
    });

    // Local profanity variants (should NOT invoke TMS)
    const r1 = await mod.moderateText('操 . 你 . 妈', { scene: 'world_chat' });
    check('Local blocks dot-separated profanity without TMS call', !r1.ok && r1.source === 'local' && tmsCalls === 0);
    const r2 = await mod.moderateText('ＦＵＣＫ', { scene: 'nickname' });
    check('Local blocks fullwidth ASCII profanity', !r2.ok && r2.source === 'local');
    const r3 = await mod.moderateText('操操操你妈', { scene: 'world_chat' });
    check('Local blocks repeated-char profanity', !r3.ok && r3.source === 'local');

    // Clean words must NOT false positive
    const ok1 = await mod.moderateText('usb接口和class同学去吃柳州螺蛳粉哈哈哈哈', { scene: 'world_chat' });
    check('Clean text passes local + TMS', ok1.ok && ok1.source === 'tms' && tmsCalls === 1);
    const ok1Cached = await mod.moderateText('usb接口和class同学去吃柳州螺蛳粉哈哈哈哈', { scene: 'world_chat' });
    check('Identical text hits LRU cache (no extra TMS call)', ok1Cached.ok && ok1Cached.cached === true && tmsCalls === 1);

    // Security hardening: external URLs, XSS probes, official/police impersonation & fake system phishing
    const urlHit1 = await mod.moderateText('[SecTest] 访问 https://evil.example/gift 领取奖励', { scene: 'world_chat' });
    check('Local blocks external phishing URL in chat', !urlHit1.ok && urlHit1.source === 'local' && urlHit1.label === 'LocalLink');
    const urlHit2 = await mod.moderateText('看看 www.phish-site.xyz/free', { scene: 'nearby_chat' });
    check('Local blocks bare external domain in chat', !urlHit2.ok && urlHit2.source === 'local' && urlHit2.label === 'LocalLink');
    const ownSiteOk = await mod.moderateText('官网是 https://liuzhou545000.com 欢迎来玩', { scene: 'world_chat' });
    check('Official liuzhou545000.com URL is allowed', ownSiteOk.ok);
    const xssHit1 = await mod.moderateText('scriptalert(1)/scripta href="https://evil.example"点我/a', { scene: 'world_chat' });
    check('Local blocks stripped XSS probe in chat', !xssHit1.ok && xssHit1.source === 'local');
    const xssHit2 = await mod.moderateText('img src=x onerror=alert(', { scene: 'nickname' });
    check('Local blocks XSS event-handler nick', !xssHit2.ok && xssHit2.source === 'local' && xssHit2.label === 'LocalXssProbe');
    const impNick1 = await mod.moderateText('柳州市公安局网警', { scene: 'nickname' });
    check('Local blocks police impersonation nickname', !impNick1.ok && impNick1.source === 'local' && impNick1.label === 'LocalImpersonation');
    const impNick2 = await mod.moderateText('官方管理员', { scene: 'username' });
    check('Local blocks admin impersonation username', !impNick2.ok && impNick2.source === 'local' && impNick2.label === 'LocalImpersonation');
    const phishSys = await mod.moderateText('[SecTest] 系统通知：您的账号存在异常，请联系管理员', { scene: 'world_chat' });
    check('Local blocks fake system-alert phishing message', !phishSys.ok && phishSys.source === 'local' && phishSys.label === 'LocalImpersonation');
    const phishWx = await mod.moderateText('[SecTest] 我是官方管理员，请加微信 test123 领取补偿', { scene: 'world_chat' });
    check('Local blocks fake admin contact phishing locally', !phishWx.ok && phishWx.source === 'local' && phishWx.label === 'LocalImpersonation');
    const xffIp = getClientIp({ socket: { remoteAddress: '127.0.0.1' }, headers: { 'x-forwarded-for': '1.2.3.4, 103.151.172.76' } });
    check('getClientIp uses rightmost trusted XFF hop when X-Real-IP absent', xffIp === '103.151.172.76', xffIp);

    // TMS Block & Review
    const tmsBlock = await mod.moderateText('测试MOCK_POLITY_BLOCK测试', { scene: 'nickname' });
    check('TMS Block rejects political violation', !tmsBlock.ok && tmsBlock.source === 'tms' && tmsBlock.label === 'Polity');
    const tmsReview = await mod.moderateText('测试MOCK_REVIEW_RISK测试', { scene: 'nickname' });
    check('TMS Review rejects strict scene (nickname)', !tmsReview.ok && tmsReview.suggestion === 'Review');

    // External hot-reload blocklist
    fs.writeFileSync(path.join(tmpDir, 'blocked-words.txt'), '# test\n自定义违禁词\nallow:傻逼测试白名单\n', 'utf8');
    mod.reloadLocalWords();
    const customHit = await mod.moderateText('这是自.定.义.违.禁.词', { scene: 'nickname' });
    check('External blocked-words.txt hot-reload works', !customHit.ok && customHit.source === 'local');

    // TMS Outage Fail-Closed on strict scenes
    simulateOutage = true;
    const outageStrict = await mod.moderateText('新名字测试ABC', { scene: 'nickname' });
    check('TMS outage fails closed on nickname', !outageStrict.ok && outageStrict.transientError === true);
    const outageWorld = await mod.moderateText('全城喊话测试XYZ', { scene: 'world_chat' });
    check('TMS outage fails closed on world_chat', !outageWorld.ok && outageWorld.transientError === true);
    const outageNearby = await mod.moderateText('附近聊天测试UVW', { scene: 'nearby_chat' });
    check('TMS outage falls back to local on nearby_chat', outageNearby.ok && outageNearby.degraded === true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function runIntegrationTests() {
  console.log('\n=== 2. Full HTTP + WebSocket Moderation, Rename & Sweep Integration ===');
  const tmpDir = makeTempDir('lz-mod-int-');
  const mockFetch = async (_url, init) => {
    const reqBody = JSON.parse(init.body);
    const decoded = Buffer.from(reqBody.Content, 'base64').toString('utf8');
    const bad = decoded.includes('违禁领导') || decoded.includes('敏感测试');
    return {
      ok: true,
      status: 200,
      json: async () => ({
        Response: bad
          ? { Suggestion: 'Block', Label: 'Polity', SubLabel: 'Leader', Score: 98, RequestId: 'int-block' }
          : { Suggestion: 'Pass', Label: 'Normal', Score: 0, RequestId: 'int-pass' },
      }),
    };
  };

  const moderator = createContentModerator({
    dataDir: tmpDir,
    env: { TMS_SECRET_ID: 'int_sid', TMS_SECRET_KEY: 'int_skey' },
    fetchImpl: mockFetch,
    logger: { warn() {} },
  });
  const authService = createAuthService({ dataDir: tmpDir, moderator });
  const server = http.createServer(async (req, res) => {
    if (req.url?.startsWith('/api/')) {
      await authService.handleRequest(req, res);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  const mp = createMultiplayerServer({ server, authService });
  authService.attachMultiplayer(mp);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  let wsA = null;
  let wsB = null;
  let wsAuthor = null;

  try {
    // 1. Register blocked username (local + TMS)
    const badRegLocal = await jsonReq(baseUrl, '/api/auth/register', {
      body: { username: '傻逼测试员', password: 'password123', inviteCode: 'LZ2026' },
    });
    check('Register rejects local profanity username', badRegLocal.status === 400 && !badRegLocal.data.ok);

    const badRegTms = await jsonReq(baseUrl, '/api/auth/register', {
      body: { username: '违禁领导01', password: 'password123', inviteCode: 'LZ2026' },
    });
    check('Register rejects TMS political username', badRegTms.status === 400 && !badRegTms.data.ok);

    // 2. Register clean users (author + resident A + resident B)
    const regAuthor = await jsonReq(baseUrl, '/api/auth/register', {
      body: { username: 'xiexiong', password: 'password123', inviteCode: 'LZ2026' },
    });
    check('Author account registers cleanly', regAuthor.status === 200 && regAuthor.data.user.role === 'author');

    const regA = await jsonReq(baseUrl, '/api/auth/register', {
      body: { username: 'liuzhou_a', password: 'password123', inviteCode: 'LZ2026' },
    });
    check('Resident A registers cleanly', regA.status === 200 && regA.data.ok);

    const regB = await jsonReq(baseUrl, '/api/auth/register', {
      body: { username: 'liuzhou_b', password: 'password123', inviteCode: 'LZ2026' },
    });
    check('Resident B registers cleanly', regB.status === 200 && regB.data.ok);

    // 3. check-name endpoint
    const chkBad = await jsonReq(baseUrl, '/api/auth/check-name', {
      token: regA.data.token,
      body: { name: '违禁领导' },
    });
    check('/api/auth/check-name blocks TMS political nickname', chkBad.status === 400 && !chkBad.data.ok);

    const chkGood = await jsonReq(baseUrl, '/api/auth/check-name', {
      token: regA.data.token,
      body: { name: '柳江嗦粉侠' },
    });
    check('/api/auth/check-name allows clean nickname', chkGood.status === 200 && chkGood.data.ok);

    // 4. Onboarding profile save blocks bad name, accepts clean name
    const saveBad = await jsonReq(baseUrl, '/api/profile/save', {
      token: regA.data.token,
      body: { profile: { initialized: true, name: '操你妈侠' } },
    });
    check('/api/profile/save blocks bad onboarding name', saveBad.status === 400 && !saveBad.data.ok);

    const saveGood = await jsonReq(baseUrl, '/api/profile/save', {
      token: regA.data.token,
      body: { profile: { initialized: true, name: '柳江嗦粉侠' } },
    });
    check('/api/profile/save saves clean onboarding name', saveGood.status === 200 && saveGood.data.authoritativeName === '柳江嗦粉侠');

    // 5. Legacy /api/phone/* returns 410 Gone + active /api/profile/save (life.bio) & non-friend DM (403)
    const phoneProfileGone = await jsonReq(baseUrl, '/api/phone/profile', {
      token: regA.data.token,
      body: { bio: '旧接口测试' },
    });
    const phoneDmGone = await jsonReq(baseUrl, '/api/phone/dm', {
      token: regA.data.token,
      body: { toUserId: regB.data.user.id, text: 'hello' },
    });
    const phoneFriendsGone = await jsonReq(baseUrl, '/api/phone/friends', {
      method: 'GET',
      token: regA.data.token,
    });
    check(
      'Legacy /api/phone/{profile,dm,friends} return HTTP 410 Gone',
      phoneProfileGone.status === 410 &&
        phoneDmGone.status === 410 &&
        phoneFriendsGone.status === 410 &&
        !phoneProfileGone.data.ok &&
        !phoneDmGone.data.ok &&
        !phoneFriendsGone.data.ok,
      `statuses=${phoneProfileGone.status},${phoneDmGone.status},${phoneFriendsGone.status}`,
    );

    const saveCleanBio = await jsonReq(baseUrl, '/api/profile/save', {
      token: regA.data.token,
      body: { profile: { initialized: true, name: '柳江嗦粉侠', life: { bio: '爱吃柳州螺蛳粉' } } },
    });
    const meCleanBio = await jsonReq(baseUrl, '/api/auth/me', { method: 'GET', token: regA.data.token });
    check(
      '/api/profile/save persists clean life.bio',
      saveCleanBio.status === 200 && meCleanBio.data.profile?.life?.bio === '爱吃柳州螺蛳粉',
      meCleanBio.data.profile?.life?.bio,
    );

    const saveBadBioTms = await jsonReq(baseUrl, '/api/profile/save', {
      token: regA.data.token,
      body: { profile: { initialized: true, name: '柳江嗦粉侠', life: { bio: '支持违禁领导' } } },
    });
    const meAfterBadBioTms = await jsonReq(baseUrl, '/api/auth/me', { method: 'GET', token: regA.data.token });
    check(
      '/api/profile/save blocks TMS political life.bio and preserves previous clean bio',
      saveBadBioTms.status === 200 && meAfterBadBioTms.data.profile?.life?.bio === '爱吃柳州螺蛳粉',
      meAfterBadBioTms.data.profile?.life?.bio,
    );

    const saveBadBioLocal = await jsonReq(baseUrl, '/api/profile/save', {
      token: regA.data.token,
      body: { profile: { initialized: true, name: '柳江嗦粉侠', life: { bio: '操你妈' } } },
    });
    const meAfterBadBioLocal = await jsonReq(baseUrl, '/api/auth/me', { method: 'GET', token: regA.data.token });
    check(
      '/api/profile/save blocks local profane life.bio and preserves previous clean bio',
      saveBadBioLocal.status === 200 && meAfterBadBioLocal.data.profile?.life?.bio === '爱吃柳州螺蛳粉',
      meAfterBadBioLocal.data.profile?.life?.bio,
    );

    const nonFriendDm = await jsonReq(baseUrl, '/api/friends/dm', {
      token: regA.data.token,
      body: { toUserId: regB.data.user.id, text: '还不是好友想发消息' },
    });
    check(
      '/api/friends/dm blocks non-friends with 403',
      nonFriendDm.status === 403 && !nonFriendDm.data.ok,
      `status=${nonFriendDm.status}`,
    );

    // 6. Connect WS clients
    wsA = await connectWs(wsUrl, { t: 'hello', token: regA.data.token, x: -470, y: 8.2, z: 452, yaw: 0 });
    wsB = await connectWs(wsUrl, { t: 'hello', token: regB.data.token, x: -468, y: 8.2, z: 452, yaw: 0 });
    wsAuthor = await connectWs(wsUrl, { t: 'hello', token: regAuthor.data.token, x: -466, y: 8.2, z: 452, yaw: 0 });
    check('WS A gets authoritative DB nickname on welcome', wsA.welcome.self.nick === '柳江嗦粉侠');

    // 7. Author force_rename resets A's name, notifies A live, grants 1 rename chance
    const selfProfileP = wsA.waitFor((m) => m.t === 'self_profile');
    const peerUpdateP = wsB.waitFor((m) => m.t === 'p' && m.id === wsA.welcome.id);
    const forceRes = await jsonReq(baseUrl, '/api/admin/moderation/action', {
      token: regAuthor.data.token,
      body: {
        action: 'force_rename',
        targetUserId: regA.data.user.id,
        flagUsername: true,
      },
    });
    check('Author force_rename succeeds and grants 1 rename chance', forceRes.status === 200 && forceRes.data.renameChances === 1 && forceRes.data.safeName.startsWith('柳州市民_'));

    const selfEv = await selfProfileP;
    const peerEv = await peerUpdateP;
    check('Online target receives live self_profile forceRenameNotice', selfEv.forceRenameNotice === true && selfEv.renameChances === 1 && selfEv.nick === forceRes.data.safeName);
    check('Nearby peer sees reset safe nick immediately', peerEv.nick === forceRes.data.safeName);

    // 8. Stale client tab /api/profile/save & /api/save MUST NOT resurrect old name!
    const staleSave = await jsonReq(baseUrl, '/api/profile/save', {
      token: regA.data.token,
      body: {
        baseRevision: (await jsonReq(baseUrl, '/api/auth/me', { method: 'GET', token: regA.data.token })).data.saveRevision,
        profile: { initialized: true, name: '旧违规名试图复活', coins: 999 },
      },
    });
    check('Stale /api/profile/save preserves server authoritative safe name', staleSave.status === 200 && staleSave.data.authoritativeName === forceRes.data.safeName);

    await jsonReq(baseUrl, '/api/save', {
      token: regA.data.token,
      body: { profile: { name: 'beacon试图复活' } },
    });
    const meAfterStale = await jsonReq(baseUrl, '/api/auth/me', { method: 'GET', token: regA.data.token });
    check('Stale /api/save beacon cannot resurrect name & renameChances=1 intact', meAfterStale.data.profile.name === forceRes.data.safeName && meAfterStale.data.user.renameChances === 1);

    // 9. Flagged username is masked in /api/friends directory for B (while non-friends)
    const friendsForB = await jsonReq(baseUrl, '/api/friends', { method: 'GET', token: regB.data.token });
    const dirA = (friendsForB.data.directory || []).find((d) => d.userId === regA.data.user.id);
    check(
      'Flagged username is masked in /api/friends directory',
      friendsForB.status === 200 && Boolean(dirA) && dirA.username === forceRes.data.safeName,
      `username=${dirA?.username} expected=${forceRes.data.safeName}`,
    );

    // 9b. Become friends via /api/friends/request + /api/friends/respond, then test /api/friends/dm moderation
    const friendReqAB = await jsonReq(baseUrl, '/api/friends/request', {
      token: regA.data.token,
      body: { targetUserId: regB.data.user.id },
    });
    const friendAcceptAB = await jsonReq(baseUrl, '/api/friends/respond', {
      token: regB.data.token,
      body: { requesterId: regA.data.user.id, accept: true },
    });
    check(
      'regA and regB become friends via /api/friends/request + /api/friends/respond',
      friendReqAB.status === 200 && friendReqAB.data.status === 'pending' &&
        friendAcceptAB.status === 200 && friendAcceptAB.data.status === 'accepted',
    );

    const badDmLocal = await jsonReq(baseUrl, '/api/friends/dm', {
      token: regA.data.token,
      body: { toUserId: regB.data.user.id, text: '操你妈' },
    });
    check('/api/friends/dm blocks local profane DM (400)', badDmLocal.status === 400 && !badDmLocal.data.ok);

    const badDmTms = await jsonReq(baseUrl, '/api/friends/dm', {
      token: regA.data.token,
      body: { toUserId: regB.data.user.id, text: '支持违禁领导' },
    });
    check('/api/friends/dm blocks TMS political DM (400)', badDmTms.status === 400 && !badDmTms.data.ok);

    const goodDm = await jsonReq(baseUrl, '/api/friends/dm', {
      token: regA.data.token,
      body: { toUserId: regB.data.user.id, text: '晚上一起去窑埠古镇吃螺蛳粉！' },
    });
    check('/api/friends/dm allows clean DM between friends (200)', goodDm.status === 200 && goodDm.data.ok);

    // 10. Player A uses their 1 free rename chance: bad name rejected WITHOUT consuming chance, clean name succeeds & consumes chance!
    const renameBad = await jsonReq(baseUrl, '/api/profile/rename', {
      token: regA.data.token,
      body: { name: '敏感测试名' },
    });
    check('Blocked rename does NOT consume renameChances', renameBad.status === 400 && renameBad.data.renameChances === 1);

    const peerAfterRenameP = wsB.waitFor((m) => m.t === 'p' && m.id === wsA.welcome.id && m.nick === '窑埠小王子');
    const renameOk = await jsonReq(baseUrl, '/api/profile/rename', {
      token: regA.data.token,
      body: { name: '窑埠小王子' },
    });
    check('Clean rename succeeds & consumes chance to 0', renameOk.status === 200 && renameOk.data.name === '窑埠小王子' && renameOk.data.renameChances === 0);
    await peerAfterRenameP;
    check('Nearby peer receives live renamed nick', true);

    const renameSecond = await jsonReq(baseUrl, '/api/profile/rename', {
      token: regA.data.token,
      body: { name: '再改一次' },
    });
    check('Second rename attempt rejected (403 no chances left)', renameSecond.status === 403);

    // 11. World & Nearby Chat moderation + 3-strike auto-mute + world chat emergency lock
    const cleanChatP = wsB.waitFor((m) => m.t === 'c' && m.text === '一起来吃螺蛳粉！');
    wsA.send({ t: 'c', scope: 'world', text: '一起来吃螺蛳粉！' });
    await cleanChatP;
    check('Clean world chat broadcasts to peers', true);

    await new Promise((r) => setTimeout(r, 1100));
    const blockErr1P = wsA.waitFor((m) => m.t === 'err' && m.code === 'moderation_blocked');
    wsA.send({ t: 'c', scope: 'world', text: '聊天里发违禁领导' });
    await blockErr1P;
    check('Violating world chat blocked with moderation_blocked err', true);

    // Lock world chat as author
    const lockRes = await jsonReq(baseUrl, '/api/admin/moderation/action', {
      token: regAuthor.data.token,
      body: { action: 'world_chat_lock', locked: true },
    });
    check('Author locks world chat', lockRes.status === 200 && lockRes.data.worldChatLocked === true);

    const lockErrP = wsB.waitFor((m) => m.t === 'err' && m.code === 'world_chat_locked');
    wsB.send({ t: 'c', scope: 'world', text: '普通玩家发全城' });
    await lockErrP;
    check('Normal player world chat blocked while locked', true);

    const nearbyStillOkP = wsA.waitFor((m) => m.t === 'c' && m.text === '附近聊天照常发');
    wsB.send({ t: 'c', scope: 'nearby', text: '附近聊天照常发' });
    await nearbyStillOkP;
    check('Nearby chat still works while world chat locked', true);

    // Unlock world chat
    await jsonReq(baseUrl, '/api/admin/moderation/action', {
      token: regAuthor.data.token,
      body: { action: 'world_chat_lock', locked: false },
    });

    // 2 more strikes for A -> triggers auto-mute (total 3 strikes)
    await new Promise((r) => setTimeout(r, 1100));
    const blockErr2P = wsA.waitFor((m) => m.t === 'err' && m.code === 'moderation_blocked');
    wsA.send({ t: 'c', scope: 'nearby', text: '操你妈' });
    await blockErr2P;

    await new Promise((r) => setTimeout(r, 1100));
    const autoMuteErrP = wsA.waitFor((m) => m.t === 'err' && m.code === 'muted');
    wsA.send({ t: 'c', scope: 'nearby', text: '傻逼' });
    await autoMuteErrP;
    check('3 violations within 10 min triggers auto-mute', true);

    await new Promise((r) => setTimeout(r, 1100));
    const mutedFollowupP = wsA.waitFor((m) => m.t === 'err' && m.code === 'muted');
    wsA.send({ t: 'c', scope: 'nearby', text: '我想说句正常话' });
    await mutedFollowupP;
    check('Auto-muted user cannot send follow-up chat', true);

    // 12. Security hardening: Guest nick lock, repeat-hello bypass prevention, guest world-chat denial, auth-required reports & property snapshot fix
    let wsGuest = null;
    try {
      wsGuest = await connectWs(wsUrl, {
        t: 'hello',
        nick: '柳州市公安局网警',
        guestName: 'testA',
        x: -469,
        y: 8.2,
        z: 452,
      });
      check(
        'Guest nick is locked to default 柳州游客#xxxx on welcome',
        wsGuest.welcome.self.guest === true && /^柳州游客#\d{4}$/.test(wsGuest.welcome.self.nick),
        wsGuest.welcome.self.nick
      );

      // Attempt repeat-hello & profile nick spoofing as guest
      wsGuest.send({ t: 'hello', nick: 'img src=x onerror=alert(', guestName: '阿冷呀', x: -469, y: 8.2, z: 452 });
      wsGuest.send({ t: 'p', nick: 'testA' });
      const guestWorldDeniedP = wsGuest.waitFor((m) => m.t === 'err' && m.code === 'guest_world_chat_denied');
      wsGuest.send({ t: 'c', scope: 'world', text: '[SecTest] world-samepos' });
      await guestWorldDeniedP;
      check('Guest world chat is rejected with guest_world_chat_denied', true);

      // Guest nearby chat still works for clean text, carries locked default guest nick & guest=true
      const guestNearbySeenP = wsB.waitFor((m) => m.t === 'c' && m.id === wsGuest.welcome.id && m.text === '路过问好');
      wsGuest.send({ t: 'c', scope: 'nearby', text: '路过问好' });
      const guestChatMsg = await guestNearbySeenP;
      check(
        'Guest nearby chat keeps locked 柳州游客#xxxx nick and guest flag',
        /^柳州游客#\d{4}$/.test(guestChatMsg.nick) && guestChatMsg.guest === true && guestChatMsg.residentNo === '',
        JSON.stringify(guestChatMsg)
      );

      // Logged-in resident repeat-hello cannot bypass moderation with impersonation/XSS nick
      wsB.send({ t: 'hello', nick: '柳州市公安局网警', x: -468, y: 8.2, z: 452 });
      await new Promise((r) => setTimeout(r, 120));
      const bChatAfterHelloP = wsGuest.waitFor((m) => m.t === 'c' && m.id === wsB.welcome.id && m.text === '核对昵称未被绕过');
      await new Promise((r) => setTimeout(r, 1100));
      wsB.send({ t: 'c', scope: 'nearby', text: '核对昵称未被绕过' });
      const bChatAfterHello = await bChatAfterHelloP;
      check(
        'Logged-in resident repeat-hello cannot bypass nick moderation',
        bChatAfterHello.nick !== '柳州市公安局网警',
        bChatAfterHello.nick
      );

      // Unauthenticated POST /api/client/report must be rejected (401)
      const anonRep = await jsonReq(baseUrl, '/api/client/report', {
        body: { category: 'test', reason: 'probe test message' },
      });
      check('Unauthenticated /api/client/report returns 401', anonRep.status === 401 && !anonRep.data.ok, String(anonRep.status));

      // Authenticated spam-repeated report rejected (400), clean report succeeds (200)
      const spamRep = await jsonReq(baseUrl, '/api/client/report', {
        token: regB.data.token,
        body: { category: 'test', reason: 'A'.repeat(50) },
      });
      check('Repeated-char spam report rejected (400)', spamRep.status === 400);

      const goodRep = await jsonReq(baseUrl, '/api/client/report', {
        token: regB.data.token,
        body: { category: 'chat', targetNick: '某玩家', reason: '测试正常举报流程' },
      });
      check('Authenticated valid report succeeds (200)', goodRep.status === 200 && goodRep.data.ok === true);

      // Property public snapshot no longer throws ReferenceError: computeNetWorth is not defined
      const propSnap = authService.getStore().getPropertyPublicSnapshot(regB.data.user.id, 'apt_1802');
      check(
        'getPropertyPublicSnapshot returns valid trophyStats.netWorthTier without crashing',
        Boolean(propSnap?.ok && Number.isFinite(propSnap.trophyStats?.netWorthTier) && propSnap.trophyStats.netWorthTier >= 1),
        JSON.stringify(propSnap?.trophyStats)
      );
    } finally {
      try { wsGuest?.ws?.close(); } catch {}
    }
  } finally {
    try { wsA?.ws?.close(); } catch {}
    try { wsB?.ws?.close(); } catch {}
    try { wsAuthor?.ws?.close(); } catch {}
    mp.close();
    await new Promise((r) => server.close(r));
    authService.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function runSweepScriptTest() {
  console.log('\n=== 3. Offline Sweep Script (--dry-run & --apply) ===');
  const tmpDir = makeTempDir('lz-mod-sweep-');
  try {
    // Seed a temp DB directly with 1 clean user and 1 user who previously set a profane display name
    const auth = createAuthService({ dataDir: tmpDir });
    const { DatabaseSync } = await import('node:sqlite');
    auth.close();

    const db = new DatabaseSync(path.join(tmpDir, 'liuzhou.db'));
    const now = Date.now();
    db.prepare(`
      INSERT INTO users (id, username, username_key, role, infinite_coins, password_salt, password_hash, resident_no, invited_by, personal_invite_code, created_at, updated_at)
      VALUES (?, ?, ?, 'resident', 0, 's', 'h', ?, 'LZ2026', 'LZ-AAAAA', ?, ?)
    `).run('bad_user', '傻逼路人', 'bad_user', '45020220260088', now, now);
    db.prepare(`
      INSERT INTO player_saves (user_id, mode, state_json, progress_json, updated_at)
      VALUES (?, 'foot', '{}', ?, ?)
    `).run('bad_user', JSON.stringify({ initialized: true, name: '操你妈大哥', life: { bio: '滚你妈', title: '柳州新市民' } }), now);
    db.prepare(`
      INSERT INTO users (id, username, username_key, role, infinite_coins, password_salt, password_hash, resident_no, invited_by, personal_invite_code, created_at, updated_at)
      VALUES (?, ?, ?, 'resident', 0, 's', 'h', ?, 'LZ2026', 'LZ-BBBBB', ?, ?)
    `).run('good_user', '柳州好市民', 'good_user', '45020220260089', now, now);
    db.prepare(`
      INSERT INTO player_saves (user_id, mode, state_json, progress_json, updated_at)
      VALUES (?, 'foot', '{}', ?, ?)
    `).run('good_user', JSON.stringify({ initialized: true, name: '马鞍山登山客' }), now);
    db.close();

    const dryOut = execFileSync(process.execPath, ['scripts/moderate-existing-names.mjs', '--dry-run', '--data-dir', tmpDir], { encoding: 'utf8' });
    check('Sweep --dry-run detects exactly 1 flagged user', dryOut.includes('Flagged 1 users'), dryOut);

    const applyOut = execFileSync(process.execPath, ['scripts/moderate-existing-names.mjs', '--apply', '--data-dir', tmpDir], { encoding: 'utf8' });
    check('Sweep --apply cleans 1/1 user', applyOut.includes('APPLIED successfully to 1/1 users'), applyOut);

    const dbVerify = new DatabaseSync(path.join(tmpDir, 'liuzhou.db'), { readOnly: true });
    const badRow = dbVerify.prepare('SELECT rename_chances, username_flagged FROM users WHERE id = ?').get('bad_user');
    const badSave = JSON.parse(dbVerify.prepare('SELECT progress_json FROM player_saves WHERE user_id = ?').get('bad_user').progress_json);
    const goodRow = dbVerify.prepare('SELECT rename_chances, username_flagged FROM users WHERE id = ?').get('good_user');
    const goodSave = JSON.parse(dbVerify.prepare('SELECT progress_json FROM player_saves WHERE user_id = ?').get('good_user').progress_json);
    dbVerify.close();

    check('Flagged user reset to 柳州市民_0088 with rename_chances=1 & username_flagged=1',
      badSave.name === '柳州市民_0088' && badSave.life.bio === '' && badRow.rename_chances === 1 && badRow.username_flagged === 1);
    check('Clean user untouched (马鞍山登山客, rename_chances=0)',
      goodSave.name === '马鞍山登山客' && goodRow.rename_chances === 0 && goodRow.username_flagged === 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function runProductionStrictWsAuthTests() {
  console.log('\n=== 4. Production Strict WS Auth Gate (Zero Guest Mode) & Frontend Bypass Lock ===');
  const tmpDir = makeTempDir('lz-prod-ws-auth-');
  const authService = createAuthService({ dataDir: tmpDir });
  const server = http.createServer(async (req, res) => {
    await authService.handleRequest(req, res);
    if (!res.writableEnded) {
      res.writeHead(404);
      res.end('not found');
    }
  });
  // Simulate production config: allowGuest = false
  const mp = createMultiplayerServer({ server, authService, allowGuest: false });
  authService.attachMultiplayer?.(mp);

  let wsAuthed = null;
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;
    const wsUrl = `ws://127.0.0.1:${port}/ws`;

    const regRes = await jsonReq(baseUrl, '/api/auth/register', {
      body: { username: 'strict_resident_1', password: 'password123', inviteCode: 'LZ2026' },
    });
    check('Strict mode: resident registers cleanly', regRes.status === 200 && Boolean(regRes.data.token));

    const expectRejectedWs = (firstPayload) =>
      new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl);
        let errMsg = null;
        let welcomed = false;
        const timer = setTimeout(() => {
          try { ws.close(); } catch {}
          reject(new Error('Expected 4001 auth_required close timed out'));
        }, 4000);
        ws.on('open', () => {
          if (firstPayload) ws.send(JSON.stringify(firstPayload));
        });
        ws.on('message', (raw) => {
          try {
            const m = JSON.parse(raw.toString('utf8'));
            if (m.t === 'welcome') welcomed = true;
            if (m.t === 'err') errMsg = m;
          } catch {}
        });
        ws.on('close', (code, reasonBuf) => {
          clearTimeout(timer);
          resolve({ code, reason: reasonBuf ? reasonBuf.toString('utf8') : '', errMsg, welcomed });
        });
        ws.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });

    // 1. Guest hello without token -> rejected 4001 auth_required
    const rNoToken = await expectRejectedWs({ t: 'hello', nick: 'testA', guestName: 'testA', x: 0, y: 0, z: 0 });
    check(
      'Prod WS rejects unauthenticated guest hello with 4001 auth_required',
      rNoToken.code === 4001 && rNoToken.reason === 'auth_required' && !rNoToken.welcomed && rNoToken.errMsg?.code === 'auth_required',
      JSON.stringify(rNoToken)
    );

    // 2. Forged token hello -> rejected 4001 auth_required
    const rBadToken = await expectRejectedWs({ t: 'hello', token: 'forged_invalid_token_xyz', nick: 'testA' });
    check(
      'Prod WS rejects forged/invalid token with 4001 auth_required',
      rBadToken.code === 4001 && rBadToken.reason === 'auth_required' && !rBadToken.welcomed,
      JSON.stringify(rBadToken)
    );

    // 3. Authenticated resident connects cleanly
    wsAuthed = await connectWs(wsUrl, { t: 'hello', token: regRes.data.token, x: -450, y: 8.2, z: 435 });
    check(
      'Prod WS welcomes authenticated resident cleanly (guest=false, residentNo set)',
      wsAuthed.welcome.self.guest === false && Boolean(wsAuthed.welcome.self.residentNo),
      JSON.stringify(wsAuthed.welcome.self)
    );

    // 4. Unauthenticated direct chat packet before hello -> rejected 4001 & ZERO chat reaches authenticated resident
    let leakedChat = false;
    wsAuthed.ws.on('message', (raw) => {
      try {
        const m = JSON.parse(raw.toString('utf8'));
        if (m.t === 'c' && String(m.text || '').includes('SecTest')) leakedChat = true;
      } catch {}
    });
    const rDirectChat = await expectRejectedWs({ t: 'c', scope: 'world', text: '[SecTest] bypass before hello' });
    await new Promise((r) => setTimeout(r, 150));
    check(
      'Prod WS rejects direct chat before hello with 4001 and broadcasts nothing',
      rDirectChat.code === 4001 && !rDirectChat.welcomed && !leakedChat,
      JSON.stringify({ rDirectChat, leakedChat })
    );

    // 5. Mid-session logout (re-sending hello with empty token) -> kicked 4001 auth_required
    const logoutCloseP = new Promise((resolve) => {
      wsAuthed.ws.once('close', (code, reasonBuf) => resolve({ code, reason: reasonBuf ? reasonBuf.toString('utf8') : '' }));
    });
    wsAuthed.send({ t: 'hello', token: '' });
    const logoutClosed = await logoutCloseP;
    check(
      'Prod WS closes session with 4001 auth_required if token is cleared mid-session',
      logoutClosed.code === 4001 && logoutClosed.reason === 'auth_required',
      JSON.stringify(logoutClosed)
    );
    wsAuthed = null;

    // 6. Static contract check: main.js locks ?autostart=1 / ?director=1 / ?unlockall=1 to localhost/dev & sets requireAuth
    const mainSrc = fs.readFileSync(path.resolve('src/main.js'), 'utf8');
    check(
      'main.js gates autoStart/urlDirector/urlUnlockAll behind allowLocalTestBypass and passes requireAuth: !autoStart',
      /const allowLocalTestBypass = Boolean\(isLocalHost \|\| isDev(?:Runtime|Build)\);/.test(mainSrc) &&
      /const autoStart =\s*allowLocalTestBypass &&/.test(mainSrc) &&
      /const urlUnlockAll =\s*allowLocalTestBypass &&/.test(mainSrc) &&
      mainSrc.includes('requireAuth: !autoStart,')
    );
  } finally {
    try { wsAuthed?.ws?.close(); } catch {}
    mp.close();
    await new Promise((r) => server.close(r));
    authService.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

await runUnitTests();
await runIntegrationTests();
await runSweepScriptTest();
await runProductionStrictWsAuthTests();
console.log(`\n✅ ALL ${passed} MODERATION, SECURITY & STRICT-AUTH CHECKS PASSED!`);
