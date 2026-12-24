const ELEVATOR_CURTAIN_FALLBACK_CSS = `
#lz-onboarding-curtain{position:fixed;inset:0;z-index:9998;display:grid;place-items:center;padding:20px;background:radial-gradient(ellipse 64% 46% at 50% 10%,rgba(204,247,58,.24),transparent 62%),var(--lz-bg,#f4f6f9);opacity:1;pointer-events:all;transition:opacity .26s ease;font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);color:var(--lz-ink,#14181f);user-select:none}
#lz-onboarding-curtain .elev-card{width:min(390px,88vw);padding:24px 26px 22px;background:var(--lz-white,#fff);border:var(--lz-stroke-lg,2.5px) solid var(--lz-ink,#14181f);border-radius:var(--lz-r-xl,20px);box-shadow:var(--lz-shadow-lg,8px 8px 0 rgba(20,24,31,.20),0 24px 56px rgba(15,22,34,.18));display:flex;flex-direction:column;gap:14px}
#lz-onboarding-curtain .elev-eyebrow{align-self:flex-start;padding:3px 10px;border-radius:var(--lz-r-xs,6px);background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);font:900 10.5px/1.1 var(--font-display);letter-spacing:.15em}
#lz-onboarding-curtain .elev-title{margin:0;font:italic 900 22px/1.15 var(--font-display);color:var(--lz-ink,#14181f)}
#lz-onboarding-curtain .elev-display{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border-radius:var(--lz-r-md,12px);background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);box-shadow:var(--lz-shadow-lime,3px 3px 0 #ccf73a)}
#lz-onboarding-curtain .elev-arrow{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:10px;background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);animation:elevBounce .75s ease-in-out infinite alternate}
#lz-onboarding-curtain .elev-arrow svg{width:20px;height:20px}
@keyframes elevBounce{from{transform:translateY(2px)}to{transform:translateY(-3px)}}
#lz-onboarding-curtain .elev-floor{font:italic 900 44px/1 var(--font-display);letter-spacing:.03em;font-variant-numeric:tabular-nums;color:var(--lz-lime,#ccf73a)}
#lz-onboarding-curtain .elev-dest{font:800 12px/1.2 var(--font-ui);color:var(--lz-white,#fff);opacity:.85;text-align:right;font-variant-numeric:tabular-nums}
#lz-onboarding-curtain .elev-track{height:12px;border-radius:999px;overflow:hidden;background:var(--lz-surface-soft,#eef2f7);border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f)}
#lz-onboarding-curtain .elev-bar{height:100%;width:12%;border-radius:999px;background:var(--lz-lime,#ccf73a);transition:width .22s var(--lz-ease,cubic-bezier(.2,.8,.2,1))}
#lz-onboarding-curtain .elev-status{margin:0;font:700 12.5px/1.3 var(--font-ui);color:var(--lz-sub,#5b6675)}
`;

function mountElevatorCurtainLocal({
  floor = '1F',
  progressPct = 12,
  status = '正在直达 1802 室 · 江景落地窗已就绪',
  eyebrow = 'LIUZHOU BAYVIEW RESIDENCE',
  title = '柳江湾景公寓 · 观光电梯',
  destText = '18F · 1802',
} = {}) {
  if (!document.getElementById('lz-onboarding-curtain-style')) {
    const st = document.createElement('style');
    st.id = 'lz-onboarding-curtain-style';
    st.textContent = ELEVATOR_CURTAIN_FALLBACK_CSS;
    document.head.appendChild(st);
  }
  let curtain = document.getElementById('lz-onboarding-curtain');
  if (!curtain) {
    curtain = document.createElement('div');
    curtain.id = 'lz-onboarding-curtain';
    document.body.appendChild(curtain);
  }
  curtain.hidden = false;
  curtain.style.opacity = '1';
  curtain.style.pointerEvents = 'all';
  if (!curtain.querySelector('[data-elev-floor]')) {
    curtain.innerHTML = `
      <div class="elev-card">
        <span class="elev-eyebrow" data-elev-eyebrow></span>
        <h2 class="elev-title" data-elev-title></h2>
        <div class="elev-display">
          <span class="elev-arrow"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15.5V4.5M5.5 9L10 4.5 14.5 9"/></svg></span>
          <span class="elev-floor" data-elev-floor></span>
          <span class="elev-dest">TARGET<br><span data-elev-dest></span></span>
        </div>
        <div class="elev-track"><div class="elev-bar" data-elev-bar style="width:${progressPct}%"></div></div>
        <p class="elev-status" data-elev-status></p>
      </div>
    `;
  }
  const eyebrowEl = curtain.querySelector('[data-elev-eyebrow], .elev-eyebrow');
  const titleEl = curtain.querySelector('[data-elev-title], .elev-title');
  let destEl = curtain.querySelector('[data-elev-dest]');
  if (!destEl) {
    const destWrap = curtain.querySelector('.elev-dest');
    if (destWrap) {
      destWrap.innerHTML = 'TARGET<br><span data-elev-dest></span>';
      destEl = destWrap.querySelector('[data-elev-dest]');
    }
  }
  const fl = curtain.querySelector('[data-elev-floor]');
  const bar = curtain.querySelector('[data-elev-bar]');
  const st = curtain.querySelector('[data-elev-status]');
  if (eyebrowEl && eyebrow) eyebrowEl.textContent = eyebrow;
  if (titleEl && title) titleEl.textContent = title;
  if (destEl && destText) destEl.textContent = destText;
  if (fl) {
    fl.textContent = floor;
    fl.style.fontSize = String(floor || '').length > 4 ? '24px' : '';
  }
  if (bar) bar.style.width = `${progressPct}%`;
  if (st) st.textContent = status;
  return curtain;
}

export function removeOnboardingCurtainImmediate() {
  if (typeof document === 'undefined') return;
  document.getElementById('lz-onboarding-curtain')?.remove?.();
}


export function createResidenceEntry({
  engine, player, detailCuller, perfManager, titleStage, apt, residentSession, progressStore,
  getPropertyDef, PROPERTIES_CATALOG, findSavedIndoorProperty, applySavedWorldState, goHome, setPlayMode,
  refreshApartmentIdCardFrame, getRealEstate, getHud, getSavedState, getStartMenu, getPlayFov,
}) {
  function snapCameraToIndoorSpawn(spawnPos, spawnYaw) {
    if (!engine?.setCameraImmediate || !Array.isArray(spawnPos)) return;
    const sx = Number(spawnPos[0]) || 0;
    const sy = Number(spawnPos[1]) || 0;
    const sz = Number(spawnPos[2]) || 0;
    const yaw = Number.isFinite(Number(spawnYaw)) ? Number(spawnYaw) : 0;
    const eyeY = sy + 1.56;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    // 入户流程稍后统一刷新视野、裁剪和首帧，此处只定位镜头。
    engine.setCameraImmediate([sx, eyeY, sz], [sx + fx * 3.0, eyeY - 0.08, sz + fz * 3.0], { skipRender: true });
  }

  function getPrimaryHomeIdSafe() {
    return (
      getRealEstate()?.getPrimaryPropertyId?.() ||
      progressStore?.getPropertiesState?.()?.primaryId ||
      'apt_1802'
    );
  }

  function getPrimaryHomeDefSafe() {
    const pid = getPrimaryHomeIdSafe();
    return (
      getRealEstate()?.getPrimaryPropertyDef?.() ||
      getPropertyDef(pid) ||
      getPropertyDef('apt_1802') ||
      null
    );
  }

  function getPrimaryHomeLabel() {
    const def = getPrimaryHomeDefSafe();
    return def?.name || '柳江湾景公寓 1802 室';
  }

  function getResidenceTransitionMetaSafe(propertyId = '') {
    const pid =
      (typeof propertyId === 'string' && propertyId.trim()) ||
      getPrimaryHomeIdSafe();
    const fromRealEstate = getRealEstate()?.getResidenceTransitionMeta?.(pid);
    if (fromRealEstate && typeof fromRealEstate === 'object') {
      return fromRealEstate;
    }
    const def = getPropertyDef(pid) || null;
    const name = def?.name || '柳江湾景公寓 1802 室';
    const shortLabel = def?.shortLabel || '1802 江景公寓';
    if (pid === 'apt_1802') {
      return {
        propertyId: 'apt_1802',
        name,
        shortLabel,
        floorFrom: '1F',
        floorMid: '6F',
        floorNear: '12F',
        floorTo: '18F',
        statusInit: '正在直达 1802 室 · 江景落地窗已就绪',
        statusMid: '观光电梯上行中 · 俯瞰文惠桥',
        statusNear: '正在打开 1802 室入户门',
        statusDone: '已抵达 1802 室 · 欢迎入住',
        welcomeToast: '欢迎回到 柳江湾景公寓 1802 室',
      };
    }
    return {
      propertyId: pid,
      name,
      shortLabel,
      floorFrom: '1F',
      floorMid: '直达',
      floorNear: '入户',
      floorTo: shortLabel,
      statusInit: `正在前往 ${name}`,
      statusMid: `抵达 ${def?.district || '柳州地标'} · 专属入户通道`,
      statusNear: `正在打开 ${shortLabel} 入户门`,
      statusDone: `已抵达 ${name} · 欢迎回家`,
      welcomeToast: `欢迎回到 ${name}`,
    };
  }

  function syncPrimaryHomeAcrossUi() {
    const props = progressStore?.getPropertiesState?.() || { owned: ['apt_1802'], primaryId: 'apt_1802' };
    const primaryId = getPrimaryHomeIdSafe();
    const primaryDef = getPrimaryHomeDefSafe();
    getHud()?.setPrimaryHome?.(primaryDef);
    const residences = getRealEstate()?.getResidences?.() || PROPERTIES_CATALOG || [];
    const ownedIds = Array.isArray(props.owned) ? props.owned : ['apt_1802'];
    getHud()?.setPropertyPois?.(residences, { ownedIds, primaryId });
    refreshApartmentIdCardFrame();
  }

  function ensureOnboardingCurtain({
    floor = '1F',
    progressPct = 18,
    status = '正在直达 1802 室 · 江景落地窗已就绪',
    eyebrow = 'LIUZHOU BAYVIEW RESIDENCE',
    title = '柳江湾景公寓 · 观光电梯',
    destText = '18F · 1802',
  } = {}) {
    if (typeof document === 'undefined' || !document.body) return null;
    const curtain = mountElevatorCurtainLocal({ floor, progressPct, status, eyebrow, title, destText });
    curtain.dataset.fading = '0';
    curtain.style.transition = 'opacity 0.26s ease';
    curtain.style.opacity = '1';
    curtain.style.pointerEvents = 'all';
    return curtain;
  }

  function updateElevatorCurtain(curtain, floor, progressPct, status) {
    if (!curtain || !curtain.isConnected) return;
    const floorEl = curtain.querySelector('[data-elev-floor]');
    const barEl = curtain.querySelector('[data-elev-bar]');
    const statusEl = curtain.querySelector('[data-elev-status]');
    if (floorEl && floor) {
      floorEl.textContent = floor;
      floorEl.style.fontSize = String(floor).length > 4 ? '24px' : '';
    }
    if (barEl && Number.isFinite(progressPct)) barEl.style.width = `${progressPct}%`;
    if (statusEl && status) statusEl.textContent = status;
  }

  function enterApartmentWithCurtain({ wakeUp = false, applySaved = false, propertyId = '', onDone = null } = {}) {
    const pendingSavedState = getSavedState();
    const savedPid =
      applySaved && pendingSavedState
        ? findSavedIndoorProperty(
            Number(pendingSavedState.x),
            Number(pendingSavedState.y),
            Number(pendingSavedState.z)
          )
        : null;
    const targetPid =
      savedPid ||
      (typeof propertyId === 'string' && propertyId.trim()) ||
      getPrimaryHomeIdSafe();
    const meta = getResidenceTransitionMetaSafe(targetPid);
    const destText =
      meta.propertyId === 'apt_1802'
        ? '18F · 1802'
        : meta.floorTo && meta.shortLabel && !String(meta.shortLabel).includes(String(meta.floorTo))
          ? `${meta.floorTo} · ${meta.shortLabel}`
          : meta.shortLabel || meta.floorTo || meta.name;
    const curtainTitle =
      meta.propertyId === 'apt_1802'
        ? '柳江湾景公寓 · 观光电梯'
        : meta.name || '柳州安居 · 专属入户';
    const curtainEyebrow =
      meta.propertyId === 'apt_1802'
        ? 'LIUZHOU BAYVIEW RESIDENCE'
        : 'LIUZHOU LANDMARK RESIDENCE';

    const curtain = ensureOnboardingCurtain({
      floor: meta.floorFrom || '1F',
      progressPct: 18,
      status: meta.statusInit || `正在前往 ${meta.name}`,
      eyebrow: curtainEyebrow,
      title: curtainTitle,
      destText,
    });

    const isCurrent = residentSession.capture();
    const runEnterWork = () => {
      if (!isCurrent()) return;
      updateElevatorCurtain(curtain, meta.floorMid || '6F', 48, meta.statusMid || `正在抵达 ${meta.shortLabel}`);

      if (titleStage.isActive) titleStage.exitTitle();
      const startMenu = getStartMenu();
      if (startMenu?.isVisible) startMenu.hide();

      let entered = false;
      let enterRes = null;
      if (applySaved && pendingSavedState) {
        const savedYaw = Number.isFinite(Number(pendingSavedState.yaw))
          ? Number(pendingSavedState.yaw)
          : undefined;
        entered = Boolean(applySavedWorldState(pendingSavedState));
        if (entered) {
          snapCameraToIndoorSpawn(
            [player.position.x, player.position.y, player.position.z],
            savedYaw ?? player.facingYaw ?? player.lookYaw ?? apt?.entrySpawnYaw ?? 0
          );
        }
      }
      if (!entered) {
        enterRes = goHome({ wakeUp, propertyId: targetPid });
        entered = Boolean(enterRes?.ok || enterRes === true);
        if (entered) {
          const snapPos = Array.isArray(enterRes?.spawnPos)
            ? enterRes.spawnPos
            : [player.position.x, player.position.y, player.position.z];
          const snapYaw = Number.isFinite(Number(enterRes?.spawnYaw))
            ? Number(enterRes.spawnYaw)
            : Number.isFinite(Number(player.facingYaw))
              ? Number(player.facingYaw)
              : Number(player.lookYaw) || 0;
          snapCameraToIndoorSpawn(snapPos, snapYaw);
        }
      }

      updateElevatorCurtain(curtain, meta.floorNear || '12F', 78, meta.statusNear || `正在打开 ${meta.shortLabel} 入户门`);

      // 拍照亭退出时主循环已暂停。先放好室内相机，避免提前恢复绘制旧视角。
      setPlayMode(true, { deferEngineResume: true });
      const playFov = getPlayFov();
      if (engine.camera && Number.isFinite(playFov) && Math.abs(engine.camera.fov - playFov) > 0.5) {
        engine.camera.fov = playFov;
        engine.camera.updateProjectionMatrix();
      }
      player.update?.(0.016);
      engine.camera.updateMatrixWorld(true);
      detailCuller.update(engine.camera, true);
      perfManager.update(engine.camera, 1.0, { force: true, focusPos: player.position });
      if (engine.isRunning) {
        engine.renderOnce?.();
      } else {
        engine.invalidateShadows?.();
        engine.resume(); // start() 立即绘制第一帧，无需再同步绘制一遍
      }

      updateElevatorCurtain(curtain, meta.floorTo || '18F', 100, meta.statusDone || `已抵达 ${meta.name}`);

      const resolvedPid = enterRes?.propertyId || targetPid;
      const resolvedMeta = resolvedPid === meta.propertyId ? meta : getResidenceTransitionMetaSafe(resolvedPid);

      const fadeOutCurtain = () => {
        if (!isCurrent()) return;
        if (typeof onDone === 'function') {
          onDone({ propertyId: resolvedPid, meta: resolvedMeta, result: enterRes });
        }
        if (!curtain || !curtain.isConnected) return;
        curtain.dataset.fading = '1';
        curtain.style.pointerEvents = 'none';
        curtain.style.opacity = '0';
        setTimeout(() => {
          if (curtain.isConnected && curtain.dataset.fading === '1') {
            curtain.remove();
          }
        }, 280);
      };

      setTimeout(() => {
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => {
            requestAnimationFrame(fadeOutCurtain);
          });
        } else {
          fadeOutCurtain();
        }
      }, 180);
    };

    // 先让浏览器立刻绘制入户幕布卡片（<16ms 点击反馈，彻底消除冻结感），再切入目标主宅
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        setTimeout(runEnterWork, 16);
      });
    } else {
      setTimeout(runEnterWork, 16);
    }
  }


  return { getPrimaryHomeDefSafe, getPrimaryHomeLabel, syncPrimaryHomeAcrossUi, enterApartmentWithCurtain };
}
