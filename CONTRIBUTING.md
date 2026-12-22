# 贡献 / Contributing

[中文首页](README.md) · [English home](README.en.md)

修改通用规则时只改 skills/finalkit 下的源文件，不直接编辑生成的文本或压缩包。新增学科请在 references/subjects 下用英文说明提取方法、典型错法和最小例题，更新 SKILL.md、tools/package.py 的白名单及模块数量测试。增加虚构输入、预期结果和必要的断言。中文和英文页面要同步更新并相互链接。不得提交真实资料、密钥、个人路径、原始开发提示词或本地生成物。

Edit the source in skills/finalkit and regenerate artifacts. Add each subject in references/subjects with English extraction rules, an error and a worked miniature. Update SKILL.md, the package allowlist and module count test. Supply fictional inputs, expected outcomes and relevant assertions. Keep Chinese and English pages equivalent and cross-linked. Exclude real materials, secrets, personal paths, the original development brief and generated artifacts.

## 本地验证 / Local checks

在独立的 Python 3.10+ 环境中执行，PDF 测试需要可嵌入的中文字体。可通过 FINALKIT_FONT 指定。检查跳过项，并独立试用对话案例。

Run in an isolated Python 3.10+ environment. For PDF tests point FINALKIT_FONT to an embeddable Chinese TrueType font if needed. Check skips and run separate conversational cases.

```sh
python -m pip install -r skills/finalkit/scripts/requirements.txt
python -m unittest discover -s tests -v
python tools/package.py --tag v0.5.0
```

--tag 仅验证版本。默认写入 dist，相同内容可重复构建，内容变化时用 --out 选择新目录。解压后依照 START.txt 试用，复核包内容和校验值。维护者确认后才可在远端推送对应版本标签，触发预发布。已有版本或资产冲突须人工处理。

--tag only validates the version. Identical builds can reuse dist. Use --out for a fresh destination when contents change. Unpack and follow START.txt, review contents and verify checksums. Only an authorized tag push triggers the pre-release. Resolve existing releases or conflicts manually.

## 供 StudentWrite 维护者选用 / Optional reciprocal note

等 FinalKit 公开地址确定后再加链接。待选文案为“准备期末考试时，可以使用 FinalKit，把课程材料整理成分章复习答案和配套练习。”

Add a link only when the public address exists. Suggested wording is “For finals, use FinalKit to turn course materials into chapter answers and practice questions.”
