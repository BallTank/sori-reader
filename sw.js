const version='sori-app-8'
// Android Web Share Target. Consume the POST locally without forwarding it.
self.addEventListener('fetch',e=>{
 if(e.request.method!=='POST'||e.request.url!==new URL('receive',self.registration.scope).href)return
 e.respondWith((async()=>{
  const dest=new URL('./',self.registration.scope)
  try{
   const form=await e.request.formData()
   const files=form.getAll('books').filter(f=>f instanceof File&&/\.(pdf|epub|txt|azw3?|mobi|kfx|mbpv2|docx|srt|html?|md)$/i.test(f.name))
   if(!files.length&&form.get('text'))files.push(new File([String(form.get('text'))],'공유한 글.txt',{type:'text/plain'}))
   if(!files.length)throw Error()
   const id=crypto.randomUUID(),cache=await caches.open('sori-inbox')
   const data=new FormData()
   for(const f of files)data.append('books',f)
   await cache.put(new URL('inbox/'+id,dest),new Response(data))
   dest.searchParams.set('share',id)
  }catch{dest.searchParams.set('share','error')}
  return Response.redirect(dest.href,303)
 })())
})
self.addEventListener('install',e=>e.waitUntil(caches.open(version).then(c=>c.addAll(['./','index.html','app.js?v=8','translation.js?v=8','epub.js','mobile.js','gemma.js','icons.js','style.css?v=8','scene.svg','read.js','voice.js','icon192.png','icon512.png','manifest.webmanifest','vendor/lamejs.js','vendor/helper.js','vendor/ort.wasm.min.mjs','vendor/ort-wasm-simd-threaded.mjs','vendor/ort-wasm-simd-threaded.wasm','vendor/kokoro.web.js','vendor/zip.js','vendor/mobi.js','vendor/pdf.min.mjs','vendor/pdf.worker.min.mjs'].map(path=>new Request(path,{cache:'reload'})))).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('sori-app-')&&k!==version)await caches.delete(k);await clients.claim()})()))
self.addEventListener('fetch',e=>{
 const req=e.request
 if(req.method!=='GET'||!req.url.startsWith(self.registration.scope))return
 e.respondWith((async()=>{
  const c=await caches.open(version)
  const cached=await c.match(req)
  if(cached)return cached
  const response=await fetch(req)
  if(response.ok&&req.url.startsWith(self.registration.scope+'vendor/mt/')&&!req.url.endsWith('.gz')){
   await c.put(req,response.clone()).catch(()=>{})
  }
  return response
 })())
})
