// First-party diagnostics. Discard messages, raw stacks, query strings and page URLs.
;(()=>{
  const seen=new Set()
  const origin=location.origin
  function send(url,kind,line=0,column=0){
    if(seen.size>=3||!url||!url.startsWith(origin+'/'))return
    const file=url.slice(origin.length+1).split(/[?#]/,1)[0]
    if(!/^(?:scanner|js\/(?:(?:reviews|dashboard)\/)?[a-z-]+)\.js$/.test(file))return
    const key=file+':'+kind+':'+line
    if(seen.has(key))return
    seen.add(key)
    fetch('/api/monitoring/browser-errors',{
      method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',keepalive:true,
      headers:{'Content-Type':'application/json'},body:JSON.stringify({file,kind,line,column})
    }).catch(()=>{})
  }
  window.addEventListener('error',event=>{
    if(event.target instanceof HTMLScriptElement)return send(event.target.src,'ScriptLoadError')
    const name=event.error?.name
    send(event.filename,['TypeError','ReferenceError','RangeError','SyntaxError'].includes(name)?name:'Error',
      event.lineno,event.colno)
  },true)
  window.addEventListener('unhandledrejection',event=>{
    const stack=event.reason?.stack
    if(typeof stack!=='string')return
    for(const frame of stack.slice(0,4096).split('\n')){
      const hit=frame.match(/(https?:\/\/[^\s()]+\.js(?:\?[^()\s]*)?):(\d+):(\d+)\)?$/)
      if(hit?.[1].startsWith(origin+'/js/')){
        send(hit[1],'UnhandledRejection',Number(hit[2]),Number(hit[3]))
        break
      }
    }
  })
})()
