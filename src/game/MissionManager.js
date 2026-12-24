import { getVehicleHandling, getVehicleDef } from '../player/VehicleRegistry.js';

/**
 * 网上柳州 · 滨江漂移挑战引擎（MissionManager）
 *
 * - 专注滨江漂移挑战（startDriftChallenge）：驾驶可漂移四轮跑车 60 秒内累计 1200 漂移分立奖柳币与经验；
 *   支持连续漂移连击倍率（×1.0 → ×2.0）与连击熟练度额外奖励；
 *   AE86 严格对齐 VehicleRegistry 享 1.8× 漂移收益加成，叠加市民等级收益倍率与全城热点加成；
 *   连续挑战强制 30 秒冷却，防止宏脚本高频连刷。
 * - 已全面下线旧版出租车跑客与柳快送外卖玩法，保留安全兼容空壳方法防止历史调用报错。
 */

const DRIFT_BASE_REWARD = 160;
const AE86_DRIFT_MULT = 1.8;
const DRIFT_TARGET_SCORE = 1200;
const DRIFT_DURATION_SEC = 60;
const DRIFT_XP_REWARD = 35;
const DRIFT_START_COOLDOWN_SEC = 30;
const DRIFT_COMBO_WINDOW_SEC = 3.2;

export function createMissionManager({
  player = null,
  progressStore = null,
  npcSystem = null,
  sound = null,
  hud = null,
  roadNav = null,
  cityPulse = null,
  leaderboardClient = null,
} = {}) {
  let pulseEngine = cityPulse;
  let lbClient = leaderboardClient;
  const listeners = new Set();
  const receiptListeners = new Set();
  let active = null;
  let lastReceipt = null;
  let missionSeq = 0;
  let notifyAccum = 0;
  let driftCooldownUntilMs = 0;
  let disposed = false;

  function getDriftCooldownSec() {
    return Math.max(0, Math.ceil((driftCooldownUntilMs - Date.now()) / 1000));
  }

  function setCityPulse(cp) {
    pulseEngine = cp || null;
  }

  function getPlayerPos() {
    const p = player?.position;
    return { x: Number(p?.x) || 0, y: Number(p?.y) || 0, z: Number(p?.z) || 0 };
  }

  function resolveDriftReward() {
    const vehicleId = player?.activeVehicle || player?.vehicleInfo?.type || '';
    const isAe86 = vehicleId === 'ae86';
    const carMult = isAe86 ? AE86_DRIFT_MULT : 1.0;
    const baseAfterCar = Math.round(DRIFT_BASE_REWARD * carMult);

    const rawEarnMult = Number(progressStore?.getEarningsMultiplier?.());
    const earnMult = Number.isFinite(rawEarnMult) && rawEarnMult > 0 ? rawEarnMult : 1.0;

    const pos = getPlayerPos();
    const pulseRes = pulseEngine?.getActiveBonusFor?.('drift', pos);
    const rawPulseMult =
      typeof pulseRes === 'number' ? pulseRes : Number(pulseRes?.mult);
    const pulseMult = Number.isFinite(rawPulseMult) && rawPulseMult > 0 ? rawPulseMult : 1.0;
    const pulseLabel =
      pulseRes && typeof pulseRes === 'object' && typeof pulseRes.label === 'string'
        ? pulseRes.label.trim()
        : '';

    const totalReward = Math.round(baseAfterCar * earnMult * pulseMult);
    return {
      isAe86,
      carMult,
      baseAfterCar,
      earnMult,
      pulseMult,
      pulseLabel,
      totalReward,
    };
  }

  function cleanupMissionVisuals() {
    roadNav?.clearDestination?.();
  }

  function emitChange() {
    const snap = getActiveMission();
    for (const fn of listeners) {
      try {
        fn(snap);
      } catch (err) {
        console.warn('[MissionManager] listener error:', err);
      }
    }
  }

  function emitReceipt(receipt) {
    lastReceipt = receipt;
    for (const fn of receiptListeners) {
      try {
        fn(receipt);
      } catch (err) {
        console.warn('[MissionManager] receipt listener error:', err);
      }
    }
  }

  // ---------- 滨江漂移挑战 ----------
  function startDriftChallenge() {
    if (player?.mode !== 'drive') {
      hud?.toast?.('请先坐进可漂移四轮跑车（如 AE86 / RX-7 / N Vision 74 / Countach）再开启滨江漂移挑战！', 3400);
      return null;
    }
    const curVid = player?.activeVehicle || player?.vehicleInfo?.type || 'ae86';
    const handling = getVehicleHandling(curVid);
    if (!handling?.canDrift) {
      const vDef = getVehicleDef(curVid);
      const vName = vDef ? vDef.name.split('·')[0].trim() : curVid;
      hud?.toast?.(`「${vName}」为非漂移底盘，请换乘 AE86 / RX-7 / 银梭 / N Vision 74 / Countach 挑战漂移！`, 3600);
      return null;
    }
    const cdSec = getDriftCooldownSec();
    if (cdSec > 0) {
      sound?.playUiClick?.();
      hud?.toast?.(`滨江漂移挑战冷却中，请 ${cdSec} 秒后再开启下一轮！`, 2600);
      return null;
    }
    driftCooldownUntilMs = Date.now() + DRIFT_START_COOLDOWN_SEC * 1000;
    missionSeq++;
    cleanupMissionVisuals();
    const bonus = resolveDriftReward();
    active = {
      seq: missionSeq,
      type: 'drift',
      stage: 'active',
      title: '滨江漂移挑战',
      badge: bonus.isAe86 ? `滨江漂移挑战 · AE86 收益 ×${AE86_DRIFT_MULT}` : '滨江漂移挑战 · 60 秒连漂冲刺',
      target: null,
      driftScore: 0,
      driftTarget: DRIFT_TARGET_SCORE,
      driftCombo: 0,
      maxDriftCombo: 0,
      driftComboTimer: 0,
      wasDriftingLastTick: false,
      curDriftDuration: 0,
      baseReward: DRIFT_BASE_REWARD,
      reward: bonus.totalReward,
      isAe86: bonus.isAe86,
      vehicleId: curVid,
      elapsedSec: 0,
      timeLeft: DRIFT_DURATION_SEC,
      timeTotal: DRIFT_DURATION_SEC,
      distance: 0,
    };

    sound?.playUiClick?.();
    const aeTag = bonus.isAe86 ? `（AE86 ×${AE86_DRIFT_MULT} 加成）` : '';
    hud?.toast?.(
      `滨江漂移挑战开始！60 秒内连续甩尾累计 ${DRIFT_TARGET_SCORE} 分立奖 +¥${bonus.totalReward}${aeTag}（连漂最高 ×2.0 提速）！`,
      3600
    );
    emitChange();
    return getActiveMission();
  }

  function cancelMission(reason = '已放弃当前任务') {
    if (!active) return false;
    missionSeq++;
    active = null;
    cleanupMissionVisuals();
    if (reason) hud?.toast?.(reason, 2200);
    emitChange();
    return true;
  }

  function update(dt) {
    if (disposed || !active) return;
    const safeDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));

    const speed = Math.max(0, Number(player?.speed) || 0);
    active.elapsedSec = (active.elapsedSec || 0) + safeDt;
    active.timeLeft = Math.max(0, active.timeLeft - safeDt);

    if (active.timeLeft <= 0) {
      const title = active.title;
      missionSeq++;
      active = null;
      cleanupMissionVisuals();
      hud?.toast?.(`「${title}」已超时，下次再接再厉！`, 3000);
      emitChange();
      return;
    }

    if (active.type === 'drift') {
      const vi = player?.vehicleInfo;
      const isDriftingNow = Boolean(player?.mode === 'drive' && vi?.drifting && speed > 4.5);
      if (isDriftingNow) {
        if (!active.wasDriftingLastTick) {
          active.driftCombo = active.driftComboTimer > 0 ? active.driftCombo + 1 : 1;
          if (active.driftCombo > active.maxDriftCombo) active.maxDriftCombo = active.driftCombo;
          active.curDriftDuration = 0;
        }
        active.wasDriftingLastTick = true;
        active.curDriftDuration += safeDt;
        active.driftComboTimer = DRIFT_COMBO_WINDOW_SEC;

        const comboMult = 1 + Math.min(1.0, Math.max(0, active.driftCombo - 1) * 0.25);
        const slip = Math.abs(Number(vi.driftSlip ?? vi.slipAngle) || 0.35);
        active.driftScore += speed * (12 + slip * 28) * comboMult * safeDt;
        active.distance += speed * safeDt * 0.001;
        if (active.driftScore >= active.driftTarget) {
          const bonus = resolveDriftReward();
          const comboExtra = Math.min(80, Math.max(0, (active.maxDriftCombo - 1) * 18));
          const reward = bonus.totalReward + comboExtra;
          const seq = active.seq;
          const dur = Math.max(1, Math.round(active.elapsedSec));
          const maxCombo = active.maxDriftCombo || 1;
          const distKm = Number((active.distance || 0).toFixed(2));
          const speedScore = Math.max(1200, Math.round(active.driftScore + Math.max(0, active.timeLeft) * 28));
          const vid = active.vehicleId || player?.activeVehicle || 'ae86';
          missionSeq++;
          active = null;
          driftCooldownUntilMs = Math.max(driftCooldownUntilMs, Date.now() + DRIFT_START_COOLDOWN_SEC * 1000);
          cleanupMissionVisuals();

          progressStore?.addCoins?.(reward, 'drift_challenge');
          progressStore?.addXp?.(DRIFT_XP_REWARD, 'drift_challenge');
          progressStore?.recordDailyBountyProgress?.('minigame', 1);

          if (lbClient && typeof lbClient.submitScore === 'function') {
            Promise.resolve()
              .then(() =>
                lbClient.submitScore({
                  board: 'drift_challenge',
                  score: speedScore,
                  meta: { vehicleId: vid, durationSec: dur, maxCombo },
                })
              )
              .catch(() => {});
          }

          const items = [
            {
              label: bonus.isAe86 ? `滨江漂移挑战奖金（AE86 ×${AE86_DRIFT_MULT}）` : '滨江漂移挑战奖金',
              amount: bonus.baseAfterCar,
            },
          ];
          if (comboExtra > 0) {
            items.push({
              label: `连续甩尾技巧奖（最高 ${maxCombo} 连漂）`,
              amount: comboExtra,
            });
          }
          const afterEarn = Math.round(bonus.baseAfterCar * bonus.earnMult);
          const earnDelta = afterEarn - bonus.baseAfterCar;
          if (earnDelta > 0) {
            items.push({
              label: `市民等级收益加成 (×${bonus.earnMult.toFixed(2)})`,
              amount: earnDelta,
            });
          }
          const pulseDelta = bonus.totalReward - afterEarn;
          if (pulseDelta > 0) {
            items.push({
              label: bonus.pulseLabel
                ? `全城热点加成（${bonus.pulseLabel}）`
                : `全城热点加成 (×${bonus.pulseMult.toFixed(1)})`,
              amount: pulseDelta,
            });
          }

          sound?.playMissionSuccess?.();
          sound?.playCoinChime?.();
          const aeHint = bonus.isAe86 ? ` · AE86 漂移 ×${AE86_DRIFT_MULT}` : '';
          const comboHint = maxCombo >= 2 ? ` · ${maxCombo}连漂` : '';
          hud?.toast?.(
            `滨江漂移挑战达成！入账 +¥${reward} 柳币（+${DRIFT_XP_REWARD} XP${aeHint}${comboHint}）`,
            4200
          );
          emitReceipt({
            id: `rcpt_drift_${seq}`,
            type: 'drift',
            title: '滨江漂移挑战结算单',
            routeText: '柳江滨江大道 · 极限连漂达标',
            items,
            totalEarned: reward,
            grossEarned: reward,
            penalties: 0,
            rating: maxCombo >= 3 ? 5.0 : 4.8,
            streak: maxCombo,
            distanceKm: distKm,
            durationSec: dur,
          });
          emitChange();
          return;
        }
      } else {
        active.wasDriftingLastTick = false;
        if (active.driftComboTimer > 0) {
          active.driftComboTimer = Math.max(0, active.driftComboTimer - safeDt);
          if (active.driftComboTimer <= 0) {
            active.driftCombo = 0;
          }
        }
      }
    }

    notifyAccum += safeDt;
    if (notifyAccum >= 0.2) {
      notifyAccum = 0;
      emitChange();
    }
  }

  function getActiveMission() {
    if (!active) return null;
    return {
      type: active.type,
      stage: active.stage,
      phaseLabel: '60 秒漂移冲刺',
      title: active.title,
      badge: active.badge,
      targetName: '柳江滨江大道自由漂移',
      distance: 0,
      timeLeft: Math.ceil(active.timeLeft || 0),
      remainingSec: Math.ceil(active.timeLeft || 0),
      timeTotal: active.timeTotal || DRIFT_DURATION_SEC,
      meterFare: null,
      tripDistanceKm: null,
      rating: 5.0,
      penalties: 0,
      recentFine: 0,
      traitLabel: '',
      surge: active.driftCombo > 1 ? Number((1 + Math.min(1.0, (active.driftCombo - 1) * 0.25)).toFixed(2)) : 1,
      surgeMultiplier: active.driftCombo > 1 ? Number((1 + Math.min(1.0, (active.driftCombo - 1) * 0.25)).toFixed(2)) : 1,
      streak: active.driftCombo || 0,
      maxStreak: active.maxDriftCombo || 0,
      distanceKm: Number((active.distance || 0).toFixed(2)),
      dishName: '',
      merchantName: '',
      pickProgress: null,
      soupIntegrity: null,
      foodTemp: null,
      driftScore: Math.round(active.driftScore || 0),
      driftTarget: active.driftTarget || DRIFT_TARGET_SCORE,
      targetScore: active.driftTarget || DRIFT_TARGET_SCORE,
      reward: active.reward || DRIFT_BASE_REWARD,
    };
  }

  function getLastReceipt() {
    return lastReceipt;
  }

  function clearLastReceipt() {
    lastReceipt = null;
  }

  function onReceipt(fn) {
    if (typeof fn !== 'function') return () => {};
    receiptListeners.add(fn);
    return () => receiptListeners.delete(fn);
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    missionSeq++;
    active = null;
    cleanupMissionVisuals();
    listeners.clear();
    receiptListeners.clear();
  }

  return {
    getLastReceipt,
    clearLastReceipt,
    onReceipt,
    startDriftChallenge,
    setLeaderboardClient(client) {
      lbClient = client || null;
    },
    getDriftCooldownSec,
    cancelMission,
    getActiveMission,
    setCityPulse,
    onChange,
    update,
    dispose,
  };
}
