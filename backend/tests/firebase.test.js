import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,randomBytes} from 'node:crypto'
import {once} from 'node:events'
import jwt from 'jsonwebtoken'
import {build} from '../src/server.js'
import {openDB} from '../src/database/db.js'
import {digest} from '../src/auth/tokens.js'
import {otp} from '../src/auth/identity.js'
import {firebaseAuth} from '../src/auth/firebase.js'

const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048})
const env={FIREBASE_ENABLED:'true',FIREBASE_PROJECT_ID:'sample-project',FIREBASE_HQ_UID:'provider123',
  FIREBASE_APP_ID:'1:123:web:abcdef',FIREBASE_API_KEY:'A'.repeat(39)}
const auth=firebaseAuth(env,async()=>Response.json({test:publicKey.export({format:'pem',type:'spki'})}))
const now=Math.floor(Date.now()/1000)
const token=(extra={})=>'Bearer '+jwt.sign({sub:'provider123',aud:env.FIREBASE_PROJECT_ID,
  iss:'https://securetoken.google.com/sample-project',email_verified:true,auth_time:now,exp:now+3500,
  firebase:{sign_in_provider:'google.com'},...extra},privateKey,{algorithm:'RS256',keyid:'test'})
test('only recent, verified Google identities for our Firebase project can exchange tokens',async()=>{
  assert.equal((await auth.authenticate(token())).uid,'provider123')
  for(const change of [{iss:'other'},{aud:'other'},{email_verified:false},{auth_time:now-600},{iat:now+500},
    {exp:now-1},{sub:''},{firebase:{sign_in_provider:'password'}}])
    assert.equal(await auth.authenticate(token(change)),null)
  assert.equal(await auth.authenticate('Bearer malformed'),null)
  assert.throws(()=>firebaseAuth({...env,FIREBASE_HQ_UID:''},fetch,true))
})
test('Google login requires the approved HQ UID plus an unused second factor and a separate owner invite',async t=>{
  const db=await openDB('',true)
  const server=(await build(db,{enabled:false},{enabled:false},auth)).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close();db.close()})
  const base='http://127.0.0.1:'+server.address().port
  const response=await fetch(base+'/hq')
  const hqPage=await response.text()
  assert.match(hqPage,/Continue with Google/)
  assert.match(hqPage,/id="switch-google"/)
  assert.ok(!response.headers.get('content-security-policy').includes('unsafe-eval'))
  const post=(path,body,sub)=>fetch(base+'/api/auth/'+path,{method:'POST',headers:{
    'Content-Type':'application/json',authorization:token({sub})},body:JSON.stringify(body)})
  process.env.HQ_TOTP_HEX=randomBytes(20).toString('hex')
  process.env.HQ_RECOVERY_HASHES=randomBytes(32).toString('hex')
  const code=otp(process.env.HQ_TOTP_HEX,Math.floor(Date.now()/30000))
  const refusal=async(body,uid,expected)=>{
    const response=await post('hq',body,uid)
    assert.equal(response.status,401)
    assert.equal(response.headers.get('set-cookie'),null)
    const {error}=await response.json()
    assert.doesNotMatch(error,/invite/i)
    assert.match(error,expected)
  }
  await refusal({code},'different',/Google account/)
  await refusal({code:'invalid'},'provider123',/Phirse code/)
  await refusal({code:''},'provider123',/Phirse code/)
  assert.equal((await post('hq',{code},'provider123')).status,200)
  await refusal({code},'provider123',/already been used/)
  const missing=await fetch(base+'/api/auth/hq',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
  assert.equal(missing.status,401)
  assert.match((await missing.json()).error,/Google sign-in/)
})
test('Google owners must use an invite and stay scoped to their linked café',async t=>{
  const db=await openDB('',true)
  const server=(await build(db,{enabled:false},{enabled:false},auth)).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close();db.close()})
  const base='http://127.0.0.1:'+server.address().port
  const ownerPage=await (await fetch(base+'/admin')).text()
  assert.match(ownerPage,/Continue with Google/)
  assert.doesNotMatch(ownerPage,/name="password"|name="key"/)
  const legacy=await fetch(base+'/api/auth/owner',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id:'noor-cafe',password:randomBytes(16).toString('hex')})})
  assert.equal(legacy.status,401)
  const post=(path,body,sub)=>fetch(base+'/api/auth/'+path,{method:'POST',headers:{
    'Content-Type':'application/json',authorization:token({sub})},body:JSON.stringify(body)})
  const invite=randomBytes(32).toString('hex')
  await db.all("UPDATE shops SET invite_hash=?,invite_expiry=? WHERE id='noor-cafe'",[digest('invite:'+invite),Date.now()+50000])
  assert.equal((await post('owner',{invite},'owner123')).status,200)
  assert.equal((await post('owner',{invite},'other')).status,401)
  assert.equal((await post('owner',{id:'noor-cafe'},'other')).status,401)
  const linked=await post('owner',{id:'noor-cafe'},'owner123')
  assert.equal(linked.status,200)
  const cookie=linked.headers.get('set-cookie').split(';')[0]
  const data=await (await fetch(base+'/api/admin',{headers:{cookie}})).json()
  assert.deepEqual(data.shops.map(shop=>shop.id),['noor-cafe'])
  const logout=csrf=>fetch(base+'/api/signout',{method:'POST',headers:{
    cookie,'Content-Type':'application/json','X-CSRF':csrf},body:'{}'})
  assert.equal((await logout('invalid')).status,403)
  assert.equal((await logout(data.csrf)).status,200)
  assert.equal((await fetch(base+'/api/admin',{headers:{cookie}})).status,401)
})

test('local enrollment displays only the signed-in UID and cannot issue HQ access',async t=>{
  const db=await openDB('',true)
  const setup={...auth,hq:''}
  const server=(await build(db,{enabled:false},{enabled:false},setup)).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close();db.close()})
  const base='http://127.0.0.1:'+server.address().port
  const page=await fetch(base+'/hq')
  assert.match(await page.text(),/data-enroll/)
  const login=await fetch(base+'/api/auth/hq',{method:'POST',headers:{
    authorization:token(),'Content-Type':'application/json'},body:'{}'})
  assert.equal(login.status,403)
  assert.equal(login.headers.get('set-cookie'),null)
  assert.equal((await login.json()).uid,'provider123')
  assert.equal((await db.one('SELECT count(*) AS n FROM sessions')).n,0)
})

test('missing Firebase locks both portals, existing non-Firebase sessions and password exchange',async t=>{
  const db=await openDB('',true)
  const server=(await build(db,{enabled:false},{enabled:false},null)).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close();db.close()})
  const origin='http://127.0.0.1:'+server.address().port
  for(const path of ['/hq','/admin']){
    const page=await fetch(origin+path)
    assert.equal(page.status,503)
    assert.doesNotMatch(await page.text(),/type="password"|<form/)
  }
  const old=randomBytes(32).toString('hex')
  await db.all("INSERT INTO sessions(sid,role,expires) VALUES(?,'hq',?)",[digest(old),Date.now()+60000])
  const blocked=await fetch(origin+'/api/admin',{headers:{'X-Portal':'hq',cookie:'phirse_hq='+old}})
  assert.equal(blocked.status,401)
  for(const role of ['owner','hq']){
    const r=await fetch(origin+'/api/auth/'+role,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({password:randomBytes(24).toString('hex')})})
    assert.equal(r.status,503)
    assert.equal(r.headers.get('set-cookie'),null)
  }
})
