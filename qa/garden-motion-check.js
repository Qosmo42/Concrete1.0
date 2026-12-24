// 花园植物动画开关专项：
// 1) 默认开启，按钮文案是「暂停动画」；
// 2) 暂停后所有摇摆动画停在当前姿态，不重建植物节点；
// 3) 设置写入 settings.ui.gardenMotion，换页/数据刷新后仍保持；
// 4) 花园满额 160 株也不再自动暂停，动画始终由按钮控制；
// 5) 满额时按钮仍可手动暂停/开启，减少植物后同样保持手动开关。
(async () => {
  const R = { checks: [], ok: false };
  const check = (name, pass, detail) => {
    R.checks.push({ name, pass: Boolean(pass), detail });
    return Boolean(pass);
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry } = window.__ff;
  const plants = await import('app://local/data/plants.js');

  const button = () => document.querySelector('[data-ref="gardenMotion"]');
  const label = () => {
    const n = document.querySelector('[data-ref="gardenMotionText"]');
    return n ? n.textContent : '';
  };
  const scene = () => document.querySelector('[data-ref="gardenScene"]');
  const plantNodes = () => [...document.querySelectorAll('.garden-plant')];
  const animStates = () => plantNodes().map((node) => {
    const a = node.getAnimations().find((x) => (x.animationName || '') === 'gardenSway');
    return a ? a.playState : null;
  });
  const seed = (count) => {
    const flower = plants.PLANTS.find((p) => p.type === 'flower');
    const keys = Array.from({ length: count }, (_, i) => flower.id + '#' + i);
    const slots = {};
    keys.forEach((key, i) => { slots[key] = i; });
    store.commit('qa-garden-motion-seed-' + count, (d) => {
      d.settings.ui.gardenTab = 'flower';
      d.settings.ui.gardenMotion = true;
      d.garden.collection = [{ speciesId: flower.id, firstAt: Date.now(), lastAt: Date.now(), totalMin: 120, count }];
      d.garden.decor = keys;
      d.garden.placed = { flower: keys.slice(), tree: [], grove: [] };
      d.garden.slots = { flower: slots, tree: {}, grove: {} };
      d.garden.layout = {};
    });
    return keys;
  };

  store.replace({}, 'qa-garden-motion-reset');
  await sleep(300);
  registry.activate('forest');
  seed(4);
  await sleep(450);

  check('动画开关按钮存在', Boolean(button()), { found: Boolean(button()) });
  check('默认显示暂停动画', label() === '暂停动画', { label: label() });
  check('默认不在暂停态', !scene().classList.contains('is-motion-off'), {
    classes: scene().className,
  });
  check('默认摇摆运行', animStates().length === 4 && animStates().every((s) => s === 'running'), animStates());

  const before = plantNodes();
  button().click();
  await sleep(350);
  const paused = plantNodes();
  check('暂停后不重建植物节点', paused.length === 4 && paused.every((n, i) => n === before[i]), {
    same: paused.map((n, i) => n === before[i]),
  });
  check('暂停后全部动画停在当前姿态', animStates().length === 4 && animStates().every((s) => s === 'paused'), animStates());
  check('暂停态写入设置', store.get().settings.ui.gardenMotion === false,
    { gardenMotion: store.get().settings.ui.gardenMotion });
  check('按钮切换为开启动画', label() === '开启动画' && button().classList.contains('is-off'), {
    label: label(), classes: button().className,
  });

  // 无关刷新不能把暂停态冲掉；花园签名没变，节点也不应重挂。
  const pausedNodes = plantNodes();
  store.commit('qa-garden-motion-noise', (d) => { d.settings.ui.lastPage = 'forest'; });
  await sleep(350);
  check('无关刷新后仍是暂停态', animStates().every((s) => s === 'paused')
    && plantNodes().every((n, i) => n === pausedNodes[i]), animStates());
  check('无关刷新不篡改设置', store.get().settings.ui.gardenMotion === false,
    { gardenMotion: store.get().settings.ui.gardenMotion });

  button().click();
  await sleep(350);
  check('重新开启后动画恢复运行', animStates().length === 4 && animStates().every((s) => s === 'running'), animStates());
  check('重新开启后设置回到 true', store.get().settings.ui.gardenMotion === true,
    { gardenMotion: store.get().settings.ui.gardenMotion });

  // 满额：160 株是新的花草上限，不应再触发自动密集暂停；按钮保持可用。
  seed(160);
  await sleep(650);
  check('满额不自动密集暂停', !scene().classList.contains('is-dense')
    && !scene().classList.contains('is-motion-off'), { classes: scene().className });
  check('满额按钮仍可用', !button().disabled && label() === '暂停动画', {
    disabled: button().disabled, label: label(),
  });
  check('满额摇摆继续运行', animStates().every((s) => s === 'running'), animStates().slice(0, 8));

  button().click();
  await sleep(350);
  check('满额可手动暂停', scene().classList.contains('is-motion-off')
    && label() === '开启动画' && animStates().every((s) => s === 'paused'), {
    classes: scene().className, label: label(), states: animStates().slice(0, 8),
  });
  button().click();
  await sleep(350);
  check('满额可手动恢复', !scene().classList.contains('is-motion-off')
    && label() === '暂停动画' && animStates().every((s) => s === 'running'), {
    classes: scene().className, label: label(), states: animStates().slice(0, 8),
  });

  seed(4);
  await sleep(650);
  check('减少植物后仍由按钮控制', !button().disabled && label() === '暂停动画' && !scene().classList.contains('is-dense'), {
    disabled: button().disabled, label: label(), classes: scene().className,
  });

  // 复位，避免把测试偏好的开关留给后续专项。
  store.commit('qa-garden-motion-restore', (d) => { d.settings.ui.gardenMotion = true; });
  await sleep(300);

  R.ok = R.checks.every((x) => x.pass);
  R.failed = R.checks.filter((x) => !x.pass).map((x) => x.name);
  return R;
})();
