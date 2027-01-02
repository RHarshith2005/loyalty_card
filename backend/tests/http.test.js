import {visitCard} from './browser.js'
import {randomBytes,randomUUID} from 'node:crypto'
import {digest} from '../src/auth/tokens.js'
import {otp} from '../src/auth/identity.js'
import {lifecycle} from '../src/loyalty/business.js'
import http from 'node:http'
import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {build} from '../src/server.js'
import {openDB} from '../src/database/db.js'
import {adminKey,base as publicOrigin} from '../src/config.js'
import qr from 'qrcode'
import {wallet} from '../src/wallet/wallet.js'

// HTTP fixtures inject a verified identity. firebase.test.js verifies the signed token exchange.
const firebase={origin:'https://securetoken.google.com/test-project',project:'test-project',hq:'test-provider',
  authenticate:async header=>header==='Bearer fixture'?{uid:'test-provider',expires:Date.now()+60000}:null}
const sid=token=>digest(['firebase',firebase.origin,firebase.hq,token].join(':'))
async function setup(t){
  const db=await openDB('',true)
  const app=await build(db,wallet(db,{issuer:'',json:''}),undefined,firebase)
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{server.closeAllConnections();server.close();await db.close()})
  const base='http://127.0.0.1:'+server.address().port
  const admin=randomBytes(32).toString('hex')
  await db.all("INSERT INTO sessions(sid,role,expires) VALUES(?,'hq',?)",[sid(admin),Date.now()+60000])
  const headers=secret=>secret?{'X-Portal':secret===adminKey?'hq':'owner',cookie:secret===adminKey?'phirse_hq='+admin:secret,'X-CSRF':digest('csrf:'+(secret===adminKey?admin:secret.split('=')[1]))}:{}
  const get=(path,cookie='')=>visitCard(base+path,{headers:{cookie},redirect:path.startsWith('/s/')?'manual':'follow'})
  const post=(path,body,cookie='',key='')=>fetch(base+'/api/'+path,{method:'POST',
    headers:{'Content-Type':'application/json',cookie,Authorization:'Bearer fixture','Idempotency-Key':randomUUID(),...(cookie.startsWith('staff=')?{'X-CSRF':digest('counter-csrf:'+cookie.slice(6))}:{}),...headers(key)},body:JSON.stringify(body)})
  const login=pin=>post('login',{shop:'noor-cafe',pin})
  return {get,post,db,login,base,hqGet:path=>visitCard(base+path,{headers:headers(adminKey)})}
}
const cookie=r=>r.headers.get('set-cookie').split(';')[0]
test('help is public, backup execution is restricted',async t=>{
  const {base}=await setup(t)
  const help=await fetch(base+'/support')
  assert.equal(help.status,200)
  assert.match(await help.text(),/id="stand"/)
  assert.match(await (await fetch(base+'/')).text(),/href="\/support"/)
  for(const method of ['GET','HEAD']){
    const denied=await fetch(base+'/api/cron/backup',{method,headers:{Authorization:'Bearer fixture'}})
    assert.equal(denied.status,401)
    assert.equal(denied.headers.get('cache-control'),'no-store')
  }
})
test('camera scans show progress, then the personal card without a second tap',async t=>{
  const {base,db,get}=await setup(t)
  const url=base+'/s/noor-cafe'
  const opening=await (await fetch(url)).text()
  assert.match(opening,/role="status"/)
  assert.match(opening,/Noor Cafe/)
  assert.doesNotMatch(opening,/Open my loyalty card/)
  assert.match(opening,/src="\/js\/join.js/)
  const external=await (await fetch(url,{headers:{'Sec-Fetch-Site':'cross-site'}})).text()
  assert.doesNotMatch(external,/src="\/js\/join.js/)
  assert.match(external,/type="submit"/)
  assert.equal((await db.all('SELECT id FROM cards')).length,0)
  const scan=await visitCard(url,{headers:{'user-agent':'Android'},redirect:'manual'})
  const link=scan.headers.get('location')
  assert.match(link,/^\/c\//)
  assert.equal((await get('/s/noor-cafe',cookie(scan))).headers.get('location'),link)
  const card=await get(link)
  assert.match(card.headers.get('cache-control'),/no-store/)
  const html=await card.text()
  assert.match(html,/0 \/ 8 stamps/)
  assert.match(html,/id="code" src="data:image\/png;base64,/)
  assert.match(html,/data-initial="/)
  assert.doesNotMatch(html,/Open my card|@import url/)
  assert.equal((await db.all('SELECT id FROM cards')).length,1)
})
test('shop text cannot escape the opening screen or embedded balance',async t=>{
  const {db,base,get}=await setup(t)
  await db.all('UPDATE shops SET name=?,reward_text=? WHERE id=?',['A "B" <script>x</script>','<img onerror=alert(1)>','noor-cafe'])
  const opening=await (await fetch(base+'/s/noor-cafe')).text()
  const scan=await get('/s/noor-cafe?web=1')
  const html=await (await get(scan.headers.get('location'))).text()
  for(const body of [opening,html]){
    assert.doesNotMatch(body,/<script>x|<img onerror/)
    assert.match(body,/&lt;script&gt;/)
  }
})
test('visual QR uses the public join URL, protects fixed modules and preserves the original PNG',async t=>{
  const {get,db}=await setup(t)
  const link=publicOrigin+'/s/noor-cafe'
  const {modules}=qr.create(link,{errorCorrectionLevel:'H'})
  const data=await (await get('/join/noor-cafe/matrix?url=https://example.org')).json()
  assert.deepEqual(data,{link,size:modules.size,bits:modules.data.join(''),fixed:modules.reservedBit.join('')})
  assert.equal((await get('/join/missing/matrix')).status,404)
  assert.equal((await get('/join/noor-cafe.png')).headers.get('content-type'),'image/png')
  assert.equal(Number((await db.one('SELECT count(*) AS n FROM cards')).n),0)
})
test('counter QR opens a web card directly, remembers it and separates new mobile browsers',async t=>{
  const {base,db,get}=await setup(t)
  const scan=(device,cookie='')=>visitCard(base+'/s/noor-cafe?web=1',
    {redirect:'manual',headers:{'user-agent':device,cookie}})
  const android=await scan('Mozilla/5.0 (Linux; Android 15) Mobile')
  const path=android.headers.get('location')
  assert.equal(android.status,302)
  assert.match(path,/^\/c\/[^/]+$/)
  assert.equal((await get(path)).status,200)
  assert.equal((await get(path+'/qr.png')).headers.get('content-type'),'image/png')
  const repeat=await scan('Android',cookie(android))
  assert.equal(repeat.headers.get('location'),path)
  const ios=await scan('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')
  assert.equal(ios.status,302)
  assert.match(ios.headers.get('location'),/^\/c\/[^/]+$/)
  assert.notEqual(ios.headers.get('location'),path)
  assert.equal((await db.all('SELECT id FROM cards')).length,2)
})
test('cookie reuse, authenticated stamp, SSE update, cooldown and refusal audit', {timeout:15000},async t=>{
  const {get,post,db,login}=await setup(t)
  const first=await get('/s/noor-cafe')
  const c=cookie(first)
  await get('/s/noor-cafe',c)
  assert.equal((await db.all('SELECT id FROM cards')).length,1)
  const {token}=await (await get('/api/landing/noor-cafe',c)).json()
  assert.equal((await get('/c/'+token+'/qr.png')).headers.get('content-type'),'image/png')
  assert.equal((await post('stamp',{token})).status,401)
  const auth=await login('4321')
  assert.match(auth.headers.get('set-cookie'),/HttpOnly.*SameSite=Strict/)
  const staff=cookie(auth)
  const events=await get('/c/'+token+'/events')
  const reader=events.body.pipeThrough(new TextDecoderStream()).getReader()
  assert.match((await reader.read()).value,/"stamps":0/)
  assert.equal((await post('stamp',{token},staff)).status,200)
  assert.match((await reader.read()).value,/"stamps":1/)
  await reader.cancel()
  assert.equal((await post('stamp',{token},staff)).status,409)
  assert.equal((await post('stamp',{token:'bad'},staff)).status,409)
  assert.equal((await db.all("SELECT * FROM stamp_log WHERE action='refused'")).length,2)
})
test('the sixth PIN attempt is blocked after five failures',async t=>{
  const {login}=await setup(t)
  for(let i=0;i<5;i++)assert.equal((await login('0000')).status,401)
  assert.equal((await login('4321')).status,429)
})
test('owner authentication, creation, editing and isolation',async t=>{
  const {post,get,login}=await setup(t)
  const data={original:null,id:'pink',theme:'rose',name:'Pink Rose',goal:9,accent_word:'Rose',
    lat:null,lng:null,pin:'123456',logo:null,reward_text:'One tea',cooldown_minutes:15}
  assert.equal((await post('admin',data)).status,401)
  assert.equal((await post('admin',{...data,pin:'1234'},'',adminKey)).status,400)
  assert.equal((await post('admin',data,'',adminKey)).status,200)
  assert.equal((await post('admin',{...data,pin:'',original:'pink',goal:7},'',adminKey)).status,200)
  const c=cookie(await get('/s/pink'))
  const {token,goal}=await (await get('/api/landing/pink',c)).json()
  assert.equal(goal,7)
  const staff=cookie(await login('4321'))
  assert.equal((await (await post('stamp',{token},staff)).json()).error,'This card belongs to another shop')
})
test('Wallet PNG sizes and conditional cache',async t=>{
  const {get}=await setup(t)
  for(const [path,w,h] of [['/img/hero/noor-cafe/3.png?v=1-3-active',1032,336],['/img/logo/noor-cafe.png',660,660]]){
    const r=await get(path)
    const bytes=Buffer.from(await r.arrayBuffer())
    assert.equal(bytes.readUInt32BE(16),w)
    assert.equal(bytes.readUInt32BE(20),h)
    assert.ok(r.headers.get('etag'))
    const status=await new Promise((resolve,reject)=>{
      http.get(r.url,{headers:{'If-None-Match':r.headers.get('etag')}},response=>{
        response.resume()
        resolve(response.statusCode)
      }).on('error',reject)
    })
    assert.equal(status,304)
  }
})


test('operator issues isolated shop access, owner controls the permanent tag and staff permissions',async t=>{
  const {get,post,login,db}=await setup(t)
  const data={original:null,id:'mint-juice',name:'Mint Juice',accent_word:'Juice',goal:7,reward_text:'A free juice',
    lat:null,lng:null,pin:'849211',logo:null,theme:'mint',cooldown_minutes:30,entry_mode:'web'}
  assert.equal((await post('admin',data,'',adminKey)).status,200)
  const issue=async()=>await (await post('hq/noor-cafe',{action:'invite'},'',adminKey)).json()
  const {link:inviteLink}=await issue()
  const claim=()=>post('auth/owner',{invite:inviteLink.split('invite=')[1]})
  const key=cookie(await claim())
  assert.equal((await claim()).status,401)
  const list=secret=>get('/api/admin',secret)
  const response=await (await list(key)).json()
  assert.equal(response.operator,false)
  assert.deepEqual(response.shops.map(s=>s.id),['noor-cafe'])
  assert.equal((await post('admin',{...data,original:data.id},'',key)).status,403)
  assert.equal((await post('hq/'+data.id,{action:'invite'},'',key)).status,401)
  const staff=cookie(await login('4321'))
  assert.equal((await post('staff/theme',{theme:'rose'},staff)).status,403)
  const draft={...data,id:'noor-cafe',name:'Noor Cafe',original:'noor-cafe',pin:'',staff_style:true}
  assert.equal((await post('admin',draft,'',key)).status,200)
  assert.equal((await post('staff/theme',{theme:'rose',goal:1},staff)).status,400)
  assert.equal((await post('staff/theme',{theme:'rose'},staff)).status,200)
  const root=await get("/health")
  const join=new URL('/s/noor-cafe',root.url)
  const web=await visitCard(join,{redirect:'manual'})
  assert.equal(web.status,302)
  const link=web.headers.get('location')
  const token=link.split('/').pop()
  assert.equal((await post('stamp',{token},staff)).status,200)
  assert.equal((await post('admin',{...draft,entry_mode:'choice',pin:'398094',theme:'aurora'},'',key)).status,200)
  const choice=await fetch(join,{headers:{cookie:cookie(web),'user-agent':'iPhone'},redirect:'manual'})
  assert.equal(choice.headers.get('location'),link) // No Wallet option to choose from.
  assert.equal((await db.all('SELECT id FROM cards')).length,1)
  const live=await (await get('/api/card/'+token)).json()
  assert.deepEqual([live.stamps,live.theme],[1,'aurora'])
  assert.equal((await post('staff/theme',{theme:'mint'},staff)).status,403)
  assert.equal((await get('/join/noor-cafe.png')).headers.get('content-type'),'image/png')
  assert.equal((await get('/join/nobody.png')).status,404)
  await issue()
  assert.equal((await list(key)).status,401)
})

test('staff shortcut is shop-scoped, PIN guarded, reusable for one shift and locked after sign-out',async t=>{
  const {get,login,db,post}=await setup(t)
  const path='/staff/noor-cafe/'
  const page=await get(path+'scan')
  assert.equal(new URL(page.url).pathname,path+'pin')
  const html=await page.text()
  assert.match(html,/Noor Cafe/)
  assert.ok(!html.includes('/scanner.js')&&!html.includes('4321'))
  const manifest=await (await get(path+'manifest.webmanifest')).json()
  assert.equal(manifest.display,'standalone')
  assert.equal(manifest.start_url,path+'scan')
  assert.equal(manifest.scope,path)
  assert.equal((await get('/staff-setup/noor-cafe.png')).headers.get('content-type'),'image/png')
  for(const icon of manifest.icons){
    const bytes=Buffer.from(await (await get(icon.src)).arrayBuffer())
    assert.equal(bytes.readUInt32BE(16),parseInt(icon.sizes))
  }
  const unlock=await login('4321')
  const staff=cookie(unlock)
  assert.equal((await unlock.json()).scanner,manifest.start_url)
  assert.match(unlock.headers.get('set-cookie'),/Max-Age=28800/)
  const reopened=await get(path+'pin',staff)
  assert.equal(new URL(reopened.url).pathname,manifest.start_url)
  assert.match(await reopened.text(),/id="camera"/)
  assert.equal((await get('/staff/unknown/scan',staff)).status,404)
  await db.all("INSERT INTO shops(id,name,reward_text,pin_hash) SELECT 'another','Another',reward_text,pin_hash FROM shops")
  assert.equal(new URL((await get('/staff/another/scan',staff)).url).pathname,'/staff/another/pin')
  const logout=await post('logout',{},staff)
  assert.match(logout.headers.get('set-cookie'),/staff=;/)
  assert.equal(new URL((await get(path+'scan')).url).pathname,path+'pin')
})

test('previews render without card issuance and anonymous staff cannot list cafés',async t=>{
  const {base,get,db}=await setup(t)
  for(const headers of [{'user-agent':'WhatsApp'},{'sec-purpose':'prefetch'},{'user-agent':'Slackbot'}]){
    const r=await fetch(base+'/s/noor-cafe?web=1',{headers})
    assert.match(await r.text(),/Noor Cafe/)
    assert.equal(r.headers.get('set-cookie'),null)
  }
  assert.equal((await db.all('SELECT id FROM cards')).length,0)
  const r=await get('/api/staff')
  assert.equal(r.status,401)
  assert.ok(!(await r.text()).includes('noor-cafe'))
})
test('shop-wide throttle leaves a separate remembered-device lane',async t=>{
  const {db}=await setup(t)
  const {admit,remember}=await import('../src/auth/pin-limit.js')
  const shop=await db.one('SELECT * FROM shops')
  for(let i=0;i<16;i++)assert.equal(await admit(db,shop,'',1),true)
  assert.equal(await admit(db,shop,'',1),false)
  let marker
  remember({cookie:(_,value)=>{marker=value}},shop)
  assert.equal(await admit(db,shop,marker,1),true)
  assert.equal(await admit(db,{...shop,id:'another'},'',1),true)
  assert.equal(await admit(db,shop,'',12000),true)
})
test('release dependencies exclude the archive utility and old vulnerable versions',async()=>{
  const {readFileSync}=await import('node:fs')
  const d=JSON.parse(readFileSync('package-lock.json')).packages
  assert.ok(!d['node_modules/adm-zip'])
  assert.equal(d['node_modules/node-forge'].version,'1.6.0')
  assert.equal(d['node_modules/sharp'].version,'0.35.6')
})

test('billing boundaries use inclusive dates at midnight in India',()=>{
  const plan={trial_end:'2026-12-10',grace:2}
  const at=t=>lifecycle(plan,Date.parse(t)).status
  assert.equal(at('2026-12-10T18:29:59Z'),'trial')
  assert.equal(at('2026-12-10T18:30:00Z'),'grace')
  assert.equal(at('2026-12-12T18:30:00Z'),'paused')
  assert.equal(lifecycle({...plan,paid_until:'2026-12-30'},Date.parse('2026-12-11')).status,'active')
})
test('provider OTP, replay prevention, session and CSRF',async t=>{
  const {post,get}=await setup(t)
  process.env.HQ_TOTP_HEX=randomBytes(20).toString('hex')
  process.env.HQ_RECOVERY_HASHES='none'
  const code=otp(process.env.HQ_TOTP_HEX,Math.floor(Date.now()/30000))
  const signIn=()=>post('auth/hq',{code})
  const r=await signIn()
  assert.equal(r.status,200)
  assert.equal((await signIn()).status,401)
  assert.equal((await post('hq/noor-cafe',{action:'invite'},cookie(r))).status,403)
  assert.equal((await get('/api/admin',cookie(r))).status,401)
  assert.equal(otp(Buffer.from('12345678901234567890').toString('hex'),1),'287082')
})
test('Google reviews are optional, scoped, counted separately and independent of rewards',async t=>{
  const {db,get,hqGet,post,login,base}=await setup(t)
  const edit=(body,key=adminKey,id='noor-cafe')=>post('admin/reviews/'+id,body,'',key)
  const link='https://g.page/r/TestCafe123/review'
  const read=async()=> (await (await hqGet('/api/admin')).json()).shops.find(s=>s.id==='noor-cafe').reviews
  const follow=(source,options)=>fetch(base+'/review/noor-cafe/'+source,{...options,redirect:'manual'})
  const owner=randomUUID(),key='phirse_owner='+owner
  await db.all("INSERT INTO sessions(sid,role,shop_id,expires) VALUES(?,'owner','noor-cafe',?)",[sid(owner),Date.now()+60000])
  const staff=cookie(await login('4321'))
  const c=cookie(await get('/s/noor-cafe'))
  const {token}=await (await get('/api/landing/noor-cafe',c)).json()
  const card=async()=> (await get('/api/card/'+token)).json()
  assert.equal((await follow('qr')).status,404)
  assert.equal((await card()).reviews,false)
  assert.equal((await edit({url:link,version:0},key)).status,403)
  const enable={mode:'both',url:link,version:0}
  for(const url of ['https://example.com','https://g.page.bad/r/t/review','https://g.page@evil.test/r/t/review','https://g.page/r/t/review?next=bad','http://g.page/r/id/review','https://www.google.com/url?q=evil']){
    assert.equal((await edit({...enable,url})).status,400)
  }
  assert.equal((await edit(enable)).status,204)
  assert.equal((await edit(enable)).status,409)
  assert.equal((await card()).reviews,true)
  assert.equal((await follow('other')).status,404)
  assert.equal((await follow('qr',{method:'HEAD'})).status,302)
  await follow('qr',{headers:{purpose:'prefetch'}})
  for(const source of ['qr','nfc','card']){
    const response=await follow(source)
    assert.equal(response.status,302)
    assert.equal(response.headers.get('location'),link)
    assert.equal(response.headers.get('referrer-policy'),'no-referrer')
  }
  const {counts,version}=await read()
  assert.deepEqual(counts,{qr:1,nfc:1,card:1})
  assert.equal((await card()).stamps,0)
  assert.equal((await edit({version,url:link},key,'other-cafe')).status,403)
  assert.equal((await edit({...enable,mode:'reviews',version},key)).status,403)
  const url='https://search.google.com/local/writereview?placeid=ChIJTestCafe'
  assert.equal((await edit({version,url},key)).status,204)
  assert.equal((await follow('qr')).headers.get('location'),url)
  assert.equal((await edit({version:(await read()).version,mode:'reviews',url})).status,204)
  assert.equal((await get('/s/noor-cafe')).headers.get('location'),'/review/noor-cafe/qr')
  assert.equal((await get('/s/noor-cafe',c)).headers.get('location'),'/c/'+token)
  assert.equal((await post('stamp',{token},staff)).status,409)
  assert.equal((await db.one('SELECT count(*) AS n FROM cards')).n,1)
  assert.equal((await edit({version:(await read()).version,mode:'loyalty',url:''})).status,204)
  assert.equal((await follow('qr')).status,404)
  assert.equal((await card()).reviews,false)
  assert.equal((await post('stamp',{token},staff)).status,200)
})

test('new businesses can publish reviews only from setup',async t=>{
  const {post,get}=await setup(t)
  const reviews={mode:'reviews',url:'https://g.page/r/Oak123/review'}
  const result=await post('admin',{id:'oak-reviews',original:null,name:'Oak Café',accent_word:'',goal:8,theme:'chai',
    reward_text:'Coffee',pin:'562417',lat:null,lng:null,logo:null,cooldown_minutes:60,reviews},'',adminKey)
  assert.equal(result.status,200)
  assert.equal((await get('/s/oak-reviews')).headers.get('location'),'/review/oak-reviews/qr')
})

test('billing renews once under contention and protects receipt ownership',async t=>{
  const {post,db,hqGet,get}=await setup(t)
  const dashboard=async()=> (await hqGet('/api/admin')).json()
  const {day:today}=await dashboard()
  await db.all("UPDATE shops SET monthly=499,setup=999,trial_end=? WHERE id='noor-cafe'",[today])
  await db.all("INSERT INTO shops(id,name,reward_text,pin_hash) VALUES('oak','Oak','Chai','disabled')")
  const noor=data=>data.shops.find(s=>s.id==='noor-cafe')
  const {billing}=noor(await dashboard())
  assert.equal(billing.amount,1498)
  assert.equal(billing.days,0)
  const record=(amount=1498,key=adminKey)=>post('hq/noor-cafe',{action:'renew',method:'UPI',amount,receipt:randomUUID(),quote:billing.quote,note:'test'},'',key)
  const owner=async id=>{
    const token=randomUUID()
    await db.all("INSERT INTO sessions(sid,role,shop_id,expires) VALUES(?,'owner',?,?)",[sid(token),id,Date.now()+60000])
    return 'phirse_owner='+token
  }
  const a=await owner('noor-cafe'),b=await owner('oak')
  assert.equal((await record(1498,a)).status,401)
  assert.equal((await record(499)).status,409)
  const results=await Promise.all([record(),record()])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
  const after=await dashboard()
  assert.equal(after.payments.length,1)
  assert.equal(after.overview.billing.mrr,499)
  assert.equal(after.overview.billing.received,1498)
  assert.equal(noor(after).paid_until,billing.through)
  assert.equal(noor(after).billing.amount,499)
  const stale={action:'plan',terms:{cycle:'monthly',monthly:499,plan:'Café',setup:999,grace:5,trial_end:today,paid_until:null},expectedPaidUntil:null}
  assert.equal((await post('hq/noor-cafe',stale,'',adminKey)).status,409)
  const manual={action:'payment',method:'Cash',amount:499,note:'',paid_until:billing.through,receipt:randomUUID(),expectedPaidUntil:null}
  assert.equal((await post('hq/noor-cafe',manual,'',adminKey)).status,409)
  assert.equal((await dashboard()).payments.length,1)
  const path='/api/admin/receipts/'+after.payments[0].id
  assert.equal((await get(path)).status,401)
  assert.equal((await get(path,b)).status,404)
  assert.equal((await hqGet(path)).status,200)
  const receipt=await get(path,a)
  assert.match(receipt.headers.get('content-type'),/application\/pdf/)
  const bytes=Buffer.from(await receipt.arrayBuffer()).toString('latin1')
  assert.match(bytes,/^%PDF-/)
  assert.match(bytes,/INR 1,498/)
  assert.match(bytes,/noor-cafe/)
  assert.doesNotMatch(bytes,/test/)
  const other=await (await get('/api/admin',b)).json()
  assert.equal(other.payments.length,0)
  assert.equal(other.overview,undefined)
})
test('pausing preserves earned rewards and recording a payment is idempotent',async t=>{
  const {post,get,db,login}=await setup(t)
  const edit=d=>post('hq/noor-cafe',d,'',adminKey)
  const staff=cookie(await login('4321'))
  const c=cookie(await get('/s/noor-cafe'))
  const {token}=await (await get('/api/landing/noor-cafe',c)).json()
  assert.equal((await edit({action:'status',manual:'paused'})).status,200)
  assert.equal((await get('/s/noor-cafe')).status,403)
  assert.equal((await get('/s/noor-cafe',c)).headers.get('location'),'/c/'+token)
  assert.equal((await post('stamp',{token},staff)).status,409)
  await db.all("UPDATE cards SET stamps=8,state='reward_ready'")
  assert.equal((await post('redeem',{token},staff)).status,200)
  assert.equal((await post('redeem',{token},staff)).status,409)
  const payment={action:'payment',amount:499,method:'Cash',receipt:randomUUID(),paid_until:'2030-01-01',note:'trial'}
  assert.equal((await edit(payment)).status,200)
  assert.equal((await edit(payment)).status,409)
})

test('only the owning shop can manage a cashier, disabling one leaves others signed in',async t=>{
 const {db,post,login,get}=await setup(t)
 const token=randomUUID()
 const key='phirse_owner='+token
 await db.all("INSERT INTO sessions(sid,role,shop_id,expires) VALUES(?,'owner','noor-cafe',?)",[sid(token),Date.now()+60000])
 const team=d=>post('admin/team',d,'',key)
 await db.all("INSERT INTO shops(id,name,reward_text,pin_hash) SELECT 'away','Away',reward_text,pin_hash FROM shops")
 await db.all("INSERT INTO cashiers(shop_id,id,name) VALUES('away',?,'Elsewhere')",['a'.repeat(32)])
 assert.equal((await team({action:'disable',id:'a'.repeat(32)})).status,409)
 assert.equal((await team({action:'add',name:'Dev',pin:'184319'})).status,200)
 const first=cookie(await login('184319')),shared=cookie(await login('4321'))
 const data=await (await get('/api/admin',key)).json()
 assert.equal(data.owner.team.length,1)
 assert.equal(data.owner.reports.length,2)
 assert.equal((await get('/api/staff',first)).status,200)
 await team({action:'disable',id:data.owner.team[0].id})
 assert.equal((await get('/api/staff',first)).status,401)
 assert.equal((await get('/api/staff',shared)).status,200)
})
test('spreadsheet formulas and quotes are escaped',async()=>{
 const {csv}=await import('../../frontend/public/js/export.js')
 assert.ok(csv([['  =2+2','"']]).includes("'  =2+2"))
})

test('checkout code is one-time, undo restores cooldown and expires after one minute',async t=>{
 const {post,get,db,login}=await setup(t)
 const c=cookie(await get('/s/noor-cafe'))
 const {token}=await (await get('/api/landing/noor-cafe',c)).json()
 const {code}=await (await post('checkout-code',{token})).json()
 const staff=cookie(await login('4321'))
 assert.equal((await post('resolve-code',{code})).status,401)
 assert.equal((await (await post('resolve-code',{code},staff)).json()).token,token)
 assert.equal((await post('resolve-code',{code},staff)).status,409)
 const stamp=async()=>await (await post('stamp',{token},staff)).json()
 const {undo}=await stamp()
 assert.equal((await post('undo',{undo},staff)).status,200)
 assert.equal((await post('undo',{undo},staff)).status,409)
 const next=await stamp()
 assert.equal(next.stamps,1)
 await db.all("UPDATE stamp_log SET at='2000-01-01T00:00:00.000Z'")
 assert.equal((await post('undo',{undo:next.undo},staff)).status,409)
})

test('recovery codes work once, owner keys are rejected and Google sessions expire',async t=>{
  const {db,post,get}=await setup(t)
  const {createHmac}=await import('node:crypto')
  const code=randomUUID()
  process.env.HQ_TOTP_HEX=randomBytes(20).toString('hex')
  process.env.HQ_RECOVERY_HASHES=createHmac('sha256',Buffer.from(process.env.HQ_TOTP_HEX,'hex')).update(code).digest('hex')
  const recovery=()=>post('auth/hq',{code})
  assert.equal((await recovery()).status,200)
  assert.equal((await recovery()).status,401)
  const key=randomUUID()
  await db.all('UPDATE shops SET owner_hash=?',[digest('owner:'+key)])
  assert.equal((await post('auth/owner',{key})).status,400)
  const invite=randomBytes(32).toString('base64url')
  await db.all('UPDATE shops SET invite_hash=?,invite_expiry=?',[digest('invite:'+invite),Date.now()+60000])
  const session=cookie(await post('auth/owner',{invite}))
  assert.equal((await get('/api/admin',session)).status,200)
  await db.all('UPDATE sessions SET expires=0')
  assert.equal((await get('/api/admin',session)).status,401)
})
test('Wallet testing is opt-in for one shop and never hijacks a normal scan',async t=>{
  const db=await openDB('',true)
  const w={enabled:true,testShop:'noor-cafe',save:async()=> 'https://pay.google.com/test'}
  const server=(await build(db,w)).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close();db.close()})
  const get=(path,cookie='')=>visitCard('http://127.0.0.1:'+server.address().port+path,
    {redirect:'manual',headers:{'user-agent':'Android',cookie}})
  const first=await get('/s/noor-cafe')
  const link=first.headers.get('location')
  assert.match(link,/^\/c\//)
  const normal=await (await get(link)).text()
  const button=normal.indexOf('id="wallet"')
  assert.ok(button>normal.indexOf('id="code"')&&button<normal.indexOf('id="preferences"'))
  assert.ok(normal.includes('href="'+link+'/save?wallet=test"'))
  assert.match(normal,/Test only/)
  const state=await (await get('/api/card/'+link.slice(3))).json()
  assert.equal(state.wallet,false)
  assert.equal(state.walletTest,true)
  const test=await get('/s/noor-cafe?wallet=test',cookie(first))
  assert.equal(test.headers.get('location'),link+'?wallet=test')
  assert.match(await (await get(link+'?wallet=test')).text(),/&quot;wallet&quot;:true/)
  assert.equal((await get(link+'/save?wallet=test')).headers.get('location'),'https://pay.google.com/test')
  assert.equal((await get(link+'/save')).headers.get('location'),link)
  await db.all("INSERT INTO wallet_jobs(job) VALUES('shop:noor-cafe')")
  const syncing=await (await get(link)).text()
  assert.match(syncing,/Wallet is syncing/)
  assert.ok(!syncing.includes('/save?wallet=test'))
  await db.all("DELETE FROM wallet_jobs WHERE job='shop:noor-cafe'")
  w.testShop='other'
  const other=await (await get(link)).text()
  assert.ok(!other.includes('/save?wallet=test')&&!other.includes('Test only'))
  assert.equal((await get(link+'/save?wallet=test')).headers.get('location'),link)
  assert.equal((await db.all('SELECT id FROM cards')).length,1)
})
test('Google Wallet saves from a web card preserve the card during outages and class sync',async t=>{
  const db=await openDB('',true)
  let calls=0,fail=true
  const app=await build(db,{enabled:true,save:async()=>{
    calls++
    if(fail)throw Error('simulated Google outage')
    return 'https://pay.google.com/test'
  }})
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close();db.close()})
  const get=(path,headers={})=>visitCard('http://127.0.0.1:'+server.address().port+path,{redirect:'manual',headers})
  const first=await get('/s/noor-cafe',{'user-agent':'Android'})
  const path=first.headers.get('location').split('?')[0]
  assert.ok(path.startsWith('/c/'))
  assert.ok(first.headers.get('location').endsWith('?wallet=unavailable'))
  assert.ok((await (await get(path)).text()).includes('id="wallet"'))
  assert.equal((await (await get('/api/card/'+path.slice(3))).json()).wallet,true)
  assert.equal((await get(path+'/save')).headers.get('location'),path+'?wallet=unavailable')
  fail=false
  assert.equal((await get(path+'/save')).headers.get('location'),'https://pay.google.com/test')
  assert.equal((await get(path+'/save',{purpose:'prefetch'})).headers.get('location'),path)
  assert.equal((await get('/c/invalid/save')).status,404)
  await db.all("INSERT INTO wallet_jobs(job) VALUES('shop:noor-cafe')")
  assert.equal((await get(path+'/save')).headers.get('location'),path)
  assert.equal((await (await get('/api/card/'+path.slice(3))).json()).wallet,false)
  assert.equal(calls,3)
  assert.equal((await db.one('SELECT count(*) AS n FROM cards')).n,1)
})
test('Android joins route to ready Google Wallet only, manual entry remains selectable',async t=>{
  const db=await openDB('',true)
  const app=await build(db,{enabled:true,save:()=> 'https://pay.google.com/test',queue:async()=>{}})
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close();db.close()})
  const visit=(query='')=>visitCard('http://127.0.0.1:'+server.address().port+'/s/noor-cafe'+query,{redirect:'manual',headers:{'user-agent':'Android'}})
  assert.equal((await visit()).headers.get('location'),'https://pay.google.com/test')
  assert.equal((await visit('?manual=1')).status,200)
  await db.all("INSERT INTO wallet_jobs(job) VALUES('shop:noor-cafe')")
  assert.match((await visit()).headers.get('location'),/^\/c\//)
})

test('HQ drafts, publishing, privacy, branch assignment, stable QR and revision history',async t=>{
  const {post,get,db,hqGet}=await setup(t)
  const hq=(path,data)=>post(path,data,'',adminKey)
  const profile={owner:'Priya',email:'private@example.org',notes:'HQ only',branches:['North','South'],listed:true}
  const design={surface:'gradient',ink:'#ffffff',background:'#551122',accent:'#aabbcc',icon:'heart',tagline:'Hello'}
  const data={id:'oak-test',name:'Oak & Tea',goal:5,theme:'rose',reward_text:'Free chai',cooldown_minutes:0,
    design,profile,lat:null,lng:null,logo:null,accent_word:''}
  const save=payload=>hq('studio',{kind:'draft',name:data.name,payload})
  assert.equal((await save({...data,pin:'123456'})).status,400)
  const {id}=await (await save(data)).json()
  const item=await (await hqGet('/api/studio/'+id)).json()
  assert.deepEqual(item.payload.profile,profile)
  assert.equal((await get('/s/oak-test')).status,404)
  assert.equal((await get('/api/studio/'+id)).status,401)
  assert.equal((await hq('admin',{...data,original:null,pin:'123456',draft:id})).status,200)
  assert.equal((await hqGet('/api/studio/'+id)).status,404)
  const directory=await (await get('/businesses')).text()
  assert.match(directory,/Oak &amp; Tea/)
  assert.doesNotMatch(directory,/Priya|private@example|HQ only/)
  const owner=randomUUID(),key='phirse_owner='+owner
  await db.all("INSERT INTO sessions(sid,role,shop_id,expires) VALUES(?,'owner','oak-test',?)",[sid(owner),Date.now()+60000])
  assert.equal((await get('/api/hq/oak-test/insights',key)).status,401)
  assert.doesNotMatch(await (await get('/api/admin',key)).text(),/Priya|private@example|HQ only/)
  const update={...data,original:data.id,pin:'',revision:1,design:{...design,tagline:'New design'}}
  assert.equal((await post('admin',update,'',key)).status,403)
  const staff={action:'add',shop:data.id,pin:'476120',name:'Cashier',branch:'North'}
  assert.equal((await post('admin/team',staff,'',key)).status,403)
  assert.equal((await hq('admin/team',staff)).status,200)
  const qr=async()=>Buffer.from(await (await get('/join/oak-test.png')).arrayBuffer())
  const before=await qr()
  const c=cookie(await get('/s/oak-test'))
  const snapshot=async()=>(await get('/api/landing/oak-test',c)).json()
  const card=await snapshot()
  assert.deepEqual(card.design,design)
  assert.equal(card.profile,undefined)
  const session=cookie(await post('login',{shop:data.id,pin:staff.pin}))
  assert.equal((await post('stamp',{token:card.token},session)).status,200)
  assert.equal((await hq('admin',update)).status,200)
  assert.equal((await hq('admin',update)).status,409)
  const after=await snapshot()
  assert.equal(after.token,card.token)
  assert.equal(after.stamps,1)
  assert.equal(after.design.tagline,'New design')
  assert.deepEqual(await qr(),before)
  const detail=await (await hqGet('/api/hq/oak-test/insights')).json()
  assert.equal(detail.team[0].branch,'North')
  assert.equal(detail.team[0].stamps,1)
  assert.equal(detail.cards.length,1)
  assert.equal(detail.history.length,1)
  assert.deepEqual((await (await hqGet('/api/studio/'+detail.history[0].id)).json()).payload.design,design)
})

test('new programs enforce welcome, spend, inactivity, expiry and one-time redemption',async t=>{
  const {get,post,db}=await setup(t)
  const d={id:'oak',name:'Oak',goal:3,theme:'chai',reward_text:'Tea',cooldown_minutes:0,
    original:null,pin:'645123',lat:null,lng:null,logo:null,accent_word:'',
    rules:{welcome:2,minimum:50,repeat:false,stampDays:10,rewardDays:2}}
  assert.equal((await post('admin',d,'',adminKey)).status,200)
  const c=cookie(await get('/s/oak'))
  const read=async()=>(await get('/api/landing/oak',c)).json()
  const {token,stamps}=await read()
  assert.equal(stamps,2)
  const session=cookie(await post('login',{shop:d.id,pin:d.pin}))
  const stamp=amount=>post('stamp',{token,amount},session)
  assert.equal((await (await stamp()).json()).minimum,50)
  assert.equal((await stamp(49)).status,409)
  assert.equal((await stamp(50)).status,200)
  assert.equal((await read()).state,'reward_ready')
  await db.all("UPDATE cards SET valid_until=? WHERE shop_id='oak'",[Date.now()-1])
  assert.equal((await read()).stamps,0)
  assert.equal((await post('redeem',{token},session)).status,409)
  for(let i=0;i<3;i++){
    await new Promise(resolve=>setTimeout(resolve,2050))
    assert.equal((await stamp(100)).status,200)
  }
  assert.equal((await post('redeem',{token},session)).status,200)
  assert.equal((await stamp(100)).status,409)
})

test('frontend assets keep their URLs and private project files stay outside the web root',async t=>{
  const {get}=await setup(t)
  for(const path of ['/','/hq','/admin','/staff','/businesses','/terms','/privacy','/demo.html',
    '/css/admin.css','/js/studio.js','/js/card.js','/qr-worker.js','/phirse.svg']){
    assert.equal((await get(path)).status,200,path)
  }
  for(const path of ['/backend/.env','/backend/src/config.js','/backend/data/cards.sqlite',
    '/frontend/views/admin.html','/views/admin.html','/package.json','/server.js']){
    assert.equal((await get(path)).status,404,path)
  }
})

test('studio drafts and templates only persist validated raster images',async t=>{
  const {post,hqGet}=await setup(t)
  const save=(payload,kind='draft')=>post('studio',{name:'Fixture',kind,payload},'',adminKey)
  const fake='data:image/png;base64,'+Buffer.from('<svg/>').toString('base64')
  assert.equal((await save({logo:fake})).status,400)
  assert.equal((await save({artwork:fake},'template')).status,400)
  const sharp=(await import('sharp')).default
  const png=await sharp({create:{width:10,height:10,channels:3,background:'#abc'}}).png().toBuffer()
  const art='data:image/png;base64,'+png.toString('base64')
  assert.equal((await save({logo:art.replace('png','jpeg')})).status,400)
  const {id}=await (await save({artwork:art})).json()
  assert.match((await (await hqGet('/api/studio/'+id)).json()).payload.artwork,/^data:image\/webp;base64,/)
})

test('hardening: reject compressed requests and cap routine JSON while preserving authenticated design uploads',async t=>{
  const {base,post}=await setup(t)
  const {gzipSync}=await import('node:zlib')
  const packed=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json','Content-Encoding':'gzip'},
    body:gzipSync(JSON.stringify({shop:'noor-cafe',pin:'4321'}))})
  assert.equal(packed.status,415)
  const large={padding:'z'.repeat(40000)}
  assert.equal((await post('login',large)).status,413)
  assert.equal((await post('admin',large)).status,401)
  assert.equal((await post('studio',large)).status,401)
  assert.equal((await post('admin',large,'',adminKey)).status,400)
})
test('hardening: guard camera, private pages and API errors without breaking the scanner',async t=>{
  const {get,base}=await setup(t)
  for(const path of ['/hq','/staff/noor-cafe/scan','/support']){
    const res=await get(path)
    assert.match(res.headers.get('permissions-policy')||'',/microphone=\(\)/)
    assert.match(res.headers.get('permissions-policy')||'',path.includes('/staff/')?/camera=\(self\)/:/camera=\(\)/)
    assert.match(res.headers.get('content-security-policy')||'',/frame-ancestors 'none'/)
  }
  const denied=await fetch(base+'/api/admin',{headers:{Origin:'https://other.invalid'}})
  assert.equal(denied.status,403)
  assert.match(denied.headers.get('cache-control')||'',/no-store/)
  assert.equal((await get('/api/admin','phirse_owner=j%3A%7B%7D')).status,400)
  assert.equal((await get('/api/admin','other=j%3A%7B%7D')).status,401)
})
test('hardening: limit provider second-factor retries after verified Google sign-in',async t=>{
  const {post}=await setup(t)
  const {HQ_TOTP_HEX,HQ_RECOVERY_HASHES}=process.env
  t.after(()=>{
    for(const [name,value] of Object.entries({HQ_TOTP_HEX,HQ_RECOVERY_HASHES}))
      if(value===undefined)delete process.env[name]
      else process.env[name]=value
  })
  process.env.HQ_TOTP_HEX=randomBytes(20).toString('hex')
  process.env.HQ_RECOVERY_HASHES='unused'
  for(let i=0;i<5;i++)assert.equal((await post('auth/hq',{code:'invalid'})).status,401)
  assert.equal((await post('auth/hq',{code:'invalid'})).status,429)
})
test('hardening: bound failed PIN attempts across café IDs',async t=>{
  const {post}=await setup(t)
  const attempt=i=>post('login',{shop:'missing-'+i,pin:'182739'})
  for(let i=0;i<15;i++)assert.equal((await attempt(i)).status,401)
  assert.equal((await attempt(15)).status,429)
})

test('hardening: staff access revoked before a theme edit takes effect immediately',async t=>{
  const {db,login,post}=await setup(t)
  await db.all("UPDATE shops SET staff_style=1 WHERE id='noor-cafe'")
  const staff=cookie(await login('4321'))
  const tx=db.tx
  db.tx=async job=>{
    db.tx=tx
    await db.all("DELETE FROM sessions WHERE role='staff'")
    return tx(job)
  }
  assert.equal((await post('staff/theme',{theme:'mint'},staff)).status,403)
  assert.equal((await db.one("SELECT theme FROM shops WHERE id='noor-cafe'")).theme,'chai')
})

async function rewardFixture(t){
  const ctx=await setup(t)
  const {post,get,hqGet,login,db}=ctx
  const shop='noor-cafe'
  const menu={enabled:true,items:[
    {id:randomUUID(),name:'Free brownie',goal:3,enabled:true},
    {id:randomUUID(),name:'Free tea',goal:5,enabled:true},
    {id:randomUUID(),name:'Private option',goal:4,enabled:false}
  ]}
  const readShop=async()=> (await (await hqGet('/api/admin')).json()).shops.find(s=>s.id===shop)
  const form=async()=>({id:shop,original:shop,theme:'chai',name:'Noor Cafe',accent_word:'Cafe',pin:'',
    goal:8,reward_text:'Free bun maska',lat:null,lng:null,logo:null,cooldown_minutes:0,revision:(await readShop()).revision,menu})
  const save=async(data={})=>post('admin',{...await form(),...data},'',adminKey)
  const join=async()=> (await get('/s/'+shop)).headers.get('location').split('/')[2]
  const read=async token=>(await get('/api/card/'+token)).json()
  const select=async(token,index,version)=>post('reward-choice',{token,item:menu.items[index].id,version:version||(await read(token)).choice.version})
  const staff=cookie(await login('4321'))
  return {...ctx,menu,form,save,join,read,select,readShop,staff,shop}
}
test('reward menu: server selects the goal, freezes the choice and renews on the original QR',async t=>{
  const {save,join,menu,read,select,readShop,staff,post,get,db}=await rewardFixture(t)
  assert.equal((await save()).status,200)
  const token=await join()
  let state=await read(token)
  assert.equal(state.choice.pending,true)
  assert.equal(state.choice.items.length,2)
  assert.ok(!JSON.stringify(state).includes('Private option'))
  assert.equal((await post('stamp',{token},staff)).status,409)
  assert.equal((await select(token,2)).status,409)
  const version=state.choice.version
  assert.equal((await post('reward-choice',{token,item:menu.items[0].id,version,goal:1})).status,400)
  assert.equal((await post('reward-choice',{token:'invalid',item:menu.items[0].id,version})).status,404)
  const competing=await Promise.all([select(token,1,version),select(token,1,version)])
  assert.deepEqual(competing.map(r=>r.status).sort(),[200,409])
  assert.equal((await read(token)).goal,5)
  assert.equal((await select(token,0)).status,200)
  const before=await read(token)
  assert.equal(before.goal,3)
  assert.equal(before.reward_text,'Free brownie')
  const first=await (await post('stamp',{token},staff)).json()
  assert.equal(first.reward,'Free brownie')
  assert.equal((await select(token,1,before.choice.version)).status,409)
  menu.items.shift()
  assert.equal((await save()).status,200)
  state=await read(token)
  assert.equal(state.reward_text,'Free brownie')
  assert.equal(state.goal,3)
  assert.deepEqual(state.choice.items,[])
  const {passRow}=await import('../src/wallet/apple.js')
  const card=await passRow(db,(await db.one('SELECT id FROM cards')).id)
  assert.equal(card.reward_text,'Free brownie')
  assert.equal(card.goal,3)
  for(let i=0;i<2;i++){
    await db.all("DELETE FROM rate_buckets WHERE expires IS NOT NULL")
    assert.equal((await post('stamp',{token},staff)).status,200)
  }
  assert.equal((await read(token)).state,'reward_ready')
  const redeemed=await (await post('redeem',{token},staff)).json()
  assert.equal(redeemed.reward,'Free brownie')
  assert.equal(redeemed.chooseNext,true)
  assert.equal((await post('redeem',{token},staff)).status,409)
  const next=await read(token)
  assert.equal(next.card_number,2)
  assert.equal(next.stamps,0)
  assert.equal(next.choice.pending,true)
  assert.equal((await select(token,0,before.choice.version)).status,409)
  assert.equal((await select(token,0)).status,200)
  assert.equal((await read(token)).reward_text,'Free tea')
  assert.equal((await save({rules:{repeat:false}})).status,409)
  assert.equal((await get('/c/'+token+'/qr.png')).status,200)
  assert.ok((await readShop()).rewardStats.some(i=>i.name==='Free brownie'&&i.redeemed===1&&i.selected===1))
})
test('reward menu: authorisation, tenant scoping, media validation and stale catalogues',async t=>{
  const {save,menu,form,staff,post,get,db,readShop,join,select,read,shop}=await rewardFixture(t)
  const owner=randomUUID(),other=randomUUID()
  for(const [key,id] of [[owner,shop],[other,shop]])await db.all("INSERT INTO sessions(sid,role,shop_id,expires) VALUES(?,'owner',?,?)",[sid(key),id,Date.now()+60000])
  assert.equal((await post('admin',await form(),staff)).status,401)
  const otherShop={...await form(),id:'second-cafe',original:null,pin:'369481'}
  assert.equal((await post('admin',otherShop,'',adminKey)).status,200)
  await db.all('UPDATE sessions SET shop_id=? WHERE sid=?',['second-cafe',sid(other)])
  assert.equal((await post('admin',await form(),'','phirse_owner='+other)).status,403)
  assert.equal((await save({rules:{welcome:3}})).status,409)
  assert.equal((await save({menu:{enabled:true,items:[]}})).status,400)
  assert.equal((await save({menu:{enabled:true,items:[menu.items[0],menu.items[0]]}})).status,400)
  menu.items[0].upload='data:image/png;base64,'+Buffer.from('<svg/>').toString('base64')
  assert.equal((await save()).status,400)
  menu.items[0].upload=await qr.toDataURL('image fixture',{width:120})
  const old=await form()
  assert.equal((await post('admin',old,'','phirse_owner='+owner)).status,200)
  assert.equal((await post('admin',old,'',adminKey)).status,409)
  const photo=(await readShop()).menu.items[0].photo
  assert.match((await get('/img/reward/'+shop+'/'+photo+'.webp')).headers.get('content-type'),/image\/webp/)
  assert.equal((await get('/img/reward/second-cafe/'+photo+'.webp')).status,404)
  delete menu.items[0].upload
  menu.items[1].photo=photo
  assert.equal((await save()).status,409)
  delete menu.items[1].photo
  const token=await join(),version=(await read(token)).choice.version
  menu.items[0].name='Free cake'
  assert.equal((await save()).status,200)
  assert.equal((await select(token,0,version)).status,409)
  assert.equal((await select(token,0)).status,200)
})
test('reward menu: preserve existing progress, lock welcome stamps and end one-time cards',async t=>{
  const {post,join,staff,db,save,read,select}=await rewardFixture(t)
  const old=await join()
  assert.equal((await post('stamp',{token:old},staff)).status,200)
  assert.equal((await save({rules:{welcome:2,repeat:false}})).status,200)
  assert.equal((await read(old)).choice,undefined)
  assert.equal((await read(old)).goal,8)
  const token=await join()
  assert.equal((await read(token)).stamps,2)
  assert.equal((await select(token,0)).status,200)
  assert.equal((await read(token)).choice.version,null)
  assert.equal((await post('stamp',{token},staff)).status,200)
  assert.equal((await post('redeem',{token},staff)).status,200)
  assert.equal((await read(token)).choice,undefined)
  assert.equal((await post('stamp',{token},staff)).status,409)
  assert.equal((await db.one('SELECT count(*) AS total FROM cards')).total,2)
})

test('reward menu: protect issued bonuses, keep versions private to a card and reject unsafe drafts',async t=>{
  const {save,menu,read,join,post,select,get}=await rewardFixture(t)
  menu.items[0].goal=6
  menu.items[0].name='Brownie </section><script>test()</script>'.slice(0,40)
  assert.equal((await save({rules:{welcome:4}})).status,200)
  const a=await join(),b=await join()
  const one=await read(a)
  assert.equal(one.binding_id,undefined)
  assert.equal(one.reward_pick,undefined)
  assert.equal(one.reward_menu,undefined)
  assert.equal((await select(b,0,one.choice.version)).status,409)
  const page=await (await get('/c/'+a)).text()
  assert.ok(!page.includes('<script>test()'))
  assert.ok(page.includes('Opening your reward choices'))
  menu.items[0].goal=3
  assert.equal((await save({rules:{welcome:1}})).status,409)
  assert.equal((await select(a,0)).status,200)
  assert.equal((await read(a)).goal,6)
  menu.items[0].upload='data:image/png;base64,'+Buffer.from('<svg/>').toString('base64')
  assert.equal((await post('studio',{kind:'draft',name:'draft',payload:{menu}},'',adminKey)).status,400)
  assert.equal((await get('/img/hero/noor-cafe/9.png?goal=10')).status,200)
  assert.equal((await get('/img/hero/noor-cafe/9.png?goal=3')).status,400)
  assert.equal((await get('/img/hero/noor-cafe/9.png?goal=10&goal=12')).status,400)
})
