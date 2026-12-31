// 弹出 macOS 自带的选文件夹窗口（里面可以新建文件夹）：osascript -l JavaScript folder.jxa.js <说明> [从哪里开始]
// 选好输出路径，取消输出空
ObjC.import('AppKit')
function run([prompt, start]) {
  // 先把自己变成前台程序，不然窗口会被浏览器挡住
  const app = $.NSApplication.sharedApplication
  app.setActivationPolicy(1)
  app.finishLaunching
  app.activateIgnoringOtherApps(true)
  const me = Application.currentApplication()
  me.includeStandardAdditions = true
  try { return String(me.chooseFolder({ withPrompt: prompt, ...(start ? { defaultLocation: Path(start) } : {}) })) } catch (err) {
    if (err.errorNumber === -128) return '' // 用户点了取消
    throw err
  }
}
