import { createApp } from '../dist/src/bootstrap.js';

const app = await createApp();
await app.init();
export default app.getHttpAdapter().getInstance();
