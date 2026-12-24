# git 子模块引入

## 添加子模块

在主项目根目录执行：

```bash
git submodule add https://github.com/wmslei/json-patch.git vendor/json-patch
git submodule update --init
```

---

## React / Next.js（TypeScript）

在 `package.json` 的 `scripts` 中加入：

```json
{
  "scripts": {
    "json-patch:install": "npm --prefix vendor/json-patch/ts install && npm --prefix vendor/json-patch/ts run build && yarn add json-patch@file:vendor/json-patch/ts",
    "json-patch:init":    "git submodule update --init vendor/json-patch && yarn json-patch:install",
    "json-patch:update":  "git submodule update --remote vendor/json-patch && yarn json-patch:install"
  }
}
```

### 第一次引入子模块

先手动添加子模块：

```bash
git submodule add https://github.com/wmslei/json-patch.git vendor/json-patch
```

然后一键初始化、构建并注册依赖：

```bash
yarn json-patch:init
```

之后直接按包名导入：

```ts
import { merge, Op } from 'json-patch';
```

### 后续更新子模块

```bash
yarn json-patch:update
```

---

## Python 后端

### 方式一：sys.path（最简单）

```python
import sys
sys.path.insert(0, 'vendor/json-patch/python')

from json_patch_merge import merge
```

适合脚本或原型，路径需相对于脚本执行目录。

### 方式二：pip install -e（推荐用于服务）

```bash
pip install -e vendor/json-patch/python
```

安装为可编辑包，之后直接导入，无需 sys.path 修改：

```python
from json_patch_merge import merge
```

### 方式三：在 requirements.txt 中声明

```
-e ./vendor/json-patch/python
```

---

## 团队协作

克隆含子模块的主项目时：

```bash
git clone --recurse-submodules https://github.com/wmslei/your-project.git
```

忘记带 `--recurse-submodules` 时补救：

```bash
git submodule update --init --recursive
```

拉取子模块新版本时：

```bash
git submodule update --remote --merge --recursive
```

之后按各语言步骤重新安装/构建（JS 执行 `yarn install`，Python 执行 `pip install -e vendor/json-patch/python`）。

---

## 注意事项

- `ts/dist/` 和 `ts/node_modules/` 已在 `.gitignore` 中排除，子模块更新后需执行 `yarn json-patch:update` 重新构建
- 子模块指向的是一个特定 **commit**，不会自动跟随子模块仓库的最新提交，需要手动 `submodule update --remote` 并在主项目提交这个引用变更
