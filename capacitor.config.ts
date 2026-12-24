import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kvilletrainer.app', // change to something unique to you if Xcode says it's taken
  appName: 'K-Ville',
  webDir: 'dist',
  backgroundColor: '#000d2e',
  ios: {
    contentInset: 'never',
    backgroundColor: '#000d2e',
    scrollEnabled: true,
  },
};

export default config;
