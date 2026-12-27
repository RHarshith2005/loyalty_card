import fs from 'node:fs'
import {randomUUID} from 'node:crypto'
import {parseEnv} from 'node:util'
import {DatabaseSync} from 'node:sqlite'
import {openDB,connectionOptions} from '../src/database/db.js'
import {stagedUrl,setDatabaseUrl,verifySnapshot,deniedDatabasePort} from '../src/database/supabase-db.js'

async function connect(){
  if(process.env.VERCEL)throw Error('Local setup only')
  const check=process.argv.includes('--check')
  const args=process.argv.slice(2).filter(x=>x!=='--check')
  if(args.length>1)throw Error('Only the pooler hostname is accepted')
  const original=fs.readFileSync('backend/.env','utf8')
  const env=parseEnv(original)
  const active=env.DATABASE_URL
  if((process.env.DATABASE_URL&&process.env.DATABASE_URL!==active)||(!active&&(process.env.POSTGRES_URL||env.POSTGRES_URL)))
    throw Error('Another connection is configured')
  const staged=active?{}:parseEnv(fs.readFileSync('backend/data/supabase.env','utf8'))
  const host=args[0]==='--direct'?'':args[0]??staged.SUPABASE_POOLER_HOST
  const url=active||stagedUrl(staged.DATABASE_URL,env.SUPABASE_URL,host)
  if(!connectionOptions(url).privateSchema)throw Error('Expected the Phirse app role')
  const remote=await openDB(url,false)
  try{
    const status=await remote.one("SELECT current_user AS actor, (SELECT count(*) FROM shops) AS cafes, (SELECT count(*) FROM cards) AS cards")
    if(status.actor!=='phirse_app')throw Error('Unexpected connection properties')
    console.log('Verified PostgreSQL connection. Cafes '+status.cafes+', cards '+status.cards+'.')
    if(active)return
    const local=new DatabaseSync('backend/data/cards.sqlite',{readOnly:true})
    try{
      local.exec('BEGIN')
      await remote.tx(async q=>{
        await q.all('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
        await verifySnapshot(local,q)
      })
      console.log('All persistent loyalty records match.')
      if(check)return
      const next=setDatabaseUrl(original,url)
      if(parseEnv(next).DATABASE_URL!==url||fs.readFileSync('backend/.env','utf8')!==original)
        throw Error('Local settings changed')
      const temp='backend/data/connect-'+randomUUID()+'backend/.env'
      try{
        fs.writeFileSync(temp,next,{mode:0o600,flag:'wx'})
        fs.renameSync(temp,'backend/.env')
      }finally{if(fs.existsSync(temp))fs.unlinkSync(temp)}
      console.log('Supabase is selected. Restart Phirse and verify /health shows postgres.')
    }finally{local.close()}
  }finally{await remote.close()}
}
connect().catch(err=>{
  const reason=/^[A-Z0-9_]+$/.test(err.code||'')?err.code:
    /^Database snapshot differs in [a-z_]+$/.test(err.message)?err.message:'check project, network and settings'
  console.error('Database check failed ('+reason+'). No settings changed.')
  const port=deniedDatabasePort(err)
  if(port)console.error('Network access denied while opening TCP port '+port+'. Run the check from a network that permits this connection.')
  process.exitCode=1
})
