import {createHmac,randomBytes} from 'node:crypto'
import bcrypt from 'bcryptjs'
import {rateLimit} from 'express-rate-limit'
import z from 'zod'
import {cookie,base,production} from '../config.js'
import {digest,equal} from './tokens.js'
import {audit,lock} from '../loyalty/business.js'
import {sharedStore} from './limits.js'

export function otp(secret,step){
  const counter=Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const bytes=createHmac('sha1',Buffer.from(secret,'hex')).update(counter).digest()
  return String((bytes.readUInt32BE(bytes[19]&15)&0x7fffffff)%1000000).padStart(6,'0')
}
const sessionName=role=>'phirse_'+role
const csrf=token=>digest('csrf:'+token)
function sessionId(req,token){
  const {supabase:auth,clerk}=req.app.locals
  const firebase=req.app.locals.firebase
  if(firebase)return digest(['firebase',firebase.origin,firebase.hq,token].join(':'))
  if(clerk)return digest(['clerk',clerk.issuer,req.principal.uid,req.principal.sid,token].join(':'))
  return digest(auth?'supabase:'+auth.origin+':'+auth.hq+':'+token:token)
}
async function clerkAccess(req,res,role){
  const clerk=req.app.locals.clerk
  if(!clerk)return true
  try{req.principal=await clerk.authenticate(req.get('authorization'))}
  catch{res.status(503).json({error:'Sign-in service unavailable. Try again shortly.'});return false}
  if(!req.principal){
    res.status(401).json({error:'Sign in to continue.'})
    return false
  }
  if(role==='hq'&&(!clerk.hq||req.principal.uid!==clerk.hq||!req.principal.mfa)){
    const error=req.principal.uid===clerk.hq?'Enable two-step verification in your account and sign in again.':'This account does not have provider access.'
    res.status(403).json({error})
    return false
  }
  return true
}
async function issue(q,res,role,id,expires){
  const token=randomBytes(32).toString('base64url')
  const maxAge=expires?expires-Date.now():(role==='hq'?4:12)*3600000
  if(maxAge<=0)throw Error('Session expired')
  await q.all('DELETE FROM sessions WHERE expires<=?',[Date.now()])
  await q.all('INSERT INTO sessions(sid,role,shop_id,expires) VALUES(?,?,?,?)',[sessionId(res.req,token),role,id,Date.now()+maxAge])
  res.cookie(sessionName(role),token,{...cookie,maxAge})
  return {role,id,csrf:csrf(token)}
}
export async function portalSession(db,req,role){
  const token=req.cookies[sessionName(role)]
  return token&&db.one('SELECT * FROM sessions WHERE sid=? AND role=? AND expires>?',
    [sessionId(req,token),role,Date.now()])
}
export function protect(db,hqOnly=false){
  return async(req,res,next)=>{
    const role=hqOnly||req.get('X-Portal')==='hq'?'hq':'owner'
    if(!await clerkAccess(req,res,role))return
    const token=req.cookies[sessionName(role)]
    const row=await portalSession(db,req,role)
    if(!row)return res.status(401).json({error:'Sign in to continue.'})
    if(req.method!=='GET'&&!equal(req.get('X-CSRF')||'',csrf(token)))return res.status(403).json({error:'Refresh and try again.'})
    req.operator=role==='hq'
    req.owned=row.shop_id
    req.sid=row.sid
    req.csrf=csrf(token)
    next()
  }
}
const password=z.string().min(12).max(72).refine(v=>Buffer.byteLength(v)<=72)
const login=z.object({password,code:z.string().trim().min(6).max(40)})
const owner=z.object({password,id:z.string().max(48).optional(),invite:z.string().max(100).optional(),key:z.string().max(100).optional()})
const remote=z.object({email:z.string().trim().max(254).email(),password:z.string().min(1).max(1024)})
export function identity(app,db){
  const firebase=app.locals.firebase
  const auth=firebase||app.locals.supabase
  const clerk=app.locals.clerk
  app.use('/api/auth',(req,res,next)=>{
    const origin=req.get('origin')
    if(req.get('sec-fetch-site')==='cross-site'||production&&origin&&origin!==base)return res.status(403).json({error:'Open this site directly.'})
    next()
  })
  const fail=res=>res.status(401).json({error:'Check your details or request a new invite.'})
  app.use('/api/auth',rateLimit({...sharedStore(db,'portal'),limit:8,windowMs:900000,skipSuccessfulRequests:true,message:{error:'Wait 15 minutes and retry.'}}))
  if(auth)app.use('/api/auth',async(req,res,next)=>{
    if(req.method!=='POST')return next()
    const credentials=firebase?[req.get("authorization")]:[remote.parse(req.body).email,req.body.password]
    try{req.principal=await auth.authenticate(...credentials)}
    catch{return res.status(503).json({error:'Sign-in service unavailable. Please try again.'})}
    if(!req.principal)return fail(res)
    next()
  })
  app.post('/api/auth/hq',async(req,res)=>{
    if(clerk){
      if(!await clerkAccess(req,res,'hq'))return
      return res.json(await db.tx(async q=>{
        await audit(q,'Provider signed in via Clerk')
        return issue(q,res,'hq',null)
      }))
    }
    if(firebase&&!firebase.hq&&!production){
      // A locally verified identity can display its own UID. Only the operator can approve it in configuration.
      return res.status(403).json({uid:req.principal.uid})
    }
    const {HQ_PASSWORD_HASH:hash,HQ_TOTP_HEX:seed,HQ_RECOVERY_HASHES:codes}=process.env
    if((!auth&&!hash)||!seed||!codes)return res.status(503).json({error:'Provider setup required. Run npm run hq locally and load the private settings.'})
    const {password,code}=(firebase?login.pick({code:true}).strict():auth?login.pick({code:true}):login.strict()).parse(req.body)
    const step=Math.floor(Date.now()/30000)
    let proof=''
    if(auth?req.principal.uid===auth.hq:await bcrypt.compare(password,hash)){
      const hit=[step-1,step,step+1].find(n=>equal(otp(seed,n),code))
      if(hit)proof=digest('step:'+seed+hit)
      else {
        const recovery=createHmac('sha256',Buffer.from(seed,'hex')).update(code).digest('hex')
        if(codes.split(',').some(v=>equal(v,recovery)))proof=recovery
      }
    }
    const result=await db.tx(async q=>{
      if(!proof||!await q.one('INSERT INTO used_codes(proof,at) VALUES(?,?) ON CONFLICT DO NOTHING RETURNING proof',[proof,Date.now()])){
        await audit(q,'Provider login refused')
        return null
      }
      await audit(q,'Provider signed in')
      return issue(q,res,'hq',null,req.principal?.expires)
    })
    result?res.json(result):fail(res)
  })
  app.post('/api/auth/owner',async(req,res)=>{
    if(!await clerkAccess(req,res,'owner'))return
    const {id,password,invite,key}=(clerk||firebase?owner.pick({id:true,invite:true}).strict():auth?owner.omit({password:true}):owner).parse(req.body)
    if(!id&&!invite&&!key)return fail(res)
    // The existing external-owner column carries only a provider-scoped digest.
    const subject=clerk?digest('clerk-owner:'+clerk.issuer+':'+req.principal.uid):auth&&digest('owner:'+auth.origin+':'+req.principal.uid)
    const hash=!auth&&!clerk&&(invite||key)?await bcrypt.hash(password,12):null
    const result=await db.tx(async q=>{
      const s=await q.one('SELECT * FROM shops WHERE '+(invite?'invite_hash=?':key?'owner_hash=?':'id=?')+lock(db),
        [invite?digest('invite:'+invite):key?digest('owner:'+key):id])
      if(!s||invite&&Number(s.invite_expiry)<=Date.now())return null
      if(invite||key){
        await q.all('UPDATE shops SET password_hash=?,supabase_owner=?,owner_hash=NULL,invite_hash=NULL,invite_expiry=NULL WHERE id=?',[hash,subject||null,s.id])
        await q.all("DELETE FROM sessions WHERE shop_id=? AND role='owner'",[s.id])
        await audit(q,firebase?'Google owner linked':clerk?'Clerk owner linked':auth?'Supabase owner linked':'Owner password set',s.id,'owner')
      }else if(auth||clerk?s.supabase_owner!==subject:!s.password_hash||!await bcrypt.compare(password,s.password_hash))return null
      return issue(q,res,'owner',s.id,req.principal?.expires)
    })
    result?res.json(result):fail(res)
  })
  app.post('/api/signout',protect(db),async(req,res)=>{
    await db.all('DELETE FROM sessions WHERE sid=?',[req.sid])
    if(req.operator)await audit(db,'Provider signed out')
    res.clearCookie(sessionName(req.operator?'hq':'owner'),cookie).json({ok:true})
  })
}
