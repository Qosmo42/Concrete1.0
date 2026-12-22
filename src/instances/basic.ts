import { instance, object, role, row, scene, use } from "./factory";

// 只预填已有的选取、位置和对象限定，不登记新的实体类别或操作。
export const byPlace = instance({
  id: "by_place", family: "选人与分摊", title: "按位置选取玩家",
  summary: "按判定时实际位置选取。预先分配的名单应直接引用原结果，不能从站位推断。",
  rows: [row("select", "按位置选人", "判定时", {
    pool: "全员", alias: "本次名单",
    target: use("zonePlayers", {
      when: "未指定", side: "内", group: role("玩家"),
      area: use("selectedObject", { which: "未指定", object: object("塔"), place: scene("西侧") }),
    }),
  })],
});
