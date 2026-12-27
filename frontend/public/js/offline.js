import {choose} from './localize.js'
export async function offline(token){
  const b=document.querySelector('#keep-qr')
  if(!('serviceWorker' in navigator)||!window.caches){b.hidden=true;return}
  const url='/c/'+token,qr=url+'/qr.png'
  const cache=await caches.open('phirse-private-v1')
  let saved=!!(await cache.match(url))
  function label(){
    b.textContent=saved?choose('Remove offline QR','ಆಫ್‌ಲೈನ್ QR ತೆಗೆದುಹಾಕಿ','ऑफ़लाइन QR हटाएँ'):choose('Save QR offline','QR ಉಳಿಸಿ','QR ऑफ़लाइन रखें')
  }
  label()
  b.onclick=async()=>{
    b.disabled=true
    try{
      if(saved){await cache.delete(url);await cache.delete(qr)}
      else{
        await navigator.serviceWorker.register('/qr-worker.js',{scope:'/c/'})
        await navigator.serviceWorker.ready
        const image=await fetch(qr)
        if(!image.ok||image.headers.get('content-type')!=='image/png')throw Error()
        await cache.put(qr,image)
        const title=choose('Offline · Show this QR at checkout','ಆಫ್‌ಲೈನ್ · QR ತೋರಿಸಿ','ऑफ़लाइन · यह QR दिखाएँ')
        const html='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Phirse</title><body style="text-align:center;font:18px system-ui;background:#fff9ef;padding:8vh 10px"><h2>'+title+'</h2><img width="280" alt="QR" src="'+qr+'"><p><a href="'+url+'">↻ '+choose('Reconnect to see stamps','ಮುದ್ರೆಗಳಿಗೆ ಮರುಸಂಪರ್ಕಿಸಿ','स्टैम्प देखने के लिए फिर जुड़ें')+'</a></p>'
        await cache.put(url,new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'}}))
      }
      saved=!saved;label()
    }catch{b.textContent='Unavailable. Try again.'}finally{b.disabled=false}
  }
}
