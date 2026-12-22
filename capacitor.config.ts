const config = {
  appId: 'com.yubooks.reader',
  appName: 'YuBooks',
  webDir: 'dist',
  server: {
    hostname: 'localhost',
    androidScheme: 'https',
    iosScheme: 'capacitor',
    allowNavigation: [
      'ais-pre-xsmosav7u4mgt6tudpfjzl-54786197415.us-east5.run.app',
      '*.run.app',
      'accounts.google.com',
      '*.google.com',
      '*.googleusercontent.com',
      '*.firebaseapp.com',
    ],
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      backgroundColor: '#07070b',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#07070b',
    },
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    contentInset: 'automatic',
    allowsLinkPreview: false,
    scrollEnabled: true,
    preferredContentMode: 'mobile',
    backgroundColor: '#07070b',
    webContentsDebuggingEnabled: false,
  },
};

export default config;
