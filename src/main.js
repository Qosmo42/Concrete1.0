import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  buildSkyAndStars,
  buildWinterPlaza,
  buildChristmasTree,
  buildSnowAndFireflies,
  getSpiralWispPosition,
} from './sceneElements.js';
import {
  createAnimeFlareMaterial,
  createTrailParticlesMaterial,
} from './shaders.js';
import { buildCuteFigurines } from './figurines.js';
import { buildCozyVillage } from './cozyVillage.js';
import { buildChimneySanta } from './santaChimney.js';
import { buildBoonieBearsChase } from './boonieBears.js';
import { isSenrin } from './senrin.js';
import { buildMountainFireworks, FIREWORK_CATALOG, FIREWORK_FREQUENCIES } from './mountainFireworks.js';
import { buildIceIronFlowerShow, IRON_FLOWER_FREQUENCIES } from './iceIronFlower.js';
import { MemoryAlbumController } from './memoryAlbum.js';
import { WishNotesManager, NOTE_STICKERS } from './wishNotes.js';
import { NotesApiClient } from './notesClient.js';
import { ChimeAudioEngine } from './audio.js';

const IGNITION_MODES = {
  0: {
    name: '螺旋攀升',
    origin: new THREE.Vector3(0.0, 0.98, 3.08),
    startText: '第一颗彩灯亮起 · 红绿灯串正沿树身逐颗点亮...',
    doneText: '圣诞红绿彩灯已全数点亮 · 点击树上小纸条查看祝福吧',
  },
  1: {
    name: '星核蔓延',
    origin: new THREE.Vector3(-1.55, 2.35, 2.15),
    startText: '树身一角彩灯初亮 · 灯光正逐步蔓延整棵圣诞树...',
    doneText: '满树红绿灯火温暖亮起 · 圣夜宁静祥和',
  },
  2: {
    name: '星冠倾泻',
    origin: new THREE.Vector3(0.0, 8.95, 0.0),
    startText: '伯利恒之星点亮 · 红绿灯火自树顶逐层向下亮起...',
    doneText: '灯火挂满冷杉枝头 · 圣诞夜正式降临',
  },
};

class AnimeChristmasTreeApp {
  constructor(onReady = null) {
    this._onFirstFrameReady = typeof onReady === 'function' ? onReady : null;
    this.container = document.getElementById('canvas-container');
    this.clock = new THREE.Clock();
    this.audio = new ChimeAudioEngine();
    this.notesApi = new NotesApiClient();

    this.mode = 0;
    this.sequenceTime = 0;
    this.climaxTriggered = false;
    this.snowEnabled = true;
    this.bloomEnabled = true;

    this.activeReadIndex = 0;
    this.searchResults = null; // null 表示浏览全部纸条，数组表示按姓名搜索结果
    this.searchQuery = '';
    this.searchCountdownTimer = null;
    this.selectedTheme = 'pink';
    this.selectedSticker = 'kitty';
    this.selectedKind = 'note';
    this.uploadedNotePhotoUrl = '';
    this.activeLetterScope = 'santa'; // 'santa' | 'sleigh'
    this.santaLetter = null;
    this.sleighLetter = null;
    this.groundFrame = { photoUrl: '', caption: '' };
    this.santaDraftPhotos = [];
    this.santaDraftVideos = [];
    this.currentChallenge = null;
    this.toastTimer = null;

    this.sharedUniforms = {
      uTime: { value: 0 },
      uProgress: { value: -0.15 },
      uMode: { value: 0.0 },
      uOrigin: { value: IGNITION_MODES[0].origin.clone() },
      uClimaxFlash: { value: 0.0 },
      uGlobalWarmth: { value: 0.0 },
      uRippleOrigin: { value: new THREE.Vector3(0, 4, 0) },
      uRippleAge: { value: 99.0 },
    };

    this._initRendererAndScene();
    this._initLighting();
    this._initWorld();
    this._initGuidingWispAndTrail();
    this._initPostProcessing();
    this._initInteractions();
    this._initUI();
    this._initNotesModals();
    this._initSantaLetterModals();
    this._initGroundFrameModal();
    this._startSequence(0);
    this._loadInitialNotes();
    this._loadSantaLetter();
    this._loadGroundFrame();

    window.addEventListener('resize', () => this._onResize());
    this._animate();
  }

  _initRendererAndScene() {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x050b1b, 0.0155);

    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 180);
    this.camera.position.set(2.4, 4.3, 16.4);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    // 自适应高分屏渲染倍率（上限 2x DPR，兼顾 Retina 4K 锐利画质与流畅帧率）
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    // 生成轻量冬夜环境反射贴图 (PMREM)，让鎏金星冠、黄铜底座、松果与树皮呈现真实环境高光反射
    this._initWinterEnvironmentMap();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.target.set(0, 4.3, 0);
    this.controls.minDistance = 5.8;
    this.controls.maxDistance = 26;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minPolarAngle = 0.25;
  }

  /**
   * 程序化冬夜星空 + 暖色圣诞灯环境贴图（PMREM），零外部 HDR 资源加载开销
   */
  _initWinterEnvironmentMap() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();

    // 深蓝星空渐变穹顶
    const domeGeo = new THREE.SphereGeometry(20, 24, 16);
    const domeMat = new THREE.MeshBasicMaterial({ color: 0x0b1736, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    // 环绕暖金、冷月与红绿圣诞高光面板，赋予金属和玻璃真实反射点
    const lightCards = [
      { pos: [6, 10, 6], size: [4.5, 4.5], color: 0xdbe9ff },
      { pos: [-7, 4, 7], size: [4.0, 3.0], color: 0xffca7a },
      { pos: [7, 3, -6], size: [4.0, 3.0], color: 0xffb35c },
      { pos: [-5, 2, -7], size: [3.2, 2.6], color: 0xff5a68 },
      { pos: [0, -8, 0], size: [14, 14], color: 0x263452 },
    ];
    for (const c of lightCards) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(c.size[0], c.size[1]),
        new THREE.MeshBasicMaterial({ color: c.color, side: THREE.DoubleSide })
      );
      m.position.set(c.pos[0], c.pos[1], c.pos[2]);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    }

    const rt = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = rt.texture;
    this.envRenderTarget = rt;
    domeGeo.dispose();
    domeMat.dispose();
    pmrem.dispose();
  }

  _initLighting() {
    this.hemiLight = new THREE.HemisphereLight(0x88b0f8, 0x101a34, 0.82);
    this.scene.add(this.hemiLight);

    this.moonLight = new THREE.DirectionalLight(0xc2dcff, 1.15);
    this.moonLight.position.set(10, 16, 12);
    this.scene.add(this.moonLight);

    // 柔和正面补光，让凯蒂猫等可爱摆件和树上小纸条始终明快萌趣
    this.cuteFillLight = new THREE.DirectionalLight(0xffe8d2, 0.52);
    this.cuteFillLight.position.set(-8, 7, 14);
    this.scene.add(this.cuteFillLight);

    this.treeWarmLight = new THREE.PointLight(0xffb654, 0.0, 24, 1.35);
    this.treeWarmLight.position.set(0, 4.0, 1.2);
    this.scene.add(this.treeWarmLight);

    // 柔和照亮树底圣诞礼盒与前排凯蒂猫/小狗/雪人主角摆件
    this.giftFillLight = new THREE.PointLight(0xffd28a, 1.4, 12.5, 1.35);
    this.giftFillLight.position.set(0, 1.9, 4.8);
    this.scene.add(this.giftFillLight);

    this.wispLight = new THREE.PointLight(0xffe194, 0.0, 10.0, 1.45);
    this.scene.add(this.wispLight);

    this.topperLight = new THREE.PointLight(0xfff0be, 0.0, 18, 1.4);
    this.topperLight.position.set(0, 9.1, 0);
    this.scene.add(this.topperLight);
  }

  _initWorld() {
    this.sky = buildSkyAndStars(this.scene, this.sharedUniforms);
    this.plaza = buildWinterPlaza(this.scene, this.sharedUniforms);
    this.village = buildCozyVillage(this.scene, this.sharedUniforms);
    this.tree = buildChristmasTree(this.scene, this.sharedUniforms);
    this.figurines = buildCuteFigurines(this.scene, this.tree.treeGroup);
    if (this.village && this.village.chimneyTips && this.village.chimneyTips.length > 0) {
      this.santa = buildChimneySanta(this.scene, this.village.chimneyTips);
    }
    this.boonieBears = buildBoonieBearsChase(this.scene);
    this.mountainFireworks = buildMountainFireworks(this.scene, this.sharedUniforms, this.camera);
    // 圣诞树与雪山之间的冰湖非遗打铁花 + 围观观众 + 景区特色火凤凰伴飞
    this.iceIronFlower = buildIceIronFlowerShow(this.scene, this.sharedUniforms);
    this.wishNotes = new WishNotesManager(this.tree.treeGroup);
    this.weather = buildSnowAndFireflies(this.scene, this.sharedUniforms);
  }

  _initGuidingWispAndTrail() {
    this.wispGroup = new THREE.Group();

    this.wispFlareMat = createAnimeFlareMaterial(0xffd27a);
    this.wispFlareMat.uniforms.uIntensity.value = 0.0;
    this.wispSprite = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), this.wispFlareMat);
    this.wispGroup.add(this.wispSprite);

    this.wispCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xffeec2 })
    );
    this.wispGroup.add(this.wispCore);

    this.originRingMat = new THREE.MeshBasicMaterial({
      color: 0xaee9ff,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.originRing = new THREE.Mesh(new THREE.RingGeometry(0.30, 0.38, 48), this.originRingMat);
    this.scene.add(this.originRing);
    this.scene.add(this.wispGroup);

    this.trailCount = 480;
    this.trailCursor = 0;
    this.trailPos = new Float32Array(this.trailCount * 3);
    this.trailVel = new Float32Array(this.trailCount * 3);
    this.trailLife = new Float32Array(this.trailCount);
    this.trailSize = new Float32Array(this.trailCount);
    this.trailCol = new Float32Array(this.trailCount * 3);

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    trailGeo.setAttribute('aLife', new THREE.BufferAttribute(this.trailLife, 1));
    trailGeo.setAttribute('aSize', new THREE.BufferAttribute(this.trailSize, 1));
    trailGeo.setAttribute('aColor', new THREE.BufferAttribute(this.trailCol, 3));

    this.trailMat = createTrailParticlesMaterial();
    this.trailPoints = new THREE.Points(trailGeo, this.trailMat);
    this.trailPoints.frustumCulled = false;
    this.scene.add(this.trailPoints);
  }

  _spawnTrailParticle(pos, speedScale = 1.0, burst = false, cutePink = false) {
    const idx = this.trailCursor;
    this.trailCursor = (this.trailCursor + 1) % this.trailCount;

    const spread = burst ? 0.14 : 0.09;
    this.trailPos[idx * 3] = pos.x + (Math.random() - 0.5) * spread;
    this.trailPos[idx * 3 + 1] = pos.y + (Math.random() - 0.5) * spread;
    this.trailPos[idx * 3 + 2] = pos.z + (Math.random() - 0.5) * spread;

    if (burst) {
      const a = Math.random() * Math.PI * 2;
      const el = (Math.random() - 0.35) * Math.PI;
      const spd = (1.1 + Math.random() * 2.4) * speedScale;
      this.trailVel[idx * 3] = Math.cos(a) * Math.cos(el) * spd;
      this.trailVel[idx * 3 + 1] = Math.sin(el) * spd + 0.55;
      this.trailVel[idx * 3 + 2] = Math.sin(a) * Math.cos(el) * spd;
    } else {
      this.trailVel[idx * 3] = (Math.random() - 0.5) * 0.52 * speedScale;
      this.trailVel[idx * 3 + 1] = (0.24 + Math.random() * 0.62) * speedScale;
      this.trailVel[idx * 3 + 2] = (Math.random() - 0.5) * 0.52 * speedScale;
    }

    this.trailLife[idx] = 0.72 + Math.random() * 0.28;
    this.trailSize[idx] = (burst ? 12 : 7.5) + Math.random() * 8;

    if (cutePink) {
      const isPink = Math.random() < 0.6;
      this.trailCol[idx * 3] = 1.0;
      this.trailCol[idx * 3 + 1] = isPink ? 0.48 : 0.82;
      this.trailCol[idx * 3 + 2] = isPink ? 0.74 : 0.38;
      return;
    }

    const pick = Math.random();
    if (pick < 0.36) {
      this.trailCol[idx * 3] = 1.0;
      this.trailCol[idx * 3 + 1] = 0.18;
      this.trailCol[idx * 3 + 2] = 0.22;
    } else if (pick < 0.72) {
      this.trailCol[idx * 3] = 0.14;
      this.trailCol[idx * 3 + 1] = 0.92;
      this.trailCol[idx * 3 + 2] = 0.36;
    } else {
      this.trailCol[idx * 3] = 1.0;
      this.trailCol[idx * 3 + 1] = 0.78;
      this.trailCol[idx * 3 + 2] = 0.28;
    }
  }

  _updateTrailParticles(dt) {
    let dirty = false;
    for (let i = 0; i < this.trailCount; i++) {
      if (this.trailLife[i] > 0) {
        dirty = true;
        this.trailLife[i] = Math.max(0, this.trailLife[i] - dt * 0.70);
        this.trailPos[i * 3] += this.trailVel[i * 3] * dt;
        this.trailPos[i * 3 + 1] += this.trailVel[i * 3 + 1] * dt;
        this.trailPos[i * 3 + 2] += this.trailVel[i * 3 + 2] * dt;
        this.trailVel[i * 3] *= 0.985;
        this.trailVel[i * 3 + 1] = this.trailVel[i * 3 + 1] * 0.985 - 0.26 * dt;
        this.trailVel[i * 3 + 2] *= 0.985;
      }
    }
    if (dirty) {
      this.trailPoints.geometry.attributes.position.needsUpdate = true;
      this.trailPoints.geometry.attributes.aLife.needsUpdate = true;
      this.trailPoints.geometry.attributes.aSize.needsUpdate = true;
      this.trailPoints.geometry.attributes.aColor.needsUpdate = true;
    }
  }

  _initPostProcessing() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = this.renderer.getPixelRatio();
    // 自适应 MSAA + 16-bit HalfFloat 渲染缓冲：高分屏使用 2x MSAA 降低片元开销，普通屏使用 4x MSAA 保持锐利边缘
    const rt = new THREE.WebGLRenderTarget(Math.floor(w * pr), Math.floor(h * pr), {
      type: THREE.HalfFloatType,
      samples: this.renderer.capabilities.isWebGL2 ? (pr >= 2 ? 2 : 4) : 0,
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.34, 0.40, 0.76);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  _findFigurineRoot(obj) {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData.isFigurine) return cur;
      cur = cur.parent;
    }
    return null;
  }

  _findBoonieRoot(obj) {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData.greeting) return cur;
      cur = cur.parent;
    }
    return null;
  }

  _findReindeerRoot(obj) {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData.isReindeer) return cur;
      cur = cur.parent;
    }
    return null;
  }

  _showToast(message, duration = 2600) {
    const el = document.getElementById('mini-toast');
    if (!el) return;
    el.textContent = message;
    el.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      el.classList.add('hidden');
    }, duration);
  }

  _initInteractions() {
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    const tooltip = document.getElementById('hover-tooltip');
    let downX = 0;
    let downY = 0;
    let isPointerDown = false;
    let lastHoverRaycastAt = 0;

    // 悬停检测（节流至 ~30Hz，拖拽旋转视角或弹窗打开时跳过射线计算以显著降低 CPU 占用）
    this.renderer.domElement.addEventListener('pointermove', (e) => {
      if (isPointerDown) return;
      const now = performance.now();
      if (now - lastHoverRaycastAt < 32) {
        if (tooltip && !tooltip.classList.contains('hidden')) {
          tooltip.style.left = `${e.clientX}px`;
          tooltip.style.top = `${e.clientY}px`;
        }
        return;
      }
      lastHoverRaycastAt = now;
      this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);

      // 0. 优先检测屋顶烟囱圣诞老人
      if (this.santa) {
        const santaHits = this.raycaster.intersectObjects(this.santa.interactiveMeshes, false);
        if (santaHits.length > 0) {
          this.wishNotes.setHoveredItem(null);
          this.container.classList.add('pointer-hover');
          if (tooltip) {
            tooltip.textContent = '🎅 点击圣诞老人 · 查看菜单与圣诞来信';
            tooltip.style.left = `${e.clientX}px`;
            tooltip.style.top = `${e.clientY}px`;
            tooltip.classList.remove('hidden');
          }
          return;
        }
      }

      // 0.2 检测雪橇旁掉落的浪漫信封
      if (this.village?.sleighEnvelopeMeshes) {
        const envHits = this.raycaster.intersectObjects(this.village.sleighEnvelopeMeshes, false);
        if (envHits.length > 0) {
          this.wishNotes.setHoveredItem(null);
          this.container.classList.add('pointer-hover');
          if (tooltip) {
            tooltip.textContent = '💌 拾起雪橇旁掉落的浪漫信封';
            tooltip.style.left = `${e.clientX}px`;
            tooltip.style.top = `${e.clientY}px`;
            tooltip.classList.remove('hidden');
          }
          return;
        }
      }

      // 0.3 检测长椅上的浪漫涂鸦纪念相册
      if (this.village?.benchAlbumMeshes) {
        const albHits = this.raycaster.intersectObjects(this.village.benchAlbumMeshes, false);
        if (albHits.length > 0) {
          this.wishNotes.setHoveredItem(null);
          this.container.classList.add('pointer-hover');
          if (tooltip) {
            tooltip.textContent = '📖 翻开长椅上的浪漫涂鸦纪念相册';
            tooltip.style.left = `${e.clientX}px`;
            tooltip.style.top = `${e.clientY}px`;
            tooltip.classList.remove('hidden');
          }
          return;
        }
      }

      // 0.35 检测雪地掉落大相框（点击查看或上传照片直接展示）
      if (this.village?.groundFrameMeshes) {
        const gfHits = this.raycaster.intersectObjects(this.village.groundFrameMeshes, false);
        if (gfHits.length > 0) {
          this.wishNotes.setHoveredItem(null);
          this.container.classList.add('pointer-hover');
          if (tooltip) {
            tooltip.textContent = this.groundFrame?.photoUrl
              ? '🖼️ 点击放大查看或更换雪地相框照片'
              : '🖼️ 点击上传照片 · 直接展示在雪地大相框中';
            tooltip.style.left = `${e.clientX}px`;
            tooltip.style.top = `${e.clientY}px`;
            tooltip.classList.remove('hidden');
          }
          return;
        }
      }

      // 1. 优先检测树上小纸条与许愿袜
      const noteHits = this.raycaster.intersectObjects(this.wishNotes.getInteractiveMeshes(), false);
      if (noteHits.length > 0) {
        const item = this.wishNotes.findItemByMesh(noteHits[0].object);
        this.wishNotes.setHoveredItem(item);
        this.container.classList.add('pointer-hover');
        if (tooltip && item) {
          const emo = item.note.kind === 'sock' ? '🧦' : (NOTE_STICKERS[item.note.sticker] || NOTE_STICKERS.star).emoji;
          const kindLabel = item.note.kind === 'sock' ? '许愿袜' : '小纸条';
          tooltip.textContent = `${emo} 点击查看 · ${item.note.author}的${kindLabel}`;
          tooltip.style.left = `${e.clientX}px`;
          tooltip.style.top = `${e.clientY}px`;
          tooltip.classList.remove('hidden');
        }
        return;
      }

      this.wishNotes.setHoveredItem(null);

      // 2. 检测雪地追逐的熊大 / 熊二 / 光头强
      if (this.boonieBears) {
        const bearHits = this.raycaster.intersectObjects(this.boonieBears.characters, true);
        if (bearHits.length > 0) {
          const bRoot = this._findBoonieRoot(bearHits[0].object);
          this.container.classList.add('pointer-hover');
          if (tooltip && bRoot) {
            tooltip.textContent = `❄️ ${bRoot.userData.figurineName}（雪地追逐中）· 点我互动`;
            tooltip.style.left = `${e.clientX}px`;
            tooltip.style.top = `${e.clientY}px`;
            tooltip.classList.remove('hidden');
          }
          return;
        }
      }

      // 2.5 检测雪地漫步与拉雪橇的可爱圣诞麋鹿（点击摸摸收获爱心）
      if (this.village?.reindeerGroups) {
        const deerHits = this.raycaster.intersectObjects(this.village.reindeerGroups, true);
        if (deerHits.length > 0) {
          const deerRoot = this._findReindeerRoot(deerHits[0].object);
          this.container.classList.add('pointer-hover');
          if (tooltip && deerRoot) {
            tooltip.textContent = `🦌 摸摸 ${deerRoot.userData.reindeerName || '圣诞麋鹿'} · 收获爱心回馈 ♡`;
            tooltip.style.left = `${e.clientX}px`;
            tooltip.style.top = `${e.clientY}px`;
            tooltip.classList.remove('hidden');
          }
          return;
        }
      }

      // 3. 检测可爱摆件
      const figHits = this.raycaster.intersectObjects(
        [this.figurines.figurinesGroup, this.figurines.heroGroup],
        true
      );
      if (figHits.length > 0) {
        const root = this._findFigurineRoot(figHits[0].object);
        this.container.classList.add('pointer-hover');
        if (tooltip && root) {
          tooltip.textContent = `🎀 ${root.userData.figurineName || '圣诞摆件'} · 点我互动`;
          tooltip.style.left = `${e.clientX}px`;
          tooltip.style.top = `${e.clientY}px`;
          tooltip.classList.remove('hidden');
        }
        return;
      }

      this.container.classList.remove('pointer-hover');
      if (tooltip) tooltip.classList.add('hidden');
    });

    this.renderer.domElement.addEventListener('pointerdown', (e) => {
      isPointerDown = true;
      downX = e.clientX;
      downY = e.clientY;
    });
    window.addEventListener('pointerup', () => {
      isPointerDown = false;
    });
    window.addEventListener('pointercancel', () => {
      isPointerDown = false;
    });

    this.renderer.domElement.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;

      this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);

      // 0. 点击屋顶圣诞老人 -> 弹出圣诞老人专属菜单（可拆信或配置图文视频来信）
      if (this.santa) {
        const santaHits = this.raycaster.intersectObjects(this.santa.interactiveMeshes, false);
        if (santaHits.length > 0) {
          const pt = santaHits[0].point;
          for (let i = 0; i < 32; i++) {
            this._spawnTrailParticle(pt, 1.0, true, false);
          }
          this.audio.playSparkle(1567.98, 0.14, 1.15);
          this._openSantaMenu();
          return;
        }
      }

      // 0.2 点击雪橇旁掉落的浪漫信封 -> 打开浪漫信封（支持自定义文字/照片/视频）
      if (this.village?.sleighEnvelopeMeshes) {
        const envHits = this.raycaster.intersectObjects(this.village.sleighEnvelopeMeshes, false);
        if (envHits.length > 0) {
          const pt = envHits[0].point;
          for (let i = 0; i < 30; i++) this._spawnTrailParticle(pt, 0.95, true, true);
          this.audio.playSparkle(1396.91, 0.13, 1.1);
          this._openLetterModal('sleigh');
          return;
        }
      }

      // 0.3 点击长椅上的浪漫纪念相册 -> 打开涂鸦电子纪念册与照片墙
      if (this.village?.benchAlbumMeshes) {
        const albHits = this.raycaster.intersectObjects(this.village.benchAlbumMeshes, false);
        if (albHits.length > 0) {
          const pt = albHits[0].point;
          for (let i = 0; i < 30; i++) this._spawnTrailParticle(pt, 0.95, true, true);
          this.audio.playSparkle(1318.51, 0.13, 1.05);
          this._closeModals();
          this.memoryAlbum?.open('book');
          return;
        }
      }

      // 0.35 点击雪地掉落大相框 -> 打开预览与上传照片弹窗
      if (this.village?.groundFrameMeshes) {
        const gfHits = this.raycaster.intersectObjects(this.village.groundFrameMeshes, false);
        if (gfHits.length > 0) {
          const pt = gfHits[0].point;
          for (let i = 0; i < 30; i++) this._spawnTrailParticle(pt, 0.95, true, true);
          this.audio.playSparkle(1480, 0.13, 1.08);
          this._openGroundFrameModal();
          return;
        }
      }

      // 1. 点击树上的小纸条 / 许愿袜 -> 打开详情阅读弹窗
      const noteHits = this.raycaster.intersectObjects(this.wishNotes.getInteractiveMeshes(), false);
      if (noteHits.length > 0) {
        const item = this.wishNotes.findItemByMesh(noteHits[0].object);
        if (item) {
          const idx = this.wishNotes.notes.findIndex((n) => n.id === item.note.id);
          this._openReadModal(idx >= 0 ? idx : 0);
          this.audio.playSparkle(1318.51, 0.12, 1.0);
        }
        return;
      }

      // 2. 点击雪地里追逐的熊大、熊二、光头强 -> 蹦跳 + 专属对话与送礼互动（光头强还会对着屏幕开枪留弹痕！）
      if (this.boonieBears) {
        const bearHits = this.raycaster.intersectObjects(this.boonieBears.characters, true);
        if (bearHits.length > 0) {
          const pt = bearHits[0].point;
          const bRoot = this._findBoonieRoot(bearHits[0].object);
          if (bRoot) {
            bRoot.userData.bounceUntil = this.clock.elapsedTime + 0.85;
            this._openBoonieDialog(bRoot.userData.boonieId || 'xiongda');
          }
          for (let i = 0; i < 34; i++) {
            this._spawnTrailParticle(pt, 1.1, true, true);
          }
          this.audio.playSparkle(1480, 0.13, 1.05);
          return;
        }
      }

      // 2.5 点击雪地麋鹿 -> 温柔摸摸互动 + 3D 发光漂浮爱心回馈 + 开心摇尾蹭手！
      if (this.village?.reindeerGroups) {
        const deerHits = this.raycaster.intersectObjects(this.village.reindeerGroups, true);
        if (deerHits.length > 0) {
          const pt = deerHits[0].point;
          const deerRoot = this._findReindeerRoot(deerHits[0].object);
          if (deerRoot) {
            this.village.petReindeer?.(deerRoot, this.clock.elapsedTime);
            const name = deerRoot.userData.reindeerName || '圣诞小麋鹿';
            const petMsgs = [
              `🦌 摸了摸 ${name}，它开心地蹭了蹭你的手心 ♡♡♡`,
              `🦌 ${name} 摇着小尾巴向你发射了一串甜甜的爱心 💕`,
              `🦌 ${name} 眯起眼睛享受你的抚摸，送你满怀圣诞好运 💖`,
              `🦌 轻轻揉了揉 ${name} 的小脑袋，它欢快地蹦了起来 ♡`,
            ];
            this._showToast(petMsgs[(deerRoot.userData.petCount || 1) % petMsgs.length], 2800);
          }
          for (let i = 0; i < 28; i++) {
            this._spawnTrailParticle(pt, 0.92, true, true);
          }
          this.audio.playSparkle(1567.98, 0.11, 1.0);
          setTimeout(() => this.audio.playSparkle(1975.53, 0.10, 1.08), 95);
          return;
        }
      }

      // 3. 点击可爱摆件 -> 欢快跳动 + 粉金星光撒花 + 趣味问候
      const figHits = this.raycaster.intersectObjects(
        [this.figurines.figurinesGroup, this.figurines.heroGroup],
        true
      );
      if (figHits.length > 0) {
        const pt = figHits[0].point;
        const root = this._findFigurineRoot(figHits[0].object);
        if (root) {
          root.userData.bounceUntil = this.clock.elapsedTime + 0.7;
          this._showToast(`🎀 ${root.userData.figurineName} 祝你圣诞快乐 ✦`);
        }
        for (let i = 0; i < 36; i++) {
          this._spawnTrailParticle(pt, 1.05, true, true);
        }
        this.audio.playSparkle(1567.98, 0.13, 1.1);
        return;
      }

      // 4. 点击圣诞树其他区域 -> 星光涟漪
      const hits = this.raycaster.intersectObject(this.tree.treeGroup, true);
      if (hits.length > 0) {
        const pt = hits[0].point;
        this.sharedUniforms.uRippleOrigin.value.copy(pt);
        this.sharedUniforms.uRippleAge.value = 0.001;
        for (let i = 0; i < 24; i++) {
          this._spawnTrailParticle(pt, 0.85, true, false);
        }
        this.audio.playSparkle(1318.51 + Math.random() * 440, 0.11, 1.0);
        return;
      }
    });
  }

  /** 初始化远山自动烟花 + 冰面非遗打铁花控制台 */
  _initFireworkControlPanel() {
    this.fireworkPanel = document.getElementById('firework-panel');
    const toggleBtn = document.getElementById('btn-fire-mountain');
    const dockLabel = document.getElementById('btn-fw-label');
    const closeBtn = document.getElementById('btn-close-fw-panel');
    const ironFreqWrap = document.getElementById('fw-iron-freq-picker');
    const freqWrap = document.getElementById('fw-freq-picker');
    const cuteWrap = document.getElementById('fw-cute-picker');
    const chinaWrap = document.getElementById('fw-china-picker');
    const worldWrap = document.getElementById('fw-world-picker');
    const launchNowBtn = document.getElementById('btn-fw-launch-now');
    const ironNowBtn = document.getElementById('btn-iron-strike-now');

    if (!this.fireworkPanel || !this.mountainFireworks) return;

    const STORAGE_KEY = 'christmas_firework_prefs_v2';
    let prefs = { type: 'all', frequency: 'medium', ironFrequency: 'medium' };
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        if (typeof saved.type === 'string') prefs.type = saved.type;
        if (typeof saved.frequency === 'string') prefs.frequency = saved.frequency;
        if (typeof saved.ironFrequency === 'string') prefs.ironFrequency = saved.ironFrequency;
      }
    } catch (_) {}

    const savePrefs = () => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
      } catch (_) {}
    };

    const syncUI = () => {
      const freqObj = FIREWORK_FREQUENCIES.find((f) => f.id === prefs.frequency) || FIREWORK_FREQUENCIES[2];
      if (dockLabel) {
        dockLabel.textContent =
          prefs.frequency === 'off' && prefs.ironFrequency === 'off'
            ? '烟花/铁花 · 关'
            : `烟花 · ${freqObj.label}`;
      }
      toggleBtn?.classList.toggle('active', prefs.frequency !== 'off' || prefs.ironFrequency !== 'off');

      this.fireworkPanel.querySelectorAll('[data-iron-freq]').forEach((b) => {
        b.classList.toggle('active', b.dataset.ironFreq === prefs.ironFrequency);
      });
      this.fireworkPanel.querySelectorAll('[data-fw-freq]').forEach((b) => {
        b.classList.toggle('active', b.dataset.fwFreq === prefs.frequency);
      });
      this.fireworkPanel.querySelectorAll('[data-fw-type]').forEach((b) => {
        b.classList.toggle('active', b.dataset.fwType === prefs.type);
      });
    };

    if (ironFreqWrap) {
      ironFreqWrap.innerHTML = IRON_FLOWER_FREQUENCIES.map(
        (f) => `<button type="button" class="fw-chip" data-iron-freq="${f.id}">${f.label}</button>`
      ).join('');
    }
    if (freqWrap) {
      freqWrap.innerHTML = FIREWORK_FREQUENCIES.map(
        (f) => `<button type="button" class="fw-chip" data-fw-freq="${f.id}">${f.label}</button>`
      ).join('');
    }
    if (cuteWrap) {
      cuteWrap.innerHTML = FIREWORK_CATALOG.filter((item) => item.category === 'cute')
        .map((item) => `<button type="button" class="fw-chip" data-fw-type="${item.id}">${item.icon} ${item.shortName}</button>`)
        .join('');
    }
    if (chinaWrap) {
      chinaWrap.innerHTML = FIREWORK_CATALOG.filter((item) => item.category === 'china')
        .map((item) => `<button type="button" class="fw-chip" data-fw-type="${item.id}">${item.icon} ${item.shortName}</button>`)
        .join('');
    }
    if (worldWrap) {
      worldWrap.innerHTML = FIREWORK_CATALOG.filter((item) => item.category === 'world')
        .map((item) => `<button type="button" class="fw-chip" data-fw-type="${item.id}">${item.icon} ${item.shortName}</button>`)
        .join('');
    }

    this.mountainFireworks.setConfig({
      type: prefs.type,
      frequency: prefs.frequency,
      onAutoBurst: () => {
        this.audio.playFireworkBurst();
      },
    });
    if (this.iceIronFlower) {
      this.iceIronFlower.setConfig({
        frequency: prefs.ironFrequency,
        onStrike: () => {
          this.audio.playSparkle(1180 + Math.random() * 240, 0.08, 0.85);
        },
      });
    }
    syncUI();

    const triggerPreview = (typeId = null) => {
      const spec = this.mountainFireworks.launchFirework({
        typeId: typeId || prefs.type,
        onBurst: () => this.audio.playFireworkBurst(),
      });
      if (isSenrin(spec.style)) {
        this.fireworkPanel.classList.add('hidden');
        this._showToast(`🎆 ${spec.shortName} ✦`, 850);
      } else {
        this._showToast(`🎆 夜空即将绽放：${spec.name} ✦`);
      }
    };

    const triggerIronPreview = () => {
      if (!this.iceIronFlower) return;
      this.iceIronFlower.triggerStrike();
      this._showToast('🔥 冰面艺人甩出万朵炽金铁花 · 火凤凰盘旋伴飞 ✦');
    };

    this.fireworkPanel.addEventListener('click', (e) => {
      const ironBtn = e.target.closest('[data-iron-freq]');
      if (ironBtn) {
        const prev = prefs.ironFrequency;
        prefs.ironFrequency = ironBtn.dataset.ironFreq;
        this.iceIronFlower?.setConfig({ frequency: prefs.ironFrequency });
        savePrefs();
        syncUI();
        const fObj = IRON_FLOWER_FREQUENCIES.find((f) => f.id === prefs.ironFrequency);
        if (prefs.ironFrequency === 'off') {
          this._showToast('🔥 已暂停冰面打铁花与火凤凰伴飞');
        } else {
          this._showToast(`🔥 冰面打铁花频率已调至：${fObj?.label || prefs.ironFrequency}`);
          if (prev === 'off' || prefs.ironFrequency === 'festival') triggerIronPreview();
        }
        return;
      }

      const freqBtn = e.target.closest('[data-fw-freq]');
      if (freqBtn) {
        const prev = prefs.frequency;
        prefs.frequency = freqBtn.dataset.fwFreq;
        this.mountainFireworks.setConfig({ frequency: prefs.frequency });
        savePrefs();
        syncUI();
        const fObj = FIREWORK_FREQUENCIES.find((f) => f.id === prefs.frequency);
        if (prefs.frequency === 'off') {
          this._showToast('🎆 已暂停远山自动烟花');
        } else {
          this._showToast(`🎆 自动烟花频率已调至：${fObj?.label || prefs.frequency}`);
          if (prev === 'off') triggerPreview();
        }
        return;
      }

      const typeBtn = e.target.closest('[data-fw-type]');
      if (typeBtn) {
        prefs.type = typeBtn.dataset.fwType;
        this.mountainFireworks.setConfig({ type: prefs.type });
        savePrefs();
        syncUI();
        triggerPreview(prefs.type);
      }
    });

    toggleBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.fireworkPanel.classList.toggle('hidden');
    });
    closeBtn?.addEventListener('click', () => {
      this.fireworkPanel.classList.add('hidden');
    });
    launchNowBtn?.addEventListener('click', () => triggerPreview());
    ironNowBtn?.addEventListener('click', () => triggerIronPreview());
  }

  /** 初始化熊大/熊二/光头强专属互动对话弹窗与圣诞猎枪屏幕弹痕系统 */
  _initBoonieDialogModal() {
    this.boonieModal = document.getElementById('modal-boonie-dialog');
    this.bulletLayer = document.getElementById('screen-bullet-layer');
    this.shotgunFlash = document.getElementById('shotgun-flash');
    this.clearBulletsBtn = document.getElementById('btn-clear-bullets');

    document.getElementById('btn-close-boonie-dialog')?.addEventListener('click', () => {
      this.boonieModal?.classList.add('hidden');
    });
    document.getElementById('btn-boonie-accept')?.addEventListener('click', () => {
      this.boonieModal?.classList.add('hidden');
    });
    document.getElementById('btn-boonie-shoot-again')?.addEventListener('click', () => {
      this._fireChristmasShotgun();
    });
    this.boonieModal?.addEventListener('click', (e) => {
      if (e.target === this.boonieModal) this.boonieModal.classList.add('hidden');
    });
    this.clearBulletsBtn?.addEventListener('click', () => {
      if (this.bulletLayer) this.bulletLayer.innerHTML = '';
      this.clearBulletsBtn.classList.add('hidden');
      this._showToast('🧹 已将屏幕玻璃弹痕擦干净啦！');
    });
  }

  /** 打开熊大/熊二/光头强互动对话并赠送对应圣诞礼物 */
  _openBoonieDialog(boonieId) {
    if (!this.boonieModal) return;
    this._closeModals();

    const badgeEl = document.getElementById('boonie-dialog-badge');
    const titleEl = document.getElementById('boonie-dialog-title');
    const speechEl = document.getElementById('boonie-dialog-speech');
    const giftStage = document.getElementById('boonie-gift-stage');
    const shootAgainBtn = document.getElementById('btn-boonie-shoot-again');
    const acceptBtn = document.getElementById('btn-boonie-accept');

    if (boonieId === 'xiongda') {
      badgeEl.textContent = '🐻 熊大 · 狗熊岭大哥';
      titleEl.textContent = '熊大向你问好，并送来一个马蜂窝！';
      speechEl.textContent = '「嘿，你好呀朋友！俺是熊大，祝你圣诞快乐！这不刚从老松树上给你摘了个新鲜沉甸甸的金黄马蜂窝，带回去保护森林、专治光头强——小心别摇晃它哦！」';
      giftStage.innerHTML = `
        <svg class="boonie-gift-svg" viewBox="0 0 220 124" xmlns="http://www.w3.org/2000/svg">
          <path d="M54 16 Q110 8 168 18" stroke="#6b3e1e" stroke-width="7" stroke-linecap="round" fill="none"/>
          <path d="M110 14 L110 24" stroke="#5b3418" stroke-width="5"/>
          <ellipse cx="110" cy="36" rx="28" ry="12" fill="#e8a730" stroke="#a66212" stroke-width="2.5"/>
          <ellipse cx="110" cy="52" rx="40" ry="15" fill="#f5bc3e" stroke="#a66212" stroke-width="2.5"/>
          <ellipse cx="110" cy="70" rx="46" ry="16" fill="#e59f24" stroke="#a66212" stroke-width="2.5"/>
          <ellipse cx="110" cy="88" rx="36" ry="14" fill="#d98b18" stroke="#94540c" stroke-width="2.5"/>
          <ellipse cx="110" cy="103" rx="22" ry="10" fill="#c77710" stroke="#854808" stroke-width="2.5"/>
          <ellipse cx="112" cy="76" rx="10" ry="12" fill="#462208"/>
          <g transform="translate(52,58)">
            <ellipse cx="0" cy="0" rx="8" ry="5.5" fill="#ffd938" stroke="#3a2208" stroke-width="1.6"/>
            <line x1="-2" y1="-5" x2="-2" y2="5" stroke="#2a1804" stroke-width="2"/>
            <line x1="2.5" y1="-5" x2="2.5" y2="5" stroke="#2a1804" stroke-width="2"/>
            <ellipse cx="-2" cy="-7" rx="4.5" ry="3" fill="rgba(220,245,255,0.88)"/>
          </g>
          <g transform="translate(168,46)">
            <ellipse cx="0" cy="0" rx="8" ry="5.5" fill="#ffd938" stroke="#3a2208" stroke-width="1.6"/>
            <line x1="-2" y1="-5" x2="-2" y2="5" stroke="#2a1804" stroke-width="2"/>
            <line x1="2.5" y1="-5" x2="2.5" y2="5" stroke="#2a1804" stroke-width="2"/>
            <ellipse cx="2" cy="-7" rx="4.5" ry="3" fill="rgba(220,245,255,0.88)"/>
          </g>
        </svg>
        <div class="boonie-gift-caption">🐝 获得熊大赠礼：狗熊岭特产 · 金黄马蜂窝 × 1</div>
      `;
      shootAgainBtn?.classList.add('hidden');
      acceptBtn.textContent = '🐝 轻轻收下马蜂窝';
    } else if (boonieId === 'xionger') {
      badgeEl.textContent = '🧸 熊二 · 蜂蜜头号粉丝';
      titleEl.textContent = '熊二送你一大罐香甜森林蜂蜜！';
      speechEl.textContent = '「俺是熊二！熊大说圣诞节要把最最舍不得的好吃的送给好朋友～这是俺珍藏的满满一大罐野生百花蜂蜜，香甜拉丝，祝你这个冬天每天都甜滋滋！」';
      giftStage.innerHTML = `
        <svg class="boonie-gift-svg" viewBox="0 0 220 124" xmlns="http://www.w3.org/2000/svg">
          <rect x="74" y="34" width="72" height="76" rx="22" fill="#f7b228" stroke="#b66a0c" stroke-width="3"/>
          <path d="M84 48 Q110 40 136 48 L136 96 Q110 104 84 96 Z" fill="#ffd44d" opacity="0.72"/>
          <rect x="82" y="20" width="56" height="16" rx="6" fill="#d92438" stroke="#8a1220" stroke-width="2.5"/>
          <path d="M84 34 Q92 50 99 36 Q107 58 115 36 Q123 48 131 34 Z" fill="#ffe062"/>
          <rect x="88" y="58" width="44" height="28" rx="8" fill="#fff7e2" stroke="#c98026" stroke-width="2"/>
          <text x="110" y="76" text-anchor="middle" font-size="13" font-weight="800" fill="#a84c0e">蜂蜜</text>
          <path d="M142 22 L172 52" stroke="#9e5a22" stroke-width="5" stroke-linecap="round"/>
          <ellipse cx="140" cy="20" rx="10" ry="7" fill="#c4742a" stroke="#7a4212" stroke-width="2"/>
          <circle cx="140" cy="34" r="4.5" fill="#ffd942"/>
        </svg>
        <div class="boonie-gift-caption">🍯 获得熊二赠礼：野生百花森林蜂蜜罐 × 1</div>
      `;
      shootAgainBtn?.classList.add('hidden');
      acceptBtn.textContent = '🍯 开心收下蜂蜜罐';
    } else {
      badgeEl.textContent = '🎅 光头强 · 圣诞限定版';
      titleEl.textContent = '光头强送你一把圣诞猎枪，并对着屏幕开了一枪！';
      speechEl.textContent = '「哈哈！俺是光头强，圣诞快乐！今天休战不砍树，送你俺亲手改装的红白金圣诞拐杖糖双管猎枪——瞧好喽，俺对着屏幕给你试射一枪，砰！！」';
      giftStage.innerHTML = `
        <svg class="boonie-gift-svg" viewBox="0 0 240 116" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="candyGun" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
              <rect width="14" height="14" fill="#fff7f2"/>
              <rect width="7" height="14" fill="#df1e34"/>
            </pattern>
          </defs>
          <!-- 圣诞红木枪托 -->
          <path d="M22 64 L78 54 L92 66 L76 76 L26 88 Q16 84 22 64 Z" fill="#9e2422" stroke="#5c1012" stroke-width="2.5"/>
          <rect x="20" y="64" width="8" height="24" rx="3" fill="#f7ca48"/>
          <!-- 金色机匣与扳机护圈 -->
          <rect x="76" y="48" width="46" height="22" rx="6" fill="#f4c242" stroke="#946210" stroke-width="2.5"/>
          <path d="M84 70 Q94 86 108 70" fill="none" stroke="#946210" stroke-width="3"/>
          <!-- 拐杖糖红白条纹双管枪管 -->
          <rect x="120" y="46" width="96" height="10" rx="4" fill="url(#candyGun)" stroke="#8c1424" stroke-width="2"/>
          <rect x="120" y="56" width="92" height="9" rx="4" fill="#2a3240" stroke="#11161f" stroke-width="2"/>
          <!-- 枪管圣诞冬青叶与小金铃 -->
          <ellipse cx="152" cy="44" rx="10" ry="5" transform="rotate(-22 152 44)" fill="#1d8f44"/>
          <ellipse cx="166" cy="44" rx="10" ry="5" transform="rotate(22 166 44)" fill="#1d8f44"/>
          <circle cx="159" cy="46" r="4" fill="#e61c34"/>
          <circle cx="159" cy="70" r="6" fill="#ffd84d" stroke="#a66c0a" stroke-width="1.8"/>
          <!-- 枪口火花 -->
          <polygon points="218,51 232,40 226,51 236,56 225,58 230,68 217,57" fill="#ffe066"/>
        </svg>
        <div class="boonie-gift-caption">🎄 获得光头强赠礼：圣诞拐杖糖涂装猎枪 × 1（屏幕已留下弹痕！）</div>
      `;
      shootAgainBtn?.classList.remove('hidden');
      acceptBtn.textContent = '🎄 收下圣诞猎枪';

      // 光头强对着屏幕霸气开一枪，留下高清玻璃弹痕！
      setTimeout(() => this._fireChristmasShotgun(), 240);
    }

    this.boonieModal.classList.remove('hidden');
  }

  /** 光头强圣诞猎枪对着屏幕射击：闪光 + 震屏 + 枪声玻璃裂响 + 屏幕高清 SVG 弹孔裂纹 */
  _fireChristmasShotgun() {
    this.audio.playShotgunCrack();

    if (this.shotgunFlash) {
      this.shotgunFlash.classList.remove('active');
      void this.shotgunFlash.offsetWidth;
      this.shotgunFlash.classList.add('active');
    }
    document.body.classList.remove('screen-shake');
    void document.body.offsetWidth;
    document.body.classList.add('screen-shake');
    setTimeout(() => document.body.classList.remove('screen-shake'), 380);

    if (!this.bulletLayer) return;
    // 将弹孔落在画面清晰可见区域（避开最边缘，优先左右上角或中央偏侧，不被弹窗完全挡住）
    const w = window.innerWidth;
    const h = window.innerHeight;
    const spots = [
      [w * 0.22, h * 0.26],
      [w * 0.78, h * 0.28],
      [w * 0.24, h * 0.68],
      [w * 0.76, h * 0.65],
      [w * 0.52, h * 0.20],
    ];
    const existing = this.bulletLayer.children.length;
    const [bx, by] = existing < spots.length
      ? [spots[existing][0] + (Math.random() - 0.5) * 46, spots[existing][1] + (Math.random() - 0.5) * 38]
      : [w * (0.16 + Math.random() * 0.68), h * (0.16 + Math.random() * 0.66)];

    // 程序化生成逼真的高清蛛网玻璃弹痕 SVG
    const rays = [];
    const rayCount = 15;
    for (let i = 0; i < rayCount; i++) {
      const a = (i / rayCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const len = 42 + Math.random() * 64;
      const midR = len * (0.42 + Math.random() * 0.2);
      const bend = (Math.random() - 0.5) * 0.22;
      const x1 = 110 + Math.cos(a) * 10;
      const y1 = 110 + Math.sin(a) * 10;
      const xm = 110 + Math.cos(a + bend) * midR;
      const ym = 110 + Math.sin(a + bend) * midR;
      const x2 = 110 + Math.cos(a + bend * 0.6) * len;
      const y2 = 110 + Math.sin(a + bend * 0.6) * len;
      rays.push(`<path d="M${x1.toFixed(1)} ${y1.toFixed(1)} L${xm.toFixed(1)} ${ym.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="rgba(235,246,255,0.88)" stroke-width="${(1.1 + Math.random() * 1.1).toFixed(1)}" fill="none" stroke-linecap="round"/>`);
      if (i % 2 === 0) {
        const na = a + (Math.PI * 2) / rayCount;
        const ringR = 24 + Math.random() * 24;
        const rx1 = 110 + Math.cos(a) * ringR;
        const ry1 = 110 + Math.sin(a) * ringR;
        const rx2 = 110 + Math.cos(na) * (ringR + (Math.random() - 0.5) * 8);
        const ry2 = 110 + Math.sin(na) * (ringR + (Math.random() - 0.5) * 8);
        rays.push(`<path d="M${rx1.toFixed(1)} ${ry1.toFixed(1)} L${rx2.toFixed(1)} ${ry2.toFixed(1)}" stroke="rgba(210,236,255,0.68)" stroke-width="1.1" fill="none"/>`);
      }
    }

    const holeEl = document.createElement('div');
    holeEl.className = 'bullet-hole-fx';
    holeEl.style.left = `${bx}px`;
    holeEl.style.top = `${by}px`;
    holeEl.innerHTML = `
      <svg viewBox="0 0 220 220" width="220" height="220" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="bhGlow_${Date.now()}" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="rgba(18,14,22,0.96)"/>
            <stop offset="28%" stop-color="rgba(48,38,44,0.82)"/>
            <stop offset="52%" stop-color="rgba(235,246,255,0.62)"/>
            <stop offset="100%" stop-color="rgba(200,232,255,0)"/>
          </radialGradient>
        </defs>
        <circle cx="110" cy="110" r="34" fill="url(#bhGlow_${Date.now()})"/>
        ${rays.join('')}
        <circle cx="110" cy="110" r="11.5" fill="rgba(10,8,14,0.94)" stroke="rgba(255,255,255,0.92)" stroke-width="2.2"/>
        <circle cx="110" cy="110" r="17" fill="none" stroke="rgba(224,242,255,0.75)" stroke-width="1.4" stroke-dasharray="6 4"/>
      </svg>
    `;
    this.bulletLayer.appendChild(holeEl);
    this.clearBulletsBtn?.classList.remove('hidden');
  }

  _initUI() {
    this.elSubtitle = document.getElementById('status-subtitle');
    this.elProgressWrap = document.getElementById('ignition-progress-wrap');
    this.elProgressBar = document.getElementById('ignition-progress-bar');
    this.elProgressSpark = document.getElementById('ignition-progress-spark');
    this.elNotesCount = document.getElementById('notes-count-label');

    document.getElementById('btn-replay').addEventListener('click', () => {
      this._startSequence(this.mode);
    });

    document.querySelectorAll('.mode-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = Number(btn.dataset.mode);
        document.querySelectorAll('.mode-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this._startSequence(m);
      });
    });

    const btnSnow = document.getElementById('btn-snow');
    btnSnow.addEventListener('click', () => {
      this.snowEnabled = !this.snowEnabled;
      this.weather.snowPoints.visible = this.snowEnabled;
      btnSnow.classList.toggle('active', this.snowEnabled);
    });

    const btnBloom = document.getElementById('btn-bloom');
    btnBloom.addEventListener('click', () => {
      this.bloomEnabled = !this.bloomEnabled;
      this.bloomPass.strength = this.bloomEnabled ? 0.34 : 0.0;
      btnBloom.classList.toggle('active', this.bloomEnabled);
    });

    const btnAudio = document.getElementById('btn-audio');
    const btnAudioIcon = document.getElementById('btn-audio-icon');
    const btnAudioLabel = document.getElementById('btn-audio-label');
    const btnNextTrack = document.getElementById('btn-next-track');
    const btnTrackLabel = document.getElementById('btn-track-label');

    const shortTrackName = (track) => {
      if (!track || !track.title) return '切歌';
      const zh = track.title.split('·')[0].trim();
      return zh || '切歌';
    };

    const syncMusicUI = (track, playing) => {
      btnAudio.classList.toggle('active', playing);
      if (btnAudioIcon) btnAudioIcon.textContent = playing ? '♫' : '🔇';
      if (btnAudioLabel) btnAudioLabel.textContent = playing ? '音乐开' : '音乐关';
      if (btnAudio) {
        btnAudio.title = playing && track ? `正在播放：${track.title}（点击关闭）` : '开启圣诞背景音乐';
      }
      if (btnNextTrack) {
        btnNextTrack.classList.toggle('active', playing);
        btnNextTrack.title = track ? `当前歌曲：${track.title}（点击切换下一首）` : '切换下一首圣诞歌曲';
      }
      if (btnTrackLabel) {
        btnTrackLabel.textContent = playing && track ? `切歌 · ${shortTrackName(track)}` : '切歌';
      }
    };

    this.audio.onTrackChange = syncMusicUI;

    const handleToggleMusic = async () => {
      const on = await this.audio.toggle();
      syncMusicUI(this.audio.getCurrentTrack(), on);
      if (on) {
        this._showToast(`♫ 正在播放：${this.audio.getCurrentTrack().title}`);
      } else {
        this._showToast('🔇 已关闭背景音乐');
      }
    };

    btnAudio.addEventListener('click', handleToggleMusic);
    if (btnNextTrack) {
      btnNextTrack.addEventListener('click', async () => {
        const track = await this.audio.nextTrack();
        syncMusicUI(track, this.audio.enabled);
        this._showToast(`♫ 切换歌曲：${track.title}`);
      });
    }

    // 尝试首次打开自动播放；若被浏览器策略拦截，则在用户首次任意点击/触摸页面时自动唤醒圣诞音乐
    this.audio.start(true).then((started) => {
      if (started) {
        syncMusicUI(this.audio.getCurrentTrack(), true);
        return;
      }
      const unlockOnce = async (e) => {
        // 如果用户一上来点的就是音乐控制按钮，则不自动开启
        if (e.target && (e.target.closest('#btn-audio') || e.target.closest('#btn-next-track'))) {
          cleanup();
          return;
        }
        const ok = await this.audio.start(true);
        if (ok) {
          syncMusicUI(this.audio.getCurrentTrack(), true);
          cleanup();
        }
      };
      const cleanup = () => {
        window.removeEventListener('pointerdown', unlockOnce);
        window.removeEventListener('keydown', unlockOnce);
      };
      window.addEventListener('pointerdown', unlockOnce, { passive: true });
      window.addEventListener('keydown', unlockOnce, { passive: true });
    });

    const dock = document.getElementById('control-dock');
    const restoreBtn = document.getElementById('btn-restore-ui');
    const hideBtn = document.getElementById('btn-hide-ui');
    const collapseDock = (e) => {
      if (e) e.stopPropagation();
      dock?.classList.add('hidden');
      restoreBtn?.classList.remove('hidden');
      this.fireworkPanel?.classList.add('hidden');
    };
    const expandDock = (e) => {
      if (e) e.stopPropagation();
      dock?.classList.remove('hidden');
      restoreBtn?.classList.add('hidden');
    };
    hideBtn?.addEventListener('click', collapseDock);
    restoreBtn?.addEventListener('click', expandDock);
  }

  /**
   * 初始化小纸条阅读与编写弹窗事件
   */
  _initNotesModals() {
    this.readModal = document.getElementById('modal-read-note');
    this.writeModal = document.getElementById('modal-write-note');
    this.readCardEl = document.getElementById('read-stationery-card');
    this.writeForm = document.getElementById('write-note-form');
    this.authorInput = document.getElementById('input-note-author');
    this.contentInput = document.getElementById('input-note-content');
    this.charCounter = document.getElementById('note-char-counter');
    this.challengeQuestionEl = document.getElementById('challenge-question');
    this.challengeAnswerInput = document.getElementById('input-challenge-answer');
    this.honeypotInput = document.getElementById('note-website');
    this.writeErrorEl = document.getElementById('write-error-msg');
    this.submitNoteBtn = document.getElementById('btn-submit-note');

    document.getElementById('btn-write-note').addEventListener('click', () => {
      this._openWriteModal();
    });

    document.getElementById('btn-browse-notes').addEventListener('click', () => {
      if (this.wishNotes.notes.length === 0) {
        this._openWriteModal();
      } else {
        this._openReadModal(0);
      }
    });

    document.getElementById('btn-close-read').addEventListener('click', () => this._closeModals());
    document.getElementById('btn-close-write').addEventListener('click', () => this._closeModals());
    document.getElementById('btn-cancel-write').addEventListener('click', () => this._closeModals());

    [this.readModal, this.writeModal].forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) this._closeModals();
      });
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this._closeModals();
    });

    this.searchForm = document.getElementById('note-search-form');
    this.searchInput = document.getElementById('input-search-author');
    this.searchBtn = document.getElementById('btn-search-author');
    this.searchResetBtn = document.getElementById('btn-search-reset');
    this.searchStatusEl = document.getElementById('search-status-msg');

    document.getElementById('btn-prev-note').addEventListener('click', () => {
      const list = this._getActiveReadList();
      if (list.length === 0) return;
      this.activeReadIndex = (this.activeReadIndex - 1 + list.length) % list.length;
      this._renderReadNote();
    });

    document.getElementById('btn-next-note').addEventListener('click', () => {
      const list = this._getActiveReadList();
      if (list.length === 0) return;
      this.activeReadIndex = (this.activeReadIndex + 1) % list.length;
      this._renderReadNote();
    });

    if (this.searchForm) {
      this.searchForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        await this._handleSearchNotes();
      });
    }

    if (this.searchResetBtn) {
      this.searchResetBtn.addEventListener('click', () => {
        this._clearSearchFilter();
        this.activeReadIndex = 0;
        this._renderReadNote();
      });
    }

    document.getElementById('btn-read-to-write').addEventListener('click', () => {
      this._openWriteModal();
    });

    // 悬挂方式选择器（小纸条 vs 许愿袜）
    document.querySelectorAll('#kind-picker .theme-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#kind-picker .theme-chip').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.selectedKind = btn.dataset.kind === 'sock' ? 'sock' : 'note';
      });
    });

    // 小纸条 / 许愿袜照片上传
    const notePhotoInput = document.getElementById('input-note-photo-file');
    const notePhotoBtn = document.getElementById('btn-pick-note-photo');
    const notePhotoStatus = document.getElementById('note-photo-status');
    const notePhotoClear = document.getElementById('btn-clear-note-photo');
    const notePhotoWrap = document.getElementById('note-photo-preview-wrap');
    const notePhotoImg = document.getElementById('note-photo-preview');

    this._resetNotePhotoUI = () => {
      this.uploadedNotePhotoUrl = '';
      if (notePhotoInput) notePhotoInput.value = '';
      if (notePhotoStatus) notePhotoStatus.textContent = '支持 JPG / PNG / WebP / GIF';
      if (notePhotoClear) notePhotoClear.classList.add('hidden');
      if (notePhotoWrap) notePhotoWrap.classList.add('hidden');
      if (notePhotoImg) notePhotoImg.removeAttribute('src');
    };

    if (notePhotoBtn && notePhotoInput) {
      notePhotoBtn.addEventListener('click', () => notePhotoInput.click());
      notePhotoInput.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        notePhotoInput.value = '';
        if (!file) return;
        notePhotoBtn.disabled = true;
        if (notePhotoStatus) notePhotoStatus.textContent = '正在上传照片到圣诞树目录...';
        try {
          const res = await this.notesApi.uploadMedia(file, 'notes');
          this.uploadedNotePhotoUrl = res.url;
          if (notePhotoImg) notePhotoImg.src = res.url;
          if (notePhotoWrap) notePhotoWrap.classList.remove('hidden');
          if (notePhotoClear) notePhotoClear.classList.remove('hidden');
          if (notePhotoStatus) notePhotoStatus.textContent = '照片已上传成功 ✓';
        } catch (err) {
          this.writeErrorEl.textContent = err.message || '照片上传失败';
          if (notePhotoStatus) notePhotoStatus.textContent = '上传失败，请重试';
        } finally {
          notePhotoBtn.disabled = false;
        }
      });
    }
    if (notePhotoClear) {
      notePhotoClear.addEventListener('click', () => this._resetNotePhotoUI());
    }

    // 配色与贴纸选择器
    document.querySelectorAll('#theme-picker .theme-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#theme-picker .theme-chip').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.selectedTheme = btn.dataset.theme;
      });
    });

    document.querySelectorAll('#sticker-picker .sticker-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#sticker-picker .sticker-chip').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.selectedSticker = btn.dataset.sticker;
      });
    });

    this.contentInput.addEventListener('input', () => {
      this.charCounter.textContent = `${this.contentInput.value.length} / 200`;
    });

    document.getElementById('btn-refresh-challenge').addEventListener('click', () => {
      this._refreshChallenge();
    });

    this.writeForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await this._handleSubmitNote();
    });
  }

  async _loadInitialNotes() {
    try {
      const list = await this.notesApi.fetchNotes(false);
      this.wishNotes.setNotes(list);
      this._updateNotesCountBadge();
    } catch (err) {
      this._showToast(err.message || '加载小纸条失败');
    }
  }

  _updateNotesCountBadge() {
    if (this.elNotesCount) {
      this.elNotesCount.textContent = `心愿 (${this.wishNotes.notes.length})`;
    }
  }

  _closeModals() {
    this.readModal.classList.add('hidden');
    this.writeModal.classList.add('hidden');
    if (this.santaMenuModal) this.santaMenuModal.classList.add('hidden');
    if (this.santaLetterModal) this.santaLetterModal.classList.add('hidden');
    if (this.santaConfigModal) this.santaConfigModal.classList.add('hidden');
    if (this.memoryAlbum) this.memoryAlbum.close();
    if (this.photoLightbox) this.photoLightbox.classList.add('hidden');
    if (this.fireworkPanel) this.fireworkPanel.classList.add('hidden');
    if (this.boonieModal) this.boonieModal.classList.add('hidden');
    if (this.groundFrameModal) this.groundFrameModal.classList.add('hidden');
  }

  /** 初始化雪地掉落大相框弹窗（上传照片并立即在 3D 雪地大相框中默认展示） */
  _initGroundFrameModal() {
    this.groundFrameModal = document.getElementById('modal-ground-frame');
    const previewImg = document.getElementById('ground-frame-preview-img');
    const emptyEl = document.getElementById('ground-frame-empty');
    const captionInput = document.getElementById('input-ground-frame-caption');
    const fileInput = document.getElementById('input-ground-frame-file');
    const statusEl = document.getElementById('ground-frame-status');

    this._renderGroundFrameModal = () => {
      const url = this.groundFrame?.photoUrl || '';
      const cap = this.groundFrame?.caption || '';
      if (captionInput) captionInput.value = cap;
      if (url && previewImg && emptyEl) {
        previewImg.src = url;
        previewImg.classList.remove('hidden');
        emptyEl.classList.add('hidden');
      } else if (previewImg && emptyEl) {
        previewImg.src = '';
        previewImg.classList.add('hidden');
        emptyEl.classList.remove('hidden');
      }
    };

    document.getElementById('btn-ground-frame')?.addEventListener('click', () => this._openGroundFrameModal());
    document.getElementById('btn-close-ground-frame')?.addEventListener('click', () => this._closeModals());
    this.groundFrameModal?.addEventListener('click', (e) => {
      if (e.target === this.groundFrameModal) this._closeModals();
    });
    previewImg?.addEventListener('click', () => {
      if (this.groundFrame?.photoUrl) this._openPhotoLightbox?.(this.groundFrame.photoUrl);
    });

    document.getElementById('btn-gf-upload')?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      fileInput.value = '';
      if (!file) return;
      if (statusEl) statusEl.textContent = '正在上传并装入雪地大相框...';
      try {
        const up = await this.notesApi.uploadMedia(file, 'frame');
        const cap = captionInput ? captionInput.value.trim() : (this.groundFrame?.caption || '');
        const saved = await this.notesApi.saveGroundFrame({ photoUrl: up.url, caption: cap });
        this.groundFrame = saved;
        this.village?.setGroundFramePhoto?.(saved.photoUrl, saved.caption);
        this._renderGroundFrameModal();
        if (statusEl) statusEl.textContent = '✦ 已上传并默认展示在雪地大相框中！';
        this._showToast('🖼️ 照片已装入雪地大相框，大家进来就能一眼看到 ✦');
      } catch (err) {
        if (statusEl) statusEl.textContent = err?.message || '上传失败，请重试';
      }
    });

    document.getElementById('btn-gf-save-caption')?.addEventListener('click', async () => {
      const cap = captionInput ? captionInput.value.trim() : '';
      if (statusEl) statusEl.textContent = '正在保存配文...';
      try {
        const saved = await this.notesApi.saveGroundFrame({
          photoUrl: this.groundFrame?.photoUrl || '',
          caption: cap,
        });
        this.groundFrame = saved;
        this.village?.setGroundFramePhoto?.(saved.photoUrl, saved.caption);
        if (statusEl) statusEl.textContent = '✦ 配文已更新到雪地大相框！';
      } catch (err) {
        if (statusEl) statusEl.textContent = err?.message || '保存失败';
      }
    });

    document.getElementById('btn-gf-clear')?.addEventListener('click', async () => {
      if (statusEl) statusEl.textContent = '正在还原默认相框...';
      try {
        const saved = await this.notesApi.saveGroundFrame({ photoUrl: '', caption: '' });
        this.groundFrame = saved;
        this.village?.setGroundFramePhoto?.('', '');
        this._renderGroundFrameModal();
        if (statusEl) statusEl.textContent = '已恢复默认展示画面';
      } catch (err) {
        if (statusEl) statusEl.textContent = err?.message || '操作失败';
      }
    });
  }

  _openGroundFrameModal() {
    this._closeModals();
    const statusEl = document.getElementById('ground-frame-status');
    if (statusEl) statusEl.textContent = '';
    this._renderGroundFrameModal?.();
    this.groundFrameModal?.classList.remove('hidden');
  }

  async _loadGroundFrame() {
    try {
      const frame = await this.notesApi.fetchGroundFrame();
      this.groundFrame = frame || { photoUrl: '', caption: '' };
      this.village?.setGroundFramePhoto?.(this.groundFrame.photoUrl, this.groundFrame.caption);
    } catch (_) {}
  }

  /** 初始化圣诞老人来信、雪地浪漫信封、长椅纪念相册与照片灯箱 */
  _initSantaLetterModals() {
    this.santaMenuModal = document.getElementById('modal-santa-menu');
    this.santaLetterModal = document.getElementById('modal-santa-letter');
    this.santaConfigModal = document.getElementById('modal-santa-config');
    this.photoLightbox = document.getElementById('modal-photo-lightbox');
    this.photoLightboxImg = document.getElementById('photo-lightbox-img');

    const openLightbox = (src) => {
      if (!src || !this.photoLightbox || !this.photoLightboxImg) return;
      this.photoLightboxImg.src = src;
      this.photoLightbox.classList.remove('hidden');
    };
    this._openPhotoLightbox = openLightbox;

    if (this.photoLightbox) {
      this.photoLightbox.addEventListener('click', () => this.photoLightbox.classList.add('hidden'));
    }

    // 长椅涂鸦电子纪念相册控制器
    this.memoryAlbum = new MemoryAlbumController({
      notesApi: this.notesApi,
      openLightbox,
      showToast: (msg) => this._showToast(msg),
    });

    // 底部控制栏快捷按钮
    document.getElementById('btn-santa-letter')?.addEventListener('click', () => this._openSantaMenu());
    document.getElementById('btn-sleigh-letter')?.addEventListener('click', () => this._openLetterModal('sleigh'));
    document.getElementById('btn-open-album')?.addEventListener('click', () => {
      this._closeModals();
      this.memoryAlbum?.open('book');
    });
    this._initFireworkControlPanel();
    this._initBoonieDialogModal();

    document.getElementById('btn-close-santa-menu')?.addEventListener('click', () => this._closeModals());
    document.getElementById('btn-close-santa-letter')?.addEventListener('click', () => this._closeModals());
    document.getElementById('btn-close-santa-config')?.addEventListener('click', () => this._closeModals());
    document.getElementById('btn-cancel-santa-config')?.addEventListener('click', () => this._closeModals());

    [this.santaMenuModal, this.santaLetterModal, this.santaConfigModal].forEach((m) => {
      m?.addEventListener('click', (e) => {
        if (e.target === m) this._closeModals();
      });
    });

    document.getElementById('btn-menu-open-letter')?.addEventListener('click', () => this._openLetterModal('santa'));
    document.getElementById('btn-menu-config-letter')?.addEventListener('click', () => this._openLetterConfigModal('santa'));
    document.getElementById('btn-letter-to-config')?.addEventListener('click', () => this._openLetterConfigModal(this.activeLetterScope));

    // 上传信件照片（根据当前 scope 自动写入 /uploads/santa 或 /uploads/sleigh）
    const photoInput = document.getElementById('input-santa-photo-file');
    const photoBtn = document.getElementById('btn-pick-santa-photo');
    const photoStatus = document.getElementById('santa-photo-status');
    photoBtn?.addEventListener('click', () => photoInput?.click());
    photoInput?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      photoInput.value = '';
      if (!files.length) return;
      photoBtn.disabled = true;
      photoStatus.textContent = '正在上传照片...';
      try {
        for (const f of files) {
          if (this.santaDraftPhotos.length >= 12) break;
          const up = await this.notesApi.uploadMedia(f, this.activeLetterScope);
          this.santaDraftPhotos.push({ url: up.url, caption: '' });
        }
        this._renderSantaConfigMedia();
        photoStatus.textContent = `已添加 ${this.santaDraftPhotos.length} 张照片 ✓`;
      } catch (err) {
        document.getElementById('santa-config-err').textContent = err.message || '照片上传失败';
        photoStatus.textContent = '上传失败';
      } finally {
        photoBtn.disabled = false;
      }
    });

    // 上传信件视频
    const videoInput = document.getElementById('input-santa-video-file');
    const videoBtn = document.getElementById('btn-pick-santa-video');
    const videoStatus = document.getElementById('santa-video-status');
    videoBtn?.addEventListener('click', () => videoInput?.click());
    videoInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      videoInput.value = '';
      if (!file) return;
      if (this.santaDraftVideos.length >= 4) {
        document.getElementById('santa-config-err').textContent = '最多支持上传 4 个祝福视频哦';
        return;
      }
      videoBtn.disabled = true;
      videoStatus.textContent = '正在上传视频到圣诞树目录...';
      try {
        const up = await this.notesApi.uploadMedia(file, this.activeLetterScope);
        this.santaDraftVideos.push({ url: up.url, caption: '' });
        this._renderSantaConfigMedia();
        videoStatus.textContent = `已添加 ${this.santaDraftVideos.length} 个视频 ✓`;
      } catch (err) {
        document.getElementById('santa-config-err').textContent = err.message || '视频上传失败';
        videoStatus.textContent = '上传失败';
      } finally {
        videoBtn.disabled = false;
      }
    });

    // 保存信件配置（屋顶圣诞老人信 / 雪橇旁浪漫信封共用）
    document.getElementById('santa-config-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('santa-config-err');
      const saveBtn = document.getElementById('btn-save-santa-config');
      errEl.textContent = '';
      saveBtn.disabled = true;
      saveBtn.textContent = '保存中...';
      try {
        const payload = {
          title: document.getElementById('input-santa-title').value.trim(),
          greeting: document.getElementById('input-santa-greeting').value.trim(),
          body: document.getElementById('input-santa-body').value.trim(),
          signature: document.getElementById('input-santa-signature').value.trim(),
          photos: this.santaDraftPhotos,
          videos: this.santaDraftVideos,
        };
        if (this.activeLetterScope === 'sleigh') {
          this.sleighLetter = await this.notesApi.saveSleighLetter(payload);
          this._showToast('💌 雪橇旁的浪漫信封已保存成功！');
        } else {
          this.santaLetter = await this.notesApi.saveSantaLetter(payload);
          this._showToast('🎅 圣诞老人的信已保存成功！');
        }
        this._openLetterModal(this.activeLetterScope);
      } catch (err) {
        errEl.textContent = err.message || '保存失败，请重试';
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = '保存并预览信件 💌';
      }
    });
  }

  async _loadSantaLetter() {
    try {
      const [santaL, sleighL] = await Promise.all([
        this.notesApi.fetchSantaLetter(),
        this.notesApi.fetchSleighLetter(),
      ]);
      this.santaLetter = santaL;
      this.sleighLetter = sleighL;
    } catch (_) {}
  }

  _openSantaMenu() {
    this._closeModals();
    this.santaMenuModal?.classList.remove('hidden');
  }

  async _openLetterModal(scope = 'santa') {
    this._closeModals();
    this.activeLetterScope = scope === 'sleigh' ? 'sleigh' : 'santa';
    const isSleigh = this.activeLetterScope === 'sleigh';
    if (isSleigh && !this.sleighLetter) this.sleighLetter = await this.notesApi.fetchSleighLetter();
    if (!isSleigh && !this.santaLetter) this.santaLetter = await this.notesApi.fetchSantaLetter();

    const l = (isSleigh ? this.sleighLetter : this.santaLetter) || {};
    const sealEl = this.santaLetterModal?.querySelector('.letter-seal');
    const ribbonEl = this.santaLetterModal?.querySelector('.letter-ribbon');
    if (sealEl) sealEl.textContent = isSleigh ? '💌' : '🎅';
    if (ribbonEl) {
      ribbonEl.textContent = isSleigh
        ? '✦ WINTER ROMANCE · 雪橇旁遗落的浪漫信封 ✦'
        : '✦ NORTH POLE EXPRESS · 圣诞专递 ✦';
    }
    document.getElementById('santa-letter-title').textContent = l.title || (isSleigh ? '雪橇旁遗落的浪漫信封' : '来自圣诞老人的冬夜来信');
    document.getElementById('santa-letter-greeting').textContent = l.greeting || '亲爱的你：';
    document.getElementById('santa-letter-body').textContent = l.body || '';
    document.getElementById('santa-letter-signature').textContent = l.signature || (isSleigh ? '思念你的人 💌' : '圣诞老人 🎅');
    document.getElementById('btn-letter-to-config').textContent = isSleigh
      ? '✎ 自定义雪地信封的文字、照片与视频'
      : '✎ 配置圣诞老人来信与照片/视频';

    const photosWrap = document.getElementById('santa-letter-photos-wrap');
    const photosBox = document.getElementById('santa-letter-photos');
    photosBox.textContent = '';
    const photos = Array.isArray(l.photos) ? l.photos : [];
    if (photos.length > 0) {
      photosWrap.classList.remove('hidden');
      photos.forEach((p) => {
        const img = document.createElement('img');
        img.src = p.url;
        img.alt = p.caption || '浪漫记忆照片';
        img.addEventListener('click', () => this._openPhotoLightbox(p.url));
        photosBox.appendChild(img);
      });
    } else {
      photosWrap.classList.add('hidden');
    }

    const videosWrap = document.getElementById('santa-letter-videos-wrap');
    const videosBox = document.getElementById('santa-letter-videos');
    videosBox.textContent = '';
    const videos = Array.isArray(l.videos) ? l.videos : [];
    if (videos.length > 0) {
      videosWrap.classList.remove('hidden');
      videos.forEach((v) => {
        const vid = document.createElement('video');
        vid.src = v.url;
        vid.controls = true;
        vid.playsInline = true;
        vid.preload = 'metadata';
        videosBox.appendChild(vid);
      });
    } else {
      videosWrap.classList.add('hidden');
    }

    this.santaLetterModal?.classList.remove('hidden');
  }

  async _openLetterConfigModal(scope = 'santa') {
    this._closeModals();
    this.activeLetterScope = scope === 'sleigh' ? 'sleigh' : 'santa';
    const isSleigh = this.activeLetterScope === 'sleigh';
    if (isSleigh && !this.sleighLetter) this.sleighLetter = await this.notesApi.fetchSleighLetter();
    if (!isSleigh && !this.santaLetter) this.santaLetter = await this.notesApi.fetchSantaLetter();
    const l = (isSleigh ? this.sleighLetter : this.santaLetter) || {};

    document.getElementById('santa-config-title').textContent = isSleigh ? '💌 自定义雪地浪漫信封' : '🎅 配置圣诞老人的信';
    document.getElementById('input-santa-title').value = l.title || '';
    document.getElementById('input-santa-greeting').value = l.greeting || '';
    document.getElementById('input-santa-body').value = l.body || '';
    document.getElementById('input-santa-signature').value = l.signature || '';
    document.getElementById('santa-config-err').textContent = '';
    this.santaDraftPhotos = Array.isArray(l.photos) ? l.photos.map((x) => ({ ...x })) : [];
    this.santaDraftVideos = Array.isArray(l.videos) ? l.videos.map((x) => ({ ...x })) : [];
    this._renderSantaConfigMedia();
    this.santaConfigModal?.classList.remove('hidden');
  }

  _renderSantaConfigMedia() {
    const pBox = document.getElementById('santa-config-photos');
    const vBox = document.getElementById('santa-config-videos');
    pBox.textContent = '';
    vBox.textContent = '';
    this.santaDraftPhotos.forEach((p, idx) => {
      const wrap = document.createElement('div');
      wrap.className = 'santa-thumb-item';
      const img = document.createElement('img');
      img.src = p.url;
      img.alt = '照片';
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'santa-thumb-del';
      del.textContent = '×';
      del.addEventListener('click', () => {
        this.santaDraftPhotos.splice(idx, 1);
        this._renderSantaConfigMedia();
      });
      wrap.append(img, del);
      pBox.appendChild(wrap);
    });
    this.santaDraftVideos.forEach((v, idx) => {
      const wrap = document.createElement('div');
      wrap.className = 'santa-thumb-item';
      const vid = document.createElement('video');
      vid.src = v.url;
      vid.muted = true;
      vid.preload = 'metadata';
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'santa-thumb-del';
      del.textContent = '×';
      del.addEventListener('click', () => {
        this.santaDraftVideos.splice(idx, 1);
        this._renderSantaConfigMedia();
      });
      wrap.append(vid, del);
      vBox.appendChild(wrap);
    });
  }

  _getActiveReadList() {
    return Array.isArray(this.searchResults) ? this.searchResults : this.wishNotes.notes;
  }

  _clearSearchFilter() {
    this.searchResults = null;
    this.searchQuery = '';
    if (this.searchInput) this.searchInput.value = '';
    if (this.searchResetBtn) this.searchResetBtn.classList.add('hidden');
    if (this.searchStatusEl) {
      this.searchStatusEl.classList.remove('error');
      this.searchStatusEl.textContent = '';
    }
  }

  _startSearchCooldownTicker() {
    if (this.searchCountdownTimer) clearInterval(this.searchCountdownTimer);
    const updateBtn = () => {
      const remain = this.notesApi.getSearchCooldownRemainingSec();
      if (!this.searchBtn) return;
      if (remain > 0) {
        this.searchBtn.disabled = true;
        this.searchBtn.textContent = `${remain}s`;
      } else {
        this.searchBtn.disabled = false;
        this.searchBtn.textContent = '🔍 搜索';
        clearInterval(this.searchCountdownTimer);
        this.searchCountdownTimer = null;
      }
    };
    updateBtn();
    this.searchCountdownTimer = setInterval(updateBtn, 1000);
  }

  async _handleSearchNotes() {
    const keyword = this.searchInput ? this.searchInput.value.trim() : '';
    if (!keyword) {
      this.searchStatusEl.classList.add('error');
      this.searchStatusEl.textContent = '请先输入姓名关键词再搜索哦';
      return;
    }

    const remain = this.notesApi.getSearchCooldownRemainingSec();
    if (remain > 0) {
      this.searchStatusEl.classList.add('error');
      this.searchStatusEl.textContent = `每 30 秒可按姓名搜索一次，请 ${remain} 秒后再试`;
      this._startSearchCooldownTicker();
      return;
    }

    this.searchBtn.disabled = true;
    this.searchBtn.textContent = '搜索中...';
    this.searchStatusEl.classList.remove('error');
    this.searchStatusEl.textContent = '';

    try {
      const { notes, query } = await this.notesApi.searchNotesByAuthor(keyword);
      this.searchResults = notes;
      this.searchQuery = query;
      this.activeReadIndex = 0;
      if (this.searchResetBtn) this.searchResetBtn.classList.remove('hidden');

      if (notes.length > 0) {
        this.searchStatusEl.textContent = `找到 ${notes.length} 张署名包含「${query}」的小纸条`;
      } else {
        this.searchStatusEl.textContent = `暂时没找到署名包含「${query}」的小纸条`;
      }
      this._renderReadNote();
    } catch (err) {
      this.searchStatusEl.classList.add('error');
      this.searchStatusEl.textContent = err.message || '搜索失败，请稍后再试';
    } finally {
      this._startSearchCooldownTicker();
    }
  }

  _openReadModal(index) {
    this._closeModals();
    this._clearSearchFilter();
    this.activeReadIndex = Math.max(0, Math.min(index, this.wishNotes.notes.length - 1));
    this._renderReadNote();
    this._startSearchCooldownTicker();
    this.readModal.classList.remove('hidden');
  }

  _renderReadNote() {
    const list = this._getActiveReadList();
    if (list.length === 0) {
      this.readCardEl.className = 'stationery-card theme-cream';
      document.getElementById('read-note-sticker').textContent = '🔍';
      document.getElementById('read-note-content').textContent = this.searchQuery
        ? `没有找到署名包含「${this.searchQuery}」的小纸条，点击上方“全部”可返回浏览全部祝福，或点击下方自己写一张哦！`
        : '圣诞树上还没有小纸条，快来写第一张吧！';
      document.getElementById('read-note-author').textContent = '— 圣诞树小提示';
      document.getElementById('read-note-time').textContent = '';
      document.getElementById('read-note-index').textContent = '0 / 0';
      return;
    }

    const note = list[this.activeReadIndex];
    const theme = ['pink', 'cream', 'sky', 'red'].includes(note.theme) ? note.theme : 'cream';
    const isSock = note.kind === 'sock' || (!note.kind && (note.id === 'seed-2' || note.id === 'seed-4'));
    const sticker = isSock ? '🧦' : (NOTE_STICKERS[note.sticker] || NOTE_STICKERS.star).emoji;

    this.readCardEl.className = `stationery-card theme-${theme}`;
    document.getElementById('read-note-sticker').textContent = sticker;
    document.getElementById('read-note-title').textContent = isSock ? '圣诞许愿袜' : '圣诞许愿小纸条';
    document.getElementById('read-note-content').textContent = note.content;
    document.getElementById('read-note-author').textContent = `— ${note.author || '匿名星愿'}`;
    document.getElementById('read-note-index').textContent = `${this.activeReadIndex + 1} / ${list.length}`;

    const photoWrap = document.getElementById('read-note-photo-wrap');
    const photoEl = document.getElementById('read-note-photo');
    if (photoWrap && photoEl) {
      if (note.photoUrl) {
        photoEl.src = note.photoUrl;
        photoEl.onclick = () => this._openPhotoLightbox?.(note.photoUrl);
        photoWrap.classList.remove('hidden');
      } else {
        photoEl.removeAttribute('src');
        photoWrap.classList.add('hidden');
      }
    }

    const timeEl = document.getElementById('read-note-time');
    try {
      const d = new Date(note.createdAt);
      if (!Number.isNaN(d.getTime())) {
        const pad = (n) => String(n).padStart(2, '0');
        timeEl.textContent = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      } else {
        timeEl.textContent = '';
      }
    } catch {
      timeEl.textContent = '';
    }
  }

  async _openWriteModal() {
    this._closeModals();
    this.writeErrorEl.textContent = '';
    this.challengeAnswerInput.value = '';
    this.writeModal.classList.remove('hidden');

    const remain = this.notesApi.getCooldownRemainingSec();
    if (remain > 0) {
      this.writeErrorEl.textContent = `温馨提示：还需等待 ${remain} 秒才能再挂下一张小纸条哦`;
    }
    await this._refreshChallenge();
  }

  async _refreshChallenge() {
    this.challengeQuestionEl.textContent = '加载中...';
    this.challengeAnswerInput.value = '';
    try {
      this.currentChallenge = await this.notesApi.fetchChallenge();
      this.challengeQuestionEl.textContent = this.currentChallenge.question;
    } catch (err) {
      this.currentChallenge = null;
      this.challengeQuestionEl.textContent = '请稍后再试';
      this.writeErrorEl.textContent = err.message || '获取验证题失败';
    }
  }

  async _handleSubmitNote() {
    this.writeErrorEl.textContent = '';
    const content = this.contentInput.value.trim();
    const author = this.authorInput.value.trim();
    const answer = this.challengeAnswerInput.value.trim();

    if (content.length < 2) {
      this.writeErrorEl.textContent = '小纸条内容至少写 2 个字哦';
      return;
    }
    if (!this.currentChallenge) {
      this.writeErrorEl.textContent = '请先点击右侧按钮刷新验证题';
      return;
    }
    if (!answer) {
      this.writeErrorEl.textContent = '请先填写防刷算术小验证的答案';
      return;
    }

    this.submitNoteBtn.disabled = true;
    this.submitNoteBtn.textContent = '正在挂上圣诞树...';

    try {
      const created = await this.notesApi.createNote({
        author,
        content,
        theme: this.selectedTheme,
        sticker: this.selectedSticker,
        kind: this.selectedKind,
        photoUrl: this.uploadedNotePhotoUrl,
        challengeToken: this.currentChallenge.token,
        challengeAnswer: answer,
        honeypot: this.honeypotInput ? this.honeypotInput.value : '',
      });

      const mountPos = this.wishNotes.prependNote(created);
      this._updateNotesCountBadge();

      // 重置表单并关闭弹窗
      this.contentInput.value = '';
      this.charCounter.textContent = '0 / 200';
      this.challengeAnswerInput.value = '';
      this.currentChallenge = null;
      this._resetNotePhotoUI?.();
      this._closeModals();

      // 在新挂上的小纸条/许愿袜处绽放粉金庆祝星光
      for (let i = 0; i < 42; i++) {
        this._spawnTrailParticle(mountPos, 1.15, true, true);
      }
      this.audio.playClimaxChord();
      this._showToast(
        this.selectedKind === 'sock'
          ? '🧦 你的圣诞许愿袜已经成功挂到枝头啦！点击即可查看 ✦'
          : '✉ 你的小纸条已经成功挂到圣诞树上啦！点击即可查看 ✦'
      );
    } catch (err) {
      this.writeErrorEl.textContent = err.message || '提交失败，请稍后重试';
      // 若凭证失效/被消费/答错，自动刷新一道新验证题方便重新提交
      if (err.message && (err.message.includes('凭证') || err.message.includes('过期') || err.message.includes('答案'))) {
        this._refreshChallenge();
      }
    } finally {
      this.submitNoteBtn.disabled = false;
      this.submitNoteBtn.textContent = '挂上圣诞树 ✦';
    }
  }

  _startSequence(modeIdx) {
    this.mode = modeIdx;
    this.sequenceTime = 0;
    this.climaxTriggered = false;

    const cfg = IGNITION_MODES[modeIdx];
    this.sharedUniforms.uMode.value = modeIdx;
    this.sharedUniforms.uOrigin.value.copy(cfg.origin);
    this.sharedUniforms.uProgress.value = -0.15;
    this.sharedUniforms.uClimaxFlash.value = 0.0;
    this.sharedUniforms.uGlobalWarmth.value = 0.0;

    this.tree.starMat.emissiveIntensity = 0.06;
    this.tree.haloRingMat.opacity = 0.0;
    this.tree.topperFlareMat.uniforms.uIntensity.value = 0.02;
    this.tree.shockwaveMat.opacity = 0.0;

    this.originRing.position.copy(cfg.origin);
    this.originRingMat.opacity = 0.0;

    this.audio.resetSequence();

    if (this.elSubtitle) this.elSubtitle.textContent = cfg.startText;
    if (this.elProgressWrap) this.elProgressWrap.classList.remove('done');
    if (this.elProgressBar) this.elProgressBar.style.width = '0%';
    if (this.elProgressSpark) this.elProgressSpark.style.left = '0%';
  }

  _updateIgnitionSequence(dt, elapsed) {
    this.sequenceTime += dt;
    const t = this.sequenceTime;
    const cfg = IGNITION_MODES[this.mode];

    const wakeStart = 0.2;
    const travelStart = 1.05;
    const travelDuration = 7.8;
    const travelEnd = travelStart + travelDuration;

    if (t < travelStart) {
      const wakeNorm = THREE.MathUtils.clamp((t - wakeStart) / (travelStart - wakeStart), 0, 1);
      const pulse = 0.8 + 0.2 * Math.sin(t * 10.0);
      this.wispGroup.visible = wakeNorm > 0.01;
      this.wispGroup.position.copy(cfg.origin);
      this.wispFlareMat.uniforms.uIntensity.value = wakeNorm * 0.62 * pulse;
      this.wispCore.scale.setScalar(0.35 + wakeNorm * 0.65);
      this.wispLight.position.copy(cfg.origin);
      this.wispLight.intensity = wakeNorm * 2.2;

      this.originRing.lookAt(this.camera.position);
      this.originRing.scale.setScalar(0.4 + wakeNorm * 1.6);
      this.originRingMat.opacity = Math.sin(wakeNorm * Math.PI) * 0.42;

      this.sharedUniforms.uProgress.value = THREE.MathUtils.lerp(-0.08, 0.03, wakeNorm);
      this.sharedUniforms.uGlobalWarmth.value = wakeNorm * 0.06;

      if (wakeNorm > 0.3 && Math.random() < 0.35) {
        this._spawnTrailParticle(cfg.origin, 0.5, false);
      }
      return;
    }

    if (t <= travelEnd) {
      const raw = (t - travelStart) / travelDuration;
      const eased = raw < 0.5
        ? 2 * raw * raw
        : 1 - Math.pow(-2 * raw + 2, 2) / 2;

      this.sharedUniforms.uProgress.value = THREE.MathUtils.lerp(0.03, 1.04, eased);
      this.sharedUniforms.uGlobalWarmth.value = THREE.MathUtils.lerp(0.06, 0.85, eased);
      this.originRingMat.opacity = 0.0;

      const pct = Math.min(100, eased * 100);
      if (this.elProgressBar) this.elProgressBar.style.width = `${pct.toFixed(1)}%`;
      if (this.elProgressSpark) this.elProgressSpark.style.left = `${pct.toFixed(1)}%`;

      this.audio.onIgnitionProgress(eased);

      let wispPos;
      if (this.mode === 0) {
        wispPos = getSpiralWispPosition(eased);
      } else if (this.mode === 1) {
        const ang = eased * Math.PI * 6.0;
        const y = THREE.MathUtils.lerp(cfg.origin.y, 8.85, eased);
        const r = Math.max(0.15, (1.0 - eased) * 2.5 + 0.35);
        wispPos = new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r);
      } else {
        wispPos = getSpiralWispPosition(1.0 - eased);
      }

      this.wispGroup.visible = true;
      this.wispGroup.position.copy(wispPos);
      this.wispFlareMat.uniforms.uIntensity.value = 0.58 + 0.14 * Math.sin(elapsed * 10.0);
      this.wispCore.scale.setScalar(0.85 + 0.12 * Math.sin(elapsed * 14.0));
      this.wispLight.position.copy(wispPos);
      this.wispLight.intensity = 2.6;

      if (Math.random() < 0.75) {
        this._spawnTrailParticle(wispPos, 0.65, false);
      }

      const starWarm = this.mode === 2
        ? THREE.MathUtils.clamp(eased * 4.5, 0.25, 1.0)
        : THREE.MathUtils.smoothstep(eased, 0.88, 1.0);
      this.tree.starMat.emissiveIntensity = 0.06 + starWarm * 0.95;
      this.tree.topperFlareMat.uniforms.uIntensity.value = 0.02 + starWarm * 0.44;
      this.tree.haloRingMat.opacity = starWarm * 0.22;
      return;
    }

    if (!this.climaxTriggered) {
      this.climaxTriggered = true;
      this.audio.playClimaxChord();
      if (this.elSubtitle) this.elSubtitle.textContent = cfg.doneText;
      if (this.elProgressBar) this.elProgressBar.style.width = '100%';
      if (this.elProgressSpark) this.elProgressSpark.style.left = '100%';
      if (this.elProgressWrap) this.elProgressWrap.classList.add('done');

      const burstOrigin = this.tree.topperGroup.position;
      for (let i = 0; i < 45; i++) {
        this._spawnTrailParticle(burstOrigin, 0.95, true);
      }
    }

    const postT = t - travelEnd;
    this.sharedUniforms.uProgress.value = 1.25;
    this.sharedUniforms.uGlobalWarmth.value = THREE.MathUtils.lerp(0.85, 1.0, Math.min(1, postT * 0.9));

    const wispFade = Math.max(0, 1 - postT * 2.2);
    this.wispFlareMat.uniforms.uIntensity.value = wispFade * 0.55;
    this.wispCore.scale.setScalar(Math.max(0.001, wispFade));
    this.wispLight.intensity = wispFade * 2.0;
    this.wispGroup.visible = wispFade > 0.01;

    const climaxDecay = Math.exp(-postT * 1.5);
    this.sharedUniforms.uClimaxFlash.value = postT < 1.8 ? Math.max(0, 1.0 - postT / 1.6) : 0.0;

    if (postT < 1.6) {
      const waveNorm = postT / 1.6;
      this.tree.shockwaveRing.scale.setScalar(0.5 + waveNorm * 3.8);
      this.tree.shockwaveMat.opacity = (1.0 - waveNorm) * (1.0 - waveNorm) * 0.36;
    } else {
      this.tree.shockwaveMat.opacity = 0.0;
    }

    const starBreath = 1.0 + 0.08 * Math.sin(elapsed * 2.0);
    this.tree.starMat.emissiveIntensity = (1.15 + climaxDecay * 0.65) * starBreath;
    this.tree.topperFlareMat.uniforms.uIntensity.value = (0.55 + climaxDecay * 0.45) * starBreath;
    this.tree.haloRingMat.opacity = 0.26 + 0.06 * Math.sin(elapsed * 1.5) + climaxDecay * 0.16;
  }

  _updateFigurinesAndNotes(dt, elapsed) {
    // 萌系摆件柔和摇曳与点击雀跃动画
    for (const f of this.figurines.animatedFigurines) {
      const bounceLeft = (f.obj.userData.bounceUntil || 0) - elapsed;
      const jump = bounceLeft > 0 ? Math.abs(Math.sin(bounceLeft * Math.PI * 3.0)) * 0.26 : 0;

      if (f.isGround) {
        f.obj.position.y = f.baseY + Math.sin(elapsed * 1.9 + f.phase) * 0.03 + jump;
        f.obj.rotation.z = f.baseRotZ + Math.sin(elapsed * 1.5 + f.phase) * 0.045;
      } else {
        f.obj.position.y = f.baseY + jump * 0.6;
        f.obj.rotation.z = f.baseRotZ + Math.sin(elapsed * 1.6 + f.phase) * 0.07;
      }
    }

    // 树上小纸条与许愿袜动态摆动与悬停高亮
    this.wishNotes.update(dt, elapsed);
    // 童话小屋烟囱暖烟与萌系小驯鹿动态（含摸摸漂浮爱心动画）
    if (this.village) this.village.update(elapsed, dt);
    // 屋顶烟囱爬下送礼物的圣诞老人
    if (this.santa) this.santa.update(dt, elapsed);
    // 雪地里穿圣诞装追逐的熊大、熊二、光头强
    if (this.boonieBears) this.boonieBears.update(dt, elapsed);
    // 远山世界著名烟花与爆炸冲击波
    if (this.mountainFireworks) this.mountainFireworks.update(dt, elapsed, this.camera.position);
    // 圣诞树与雪山之间的冰面非遗打铁花 + 围观观众 + 火凤凰伴飞
    if (this.iceIronFlower) this.iceIronFlower.update(dt, elapsed);
    // 夜空随机流星与飘升浪漫许愿天灯
    if (this.sky && this.sky.update) this.sky.update(dt, elapsed, this.camera.position);
  }

  _updateEnvironmentAndCamera(dt, elapsed) {
    const warmth = this.sharedUniforms.uGlobalWarmth.value;

    this.treeWarmLight.intensity = warmth * 6.5 * (0.96 + 0.04 * Math.sin(elapsed * 2.6));
    this.giftFillLight.intensity = 1.3 + warmth * 2.8;
    this.topperLight.intensity = warmth * 3.8 + this.sharedUniforms.uClimaxFlash.value * 2.4;

    this.plaza.lampLanterns.forEach((mat) => {
      mat.opacity = 0.18 + warmth * 0.72;
    });
    this.plaza.lampLights.forEach(({ flare, flareMat }, idx) => {
      flare.lookAt(this.camera.position);
      flareMat.uniforms.uTime.value = elapsed + idx;
      flareMat.uniforms.uIntensity.value = warmth * (0.38 + 0.05 * Math.sin(elapsed * 3.2 + idx * 1.7));
    });

    this.tree.starCore.rotation.y = elapsed * 0.38;
    this.tree.haloRingA.lookAt(this.camera.position);
    this.tree.haloRingA.rotateZ(elapsed * 0.24);
    this.tree.haloRingB.rotation.y = -elapsed * 0.42;
    this.tree.haloRingB.rotation.z = elapsed * 0.18;
    this.tree.topperFlare.lookAt(this.camera.position);
    this.tree.topperFlareMat.uniforms.uTime.value = elapsed;
    this.tree.shockwaveRing.lookAt(this.camera.position);

    this.wispSprite.lookAt(this.camera.position);
    this.wispFlareMat.uniforms.uTime.value = elapsed * 2.4;

    if (this.sharedUniforms.uRippleAge.value < 2.5) {
      this.sharedUniforms.uRippleAge.value += dt;
    }

    this.controls.update();
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
  }

  _animate() {
    requestAnimationFrame(() => this._animate());

    // 标签页切到后台时自动暂停渲染与物理更新，省电降负载
    if (document.hidden) {
      this.clock.getDelta();
      return;
    }

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;
    this.sharedUniforms.uTime.value = elapsed;

    this._updateIgnitionSequence(dt, elapsed);
    this._updateTrailParticles(dt);
    this._updateFigurinesAndNotes(dt, elapsed);
    this._updateEnvironmentAndCamera(dt, elapsed);

    this.composer.render();

    if (this._onFirstFrameReady) {
      const cb = this._onFirstFrameReady;
      this._onFirstFrameReady = null;
      cb();
    }
  }
}

let treeAppInstance = null;
window.__mountChristmasTree = (onReady) => {
  if (treeAppInstance) {
    if (typeof onReady === 'function') onReady();
    return treeAppInstance;
  }
  treeAppInstance = new AnimeChristmasTreeApp(onReady);
  return treeAppInstance;
};

// 兼容无信封开场页的直接访问场景；存在 #envelope-gate 时严格等待点击后再加载启动
const autoBootIfNoGate = () => {
  if (!document.getElementById('envelope-gate')) {
    window.__mountChristmasTree();
  }
};
if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', autoBootIfNoGate);
} else {
  autoBootIfNoGate();
}
