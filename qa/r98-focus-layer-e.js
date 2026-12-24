/* R98 专注背景预览 E：把四季背景当“图集”裁成云、远山、地平光三层，低透明度叠回纸面 */
(async () => {
  const ff = window.__ff;
  const P = await import('app://local/data/plants.js');
  const plant = P.plantById('spring_玫瑰');
  const base = ff.store.get();
  const now = Date.now();
  const qaTask = {
    id: 'r98-focus-layer-task',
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
  d.innerHTML = '<i class="fm-layer is-cloud"></i><i class="fm-layer is-hills"></i><i class="fm-layer is-horizon"></i>';
  root.insertBefore(d, root.querySelector('.fm-main'));

  const style = document.createElement('style');
  style.textContent = `
    .fm-diorama { position:absolute; inset:0; z-index:0; overflow:hidden; pointer-events:none; }
    .fm-layer { position:absolute; display:block; }
    .fm-layer.is-cloud {
      left:-8%; right:-8%; top:-10%; height:54%;
      background:url('app://local/assets/focus/bg_summer.webp') 48% 12%/150% auto no-repeat;
      filter:blur(12px) saturate(.52) brightness(1.16);
      opacity:.15;
      -webkit-mask-image:linear-gradient(180deg,#000 0%,rgba(0,0,0,.55) 44%,transparent 92%);
      mask-image:linear-gradient(180deg,#000 0%,rgba(0,0,0,.55) 44%,transparent 92%);
      mix-blend-mode:screen;
    }
    .fm-layer.is-hills {
      left:-6%; right:-6%; bottom:-6%; height:44%;
      background:url('app://local/assets/focus/bg_spring.webp') 50% 88%/138% auto no-repeat;
      filter:blur(7px) saturate(.5) sepia(.08) brightness(1.2);
      opacity:.14;
      -webkit-mask-image:linear-gradient(180deg,transparent 0%,rgba(0,0,0,.5) 22%,#000 52%,#000 100%);
      mask-image:linear-gradient(180deg,transparent 0%,rgba(0,0,0,.5) 22%,#000 52%,#000 100%);
      mix-blend-mode:multiply;
    }
    .fm-layer.is-horizon {
      left:26%; right:26%; bottom:25%; height:20%;
      background:url('app://local/assets/focus/bg_autumn.webp') 50% 78%/cover no-repeat;
      filter:blur(14px) saturate(.8) brightness(1.1);
      opacity:.2;
      -webkit-mask-image:radial-gradient(ellipse at 50% 55%,#000 0%,rgba(0,0,0,.6) 45%,transparent 74%);
      mask-image:radial-gradient(ellipse at 50% 55%,#000 0%,rgba(0,0,0,.6) 45%,transparent 74%);
      mix-blend-mode:screen;
    }
  `;
  document.head.appendChild(style);
  await new Promise((r) => setTimeout(r, 1000));
  return { open: ff.focusMode.isOpen(), layers: document.querySelectorAll('.fm-layer').length };
})()
