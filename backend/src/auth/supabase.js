import z from 'zod'

// A dedicated hosted Supabase project authenticates the two management portals.
// Auth grants identity only. Cafe membership and provider access stay server-side.
export function supabaseAuth(env=process.env,send=fetch){
  const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:key,SUPABASE_HQ_USER_ID:hq}=env
  if(env.SUPABASE_AUTH_ENABLED==='false')return null
  if(!env.SUPABASE_AUTH_ENABLED&&!url&&!key&&!hq)return null
  if(env.SUPABASE_AUTH_ENABLED&&env.SUPABASE_AUTH_ENABLED!=='true')throw Error('Invalid SUPABASE_AUTH_ENABLED')
  if(!z.uuid().safeParse(hq).success)throw Error('Set SUPABASE_HQ_USER_ID to a confirmed provider UUID.')
  const {origin,authenticate}=supabaseClient(url,key,send)
  return {origin,hq:hq.toLowerCase(),authenticate}
}
export function supabaseClient(url,key,send=fetch){
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url||'')||
    !/^sb_publishable_[\w-]+$/.test(key||''))throw Error('Check SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.')
  const origin=new URL(url).origin
  async function call(path,method,token,body){
    return send(origin+'/auth/v1/'+path,{method,redirect:'error',signal:AbortSignal.timeout(6000),
      headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
      body:body&&JSON.stringify(body)})
  }
  async function authenticate(email,password){
    const response=await call('token?grant_type=password','POST',null,{email,password})
    if([400,422].includes(response.status))return null
    if(!response.ok)throw Error('Supabase authentication unavailable')
    const {access_token:token,expires_in:seconds}=await response.json()
    if(!token||!Number.isInteger(seconds)||seconds<=0)throw Error('Missing Supabase session')
    const expires=Date.now()+Math.min(3600,seconds)*1000
    try{
      const check=await call('user','GET',token)
      if(!check.ok)return null
      const user=await check.json()
      if(!user.email_confirmed_at||user.is_anonymous||!z.uuid().safeParse(user.id).success||
        user.email?.toLowerCase()!==email.toLowerCase())return null
      return {uid:user.id,expires}
    }finally{
      // Dispose of just this exchange's refresh session. Phirse issues a
      // separate short-lived, revocable HttpOnly cookie after authorization.
      const logout=await call('logout?scope=local','POST',token)
      if(!logout.ok)throw Error('Supabase session cleanup failed')
    }
  }
  async function register(email,password){
    const response=await call('signup','POST',null,{email,password})
    if(!response.ok)throw Error('Supabase registration unavailable')
    const {access_token:token}=await response.json()
    if(token)await call('logout?scope=local','POST',token)
    return !token
  }
  return {origin,authenticate,register}
}
