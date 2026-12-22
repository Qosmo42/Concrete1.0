import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { CosmeticShopModal } from './components/CosmeticShopModal';
import { WardrobeModal } from './components/WardrobeModal';
import { COSMETIC_CATALOG } from './data/cosmetics';
import { GameHUD, StoryLeadInfo } from './components/GameHUD';
import { OriginChoice, OriginModal } from './components/OriginModal';
import { MissionsModal } from './components/MissionsModal';
import { NpcDialogueModal } from './components/NpcDialogueModal';
import { PowersModal } from './components/PowersModal';
import { StoryIntroModal } from './components/StoryIntroModal';
import { PhoneModal } from './components/PhoneModal';
import { NpcActionSheet } from './components/NpcActionSheet';
import { AccidentOverlay } from './components/AccidentOverlay';
import { LossOverlay } from './components/LossOverlay';
import { applyRep, mealPrice, tipPrice } from './game/reputation';
import { CaseBoardModal } from './components/CaseBoardModal';
import type { ServiceKind } from './data/places';
import { addMessages, answer, contactForSpeaker, emptyPhone, markRead, REPLIES, startingPhone, unreadCount } from './data/phone';
import { TitleOverlay } from './components/TitleOverlay';
import { TouchControls } from './components/TouchControls';
import { DISTRICTS } from './data/districts';
import { getNextMainChapter, PROLOGUE_QUEST } from './data/missions';
import { applyXp, SAVE_VERSION, xpForLevel } from './game/progression';
import { chooseOrigin, discoverTomes, emptyPowers, migrateLegacyPowers, openSlots, reconcile, Result } from './game/powerSystem';
import { TOMES } from './data/tomes';
import { NPCS } from './data/npcs';
import { GameEngine, type CaseOffer } from './game/GameEngine';
import {
  CommsMessage,
  CosmeticItem,
  DistrictInfo,
  FloatingEventNotice,
  HeroProfile,
  HudSnapshot,
  PlayerProgression,
  QuestDefinition,
} from './types/game';

const SAVE_KEY = 'apex_genesis_save_v5';
const LEGACY_SAVE_KEY = 'apex_genesis_save_v4';

function detectInitialTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.innerWidth < 860
  );
}

const DEFAULT_HERO_PROFILE: HeroProfile = {
  name: 'Nova',
  origin: 'street',
  build: 'athletic',
  skinTone: '#e6b89c',
  hairColor: '#1e293b',
  starterAccent: '#38bdf8',
};

function createFreshProgression(profile: HeroProfile = DEFAULT_HERO_PROFILE): PlayerProgression {
  // Scene 0: no powers yet. Genesis Core + starter power arrive after the accident.

  return {
    heroProfile: { ...profile },
    level: 1,
    xp: 0,
    xpToNext: xpForLevel(1),
    skillPoints: 0,
    money: 150,
    skillRanks: {},
    powers: emptyPowers(),
    phone: startingPhone(),
    ownedCosmetics: ['suit_rookie', 'head_bare', 'back_none', 'aura_cyan'],
    equippedCosmetics: {
      suit: 'suit_rookie',
      headgear: 'head_bare',
      backgear: 'back_none',
      aura: 'aura_cyan',
    },
    completedMainChapters: 0,
    completedQuestIds: [],
    visitedDistricts: ['brick_quarter'],
    totalDestroyedProps: 0,
    totalEnemiesDefeated: 0,
    prologueDone: false,
    saveVersion: SAVE_VERSION,
    crimesStopped: 0,
    trust: 50,
    fear: 10,
  };
}

function loadSavedProgression(): { prog: PlayerProgression; hasSave: boolean } {
  try {
    const raw = localStorage.getItem(SAVE_KEY) ?? localStorage.getItem(LEGACY_SAVE_KEY);
    if (!raw) return { prog: createFreshProgression(), hasSave: false };
    const parsed = JSON.parse(raw) as Partial<PlayerProgression>;
    if (parsed.saveVersion !== SAVE_VERSION && parsed.saveVersion !== 4) return { prog: createFreshProgression(), hasSave: false };
    const fresh = createFreshProgression(parsed.heroProfile ?? DEFAULT_HERO_PROFILE);
    const merged: PlayerProgression = {
      ...fresh,
      ...parsed,
      heroProfile: { ...DEFAULT_HERO_PROFILE, ...(parsed.heroProfile ?? {}) },
      skillRanks: { ...(parsed.skillRanks ?? {}) },
      equippedCosmetics: { ...fresh.equippedCosmetics, ...(parsed.equippedCosmetics ?? {}) },
      ownedCosmetics: parsed.ownedCosmetics ?? fresh.ownedCosmetics,
      completedQuestIds: parsed.completedQuestIds ?? [],
      visitedDistricts: parsed.visitedDistricts ?? ['brick_quarter'],
      phone: parsed.phone ?? (parsed.prologueDone ? emptyPhone() : startingPhone()),
      saveVersion: SAVE_VERSION,
    };
    // v4 saves: map the old strains onto tomes and refund every point
    const migrated = parsed.saveVersion === 4 ? migrateLegacyPowers(merged, parsed.heroProfile?.strain) : merged;
    // Always re-validate (enforces the 3-tome cap, prerequisites and loadout)
    return { prog: reconcile(migrated), hasSave: true };
  } catch {
    return { prog: createFreshProgression(), hasSave: false };
  }
}

const INITIAL_HUD: HudSnapshot = {
  hp: 150,
  maxHp: 150,
  energy: 100,
  maxEnergy: 100,
  speed: 0,
  isFlying: false,
  isAirborne: false,
  comboCount: 0,
  phoenixReady: false,
  currentDistrict: DISTRICTS.brick_quarter,
  playerPos: { x: -19, y: 0, z: 15 },
  playerYaw: Math.atan2(3, 7),
  cameraYaw: Math.atan2(3, 7) + Math.PI,
  activeQuest: null,
  nearbyNpc: null,
  boss: null,
  radarBlips: [],
  damageNumbers: [],
  cooldowns: {
    melee: { readyIn: 0, maxCooldown: 0.28, unlocked: true, rank: 0 },
    flare: { readyIn: 0, maxCooldown: 0.42, unlocked: false, rank: 0 },
    slam: { readyIn: 0, maxCooldown: 3.2, unlocked: false, rank: 0 },
    teleport: { readyIn: 0, maxCooldown: 3.0, unlocked: false, rank: 0 },
    mending: { readyIn: 0, maxCooldown: 6.5, unlocked: false, rank: 0 },
    dash: { readyIn: 0, maxCooldown: 1.55, unlocked: true, rank: 0 },
  },
  pointerLocked: false,
  gameOver: false,
  crimes: [],
  heroLevel: 1,
  shield: 0,
  shieldMax: 0,
  charge: 0,
  buffName: null,
  buffLeft: 0,
  canFly: false,
  place: null,
  doorPrompt: null,
  servicePrompt: null,
  wellFedLeft: 0,
  clock: '8:00 AM',
  walkMode: false,
  lockEnabled: true,
  lockTarget: null,
  items: [],
  goalDistance: null,
};


type ActiveModal = 'none' | 'skills' | 'shop' | 'wardrobe' | 'missions' | 'npc' | 'phone' | 'npc_actions' | 'cases' | 'loss';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const initialLoad = useRef(loadSavedProgression());
  const [progression, setProgression] = useState<PlayerProgression>(initialLoad.current.prog);
  const [hasSavedHero, setHasSavedHero] = useState<boolean>(initialLoad.current.hasSave);
  const progressionRef = useRef(progression);
  progressionRef.current = progression;

  const [touchMode, setTouchMode] = useState<boolean>(detectInitialTouchDevice);
  const touchModeRef = useRef(touchMode);
  touchModeRef.current = touchMode;

  const [screen, setScreen] = useState<'title' | 'accident' | 'origin' | 'intro' | 'playing'>('title');
  const [actionNpcId, setActionNpcId] = useState<string | null>(null);
  const [talkLines, setTalkLines] = useState<string[] | null>(null);
  const [flash, setFlash] = useState(false);
  const [activeModal, setActiveModal] = useState<ActiveModal>('none');
  const [activeNpcId, setActiveNpcId] = useState<string | null>(null);
  const [justCompletedTalkStep, setJustCompletedTalkStep] = useState(false);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const hudRef = useRef(hud);
  hudRef.current = hud;
  const [events, setEvents] = useState<FloatingEventNotice[]>([]);
  const [commsMessage, setCommsMessage] = useState<CommsMessage | null>(null);
  const [districtBanner, setDistrictBanner] = useState<DistrictInfo | null>(null);
  const [objective, setObjective] = useState<{ quest: string; step: string; title: string; text: string } | null>(null);
  const objectiveTimer = useRef<number | null>(null);
  const [muted, setMuted] = useState(false);

  const eventIdRef = useRef(1);
  const commsIdRef = useRef(1);
  const commsTimerRef = useRef<number | null>(null);
  const districtTimerRef = useRef<number | null>(null);

  // Persist save when playing
  useEffect(() => {
    if (screen === 'playing') {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(progression));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [progression, screen]);

  const pushEvent = useCallback(
    (text: string, tone: FloatingEventNotice['tone']) => {
      const id = eventIdRef.current++;
      setEvents((prev) => [...prev.slice(-4), { id, text, tone }]);
      window.setTimeout(() => {
        setEvents((prev) => prev.filter((item) => item.id !== id));
      }, 3400);
    },
    [],
  );

  const pushComms = useCallback((msg: Omit<CommsMessage, 'id'>) => {
    // every radio/comms line is also kept in the phone's message history
    setProgression((prev) => {
      const cid = contactForSpeaker(msg.speaker);
      const phone = addMessages(prev.phone ?? emptyPhone(), cid, [msg.text]);
      return { ...prev, phone: { threads: phone.threads.map((t) => (t.contactId === cid ? { ...t, unread: Math.max(0, t.unread - 1) } : t)) } };
    });
    const id = commsIdRef.current++;
    setCommsMessage({ ...msg, id });
    if (commsTimerRef.current) window.clearTimeout(commsTimerRef.current);
    commsTimerRef.current = window.setTimeout(() => {
      setCommsMessage((cur) => (cur?.id === id ? null : cur));
    }, 6800);
  }, []);

  const showDistrictBanner = useCallback((district: DistrictInfo) => {
    setDistrictBanner(district);
    if (districtTimerRef.current) window.clearTimeout(districtTimerRef.current);
    districtTimerRef.current = window.setTimeout(() => {
      setDistrictBanner(null);
    }, 3600);
  }, []);

  const awardProgress = useCallback(
    (moneyDelta: number, xpDelta: number, spDelta = 0, propDelta = 0, enemyDelta = 0) => {
      let leveledUp = false;
      setProgression((prev) => {
        const { next: leveled, levelsGained } = applyXp(prev, xpDelta, spDelta);
        if (levelsGained > 0) leveledUp = true;
        const next: PlayerProgression = {
          ...leveled,
          money: prev.money + moneyDelta,
          totalDestroyedProps: prev.totalDestroyedProps + propDelta,
          totalEnemiesDefeated: prev.totalEnemiesDefeated + enemyDelta,
        };
        engineRef.current?.syncProgression(next, false);
        return next;
      });

      if (leveledUp) {
        soundEngine.playUnlock();
        pushEvent(
          touchModeRef.current
            ? 'LEVEL UP! +1 Power Point — tap Powers'
            : 'LEVEL UP! +1 Power Point — press [K]',
          'skill',
        );
      }
    },
    [pushEvent],
  );

  // Mount Three.js GameEngine once
  useEffect(() => {
    if (!mountRef.current) return;

    const engine = new GameEngine(mountRef.current, progressionRef.current, {
      onHudUpdate: (snap) => setHud(snap),
      onGainRewards: (money, xp, propDelta = 0, enemyDelta = 0) => {
        awardProgress(money, xp, 0, propDelta, enemyDelta);
        if (money >= 40) {
          pushEvent(`+$${money}  +${xp} XP`, 'cash');
        }
      },
      onQuestComplete: (quest) => {
        if (quest.id === 'prologue') {
          // The Genesis accident: a short cutscene, then choose who you become
          setScreen('accident');
          engineRef.current?.startGenesisAccident();
          return;
        }
        setProgression((prev) => {
          const nextMain =
            quest.category === 'main' && quest.chapterNumber
              ? Math.max(prev.completedMainChapters, quest.chapterNumber)
              : prev.completedMainChapters;
          const completedQuestIds = prev.completedQuestIds.includes(quest.id)
            ? prev.completedQuestIds
            : [...prev.completedQuestIds, quest.id];

          const { next: leveled } = applyXp(prev, quest.rewardXp, quest.rewardSkillPoints);

          const next: PlayerProgression = {
            ...leveled,
            money: prev.money + quest.rewardMoney,
            completedMainChapters: nextMain,
            completedQuestIds,
          };
          engineRef.current?.syncProgression(next, false);
          return next;
        });

        pushEvent(
          `${quest.title} complete! +${quest.rewardXp} XP${quest.rewardSkillPoints ? ` · +${quest.rewardSkillPoints} point` : ''}`,
          'mission',
        );

        const giver = NPCS.find((n) => n.id === quest.giverNpcId);
        if (giver) {
          soundEngine.playCommsChirp();
          pushComms({
            speaker: giver.name,
            role: giver.role,
            text: quest.npcCompleteDialogue,
            accent: giver.accentColor,
          });
        }
      },
      onNpcTapped: (npcId) => {
        setActionNpcId(npcId);
        setActiveModal((cur) => (cur === 'none' ? 'npc_actions' : cur));
      },
      onPhoneMessage: (contactId, texts, reply) => {
        setProgression((prev) => ({ ...prev, phone: addMessages(prev.phone ?? emptyPhone(), contactId, texts, reply) }));
        pushEvent('📱 New message', 'mission');
      },
      onInteractNpc: (npcId) => openTalkRef.current(npcId),
      onDistrictChange: (district) => {
        showDistrictBanner(district);
        setProgression((prev) => {
          if (prev.visitedDistricts.includes(district.id)) return prev;
          return { ...prev, visitedDistricts: [...prev.visitedDistricts, district.id] };
        });
      },
      onComms: (msg) => pushComms(msg),
      onEvent: (text, tone) => pushEvent(text, tone),
      onObjective: (o) => {
        setObjective(o);
        if (objectiveTimer.current) window.clearTimeout(objectiveTimer.current);
        objectiveTimer.current = window.setTimeout(() => setObjective(null), 4200);
      },
      onToggleModal: (modal) => {
        setActiveModal((cur) => (cur === modal ? 'none' : modal));
        if (modal === 'phone') engineRef.current?.notifyPhoneOpened();
      },
      onService: (kind) => serviceRef.current(kind),
      onScriptedLoss: (speaker, lines) => {
        lossRef.current({ speaker, lines });
      },
      onReputation: (d, reason) => changeRepRef.current(d, reason),
      onCrimeStopped: (title, xp, money) => {
        awardProgress(money, xp);
        setProgression((prev) => applyRep({ ...prev, crimesStopped: (prev.crimesStopped ?? 0) + 1 }, { trust: 2, fear: 1 }));
        pushEvent(`${title} stopped! +${xp} XP · +$${money}`, 'mission');
      },
    });

    engineRef.current = engine;
    if (import.meta.env.DEV) (window as unknown as { __engine: GameEngine }).__engine = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [awardProgress, pushComms, pushEvent, showDistrictBanner]);

  // Pause simulation whenever Title, Creator, Story Intro, or any RPG modal is open
  useEffect(() => {
    if (screen === 'accident') return; // the cutscene drives the engine itself
    const shouldPause = screen !== 'playing' || activeModal !== 'none';
    engineRef.current?.setPaused(shouldPause);
  }, [screen, activeModal]);

  // New tome slot milestones: announce once, and Dr. Thorne offers new Genesis samples
  useEffect(() => {
    if (!progression.prologueDone) return;
    const slots = openSlots(progression);
    if (slots <= (progression.powers.slotsAnnounced ?? 1)) return;
    const next = discoverTomes(
      { ...progression, powers: { ...progression.powers, slotsAnnounced: slots } },
      TOMES.filter((t) => t.available).map((t) => t.id),
    );
    setProgression(next);
    engineRef.current?.syncProgression(next, false);
    soundEngine.playCommsChirp();
    pushComms({
      speaker: 'Dr. Aris Thorne',
      role: 'Genesis Lab',
      text: `I stabilised more Genesis samples. Your body can take tome #${slots} now. Open Powers to choose. Choose well: it's permanent.`,
      accent: '#a855f7',
    });
    pushEvent(`Tome slot ${slots} open! Open Powers`, 'skill');
  }, [progression, pushComms, pushEvent]);

  // Street crimes run once the hero has powers
  useEffect(() => {
    engineRef.current?.setCrimesEnabled(screen === 'playing' && progression.prologueDone);
  }, [screen, progression.prologueDone]);

  // Keep golden 3D story beacon & radar guided to the next Main Story NPC whenever between quests
  const nextMainChapter = progression.prologueDone ? getNextMainChapter(progression) : null;
  const nextMainNpc = nextMainChapter
    ? NPCS.find((n) => n.id === nextMainChapter.giverNpcId) ?? null
    : null;

  useEffect(() => {
    engineRef.current?.setStoryGuideTarget(nextMainNpc ? nextMainNpc.position : null);
  }, [nextMainNpc, screen]);

  // Close open modals with Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && activeModal !== 'none') {
        setActiveModal('none');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeModal]);

  const lockPointerIfDesktop = () => {
    if (!touchMode) {
      engineRef.current?.requestPointerLock();
    }
  };

  // ================= UI ACTION HANDLERS =================

  const startPrologue = (prog: PlayerProgression) => {
    setScreen('playing');
    engineRef.current?.syncProgression(prog, true);
    engineRef.current?.resetHeroPositionForNewGame();
    engineRef.current?.startQuest(PROLOGUE_QUEST, 0);
    lockPointerIfDesktop();
  };

  const handleContinueGame = () => {
    soundEngine.unlock();
    if (!progression.prologueDone) {
      startPrologue({ ...progression, phone: startingPhone() });
      return;
    }
    setScreen('playing');
    engineRef.current?.syncProgression(progression, true);
    lockPointerIfDesktop();
  };

  const handleNewGame = () => {
    soundEngine.unlock();
    const fresh = createFreshProgression(DEFAULT_HERO_PROFILE);
    setProgression(fresh);
    setHasSavedHero(true);
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(fresh));
    } catch {
      // Ignore storage errors
    }
    startPrologue(fresh);
  };

  const buildAwakenedProgression = (prev: PlayerProgression, choice: OriginChoice): PlayerProgression => {
    const base: PlayerProgression = { ...prev, heroProfile: { ...choice.profile }, skillPoints: 1, prologueDone: true };
    const res = chooseOrigin(base, choice.strain, choice.tome);
    return res.ok ? res.prog : base;
  };

  const handleOriginPreview = (choice: OriginChoice) => {
    engineRef.current?.syncProgression(buildAwakenedProgression(progressionRef.current, choice), true);
  };

  const handleOriginConfirm = (choice: OriginChoice) => {
    const next = buildAwakenedProgression(progressionRef.current, choice);
    setProgression(next);
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
    engineRef.current?.syncProgression(next, true);
    engineRef.current?.resetHeroPositionForNewGame();
    setScreen('intro');
  };

  // ---------------- phone & character actions ----------------
  // --- Reputation (Trust / Fear) ----------------------------------------
  const [lossScene, setLossScene] = useState<{ speaker: string; lines: string[] } | null>(null);
  const lossRef = useRef<(scene: { speaker: string; lines: string[] }) => void>(() => {});
  lossRef.current = (scene) => {
    setLossScene(scene);
    setActiveModal('loss');
  };
  const changeRepRef = useRef<(d: { trust?: number; fear?: number }, reason: string) => void>(() => {});
  changeRepRef.current = (d, reason) => {
    setProgression((prev) => {
      const next = applyRep(prev, d);
      engineRef.current?.syncProgression(next, false);
      return next;
    });
    const parts: string[] = [];
    if (d.trust) parts.push(`${d.trust > 0 ? '+' : ''}${d.trust} Trust`);
    if (d.fear) parts.push(`${d.fear > 0 ? '+' : ''}${d.fear} Fear`);
    if (!parts.length) return;
    const why = reason === 'collateral' ? 'People saw the damage · ' : reason === 'crime_failed' ? 'People got hurt · ' : '';
    pushEvent(`${why}${parts.join(' · ')}`, (d.trust ?? 0) < 0 ? 'alert' : 'skill');
  };

  // --- Things to do inside places ---------------------------------------
  const [caseBoard, setCaseBoard] = useState<{ offers: CaseOffer[]; informant: boolean } | null>(null);
  const serviceRef = useRef<(kind: ServiceKind) => void>(() => {});
  serviceRef.current = (kind: ServiceKind) => {
    const engine = engineRef.current;
    if (!engine) return;
    switch (kind) {
      case 'rest':
        engine.restoreHero();
        pushEvent('You slept. Health and energy full.', 'cash');
        break;
      case 'wardrobe':
        engine.showcase = true;
        setActiveModal('wardrobe');
        break;
      case 'shop':
        setActiveModal('shop');
        break;
      case 'research':
        setActiveModal('skills');
        break;
      case 'meal': {
        const MEAL_PRICE = mealPrice(progressionRef.current.trust);
        if (progressionRef.current.money < MEAL_PRICE) {
          pushEvent(`A meal costs $${MEAL_PRICE}. Stop a crime to earn some cash.`, 'alert');
          break;
        }
        awardProgress(-MEAL_PRICE, 0);
        engine.restoreHero();
        engine.setWellFed(300);
        pushEvent('Well fed! Full health, +25% XP from crimes for 5 min', 'cash');
        break;
      }
      case 'cases':
        if (!progressionRef.current.prologueDone) {
          pushEvent('The captain has no cases for a courier.', 'alert');
          break;
        }
        setCaseBoard({ offers: engine.getCaseOffers(), informant: false });
        setActiveModal('cases');
        break;
      case 'tip':
        if (!progressionRef.current.prologueDone) break;
        setCaseBoard({ offers: engine.getCaseOffers('velvet_row'), informant: true });
        setActiveModal('cases');
        break;
    }
  };

  const takeCase = (index: number) => {
    const informant = caseBoard?.informant ?? false;
    if (informant) {
      const TIP_PRICE = tipPrice(progressionRef.current.fear);
      if (progressionRef.current.money < TIP_PRICE) return;
      awardProgress(-TIP_PRICE, 0);
    }
    const offer = engineRef.current?.takeCase(index);
    setActiveModal('none');
    setCaseBoard(null);
    if (!offer) return;
    const contact = informant ? 'silk' : 'vance';
    const text = informant
      ? `Word is there's a ${offer.title.toLowerCase()} going down in ${offer.districtName}. I marked it on your map. You didn't hear it from me.`
      : `Case is yours: ${offer.title.toLowerCase()} in ${offer.districtName}. It's on your map. Watch yourself out there.`;
    setProgression((prev) => ({ ...prev, phone: addMessages(prev.phone ?? emptyPhone(), contact, [text]) }));
    soundEngine.playCommsChirp();
    pushEvent(`Case taken: ${offer.title} · ${offer.districtName}`, 'mission');
  };

  const openPhone = () => {
    setActiveModal('phone');
    engineRef.current?.notifyPhoneOpened();
  };

  const handlePhoneReply = (contactId: string, idx: number) => {
    const thread = progressionRef.current.phone.threads.find((t) => t.contactId === contactId);
    if (!thread?.pendingReply || !REPLIES[thread.pendingReply]) return;
    const opt = REPLIES[thread.pendingReply].options[idx];
    setProgression((prev) => ({ ...prev, phone: answer(prev.phone, contactId, idx) }));
    if (opt?.trust || opt?.fear) changeRepRef.current({ trust: opt.trust, fear: opt.fear }, 'choice');
    soundEngine.playCommsChirp();
    engineRef.current?.notifyPhoneReply(contactId);
  };

  const openTalk = (npcId: string) => {
    const obj = engineRef.current
      ? hudRef.current.activeQuest?.objectives.find((o) => o.targetKind === 'talk_npc' && o.targetNpcId === npcId && o.current < o.required)
      : undefined;
    const completedTalk = engineRef.current?.completeNpcTalkObjective(npcId) ?? false;
    setTalkLines(completedTalk && obj?.talkLines ? obj.talkLines : null);
    setJustCompletedTalkStep(completedTalk);
    setActiveNpcId(npcId);
    setActiveModal('npc');
  };

  const openTalkRef = useRef(openTalk);
  openTalkRef.current = openTalk;

  const runNpcAction = (npcId: string, action: 'talk' | 'give') => {
    const eng = engineRef.current;
    if (!eng) return;
    setActiveModal('none');
    const act = () => {
      if (action === 'talk') openTalk(npcId);
      else eng.giveItemToNpc(npcId);
    };
    if (!eng.walkToNpc(npcId, act)) {
      const npc = NPCS.find((n) => n.id === npcId);
      pushEvent(`${npc?.name ?? 'They'} is at ${eng.npcWhereabouts(npcId) ?? 'another place'}`, 'alert');
    }
  };

  const handleFinishIntro = () => {
    soundEngine.unlock();
    setScreen('playing');
    lockPointerIfDesktop();
    soundEngine.playCommsChirp();
    pushComms({
      speaker: 'Marcus Bell',
      role: 'Bell’s Corner Market',
      text: `${progression.heroProfile.name}, you’re awake! Come see me at the gold marker.`,
      accent: '#f59e0b',
    });
  };

  /** Every power change goes through powerSystem: invalid actions change nothing. */
  const handlePowerAction = (action: (prev: PlayerProgression) => Result) => {
    const res = action(progressionRef.current);
    if (!res.ok) {
      pushEvent(res.error, 'alert');
      return;
    }
    setProgression(res.prog);
    soundEngine.playUnlock();
    engineRef.current?.syncProgression(res.prog, true);
    if (res.message) pushEvent(res.message, 'skill');
  };

  const handleBuyOrEquipCosmetic = (item: CosmeticItem) => {
    setProgression((prev) => {
      const owned = prev.ownedCosmetics.includes(item.id);
      if (!owned && prev.money < item.price) return prev;

      const next: PlayerProgression = {
        ...prev,
        money: owned ? prev.money : prev.money - item.price,
        ownedCosmetics: owned ? prev.ownedCosmetics : [...prev.ownedCosmetics, item.id],
        equippedCosmetics: {
          ...prev.equippedCosmetics,
          [item.slot]: item.id,
        },
        // a newly equipped suit brings its own colours
        heroProfile: item.slot === 'suit' ? { ...prev.heroProfile, suitColor: undefined, trimColor: undefined } : prev.heroProfile,
      };
      soundEngine.playPickup();
      engineRef.current?.syncProgression(next, true);
      pushEvent(owned ? `Equipped ${item.name}` : `Purchased & Equipped ${item.name}`, 'cash');
      return next;
    });
  };

  const handleLookChange = (heroProfile: HeroProfile) => {
    setProgression((prev) => {
      const next = { ...prev, heroProfile };
      engineRef.current?.syncProgression(next, true);
      return next;
    });
  };

  const handleStartQuest = (quest: QuestDefinition) => {
    setActiveModal('none');
    engineRef.current?.startQuest(quest, 0);
    lockPointerIfDesktop();
    pushEvent(`Quest Active: ${quest.title}`, 'mission');
  };

  const handleToggleMute = () => {
    soundEngine.muted = !soundEngine.muted;
    setMuted(soundEngine.muted);
  };

  const activeNpcDef = activeNpcId ? NPCS.find((n) => n.id === activeNpcId) ?? null : null;
  const actionNpc = actionNpcId ? NPCS.find((n) => n.id === actionNpcId) ?? null : null;
  const actionHint = (() => {
    if (!actionNpc) return null;
    const objs = hud.activeQuest?.objectives ?? [];
    if (objs.some((o) => o.targetNpcId === actionNpc.id && o.current < o.required)) return 'Part of your current job';
    if (nextMainNpc?.id === actionNpc.id && !hud.activeQuest) return 'Has the next story mission';
    return actionNpc.role;
  })();
  const flightUnlocked = hud.canFly;
  const powersSafe = !hud.activeQuest && !hud.crimes.some((c) => c.active);
  const storyLead: StoryLeadInfo | null =
    nextMainChapter && nextMainNpc
      ? {
          eyebrow:
            nextMainChapter.chapterNumber === 1
              ? 'Prologue · Main Story'
              : `Next Story · Ch. ${nextMainChapter.chapterNumber}`,
          title: nextMainChapter.title,
          npcName: nextMainNpc.name,
          districtName: DISTRICTS[nextMainNpc.district].name,
          distance: hud.goalDistance ?? 0,
        }
      : null;

  return (
    <div className="relative h-[100dvh] w-[100dvw] overflow-hidden bg-[#6cb8eb]">
      {/* Live 3D New Meridian WebGL Canvas */}
      <div ref={mountRef} className="touch-control h-full w-full" />
      {/* soft vignette: frames the scene, costs nothing on the GPU */}
      <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 58%, rgba(8,10,20,0.38) 100%)" }} />

      {/* Main Title Screen */}
      {screen === 'title' && (
        <TitleOverlay
          hasSavedHero={hasSavedHero}
          savedProgression={progression}
          touchMode={touchMode}
          onContinue={handleContinueGame}
          onNewGame={handleNewGame}
        />
      )}

      {/* Genesis awakening: strain, first power, name & look */}

      {screen === 'accident' && (
        <AccidentOverlay
          onBeat={(i) => engineRef.current?.setAccidentBeat(i)}
          onDone={() => {
            engineRef.current?.endGenesisAccident();
            setScreen('origin');
          }}
        />
      )}

      {screen === 'origin' && (
        <OriginModal
          initialProfile={progression.heroProfile}
          onPreviewChange={handleOriginPreview}
          onConfirm={handleOriginConfirm}
        />
      )}

      {/* White-out flash for the Genesis accident */}
      {flash && <div className="genesis-flash pointer-events-none fixed inset-0 z-50 bg-white" />}

      {/* 3-Scene RPG Story Prologue */}
      {screen === 'intro' && (
        <StoryIntroModal
          profile={progression.heroProfile}
          touchMode={touchMode}
          onComplete={handleFinishIntro}
        />
      )}

      {/* Active Gameplay HUD */}
      {screen === 'playing' && activeModal !== 'wardrobe' && (
        <GameHUD
          hud={hud}
          progression={progression}
          storyLead={storyLead}
          events={events}
          commsMessage={commsMessage}
          districtBanner={districtBanner}
          objective={objective}
          muted={muted}
          touchMode={touchMode}
          onToggleMute={handleToggleMute}
          onToggleTouchMode={() => setTouchMode((t) => !t)}
          onOpenSkills={() => setActiveModal('skills')}
          onOpenShop={() => setActiveModal('shop')}
          onOpenMissions={() => setActiveModal('missions')}
          onOpenPhone={openPhone}
          unreadMessages={unreadCount(progression)}
          onUseDoor={() => engineRef.current?.useDoor()}
          onUseService={() => engineRef.current?.useService()}
          onTalkToNearbyNpc={() => {
            if (!hud.nearbyNpc) return;
            setActionNpcId(hud.nearbyNpc.npcId);
            setActiveModal('npc_actions');
          }}
          onTriggerAbility={(slot) => engineRef.current?.triggerAbilityFromHud(slot)}
          onRespawn={() => {
            engineRef.current?.respawnPlayer();
            lockPointerIfDesktop();
          }}
          onRequestPointerLock={() => engineRef.current?.requestPointerLock()}
        />
      )}

      {/* Android / Mobile Multi-Touch Virtual Gamepad */}
      {screen === 'playing' && activeModal === 'none' && touchMode && !hud.gameOver && (
        <TouchControls
          hud={hud}
          flightUnlocked={flightUnlocked}
          onMove={(x, y) => engineRef.current?.setVirtualMove(x, y)}
          onJumpChange={(held) => engineRef.current?.setVirtualJump(held)}
          onDescendChange={(held) => engineRef.current?.setVirtualDescend(held)}
          onAttackHoldChange={(held) => engineRef.current?.setVirtualAttackHold(held)}
          onTriggerAbility={(slot) => engineRef.current?.triggerAbilityFromHud(slot)}
          onToggleFlight={() => engineRef.current?.toggleFlightFromHud()}
          onToggleWalk={() => engineRef.current?.toggleWalk()}
          onToggleLock={() => engineRef.current?.toggleLock()}
        />
      )}

      {/* Interactive SVG Skill Web Modal */}
      {screen === 'playing' && activeModal === 'skills' && (
        <PowersModal
          progression={progression}
          safe={powersSafe}
          onAction={handlePowerAction}
          onClose={() => {
            setActiveModal('none');
            lockPointerIfDesktop();
          }}
        />
      )}

      {/* Cosmetic Armory Modal */}
      {screen === 'playing' && activeModal === 'shop' && (
        <CosmeticShopModal
          progression={progression}
          onBuyOrEquip={handleBuyOrEquipCosmetic}
          onClose={() => {
            setActiveModal('none');
            lockPointerIfDesktop();
          }}
        />
      )}

      {/* Progressive Story Journal Modal */}
      {screen === 'playing' && activeModal === 'wardrobe' && (
        <WardrobeModal
          profile={progression.heroProfile}
          suitDefault={(COSMETIC_CATALOG.find((c) => c.id === progression.equippedCosmetics.suit) ?? COSMETIC_CATALOG[0]).primaryColor}
          trimDefault={(COSMETIC_CATALOG.find((c) => c.id === progression.equippedCosmetics.suit) ?? COSMETIC_CATALOG[0]).secondaryColor}
          onChange={handleLookChange}
          onClose={() => {
            if (engineRef.current) engineRef.current.showcase = false;
            setActiveModal('none');
          }}
        />
      )}

      {screen === 'playing' && activeModal === 'missions' && (
        <MissionsModal
          progression={progression}
          activeQuest={hud.activeQuest}
          onStartQuest={handleStartQuest}
          onClose={() => {
            setActiveModal('none');
            lockPointerIfDesktop();
          }}
        />
      )}

      {screen === 'playing' && activeModal === 'phone' && (
        <PhoneModal
          progression={progression}
          hud={hud}
          mapData={engineRef.current?.getMapData() ?? null}
          onOpenThread={(id) => setProgression((prev) => ({ ...prev, phone: markRead(prev.phone, id) }))}
          onReply={handlePhoneReply}
          onOpenMissions={() => setActiveModal('missions')}
          onOpenPowers={() => setActiveModal('skills')}
          onClose={() => {
            setActiveModal('none');
            lockPointerIfDesktop();
          }}
        />
      )}

      {screen === 'playing' && activeModal === 'loss' && lossScene && (
        <LossOverlay
          speaker={lossScene.speaker}
          lines={lossScene.lines}
          onDone={() => {
            setActiveModal('none');
            setLossScene(null);
          }}
        />
      )}

      {screen === 'playing' && activeModal === 'cases' && caseBoard && (
        <CaseBoardModal
          title={caseBoard.informant ? 'Silk, the informant' : 'Case board · 9th Precinct'}
          subtitle={caseBoard.informant ? 'Big jobs on the Velvet Row. Pays double.' : 'Pick a case anywhere in the city. Pays 1.5×.'}
          offers={caseBoard.offers}
          heroLevel={progression.level}
          price={caseBoard.informant ? tipPrice(progression.fear) : 0}
          money={progression.money}
          onTake={takeCase}
          onClose={() => {
            setActiveModal('none');
            setCaseBoard(null);
          }}
        />
      )}

      {screen === 'playing' && activeModal === 'npc_actions' && actionNpc && (
        <NpcActionSheet
          npc={actionNpc}
          hint={actionHint}
          giveItem={engineRef.current?.giveableItemFor(actionNpc.id) ?? null}
          far={(engineRef.current?.distanceToNpc(actionNpc.id) ?? 0) > 2.6}
          onTalk={() => runNpcAction(actionNpc.id, 'talk')}
          onGive={() => runNpcAction(actionNpc.id, 'give')}
          onClose={() => setActiveModal('none')}
        />
      )}

      {/* Contextual Sequential NPC Dialogue Modal */}
      {screen === 'playing' && activeModal === 'npc' && activeNpcDef && (
        <NpcDialogueModal
          npc={activeNpcDef}
          progression={progression}
          activeQuest={hud.activeQuest}
          justCompletedTalkStep={justCompletedTalkStep}
          customLines={talkLines}
          onAcceptQuest={handleStartQuest}
          onChoice={(c) => changeRepRef.current({ trust: c.trust, fear: c.fear }, 'choice')}
          onOpenSkills={() => setActiveModal('skills')}
          onClose={() => {
            setActiveModal('none');
            lockPointerIfDesktop();
          }}
        />
      )}
    </div>
  );
}
