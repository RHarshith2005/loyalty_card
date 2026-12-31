import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKey,readMessage,decrypt} from 'openpgp'
import {backupDatabase,backupTables} from '../src/database/offsite-backup.js'

test('daily backup is private, decryptable and verified before limited retention cleanup',async()=>{
  const keys=await generateKey({type:'ecc',curve:'curve25519Legacy',userIDs:[{name:'Test'}],format:'object'})
  const recipient=Buffer.from(keys.publicKey.write()).toString('base64')
  const snapshot=JSON.stringify({
    schemaVersion:8,columns:Object.fromEntries(backupTables.map(t=>[t,{}])),
    tables:Object.fromEntries(backupTables.map(t=>[t,[]])),
    sequences:Object.fromEntries(['stamp_log','audit_log','payments'].map(t=>[t+'_id_seq',{value:'5',called:true}]))
  })
  let reads=0
  const db={one:async()=>{reads++;return {snapshot}}}
  const files=new Map()
  const now=new Date('2026-12-31T21:00:00Z')
  const old=Array.from({length:8},(_,i)=>'phirse/daily/2026-10-0'+(i+1)+'-'+'a'.repeat(64)+'.pgp')
  const removed=[]
  const store={
    list:async({cursor})=>cursor?{blobs:old.map(pathname=>({pathname}))}:
      {blobs:['phirse/daily/manual.pgp',...files.keys()].map(pathname=>({pathname})),hasMore:true,cursor:'next'},
    put:async(path,data,options)=>{
      assert.equal(options.access,'private')
      assert.equal(options.allowOverwrite,false)
      files.set(path,data)
    },
    get:async path=>({statusCode:200,stream:files.get(path)}),
    del:async paths=>removed.push(...paths)
  }
  await assert.rejects(backupDatabase(db,recipient,{...store,get:async()=>({statusCode:200,stream:'damaged'})},now),/verification/)
  assert.deepEqual(removed,[])
  const [path,bytes]=[...files][0]
  assert.match(path,/2026-12-31-[a-f0-9]{64}\.pgp$/)
  assert.ok(!bytes.includes('noor_migrations'))
  const message=await readMessage({binaryMessage:bytes})
  assert.equal((await decrypt({message,decryptionKeys:keys.privateKey})).data,snapshot)
  await backupDatabase(db,recipient,store,now)
  assert.equal(reads,1)
  assert.deepEqual(removed,[old[1],old[0]])
  await assert.rejects(backupDatabase({one:async()=>({snapshot:'{"schemaVersion":9}'})},recipient,store,new Date('2027-01-01')),/schema/)
  assert.equal(files.size,1)
})
