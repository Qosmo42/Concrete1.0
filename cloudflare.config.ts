import {defineConfig} from 'cf/config';
export default defineConfig({worker:{name:'web-data-workbench',entrypoint:'./worker.mjs',compatibilityDate:'2026-12-20',compatibilityFlags:['nodejs_compat']}});
