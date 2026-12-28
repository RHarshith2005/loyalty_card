import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {generateKeyPairSync} from 'node:crypto'
import jwt from 'jsonwebtoken'
import {clerkAuth} from '../src/auth/clerk.js'
import {build} from '../src/server.js'
import {openDB} from '../src/database/db.js'
import {invite} from '../src/loyalty/business.js'

const host='phirse-test.clerk.accounts.dev',origin='http://localhost:3000'
const env={CLERK_ENABLED:'true',CLERK_PUBLISHABLE_KEY:'pk_test_'+Buffer.from(host+'$').toString('base64url'),CLERK_HQ_USER_ID:'user_provider'}
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048})
const jwk={...publicKey.export({format:'jwk'}),kid:'testKey',alg:'RS256',use:'sig'}
const keys=async url=>{
  assert.equal(url,'https://'+host+'/.well-known/jwks.json')
  return Response.json({keys:[jwk]})
}
function sign(fields={}){
  const now=Math.floor(Date.now()/1000)
  const payload={iss:'https://'+host,azp:origin,sub:'user_owner',sid:'sess_abc',
    nbf:now-5,exp:now+60,sts:'active',fva:[0,-1],...fields}
  for(const name of Object.keys(payload))if(payload[name]===undefined)delete payload[name]
  return 'Bearer '+jwt.sign(payload,privateKey,{algorithm:'RS256',keyid:jwk.kid})
}
test('Clerk requires explicit configuration and validates session claims against the configured instance',async()=>{
  assert.equal(clerkAuth({}),null)
  assert.throws(()=>clerkAuth({...env,SUPABASE_AUTH_ENABLED:'true'}))
  assert.throws(()=>clerkAuth(env,keys,origin,true))
  assert.throws(()=>clerkAuth({...env,CLERK_HQ_USER_ID:'invalid'}))
  let reads=0
  const service=clerkAuth(env,url=>{reads++;return keys(url)},origin,false)
  const valid=sign()
  assert.equal((await service.authenticate(valid)).uid,'user_owner')
  for(const claims of [{azp:'https://wrong.example'},{iss:'https://wrong.example'},{exp:1},{nbf:4000000000},{sts:'pending'},{sid:''},{sub:''},{azp:undefined},{exp:undefined}]){
    assert.equal(await service.authenticate(sign(claims)),null)
  }
  assert.equal(await service.authenticate(valid.slice(0,-8)+'AAAAAAAA'),null)
  assert.equal(await service.authenticate('Bearer invalid'),null)
  assert.equal(reads,1)
})
test('Clerk gates HQ with MFA and binds one-time owner invites to a user, session and café',async t=>{
  const db=await openDB('',true)
  const clerk=clerkAuth(env,keys,origin,false)
  const app=await build(db,{enabled:false,queue:async()=>{}},undefined,null,clerk)
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close();db.close()})
  const owner=sign(),hq=sign({sub:env.CLERK_HQ_USER_ID,fva:[2,1]})
  const call=(path,authorization='',body=null,cookie='',role='owner',csrf='')=>fetch('http://127.0.0.1:'+server.address().port+path,{
    method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
    headers:{'Content-Type':'application/json',authorization,cookie,'X-Portal':role,'X-CSRF':csrf}})
  const cookie=r=>r.headers.get('set-cookie').split(';')[0]
  for(const path of ['/hq','/admin']){
    const page=await call(path),html=await page.text()
    assert.match(html,/data-clerk="pk_test_/)
    assert.doesNotMatch(html,/name="password"/)
    assert.ok(page.headers.get('content-security-policy').includes(host))
  }
  assert.ok(!(await call('/')).headers.get('content-security-policy').includes(host))
  assert.equal((await call('/api/auth/hq','',{})).status,401)
  assert.equal((await call('/api/auth/hq',owner,{})).status,403)
  assert.equal((await call('/api/auth/hq',sign({sub:env.CLERK_HQ_USER_ID}),{})).status,403)
  const provider=await call('/api/auth/hq',hq,{})
  assert.equal(provider.status,200)
  assert.equal((await call('/api/admin',hq,null,cookie(provider),'hq')).status,200)
  await db.all("INSERT INTO shops(id,name,reward_text,pin_hash) SELECT 'away','Away',reward_text,pin_hash FROM shops")
  const token=await db.tx(q=>invite(q,'noor-cafe'))
  const join=(body,auth=owner)=>call('/api/auth/owner',auth,body)
  const linked=await join({invite:token})
  assert.equal(linked.status,200)
  const session=cookie(linked),{csrf}=await linked.json()
  assert.equal((await join({invite:token})).status,401)
  assert.equal((await join({id:'away'})).status,401)
  assert.equal((await join({id:'noor-cafe'},sign({sub:'user_another'}))).status,401)
  const read=auth=>call('/api/admin',auth,null,session)
  assert.deepEqual((await (await read(owner)).json()).shops.map(s=>s.id),['noor-cafe'])
  assert.equal((await read('')).status,401)
  assert.equal((await read(sign({sid:'sess_different'}))).status,401)
  assert.equal((await read(sign({sub:'user_other'}))).status,401)
  assert.equal((await call('/api/signout',owner,{},session)).status,403)
  assert.equal((await call('/api/signout',owner,{},session,'owner',csrf)).status,200)
  assert.equal((await read(owner)).status,401)
  const back=await join({id:'noor-cafe'})
  assert.equal(back.status,200)
  await db.tx(q=>invite(q,'noor-cafe'))
  assert.equal((await call('/api/admin',owner,null,cookie(back))).status,401)
})
