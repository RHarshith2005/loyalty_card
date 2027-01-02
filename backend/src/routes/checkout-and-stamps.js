import {pickSQL,menuSQL,readPick,readMenu,rewardState,recordChoice} from '../loyalty/reward-choices.js'
import {reviewModeSQL} from '../reviews/review-settings.js'
import {effective,deadline} from '../loyalty/program.js'
import {randomInt} from 'node:crypto'
import {rateLimit} from 'express-rate-limit'
import {sharedStore} from '../auth/limits.js'
import {sign} from '../auth/tokens.js'
import {lock,lifecycle} from '../loyalty/business.js'
import {changed} from '../wallet/apns.js'
import z from 'zod'
import jwt from 'jsonwebtoken'
import {EventEmitter} from 'node:events'
import {signing,serverless} from '../config.js'
import {verify,digest,equal} from '../auth/tokens.js'
import {snapshot} from './customer-cards.js'

export const updates=new EventEmitter()
updates.setMaxListeners(0)
export async function session(req,db) {
  let auth
  try { auth=jwt.verify(req.cookies.staff,signing,{algorithms:['HS256'],audience:'staff'}) }
  catch {return null}
  const shop=await db.one(`SELECT s.* FROM shops s JOIN sessions a ON a.shop_id=s.id
    WHERE s.id=? AND a.sid=? AND a.role='staff' AND a.expires>?`,[auth.shop,digest('staff:'+req.cookies.staff),Date.now()])
  if(!shop)return null
  if(auth.cashier){
    const c=await db.one('SELECT * FROM cashiers WHERE shop_id=? AND id=? AND enabled=1',[shop.id,auth.cashier])
    return c&&equal(auth.pin,digest(c.pin_hash))?{...shop,cashier:c}:null
  }
  return shop.shared_enabled&&(auth.revision??0)===shop.shared_revision&&equal(auth.pin,digest(shop.pin_hash))?shop:null
}
export function transition(card,shop,action,now=Date.now(),amount) {
  const rules=JSON.parse(shop.rules||'{}')
  card=effective(card,now)
  if(!card)return {error:'Code not recognised'}
  if(card.shop_id!==shop.id)return {error:'This card belongs to another shop'}
  const full=card.state==='reward_ready'
  if(action==='redeem'){
    if(!full)return {error:'Reward not ready'}
    return {stamps:0,card_number:card.card_number+1,completed_count:card.completed_count+1,
      state:'active',last_stamp_at:card.last_stamp_at}
  }
  if(full)return {error:'Card is full. Redeem it first',ready:true}
  if(rules.repeat===false&&card.completed_count>0)return {error:'This one-time reward has already been redeemed.'}
  if(rules.minimum&&!(amount>=rules.minimum))return {error:'Minimum purchase ₹'+rules.minimum,minimum:rules.minimum}
  const minutes=shop.cooldown_minutes
  const elapsed=now-new Date(card.last_stamp_at).getTime()
  if(card.last_stamp_at&&elapsed<minutes*60000){
    return {error:minutes===60?'Stamped less than an hour ago':'Try again in '+Math.ceil(minutes-elapsed/60000)+' min'}
  }
  const stamps=card.stamps+1
  return {stamps,card_number:card.card_number,completed_count:card.completed_count,
    state:stamps>=shop.goal?'reward_ready':'active',last_stamp_at:new Date(now).toISOString()}
}

// Read and lock before applying the rules so simultaneous scans cannot race.
export async function apply(db,w,shop,id,action,apple,amount,requestId,sid) {
  return db.tx(async q=>{
    const latest=await q.one('SELECT * FROM shops WHERE id=?'+lock(db),[shop.id])
    if(!latest||shop.pin_hash&&latest.pin_hash!==shop.pin_hash)return {error:'Sign in again'}
    if(sid&&!await q.one("SELECT sid FROM sessions WHERE sid=? AND shop_id=? AND role='staff' AND expires>?",[sid,shop.id,Date.now()]))return {error:'Sign in again'}
    if(shop.cashier){
      if(!await q.one('SELECT id FROM cashiers WHERE id=? AND shop_id=? AND enabled=1 AND pin_hash=?',[shop.cashier.id,shop.id,shop.cashier.pin_hash]))return {error:'Sign in again'}
    }else if(shop.pin_hash&&(!latest.shared_enabled||latest.shared_revision!==shop.shared_revision))return {error:'Sign in again'}
    shop={...latest,cashier:shop.cashier}
    if(action==='undo'){
      const actor=shop.cashier?.id||''
      const entry=await q.one("SELECT * FROM stamp_log WHERE shop_id=? AND COALESCE(cashier_id,'')=? AND action IN ('stamp','redeem','undo') ORDER BY id DESC LIMIT 1",[shop.id,actor])
      if(!entry||entry.action!=='stamp'||String(entry.id)!==String(id)||entry.undone||Date.now()-new Date(entry.at).getTime()>=60000)return {error:'Undo expired or unavailable.'}
      const card=await q.one('SELECT * FROM cards WHERE id=? AND shop_id=?'+lock(db),[entry.card_id,shop.id])
      const last=await q.one("SELECT id FROM stamp_log WHERE card_id=? AND action IN ('stamp','redeem','undo') ORDER BY id DESC LIMIT 1",[entry.card_id])
      if(!card||!card.stamps||last.id!==entry.id)return {error:'The card has changed.'}
      await q.all("UPDATE cards SET stamps=stamps-1,state='active',last_stamp_at=?,valid_until=? WHERE id=?",[entry.previous_at,entry.previous_until,card.id])
      await q.all('UPDATE stamp_log SET undone=1 WHERE id=?',[entry.id])
      await q.all("INSERT INTO stamp_log(card_id,shop_id,action,at,cashier_id) VALUES(?,?,'undo',?,?)",[card.id,shop.id,new Date().toISOString(),actor||null])
      await q.all('DELETE FROM rate_buckets WHERE bucket=?',[digest('scan:stamp:'+card.id)])
      await changed(q,card,apple)
      await w.queue(q,'card:'+card.id)
      return {updated:card.id,stamps:card.stamps-1}
    }
    // Read the service setting after locking the café, in the same trip as the card.
    const card=id?effective(await q.one(`SELECT c.*,${pickSQL} AS reward_pick,
      (SELECT ${menuSQL} FROM shops s WHERE s.id=c.shop_id) AS reward_menu,
      (SELECT ${reviewModeSQL} FROM shops s WHERE s.id=c.shop_id) AS service
      FROM cards c WHERE c.id=? AND c.shop_id=?`+lock(db),[id,shop.id])):null
    if(id&&!card){
      await q.all("INSERT INTO stamp_log(shop_id,action,reason,at) VALUES(?,'refused',?,?)",[shop.id,'Card unavailable at this shop',new Date().toISOString()])
      return {error:'This card belongs to another shop'}
    }
    const menu=readMenu(card?.reward_menu)
    const {chosen,pending}=card?rewardState(card,menu,readPick(card.reward_pick),JSON.parse(shop.rules||'{}')):{}
    if(pending)return {error:'Choose a reward on the web card before scanning.'}
    if(chosen)shop={...shop,goal:chosen.goal,reward_text:chosen.name}
    const next=action==='stamp'&&card?.state!=='reward_ready'&&(lifecycle(shop).blocked||card?.service==='reviews')?
      {error:'Stamps paused. Existing rewards can still be redeemed.'}:transition(card,shop,action,Date.now(),amount)
    if(next.minimum&&amount===undefined)return next
    // The shop row lock serializes both terminals. Never consume a key on a declined sale.
    if(!next.error&&requestId){
      const now=Date.now(),sale=digest('sale:'+shop.id+':'+requestId),scan=digest('scan:'+action+':'+id)
      if(await q.one('SELECT hits FROM rate_buckets WHERE bucket IN (?,?) AND expires>?',[sale,scan,now]))
        return {error:'Already scanned. Check the balance before trying again.'}
      for(const [bucket,ttl] of [[sale,86400000],[scan,2000]])
        await q.all('INSERT INTO rate_buckets(bucket,hits,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET expires=excluded.expires',[bucket,now+ttl])
    }
    const entry=await q.one('INSERT INTO stamp_log(card_id,shop_id,action,reason,at,cashier_id,previous_at,previous_until) VALUES(?,?,?,?,?,?,?,?) RETURNING id',
      [card?.shop_id===shop.id?card.id:null,shop.id,next.error?'refused':action,next.error||null,new Date().toISOString(),shop.cashier?.id??null,card?.shop_id===shop.id?card.last_stamp_at:null,card?.valid_until??null])
    const summary={goal:shop.goal,reward:shop.reward_text}
    if(next.error)return next.ready?{...summary,stamps:card.stamps,...next}:next
    if(chosen||card.reward_pick)await recordChoice(q,card,chosen,action)
    const rules=JSON.parse(shop.rules||'{}')
    const until=action==='redeem'?null:deadline(next.state==='reward_ready'?rules.rewardDays:rules.stampDays)
    await q.all('UPDATE cards SET stamps=?,card_number=?,completed_count=?,state=?,last_stamp_at=?,valid_until=? WHERE id=?',
      [next.stamps,next.card_number,next.completed_count,next.state,next.last_stamp_at,until,id])
    await changed(q,card,apple)
    await w.queue(q,'card:'+id)
    return {...summary,chooseNext:action==='redeem'&&menu.enabled&&rules.repeat!==false||undefined,complete:action==='redeem'&&rules.repeat===false||undefined,undo:action==='stamp'?String(entry.id):undefined,stamps:next.stamps,ready:next.state==='reward_ready'}
  })
}
export function api(app,db,w,apple){
  // Schedule only after commit. Older hosts can still request the authenticated sync.
  function needsClientSync(shop){
    if(!serverless||!(apple.enabled||w.enabled))return false
    if(!app.locals.scheduleWallet)return true
    try{app.locals.scheduleWallet(shop.id);return false}
    catch{return true}
  }
  app.use(['/api/stamp','/api/redeem','/api/undo','/api/staff/sync'],rateLimit({...sharedStore(db,'sales'),limit:90,windowMs:60000,message:{error:'Too many requests. Please wait.'}}))
  const codes=rateLimit({...sharedStore(db,'code'),limit:20,windowMs:60000,message:{error:'Try again in one minute.'}})
  app.post('/api/checkout-code',codes,async(req,res)=>{
    const id=verify(z.object({token:z.string().max(200)}).strict().parse(req.body).token)
    const c=id&&await db.one('SELECT shop_id FROM cards WHERE id=?',[id])
    if(!c)return res.sendStatus(404)
    const code=String(randomInt(10000000,100000000))
    await db.all('DELETE FROM checkout_codes WHERE expires<=?',[Date.now()])
    await db.all('INSERT INTO checkout_codes(card_id,shop_id,lookup,expires) VALUES(?,?,?,?) ON CONFLICT(card_id) DO UPDATE SET lookup=excluded.lookup,expires=excluded.expires',
      [id,c.shop_id,digest('code:'+c.shop_id+code),Date.now()+90000])
    res.json({code})
  })
  app.post('/api/resolve-code',codes,async(req,res)=>{
    const s=await session(req,db)
    if(!s)return res.sendStatus(401)
    const {code}=z.object({code:z.string().regex(/^\d{8}$/)}).strict().parse(req.body)
    const c=await db.one('DELETE FROM checkout_codes WHERE shop_id=? AND lookup=? AND expires>? RETURNING card_id',[s.id,digest('code:'+s.id+code),Date.now()])
    if(!c)return res.status(409).json({error:'Check the code or request a new one.'})
    res.json({token:sign(c.card_id)})
  })
  app.post('/api/undo',async(req,res)=>{
    const shop=await session(req,db)
    if(!shop)return res.sendStatus(401)
    const result=await apply(db,w,shop,z.object({undo:z.string().regex(/^\d{1,19}$/)}).strict().parse(req.body).undo,'undo',apple,undefined,undefined,digest('staff:'+req.cookies.staff))
    if(result.error)return res.status(409).json(result)
    updates.emit(result.updated)
    res.json({ok:true,stamps:result.stamps,sync:needsClientSync(shop)})
  })
  for(const action of ['stamp','redeem'])app.post('/api/'+action,async(req,res)=>{
    const shop=await session(req,db)
    if(!shop)return res.status(401).json({error:'Sign in again'})
    const input=z.object({token:z.string().max(200),amount:z.number().min(0).max(100000000).optional()}).strict().safeParse(req.body)
    const id=input.success?verify(input.data.token):null
    const key=z.uuid().parse(req.get('Idempotency-Key'))
    const result=await apply(db,w,shop,id,action,apple,input.data?.amount,key,digest('staff:'+req.cookies.staff))
    if(!result.error){
      updates.emit(id)
      if(needsClientSync(shop))result.sync=true
    }
    res.status(result.error?409:200).json(result)
  })
  app.get('/c/:token/events',async(req,res)=>{
    if(serverless)return res.status(204).end()
    const token=req.params.token,id=verify(token)
    if(!id||!await snapshot(db,token))return res.sendStatus(404)
    res.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'})
    res.flushHeaders()
    let last=''
    async function send(){
      try {
        const row=JSON.stringify(await snapshot(db,token))
        if(row!==last){res.write('data: '+row+'\n\n');last=row}
        else res.write(': heartbeat\n\n')
      } catch {res.end()}
    }
    updates.on(id,send)
    const timer=setInterval(send,15000)
    res.on('close',()=>{clearInterval(timer);updates.off(id,send)})
    await send()
  })
}
