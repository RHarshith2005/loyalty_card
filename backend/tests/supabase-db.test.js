import assert from 'node:assert/strict'
import test from 'node:test'
import {DatabaseSync} from 'node:sqlite'
import {connectionOptions} from '../src/database/db.js'
import {stagedUrl,setDatabaseUrl,verifySnapshot,deniedDatabasePort} from '../src/database/supabase-db.js'
import {migrate} from '../src/database/schema.js'

const project='https://example.supabase.co'
const direct='postgresql://phirse_app:example@db.example.supabase.co:5432/postgres'
test('Distinguish local network denial from authentication and mixed connection failures',()=>{
  const blocked={code:'EACCES',syscall:'connect',port:6543}
  assert.equal(deniedDatabasePort(blocked),6543)
  assert.equal(deniedDatabasePort(new AggregateError([blocked,blocked])),6543)
  assert.equal(deniedDatabasePort(new AggregateError([blocked,{code:'ETIMEDOUT'}])),null)
  assert.equal(deniedDatabasePort({code:'28P01'}),null)
  assert.equal(deniedDatabasePort({code:'EACCES',syscall:'open'}),null)
})
test('Private direct and pooler URLs require the correct project and verified TLS',()=>{
  assert.equal(stagedUrl(direct,project),direct)
  const pooled=stagedUrl(direct,project,'aws-1-ap-south-1.pooler.supabase.com')
  assert.equal(new URL(pooled).username,'phirse_app.example')
  assert.equal(new URL(pooled).port,'6543')
  for(const url of [direct,pooled]){
    const conf=connectionOptions(url)
    assert.equal(conf.privateSchema,true)
    assert.equal(conf.options.ssl.rejectUnauthorized,true)
    assert.throws(()=>connectionOptions(url+'?sslmode=disable'))
  }
  assert.throws(()=>stagedUrl(direct,'https://another.supabase.co'))
  assert.throws(()=>stagedUrl(direct,project,'aws-1-ap-south-1.pooler.supabase.com.example.net'))
  assert.throws(()=>stagedUrl(direct,project,'somebody:password@host'))
})
test('Activating the database never overwrites credentials or changes unrelated settings',()=>{
  const raw='A=123\r\nDATABASE_URL=\r\nB=other\r\n'
  assert.equal(setDatabaseUrl(raw,direct),raw.replace('DATABASE_URL=','DATABASE_URL='+direct))
  assert.throws(()=>setDatabaseUrl('DATABASE_URL=another',direct))
  assert.throws(()=>setDatabaseUrl(raw+'DATABASE_URL=\n',direct))
})
test('Cutover compares all durable records, tolerates PostgreSQL type differences and stops on drift',async t=>{
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const all=async(sql,args=[])=>db.prepare(sql).all(...args)
  await migrate({all},false)
  db.exec("INSERT INTO shops(id,name,reward_text,pin_hash) VALUES ('pilot','Pilot','Coffee','example')")
  db.exec("INSERT INTO cards(id,shop_id,updated_at) VALUES ('original','pilot',1234)")
  const remote={all:async sql=>(await all(sql)).map(row=>({
    ...row,created_at:row.created_at?new Date(row.created_at+'Z'):null,updated_at:row.updated_at?String(row.updated_at):null
  }))}
  await verifySnapshot(db,remote)
  for(const change of [{stamps:1},{id:'different'}]){
    await assert.rejects(verifySnapshot(db,{all:async sql=>sql.endsWith('FROM cards')?
      (await all(sql)).map(r=>({...r,...change})):all(sql)}),/differs in cards/)
  }
})

test('legacy 6–12 goal upgrade preserves programs, foreign keys and earned stamps',async t=>{
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE shops (id text PRIMARY KEY, name text, goal int NOT NULL DEFAULT 8 CHECK(goal BETWEEN 6 AND 12));
    INSERT INTO shops VALUES('legacy','Original',11);
    CREATE TABLE cards (id text PRIMARY KEY, shop_id text REFERENCES shops(id), stamps int);
    INSERT INTO cards VALUES('example','legacy',9);`)
  const all=async(sql,args=[])=>db.prepare(sql).all(...args)
  await migrate({all},false)
  await migrate({all},false)
  const row=db.prepare('SELECT goal,stamps FROM shops JOIN cards ON shop_id=shops.id').get()
  assert.deepEqual([row.goal,row.stamps],[11,9])
  assert.equal((await all('PRAGMA foreign_key_check')).length,0)
  db.exec("INSERT INTO shops (id,name,goal) VALUES ('new','New',5)")
  assert.throws(()=>db.exec("UPDATE shops SET goal=2"),/CHECK/)
})
