import {generateKeyPairSync} from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import {openDB} from '../src/database/db.js'
import {wallet} from '../src/wallet/wallet.js'
import {googleSettings} from '../src/wallet/google-settings.js'
import {newId,verify} from '../src/auth/tokens.js'
import {ensureClass,refreshArtwork} from '../src/wallet/setup.js'
import {readFileSync} from 'node:fs'
import sharp from 'sharp'
import {hero,logo} from '../src/wallet/images.js'

test('Wallet artwork uses paths on hosts without fonts and shows each earned stamp',async()=>{
  const source=readFileSync(new URL('../src/wallet/images.js',import.meta.url),'utf8')
  assert.equal(/<text\b|font-family/.test(source),false)
  const shop={name:'Noor Cafe',theme:'chai',goal:8,design:{icon:'cup'}}
  const emblem=await sharp(await logo(shop)).extract({left:200,top:200,width:260,height:260}).raw().toBuffer()
  assert.ok(emblem.some((v,i)=>i%4===0&&v>180))
  const png=await hero(shop,1,1,'test')
  const {width,height}=await sharp(png).metadata()
  assert.deepEqual([width,height],[1032,336])
  for(const count of [0,7,8])assert.equal(png.equals(await hero(shop,count,1,'test')),false)
})

test('Artwork refresh checks the class, skips missing cards and never writes QR or points',async()=>{
  const image=uri=>({sourceUri:{uri}})
  const template={id:'123.shop',programName:'Example',programLogo:image('logo?r=1&art=2')}
  const pass={id:'123.card',classId:template.id,heroImage:image('hero?r=1&art=2')}
  const current={...template,programLogo:image('logo?r=1'),reviewStatus:'approved'}
  const saved={...pass,heroImage:image('hero?r=1')}
  const writes=[]
  const request=async({url,method,data})=>{
    if(url.endsWith('/missing'))throw Object.assign(Error(),{response:{status:404}})
    const entry=url.includes('loyaltyClass')?current:saved
    if(method==='PATCH'){
      writes.push(Object.keys(data))
      Object.assign(entry,data)
      if(entry===current)entry.reviewStatus='APPROVED'
    }
    return {data:entry}
  }
  for(let i=0;i<2;i++)assert.equal(await refreshArtwork(request,template,[pass,{...pass,id:'missing'}]),1)
  assert.equal(await refreshArtwork(request,template,[{...pass,heroImage:image('different')}]),0)
  saved.classId='123.other'
  await assert.rejects(refreshArtwork(request,template,[pass]),/mismatch/)
  assert.deepEqual(writes,[['programLogo','reviewStatus'],['heroImage']])
})
test('Wallet setup only creates missing classes and confirms a matching class',async()=>{
  const template={id:'123.cafe',programName:'Cafe Loyalty'}
  let found=false
  const calls=[]
  const request=async({method,data})=>{
    calls.push(method)
    if(method==='POST'){assert.deepEqual(data,template);found=true;return}
    if(!found)throw {response:{status:404}}
    return {data:{...template,reviewStatus:'APPROVED'}}
  }
  assert.equal(await ensureClass(request,template),'APPROVED')
  await ensureClass(request,template)
  assert.deepEqual(calls,['GET','POST','GET','GET'])
  assert.equal(await ensureClass(async()=>({data:{...template,reviewStatus:'approved'}}),template),'APPROVED')
  assert.equal(await ensureClass(async()=>({data:{...template,reviewStatus:'DRAFT'}}),template),'DRAFT')
  await assert.rejects(ensureClass(request,{...template,programName:'Other'}),/mismatch/)
  await assert.rejects(ensureClass(async({method})=>{
    assert.equal(method,'GET')
    throw Object.assign(Error('denied'),{response:{status:403}})
  },template),/denied/)
})
test('Wallet JWT, class creation, durable failed PATCH and recovery',async()=>{
  const db=await openDB('',true)
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048})
  let failed=true
  const calls=[]
  const w=wallet(db,{issuer:'123',origin:'https://example.org',json:JSON.stringify({
    client_email:'test@example.org',private_key:privateKey.export({type:'pkcs8',format:'pem'})}),
    wait:async()=>{},request:async o=>{
      if(o.url.endsWith('/loyaltyObject')){calls.push(o.data);return}
      calls.push(o.method);if(failed&&o.method==='PATCH')throw Error()
    }})
  const id=newId()
  await db.all("INSERT INTO cards(id,shop_id) VALUES (?,'noor-cafe')",[id])
  const s=await db.one('SELECT * FROM shops'),c=await db.one('SELECT * FROM cards')
  const token=(await w.save(s,c)).split('/').pop()
  assert.ok(token.length<1800)
  const obj=calls.shift()
  const claims=jwt.verify(token,publicKey,{algorithms:['RS256'],audience:'google',issuer:'test@example.org'})
  assert.equal(claims.typ,'savetowallet')
  assert.deepEqual(claims.payload.loyaltyObjects,[{id:obj.id,classId:'123.noor-cafe'}])
  assert.equal(verify(obj.barcode.value),id)
  assert.match(obj.heroImage.sourceUri.uri,/v=1-0-active/)
  assert.match(obj.heroImage.sourceUri.uri,/&art=2$/)
  assert.match(w.loyaltyClass(s).programLogo.sourceUri.uri,/&art=2$/)
  await w.queue(db,'shop:'+s.id)
  await w.flush('other-shop')
  assert.equal((await db.all('SELECT * FROM wallet_jobs')).length,1)
  await w.flush(s.id)
  await w.queue(db,'card:'+id)
  await w.flush()
  assert.deepEqual(calls,['POST','PATCH','PATCH','PATCH','PATCH'])
  assert.equal((await db.one('SELECT * FROM wallet_jobs')).attempts,1)
  failed=false
  await db.all('UPDATE wallet_jobs SET due=0')
  await w.flush()
  assert.equal((await db.all('SELECT * FROM wallet_jobs')).length,0)
  // A second sale arriving while another shop is being drained must get a turn.
  await w.queue(db,'card:'+id)
  await Promise.all([w.flush('other-shop'),w.flush(s.id)])
  assert.equal((await db.all('SELECT * FROM wallet_jobs')).length,0)
  await db.close()
})
test('Wallet configuration can be absent and rejects incomplete or malformed setup',()=>{
  assert.equal(googleSettings('','','http://localhost'),null)
  assert.throws(()=>googleSettings('123','','https://example.org'),/both/)
  assert.throws(()=>googleSettings('123','{}','http://localhost'),/HTTPS/)
  assert.throws(()=>googleSettings('123','{}','https://example.org'),/service account/)
})
test('Repeat saves keep the object ID and refuse a mismatched cafe',async t=>{
  const db=await openDB('',true)
  t.after(()=>db.close())
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048})
  const id=newId()
  await db.all("INSERT INTO cards(id,shop_id) VALUES (?,'noor-cafe')",[id])
  const s=await db.one('SELECT * FROM shops'),c=await db.one('SELECT * FROM cards')
  let classId='123.noor-cafe',calls=0
  const w=wallet(db,{issuer:'123',origin:'https://example.org',json:JSON.stringify({
    client_email:'test@example.org',private_key:privateKey.export({type:'pkcs8',format:'pem'})}),
    request:async o=>{
      calls++
      if(o.method==='POST')throw Object.assign(Error(),{response:{status:409}})
      assert.equal(o.method,'GET')
      assert.ok(o.url.endsWith('/'+w.object(s,c).id))
      return {data:{classId}}
    }})
  await assert.rejects(w.save({...s,id:'other'},c),/belong/)
  assert.equal(calls,0)
  await db.all('UPDATE cards SET stamps=1,updated_at=updated_at+1 WHERE id=?',[id])
  assert.ok((await w.save(s,c)).startsWith('https://pay.google.com/gp/v/save/'))
  assert.ok(await db.one('SELECT job FROM wallet_jobs WHERE job=?',['card:'+id]))
  classId='123.other'
  await assert.rejects(w.save(s,c),/class/)
})
