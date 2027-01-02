import {createHmac,randomBytes} from 'node:crypto'
import {slug} from '../routes/slug.js'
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
  const {origin,hq}=req.app.locals.firebase
  return digest(['firebase',origin,hq,token].join(':'))
}
async function issue(q,res,role,id,expires){
  const token=randomBytes(32).toString('base64url')
  const maxAge=expires-Date.now()
  if(!Number.isFinite(maxAge)||maxAge<=0)throw Error('Session expired')
  await q.all('DELETE FROM sessions WHERE expires<=?',[Date.now()])
  await q.all('INSERT INTO sessions(sid,role,shop_id,expires) VALUES(?,?,?,?)',[sessionId(res.req,token),role,id,Date.now()+maxAge])
  res.cookie(sessionName(role),token,{...cookie,maxAge})
  return {role,id,csrf:csrf(token)}
}
export async function portalSession(db,req,role){
  const token=req.cookies[sessionName(role)]
  return req.app.locals.firebase&&token&&db.one('SELECT * FROM sessions WHERE sid=? AND role=? AND expires>?',
    [sessionId(req,token),role,Date.now()])
}
export function protect(db,hqOnly=false){
  return async(req,res,next)=>{
    const role=hqOnly||req.get('X-Portal')==='hq'?'hq':'owner'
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
const login=z.strictObject({code:z.string().trim().min(6).max(40)})
const owner=z.union([
  z.strictObject({id:slug}),
  z.strictObject({invite:z.string().regex(/^[-_a-zA-Z0-9]{32,100}$/)})
])
export function identity(app,db){
  const firebase=app.locals.firebase
  app.use('/api/auth',(req,res,next)=>{
    if(!firebase)return res.status(503).json({error:'Google sign-in is unavailable.'})
    const origin=req.get('origin')
    if(req.get('sec-fetch-site')==='cross-site'||production&&origin&&origin!==base)return res.status(403).json({error:'Open this site directly.'})
    next()
  })
  const googleFailure=res=>res.status(401).json({error:'Google sign-in could not be verified. Sign in again.',restart:true})
  app.use('/api/auth',rateLimit({...sharedStore(db,'portal'),limit:8,windowMs:900000,skipSuccessfulRequests:true,message:{error:'Wait 15 minutes and retry.'}}))
  app.use('/api/auth',async(req,res,next)=>{
    if(req.method!=='POST')return next()
    try{req.principal=await firebase.authenticate(req.get('authorization'))}
    catch{return res.status(503).json({error:'Sign-in service unavailable. Please try again.'})}
    if(!req.principal)return googleFailure(res)
    next()
  })
  // Only a verified sign-in for the approved Google account can consume this
  // second-factor budget. It follows the account across IPs and server instances.
  const secondFactor=rateLimit({...sharedStore(db,'provider-mfa'),windowMs:900000,limit:5,
    skip:req=>!firebase.hq||req.principal.uid!==firebase.hq,
    keyGenerator:req=>req.principal.uid,skipSuccessfulRequests:true,
    message:{error:'Too many verification attempts. Wait 15 minutes and try again.'}})
  app.post('/api/auth/hq',secondFactor,async(req,res)=>{
    if(!firebase.hq&&!production){
      // A locally verified identity can display its own UID. Only the operator can approve it in configuration.
      return res.status(403).json({uid:req.principal.uid})
    }
    const {HQ_TOTP_HEX:seed,HQ_RECOVERY_HASHES:codes}=process.env
    if(!seed||!codes)return res.status(503).json({error:'Provider setup required. Run npm run hq locally and load the private settings.'})
    if(!firebase.hq||req.principal.uid!==firebase.hq){
      await audit(db,'Provider login refused')
      return res.status(401).json({error:'Choose the Google account you registered for Provider HQ.',restart:true})
    }
    const parsed=login.safeParse(req.body)
    const code=parsed.success?parsed.data.code:''
    const step=Math.floor(Date.now()/30000)
    let proof=''
    if(code){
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
        return {error:proof?'This code has already been used. Enter a fresh Phirse code or a different recovery code.':
          'Enter the current six-digit Phirse code from your authenticator or an unused recovery code.'}
      }
      await audit(q,'Provider signed in')
      return issue(q,res,'hq',null,req.principal.expires)
    })
    res.status(result.error?401:200).json(result)
  })
  app.post('/api/auth/owner',async(req,res)=>{
    const {id,invite}=owner.parse(req.body)
    // Retain the existing column and digest format for linked Firebase accounts.
    const subject=digest('owner:'+firebase.origin+':'+req.principal.uid)
    const result=await db.tx(async q=>{
      const s=await q.one('SELECT * FROM shops WHERE '+(invite?'invite_hash=?':'id=?')+lock(db),
        [invite?digest('invite:'+invite):id])
      if(!s||invite&&Number(s.invite_expiry)<=Date.now())return null
      if(invite){
        await q.all('UPDATE shops SET password_hash=NULL,supabase_owner=?,owner_hash=NULL,invite_hash=NULL,invite_expiry=NULL WHERE id=?',[subject,s.id])
        await q.all("DELETE FROM sessions WHERE shop_id=? AND role='owner'",[s.id])
        await audit(q,'Google owner linked',s.id,'owner')
      }else if(s.supabase_owner!==subject)return null
      return issue(q,res,'owner',s.id,req.principal.expires)
    })
    if(!result)return res.status(401).json({error:'Check your café ID and Google account or request a new owner invite.'})
    res.json(result)
  })
  app.post('/api/signout',protect(db),async(req,res)=>{
    await db.all('DELETE FROM sessions WHERE sid=?',[req.sid])
    if(req.operator)await audit(db,'Provider signed out')
    res.clearCookie(sessionName(req.operator?'hq':'owner'),cookie).json({ok:true})
  })
}
