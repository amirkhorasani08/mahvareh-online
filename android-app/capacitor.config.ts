import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mahvareh.watchtv',
  appName: 'Mahvareh Online',
  webDir: 'www',
  server: {
    // Keep the WebView on the bundled UI; stream/playlist traffic goes
    // directly to the public hosts exactly like the web version.
    androidScheme: 'https',
  },
  android: {
    // Streams are https; no cleartext needed.
    allowMixedContent: false,
    // WebView background before first paint: app bg, no white flash
    // between the splash and the UI.
    backgroundColor: '#0d0d0f',
  },
};

export default config;
