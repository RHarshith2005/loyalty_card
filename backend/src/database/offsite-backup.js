import {createHash} from 'node:crypto'
import {createMessage,encrypt,readKey} from 'openpgp'
import * as storage from '@vercel/blob'
import {schemaVersion} from './schema.js'

// Keep this allowlist and the offline restore procedure in sync with migrations.
export const backupTables=['noor_migrations','shops','cards','stamp_log','wallet_jobs','apple_clock',
  'apple_devices','apple_registrations','apple_jobs','rate_buckets','sessions','used_codes',
  'audit_log','payments','cashiers','checkout_codes','studio']
const sequences=['stamp_log_id_seq','audit_log_id_seq','payments_id_seq']
const prefix='phirse/daily/'
const managed=/^phirse\/daily\/(\d{4}-\d{2}-\d{2})-([a-f0-9]{64})\.pgp$/
const digest=data=>createHash('sha256').update(data).digest('hex')

// One PostgreSQL statement gives every table the same MVCC snapshot.
// Encrypt the original text to preserve bigint precision through the round trip.
const snapshotSQL=`SELECT jsonb_build_object(
  'schemaVersion',(SELECT max(version) FROM phirse.noor_migrations),
  'capturedAt',now(),
  'columns',(SELECT jsonb_object_agg(table_name,cols) FROM
    (SELECT table_name,jsonb_object_agg(column_name,data_type) AS cols
     FROM information_schema.columns WHERE table_schema='phirse' GROUP BY table_name) m),
  'tables',jsonb_build_object(${backupTables.map(t=>
    `'${t}',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM phirse.${t} r)`).join(',')}),
  'sequences',(SELECT jsonb_object_agg(sequencename,jsonb_build_object(
    'value',coalesce(last_value,start_value)::text,'called',last_value IS NOT NULL))
    FROM pg_catalog.pg_sequences WHERE schemaname='phirse')
)::text AS snapshot`

function validate(snapshot){
  const data=JSON.parse(snapshot)
  if(schemaVersion!==8||data.schemaVersion!==schemaVersion||
    Object.keys(data.columns).length!==backupTables.length||
    !backupTables.every(t=>data.columns[t]&&Array.isArray(data.tables[t]))||
    Object.keys(data.sequences).length!==sequences.length||
    !sequences.every(s=>/^\d+$/.test(data.sequences[s]?.value)))
    throw Error('Unexpected backup schema')
}

async function inventory(store){
  const paths=[]
  let cursor
  do{
    const page=await store.list({prefix,cursor})
    for(const {pathname} of page.blobs)if(managed.test(pathname))paths.push(pathname)
    cursor=page.hasMore?page.cursor:undefined
  }while(cursor)
  return paths.sort().reverse()
}

async function verify(store,path){
  const copy=await store.get(path,{access:'private',useCache:false})
  if(copy?.statusCode!==200||digest(Buffer.from(await new Response(copy.stream).arrayBuffer()))!==path.match(managed)[2])
    throw Error('Backup verification failed')
}

export async function backupDatabase(db,recipient,store=storage,now=new Date()){
  if(!recipient)throw Error('Missing backup recipient')
  const key=await readKey({binaryKey:Buffer.from(recipient,'base64')})
  if(key.isPrivate())throw Error('Only the public key belongs on the server')
  const today=now.toISOString().slice(0,10)
  const paths=await inventory(store)
  let path=paths.find(p=>p.startsWith(prefix+today+'-'))
  if(!path){
    const {snapshot}=await db.one(snapshotSQL)
    validate(snapshot)
    const binary=Buffer.from(await encrypt({message:await createMessage({text:snapshot}),encryptionKeys:key,format:'binary'}))
    path=prefix+today+'-'+digest(binary)+'.pgp'
    await store.put(path,binary,{access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:'application/octet-stream'})
  }
  await verify(store,path)
  // Only prune managed files after a verified copy. Retain seven distinct days even after gaps.
  const cutoff=new Date(now.getTime()-30*86400000).toISOString().slice(0,10)
  const days=new Set([today])
  const expired=paths.filter(p=>{
    const day=p.match(managed)[1]
    days.add(day)
    return day<cutoff&&days.size>7
  })
  if(expired.length)await store.del(expired)
}
