const SCOPE=new URL(self.registration.scope);
const FAMILY='starward:'+SCOPE.pathname+':';
const CACHE=FAMILY+'v1-20261208-mobile-star-reference';
const SHELL=[
  './','./index.html','./style.css','./manifest.webmanifest',
  './integration/nakama-sdk.js','./integration/nakama-config.mjs','./integration/nakama-adapter.mjs','./integration/nakama-ui.mjs',
  './src/app.mjs','./src/config.mjs','./src/astronomy.mjs','./src/catalog.mjs',
  './src/game.mjs','./src/world.mjs','./src/renderer.mjs','./src/audio.mjs','./src/save.mjs',
  './data/stars.mjs','./data/constellations.mjs','./data/encyclopedia.mjs','./data/emblems.mjs',
  './assets/wand.webp','./assets/icon-192.png','./assets/icon-512.png','./assets/icon-mask-512.png'
];
self.addEventListener('install',event=>event.waitUntil(
  caches.open(CACHE).then(cache=>cache.addAll(SHELL))
));
self.addEventListener('activate',event=>event.waitUntil(
  caches.keys().then(names=>Promise.all(names.filter(name=>name.startsWith(FAMILY)&&name!==CACHE).map(name=>caches.delete(name)))).then(()=>self.clients.claim())
));
self.addEventListener('fetch',event=>{
  const request=event.request, url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==SCOPE.origin||!url.pathname.startsWith(SCOPE.pathname))return;
  if(request.mode==='navigate'&&(url.pathname===SCOPE.pathname||url.pathname===SCOPE.pathname+'index.html')){
    event.respondWith(caches.open(CACHE).then(c=>c.match('./index.html')).then(index=>index||fetch(request)));
    return;
  }
  event.respondWith(caches.open(CACHE).then(c=>c.match(request)).then(cached=>cached||fetch(request)));
});
