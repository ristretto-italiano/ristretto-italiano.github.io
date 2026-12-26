/*
  Ristretto service worker: opens the app from the cache at once, also without network, and
  fetches the page again in the background, so a new version appears at the next opening.
  The app works without this file. When the browser's own storage is damaged, everything here steps
  aside and the page comes from the network.
*/
'use strict';

const CACHE = 'ristretto-7aeaf40f04e2';
const PAGE = new URL('./', self.location.href).href;
const EXTRAS = ['manifest.webmanifest', 'favicon.svg', 'favicon-32.png', 'apple-touch-icon.png',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'].map(name => new URL(name, PAGE).href);

/* Asks the server whether there is something newer than what the browser has. */
const newest = address => fetch(address, {cache: 'no-cache'});

/* Keeps only good answers of our own address: no error page, no login page of a public wifi. */
const good = answer => answer.ok && answer.type === 'basic' && !answer.redirected;
async function keep(address, answer) {
  if (!good(answer)) return;
  const cache = await caches.open(CACHE);
  await cache.put(address, answer);
}

async function kept(address) {
  try { return await caches.match(address, {cacheName: CACHE}); } catch (error) { return null; }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const page = await newest(PAGE);
    if (!good(page)) throw new Error('page not available, the old version stays');
    await keep(PAGE, page);
    await Promise.all(EXTRAS.map(address => newest(address).then(answer => keep(address, answer)).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('ristretto-') && name !== CACHE)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  // Without the query string: chat apps add ?fbclid=… to every link they open.
  let address = event.request.url.split(/[?#]/)[0];
  if (address === PAGE + 'index.html') address = PAGE;

  if (address === PAGE) {
    const fresh = newest(PAGE);
    event.waitUntil(fresh.then(answer => keep(PAGE, answer.clone())).catch(() => {}));
    event.respondWith(kept(PAGE).then(copy => copy || fresh.catch(() => fetch(event.request))));
  } else if (EXTRAS.includes(address)) {
    event.respondWith(kept(address).then(copy => copy || fetch(event.request)));
  }
});
