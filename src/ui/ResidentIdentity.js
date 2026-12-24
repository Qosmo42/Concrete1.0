import { cardDialog, hostCard } from './ResidenceCards.js';
import { createSingleFlightLoader } from '../engine/SingleFlightLoader.js';
import { removeOnboardingCurtainImmediate } from './ResidenceEntry.js';

export function createResidentIdentity({
  authClient, authModal, autoStart, residentSession, progressStore, apt, engine, player, sound,
  titleStage, returnToTitle, enterApartmentWithCurtain, getHud, getIndoorManager, getRealEstate, getDirector,
}) {
  let onboardingBusy = false;
  let idCardModalEl = null;
  // The entryway and the pause menu share a single issued card. Rebuild only when the
  // resident or their saved portrait changes (including an account switch).
  const loadIdCardModule = createSingleFlightLoader(() => import('../game/IdCardCutscene.js'));
  let currentCard = null;
  let frameVersion = 0;
  function visiting() {
    const visit = getRealEstate()?.getVisitingSession?.();
    return visit?.propertyId === 'apt_1802' ? visit : null;
  }
  function getResidentCard(prof, issuedCanvas = null) {
    const id = prof.idCard || {};
    if (issuedCanvas || !currentCard || currentCard.name !== prof.name ||
        currentCard.no !== id.residentNo || currentCard.date !== id.issuedAt ||
        currentCard.room !== id.apartmentRoom || currentCard.photo !== id.photoDataUrl) {
      currentCard = {
        name: prof.name, no: id.residentNo, date: id.issuedAt, room: id.apartmentRoom, photo: id.photoDataUrl,
        ready: issuedCanvas
          ? Promise.resolve(issuedCanvas)
          : loadIdCardModule().then((mod) => new Promise((resolve) => mod.renderIdCardCanvas(prof, resolve))),
      };
    }
    return currentCard.ready;
  }

  function refreshApartmentIdCardFrame(issuedCanvas = null) {
    if (!apt?.setIdCardCanvas) return;
    const version = ++frameVersion;
    // 未进入 1802 室内且未传入新拍摄画布时延后到进屋再按需加载 IdCardCutscene，避免首屏提前拉取拍照亭模块
    if (!issuedCanvas && !getIndoorManager()?.isIndoors?.()) {
      currentCard = null;
      return;
    }
    const visit = visiting();
    if (visit) {
      apt.setIdCardCanvas(hostCard(visit));
      return;
    }
    const ready = getResidentCard(progressStore.getProfile(), issuedCanvas);
    ready.then(canvas => {
      if (version === frameVersion && !visiting()) apt.setIdCardCanvas(canvas);
    }).catch(() => {});
  }

  function handleCardKey(e) {
    if (e.code !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    closeIdCardModal();
  }

  function closeIdCardModal() {
    if (!idCardModalEl) return;
    window.removeEventListener('keydown', handleCardKey, true);
    idCardModalEl.remove();
    idCardModalEl = null;
    player.setInputLocked(false);
  }

  function openIdCardModal(fromWall = false) {
    if (idCardModalEl) {
      closeIdCardModal();
      return;
    }
    const visit = fromWall === true && visiting();
    const prof = visit ? null : progressStore.getProfile();
    const wrap = cardDialog(Boolean(visit));
    const download = wrap.querySelector('[data-idc-dl]');
    let cardCanvas;
    const ready = visit ? Promise.resolve(hostCard(visit)) : getResidentCard(prof);
    ready.then(canvas => {
      if (idCardModalEl !== wrap) return;
      cardCanvas = canvas;
      wrap.querySelector('[data-idc-slot]').appendChild(canvas);
      if (download) download.disabled = false;
    }).catch(() => {
      if (idCardModalEl !== wrap) return;
      closeIdCardModal();
      getHud()?.toast?.('名片暂时无法显示，请稍后再试');
    });
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap || e.target.closest('[data-idc-close]')) {
        sound.playUiClick?.();
        closeIdCardModal();
      } else if (download && cardCanvas && e.target.closest('[data-idc-dl]')) {
        sound.playUiClick?.();
        const a = document.createElement('a');
        a.download = `网上柳州_居民身份证_${prof.name || '市民'}.png`;
        a.href = cardCanvas.toDataURL('image/png');
        a.click();
        getHud()?.toast?.('高清身份证 PNG 已开始下载');
      }
    });
    document.body.appendChild(wrap);
    idCardModalEl = wrap;
    wrap.querySelector('[data-idc-close]')?.focus({preventScroll:true});
    window.addEventListener('keydown', handleCardKey, true);
    player.setInputLocked(true);
  }

  let renameAutoPromptedKey = '';
  const loadRenameModalModule = createSingleFlightLoader(() => import('./RenameModal.js'));
  let realRenameModal = null;
  let renamePendingOpts = null;
  function ensureRenameModal() {
    if (realRenameModal) return Promise.resolve(realRenameModal);
    return loadRenameModalModule().then(({ createRenameModal }) => {
      if (!realRenameModal) {
        realRenameModal = createRenameModal({
          sound,
          onOpenChange: (isOpen) => {
            player.setInputLocked?.(Boolean(isOpen));
          },
          onSubmit: (newName) => authClient.rename(newName),
          onSuccess: (res) => {
            if (res?.name) {
              progressStore.setDisplayName(res.name, { cloudSync: false });
              refreshApartmentIdCardFrame();
              getHud()?.toast?.(`改名成功！新昵称：${res.name}`, 3600);
            }
          },
        });
      }
      return realRenameModal;
    });
  }
  const renameModal = {
    get isOpen() {
      return Boolean(realRenameModal?.isOpen);
    },
    open(opts) {
      if (realRenameModal) return realRenameModal.open(opts);
      renamePendingOpts = opts || {};
      void ensureRenameModal().then((inst) => {
        const pending = renamePendingOpts;
        renamePendingOpts = null;
        if (pending) inst.open(pending);
      }).catch((err) => {
        renamePendingOpts = null;
        console.warn('[网上柳州] 加载改名弹窗失败:', err);
      });
      return true;
    },
    close() {
      renamePendingOpts = null;
      realRenameModal?.close?.();
    },
    dispose() {
      renamePendingOpts = null;
      realRenameModal?.dispose?.();
    },
  };

  function openFreeRenameModal({ reason = '' } = {}) {
    const user = authClient.getUser();
    const rem = Number(user?.renameChances || 0);
    if (!authClient.isLoggedIn() || rem <= 0) {
      getHud()?.toast?.('当前没有可用的免费改名机会', 2200);
      return false;
    }
    const prof = progressStore.getProfile();
    return renameModal.open({
      currentName: prof?.name || user?.nickname || '柳州市民',
      remainingChances: rem,
      reason: reason || user?.nameModerationReason || '',
    });
  }

  function maybePromptFreeRename() {
    if (autoStart || getDirector()?.isCreatorMode || !authClient.isLoggedIn()) return;
    if (!progressStore.isInitialized()) return;
    const user = authClient.getUser();
    const rem = Number(user?.renameChances || 0);
    if (rem <= 0) return;
    const promptKey = `${user.id}:${user.nameModeratedAt || 1}:${rem}`;
    if (renameAutoPromptedKey === promptKey) return;
    renameAutoPromptedKey = promptKey;
    residentSession.schedule('rename', 650, () => {
      if (titleStage.isActive || characterCreator?.isOpen || authModal?.isOpen || renameModal?.isOpen) return;
      openFreeRenameModal();
    });
  }

  // 按需懒加载办证过场（含 3D 拍照亭）与捏脸/衣柜界面（含试衣镜）
  let realIdCardCutscene = null;
  const idCardCutscene = {
    get isPlaying() {
      return Boolean(realIdCardCutscene?.isPlaying);
    },
    async play(...args) {
      const isCurrent = residentSession.capture();
      const { createIdCardCutscene } = await loadIdCardModule();
      if (!isCurrent()) return null;
      if (!realIdCardCutscene) {
        realIdCardCutscene = createIdCardCutscene({ engine, sound });
      }
      return realIdCardCutscene.play(...args);
    },
    dispose() {
      realIdCardCutscene?.dispose?.();
      realIdCardCutscene = null;
    },
  };

  const loadCharacterCreatorModule = createSingleFlightLoader(() => import('./CharacterCreator.js'));
  let realCharacterCreator = null;
  let creatorPendingOpts = null;
  function ensureCharacterCreator() {
    if (realCharacterCreator) return Promise.resolve(realCharacterCreator);
    return loadCharacterCreatorModule().then(({ createCharacterCreator }) => {
      if (!realCharacterCreator) {
        realCharacterCreator = createCharacterCreator({
          engine,
          sound,
          validateName: (name) => authClient.checkName(name),
          onComplete: async ({ name, gender, avatarLook }) => {
            const isCurrent = residentSession.capture();
            const wasOnboarding = onboardingBusy;
            onboardingBusy = false;
            player.setAvatarLook?.(avatarLook);
            if (wasOnboarding) {
              const authResidentNo =
                authClient.getUser()?.residentNo || progressStore.getProfile()?.idCard?.residentNo || '';
              // 严禁在 IdCardCutscene 之前挂载 #lz-onboarding-curtain，避免遮挡 3D 拍照亭画布 (#viewport z-index 9990)
              let prewarmedCardCanvas = null;
              try {
                const cert = await idCardCutscene.play(
                  {
                    name,
                    gender,
                    avatarLook,
                    residentNo: authResidentNo,
                    apartmentRoom: apt?.name || '柳江湾景公寓 1802 室',
                  },
                  {
                    keepCurtainOnResolve: true,
                    onReviewReady: (snap) => {
                      if (!isCurrent()) return;
                      if (snap?.idCardCanvas && snap.idCardCanvas !== prewarmedCardCanvas) {
                        prewarmedCardCanvas = snap.idCardCanvas;
                        refreshApartmentIdCardFrame(snap.idCardCanvas);
                      }
                    },
                  }
                );
                if (!isCurrent()) return;
                progressStore.setIdentity({
                  name,
                  gender,
                  avatarLook,
                  photoDataUrl: cert.photoDataUrl,
                  issuedAt: cert.issuedAt,
                  residentNo: authResidentNo || cert?.residentNo || '',
                  apartmentRoom: apt?.name || '柳江湾景公寓 1802 室',
                });
                if (cert.idCardCanvas && cert.idCardCanvas !== prewarmedCardCanvas) {
                  refreshApartmentIdCardFrame(cert.idCardCanvas);
                }
              } catch (err) {
                if (!isCurrent()) return;
                removeOnboardingCurtainImmediate();
                console.warn('[网上柳州] 证件照拍摄未完成:', err);
                onboardingBusy = true;
                characterCreator.open({ mode: 'onboarding', initialProfile: { name, gender, avatarLook }, resumeAppearance: true });
                getHud()?.toast?.('拍照未完成，确认角色后可重新拍摄');
                return;
              }
              // 云端存盘并行异步，绝不阻塞进屋；IdCardCutscene 已同步升起 1F→18F 观光电梯幕布
              Promise.resolve(progressStore.flushCloudSave?.()).catch(() => {});
              enterApartmentWithCurtain({
                wakeUp: false,
                onDone: () => getHud()?.toast?.('欢迎入住！下楼骑九号，赚第一笔柳币', 4200),
              });
            } else {
              progressStore.updateAvatarLook(avatarLook);
              refreshApartmentIdCardFrame();
              player.setInputLocked(false);
              getHud()?.toast?.('新穿搭已保存');
            }
          },
          onCancel: () => {
            const wasOnboarding = onboardingBusy;
            onboardingBusy = false;
            if (wasOnboarding) {
              returnToTitle(titleStage.currentSpotId);
            } else {
              player.setInputLocked(false);
            }
          },
        });
      }
      return realCharacterCreator;
    });
  }
  const characterCreator = {
    get isOpen() {
      return Boolean(realCharacterCreator?.isOpen);
    },
    open(opts) {
      if (realCharacterCreator) return realCharacterCreator.open(opts);
      creatorPendingOpts = opts || {};
      void ensureCharacterCreator().then((inst) => {
        const pending = creatorPendingOpts;
        creatorPendingOpts = null;
        if (pending) inst.open(pending);
      }).catch((err) => {
        creatorPendingOpts = null;
        onboardingBusy = false;
        player.setInputLocked?.(false);
        console.warn('[网上柳州] 加载角色定制模块失败:', err);
        getHud()?.toast?.('角色衣柜加载失败，请重试', 2400);
      });
    },
    close() {
      creatorPendingOpts = null;
      realCharacterCreator?.close?.();
    },
    dispose() {
      creatorPendingOpts = null;
      realCharacterCreator?.dispose?.();
    },
  };


  function startOnboarding() {
    if (onboardingBusy) return;
    onboardingBusy = true;
    characterCreator.open({ mode: 'onboarding', initialProfile: progressStore.getProfile() });
  }

  function reset() {
    onboardingBusy = false;
    renameAutoPromptedKey = '';
    currentCard = null;
    frameVersion++;
    closeIdCardModal();
    renameModal.close();
    characterCreator.close();
    idCardCutscene.dispose();
  }

  return {
    reset, startOnboarding, renameModal, characterCreator, idCardCutscene,
    refreshApartmentIdCardFrame, closeIdCardModal, openIdCardModal, openFreeRenameModal, maybePromptFreeRename,
    get cardOpen() { return Boolean(idCardModalEl); },
  };
}
