import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.scriptoria.app',
  appName: 'Scriptoria',
  webDir: 'www/browser',
  android: { backgroundColor: '#f7f3ed' },
  // All existing offline connections use 'no-encryption'. Do not initialize
  // the plugin's unused encrypted passphrase vault/Android Keystore at boot.
  // This does not change the database format or delete existing preferences.
  plugins: { CapacitorSQLite: { androidIsEncryption: false } },
  // OneSignal owns the native notification callbacks. Letting Capacitor also
  // handle them can duplicate delivery/open events on iOS.
  ios: { handleApplicationNotifications: false },
};

export default config;
