# F41～F50 手写字形

目前生成古诗图片或视频默认用 OpenMono Regular 排拼音、霞鹜文楷排中文，不展示字体预览或等待选择。仅当用户明确要求 F41–F50 时启用本流程：F 样式作用于标题和全部正文汉字，拼音、标点、作者、释义使用清晰字体排版。不得把它们描述成可直接安装、能覆盖任意汉字的字体文件：它们是 gif-factory 的字形风格规则与主参考图/校准图。

`python3 scripts/lettering.py list` 输出编号；`python3 scripts/lettering.py plan JOB --style F46` 在古诗已完成核验后输出本诗去重汉字、两张参考图、风格规则及针对个别字的注意点。对应的两张参考图必须传给 Codex 内置图像生成工具，不复制参考图旧字。一次生成每个所需汉字的一张透明 PNG（同字可复用），按返回的参考路径与提示词指定一个准确字、无其他文字/装饰、保留透明背景；实际提交调用前完整记录对应提示词。生成后逐字看原图，确认字准确、笔画完整、风格一致、可读且真正透明；不合格重新生成，不可用无确认的字进入成片。必要时限制重试并向用户说明不可复现的字。

在任务 scene.json 增加：

```json
"lettering": {
  "style": "F46",
  "glyphs": {"咏": "assets/glyphs/yong.png", "鹅": "assets/glyphs/e.png"},
  "review": "lettering-review.json"
}
```

此结构仅示意字段，实际 glyphs 必须包括诗名与每句正文所有不同汉字；不得为省事删字，不包含标点。每张图片必须在任务目录内且为带透明通道的 PNG。渲染器按字槽将图形压入原有排版，因此用户可选 F 风格同时保留拼音对齐和逐句高亮。画面尺寸统一是字号大小，个别长笔仍需手动查看效果；此方法并不保证完全保留原参考的连笔或长笔跨字布局。

`lettering-review.json` 必须包括：

```json
{
  "style": "F46",
  "status": "pass",
  "poem_sha256": "填实际 poem.json 文件的 SHA256",
  "glyphs": {
    "咏": {"status": "pass", "sha256": "实际图片 SHA256", "evidence": "实际观察结果"},
    "鹅": {"status": "pass", "sha256": "实际图片 SHA256", "evidence": "实际观察结果"}
  }
}
```

正文中的所有不同汉字都必须有条目；记录只能在实际目视核验后填写。程序检查状态、哈希、透明和覆盖，不能识别或证明图片中的汉字是否正确。诗文或图像更换时必须重新核验；不得仅改哈希。支持任意普通汉字取决于内置生图工具能否准确生成，不承诺一定成功。F 风格没有用于拼音或标点时不要声称完全一致。

来源：[gif-factory cinematic-title-lettering](https://github.com/WoYun520/gif-factory/tree/main/skills/cinematic-title-lettering)，MIT；本包保留原许可。`assets/lettering/` 含 F41–F50 参考图、字形规则及许可。不得将样张中的旧文字作为本次古诗正文。
