import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'xyz.ovochat.lovelo',
  appName: 'LOVELO',
  webDir: 'dist/android-web',
  server: {
    androidScheme: 'https',
    allowNavigation: ['ovochat.xyz'],
  },
  plugins: {
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#FFFFFF',
      overlaysWebView: false,
    },
    SplashScreen: {
      launchShowDuration: 350,
      backgroundColor: '#FFF9F7',
      showSpinner: false,
    },
    LocalNotifications: {
      iconColor: '#D96B8A',
    },
  },
};

export default config;
