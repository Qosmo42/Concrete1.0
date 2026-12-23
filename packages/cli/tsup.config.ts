import { defineConfig } from 'tsup'

/**
 * 发布打包：workspace 包（@fapi/*）与 UI 静态资源全部并入 fapi 单包；
 * 第三方运行时依赖保持 external（作为 fapi 的 dependencies 正常安装）。
 */
export default defineConfig({
  entry: ['src/bin.ts', 'src/main.ts', 'src/define-config.ts', 'src/vite-plugin.ts'],
  format: ['esm', 'cjs'],
  target: 'node20',
  platform: 'node',
  dts: true,
  clean: true,
  sourcemap: false,
  splitting: false,
  external: [
    /^node:/,
    '@apidevtools/swagger-parser',
    'commander',
    'express',
    'jiti',
    'js-yaml',
    'picocolors',
    'prompts',
    'vite',
    'zod',
  ],
})
