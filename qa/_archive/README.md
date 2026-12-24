# QA 归档

2026-12-06：把 `inventory.csv` 中 `archive-candidate` 的 130 个脚本，以及 `_mk_hold_plant.ps1` 生成器，移入本目录。共 131 个文件。

- 保留只为追溯，不参与日常回归，也不作为验收依据。
- 移动前已检查引用：130 个脚本中只有 `_hold-land.js` 被 `_mk_hold_plant.ps1` 引用，二者一起移入，相对位置不变。
- 需要恢复某个脚本时，先移回 `qa/` 根目录，再按需登记到 `manifest.json`。
- 归档文件仍受 Git 跟踪，历史记录不会丢。
