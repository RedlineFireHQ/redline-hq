import type { CapacitorConfig } from '@capacitor/cli';

// The App Store build must load the live Production app, not a stale bundled
// copy or the Maple Ridge Preview environment. A deliberate override remains
// available for controlled native testing.
const hostedAppUrl =
  process.env.CAPACITOR_SERVER_URL?.trim() || 'https://redlinefirehq.com';

const config: CapacitorConfig = {
  appId: 'com.redlinehq.app',
  appName: 'Redline HQ',
  webDir: 'www',
  server: {
    url: hostedAppUrl,
    cleartext: false,
  },
};

export default config;
