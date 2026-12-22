import { defineConfig } from 'vite';

export default defineConfig({
  build: { target: 'es2022' }, // main.js üst düzey await kullanıyor (ERP verisi yüklenirken)
});
