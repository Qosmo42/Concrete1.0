// Vercel entry point for the Express API. The local dev/start script remains
// src/server.js; this handler is only used by the serverless deployment.
import { assertProductionSecrets } from "../src/config/env.js";
import { connectDatabases } from "../src/config/db.js";
import { initAuth } from "../src/config/auth.js";
import { createApp } from "../src/app.js";

let appPromise = null;

async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      assertProductionSecrets();
      await connectDatabases();
      initAuth();
      return createApp();
    })().catch((error) => {
      // Let a later invocation retry after the missing env/DB issue is fixed.
      appPromise = null;
      throw error;
    });
  }
  return appPromise;
}

export default async function handler(req, res) {
  const app = await getApp();
  return app(req, res);
}
