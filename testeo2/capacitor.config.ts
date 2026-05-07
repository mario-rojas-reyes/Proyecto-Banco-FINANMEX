import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.finanmex.app',
  appName: 'Finanmex',
  webDir: 'dist/testeo2/browser',
  server: {
    androidScheme: 'http',
    cleartext: true,       // <--- ¡ESTA LÍNEA ES VITAL!
    allowNavigation: ['*']
  }
};

export default config;