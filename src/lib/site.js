// Faino on the web.
// SITE_ORIGIN: where the guide and the privacy policy are published: the Faino website (apps/discovery-web/),
// at /extension/guide/ and /privacy. Guide source: apps/discovery-web/content/extension/guide/. URLs: docs/官网/Faino-官网-托管.md.
// DISCOVERY_ORIGIN: the discovery website (apps/discovery-web/), with the membership entry at /membership.
// Links into the discovery website carry ?from=extension, so its waiting list can see where people came from.
export const SITE_ORIGIN = 'https://www.faino.place';
export const DISCOVERY_ORIGIN = 'https://www.faino.place';
const BUNDLED = { '': 'privacy.html', privacy: 'privacy.html', guide: 'guide.html' };
const PATHS = { '': '/extension', privacy: '/privacy', guide: '/extension/guide/' };

export function siteURL(page = '', language = 'zh') {
  // The guide shows one language at a time (English unless the address ends in #zh).
  const hash = language === 'en' ? '#en' : '#zh';
  if (SITE_ORIGIN) return `${SITE_ORIGIN}${PATHS[page] ?? PATHS['']}${hash}`;
  return chrome.runtime.getURL(BUNDLED[page] ?? 'privacy.html') + hash;
}

export function discoveryURL(path = '') {
  return `${DISCOVERY_ORIGIN}/${path}${path.includes('?') ? '&' : '?'}from=extension`;
}
