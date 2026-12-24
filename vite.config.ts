import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => ({
  base: process.env.BASE_PATH || (mode === 'production' ? '/fraude/' : '/'),
  plugins: [react(), tailwindcss()],
}))
