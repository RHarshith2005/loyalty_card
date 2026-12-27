import {connectionOptions} from './db.js'

export function deniedDatabasePort(err){
  // Node can report a separate failure per resolved pooler address.
  const attempts=err instanceof AggregateError?err.errors:[err]
  const port=attempts[0]?.port
  return [5432,6543].includes(port)&&attempts.every(e=>
    e?.code==='EACCES'&&e.syscall==='connect'&&e.port===port)?port:null
}

export function stagedUrl(direct,projectUrl,pooler=''){
  const project=new URL(projectUrl)
  const ref=project.hostname.split('.')[0]
  const url=new URL(direct)
  if(project.origin!=='https://'+ref+'.supabase.co'||url.hostname!=='db.'+ref+'.supabase.co'||
    url.port!=='5432'||url.username!=='phirse_app'||!connectionOptions(direct).privateSchema)
    throw Error('Wrong Supabase project')
  if(pooler){
    if(!/^aws-\d+-ap-south-1\.pooler\.supabase\.com$/.test(pooler))throw Error('Expected the Mumbai pooler host only')
    url.hostname=pooler
    url.username='phirse_app.'+ref
    url.port='6543'
  }
  return url.href
}

export function setDatabaseUrl(text,url){
  const fields=[...text.matchAll(/^\s*DATABASE_URL\s*=.*$/gm)]
  if(fields.length!==1||!/^DATABASE_URL=[ \t]*$/m.test(text))throw Error('Refusing to replace an existing connection')
  return text.replace(/^DATABASE_URL=[ \t]*$/m,()=> 'DATABASE_URL='+url)
}

// Compare the complete persistent SQLite snapshot with the hosted copy.
// PostgreSQL bigint arrives as text, and timestamps arrive as JS Dates.
export async function verifySnapshot(local,remote){
  for(const table of ['studio','shops','cards','stamp_log','cashiers','payments','audit_log','apple_devices',
      'apple_registrations','apple_clock','wallet_jobs','apple_jobs','used_codes']){
    const rows=local.prepare('SELECT * FROM '+table).all()
    const hosted=await remote.all('SELECT * FROM '+table)
    const normalize=row=>Object.keys(row).sort().map(k=>{
      const x=row[k]
      if(x===null)return [k,null]
      if(['created_at','last_stamp_at','previous_at'].includes(k)||table==='stamp_log'&&k==='at'){
        const date=x instanceof Date?x:new Date(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(x)?x+'Z':x)
        return [k,date.toISOString()]
      }
      return [k,String(x)]
    }).filter(([,value])=>value!==null)
    const canon=values=>values.map(r=>JSON.stringify(normalize(r))).sort()
    if(rows.length!==hosted.length||JSON.stringify(canon(rows))!==JSON.stringify(canon(hosted)))
      throw Error('Database snapshot differs in '+table)
  }
}
