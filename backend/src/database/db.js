import {dataPath} from '../paths.js'
import {readFileSync} from 'node:fs'
import {migrate,schemaVersion} from './schema.js'
import bcrypt from 'bcryptjs'
import {database,cooldown,production,serverless} from '../config.js'

// All SQL uses ? placeholders. Serialize local transactions, including reads.
export function connectionOptions(url){
  const target=new URL(url)
  const privateSchema=/^phirse_app(?:\.[a-z0-9]+)?$/.test(target.username)
  const options={connectionString:url,max:serverless?3:10,connectionTimeoutMillis:8000,idleTimeoutMillis:5000,allowExitOnIdle:true}
  if(privateSchema){
    if(!['postgres:','postgresql:'].includes(target.protocol)||!target.password||
        target.pathname!=='/postgres'||target.hash||target.search)
      throw Error('Invalid Phirse database URL. Use a PostgreSQL URL without query parameters.')
    options.ssl={rejectUnauthorized:true}
    // Vercel installs the public trust root alongside this module at build time.
    if(serverless)options.ssl.ca=readFileSync(new URL('./supabase-ca.crt',import.meta.url),'utf8')
    options.max=serverless?2:4
  }
  return {privateSchema,options}
}
export async function openDB(url=database, seed=!production&&!url) {
  const pg = Boolean(url)
  const connection=pg&&connectionOptions(url)
  const privateSchema=pg&&connection.privateSchema
  let db
  if(pg) {
    const {Pool}=(await import('pg')).default
    db=new Pool(connection.options)
    db.on('error',()=>console.warn('Idle database connection dropped'))
  } else {
    if(serverless&&url!=='')throw Error('PostgreSQL is required for persistent deployments')
    const SQLite=(await import('node:sqlite')).DatabaseSync
    db=new SQLite(url===''?':memory:':dataPath('cards.sqlite'))
    db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000')
  }
  function handle(client) {
    async function all(sql,args=[]) {
      if(pg) {
        let i=0
        return (await client.query(sql.replace(/\?/g,()=>'$'+(++i)),args)).rows
      }
      const stmt=client.prepare(sql)
      if (/^\s*(SELECT|WITH)| RETURNING /i.test(sql)) return stmt.all(...args)
      stmt.run(...args)
      return []
    }
    return {all, one:async (...args)=>(await all(...args))[0]}
  }
  let tail=Promise.resolve()
  function local(job) {
    const run=tail.then(job)
    tail=run.catch(()=>{})
    return run
  }
  function tx(job) {
    async function run() {
      const client=pg?await db.connect():db
      const q=handle(client)
      try {
        // Transaction pooling may assign another backend on every checkout.
        // Never depend on a previous session's search_path.
        if(privateSchema&&!client.connection.stream.authorized)throw Error('Database TLS verification failed')
        await q.all(privateSchema?'BEGIN; SET LOCAL search_path = pg_catalog, phirse, pg_temp':pg?'BEGIN':'BEGIN IMMEDIATE')
        const value=await job(q)
        await q.all('COMMIT')
        return value
      } catch(error) {
        await q.all('ROLLBACK').catch(()=>{})
        throw error
      } finally { if(pg) client.release() }
    }
    return pg?run():local(run)
  }
  const all=(...args)=>privateSchema?tx(q=>q.all(...args)):pg?handle(db).all(...args):local(()=>handle(db).all(...args))
  const one=async (...args)=>(await all(...args))[0]
  try{
    if(privateSchema){
      const row=await one("SELECT max(version) AS version,current_user AS actor FROM phirse.noor_migrations")
      if(row.actor!=='phirse_app'||Number(row.version)!==schemaVersion)throw Error('Check Phirse role and schema version.')
    }else await tx(q=>migrate(q,pg))
  }catch(error){if(pg)await db.end();else db.close();throw error}
  if(seed && !await one('SELECT id FROM shops WHERE id=?',['noor-cafe'])) {
    await all('INSERT INTO shops (id,name,accent_word,theme,goal,reward_text,pin_hash,cooldown_minutes) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
      ['noor-cafe','Noor Cafe','Cafe','chai',8,'Free bun maska',await bcrypt.hash('4321',12),cooldown])
  }
  return {all,one,tx,pg,close:()=>pg?db.end():db.close()}
}
// Midnight in India, stored as a UTC instant for both database engines.
export function today() {
  const offset=19800000
  return new Date(Math.floor((Date.now()+offset)/86400000)*86400000-offset).toISOString()
}


// A transaction-scoped clock orders overlapping updates, including new registrations.
// Advance the same card by a full HTTP second so Last-Modified never hides a stamp.
export async function nextTag(q,previous=0) {
  const floor=Math.max(Date.now(),Number(previous)+1000)
  const {tick}=await q.one('UPDATE apple_clock SET tick=CASE WHEN tick>=? THEN tick+1 ELSE ? END WHERE id=1 RETURNING tick',[floor,floor])
  return Number(tick)
}
