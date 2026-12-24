// 纯合成公开样例。测试只用 Node 标准库，不读游戏目录。
import { test } from 'node:test';
import { isCritical, criticalCategory } from '../src/ui.js';
import { parseVehicleNames, vehicleName } from '../src/vehicles.js';
import assert from 'node:assert/strict';
import { LogBuffer, analyze } from '../src/engine.js';
import { indexData, filterData, project, serialize } from '../src/query.js';
const at = (ms, s) => `<${new Date(Date.UTC(2031, 1, 3, 1, 2, 3, ms)).toISOString()}> ${s}`;
const notice = (ms, k, s) => at(ms, `[Notice] <${k}> ${s}`);
function sample(...rows) {
  const lines = new LogBuffer().push(Buffer.from(rows.join('\r\n')), true);
  return indexData(analyze(lines), lines);
}
const who = notice(
  0,
  'AccountLoginCharacterStatus_Character',
  'Character: geid 90000000000001011 - name DemoNorth - state STATE_CURRENT',
);
const death = (ms, n, a, b, k = 'DemoNorth') =>
  notice(
    ms,
    'Vehicle Destroyed',
    `Vehicle 'NOVA_Rover_${n}' [${n}] class 'NOVA_Rover' (owner player [321], driver [0]) destroyed: reason [Combat] level [${a}] -> [${b}] flags [9] killer '${k}' [${k ? 123 : 0}] authority [0]`,
  );

test('物理行保留空白、坏字节、无换行末行和字节下标', () => {
  const bytes = Buffer.concat([Buffer.from('风\r\n\n'), Buffer.of(0xff, 0x41, 10), Buffer.from('终')]);
  const data = new LogBuffer();
  for (const b of bytes) data.push(Uint8Array.of(b));
  data.push(new Uint8Array(), true);
  assert.deepEqual(
    data.lines.map((l) => l.raw),
    ['风', '', '�A', '终'],
  );
  assert.deepEqual(
    data.lines.map((l) => l.offset),
    [0, 5, 6, 9],
  );
  assert.deepEqual(data.lines[2].badBytes, [6]);
});
test('流式 HUD 跨时间戳和半个汉字，回显不新增事件', () => {
  const b = new LogBuffer(),
    msg = Buffer.from(
      [
        notice(5, 'SHUDEvent_OnNotification', 'Added notification "医疗提示：'),
        at(6, '演示换行" [44] to queue.'),
        notice(10, 'UpdateNotificationItem', 'Notification "医疗提示：'),
        at(11, '演示换行" [44], Action: Remove'),
      ].join('\n') + '\n',
    );
  const cut = msg.indexOf('演示') + 1;
  b.push(msg.subarray(0, cut));
  assert(!analyze(b.lines).some((e) => e.cats.includes('HUD 通知')));
  b.push(msg.subarray(cut));
  const i = indexData(analyze(b.lines), b.lines);
  const hits = filterData(i, { q: '演示换行' });
  assert.equal(hits.length, 1);
  assert.deepEqual(hits[0].lines, [1, 2, 3, 4]);
  assert.equal(hits[0].f.界面更新, '1');
});
test('残段不得吞掉新事件，复用编号仍是两次加入', () => {
  const add = notice(
    1,
    'SHUDEvent_OnNotification',
    'Added notification "DemoEast joined channel: Fleet" [13] to queue.',
  );
  const i = sample(
    notice(0, 'SHUDEvent_OnNotification', 'Added notification "test'),
    at(0, 'ScreenShot: ScreenShots/Sample-A.png'),
    add,
    add,
  );
  assert.equal(i.events.filter((e) => e.kind === 'shot').length, 1);
  assert.equal(i.events.filter((e) => e.kind === 'channel').length, 2);
});
test('旧损毁、致命碰撞、人物死亡与独立击杀', () => {
  const i = sample(
    who,
    notice(
      10,
      'FatalCollision',
      'Fatal Collision occured for vehicle MockRunner Zone: test, PlayerPilot: 1, hitting entity: Dummy, Distance: 2.25',
    ),
    notice(
      15,
      'Vehicle Destruction',
      "Vehicle 'MockRunner_202' in zone 'Port Alpha' destroy level 1 to 2 caused by 'DemoNorth'",
    ),
    notice(30, '[ActorState] Dead', "Actor 'DemoNorth' [151] ejected from zone 'Bay' to zone 'Outside'"),
    notice(
      35,
      'Actor Death',
      "Actor 'DemoSouth' [555] in zone 'FOO' killed by 'DemoNorth' [151] using 'MockGun' with damage type 'Energy'",
    ),
    notice(40, 'Actor Death', "Actor 'DemoWest' killed by 'DemoWest'"),
  );
  assert.equal(i.events.find((e) => e.kind === 'fatal').f.距离, '2.25');
  assert.equal(i.events.find((e) => e.kind === 'destroy').f.后等级, '2');
  assert.equal(i.events.find((e) => e.kind === 'death').f.目标区域, 'Outside');
  const stats = i.events.find((e) => e.kind === 'statistics').f;
  assert.equal(stats.击杀, '1');
  assert.equal(stats.死亡, '1');
  assert.equal(stats.本人造成解体, '1');
  assert.equal(stats.自杀, '0');
});
test('实体、等级、首条起 250 ms、未知归属与分组边界', () => {
  const i = sample(
    who,
    death(0, 101, 0, 1),
    death(1, 101, 0, 1),
    death(100, 102, 0, 1),
    death(251, 103, 0, 1),
    death(300, 103, 1, 2),
    death(310, 105, 0, 1, ''),
    death(320, 106, 0, 1, ''),
  );
  const a = filterData(i, { q: '类别:载具损毁 原因:Combat' });
  assert.equal(a.length, 6);
  assert.equal(a[0].lines.length, 2);
  assert.deepEqual(
    project(i, a, 'summary', new Set(), new Set(), false).map((r) => r.items?.length || 1),
    [2, 1, 1, 1, 1],
  );
  assert.equal(project(i, a, 'detail', new Set(), new Set(), true).length, 6);
});
test('同号请求按玩家隔离、装备不另计一条、长 ID 精确匹配', () => {
  const i = sample(
    who,
    notice(
      1,
      'Add Inventory Management Move',
      'New Request[7] Player[DemoNorth] Type[Interaction] ItemClass[Demo_Coat]',
    ),
    notice(2, 'EquipItem', 'Request[7] Class[Demo_Coat] Port[Base:Armor_Torso]'),
    notice(3, 'Add Inventory Management Move', 'New Request[7] Player[DemoWest] Type[Stack]'),
    notice(4, 'Inventory Request Completed', 'Request[7] Player[DemoWest] Result[Fail]'),
    notice(9, 'Inventory Request Completed', 'Request[7] Player[DemoNorth] Result[succeed] Elapsed[0.008]'),
  );
  const a = filterData(i, { q: '请求编号=7' });
  assert.equal(a.length, 2);
  assert.equal(a[0].f.结果, '成功');
  assert(a[1].bad);
  assert.equal(filterData(i, { q: '玩家ID:90000000000001011' }).length, 1);
  assert.equal(filterData(i, { q: '玩家ID:90000000000001012' }).length, 0);
});
test('购物按终端配对，不合并相同商品与报价', () => {
  const ask = (n) =>
    notice(
      n,
      'SendStandardItemBuyRequest',
      'shopName[Mock] playerId[56] kioskId[88] itemName[Test_Vial] quantity[2] client_price[34] currencyType[Demo]',
    );
  const reply = (n) =>
    notice(n, 'RmShopFlowResponse', 'shopName[Mock] playerId[56] kioskId[88] result[Success]');
  const i = sample(ask(0), ask(10), reply(20), reply(30));
  const a = filterData(i, { q: '类别:购物交易 商品:vial' });
  assert.deepEqual(
    a.map((e) => e.lines),
    [
      [1, 3],
      [2, 4],
    ],
  );
  assert.equal(a[0].f.报价, '34');
  assert.equal(a[1].f.结果, '成功');
});
test('引擎消息仅保留原文，不生成事件、分组、统计或导出', () => {
  const i = sample(
    at(11, '[Warning] <SensorA> Unknown drift now'),
    at(11, '[Warning] <SensorB> Unknown drift now'),
    at(6, '[Notice] <SensorC> More noise'),
  );
  assert.equal(i.events.length, 0);
  assert.equal(i.groups.size, 0);
  assert.equal(serialize(i.events, false, 'txt', false, false), '');
  const a = filterData(i, {
    q: '"unknown drift" NOW',
    bad: true,
    raw: true,
    reverse: true,
    filters: ['SensorA', 'SensorB'].map((value) => ({ key: '标签', value, exact: true })),
  });
  assert.deepEqual(
    a.map((e) => e.n),
    [1, 2],
  );
  assert.deepEqual(
    filterData(i, { q: '行号:3', raw: true }).map((l) => l.n),
    [3],
  );
  assert.equal(filterData(i, { q: 'more', raw: true, to: i.lines[2].t - 1 }).length, 0);
  const mixed = sample(
    at(0, '[Error] <FoIP> watchdog'),
    notice(1, 'Join PU', 'port[22] shard[Demo]'),
    at(2, '[Error] <Connection> watchdog'),
  );
  assert.equal(mixed.counts.get('服务器与网络'), 1);
  assert.equal(filterData(mixed, { q: 'watchdog' }).length, 0);
  assert.equal(filterData(mixed, { q: '原文:watchdog', raw: true }).length, 2);
  assert.deepEqual(
    filterData(mixed, { raw: true, cats: new Set(['服务器与网络']) }).map((l) => l.n),
    [2],
  );
  assert.equal(mixed.sources.has(3), false);
});
test('同刻排序与多分类取并集，不把主动离线当异常', () => {
  const i = sample(
    notice(11, 'Join PU', 'shard[alpha]'),
    notice(11, 'Join PU', 'shard[beta]'),
    notice(
      10,
      'Channel Disconnected',
      'cause=111 reason="Remote Disconnect - Player requested disconnect" isRemote=1',
    ),
  );
  assert.deepEqual(
    filterData(i, { cats: new Set(['基础信息', '服务器与网络']), reverse: true }).map((e) => e.n),
    [1, 2, 3],
  );
  assert.equal(filterData(i, { bad: true }).length, 0);
  assert.equal(i.events.find((e) => e.n === 3 && e.kind === 'disconnect').title, '主动断开');
});
test('完整词条优先、双语顺序与标记兼容，名称和原始 ID 均可检索', () => {
  const dict = parseVehicleNames([
    'vehicle_NameNOVA_Rover_short=简写',
    'item_NameNOVA_Rover=另一个对象',
    'vehicle_NameNoVa_rover,P=星原 漫游者\\nNova Rover',
    'vehicle_NameNOVA_Rover_EX=Nova Rover EX\\n星原 漫游者 EX',
  ]);
  const lines = new LogBuffer().push(Buffer.from(death(10, 123, 0, 2)), true);
  const i = indexData(analyze(lines, 'sample.log', dict), lines);
  const hit = i.events.find((e) => e.kind === 'destroy');
  assert.equal(hit.f.载具, 'NOVA_Rover');
  assert.equal(hit.f.名称, '星原 漫游者');
  assert.equal(hit.f.英文名, 'Nova Rover');
  for (const q of ['漫游者', '载具:"Nova Rover"', '型号ID:NOVA_Rover', '载具:星原', '损毁状态:直接解体'])
    assert.equal(filterData(i, { q }).length, 1, q);
  assert.match(serialize([hit], false, 'txt', false, false), /星原 漫游者 \/ Nova Rover · 直接解体/);
  assert.equal(vehicleName('Nova_Rover_EX_98765', dict).zh, '星原 漫游者 EX');
  assert.equal(vehicleName('NOVA_Rover_PU_AI_Example', dict).base, true);
  assert.deepEqual(vehicleName('NOVA_Rover_Unlisted', dict), {});
  assert.equal(analyze(lines).find((e) => e.kind === 'destroy').f.载具, 'NOVA_Rover');
});
test('瘫痪、直接解体及瘫痪后解体分开显示，未知等级保留原始数值', () => {
  const i = sample(death(5, 71, 0, 1), death(300, 72, 0, 2), death(750, 71, 1, 2), death(1100, 73, 2, 9));
  const changes = i.events.filter((e) => e.kind === 'destroy');
  assert.deepEqual(
    changes.map((e) => e.f.损毁状态),
    ['载具瘫痪', '直接解体', '瘫痪后解体', '载具损毁'],
  );
  assert.equal(changes.at(-1).f.后等级, '9');
  for (const e of changes) assert.doesNotMatch(e.text, /\d\s*→\s*\d/);
  assert.equal(filterData(i, { q: '软死亡 类别:载具损毁' }).length, 1);
  assert.equal(filterData(i, { q: '前等级:1 后等级:2' }).length, 1);
});
test('分享不含个人信息或原文、CSV 公式转义、纯文本限所选范围', () => {
  const i = sample(who, '=2+1', at(2, 'SecretMarker'));
  const e = i.events.find((x) => x.kind === 'login');
  for (const ext of ['json', 'csv', 'txt'])
    assert.doesNotMatch(serialize([e], false, ext, true, false), /DemoNorth|90000000000001011|SecretMarker/);
  assert.match(serialize([i.lines[1]], true, 'csv', false, false), /'=2\+1/);
  assert.equal(serialize([i.lines[1]], true, 'txt', false, false), '=2+1');
});
test('会话间不合组，原文不随事件排序反转', () => {
  const start = at(0, 'BackupNameAttachment=" Build(999)"');
  const i = sample(start, death(20, 900, 0, 2), start, death(30, 900, 0, 2));
  const both = filterData(i, { q: '载具:Rover' });
  assert.equal(both.length, 2);
  assert.notEqual(both[0].group, both[1].group);
  assert.deepEqual(
    filterData(i, { raw: true, reverse: true }).map((l) => l.n),
    [1, 2, 3, 4],
  );
});

test('关键事件以红色标识，正常事件和异常筛选不受影响', () => {
  const ix = sample(
    who,
    death(30, 731, 0, 1),
    death(230, 739, 0, 2),
    death(900, 731, 1, 2),
    notice(
      950,
      'FatalCollision',
      'Fatal Collision occured for vehicle MockRunner Zone: Demo, PlayerPilot: 1',
    ),
    notice(990, '[ActorState] Dead', "Actor 'DemoNorth' [151] ejected from zone 'Pilot' to zone 'Bay'"),
    notice(1200, 'Actor Death', "Actor 'DemoWest' killed by 'DemoWest'"),
  );
  const marked = ix.events.filter(isCritical);
  assert.deepEqual(
    marked.map((e) => e.kind),
    ['destroy', 'destroy', 'destroy', 'fatal', 'death', 'death'],
  );
  assert(marked.every((e) => e.cats.some(criticalCategory)));
  const rows = project(ix, ix.events, 'summary', new Set(), new Set(), true);
  assert(rows.some((row) => row.type === 'group' && isCritical(row.e)));
  assert.equal(rows.filter((row) => row.child && isCritical(row.e)).length, 2);
  assert.deepEqual(
    filterData(ix, { bad: true }).map((e) => e.kind),
    ['fatal'],
  );
});
