// Fixed categories only. Never forward URLs, credentials, headers or customer data.
let last=0
export async function alertOperator(category){
  const url=process.env.ALERT_WEBHOOK_URL
  if(!url?.startsWith('https://')||Date.now()-last<300000)return
  last=Date.now()
  try{
    const r=await fetch(url,{method:'POST',redirect:'error',headers:{'content-type':'application/json'},
      body:JSON.stringify({text:'Phirse · '+category}),signal:AbortSignal.timeout(1800)})
    if(!r.ok)throw Error()
  }catch{console.warn('Check operator alert delivery.')}
}
