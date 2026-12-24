import { AudioSystem } from './core/AudioSystem';
import { Engine } from './core/Engine';
import { EventBus } from './core/EventBus';
import { GameState } from './core/GameState';
import { preloadScultaAssets, scultaAssets } from './assets/ScultaAssetLibrary';
import { PlayerCombatManager } from './combat/PlayerCombatManager';
import { HudManager } from './ui/HudManager';
import { WorldManager } from './world/WorldManager';
import type {
  IHudManager,
  IPlayerCombatManager,
  IWorldManager,
  QualityPreset,
  SkillId,
} from './types/game';

async function bootstrap(): Promise<void> {
  const gameRoot = document.getElementById('game-root');
  const hudRoot = document.getElementById('hud-root');
  if (!gameRoot || !hudRoot) {
    throw new Error('缺少 #game-root 或 #hud-root 挂载节点');
  }

  const bus = new EventBus();
  const state = new GameState(bus);
  const audio = new AudioSystem();
  const engine = new Engine(gameRoot);

  // 并行初始化 WebGPU / WebGL 2 渲染器 与 预加载全套 Sculta GLB 资产
  const [backend] = await Promise.all([engine.init(), preloadScultaAssets()]);
  state.setRendererBackend(backend);
  state.setBloomEnabled(engine.isBloomEnabled());

  // 组装三大子系统
  const world: IWorldManager = new WorldManager(bus, state);
  const combat: IPlayerCombatManager = new PlayerCombatManager(bus, state);
  const hud: IHudManager = new HudManager(bus, state, hudRoot, {
    camera: engine.camera,
    world,
    combat,
  });

  world.init(engine.scene);
  combat.init(engine.scene, engine.camera, world, engine.getCanvas());
  hud.init();

  // 首次用户交互解锁 Web Audio
  const unlockAudioOnce = () => {
    audio.unlock();
    window.removeEventListener('pointerdown', unlockAudioOnce);
    window.removeEventListener('keydown', unlockAudioOnce);
  };
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
  window.addEventListener('keydown', unlockAudioOnce, { passive: true });

  // 绑定核心事件总线
  bus.on('audio:play', ({ sound }) => {
    audio.play(sound);
  });

  bus.on('game:start', () => {
    audio.unlock();
    audio.startAmbient();
    state.setGameStarted(true);
    bus.emit('audio:play', { sound: 'ui_click' });
    bus.emit('ui:toast', {
      message: '青元剑鸣，仙途既启！按 [WASD] 移动，[E] 采集灵草，[C] 打坐吐纳，[F] 御剑飞行。',
      tone: 'realm',
      durationMs: 4200,
    });
  });

  bus.on('game:restart', () => {
    state.reset();
    combat.reset();
    world.setTribulationIntensity(0);
    bus.emit('audio:play', { sound: 'ui_click' });
    bus.emit('ui:toast', {
      message: '灵气归元，已重返黄枫谷主峰玉台！',
      tone: 'info',
    });
  });

  bus.on('ui:trigger_skill', ({ skillId }) => {
    combat.triggerSkill(skillId);
  });
  bus.on('ui:trigger_interact', () => {
    combat.interact();
  });
  bus.on('ui:trigger_meditate', () => {
    combat.toggleMeditation();
  });
  bus.on('ui:trigger_flight', () => {
    combat.toggleFlight();
  });
  bus.on('ui:trigger_breakthrough', () => {
    combat.attemptBreakthrough();
  });
  bus.on('ui:trigger_green_bottle', () => {
    combat.useGreenBottle();
  });

  bus.on('ui:toggle_bloom', ({ enabled }) => {
    const next = typeof enabled === 'boolean' ? enabled : !state.player.bloomEnabled;
    engine.setBloomEnabled(next);
    state.setBloomEnabled(engine.isBloomEnabled());
  });

  bus.on('ui:set_quality', ({ preset }: { preset: QualityPreset }) => {
    engine.setQualityPreset(preset);
    state.setQualityPreset(preset);
    state.setBloomEnabled(engine.isBloomEnabled());
    bus.emit('ui:toast', {
      message: `画质已切换为【${preset === 'high' ? '极清' : preset === 'medium' ? '均衡' : '流畅'}】`,
      tone: 'info',
      durationMs: 2000,
    });
  });

  bus.on('ui:toggle_mute', () => {
    const muted = audio.toggleMute();
    state.setMuted(muted);
  });

  // 挂载全局调试与验收接口
  window.__FANREN_DEBUG__ = {
    getState: () => {
      const pos = combat.getPlayerPosition();
      const enemies = combat.getEnemies();
      const aliveEnemies = enemies.filter((e) => e.state !== 'dead');
      const herbs = world.getHerbs().filter((h) => !h.collected);
      const activeQuest = state.getActiveQuest();
      return {
        rendererBackend: state.player.rendererBackend,
        fps: state.player.fps,
        realm: state.player.realmName,
        realmIndex: state.player.realmIndex,
        hp: Math.round(state.player.hp),
        maxHp: state.player.maxHp,
        mp: Math.round(state.player.mp),
        maxMp: state.player.maxMp,
        qi: Math.round(state.player.qi),
        maxQi: state.player.maxQi,
        shield: Math.round(state.player.shield),
        greenBottleCharge: Math.round(state.player.greenBottleCharge),
        spiritStones: state.player.spiritStones,
        isFlying: state.player.isFlying,
        isMeditating: state.player.isMeditating,
        isTribulating: state.player.isTribulating,
        position: {
          x: Number(pos.x.toFixed(2)),
          y: Number(pos.y.toFixed(2)),
          z: Number(pos.z.toFixed(2)),
        },
        yaw: Number(combat.getPlayerYaw().toFixed(3)),
        zone: state.player.currentZoneName,
        enemiesCount: aliveEnemies.length,
        herbsCount: herbs.length,
        activeQuest: activeQuest ? `${activeQuest.title} (${activeQuest.currentCount}/${activeQuest.targetCount})` : null,
        gameStarted: state.player.gameStarted,
        bloomEnabled: state.player.bloomEnabled,
        qualityPreset: state.player.qualityPreset,
      };
    },
    startGame: () => bus.emit('game:start', { skipIntro: true }),
    restartGame: () => bus.emit('game:restart'),
    triggerSkill: (skillId: SkillId) => combat.triggerSkill(skillId),
    toggleFlight: () => combat.toggleFlight(),
    toggleMeditation: () => combat.toggleMeditation(),
    attemptBreakthrough: () => combat.attemptBreakthrough(),
    useGreenBottle: () => combat.useGreenBottle(),
    interact: () => combat.interact(),
    grantQi: (amount: number) => state.addQi(amount, '调试灌顶'),
    setBloom: (enabled: boolean) => bus.emit('ui:toggle_bloom', { enabled }),
    getScultaAssets: () => scultaAssets.getStats(),
  };

  // 启动主循环
  engine.start({
    onFpsUpdate: (fps) => {
      state.setFps(fps);
    },
    onUpdate: (dt, elapsed) => {
      state.tick(dt);
      combat.update(dt, elapsed);
      const playerPos = combat.getPlayerPosition();
      world.update(dt, elapsed, playerPos);
      state.setNearestInteractable(world.getNearestInteractable(playerPos));
      hud.update(dt);
    },
  });

  window.addEventListener('beforeunload', () => {
    hud.dispose();
    combat.dispose();
    world.dispose();
    scultaAssets.dispose();
    audio.dispose();
    engine.dispose();
    bus.clear();
  });
}

bootstrap().catch((err) => {
  console.error('[Bootstrap] 游戏初始化失败:', err);
  const root = document.getElementById('hud-root');
  if (root) {
    root.innerHTML = `<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#081018;color:#ffb4b4;font-size:16px;padding:24px;text-align:center;">
      <div>
        <h2 style="margin:0 0 8px;color:#ffd479;">《凡人修仙传：青元剑诀》渲染引擎初始化失败</h2>
        <p style="margin:0;opacity:0.85;">${String(err)}</p>
      </div>
    </div>`;
  }
});
