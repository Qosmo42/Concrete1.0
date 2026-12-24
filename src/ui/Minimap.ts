import { Vector3 } from 'three/webgpu';
import type { GameState } from '../core/GameState';
import type { HudDependencies, ZoneId } from '../types/game';

const MAP_SIZE = 156;
const HALF = MAP_SIZE / 2;
const INNER_RADIUS = HALF - 11;

const ZONE_SHORT_LABELS: Record<ZoneId, string> = {
  huangfeng_peak: '黄枫谷',
  bamboo_forest: '青竹林',
  jade_pond: '碧波潭',
  blood_altar: '血色禁地',
};

const BAGUA_TRIGRAMS = ['☵', '☶', '☳', '☴', '☲', '☷', '☱', '☰'];

/**
 * 右上角国风八卦罗盘小地图
 */
export class Minimap {
  private readonly state: GameState;
  private readonly deps: HudDependencies;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly modeTag: HTMLSpanElement;
  private readonly tmpCamDir = new Vector3();

  private mode: 'global' | 'follow' = 'global';
  private elapsed = 0;
  private dpr = 1;

  constructor(
    state: GameState,
    deps: HudDependencies,
    canvasWrap: HTMLElement,
    modeTag: HTMLSpanElement
  ) {
    this.state = state;
    this.deps = deps;
    this.modeTag = modeTag;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'fr-minimap-canvas';
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(MAP_SIZE * this.dpr);
    this.canvas.height = Math.round(MAP_SIZE * this.dpr);

    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('无法初始化八卦罗盘 2D 上下文');
    }
    this.ctx = ctx;

    canvasWrap.insertBefore(this.canvas, modeTag);
    canvasWrap.addEventListener('click', this.onToggleMode);
    canvasWrap.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.syncModeLabel();
  }

  private readonly onToggleMode = (e: MouseEvent): void => {
    e.stopPropagation();
    this.mode = this.mode === 'global' ? 'follow' : 'global';
    this.syncModeLabel();
  };

  private syncModeLabel(): void {
    this.modeTag.textContent = this.mode === 'global' ? '天南全局' : '随身罗盘';
  }

  public update(dt: number): void {
    this.elapsed += dt;
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, MAP_SIZE, MAP_SIZE);

    // 1. 墨玉罗盘底盘
    const bgGrad = ctx.createRadialGradient(HALF, HALF, 6, HALF, HALF, HALF);
    bgGrad.addColorStop(0, '#132227');
    bgGrad.addColorStop(0.76, '#0b1418');
    bgGrad.addColorStop(1, '#070d11');
    ctx.beginPath();
    ctx.arc(HALF, HALF, HALF - 1, 0, Math.PI * 2);
    ctx.fillStyle = bgGrad;
    ctx.fill();

    // 2. 裁剪内部地图区域
    ctx.save();
    ctx.beginPath();
    ctx.arc(HALF, HALF, INNER_RADIUS, 0, Math.PI * 2);
    ctx.clip();

    // 经纬灵脉细网
    ctx.strokeStyle = 'rgba(212, 177, 106, 0.14)';
    ctx.lineWidth = 0.75;
    for (const r of [INNER_RADIUS * 0.36, INNER_RADIUS * 0.7]) {
      ctx.beginPath();
      ctx.arc(HALF, HALF, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(HALF - INNER_RADIUS, HALF);
    ctx.lineTo(HALF + INNER_RADIUS, HALF);
    ctx.moveTo(HALF, HALF - INNER_RADIUS);
    ctx.lineTo(HALF, HALF + INNER_RADIUS);
    ctx.stroke();

    const playerPos = this.deps.combat.getPlayerPosition();
    const playerYaw = this.deps.combat.getPlayerYaw();

    // 全局俯瞰视角中心偏向北方血色禁地，确保四大区域完整呈现
    const centerX = this.mode === 'global' ? 0 : playerPos.x;
    const centerZ = this.mode === 'global' ? -30 : playerPos.z;
    const worldRange = this.mode === 'global' ? 105 : 62;
    const scale = INNER_RADIUS / worldRange;

    const toMapX = (wx: number) => HALF + (wx - centerX) * scale;
    const toMapY = (wz: number) => HALF + (wz - centerZ) * scale;

    // 3. 四大区域范围与简名
    const zones = this.deps.world.getZones();
    for (const zone of zones) {
      const zx = toMapX(zone.center.x);
      const zy = toMapY(zone.center.z);
      const zr = Math.max(10, zone.radius * scale);
      const isCurrent = zone.id === this.state.player.currentZoneId;

      ctx.beginPath();
      ctx.arc(zx, zy, zr, 0, Math.PI * 2);
      ctx.fillStyle = this.hexToRgba(zone.accentColor, isCurrent ? 0.2 : 0.1);
      ctx.fill();
      ctx.strokeStyle = this.hexToRgba(zone.accentColor, isCurrent ? 0.68 : 0.32);
      ctx.lineWidth = isCurrent ? 1.2 : 0.8;
      ctx.stroke();

      const label = ZONE_SHORT_LABELS[zone.id] ?? zone.name.slice(0, 3);
      ctx.font = '600 9px "Noto Serif SC", "PingFang SC", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isCurrent ? '#f7e5b4' : 'rgba(220, 232, 226, 0.72)';
      ctx.fillText(label, zx, zy + (zone.id === 'blood_altar' ? -zr * 0.45 : zr * 0.45));
    }

    // 4. 灵草绿点（已催熟千年灵草附加鎏金脉冲环）
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 4.2);
    const herbs = this.deps.world.getHerbs();
    for (const herb of herbs) {
      if (herb.collected) continue;
      const hx = toMapX(herb.position.x);
      const hy = toMapY(herb.position.z);
      if (Math.hypot(hx - HALF, hy - HALF) > INNER_RADIUS + 2) continue;

      if (herb.isMatured) {
        ctx.beginPath();
        ctx.arc(hx, hy, 4.2 + pulse * 1.8, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(242, 217, 155, ${0.45 + pulse * 0.45})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(hx, hy, herb.isMatured ? 2.6 : 2.1, 0, Math.PI * 2);
      ctx.fillStyle = herb.isMatured ? '#9affd6' : '#48e5a8';
      ctx.fill();
    }

    // 5. 妖兽红点 & 千年墨蛟王紫金首领星标
    const enemies = this.deps.combat.getEnemies();
    for (const enemy of enemies) {
      if (enemy.state === 'dead') continue;
      const ex = toMapX(enemy.position.x);
      const ey = toMapY(enemy.position.z);
      const dist = Math.hypot(ex - HALF, ey - HALF);

      if (enemy.isBoss) {
        // BOSS 超出视野时仍钉在边缘指示方位
        let bx = ex;
        let by = ey;
        if (dist > INNER_RADIUS - 5) {
          const ratio = (INNER_RADIUS - 5) / dist;
          bx = HALF + (ex - HALF) * ratio;
          by = HALF + (ey - HALF) * ratio;
        }
        this.drawBossStar(ctx, bx, by, 5.2 + pulse * 1.2);
      } else if (dist <= INNER_RADIUS) {
        ctx.beginPath();
        ctx.arc(ex, ey, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = enemy.kind === 'blood_puppet' ? '#ff6a4d' : '#e04542';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 224, 210, 0.7)';
        ctx.lineWidth = 0.6;
        ctx.stroke();
      }
    }

    // 6. 韩立实时位置、相机视锥与青金朝向箭头
    const px = this.clampToCircle(toMapX(playerPos.x), toMapY(playerPos.z), INNER_RADIUS - 4);

    // 相机朝向微光扇区
    this.deps.camera.getWorldDirection(this.tmpCamDir);
    const camLen = Math.hypot(this.tmpCamDir.x, this.tmpCamDir.z);
    if (camLen > 0.001) {
      const camAngle = Math.atan2(this.tmpCamDir.z, this.tmpCamDir.x);
      ctx.save();
      ctx.translate(px.x, px.y);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 22, camAngle - 0.44, camAngle + 0.44);
      ctx.closePath();
      const coneGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
      coneGrad.addColorStop(0, 'rgba(72, 229, 168, 0.34)');
      coneGrad.addColorStop(1, 'rgba(72, 229, 168, 0)');
      ctx.fillStyle = coneGrad;
      ctx.fill();
      ctx.restore();
    }

    // 玩家青金箭头
    ctx.save();
    ctx.translate(px.x, px.y);
    ctx.rotate(-playerYaw);
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.6, 4.8);
    ctx.lineTo(0, 2.2);
    ctx.lineTo(-4.6, 4.8);
    ctx.closePath();
    ctx.fillStyle = this.state.player.isFlying ? '#7ce8ff' : '#52f5b4';
    ctx.fill();
    ctx.strokeStyle = '#fff5d6';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // 结束内部圆形裁剪

    // 7. 外圈八卦刻度与四方方位铭文
    ctx.strokeStyle = 'rgba(212, 177, 106, 0.56)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(HALF, HALF, INNER_RADIUS, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(212, 177, 106, 0.28)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(HALF, HALF, HALF - 2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = '700 8px "Noto Serif SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4 - Math.PI / 2;
      const isCardinal = i % 2 === 0;
      const rText = HALF - 5.5;
      const tx = HALF + Math.cos(ang) * rText;
      const ty = HALF + Math.sin(ang) * rText;

      if (isCardinal) {
        const cardinal = i === 0 ? '北' : i === 2 ? '东' : i === 4 ? '南' : '西';
        ctx.fillStyle = i === 0 ? '#f5d98c' : 'rgba(212, 177, 106, 0.85)';
        ctx.fillText(cardinal, tx, ty + 0.5);
      } else {
        ctx.fillStyle = 'rgba(212, 177, 106, 0.52)';
        ctx.fillText(BAGUA_TRIGRAMS[i], tx, ty + 0.5);
      }
    }

    ctx.restore();
  }

  private drawBossStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? r : r * 0.42;
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const sx = Math.cos(a) * rad;
      const sy = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fillStyle = '#cf7dff';
    ctx.fill();
    ctx.strokeStyle = '#ffe594';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
  }

  private clampToCircle(x: number, y: number, maxR: number): { x: number; y: number } {
    const dx = x - HALF;
    const dy = y - HALF;
    const dist = Math.hypot(dx, dy);
    if (dist <= maxR) return { x, y };
    const ratio = maxR / dist;
    return { x: HALF + dx * ratio, y: HALF + dy * ratio };
  }

  private hexToRgba(hex: string, alpha: number): string {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) {
      return `rgba(72, 229, 168, ${alpha})`;
    }
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  public dispose(): void {
    this.canvas.parentElement?.removeEventListener('click', this.onToggleMode);
    this.canvas.remove();
  }
}
