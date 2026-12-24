import { PASS_MS, PASS_PRICE, validStake } from '../src/game/TableRules.js';

// The live site keeps the free rollout until an operator opts into this ruleset.
// The legacy dice flag does not authorize any new transfer.
export function tableStakesEnabled() {
  const flag = process.env.ENABLE_TABLE_STAKES;
  return flag === '1' || (flag == null && process.env.NODE_ENV !== 'production');
}

const fail = (error, status = 409) => ({ ok: false, status, error });

export function allFriends(store, ids) {
  return (
    ids.length >= 2 && ids.every((id, i) => id && ids.slice(0, i).every((other) => store?.areFriends?.(id, other)))
  );
}

// New tables keep the old 100/500-pot schema readable for interrupted games.
// Pass ownership lives outside mutable profile saves. A hold covers only one
// match at a time across both games, even after a client reconnects.
export function createTableLedger({ db, runInTransaction, readWallet, writeWallet, areFriends }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pool_passes (
      user_id TEXT PRIMARY KEY, paid_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS table_matches (
      id TEXT PRIMARY KEY, table_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('pool','dice')),
      stake INTEGER NOT NULL CHECK (stake BETWEEN 10 AND 500), users TEXT NOT NULL,
      created_at INTEGER NOT NULL, closed_at INTEGER, winner TEXT, loser TEXT, reason TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_table_match_open ON table_matches(table_id) WHERE closed_at IS NULL;
    CREATE TABLE IF NOT EXISTS table_holds (
      user_id TEXT PRIMARY KEY, match_id TEXT NOT NULL REFERENCES table_matches(id)
    );
  `);
  const readPass = db.prepare('SELECT expires_at FROM pool_passes WHERE user_id = ?');
  const getPass = (uid) => (uid ? readPass.get(uid)?.expires_at || 0 : 0);
  const readHold = db.prepare('SELECT match_id FROM table_holds WHERE user_id = ?');
  const adjust = (account, delta, now) => {
    const coins = account.isAuthor ? account.currentCoins : account.currentCoins + delta;
    account.profile.coins = coins;
    return { coins, saveRevision: writeWallet(account, now) };
  };

  function buyPass(uid, expectedExpiry, now = Date.now()) {
    if (!uid) return fail('请登录后购买五店通票', 401);
    return runInTransaction(() => {
      const expiresAt = getPass(uid);
      if (expiresAt > now) return { ok: true, charged: 0, expiresAt };
      if (expectedExpiry !== expiresAt) return fail('通票状态已变化，请重新确认');
      const account = readWallet(uid);
      if (!account) return fail('账号不存在', 404);
      if (!account.isAuthor && account.currentCoins < PASS_PRICE) return fail('柳币不足，仍可免费观战', 402);
      const until = now + PASS_MS;
      const wallet = adjust(account, -PASS_PRICE, now);
      db.prepare(
        `INSERT INTO pool_passes (user_id, paid_at, expires_at) VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET paid_at=excluded.paid_at, expires_at=excluded.expires_at`
      ).run(uid, now, until);
      return { ok: true, charged: account.isAuthor ? 0 : PASS_PRICE, expiresAt: until, ...wallet };
    });
  }

  function open({ id, tableId, kind, stake, userIds, now = Date.now() }) {
    if (
      !id ||
      !tableId ||
      !['pool', 'dice'].includes(kind) ||
      !Array.isArray(userIds) ||
      userIds.length < 2 ||
      userIds.length > (kind === 'pool' ? 2 : 4) ||
      userIds.some((uid) => typeof uid !== 'string' || !uid) ||
      new Set(userIds).size !== userIds.length ||
      !stake ||
      !validStake(stake, true)
    )
      return fail('请核对名单及对局金额', 400);
    return runInTransaction(() => {
      if (!validStake(stake) && !allFriends({ areFriends }, userIds)) return fail('自定义金额要求全桌互为好友', 403);
      if (
        db.prepare('SELECT 1 FROM table_matches WHERE id = ? OR (table_id = ? AND closed_at IS NULL)').get(id, tableId)
      )
        return fail('本次确认已失效，或球桌尚未结算');
      if (userIds.some((uid) => readHold.get(uid))) return fail('有人还有一局没有结算');
      const accounts = userIds.map(readWallet);
      if (accounts.some((a) => !a)) return fail('需要全部玩家登录', 401);
      if (accounts.some((a) => a.isAuthor)) return fail('无限余额账号可以参加免费局', 403);
      if (accounts.some((a) => a.currentCoins < stake))
        return { ...fail('有人柳币不足，本局未扣款', 402), insufficientCoins: true };
      db.prepare(
        'INSERT INTO table_matches (id, table_id, kind, stake, users, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(id, tableId, kind, stake, JSON.stringify(userIds), now);
      const hold = db.prepare('INSERT INTO table_holds (user_id, match_id) VALUES (?, ?)');
      for (const a of accounts) {
        hold.run(a.user.id, id);
        adjust(a, -stake, now);
      }
      return { ok: true, stake };
    });
  }

  function close(id, { winnerId, loserId, refund = false, reason = '', now = Date.now() } = {}) {
    return runInTransaction(() => {
      const row = db.prepare('SELECT * FROM table_matches WHERE id = ? AND closed_at IS NULL').get(id);
      if (!row) return fail('本局已结算或不存在');
      const users = JSON.parse(row.users);
      if (!refund && (winnerId === loserId || !users.includes(winnerId) || !users.includes(loserId)))
        return fail('胜负双方与本局名单不一致');
      for (const uid of users) {
        if (readHold.get(uid)?.match_id !== id) throw new Error('对局预留记录不一致');
        const delta = refund ? 0 : uid === winnerId ? row.stake : uid === loserId ? -row.stake : 0;
        // The loser already contributed the stake at the start.
        if (delta + row.stake > 0) adjust(readWallet(uid), row.stake + delta, now);
      }
      db.prepare('DELETE FROM table_holds WHERE match_id=?').run(id);
      db.prepare('UPDATE table_matches SET closed_at=?, winner=?, loser=?, reason=? WHERE id=?').run(
        now,
        refund ? null : winnerId,
        refund ? null : loserId,
        reason || (refund ? 'refund' : 'result'),
        id
      );
      return { ok: true, stake: row.stake, refunded: refund };
    });
  }

  function recover() {
    const pending = db.prepare('SELECT id FROM table_matches WHERE closed_at IS NULL').all();
    for (const { id } of pending) close(id, { refund: true, reason: 'restart' });
    return pending.length;
  }

  return { buyPass, getPass, open, close, recover };
}
