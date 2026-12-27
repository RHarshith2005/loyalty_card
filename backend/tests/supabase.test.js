import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomBytes,randomUUID} from 'node:crypto'
import {supabaseAuth,supabaseClient} from '../src/auth/supabase.js'
import {openDB} from '../src/database/db.js'
import {build} from '../src/server.js'
import {invite} from '../src/loyalty/business.js'
import {otp} from '../src/auth/identity.js'
import {digest} from '../src/auth/tokens.js'

const settings={SUPABASE_URL:'https://test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_example',
  SUPABASE_HQ_USER_ID:randomUUID(),SUPABASE_AUTH_ENABLED:'true'}
test('Provider registration waits for email verification and does not enable staged auth',async()=>{
  assert.equal(supabaseAuth({...settings,SUPABASE_AUTH_ENABLED:'false',SUPABASE_HQ_USER_ID:''}),null)
  const client=supabaseClient(settings.SUPABASE_URL,settings.SUPABASE_PUBLISHABLE_KEY,async(url,options)=>{
    assert.equal(url,'https://test.supabase.co/auth/v1/signup')
    assert.equal(options.method,'POST')
    assert.equal(JSON.parse(options.body).email,'provider@example.org')
    return Response.json({id:randomUUID()})
  })
  assert.equal(await client.register('provider@example.org','test only'),true)
})
test('Supabase validates confirmed identity and only closes the local exchange',async()=>{
  assert.equal(supabaseAuth({}),null)
  assert.throws(()=>supabaseAuth({...settings,SUPABASE_HQ_USER_ID:''}))
  assert.throws(()=>supabaseAuth({...settings,SUPABASE_PUBLISHABLE_KEY:'sb_secret_example'}))
  assert.throws(()=>supabaseAuth({...settings,SUPABASE_URL:'https://test.supabase.co.example.com'}))
  const user={email:'test@example.org',id:randomUUID(),user_metadata:{role:'hq'}}
  const calls=[]
  const service=supabaseAuth(settings,async(url,opt)=>{
    calls.push(url.split('/auth/v1/')[1])
    assert.equal(opt.redirect,'error')
    assert.equal(opt.headers.apikey,settings.SUPABASE_PUBLISHABLE_KEY)
    if(url.includes('/token?'))return Response.json({access_token:'example',expires_in:3600})
    assert.equal(opt.headers.Authorization,'Bearer example')
    return url.endsWith('/user')?Response.json(user):new Response(null,{status:204})
  })
  assert.equal(await service.authenticate(user.email,'example'),null)
  user.email_confirmed_at=new Date().toISOString()
  assert.equal((await service.authenticate(user.email,'example')).uid,user.id)
  assert.deepEqual(calls.slice(-3),['token?grant_type=password','user','logout?scope=local'])
})
test('Supabase protects HQ and scopes linked owners, invites, session expiry, CSRF and logout',async t=>{
  const db=await openDB('',true)
  const seed=randomBytes(20).toString('hex'),hq=settings.SUPABASE_HQ_USER_ID,uid=randomUUID()
  const prior=[process.env.HQ_TOTP_HEX,process.env.HQ_RECOVERY_HASHES]
  process.env.HQ_TOTP_HEX=seed
  process.env.HQ_RECOVERY_HASHES='unused'
  const auth={hq,origin:settings.SUPABASE_URL,authenticate:async(email,password)=>{
    if(email==='down@example.org')throw Error('offline')
    if(password!=='demo password')return null
    return {uid:email==='hq@example.org'?hq:uid,expires:Date.now()+60000}
  }}
  const app=await build(db,{enabled:false,queue:async()=>{}},undefined,auth)
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{
    server.closeAllConnections();server.close();db.close()
    for(const [i,key] of ['HQ_TOTP_HEX','HQ_RECOVERY_HASHES'].entries())
      if(prior[i]===undefined)delete process.env[key];else process.env[key]=prior[i]
  })
  const request=(path,body,cookie='',csrf='',role='owner')=>fetch('http://127.0.0.1:'+server.address().port+path,{
    method:body?'POST':'GET',body:body&&JSON.stringify(body),
    headers:{cookie,'Content-Type':'application/json','X-CSRF':csrf,'X-Portal':role}})
  const session=res=>res.headers.get('set-cookie').split(';')[0]
  const data={email:'owner@example.org',password:'demo password'}
  const login=opts=>request('/api/auth/owner',{...data,...opts})
  await db.all("INSERT INTO shops(id,name,reward_text,pin_hash) SELECT 'away','Away',reward_text,pin_hash FROM shops")
  await db.all("INSERT INTO sessions(sid,role,expires) VALUES(?,'hq',?)",[digest('prior'),Date.now()+30000])
  assert.equal((await request('/api/admin',null,'phirse_hq=prior','','hq')).status,401)
  for(const path of ['/admin','/hq']){
    const html=await (await request(path)).text()
    assert.ok(html.includes('/js/login.js')&&!html.includes('id="studio"'))
  }
  assert.equal((await login({id:'noor-cafe'})).status,401)
  assert.equal((await login({id:'noor-cafe',email:'down@example.org'})).status,503)
  const token=await db.tx(q=>invite(q,'noor-cafe'))
  const linked=await login({invite:token})
  assert.equal(linked.status,200)
  assert.match(linked.headers.get('set-cookie'),/HttpOnly/i)
  const cookie=session(linked),{csrf}=await linked.json()
  assert.equal((await login({invite:token})).status,401)
  assert.equal((await login({id:'away'})).status,401)
  assert.equal((await login({id:'noor-cafe'})).status,200)
  assert.ok((await (await request('/admin',null,cookie)).text()).includes('id="studio"'))
  const result=await (await request('/api/admin',null,cookie)).json()
  assert.deepEqual(result.shops.map(s=>s.id),['noor-cafe'])
  assert.equal((await request('/api/admin/sync',{id:'away'},cookie,csrf)).status,403)
  assert.equal((await request('/api/hq/away',{action:'invite'},cookie,csrf)).status,401)
  assert.equal((await request('/api/signout',{},cookie)).status,403)
  const code=otp(seed,Math.floor(Date.now()/30000))
  assert.equal((await request('/api/auth/hq',{...data,code,role:'hq'})).status,401)
  const provider=await request('/api/auth/hq',{...data,email:'hq@example.org',code})
  assert.equal(provider.status,200)
  assert.ok((await (await request('/hq',null,session(provider))).text()).includes('id="studio"'))
  assert.equal((await request('/api/signout',{},cookie,csrf)).status,200)
  assert.equal((await request('/api/admin',null,cookie)).status,401)
  const back=session(await login({id:'noor-cafe'}))
  await db.tx(q=>invite(q,'noor-cafe'))
  assert.equal((await request('/api/admin',null,back)).status,401)
  assert.equal((await login({id:'noor-cafe'})).status,401)
  await db.all('UPDATE sessions SET expires=0')
  assert.equal((await request('/api/admin',null,session(provider),'','hq')).status,401)
})
