/**
 * 圣诞星愿信封开场与星光穿越入口（零 Three.js 预加载，秒开首屏！）
 * - 首屏仅渲染轻量 2D 飘雪星空 + 3D 烫金火漆圣诞信封，不下载 1MB 3D 主包、不初始化 WebGL
 * - 用户点击信封后：
 *   1. 蜡封绽放金色星尘、信封盖 3D 翻开、英文手写贺卡缓缓升起并伴随梦幻风铃音效
 *   2. 启动 3D 投影星光穿越隧道动画（高速星流 + 光环推进 + 信封放大穿越镜头）
 *   3. 同步按需动态加载 app.bundle.js 并挂载 3D 圣诞树，首帧渲染就绪后丝滑淡出并彻底释放开场层资源
 */
(() => {
  const BUNDLE_URL = './app.bundle.js?v=64';
  const gate = document.getElementById('envelope-gate');
  const envelopeBtn = document.getElementById('magic-envelope');
  const canvas = document.getElementById('intro-portal-canvas');
  const statusEl = document.getElementById('portal-status');
  const retryBtn = document.getElementById('portal-retry-btn');

  if (!gate || !envelopeBtn || !canvas) return;

  document.body.classList.add('gate-active');
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let mode = 'idle'; // 'idle' | 'opening' | 'warp' | 'done'
  let warpStart = 0;
  let opened = false;

  // 1. 轻量雪花星尘粒子（待机态）+ 260 颗 3D 穿越星光流线粒子（穿越态）
  const idleFlakes = [];
  const warpStars = [];
  const sealSparks = [];
  const portalRings = [];

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  for (let i = 0; i < 88; i++) {
    idleFlakes.push({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + Math.random() * 2.4,
      vy: 14 + Math.random() * 26,
      vx: -6 + Math.random() * 12,
      phase: Math.random() * Math.PI * 2,
      gold: Math.random() < 0.28,
      alpha: 0.35 + Math.random() * 0.55,
    });
  }

  const resetWarpStar = (s, spreadZ = false) => {
    const angle = Math.random() * Math.PI * 2;
    const dist = 0.08 + Math.pow(Math.random(), 0.72) * 1.35;
    s.x = Math.cos(angle) * dist;
    s.y = Math.sin(angle) * dist;
    s.z = spreadZ ? 0.12 + Math.random() * 1.85 : 1.55 + Math.random() * 0.55;
    s.pz = s.z;
    const cPick = Math.random();
    s.color = cPick < 0.48 ? '#ffe39c' : cPick < 0.78 ? '#aee8ff' : '#ffb8d8';
    s.size = 1.1 + Math.random() * 2.1;
  };
  for (let i = 0; i < 240; i++) {
    const s = {};
    resetWarpStar(s, true);
    warpStars.push(s);
  }

  const spawnSealBurst = () => {
    const rect = envelopeBtn.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.52;
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * Math.PI * 2 + Math.random() * 0.2;
      const spd = 75 + Math.random() * 220;
      sealSparks.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 35,
        life: 1.0,
        decay: 0.9 + Math.random() * 0.65,
        r: 1.6 + Math.random() * 2.8,
        color: i % 3 === 0 ? '#fff4cc' : i % 2 === 0 ? '#ffd068' : '#ff7aa8',
      });
    }
  };

  /** 点击手势同步触发轻盈梦幻圣诞风铃穿越音效（零外部音频文件） */
  const playOpenChime = () => {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ac = new AC();
      const now = ac.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
      notes.forEach((freq, idx) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.068);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.068);
        gain.gain.exponentialRampToValueAtTime(0.075, now + idx * 0.068 + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.068 + 0.85);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(now + idx * 0.068);
        osc.stop(now + idx * 0.068 + 0.9);
      });
      setTimeout(() => {
        ac.close().catch(() => {});
      }, 2200);
    } catch (_) {}
  };

  // 2. 细腻 3D 跟随倾角（悬停时像真实拿在手里的圣诞烫金信封）
  const onPointerMove = (e) => {
    if (opened) return;
    const nx = (e.clientX / Math.max(1, width) - 0.5) * 2;
    const ny = (e.clientY / Math.max(1, height) - 0.5) * 2;
    envelopeBtn.style.setProperty('--tilt-x', `${(-ny * 9).toFixed(2)}deg`);
    envelopeBtn.style.setProperty('--tilt-y', `${(nx * 11).toFixed(2)}deg`);
  };
  gate.addEventListener('pointermove', onPointerMove, { passive: true });
  gate.addEventListener('pointerleave', () => {
    if (opened) return;
    envelopeBtn.style.setProperty('--tilt-x', '0deg');
    envelopeBtn.style.setProperty('--tilt-y', '0deg');
  });

  // 3. Canvas 60fps 飘雪 -> 星光穿越隧道渲染循环
  let lastTs = performance.now();
  const renderLoop = (now) => {
    if (mode === 'done') return;
    rafId = requestAnimationFrame(renderLoop);
    const dt = Math.min((now - lastTs) / 1000, 0.05);
    lastTs = now;

    if (mode === 'warp') {
      // 柔和拖尾清屏，形成电影级星光穿梭光轨
      ctx.fillStyle = 'rgba(5, 10, 26, 0.26)';
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.clearRect(0, 0, width, height);
    }

    const cx = width * 0.5;
    const cy = height * 0.5;

    // 待机态轻盈飘雪星光
    if (mode !== 'warp') {
      const t = now * 0.001;
      for (const f of idleFlakes) {
        f.y += f.vy * dt;
        f.x += (f.vx + Math.sin(t * 1.1 + f.phase) * 14) * dt;
        if (f.y > height + 8) {
          f.y = -8;
          f.x = Math.random() * width;
        }
        if (f.x < -8) f.x = width + 8;
        if (f.x > width + 8) f.x = -8;

        const tw = 0.65 + 0.35 * Math.sin(t * 2.4 + f.phase);
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = f.gold
          ? `rgba(255, 226, 152, ${(f.alpha * tw).toFixed(3)})`
          : `rgba(232, 244, 255, ${(f.alpha * tw).toFixed(3)})`;
        ctx.fill();
      }
    }

    // 蜡封开启瞬间的金色星尘迸发
    for (let i = sealSparks.length - 1; i >= 0; i--) {
      const sp = sealSparks[i];
      sp.life -= sp.decay * dt;
      if (sp.life <= 0) {
        sealSparks.splice(i, 1);
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vy += 120 * dt;
      sp.vx *= 0.97;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * sp.life, 0, Math.PI * 2);
      ctx.fillStyle = sp.color;
      ctx.globalAlpha = Math.max(0, sp.life);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 星光穿越隧道（3D 透视放射星轨 + 鎏金穿越光环）
    if (mode === 'warp') {
      const elapsedWarp = (now - warpStart) * 0.001;
      const speed = 1.15 + Math.min(3.8, elapsedWarp * 2.85);
      const fov = Math.min(width, height) * 0.68;

      // 中心暖金极光星门光晕
      const portalR = Math.min(width, height) * (0.18 + Math.min(0.65, elapsedWarp * 0.42));
      const grd = ctx.createRadialGradient(cx, cy, 4, cx, cy, portalR);
      grd.addColorStop(0, 'rgba(255, 246, 214, 0.36)');
      grd.addColorStop(0.45, 'rgba(255, 198, 118, 0.14)');
      grd.addColorStop(1, 'rgba(20, 48, 110, 0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(cx, cy, portalR, 0, Math.PI * 2);
      ctx.fill();

      // 定时生成向外扩散的穿越光环
      if (portalRings.length < 6 && Math.random() < dt * 4.5) {
        portalRings.push({ r: 16, alpha: 0.72, gold: Math.random() < 0.6 });
      }
      for (let i = portalRings.length - 1; i >= 0; i--) {
        const ring = portalRings[i];
        ring.r += (260 + ring.r * 2.6) * dt;
        ring.alpha -= dt * 0.92;
        if (ring.alpha <= 0) {
          portalRings.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
        ctx.strokeStyle = ring.gold
          ? `rgba(255, 224, 146, ${(ring.alpha * 0.55).toFixed(3)})`
          : `rgba(168, 224, 255, ${(ring.alpha * 0.45).toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }

      // 高速 3D 星光拉丝穿梭
      ctx.lineCap = 'round';
      for (const s of warpStars) {
        s.pz = s.z;
        s.z -= speed * dt;
        if (s.z <= 0.04) {
          resetWarpStar(s, false);
          continue;
        }
        const sx = cx + (s.x / s.z) * fov;
        const sy = cy + (s.y / s.z) * fov;
        const px = cx + (s.x / s.pz) * fov;
        const py = cy + (s.y / s.pz) * fov;

        if (sx < -80 || sx > width + 80 || sy < -80 || sy > height + 80) {
          resetWarpStar(s, false);
          continue;
        }
        const depthFade = Math.min(1, (1.85 - s.z) * 0.95);
        ctx.strokeStyle = s.color;
        ctx.globalAlpha = Math.max(0.08, depthFade);
        ctx.lineWidth = Math.max(1.0, (1.4 - s.z * 0.55) * s.size);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(sx, sy);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  };
  rafId = requestAnimationFrame(renderLoop);

  /** 阶段一：仅异步下载 app.bundle.js（不阻塞主线程，让翻盖与星光穿越 60fps 丝滑播放） */
  const preloadTreeScript = () =>
    new Promise((resolve, reject) => {
      if (typeof window.__mountChristmasTree === 'function') {
        resolve();
        return;
      }
      const existing = document.querySelector('script[data-tree-bundle="true"]');
      if (existing) existing.remove();

      const script = document.createElement('script');
      script.src = BUNDLE_URL;
      script.async = true;
      script.dataset.treeBundle = 'true';
      script.onload = () => {
        if (typeof window.__mountChristmasTree === 'function') resolve();
        else reject(new Error('Christmas tree bootstrapper not found'));
      };
      script.onerror = () => reject(new Error('Failed to download 3D bundle'));
      document.body.appendChild(script);
    });

  /** 阶段二：在星光穿越达到最亮光晕瞬间挂载 3D 圣诞树，等首帧渲染完成后再柔和揭幕 */
  const mountTreeScene = () =>
    new Promise((resolve, reject) => {
      try {
        window.__mountChristmasTree(() => resolve());
      } catch (err) {
        reject(err);
      }
    });

  const finishAndCleanup = () => {
    gate.classList.add('arriving');
    document.body.classList.remove('gate-active');
    setTimeout(() => {
      mode = 'done';
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      canvas.width = 0;
      canvas.height = 0;
      gate.remove();
    }, 780);
  };

  const triggerOpenAndWarp = () => {
    if (opened) return;
    opened = true;
    mode = 'opening';
    if (retryBtn) retryBtn.classList.add('hidden');
    if (statusEl) {
      statusEl.textContent = '';
      statusEl.classList.remove('visible');
    }

    envelopeBtn.style.setProperty('--tilt-x', '0deg');
    envelopeBtn.style.setProperty('--tilt-y', '0deg');
    gate.classList.add('opening');
    playOpenChime();
    spawnSealBurst();

    // 1. 立即异步下载主脚本（纯网络 I/O，不阻塞翻盖与穿越动画）
    const scriptReadyPromise = preloadTreeScript();
    // 2. 至少完整展示 1.55 秒「拆封 -> 星光穿越隧道 -> 金光到达」后再启动 WebGL 构建，保证全程 60fps 零卡顿！
    const warpPeakPromise = new Promise((r) => setTimeout(r, 1550));

    // 第 2 拍（480ms）：信封掀开、手写贺卡亮相后，切入星光穿越隧道并放大穿越镜头
    setTimeout(() => {
      if (mode === 'done') return;
      mode = 'warp';
      warpStart = performance.now();
      gate.classList.add('warping');
    }, 480);

    // 若网络较慢超过 1.7 秒，柔和提示正在点亮圣诞奇境
    const slowTipTimer = setTimeout(() => {
      if (mode === 'warp' && statusEl) {
        statusEl.textContent = '✦ 穿越星光隧道 · 正在为你点亮圣诞奇境...';
        statusEl.classList.add('visible');
      }
    }, 1700);

    Promise.all([scriptReadyPromise, warpPeakPromise])
      .then(() => mountTreeScene())
      .then(() => {
        clearTimeout(slowTipTimer);
        finishAndCleanup();
      })
      .catch(() => {
        clearTimeout(slowTipTimer);
        opened = false;
        mode = 'idle';
        gate.classList.remove('opening', 'warping');
        if (statusEl) {
          statusEl.textContent = '星光连接稍有波动，请再点一次开启圣诞奇境';
          statusEl.classList.add('visible');
        }
        if (retryBtn) retryBtn.classList.remove('hidden');
      });
  };

  envelopeBtn.addEventListener('click', triggerOpenAndWarp);
  if (retryBtn) retryBtn.addEventListener('click', triggerOpenAndWarp);
})();
