import * as THREE from 'three';
import { getTreeRadiusAtHeight } from './sceneElements.js';

/**
 * 圣诞树 3D 许愿小纸条 + 3D 圣诞许愿袜渲染与管理系统：
 * - kind === 'note'：精致信笺挂牌卡片（支持显示附带照片微标，悬停高亮放大）
 * - kind === 'sock'：立体针织圣诞许愿袜（红/粉/金/蓝配色 + 白绒毛袜口 + 贴纸徽章，挂在枝头随风轻晃）
 * - 均支持鼠标悬停提示、点击阅读祝福文字与查看附带照片、以及新增心愿实时弹性挂上树梢
 */

export const NOTE_THEMES = {
  pink: {
    label: '樱花粉',
    bgTop: '#fff0f5',
    bgBottom: '#ffdbe8',
    border: '#e57c9e',
    text: '#5c2238',
    accent: '#d64572',
    sockHex: 0xec6b98,
    stripeHex: 0xffd5e4,
  },
  cream: {
    label: '奶油金',
    bgTop: '#fffaf0',
    bgBottom: '#f9e8c8',
    border: '#d8a648',
    text: '#4f3514',
    accent: '#b87a1c',
    sockHex: 0xd99636,
    stripeHex: 0xfff0c8,
  },
  sky: {
    label: '星夜蓝',
    bgTop: '#eef7ff',
    bgBottom: '#d4ecff',
    border: '#6ea8dc',
    text: '#1d3c5c',
    accent: '#3b7bb8',
    sockHex: 0x3b80c8,
    stripeHex: 0xd0eaff,
  },
  red: {
    label: '圣诞红',
    bgTop: '#fff2f0',
    bgBottom: '#ffd6d2',
    border: '#d6414a',
    text: '#61181f',
    accent: '#c42430',
    sockHex: 0xd61c32,
    stripeHex: 0xffe4b8,
  },
};

export const NOTE_STICKERS = {
  kitty: { emoji: '🐱', label: '凯蒂猫' },
  ribbon: { emoji: '🎀', label: '蝴蝶结' },
  snowman: { emoji: '⛄', label: '小雪人' },
  star: { emoji: '⭐', label: '星愿' },
  tree: { emoji: '🎄', label: '圣诞树' },
  bear: { emoji: '🧸', label: '小熊' },
};

/** 为单张小纸条绘制高清晰度信笺纹理 */
function createNoteCardTexture(note) {
  const w = 256;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const theme = NOTE_THEMES[note.theme] || NOTE_THEMES.cream;
  const sticker = (NOTE_STICKERS[note.sticker] || NOTE_STICKERS.star).emoji;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, theme.bgTop);
  grad.addColorStop(1, theme.bgBottom);

  const r = 22;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(r, 4);
  ctx.lineTo(w - r, 4);
  ctx.quadraticCurveTo(w - 4, 4, w - 4, r);
  ctx.lineTo(w - 4, h - r);
  ctx.quadraticCurveTo(w - 4, h - 4, w - r, h - 4);
  ctx.lineTo(r, h - 4);
  ctx.quadraticCurveTo(4, h - 4, 4, h - r);
  ctx.lineTo(4, r);
  ctx.quadraticCurveTo(4, 4, r, 4);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, w - 28, h - 28);

  // 顶部打孔圆环
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.arc(w / 2, 26, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff9f0';
  ctx.beginPath();
  ctx.arc(w / 2, 26, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // 可爱贴纸徽章（带照片时旁边标注小相机图标）
  ctx.font = '38px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(note.photoUrl ? `${sticker} 📷` : sticker, w / 2, 74);

  // 纸条正文预览
  ctx.fillStyle = theme.text;
  ctx.font = 'bold 22px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  const rawText = String(note.content || '').replace(/\s+/g, ' ').trim();
  const lines = [];
  let line = '';
  for (const ch of rawText) {
    const test = line + ch;
    if (ctx.measureText(test).width > w - 46 && line.length > 0) {
      lines.push(line);
      line = ch;
      if (lines.length === 3) break;
    } else {
      line = test;
    }
  }
  if (lines.length < 3 && line) lines.push(line);
  if (lines.length === 3 && rawText.length > lines.join('').length) {
    lines[2] = lines[2].slice(0, Math.max(1, lines[2].length - 1)) + '…';
  }
  lines.forEach((ln, idx) => ctx.fillText(ln, w / 2, 136 + idx * 34));

  ctx.strokeStyle = theme.border;
  ctx.globalAlpha = 0.45;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(28, 250);
  ctx.lineTo(w - 28, 250);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1.0;

  ctx.fillStyle = theme.accent;
  ctx.font = '600 18px "PingFang SC", "Hiragino Sans GB", sans-serif';
  const author = String(note.author || '匿名星愿').slice(0, 10);
  ctx.fillText(`— ${author}`, w / 2, 276);

  ctx.fillStyle = theme.text;
  ctx.globalAlpha = 0.58;
  ctx.font = '14px "PingFang SC", sans-serif';
  ctx.fillText(note.photoUrl ? '✦ 含照片 · 点击查看 ✦' : '✦ 点击查看 ✦', w / 2, 300);
  ctx.globalAlpha = 1.0;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** 为 3D 圣诞许愿袜绘制可爱的正面圆章贴纸纹理 */
function createSockBadgeTexture(note) {
  const s = 128;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d');
  const theme = NOTE_THEMES[note.theme] || NOTE_THEMES.red;
  const sticker = (NOTE_STICKERS[note.sticker] || NOTE_STICKERS.star).emoji;

  ctx.fillStyle = '#fff9f2';
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.font = '50px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(sticker, s / 2, 54);

  ctx.fillStyle = theme.accent;
  ctx.font = 'bold 18px "PingFang SC", sans-serif';
  const shortAuthor = String(note.author || '星愿').slice(0, 4);
  ctx.fillText(shortAuthor, s / 2, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 构建立体毛绒圣诞许愿袜网格组 */
function createWishSockRig(note, shared) {
  const theme = NOTE_THEMES[note.theme] || NOTE_THEMES.red;
  const sockPivot = new THREE.Group();
  sockPivot.position.set(0, -0.34, 0);

  const mainMat = new THREE.MeshStandardMaterial({
    color: theme.sockHex,
    roughness: 0.72,
    metalness: 0.04,
    emissive: new THREE.Color(theme.sockHex).multiplyScalar(0.28),
    emissiveIntensity: 0.36,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: theme.stripeHex,
    roughness: 0.65,
    emissive: new THREE.Color(theme.stripeHex).multiplyScalar(0.22),
  });

  // 袜筒
  const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.28, 6, 12), mainMat);
  leg.position.set(0, 0.04, 0);
  // 装饰针织条纹环
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.122, 0.055, 14), stripeMat);
  band.position.set(0, 0.02, 0);
  // 蓬松白色毛绒袜口
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.132, 0.14, 16), shared.cuffMat);
  cuff.position.set(0, 0.22, 0);
  // 圆润脚后跟与翘起的袜尖
  const heel = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), stripeMat);
  heel.position.set(-0.02, -0.15, 0);
  const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.112, 0.16, 6, 12), mainMat);
  foot.rotation.z = Math.PI * 0.44;
  foot.position.set(0.11, -0.17, 0);
  const toe = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), stripeMat);
  toe.position.set(0.21, -0.18, 0);
  // 袜口露出的一角迷你小礼盒（若含照片则泛着暖金光）
  const giftPeek = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.09), note.photoUrl ? shared.goldGiftMat : stripeMat);
  giftPeek.position.set(-0.04, 0.31, 0);
  giftPeek.rotation.z = 0.22;

  // 正面贴纸圆章
  const badgeTex = createSockBadgeTexture(note);
  const badgeMat = new THREE.MeshStandardMaterial({
    map: badgeTex,
    roughness: 0.4,
    emissiveMap: badgeTex,
    emissive: new THREE.Color(0xfff5e4),
    emissiveIntensity: 0.34,
  });
  const badge = new THREE.Mesh(new THREE.CircleGeometry(0.115, 20), badgeMat);
  badge.position.set(0.01, 0.02, 0.126);

  // 透明点击碰撞代理，保证整只袜子各个部位都一击即中
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.62, 0.28),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false })
  );
  hitMesh.position.set(0.05, 0.0, 0);
  hitMesh.userData.isWishNote = true;
  hitMesh.userData.noteId = note.id;

  sockPivot.add(leg, band, cuff, heel, foot, toe, giftPeek, badge, hitMesh);
  return {
    pivot: sockPivot,
    hitMesh,
    highlightMat: mainMat,
    disposables: [mainMat, stripeMat, badgeMat],
    texture: badgeTex,
  };
}

/** 管理挂在圣诞树上的全部 3D 小纸条与 3D 圣诞许愿袜 */
export class WishNotesManager {
  constructor(treeGroup) {
    this.treeGroup = treeGroup;
    this.group = new THREE.Group();
    this.treeGroup.add(this.group);

    this.notes = [];
    this.cardItems = [];
    this.hoveredItem = null;

    this.cardGeo = new THREE.BoxGeometry(0.46, 0.58, 0.018);
    this.stringGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.22, 6);
    this.stringMat = new THREE.MeshStandardMaterial({
      color: 0xf4c85c,
      roughness: 0.3,
      metalness: 0.8,
    });
    this.pinGeo = new THREE.SphereGeometry(0.036, 10, 8);
    this.pinMat = new THREE.MeshStandardMaterial({
      color: 0xe6203e,
      roughness: 0.3,
      metalness: 0.2,
      emissive: 0x3a050d,
      emissiveIntensity: 0.35,
    });
    this.backMat = new THREE.MeshStandardMaterial({
      color: 0xfff3de,
      roughness: 0.65,
      metalness: 0.05,
    });
    this.sockShared = {
      cuffMat: new THREE.MeshStandardMaterial({
        color: 0xfffaf4,
        roughness: 0.62,
        emissive: 0x484038,
        emissiveIntensity: 0.32,
      }),
      goldGiftMat: new THREE.MeshStandardMaterial({
        color: 0xf6c448,
        roughness: 0.26,
        metalness: 0.8,
        emissive: 0x5c3c08,
        emissiveIntensity: 0.38,
      }),
    };

    this.slots = this._generateNoteSlots(48);
  }

  _generateNoteSlots(count) {
    const slots = [];
    const goldenAngle = 2.3999632;
    for (let i = 0; i < count; i++) {
      const ringBand = i < 12 ? (i + 0.5) / 12 : ((i - 12) + 0.5) / (count - 12);
      const y = i < 12
        ? THREE.MathUtils.lerp(2.05, 6.25, ringBand)
        : THREE.MathUtils.lerp(1.55, 7.25, ringBand);
      const ang = i * goldenAngle + 1.52;
      const r = getTreeRadiusAtHeight(y) * 1.12;
      slots.push({
        pos: new THREE.Vector3(Math.sin(ang) * r, y, Math.cos(ang) * r),
        ang,
      });
    }
    return slots;
  }

  setNotes(notesList) {
    this.cardItems.forEach((item) => {
      if (item.texture) item.texture.dispose();
      if (item.disposables) {
        item.disposables.forEach((m) => m.dispose());
      } else if (Array.isArray(item.cardMesh.material)) {
        item.cardMesh.material.forEach((m) => {
          if (m !== this.backMat) m.dispose();
        });
      }
      this.group.remove(item.group);
    });
    this.cardItems = [];
    this.hoveredItem = null;
    this.notes = Array.isArray(notesList) ? notesList.slice() : [];

    const visibleNotes = this.notes.slice(0, this.slots.length);
    visibleNotes.forEach((note, idx) => {
      this._mountNoteItem(note, idx, false);
    });
  }

  prependNote(note) {
    const nextList = [note, ...this.notes.filter((n) => n.id !== note.id)];
    this.setNotes(nextList);
    if (this.cardItems.length > 0) {
      const newest = this.cardItems[0];
      newest.popProgress = 0.01;
      const wp = new THREE.Vector3();
      newest.group.getWorldPosition(wp);
      return wp;
    }
    return new THREE.Vector3(0, 4.2, 2.2);
  }

  _mountNoteItem(note, slotIdx, popIn) {
    const slot = this.slots[slotIdx];
    const holder = new THREE.Group();
    holder.position.copy(slot.pos);
    holder.lookAt(Math.sin(slot.ang) * 12, slot.pos.y, Math.cos(slot.ang) * 12);

    const str = new THREE.Mesh(this.stringGeo, this.stringMat);
    str.position.set(0, -0.04, 0);
    const pin = new THREE.Mesh(this.pinGeo, this.pinMat);
    pin.position.set(0, -0.05, 0.015);
    holder.add(str, pin);

    // 兼容历史种子：若明确是 sock（或默认演示中部分种子），渲染立体圣诞许愿袜
    const isSock = note.kind === 'sock' || (!note.kind && (note.id === 'seed-2' || note.id === 'seed-4'));

    if (isSock) {
      const rig = createWishSockRig(note, this.sockShared);
      holder.add(rig.pivot);
      this.group.add(holder);
      this.cardItems.push({
        group: holder,
        swingTarget: rig.pivot,
        cardMesh: rig.hitMesh,
        frontMat: rig.highlightMat,
        disposables: rig.disposables,
        texture: rig.texture,
        note: { ...note, kind: 'sock' },
        phase: slotIdx * 0.91,
        hoverScale: 1.0,
        popProgress: popIn ? 0.01 : 1.0,
      });
      return;
    }

    const tex = createNoteCardTexture(note);
    const frontMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.42,
      metalness: 0.04,
      emissiveMap: tex,
      emissive: new THREE.Color(0xfff4e0),
      emissiveIntensity: 0.34,
    });

    const materials = [this.backMat, this.backMat, this.backMat, this.backMat, frontMat, frontMat];
    const cardMesh = new THREE.Mesh(this.cardGeo, materials);
    cardMesh.position.set(0, -0.34, 0);
    cardMesh.userData.isWishNote = true;
    cardMesh.userData.noteId = note.id;

    holder.add(cardMesh);
    this.group.add(holder);

    this.cardItems.push({
      group: holder,
      swingTarget: cardMesh,
      cardMesh,
      frontMat,
      texture: tex,
      note: { ...note, kind: 'note' },
      phase: slotIdx * 0.91,
      hoverScale: 1.0,
      popProgress: popIn ? 0.01 : 1.0,
    });
  }

  getInteractiveMeshes() {
    return this.cardItems.map((it) => it.cardMesh);
  }

  findItemByMesh(mesh) {
    return this.cardItems.find((it) => it.cardMesh === mesh) || null;
  }

  setHoveredItem(item) {
    this.hoveredItem = item;
  }

  update(dt, elapsed) {
    for (const item of this.cardItems) {
      const sway = Math.sin(elapsed * 1.45 + item.phase) * 0.085;
      const tilt = Math.cos(elapsed * 1.15 + item.phase) * 0.045;
      item.swingTarget.rotation.z = sway;
      item.swingTarget.rotation.x = tilt;

      if (item.popProgress < 1.0) {
        item.popProgress = Math.min(1.0, item.popProgress + dt * 2.4);
      }
      const easeOutBack = (x) => {
        const c1 = 1.70158;
        const c3 = c1 + 1;
        return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
      };
      const popScale = item.popProgress < 1.0 ? Math.max(0.01, easeOutBack(item.popProgress)) : 1.0;

      const isHover = item === this.hoveredItem;
      const targetHover = isHover ? 1.24 : 1.0;
      item.hoverScale = THREE.MathUtils.lerp(item.hoverScale, targetHover, Math.min(1, dt * 10));
      item.swingTarget.scale.setScalar(item.hoverScale * popScale);
      item.frontMat.emissiveIntensity = THREE.MathUtils.lerp(
        item.frontMat.emissiveIntensity,
        isHover ? 0.68 : 0.34,
        Math.min(1, dt * 10)
      );
    }
  }
}
