import { stepState } from './pose.mjs';

// These examples run entirely in the page, not in the user's project store.
export const demos = [
  { id:'demo/quick-linkage', title:'回转升降台 · 四个控制' },
  { id:'demo/quick-fourbar', title:'不等长四杆 · 联动' },
  { id:'demo/quick-bracket', title:'双耳支架 · 静态' },
];

export async function loadDemo(id, get) {
  if (!demos.some(demo => demo.id === id)) throw new Error('未找到这个内置示例，请在项目列表中重新选择。');
  const [source, { compileSketch }] = await Promise.all([
    get(`/examples/${id.slice(5)}.json`), import('./sketch.mjs'),
  ]);
  const model = compileSketch(source);
  const state = stepState(model, 0, { modelVersion:1, selectedPartId:null });
  return { id, demo:true, version:1, title:model.title, model, state };
}
