/* R98 专注背景预览 F：增强远山与地平光，底部加一条冬季雾带，纵深更明显 */
(async () => {
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const plant = P.plantById('spring_玫瑰');
  const base = ff.store.get();
  const now = Date.now();
  const qaTask = {
    id: 'r98-focus-layer-task-f',
    title: '论文复现：整理实验数据并写结果分析',
    tag: '实验',
    done: false,
    createdAt: now,
    updatedAt: now,
  };
  ff.store.replace({
    ...base,
    tasks: [qaTask, ...(Array.isArray(base.tasks) ? base.tasks : [])],
    garden: {
      ...base.garden,
      current: {
        speciesId: plant.id,
        minutes: 96,
        growMin: plant.growMin,
        plantedAt: now - 3 * 86400000,
        deadlineAt: now + 86400000,
        mode: 'normal',
        lastAt: now,
      },
    },
  });
  ff.timer.setTask(qaTask.id);
  ff.focusMode.open();
  await new Promise((r) => setTimeout(r, 600));

  const root = document.querySelector('.focus-mode');
  const d = document.createElement('div');
  d.className = 'fm-diorama';
  d.setAttribute('aria-hidden', 'true');
  d.innerHTML = '<i class="fm-layer is-cloud"></i><i class="fm-layer is-hills"></i><i class="fm-layer is-horizon"></i><i class="fm-layer is-mist"></i>';
  root.insertBefore(d, root.querySelector('.fm-main'));

  const style = document.createElement('style');
  style.textContent = `
    .fm-diorama { position:absolute; inset:0; z-index:0; overflow:hidden; pointer-events:none; }
    .fm-layer { position:absolute; display:block; }
    .fm-layer.is-cloud {
      left:-10%; right:-10%; top:-12%; height:58%;
      background:url('app://local/assets/focus/bg_summer.webp') 48% 8%/156% auto no-repeat;
      filter:blur(13px) saturate(.58) brightness(1.12);
      opacity:.22;
      -webkit-mask-image:linear-gradient(180deg,#000 0%,rgba(0,0,0,.52) 48%,transparent 94%);
      mask-image:linear-gradient(180deg,#000 0%,rgba(0,0,0,.52) 48%,transparent 94%);
      mix-blend-mode:screen;
    }
    .fm-layer.is-hills {
      left:-8%; right:-8%; bottom:-8%; height:52%;
      background:url('app://local/assets/focus/bg_spring.webp') 50% 86%/144% auto no-repeat;
      filter:blur(8px) saturate(.56) sepia(.1) brightness(1.16);
      opacity:.2;
      -webkit-mask-image:linear-gradient(180deg,transparent 0%,rgba(0,0,0,.48) 20%,#000 50%,#000 100%);
      mask-image:linear-gradient(180deg,transparent 0%,rgba(0,0,0,.48) 20%,#000 50%,#000 100%);
      mix-blend-mode:multiply;
    }
    .fm-layer.is-horizon {
      left:20%; right:20%; bottom:23%; height:24%;
      background:url('app://local/assets/focus/bg_autumn.webp') 50% 76%/cover no-repeat;
      filter:blur(15px) saturate(.85) brightness(1.1);
      opacity:.28;
      -webkit-mask-image:radial-gradient(ellipse at 50% 58%,#000 0%,rgba(0,0,0,.62) 44%,transparent 76%);
      mask-image:radial-gradient(ellipse at 50% 58%,#000 0%,rgba(0,0,0,.62) 44%,transparent 76%);
      mix-blend-mode:screen;
    }
    .fm-layer.is-mist {
      left:-10%; right:-10%; bottom:0; height:24%;
      background:url('app://local/assets/focus/bg_winter.webp') 50% 92%/cover no-repeat;
      filter:blur(18px) saturate(.42) brightness(1.24);
      opacity:.13;
      -webkit-mask-image:linear-gradient(180deg,transparent 0%,#000 78%);
      mask-image:linear-gradient(180deg,transparent 0%,#000 78%);
      mix-blend-mode:screen;
    }
  `;
  document.head.appendChild(style);
  await new Promise((r) => setTimeout(r, 1000));
  return { open: ff.focusMode.isOpen(), layers: document.querySelectorAll('.fm-layer').length };
})()
