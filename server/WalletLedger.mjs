// 仅在 SqliteStore 的同步事务内调用。钱包、核销与骰桌共用版本递增和排行同步逻辑。
export function createWalletLedger({
  db,
  assertOpen,
  runInTransaction,
  readWallet,
  persistSaveRow,
  syncNetWorthLeaderboard,
}) {
  function writeWallet({ user, existingSave, profile }, ts, { mergeable = true } = {}) {
    const nextRev = (existingSave ? existingSave.saveRevision : 1) + 1;
    persistSaveRow({
      userId: user.id,
      x: existingSave?.x ?? null,
      y: existingSave?.y ?? null,
      z: existingSave?.z ?? null,
      yaw: existingSave?.yaw ?? null,
      vehicleId: existingSave?.vehicleId ?? null,
      mode: existingSave?.mode || 'foot',
      stateJson: mergeable ? walletStateJson(existingSave, nextRev) : JSON.stringify(existingSave?.state || {}),
      profile,
      saveRevision: nextRev,
      updatedAt: ts,
    });
    syncNetWorthLeaderboard(user.id, profile, { now: ts, user });
    return nextRev;
  }

  // 只有服务端执行的纯余额/核销变更可以自动合并。普通存档或 GM 修改切断这个区间。
  function walletStateJson(save, nextRev) {
    const state = save?.state || {};
    const previous = state._walletRevisions;
    const from = previous?.to === nextRev - 1 ? previous.from : nextRev - 1;
    return JSON.stringify({ ...state, _walletRevisions: { from, to: nextRev } });
  }

  function adjustUserProfileAtomic(userId, { debit = 0, credit = 0, mutate = null, now = Date.now() } = {}) {
    assertOpen();
    const uid = typeof userId === 'string' ? userId.trim() : '';
    if (!uid) return { ok: false, status: 401, error: '请先登录账号' };
    const ts = Number.isFinite(Number(now)) ? Math.floor(Number(now)) : Date.now();
    const chargeAmt = Math.max(0, Math.round(Number(debit) || 0));
    const creditAmt = Math.max(0, Math.round(Number(credit) || 0));

    return runInTransaction(() => {
      const account = readWallet(uid);
      if (!account) return { ok: false, status: 404, error: '账号不存在' };
      const { user, isAuthor, profile, currentCoins } = account;

      if (chargeAmt > 0 && !isAuthor && currentCoins < chargeAmt) {
        return {
          ok: false,
          status: 402,
          error: `柳州币不足（需要 ¥${chargeAmt.toLocaleString('zh-CN')}，当前余额 ¥${currentCoins.toLocaleString('zh-CN')}）`,
          coins: currentCoins,
        };
      }

      if (!isAuthor) {
        profile.coins = Math.max(0, currentCoins - chargeAmt + creditAmt);
      } else {
        profile.coins = currentCoins;
      }

      let extra = null;
      if (typeof mutate === 'function') {
        const res = mutate(profile, user);
        if (res && res.ok === false) {
          return res;
        }
        extra = res || null;
      }

      const nextRev = writeWallet(account, ts, { mergeable: typeof mutate !== 'function' });
      return {
        ok: true,
        user,
        profile,
        coins: isAuthor ? currentCoins : profile.coins,
        saveRevision: nextRev,
        extra,
      };
    });
  }

  // 外层事务包含所有人的进度、排行和本局记录。单人扣款失败必须抛出以回滚已成功的席位。
  function adjustDiceBalance(uid, amounts) {
    const result = adjustUserProfileAtomic(uid, amounts);
    if (!result.ok) {
      const err = new Error(result.error || '骰桌余额同步失败');
      err.diceFailure = { ok: false, status: result.status || 400, insufficientCoins: result.status === 402 };
      throw err;
    }
  }

  function openBarDiceRound({ id, tableId, wager, userIds, now = Date.now() }) {
    if (
      !id ||
      !tableId ||
      ![100, 500].includes(wager) ||
      !Array.isArray(userIds) ||
      userIds.length < 2 ||
      userIds.length > 4 ||
      new Set(userIds).size !== userIds.length
    ) {
      return { ok: false, status: 400, error: '骰桌参与信息有误，请重新发起确认' };
    }
    try {
      return runInTransaction(() => {
        const exists = db
          .prepare("SELECT id FROM bar_dice_rounds WHERE id = ? OR (table_id = ? AND status = 'open')")
          .get(id, tableId);
        if (exists) return { ok: false, status: 409, error: '该局已处理或本桌尚有未完成的结算' };
        for (const uid of userIds) adjustDiceBalance(uid, { debit: wager, now });
        db.prepare(
          `
          INSERT INTO bar_dice_rounds (id, table_id, wager, players_json, status, created_at)
          VALUES (?, ?, ?, ?, 'open', ?)
        `
        ).run(id, tableId, wager, JSON.stringify(userIds), now);
        return { ok: true, pot: wager * userIds.length };
      });
    } catch (err) {
      if (!err.diceFailure) throw err;
      return {
        ...err.diceFailure,
        error: err.diceFailure.insufficientCoins
          ? '有玩家柳州币不足，本桌未扣款，请重新发起'
          : '扣款未完成，本桌未扣款',
      };
    }
  }

  function closeBarDiceRound(id, { winnerId = '', refund = false, now = Date.now() } = {}) {
    return runInTransaction(() => {
      const row = db.prepare('SELECT * FROM bar_dice_rounds WHERE id = ?').get(id);
      if (!row || row.status !== 'open') return { ok: false, status: 409, error: '该局已结算或不存在' };
      const players = JSON.parse(row.players_json);
      if (!refund && !players.includes(winnerId)) return { ok: false, status: 409, error: '胜方不在本局名单内' };
      const pot = row.wager * players.length;
      if (refund) {
        for (const uid of players) adjustDiceBalance(uid, { credit: row.wager, now });
      } else {
        adjustDiceBalance(winnerId, { credit: pot, now });
      }
      db.prepare('UPDATE bar_dice_rounds SET status = ?, winner_id = ?, closed_at = ? WHERE id = ?').run(
        refund ? 'refunded' : 'settled',
        refund ? null : winnerId,
        now,
        id
      );
      return { ok: true, pot, refunded: refund };
    });
  }

  function recoverBarDiceRounds() {
    assertOpen();
    const unfinished = db.prepare("SELECT id FROM bar_dice_rounds WHERE status = 'open'").all();
    for (const { id } of unfinished) closeBarDiceRound(id, { refund: true });
    return unfinished.length;
  }

  return { writeWallet, adjustUserProfileAtomic, openBarDiceRound, closeBarDiceRound, recoverBarDiceRounds };
}
