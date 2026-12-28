import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {build} from '../src/server.js'
import {openDB} from '../src/database/db.js'
import {digest,newId,sign} from '../src/auth/tokens.js'

async function counter(t){
  const db=await openDB('',true)
  const server=(await build(db,{enabled:false,queue:async()=>{},flush:async()=>{}},{enabled:false},null,null)).listen(0,'127.0.0.1')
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
