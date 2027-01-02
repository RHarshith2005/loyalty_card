import {rewardMenu,menuSQL,readMenu,saveMenu,loadMenu,rewardReports} from '../loyalty/reward-choices.js'
import {reviewRoutes} from '../reviews/review-routes.js'
import {attachReviews,reviewSettings,saveReviews} from '../reviews/review-settings.js'
import {studio,profile,design,rules,artwork,unpack,archive,decodeArt,decodeLogo,rewardPhoto} from './business-designs.js'
import {subscription,totals} from '../billing/subscription-periods.js'
import {receiptPdf} from '../billing/payment-receipt.js'
import {offer,publicContacts} from '../loyalty/plans.js'
import {team,report,pinIndex} from './team.js'
import {session} from './checkout-and-stamps.js'
import {changed} from '../wallet/apns.js'
import {protect,portalSession} from '../auth/identity.js'
import {audit,day,lock,initial,invite,lifecycle,plan,subscribe} from '../loyalty/business.js'
import z from 'zod'
import bcrypt from 'bcryptjs'
import {cooldown,serverless,base,production} from '../config.js'
import {slug} from './staff.js'
import {firebasePage} from '../auth/firebase.js'
import {readFileSync} from 'node:fs'
import {today} from '../database/db.js'

const loginPage=readFileSync(new URL('../../../frontend/views/firebase.html',import.meta.url),'utf8')
const dashboard=readFileSync(new URL('../../../frontend/views/admin.html',import.meta.url),'utf8')
const text=z.string().trim().min(1).max(40)
const fields=z.object({
  menu:rewardMenu.optional(),
  reviews:reviewSettings.optional(),restore:z.uuid().optional(),profile:profile.optional(),design:design.optional(),rules:rules.optional(),artwork:artwork.optional(),
  revision:z.number().int().optional(),draft:z.uuid().optional(),
  terms:plan.optional(),entry_mode:z.enum(['auto','choice','web']).optional(),staff_style:z.boolean().optional(),
  address:z.string().trim().max(180).optional(),id:slug,original:slug.nullable(),name:text,accent_word:z.string().trim().max(40),
  goal:z.number().int().min(3).max(12),reward_text:text,theme:z.enum(['chai','rose','mint','aurora']),
  pin:z.string().regex(/^\d{6}$/).or(z.literal('')),lat:z.number().min(-90).max(90).nullable(),lng:z.number().min(-180).max(180).nullable(),
  logo:z.string().max(1500000).nullable(),cooldown_minutes:z.number().int().min(0).max(10080)
}).strict()
const form=fields.refine(d=>(d.lat===null)===(d.lng===null)&&!!(d.original||d.pin))
export function admin(app,db,w,apple){
  for(const [path,role] of [['/admin','owner'],['/hq','hq']]){
    app.get(path,async(req,res)=>{
      const {firebase}=app.locals
      if(!firebase)return res.status(503).type('text').send(production?
        'Google sign-in is temporarily unavailable.':
        'Phirse needs Firebase Google sign-in. Run npm run firebase:setup, then restart with npm start.')
      if(req.query.link==='1'||!await portalSession(db,req,role))return firebasePage(res,loginPage,firebase)
      res.send(dashboard)
    })
  }
  app.use('/api/admin',protect(db))
  reviewRoutes(app,db)
  studio(app,db,fields)
  team(app,db)
  app.post('/api/admin/sync',async(req,res)=>{
    z.object({id:slug.optional()}).strict().parse(req.body)
    if(req.body?.id){
      const id=slug.parse(req.body.id)
      if(!req.operator&&id!==req.owned)return res.sendStatus(403)
      if(!await db.one('SELECT id FROM shops WHERE id=?',[id]))return res.sendStatus(404)
      await w.queue(db,'shop:'+id)
    }
    if(req.operator)await audit(db,'Wallet sync requested',req.body?.id)
    await app.locals.drain(req.operator?req.body?.id:req.owned)
    res.status(204).end()
  })
  app.post('/api/staff/theme',async(req,res)=>{
    const staff=await session(req,db)
    if(!staff?.staff_style)return res.status(403).json({error:'The owner controls this theme.'})
    const {theme}=z.object({theme:form.shape.theme}).strict().parse(req.body)
    const allowed=await db.tx(async q=>{
      const row=await q.one('SELECT * FROM shops WHERE id=?'+(db.pg?' FOR UPDATE':''),[staff.id])
      if(!row?.staff_style||row.pin_hash!==staff.pin_hash)return false
      // Revalidate the session, shared PIN revision and individual cashier after
      // acquiring the same lock used by staff revocation and permission edits.
      if(!(await session(req,q)))return false
      const style=unpack(row.design)
      if(row.theme===theme&&(!style.surface||style.surface==='classic'))return true
      await archive(q,row)
      await q.all('UPDATE shops SET theme=?,design=?,revision=revision+1 WHERE id=?',[theme,JSON.stringify({...style,surface:'classic'}),staff.id])
      await w.queue(q,'shop:'+staff.id)
      const cards=await q.all('SELECT id,updated_at FROM cards WHERE shop_id=?'+(db.pg?' FOR UPDATE':''),[staff.id])
      for(const card of cards){
        await changed(q,card,apple)
        await w.queue(q,'card:'+card.id)
      }
      return true
    })
    if(!allowed)return res.status(403).json({error:'Permission changed. Please sign in again.'})
    res.json({ok:true,sync:serverless&&(w.enabled||apple.enabled)})
  })
  app.get('/api/admin/receipts/:id',async(req,res)=>{
    const id=z.string().regex(/^[1-9]\d{0,17}$/).parse(req.params.id)
    const payment=await db.one('SELECT id,shop_id,amount,method,at,paid_until FROM payments WHERE id=?'+
      (req.operator?'':' AND shop_id=?'),req.operator?[id]:[id,req.owned])
    if(!payment)return res.sendStatus(404)
    res.set('Cache-Control','private, no-store').attachment('Phirse-PH-'+id+'.pdf').send(receiptPdf(payment))
  })
  app.get('/api/admin',async(req,res)=>{
    const scope=req.operator?[]:[req.owned]
    const start=new Date(Date.parse(today())-29*86400000).toISOString()
    const shops=await db.all(`SELECT ${menuSQL} AS reward_menu,id,name,address,shared_enabled,plan,cycle,monthly,design,rules,artwork IS NOT NULL AS has_art,${req.operator?'profile,':''}setup,trial_end,paid_until,grace,manual,supabase_owner IS NOT NULL AS registered,entry_mode,staff_style,accent_word,goal,theme,reward_text,lat,lng,cooldown_minutes,revision,
      logo_url IS NOT NULL AS has_logo,
      (SELECT count(*) FROM stamp_log WHERE shop_id=s.id AND action='stamp' AND undone=0 AND at>=?) AS visits,
      (SELECT count(*) FROM stamp_log WHERE shop_id=s.id AND action='redeem' AND at>=?) AS recent_rewards,
      (SELECT MAX(at) FROM stamp_log WHERE shop_id=s.id AND action='stamp') AS last_stamp,
      (SELECT count(*) FROM cards WHERE shop_id=s.id) AS cards,
      (SELECT count(*) FROM stamp_log WHERE shop_id=s.id AND action='stamp' AND undone=0 AND at>=?) AS stamps,
      (SELECT count(*) FROM stamp_log WHERE shop_id=s.id AND action='redeem') AS rewards
      FROM shops s ${req.operator?'':'WHERE s.id=?'} ORDER BY name`,[start,start,today(),...scope])
    const reports=await rewardReports(db,scope)
    for(const s of shops){
      const {enabled,items}=readMenu(s.reward_menu)
      s.menu={enabled,items}
      s.rewardStats=reports.get(s.id)||[]
      delete s.reward_menu
    }
    await attachReviews(db,shops,scope)
    const log=await db.all(`SELECT shop_id,action,reason,at,undone,(SELECT name FROM cashiers c WHERE c.shop_id=stamp_log.shop_id AND c.id=cashier_id) AS cashier FROM stamp_log ${req.operator?'':'WHERE shop_id=?'} ORDER BY id DESC LIMIT 50`,scope)
    const pending=req.operator?await db.one('SELECT (SELECT count(*) FROM wallet_jobs)+(SELECT count(*) FROM apple_jobs) AS total'):null
    const payments=await db.all("SELECT id,shop_id,amount,method,note,at,paid_until FROM payments "+(req.operator?'':'WHERE shop_id=?')+" ORDER BY id DESC",scope)
    const owner=req.operator?null:{
      team:await db.all('SELECT id,name,branch,enabled FROM cashiers WHERE shop_id=? ORDER BY enabled DESC,name',[req.owned]),
      reports:[await report(db,req.owned,7),await report(db,req.owned,30)],
      events:await db.all('SELECT event,at FROM audit_log WHERE shop_id=? ORDER BY id DESC LIMIT 25',[req.owned])
    }
    const now=Date.now()
    const latest=new Map()
    for(const p of payments)if(!latest.has(p.shop_id))latest.set(p.shop_id,p.id)
    for(const shop of shops){
      const billing=subscription(shop,latest.get(shop.id),now)
      if(!req.operator)delete billing.quote
      Object.assign(shop,lifecycle(shop,now),{billing})
    }
    let overview
    if(req.operator){
      await audit(db,'Dashboard viewed')
      const history=await db.all('SELECT * FROM audit_log ORDER BY id DESC LIMIT 80')
      const failed=await db.one('SELECT (SELECT count(*) FROM wallet_jobs WHERE attempts>0)+(SELECT count(*) FROM apple_jobs WHERE attempts>0) AS total')
      const library=await db.all("SELECT id,kind,name,at FROM studio WHERE kind IN ('draft','template') ORDER BY at DESC")
      overview={library,history,billing:totals(shops,payments),rates:offer,failed:Number(failed.total),income:payments.filter(p=>day(Number(p.at)).slice(0,7)===day().slice(0,7)).reduce((a,p)=>a+p.amount,0),initial:initial()}
    }
    res.json({owner,contact:publicContacts(),shops:shops.map(s=>({...s,design:unpack(s.design),rules:unpack(s.rules),...(req.operator?{profile:unpack(s.profile)}:{})})),day:day(now),csrf:req.csrf,payments,overview,log,cooldown,origin:base,wallet:w.enabled,apple:apple.enabled,operator:req.operator,pending:pending?.total})
  })
  app.post('/api/admin',async(req,res)=>{
    const d=form.parse(req.body)
    if(d.rules?.welcome>=d.goal)return res.status(400).json({error:'Welcome stamps must be less than the goal.'})
    if(!req.operator&&(d.original!==req.owned||d.id!==req.owned))
      return res.status(403).json({error:'This key only manages its own shop.'})
    if(d.reviews&&(d.original||!req.operator))return res.sendStatus(403)
    if(!req.operator&&(d.terms||d.profile||d.draft||d.restore))return res.sendStatus(403)
    if(d.menu&&d.original&&d.revision===undefined)return res.status(409).json({error:'Reload before editing rewards.'})
    const photos=new Map()
    for(const i of d.menu?.items||[]){
      if(i.upload===undefined)continue
      const photo=await rewardPhoto(i.upload)
      if(!photo)return res.status(400).json({error:'Use a valid PNG, JPEG or WebP reward photo up to 64 KB.'})
      photos.set(i.id,photo)
    }
    let link
    const hash=d.pin?await bcrypt.hash(d.pin,12):null
    const logo=d.logo?await decodeLogo(d.logo):null
    if(d.logo&&!logo)return res.status(400).json({error:'Choose a smaller PNG, JPEG or WebP image.'})
    const art=d.artwork?await decodeArt(d.artwork):null
    if(d.artwork&&!art)return res.status(400).json({error:'Choose a PNG, JPEG or WebP background under 400 KB.'})
    const error=await db.tx(async q=>{
      const old=d.original?await q.one('SELECT * FROM shops WHERE id=?'+(db.pg?' FOR UPDATE':''),[d.original]):null
      if(d.original&&!old)return 'Shop no longer exists.'
      if(old&&d.pin&&await q.one('SELECT id FROM cashiers WHERE shop_id=? AND pin_index=?',[old.id,pinIndex(old.id,d.pin)]))return 'Choose a different PIN.'
      if(old&&d.id!==old.id)return 'Shop links are permanent. Create a new shop for a different link.'
      if(!old&&await q.one('SELECT id FROM shops WHERE id=?',[d.id]))return 'That slug is already in use.'
      if(old&&d.revision!==undefined&&d.revision!==old.revision)return 'This business changed. Refresh before editing.'
      if(d.draft&&(old||!await q.one("SELECT id FROM studio WHERE id=? AND kind='draft'"+lock(db),[d.draft])))return 'Draft unavailable. Refresh the dashboard.'
      const style=JSON.stringify(d.design??unpack(old?.design))
      const details=JSON.stringify(d.profile??unpack(old?.profile))
      const program=JSON.stringify(d.rules??unpack(old?.rules))
      if(unpack(program).welcome>=d.goal)return 'Lower the welcome bonus before reducing the goal.'
      const prior=await loadMenu(q,d.id)
      const menu=d.menu??prior
      if(menu.enabled&&menu.items.some(i=>i.enabled&&i.goal<=(unpack(program).welcome||0)))
        return 'Each active reward must require more stamps than the welcome bonus.'
      if(menu.items.some(i=>i.photo&&!prior.items.some(p=>p.id===i.id&&p.photo===i.photo)))
        return 'Reload and reselect the reward photo.'
      const menuChanged=!!d.menu&&JSON.stringify({enabled:prior.enabled,items:prior.items})!==JSON.stringify(d.menu)
      const source=d.restore&&old?await q.one("SELECT payload FROM studio WHERE id=? AND kind='history' AND shop_id=?",[d.restore,old.id]):null
      if(d.restore&&!source)return 'Design version unavailable. Reload this business.'
      const previous=source?unpack(source.payload):null
      const image=d.artwork==null?(previous?previous.artwork||null:old?.artwork??null):art
      const cards=old?await q.all(`SELECT c.id,c.stamps,c.state,c.updated_at,c.valid_until,c.completed_count,
        (SELECT p.kind FROM studio p WHERE p.id='pick:'||c.id||':'||c.card_number
          AND p.shop_id=c.shop_id AND p.kind IN ('reward-pick','reward-wait')) AS pick_kind FROM cards c WHERE c.shop_id=?`+(db.pg?' FOR UPDATE':''),[old.id]):[]
      const live=c=>!c.valid_until||Number(c.valid_until)>Date.now()
      if(menu.enabled&&cards.some(c=>c.pick_kind==='reward-wait'&&live(c)&&
        menu.items.some(i=>i.enabled&&i.goal<=c.stamps)))
        return 'Keep all rewards above the welcome stamps already issued to customers who still need to choose.'
      if(old&&unpack(program).repeat===false&&unpack(old.rules).repeat!==false&&
        cards.some(c=>c.completed_count>0&&(c.pick_kind==='reward-pick'||c.stamps>0&&live(c))))
        return 'Finish renewed cards already in progress before switching to one-time rewards.'
      if((menu.enabled||prior.enabled)&&old&&(old.goal!==d.goal||old.reward_text!==d.reward_text)&&
        cards.some(c=>c.pick_kind!=='reward-pick'&&c.stamps>0&&live(c)))
        return 'Keep the original fixed offer until existing cards are finished.'
      if(old&&old.goal!==d.goal&&cards.some(c=>c.pick_kind!=='reward-pick'&&live(c)&&(c.stamps>=d.goal||c.state==='reward_ready')))
        return 'Redeem outstanding rewards or choose a goal above all current stamp totals.'
      if(old&&old.reward_text!==d.reward_text&&cards.some(c=>c.pick_kind!=='reward-pick'&&live(c)&&c.state==='reward_ready'))
        return 'Redeem outstanding rewards before changing the offer.'
      const params=[d.name,d.accent_word,d.goal,d.theme,d.reward_text,d.lat,d.lng,d.cooldown_minutes,
        hash||old?.pin_hash,d.logo===null?(previous?previous.logo||null:old?.logo_url??null):logo,d.id]
      const restyled=old&&(style!==(old.design||'{}')||old.artwork!==image||old.logo_url!==params[9]||old.theme!==d.theme||old.accent_word!==d.accent_word)
      if(restyled)await archive(q,old)
      if(!old){
        await q.all('INSERT INTO shops(name,accent_word,goal,theme,reward_text,lat,lng,cooldown_minutes,pin_hash,logo_url,id) VALUES(?,?,?,?,?,?,?,?,?,?,?)',params)
      }else await q.all(`UPDATE shops SET name=?,accent_word=?,goal=?,theme=?,reward_text=?,lat=?,lng=?,cooldown_minutes=?,
        pin_hash=?,logo_url=?,revision=revision+1 WHERE id=?`,params)
      await q.all('UPDATE shops SET design=?,profile=?,rules=?,artwork=? WHERE id=?',[style,details,program,image,d.id])
      if(d.draft)await q.all("DELETE FROM studio WHERE id=? AND kind='draft'",[d.draft])
      const address=d.address??old?.address??''
      await q.all('UPDATE shops SET address=?,entry_mode=?,staff_style=? WHERE id=?',
        [address,d.entry_mode??old?.entry_mode??'auto',Number(d.staff_style??old?.staff_style??0),d.id])
      if(menuChanged)await saveMenu(q,d.id,menu,prior,photos)
      if(!old){
        if(d.reviews&&d.reviews.mode!=='loyalty')await saveReviews(q,d.id,d.reviews)
        await subscribe(q,d.id,d.terms||initial())
        link=base+'/admin#invite='+await invite(q,d.id)
      }
      await audit(q,old?'Café settings updated':'Café added',d.id,req.operator?'provider':'owner')
      const altered=old&&(menuChanged||restyled||program!==(old.rules||'{}')||['name','goal','theme','reward_text','lat','lng','cooldown_minutes'].some(k=>old[k]!==d[k])||
        address!==(old.address||'')||params[9]!==old.logo_url)
      if(!old||altered)await w.queue(q,'shop:'+d.id)
      if(altered)for(const c of cards){
        await changed(q,c,apple)
        await w.queue(q,'card:'+c.id)
      }
    })
    if(error)return res.status(409).json({error})
    res.json({ok:true,link,sync:serverless&&(w.enabled||apple.enabled)})
  })
}
