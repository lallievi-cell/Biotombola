const CACHE='biotombola-shell-2026-34';
const ROOT=new URL('./',self.registration.scope);
const assets=['./','index.html','manifest.webmanifest','assets/app-icon.svg','assets/hero-print.svg','assets/biotombola-hero.webp','assets/finale-print.svg','assets/science-atlas.svg','assets/science-reactor.webp','assets/science-liquid.webp','assets/science-monitor.webp','assets/science-quality.webp','assets/science-assay.webp','assets/science-team.webp','assets/science-culture.webp','assets/science-filter.webp','assets/science-report.webp','assets/science-cell.webp','assets/science-dna.webp','assets/science-vector.webp','assets/science-coffee.webp','assets/science-release.webp','assets/source-sans-3.woff2','assets/fraunces-variable.ttf','assets/ui-primary.webp','assets/ui-secondary.webp','assets/ui-input.webp','assets/ui-table.webp','assets/ui-table-v2.webp','assets/ui-felt.webp','assets/ui-nav-raster.webp','assets/ui-brand-plaque.webp','assets/ui-marker.webp','assets/ui-divider.webp','assets/qrcode.min.js','assets/ui-icons.svg','assets/ink-grid.svg','assets/ticket-stock.svg','assets/award-seal.svg',...Array.from({length:6},(_,i)=>'assets/prize-'+(i+1)+'.svg')];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(async cache=>{await cache.addAll(assets);await cache.add('assets/biotombola-logo-hd.webp').catch(()=>{});await cache.add('assets/biotombola-ball.webp').catch(()=>{});await cache.add('assets/biotombola-button.webp').catch(()=>{});await cache.add('assets/biotombola-ticket.webp').catch(()=>{});await Promise.all(Array.from({length:6},(_,i)=>cache.add('assets/prize-'+(i+1)+'.webp').catch(()=>{})));})));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('biotombola-shell-')&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',event=>{
  const req=event.request,u=new URL(req.url);
  if(req.method!=='GET'||u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname))return;
  if(req.mode==='navigate'){
    event.respondWith((async()=>{try{const response=await fetch(req);if(response.ok){const cache=await caches.open(CACHE);await cache.put(new URL('index.html',ROOT),response.clone());}return response;}catch{const saved=await caches.match(new URL('index.html',ROOT));return saved||Response.error();}})());return;
  }
  if(!u.pathname.startsWith(new URL('assets/',ROOT).pathname))return;
  event.respondWith((async()=>{try{const response=await fetch(req);if(response.ok){const cache=await caches.open(CACHE);await cache.put(req,response.clone());}return response;}catch{return await caches.match(req)||Response.error();}})());
});
