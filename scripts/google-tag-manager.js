import { getConfigValue } from './configs.js';

let gtmInjected = false;
let gtagInjected = false;

function ensureDataLayer() {
  window.dataLayer = window.dataLayer || [];
}

/**
 * Loads the Google Tag Manager container (dynamic equivalent of the official head snippet).
 * Uses config key `google-tag-manager` (GTM container ID): read from localStorage
 * {@link LOCAL_SITE_CONFIG_KEY} first, else configs.json (then cached under that key).
 * @returns {Promise<void>}
 */
export async function loadGTM() {
  if (gtmInjected) return;

  const gtmId = await getConfigValue('google-tag-manager');
  if (!gtmId) return;

  gtmInjected = true;
  ensureDataLayer();
  window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${gtmId}`;
  document.head.appendChild(script);
}

/**
 * Loads gtag.js and runs the default GA4 config.
 * Uses config key `google-tag-analytics` (GA4 measurement ID); same localStorage cache
 * as GTM via {@link LOCAL_SITE_CONFIG_KEY}.
 * @returns {Promise<void>}
 */
export async function loadGoogleAnalytics() {
  if (gtagInjected) return;

  const measurementId = await getConfigValue('google-tag-analytics');
  if (!measurementId) return;

  gtagInjected = true;
  ensureDataLayer();
  function gtag(...args) {
    window.dataLayer.push(args);
  }
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', measurementId);

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
  document.head.appendChild(script);
}

/**
 * Loads GTM and the standalone GA4 gtag.js integration.
 * @returns {Promise<void>}
 */
export async function loadGoogleTagManagerAndAnalytics() {
  await loadGTM();
  await loadGoogleAnalytics();
}
