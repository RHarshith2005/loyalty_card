import {createPublicKey} from 'node:crypto'
import jwt from 'jsonwebtoken'

// Only the configured instance can supply keys. Never follow a token-provided URL.
export function clerkAuth(env,request=fetch,origin=env.PUBLIC_URL,live=true){
  if(!env.CLERK_ENABLED||env.CLERK_ENABLED==='false')return null
  if(env.CLERK_ENABLED!=='true'||env.SUPABASE_AUTH_ENABLED==='true')throw Error('Select one portal identity provider.')
  if(!origin||new URL(origin).origin!==origin||live&&!origin.startsWith('https://'))throw Error('Set the exact public origin for Clerk.')
  const key=env.CLERK_PUBLISHABLE_KEY||'',hq=env.CLERK_HQ_USER_ID||''
  const match=/^pk_(test|live)_([a-zA-Z0-9_-]+={0,2})$/.exec(key)
  if(!match||live&&match[1]!=='live')throw Error('Set a valid Clerk publishable key for this environment.')
  const host=Buffer.from(match[2],'base64url').toString()
  if(!/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}\$$/.test(host))throw Error('Invalid Clerk frontend API host.')
  if(hq&&!/^user_[a-zA-Z0-9]+$/.test(hq)||live&&!hq)throw Error('Set CLERK_HQ_USER_ID to the provider user ID.')
  const issuer='https://'+host.slice(0,-1)
  let keys=new Map(),validUntil=0,retryAfter=0,pending
  async function refresh(){
    const response=await request(issuer+'/.well-known/jwks.json',{signal:AbortSignal.timeout(4500),redirect:'error'})
    if(!response.ok)throw Error('Clerk public keys unavailable')
    const next=new Map()
    for(const item of (await response.json()).keys){
      if(item.kty==='RSA'&&item.kid&&(!item.use||item.use==='sig')&&(!item.alg||item.alg==='RS256')){
        next.set(item.kid,createPublicKey({key:item,format:'jwk'}))
      }
    }
    if(!next.size)throw Error('Missing Clerk signing keys')
    keys=next
    validUntil=Date.now()+300000
  }
  async function authenticate(header){
    if(!header||header.length>12000||!header.startsWith('Bearer '))return null
    const token=header.slice(7)
    let parsed
    try{parsed=jwt.decode(token,{complete:true})}catch{return null}
    if(parsed?.header.alg!=='RS256'||typeof parsed.header.kid!=='string')return null
    const kid=parsed.header.kid
    if(Date.now()>=validUntil||!keys.has(kid)){
      if(!pending&&Date.now()>=retryAfter){
        retryAfter=Date.now()+10000
        pending=refresh().finally(()=>{pending=null})
      }
      await pending
    }
    if(Date.now()>=validUntil)throw Error('Clerk public keys unavailable')
    if(!keys.has(kid))return null
    let claims
    try{claims=jwt.verify(token,keys.get(kid),{algorithms:['RS256'],issuer})}
    catch{return null}
    const {sub,sid,azp,exp,nbf,iat,sts,fva}=claims
    if(azp!==origin||!Number.isInteger(exp)||!Number.isInteger(nbf)||!Number.isInteger(iat)||
       iat>Math.floor(Date.now()/1000)+5||sts&&sts!=='active'||
       typeof sub!=='string'||typeof sid!=='string'||
       !/^user_[a-zA-Z0-9]+$/.test(sub)||!/^sess_[a-zA-Z0-9]+$/.test(sid))return null
    return {uid:sub,sid,mfa:Array.isArray(fva)&&Number.isInteger(fva[1])&&fva[1]>=0}
  }
  return {key,issuer,hq,authenticate}
}

// Limit third-party sources to the two portal pages.
export function clerkPage(res,html,clerk){
  res.set('Content-Security-Policy',[
    "default-src 'self'","base-uri 'self'","object-src 'none'","frame-ancestors 'none'",
    "script-src 'self' "+clerk.issuer+" https://challenges.cloudflare.com https://*.protect.clerk.com",
    "connect-src 'self' "+clerk.issuer+" https://*.protect.clerk.com:* https://clerk-telemetry.com https://*.clerk-telemetry.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com","worker-src 'self' blob:",
    "frame-src 'self' https://challenges.cloudflare.com "+clerk.issuer,
    "img-src 'self' data: blob: https://img.clerk.com "+clerk.issuer
  ].join('; '))
  res.set('Cross-Origin-Opener-Policy','same-origin-allow-popups')
  const setup=clerk.hq?'':' data-setup-provider'
  return res.send(html.replace('<body>','<body data-clerk="'+clerk.key+'" data-clerk-host="'+clerk.issuer+'"'+setup+'>')
    .replace(/<form id="auth"[\s\S]*?<\/form>/,'<section id="auth" hidden></section>'))
}
