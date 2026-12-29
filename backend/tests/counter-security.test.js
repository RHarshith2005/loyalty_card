import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {build} from '../src/server.js'
import {openDB} from '../src/database/db.js'
import {digest,newId,sign} from '../src/auth/tokens.js'

async function counter(t){
  const db=await openDB('',true)
  const server=(await build(db,{enabled:false,queue:async()=>{},flush:async()=>{}},{enabled:false},null)).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close();db.close()})
  const call=(path,body,cookie='',headers={})=>fetch('http://127.0.0.1:'+server.address().port+path,{
    method:body?'POST':'GET',headers:{cookie,'Content-Type':'application/json',...headers},body:body?JSON.stringify(body):undefined})
  async function login(){
    const response=await call('/api/login',{shop:'noor-cafe',pin:'4321'})
    assert.equal(response.status,200)
    return response.headers.get('set-cookie').split(';')[0]
  }
  const cookie=await login()
  const csrf={'X-CSRF':digest('counter-csrf:'+cookie.slice(6))}
  return {db,call,cookie,login,csrf}
}
test('staff logout revokes just that session across devices',async t=>{
  const {db,call,login,cookie,csrf}=await counter(t)
  const second=await login()
  assert.equal((await call('/api/staff',null,cookie)).status,200)
  assert.equal((await call('/api/logout',{},cookie,csrf)).status,200)
  assert.equal((await call('/api/staff',null,cookie)).status,401)
  assert.equal((await call('/api/staff',null,second)).status,200)
  assert.equal((await db.one("SELECT count(*) AS n FROM sessions WHERE role='staff'")).n,1)
})

test('one purchase is counted once across concurrent retries, even without cooldown',async t=>{
  const {db,call,cookie,csrf}=await counter(t)
  const id=newId()
  await db.all("INSERT INTO cards(id,shop_id) VALUES(?,'noor-cafe')",[id])
  await db.all('UPDATE shops SET cooldown_minutes=0')
  const headers={...csrf,'Idempotency-Key':randomUUID()}
  const scan=()=>call('/api/stamp',{token:sign(id)},cookie,headers)
  assert.deepEqual((await Promise.all([scan(),scan()])).map(r=>r.status).sort(),[200,409])
  assert.equal((await db.one('SELECT stamps FROM cards WHERE id=?',[id])).stamps,1)
})
test('counter requires CSRF and rejects another origin',async t=>{
  const {call,cookie,csrf}=await counter(t)
  assert.equal((await call('/api/logout',{},cookie)).status,403)
  assert.equal((await call('/api/logout',{},cookie,{...csrf,Origin:'https://elsewhere.invalid'})).status,403)
})

test('opening a QR is read-only and issuance needs a one-time same-site challenge',async t=>{
  const {call,db}=await counter(t)
  const page=await call('/s/noor-cafe')
  assert.equal((await db.one('SELECT count(*) AS n FROM cards')).n,0)
  const nonce=page.headers.get('set-cookie').split(';')[0]
  const proof=(await page.text()).match(/name="proof" value="([^"]+)"/)[1]
  const join=origin=>fetch(page.url,{method:'POST',redirect:'manual',headers:{cookie:nonce,origin},
    body:new URLSearchParams({proof})})
  const {base}=await import('../src/config.js')
  assert.equal((await join('https://unrelated.invalid')).status,403)
  assert.match((await join(base)).headers.get('location'),/^\/c\//)
  assert.equal((await join(base)).status,409)
  assert.equal((await db.one('SELECT count(*) AS n FROM cards')).n,1)
})
test('strict browser headers, origin and input checks',async t=>{
  const {call,cookie,csrf}=await counter(t)
  const res=await call('/health')
  assert.equal(res.headers.get('x-frame-options'),'DENY')
  assert.equal(res.headers.get('access-control-allow-origin'),null)
  assert.equal((await call('/api/staff?shop=a&shop=b',null,cookie)).status,400)
  assert.equal((await call('/api/resolve-code',{code:'00000000',extra:true},cookie,csrf)).status,400)
  assert.equal((await call('/api/staff',null,cookie,{Origin:'https://elsewhere.invalid'})).status,403)
})
