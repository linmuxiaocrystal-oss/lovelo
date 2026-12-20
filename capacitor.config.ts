import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'xyz.ovochat.lovelo',
  appName: 'LOVELO',
  webDir: 'dist/client',
  server: {
    url: 'https://ovochat.xyz/lovelo/',
    androidScheme: 'https',
    allowNavigation: ['ovochat.xyz'],
    errorPath: 'offline.html',
  },
  plugins: {
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#FFFFFF',
      overlaysWebView: false,
    },
    SplashScreen: {
      launchShowDuration: 700,
      backgroundColor: '#FFF9F7',
      showSpinner: false,
    },
  },
};

export default config;
