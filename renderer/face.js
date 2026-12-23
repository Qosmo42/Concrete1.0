// ============================================================
// Umoni Face — Avatar androide futurista animado (Feminino & Masculino)
// Carrega assets/umoni-robot.png (feminino) e assets/umoni-robot-male.png
// (masculino) com troca instantânea via face.setGender('female'|'male').
// Aplica animação 2.5D: respiração, inclinação suave com o mouse,
// piscar natural, brilho nos olhos/circuitos/cérebro, anel HUD
// holográfico e equalizador vocal sincronizado à fala.
// ============================================================
(function (global) {
  'use strict';

  const PROFILES = {
    female: {
      src: '../assets/umoni-robot.png',
      eyes: [
        { x: 0.388, y: 0.414 },
        { x: 0.612, y: 0.414 }
      ],
      mouth: { x: 0.500, y: 0.642, w: 0.145 },
      glowPoints: [
        { x: 0.36, y: 0.27, r: 0.11 },
        { x: 0.64, y: 0.27, r: 0.11 },
        { x: 0.33, y: 0.58, r: 0.11 },
        { x: 0.67, y: 0.58, r: 0.11 }
      ]
    },
    male: {
      src: '../assets/umoni-robot-male.png',
      eyes: [
        { x: 0.396, y: 0.436 },
        { x: 0.604, y: 0.436 }
      ],
      mouth: { x: 0.500, y: 0.648, w: 0.150 },
      glowPoints: [
        // Cérebro holográfico translúcido no topo do crânio
        { x: 0.50, y: 0.21, r: 0.18 },
        { x: 0.41, y: 0.23, r: 0.13 },
        { x: 0.59, y: 0.23, r: 0.13 }
      ]
    }
  };

  function create(canvas, W, H) {
    const ctx = canvas.getContext('2d');
    canvas.width = W;
    canvas.height = H;

    // Pré-carregar ambos os sprites para troca instantânea
    const sprites = {};
    const ready = {};
    for (const key of Object.keys(PROFILES)) {
      const img = new Image();
      ready[key] = false;
      img.onload = () => { ready[key] = true; };
      img.src = PROFILES[key].src;
      sprites[key] = img;
    }

    // ---------- Estado de animação ----------
    let currentGender = 'female';
    let speaking = false;
    let thinking = false;
    let processing = false;
    let audioEnergy = 0;
    let time = 0;
    let blinkTimer = 0;
    let nextBlink = 3.2;

    global.UmoniFace = global.UmoniFace || {};
    global.UmoniFace.setAudioEnergy = function (v) {
      audioEnergy = Math.max(0, Math.min(1, v));
    };

    function drawHudHalo(cx, cy, radius, energy) {
      ctx.save();
      ctx.translate(cx, cy);

      const glow = ctx.createRadialGradient(0, 0, radius * 0.45, 0, 0, radius * 1.18);
      glow.addColorStop(0, `rgba(0, 195, 255, ${(0.10 + energy * 0.18).toFixed(3)})`);
      glow.addColorStop(0.65, `rgba(0, 150, 255, ${(0.05 + energy * 0.10).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(0, 140, 255, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.18, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(time * (0.28 + energy * 0.55));
      ctx.strokeStyle = `rgba(90, 220, 255, ${(0.28 + energy * 0.42).toFixed(3)})`;
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 4; i++) {
        const a0 = i * (Math.PI / 2) + 0.22;
        const a1 = a0 + 0.95;
        ctx.beginPath();
        ctx.arc(0, 0, radius * 1.02, a0, a1);
        ctx.stroke();
      }

      ctx.rotate(-time * (0.65 + energy * 0.9));
      ctx.strokeStyle = `rgba(140, 235, 255, ${(0.18 + energy * 0.30).toFixed(3)})`;
      ctx.lineWidth = 0.9;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.90, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.restore();
    }

    function drawEyes(profile, drawX, drawY, drawSize, blink, speakEnergy, thinkGlow, procGlow) {
      const rx = drawSize * 0.052;
      const ry = drawSize * 0.025;
      const isSpeaking = speakEnergy > 0.01;
      const isProcessing = !isSpeaking && procGlow > 0.01;
      const isThinking = !isSpeaking && !isProcessing && thinkGlow > 0.01;

      if (blink < 0.75) {
        ctx.save();
        if (isThinking) {
          // Pensando -> LARANJA NEON
          const tAlpha = (1 - blink) * (0.68 + thinkGlow * 0.32);
          for (const pt of profile.eyes) {
            const ex = drawX + drawSize * pt.x;
            const ey = drawY + drawSize * pt.y;
            ctx.globalCompositeOperation = 'source-over';
            const iris = ctx.createRadialGradient(ex, ey, 1, ex, ey, rx * 0.98);
            iris.addColorStop(0, `rgba(255, 220, 130, ${(tAlpha * 0.96).toFixed(3)})`);
            iris.addColorStop(0.45, `rgba(255, 95, 10, ${(tAlpha * 0.92).toFixed(3)})`);
            iris.addColorStop(1, 'rgba(255, 60, 0, 0)');
            ctx.fillStyle = iris;
            ctx.beginPath();
            ctx.ellipse(ex, ey, rx * 0.98, ry * 1.18, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.globalCompositeOperation = 'lighter';
            const glow = ctx.createRadialGradient(ex, ey, 1, ex, ey, rx * 1.65);
            glow.addColorStop(0, `rgba(255, 120, 20, ${(tAlpha * 0.65).toFixed(3)})`);
            glow.addColorStop(0.55, `rgba(255, 65, 0, ${(tAlpha * 0.38).toFixed(3)})`);
            glow.addColorStop(1, 'rgba(255, 45, 0, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(ex, ey, rx * 1.65, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (isProcessing) {
          // Processando TTS -> VERDE NEON
          const pAlpha = (1 - blink) * (0.68 + procGlow * 0.32);
          for (const pt of profile.eyes) {
            const ex = drawX + drawSize * pt.x;
            const ey = drawY + drawSize * pt.y;
            ctx.globalCompositeOperation = 'source-over';
            const iris = ctx.createRadialGradient(ex, ey, 1, ex, ey, rx * 0.98);
            iris.addColorStop(0, `rgba(200, 255, 220, ${(pAlpha * 0.96).toFixed(3)})`);
            iris.addColorStop(0.45, `rgba(20, 240, 110, ${(pAlpha * 0.92).toFixed(3)})`);
            iris.addColorStop(1, 'rgba(0, 200, 80, 0)');
            ctx.fillStyle = iris;
            ctx.beginPath();
            ctx.ellipse(ex, ey, rx * 0.98, ry * 1.18, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.globalCompositeOperation = 'lighter';
            const glow = ctx.createRadialGradient(ex, ey, 1, ex, ey, rx * 1.65);
            glow.addColorStop(0, `rgba(60, 255, 140, ${(pAlpha * 0.65).toFixed(3)})`);
            glow.addColorStop(0.55, `rgba(0, 215, 95, ${(pAlpha * 0.38).toFixed(3)})`);
            glow.addColorStop(1, 'rgba(0, 180, 70, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(ex, ey, rx * 1.65, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (isSpeaking) {
          // Falando -> AZUL-CIANO PISCANDO / PULSANDO
          const pulseFlash = 0.45 + 0.55 * Math.abs(Math.sin(time * 14));
          const openAlpha = (1 - blink) * (0.25 + speakEnergy * 0.65) * pulseFlash;
          ctx.globalCompositeOperation = 'lighter';
          for (const pt of profile.eyes) {
            const ex = drawX + drawSize * pt.x;
            const ey = drawY + drawSize * pt.y;
            const g = ctx.createRadialGradient(ex, ey, 1, ex, ey, rx * 1.55);
            g.addColorStop(0, `rgba(160, 245, 255, ${openAlpha.toFixed(3)})`);
            g.addColorStop(0.5, `rgba(0, 195, 255, ${(openAlpha * 0.65).toFixed(3)})`);
            g.addColorStop(1, 'rgba(0, 180, 255, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(ex, ey, rx * 1.55, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      if (blink > 0.02) {
        ctx.save();
        for (const pt of profile.eyes) {
          const ex = drawX + drawSize * pt.x;
          const ey = drawY + drawSize * pt.y;
          ctx.fillStyle = `rgba(38, 46, 56, ${(0.92 * blink).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(ex, ey, rx * 1.05, ry * 1.15 * blink, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    function drawVoiceFX(profile, drawX, drawY, drawSize, speakEnergy, thinkGlow) {
      const glowLevel = Math.max(speakEnergy, thinkGlow);

      // Luz nos circuitos / cérebro apenas quando falando ou processando
      if (glowLevel > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const pt of profile.glowPoints) {
          const px = drawX + drawSize * pt.x;
          const py = drawY + drawSize * pt.y;
          const pr = drawSize * pt.r;
          const cg = ctx.createRadialGradient(px, py, 1, px, py, pr);
          cg.addColorStop(0, `rgba(80, 225, 255, ${(glowLevel * 0.34).toFixed(3)})`);
          cg.addColorStop(1, 'rgba(0, 180, 255, 0)');
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.arc(px, py, pr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (speakEnergy <= 0.01) return;

      const mx = drawX + drawSize * profile.mouth.x;
      const my = drawY + drawSize * profile.mouth.y;
      const mw = drawSize * profile.mouth.w;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      const mg = ctx.createRadialGradient(mx, my, 2, mx, my, mw * 1.15);
      mg.addColorStop(0, `rgba(90, 230, 255, ${(speakEnergy * 0.48).toFixed(3)})`);
      mg.addColorStop(0.55, `rgba(0, 175, 255, ${(speakEnergy * 0.22).toFixed(3)})`);
      mg.addColorStop(1, 'rgba(0, 175, 255, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.ellipse(mx, my, mw * 1.15, mw * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();

      const bars = 9;
      const spacing = (mw * 1.15) / bars;
      const startX = mx - ((bars - 1) * spacing) / 2;
      ctx.fillStyle = `rgba(170, 242, 255, ${(0.45 + speakEnergy * 0.45).toFixed(3)})`;
      for (let i = 0; i < bars; i++) {
        const distCenter = 1 - Math.abs(i - (bars - 1) / 2) / ((bars - 1) / 2 + 0.2);
        const wave = 0.35 + 0.65 * Math.abs(Math.sin(time * 16 + i * 1.1));
        const bh = Math.max(2, drawSize * 0.036 * speakEnergy * distCenter * wave);
        const bw = Math.max(1.6, spacing * 0.42);
        ctx.fillRect(startX + i * spacing - bw / 2, my - bh / 2, bw, bh);
      }

      ctx.restore();
    }

    function frame() {
      const dt = 0.016;
      time += dt;
      blinkTimer += dt;

      let blink = 0;
      if (blinkTimer > nextBlink) {
        const b = blinkTimer - nextBlink;
        if (b < 0.15) {
          blink = Math.sin((b / 0.15) * Math.PI);
        } else {
          blinkTimer = 0;
          nextBlink = 2.8 + Math.random() * 3.5;
        }
      }

      const speechWave = speaking
        ? 0.35 + 0.65 * Math.abs(Math.sin(time * 13) * 0.65 + Math.sin(time * 21) * 0.35)
        : 0;
      const speakEnergy = Math.max(speechWave, audioEnergy);
      const thinkGlow = thinking ? (0.45 + 0.35 * Math.sin(time * 5.2)) : 0;
      const procGlow = processing ? (0.50 + 0.35 * Math.sin(time * 6.5)) : 0;
      const activeGlow = Math.max(speakEnergy, thinkGlow, procGlow);

      ctx.clearRect(0, 0, W, H);

      const cx = W * 0.5;
      const cy = H * 0.53;
      const drawSize = Math.min(W, H) * 0.94;

      // Círculo HUD atrás do robô (fixo no centro, sem zoom in/out)
      drawHudHalo(cx, cy - drawSize * 0.05, drawSize * 0.42, activeGlow);

      const profile = PROFILES[currentGender] || PROFILES.female;
      if (ready[currentGender]) {
        ctx.save();
        ctx.translate(cx, cy);

        const drawX = -drawSize / 2;
        const drawY = -drawSize / 2;

        // Luz/aura ciano apenas quando falando ou processando
        if (activeGlow > 0.01) {
          ctx.shadowColor = `rgba(0, 200, 255, ${(0.28 + activeGlow * 0.48).toFixed(3)})`;
          ctx.shadowBlur = 12 + activeGlow * 18;
        }
        ctx.drawImage(sprites[currentGender], drawX, drawY, drawSize, drawSize);
        ctx.shadowBlur = 0;

        drawEyes(profile, drawX, drawY, drawSize, blink, speakEnergy, thinkGlow, procGlow);
        drawVoiceFX(profile, drawX, drawY, drawSize, speakEnergy, Math.max(thinkGlow, procGlow));

        ctx.restore();
      }

      requestAnimationFrame(frame);
    }

    frame();

    return {
      setSpeaking(val) {
        speaking = Boolean(val);
      },
      setThinking(val) {
        thinking = Boolean(val);
      },
      setProcessing(val) {
        processing = Boolean(val);
      },
      setGender(gender) {
        currentGender = gender === 'male' ? 'male' : 'female';
      },
      setListening() {}
    };
  }

  global.UmoniFace = { create };
})(window);
