# 余光 · GlanceBar 1.0.3 安装程序

Windows x64 单用户安装版，使用 Inno Setup 6.7.3 构建。安装器源码按 GPL-3.0-or-later 发布。请使用同一版本的源码和 Windows 运行包。

## 安装与卸载

双击 `GlanceBar-1.0.3-Setup-x64.exe`，安装到当前用户的 `%LOCALAPPDATA%\Programs\GlanceBar`。安装完成后自动启动，在任务栏右侧显示。可从开始菜单重新打开。安装程序不主动开启开机启动，已有的同路径启动项继续生效。

如果已有更高版本，交互安装会询问是否替换。请先退出其他目录中的余光或 BatteryHub，避免单实例冲突。安装版与原有程序共用部分设置及电量历史。

在 Windows 设置的「应用 → 已安装的应用」中搜索 GlanceBar 即可卸载。卸载会移除程序、快捷方式及指向该安装路径的启动项，保留用户设置、电量历史和额度缓存。手动配置了 Claude Code 状态栏的用户，在安装路径变化或卸载后，请同步调整状态栏命令。

## 重新打包

1. 解压安装器源码包，在含 `installer` 和 `res` 的目录中打开 PowerShell。
2. 把 `GlanceBar-1.0.3-win-x64.zip` 放在该目录，使用随附的 `SHA256SUMS.txt` 核对文件。
3. 使用 Inno Setup 6.7.3 的 `ISCC.exe` 编译。以下命令假设编译器在 PATH 中。

```powershell
Expand-Archive -LiteralPath .\GlanceBar-1.0.3-win-x64.zip -DestinationPath .\build\payload
ISCC.exe .\installer\GlanceBar.iss
```

输出文件在 `dist` 目录。安装包未进行数字签名。
