import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {openDB} from '../src/database/db.js'
import {build} from '../src/server.js'
import {startMonitoring} from '../src/monitoring/sentry.js'
import {wallet} from '../src/wallet/wallet.js'

test('Sentry removes private request data, exception values and query strings from real SDK envelopes',async t=>{
  const prior=process.env.ALERT_WEBHOOK_URL
  delete process.env.ALERT_WEBHOOK_URL
  t.after(()=>{if(prior!==undefined)process.env.ALERT_WEBHOOK_URL=prior})
  const payloads=[]
  const client=startMonitoring({
    SENTRY_DSN:'https://public@example.invalid/1',VERCEL_ENV:'development',
    VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)
  },()=>({
    send:async envelope=>{payloads.push(envelope);return {statusCode:200}},
    flush:async()=>true
  }))
  t.after(()=>client.close(1500))
  const db=await openDB('',false)
  const app=await build(db,wallet(db,{issuer:'',json:''}))
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{server.closeAllConnections();server.close();await db.close()})
  const url='http://127.0.0.1:'+server.address().port
  const headers={Cookie:'staff=PRIVATE_COOKIE',Authorization:'Bearer PRIVATE_AUTH','Content-Type':'application/json'}
  const invalid=await fetch(url+'/api/login',{method:'POST',headers,body:'{"pin":"PRIVATE_PIN"'})
  assert.equal(invalid.status,400)
  assert.equal((await fetch(url+'/c/PRIVATE_CARD')).status,404)
  const read=db.one
  db.one=async(sql,...args)=>{
    if(sql==='SELECT 1 AS ok')throw Error('PRIVATE_DATABASE connection failed')
    return read(sql,...args)
  }
  const result=await fetch(url+'/health?key=PRIVATE_QUERY',{headers})
  assert.equal(result.status,500)
  assert.doesNotMatch(await result.text(),/PRIVATE_/)
  assert.ok(await client.flush(2000))
  assert.doesNotMatch(JSON.stringify(payloads),/PRIVATE_|127\.0\.0\.1|phirse_hq|http\.url|db\.statement/)
  const items=payloads.flatMap(e=>e[1])
  const errors=items.filter(([header])=>header.type==='event')
  assert.equal(errors.length,1)
  const event=errors[0][1]
  assert.equal(event.transaction,'GET /health')
  assert.equal(event.release,'a'.repeat(40))
  assert.ok(event.exception.values[0].stacktrace.frames.some(f=>f.filename.endsWith('backend/src/server.js')&&f.lineno>0))
  const spans=items.filter(([header])=>header.type==='transaction').map(([,span])=>span.transaction)
  assert.ok(spans.includes('GET /health'))
  assert.ok(spans.includes('GET /c/:token'))
})
