import jwt from 'jsonwebtoken'

// Google publishes the verification certificates. No private service account is needed.
const certificates='https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
export function firebaseAuth(env=process.env,request=fetch,live=false){
  if(env.FIREBASE_ENABLED!=='true')return null
  const {FIREBASE_PROJECT_ID:project,FIREBASE_API_KEY:key,FIREBASE_APP_ID:app,FIREBASE_HQ_UID:hq}=env
  if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project||'')||!/^[-_a-zA-Z0-9]{39}$/.test(key||'')||
    !/^1:\d+:web:[a-f0-9]+$/.test(app||'')||((live||hq)&&!/^[-_a-zA-Z0-9]{1,128}$/.test(hq||'')))
    throw Error('Configure Firebase web sign-in and the provider UID')
  const origin='https://securetoken.google.com/'+project
  let keys={},expires=0,pending
  async function refresh(){
    const response=await request(certificates,{signal:AbortSignal.timeout(4500),redirect:'error'})
    if(!response.ok)throw Error('Certificate service unavailable')
    keys=await response.json()
    const age=Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1]??300)
    expires=Date.now()+Math.min(3600,Math.max(0,age-Number(response.headers.get('age')||0)))*1000
  }
  async function authenticate(header){
    const raw=/^Bearer ([\w.-]{1,8192})$/.exec(header||'')?.[1]
    if(!raw)return null
    const meta=jwt.decode(raw,{complete:true})?.header
    if(meta?.alg!=='RS256'||!/^[-\w]{1,128}$/.test(meta.kid||''))return null
    if(Date.now()>=expires)await (pending??=refresh().finally(()=>{pending=null}))
    if(!Object.hasOwn(keys,meta.kid))return null
    try{
      const c=jwt.verify(raw,keys[meta.kid],{algorithms:['RS256'],issuer:origin,audience:project})
      const now=Math.floor(Date.now()/1000)
      if(c.aud!==project||typeof c.sub!=='string'||!c.sub||c.sub.length>128||
        ![c.exp,c.iat,c.auth_time].every(Number.isSafeInteger)||c.iat>now||c.auth_time>c.iat||
        c.auth_time<now-300||c.exp>c.iat+3600||c.email_verified!==true||
        c.firebase?.sign_in_provider!=='google.com'||c.firebase.tenant)return null
      return {uid:c.sub,expires:c.exp*1000}
    }catch{return null}
  }
  return {origin,hq,authenticate,project,key,app}
}

export function firebasePage(res,html,{project,key,app,hq}){
  const domain='https://'+project+'.firebaseapp.com'
  res.set('Cross-Origin-Opener-Policy','same-origin-allow-popups')
  res.set('Content-Security-Policy',[
    "default-src 'self'","object-src 'none'","frame-ancestors 'none'","base-uri 'none'","form-action 'self'",
    "script-src 'self' https://www.gstatic.com/firebasejs/ https://apis.google.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com","font-src 'self' https://fonts.gstatic.com",
    'frame-src '+domain+' https://accounts.google.com',
    "connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://apis.google.com "+domain
  ].join('; '))
  // Only public Firebase Web identifiers reach the sign-in page. Values are allowlisted above.
  return res.send(html.replace('<body>','<body '+(hq?'':'data-enroll ')+'data-project="'+project+'" data-key="'+key+'" data-app="'+app+'">'))
}
