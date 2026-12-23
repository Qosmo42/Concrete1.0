import { defineConfig } from 'vite'
import { fApiMock } from 'fapi-cli/vite-plugin'

export default defineConfig({
  // ui: true —— 随 dev server 同步启动调试工作台（复用 fapi.config.ts 的 ui.port）；
  // 也可以省略，仅保留角标（工作台未启动时角标自动隐藏）
  plugins: [fApiMock({ open: 'badge', ui: true })],
})
