// Limited by its registration scope to customer cards. Never caches API responses or staff pages.
self.addEventListener('install',()=>self.skipWaiting())
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url)
  if(e.request.method!=='GET'||url.origin!==self.location.origin||!/^\/c\/[\w.-]+(?:\/qr\.png)?$/.test(url.pathname))return
  e.respondWith(fetch(e.request).catch(async()=>{
    const saved=await caches.open('phirse-private-v1')
    return await saved.match(url.pathname)||new Response('Connect to open your card.',{status:503})
  }))
})
