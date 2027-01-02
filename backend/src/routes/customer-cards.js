import z from 'zod'
import {changed} from '../wallet/apns.js'
import {menuSQL,pickSQL,personalCard,writePick,loadMenu} from '../loyalty/reward-choices.js'
// Public enrollment, live card snapshots, checkout QR images and Wallet handoff.
import {reviewModeSQL,reviewsOnly} from '../reviews/review-settings.js'
import {deadline} from '../loyalty/program.js'
import {lock,lifecycle} from '../loyalty/business.js'
import {readFileSync,existsSync} from 'node:fs'
import {sharedStore} from '../auth/limits.js'
import {serverless,base} from '../config.js'
import {entry} from '../wallet/apple.js'
import {rateLimit} from 'express-rate-limit'
import {touchIcon} from '../wallet/images.js'
import {palette,esc} from '../../../frontend/public/js/theme.js'
import qr from 'qrcode'
import {newId,sign,verify,digest,equal} from '../auth/tokens.js'
import {seedFor} from '../wallet/images.js'
import {cookie} from '../config.js'
import {render} from '../render.js'
const preview=readFileSync(new URL('../../../frontend/views/preview.html',import.meta.url),'utf8')
const opening=readFileSync(new URL('../../../frontend/views/join.html',import.meta.url),'utf8')
// First paint must not depend on the font CDN or a second CSS request.
const cardStyles=readFileSync(new URL('../../../frontend/public/css/style.css',import.meta.url),'utf8')
  .replace(/^@import .*$/m,'')
export async function snapshot(db,token) {
  const id=verify(token)
  if(!id)return
  const row=await db.one(`SELECT ${menuSQL} AS reward_menu,${pickSQL} AS reward_pick,c.id AS binding_id,c.updated_at,c.stamps,c.card_number,c.completed_count,c.state,s.name,s.id as slug,
    CASE WHEN s.manual IS NULL AND ${reviewModeSQL} IN ('reviews','both') THEN 1 ELSE 0 END AS reviews,
    s.theme,s.design,s.rules,c.valid_until,s.artwork IS NOT NULL AS has_art,s.goal,s.accent_word,s.reward_text,s.revision,s.logo_url IS NOT NULL AS has_logo
    FROM cards c JOIN shops s ON s.id=c.shop_id WHERE c.id=?`,[id])
  if(row)return {...personalCard(row,true),reviews:!!row.reviews,design:JSON.parse(row.design||'{}'),rules:JSON.parse(row.rules||'{}'),seed:seedFor(id)}
}
export function customer(app,db,w,apple,updates) {
  const chooseLimit=rateLimit({...sharedStore(db,'reward-choice'),limit:30,windowMs:60000})
  const choiceBody=z.strictObject({token:z.string().max(100),item:z.uuid(),version:z.string().regex(/^[-_a-zA-Z0-9]{43}$/)})
  app.post('/api/reward-choice',chooseLimit,async(req,res)=>{
    const {token,item,version}=choiceBody.parse(req.body)
    const id=verify(token)
    if(!id)return res.sendStatus(404)
    const result=await db.tx(async q=>{
      const ref=await q.one('SELECT shop_id FROM cards WHERE id=?',[id])
      if(!ref)return {status:404}
      // Same lock order as checkout and catalogue changes.
      const shop=await q.one('SELECT * FROM shops WHERE id=?'+lock(db),[ref.shop_id])
      if(!shop||lifecycle(shop).blocked||await reviewsOnly(q,shop.id))return {status:403}
      const card=await q.one('SELECT id,shop_id,card_number,updated_at FROM cards WHERE id=? AND shop_id=?'+lock(db),[id,shop.id])
      if(!card)return {status:404}
      const state=await snapshot(q,token)
      const choice=state.choice
      const selected=choice?.items.find(i=>i.id===item)
      if(!selected||!choice.version||!equal(version,choice.version))return {status:409}
      await writePick(q,card,{id:item,name:selected.name,goal:selected.goal,locked:state.stamps>0,nonce:newId()})
      await changed(q,card,apple)
      await w.queue(q,'card:'+id)
      return {shop:shop.id}
    })
    if(result.status)return res.status(result.status).json({error:result.status===409?'This choice has changed. Refresh your card.':'Reward selection unavailable.'})
    updates?.emit(id)
    if(apple.enabled||w.enabled)app.locals.scheduleWallet?.(result.shop)
    res.json({ok:true})
  })
  app.get('/img/reward/:slug/:photo.webp',async(req,res)=>{
    const {slug,photo}=req.params
    if(!/^[a-z0-9-]{1,48}$/.test(slug)||!/^[a-f0-9]{32}$/.test(photo))return res.sendStatus(404)
    const image=await db.one("SELECT payload FROM studio WHERE shop_id=? AND kind='reward-photo' AND id=?", [slug,'photo:'+photo])
    if(!image)return res.sendStatus(404)
    res.type('webp').set('Cache-Control','private,max-age=300').send(Buffer.from(image.payload,'base64'))
  })
  const badge=existsSync(new URL('../../../frontend/public/apple-wallet.svg',import.meta.url))
  const landing=readFileSync(new URL('../../../frontend/views/landing.html',import.meta.url),'utf8')
  const live=readFileSync(new URL('../../../frontend/views/card.html',import.meta.url),'utf8')
  const pendingClass=slug=>w.enabled&&db.one('SELECT job FROM wallet_jobs WHERE job=?',['shop:'+slug])
  const offerGoogle=(req,slug)=>w.enabled&&(!w.testShop||(w.testShop===slug&&req.query.wallet==='test'))
  async function cardState(data,req){
    // The test shop can advertise an explicit save without changing scan routing.
    const walletTest=!!w.enabled&&w.testShop===data.slug
    const eligible=offerGoogle(req,data.slug)
    const pending=(walletTest||eligible)&&!!await pendingClass(data.slug)
    return {...data,apple:apple.enabled,badge,poll:serverless,wallet:eligible&&!pending,walletTest,pending}
  }
  async function saveGoogle(res,token,c,s){
    try {
      const state=await snapshot(db,token)
      if(!state||state.choice?.pending)return res.redirect('/c/'+token)
      const url=await w.save({...s,goal:state.goal,reward_text:state.reward_text},{...c,...state})
      if(url)return res.redirect(url)
    }catch{
      // Google client errors may contain the credential or the private QR.
      // Keep the original card usable, including on a first Android visit.
    }
    return res.redirect('/c/'+token+'?wallet=unavailable')
  }
  function page(html,d,token){
    const icon='/img/touch/'+d.slug+'/180.png?v='+d.revision
    const tags=`<link rel="apple-touch-icon" sizes="180x180" href="${icon}">
      <meta name="apple-mobile-web-app-title" content="${esc(d.name)}">
      <link rel="manifest" href="/c/${token}/manifest.webmanifest">`
    return html.replace('</head>',()=>tags+'</head>')
  }
  app.get('/img/touch/:slug/:size.png',async(req,res)=>{
    const {slug,size}=req.params
    if(!['180','192','512'].includes(size))return res.sendStatus(404)
    const shop=await db.one('SELECT name,theme,design,logo_url FROM shops WHERE id=?',[slug])
    if(!shop)return res.sendStatus(404)
    res.set('Cache-Control','public, max-age=86400').type('png').send(await touchIcon(shop,Number(size)))
  })
  app.get('/c/:token/manifest.webmanifest',async(req,res)=>{
    const {token}=req.params
    const d=await snapshot(db,token)
    if(!d)return res.sendStatus(404)
    const start='/c/'+token
    res.type('application/manifest+json').json({id:start,name:d.name+' loyalty card',short_name:d.name,
      start_url:start,scope:'/c/',display:'standalone',theme_color:palette(d)[0],background_color:palette(d)[0],
      icons:[192,512].map(n=>({src:'/img/touch/'+d.slug+'/'+n+'.png?v='+d.revision,sizes:n+'x'+n,type:'image/png'}))})
  })
  // Only encode an existing shop's public join URL. The image stays in the browser.
  app.get('/join/:slug/matrix',async(req,res)=>{
    const shop=await db.one('SELECT id FROM shops WHERE id=?',[req.params.slug])
    if(!shop)return res.sendStatus(404)
    const link=base+'/s/'+shop.id
    const {size,data,reservedBit}=qr.create(link,{errorCorrectionLevel:'H'}).modules
    res.json({link,size,bits:data.join(''),fixed:reservedBit.join('')})
  })
  app.get('/join/:slug.png',async(req,res)=>{
    const shop=await db.one('SELECT id FROM shops WHERE id=?',[req.params.slug])
    if(!shop)return res.sendStatus(404)
    const link=base+'/s/'+shop.id
    if(req.query.download==='1')res.attachment(shop.id+'-join.png')
    res.type('png').send(await qr.toBuffer(link,{width:900,margin:4,errorCorrectionLevel:'M'}))
  })
  const join=rateLimit({...sharedStore(db,'join'),limit:120,windowMs:60000})
  const issue=rateLimit({...sharedStore(db,'issue'),limit:30,windowMs:60000})
  app.get('/s/:slug',join,openCard)
  app.post('/s/:slug',issue,openCard)
  async function openCard(req,res){
    // Existing card holders keep access even when new membership is switched off.
    const {slug}=req.params
    if(!/^[a-z0-9-]{1,48}$/.test(slug))return res.sendStatus(404)
    const shop=await db.one(`SELECT entry_mode,name,goal,reward_text,theme,design,${reviewModeSQL} AS service FROM shops s WHERE s.id=?`,[slug])
    if(!shop)return res.status(404).send('Shop not found')
    res.vary('User-Agent').vary('Purpose').vary('Sec-Purpose')
    if(req.method==='HEAD'||/bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|linkedin|imessage|unfurl|embedly|google-inspectiontool|applebot|meta-external/i.test(req.get('user-agent')||'')||
      /prefetch|preview|prerender/i.test([req.get('purpose'),req.get('sec-purpose'),req.get('x-purpose')].join(' '))){
      return res.send(render(preview,{...shop,slug}))
    }
    const name='card_'+slug
    let token=req.cookies[name]
    const existing=await snapshot(db,token)
    const fresh=existing?.slug!==slug
    let pickFirst=existing?.choice?.pending
    if(fresh&&shop.service==='reviews')return res.redirect(303,'/review/'+slug+'/qr')
    const challenge='join_'+slug,now=Date.now()
    const proof=(nonce,until)=>digest(['issue',slug,nonce,until].join(':'))
    if(fresh&&req.method==='GET'){
      const nonce=newId(),until=now+180000
      res.cookie(challenge,nonce,{...cookie,maxAge:180000})
      res.set('Referrer-Policy','same-origin')
      const manual=['cross-site','same-site'].includes(req.get('Sec-Fetch-Site'))
      const [bg,ink]=palette(shop)
      const color=(value,fallback)=>/^#[a-f0-9]{6}$/i.test(value)?value:fallback
      const template=opening.replace('<!-- auto-submit -->',manual?'':'<script src="/js/join.js?v=2" defer></script>')
      return res.send(render(template,{...shop,base:color(bg,'#321d14'),ink:color(ink,'#fff2dc'),
        mode:manual?'manual':'auto',status:manual?'Continue to get your card.':'Opening your card…',
        proof:until+'.'+proof(nonce,until)}))
    }
    if(req.method==='POST'){
      const nonce=req.cookies[challenge],value=req.body?.proof,site=req.get('Sec-Fetch-Site')
      if(!nonce||typeof value!=='string'||!/^\d{13}\.[\w-]{43}$/.test(value)||
        Object.keys(req.body).length!==1||(site&&site!=='same-origin')||req.get('origin')!==base)
        return res.sendStatus(403)
      const [until,mac]=value.split('.')
      if(Number(until)<=now||!equal(proof(nonce,until),mac))return res.sendStatus(403)
    }
    if(fresh){
      const id=newId()
      const issued=await db.tx(async q=>{
        const s=await q.one('SELECT * FROM shops WHERE id=?'+lock(db),[slug])
        if(!s||lifecycle(s).blocked||await reviewsOnly(q,slug))return false
        const once=digest('joined:'+req.cookies[challenge])
        if(!await q.one('INSERT INTO rate_buckets(bucket,hits,expires) VALUES(?,1,?) ON CONFLICT DO NOTHING RETURNING hits',[once,now+180000]))return null
        const rules=JSON.parse(s.rules||'{}')
        pickFirst=(await loadMenu(q,slug)).enabled
        await q.all('INSERT INTO cards(id,shop_id,updated_at,stamps,valid_until) VALUES (?,?,?,?,?)',
          [id,slug,Date.now(),rules.welcome||0,rules.welcome?deadline(rules.stampDays):null])
        if(pickFirst&&rules.welcome)await writePick(q,{id,shop_id:slug,card_number:1},{waiting:true})
        return true
      })
      if(issued===null)return res.status(409).send('This request was already processed. Reopen the café link.')
      if(!issued)return res.status(403).send('New cards are paused. You can still redeem earned rewards using your saved card.')
      token=sign(id)
      res.cookie(name,token,{...cookie,sameSite:'lax',maxAge:365*86400000})
    }
    if(w.testShop&&offerGoogle(req,slug))return res.redirect('/c/'+token+'?wallet=test')
    if(pickFirst)return res.redirect('/c/'+token)
    const query=req.query.manual==='1'||req.query.web==='1'?req.query:
      shop.entry_mode==='choice'?{manual:'1'}:shop.entry_mode==='web'?{web:'1'}:{}
    const flow=entry(req.get('user-agent')||'',query,fresh,apple.enabled)
    res.vary('User-Agent')
    if(flow==='pass')return res.redirect('/pass/'+token+'.pkpass')
    const web=()=>res.redirect('/c/'+token)
    if(flow==='web'||flow==='ipad-web')return web()
    const ua=req.get('user-agent')||''
    // Preserve automatic Wallet delivery on supported phones. A returning
    // customer or a browser without a usable pass goes straight to checkout.
    if(flow==='landing'&&fresh&&/Android/i.test(ua)&&offerGoogle(req,slug)&&!await pendingClass(slug)){
      const c=await db.one('SELECT * FROM cards WHERE id=?',[verify(token)])
      const s=await db.one('SELECT * FROM shops WHERE id=?',[slug])
      return saveGoogle(res,token,c,s)
    }
    if(flow==='landing')return web()
    if(flow==='manual'){
      const hasChoice=/iPhone|iPad|iPod/i.test(ua)?apple.enabled:
        (apple.enabled&&/Macintosh/i.test(ua))||(offerGoogle(req,slug)&&!await pendingClass(slug))
      if(!hasChoice)return web()
    }
    res.send(page(landing,await snapshot(db,token),token).replace('<body ', '<body data-entry="'+flow+'" '))
  }
  app.get('/api/landing/:slug',async(req,res)=>{
    const token=req.cookies['card_'+req.params.slug]
    const data=await snapshot(db,token)
    if(data?.slug!==req.params.slug)return res.sendStatus(404)
    const pending=await pendingClass(data.slug)
    res.json({...data,token,apple:apple.enabled,badge,wallet:offerGoogle(req,data.slug)&&!pending,pending:!!pending})
  })
  app.get('/c/:token',async(req,res)=>{
    const data=await snapshot(db,req.params.token)
    if(!data)return res.status(404).send('Card not found')
    const token=req.params.token
    const [initial,code]=await Promise.all([cardState(data,req),qr.toDataURL(token,{width:420,margin:4})])
    const showWallet=(initial.wallet||initial.walletTest)&&!initial.pending
    const walletLink=showWallet?'/c/'+token+'/save'+(initial.walletTest?'?wallet=test':''):''
    const walletHint=initial.pending?'Wallet is syncing. Your checkout QR still works.':
      initial.walletTest?'Test only · Use an approved Google account.':''
    const html=render(live,{...data,picking:data.choice?.pending?'yes':'no',initial:JSON.stringify(initial),code,walletLink,walletHint})
    res.send(page(html,data,token).replace('<!-- card-styles -->',()=>'<style>'+cardStyles+'</style>'))
  })
  app.get('/api/card/:token',async(req,res)=>{
    const data=await snapshot(db,req.params.token)
    if(!data)return res.sendStatus(404)
    res.json(await cardState(data,req))
  })
  app.get('/c/:token/qr.png',async(req,res)=>{
    if(!await snapshot(db,req.params.token))return res.sendStatus(404)
    res.type('png').send(await qr.toBuffer(req.params.token,{width:420,margin:4}))
  })
  app.get('/c/:token/save',rateLimit({...sharedStore(db,'wallet-save'),limit:30,windowMs:60000,
    handler:(req,res)=>res.redirect('/c/'+encodeURIComponent(req.params.token)+'?wallet=unavailable')}),async(req,res)=>{
    const id=verify(req.params.token)
    const c=id&&await db.one('SELECT * FROM cards WHERE id=?',[id])
    if(!c)return res.sendStatus(404)
    if(req.method==='HEAD'||!offerGoogle(req,c.shop_id)||await pendingClass(c.shop_id)||
      /prefetch|preview|prerender/i.test([req.get('purpose'),req.get('sec-purpose')].join(' ')))
      return res.redirect('/c/'+req.params.token)
    const s=await db.one('SELECT * FROM shops WHERE id=?',[c.shop_id])
    return saveGoogle(res,req.params.token,c,s)
  })
}
