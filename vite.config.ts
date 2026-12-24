import fs from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

function protectedIcons(): Plugin {
  return {
    name: 'protected-icons',
    configureServer(server) {
      server.middlewares.use('/icons', (req, res, next) => {
        const name = path.basename(req.url || '')
        const filePath = path.join(server.config.root, 'protected', 'icons', name)
        if (!name.endsWith('.jpg') || !fs.existsSync(filePath)) {
          next()
          return
        }
        res.setHeader('Content-Type', 'image/jpeg')
        fs.createReadStream(filePath).pipe(res)
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), protectedIcons()],
  build: {
    outDir: 'app-build',
    emptyOutDir: true,
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
})
