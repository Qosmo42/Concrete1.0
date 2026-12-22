import type { CapacitorConfig } from '@capacitor/cli';

// Only override with a remote URL when CAP_SERVER_URL is explicitly provided
// for live-reload debugging; production APKs bundle dist/ locally so the app
// always opens cleanly without a white screen even if the LAN server is offline.
const serverUrl = process.env.CAP_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: 'com.bigbossdigital.leadtracker',
  appName: 'Big Boss Digital Marketing',
  webDir: 'dist',
  server: {
    ...(serverUrl ? { url: serverUrl } : {}),
    cleartext: true,
    androidScheme: 'http',
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
