import { loadGoogleTagManagerAndAnalytics } from './google-tag-manager.js';

(async () => {
  try {
    await loadGoogleTagManagerAndAnalytics();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Google Tag Manager / Analytics failed to load:', err);
  }
})();
