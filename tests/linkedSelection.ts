import { instance, object, ref, row, use } from "../src/instances/factory";

export const joined = instance({
  id: "linked", family: "选人与分摊", title: "按所在位置选取", summary: "绑定三个既有结果",
  rows: [
    row("object", "生成对象", "准备时", { place: "场心", object: use("spawn", { object: object("塔") }), alias: "本轮对象" }),
    row("record", "记录位置", "判定时", { owner: "首领", value: "当前位置", alias: "记录位置" }, "位置"),
    row("select", "确定人选", "点名时", { pool: "全员", target: use("quantity", { n: "2" }), method: "锁定", alias: "分配名单" }),
    row("select", "检查站位", "判定时", {
      pool: "全员", alias: "本次名单",
      target: use("zonePlayers", {
        when: "未指定", area: use("selectedObject", { which: "未指定", object: ref(1), place: ref(2) }), group: ref(3),
      }),
    }),
    row("effect", "伤害", "命中时", { action: use("damage", { target: ref(4) }) }),
  ],
});
