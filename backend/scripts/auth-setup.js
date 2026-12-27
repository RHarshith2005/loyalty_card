import fs from 'node:fs'
import {parseEnv} from 'node:util'
import {createInterface} from 'node:readline/promises'
import {Writable} from 'node:stream'
import {randomUUID} from 'node:crypto'
import z from 'zod'
import {supabaseClient,supabaseAuth} from '../src/auth/supabase.js'

// Local bootstrap only. Credentials never enter shell history, logs or .env.
async function setup(){
  if(process.env.VERCEL||!process.stdin.isTTY||!process.stdout.isTTY)
    throw Error('Run from an interactive local terminal.')
  const name='backend/.env',raw=fs.readFileSync(name,'utf8'),env=parseEnv(raw)
  if(env.SUPABASE_HQ_USER_ID||env.SUPABASE_AUTH_ENABLED!=='false')
    throw Error('Only an unlinked staging configuration can be activated here.')
  const mfa=fs.existsSync('backend/data/provider/hq.env')?parseEnv(fs.readFileSync('backend/data/provider/hq.env','utf8')):env
  if(!mfa.HQ_TOTP_HEX||!mfa.HQ_RECOVERY_HASHES)throw Error('Set up the Phirse authenticator with npm run hq first.')
  const auth=supabaseClient(env.SUPABASE_URL,env.SUPABASE_PUBLISHABLE_KEY)
  console.log('Phirse provider setup for '+auth.origin)
  console.log('Before enabling, prepare verified cafe owner accounts. Existing owners will need new invites.')
  let muted=false
  const output=new Writable({write(chunk,enc,cb){if(!muted)process.stdout.write(chunk);cb()}})
  const rl=createInterface({input:process.stdin,output,terminal:true,historySize:0})
  const secret=async prompt=>{
    process.stdout.write(prompt)
    muted=true
    try{return await rl.question('')}finally{muted=false;console.log()}
  }
  try{
    const email=(await rl.question('Your HQ email > ')).trim()
    if(!z.email().safeParse(email).success)throw Error('Enter a valid email address.')
    const choice=(await rl.question('Type CREATE to register and request a confirmation email, or LOGIN for an existing account > ')).trim()
    if(!['LOGIN','CREATE'].includes(choice))return
    const password=await secret('Supabase password (hidden) > ')
    if(!password)return
    if(choice==='CREATE'){
      if(password.length<12||Buffer.byteLength(password)>72)throw Error('Choose at least 12 characters and at most 72 bytes.')
      if(password!==await secret('Repeat password (hidden) > '))throw Error('Passwords differ.')
      if(await auth.register(email,password)){
        console.log('Confirm your email, then rerun npm run auth:setup and choose LOGIN. The current login remains active.')
        return
      }
    }
    const principal=await auth.authenticate(email,password)
    if(!principal)throw Error('Check the email, password and email verification status.')
    if((await rl.question('Type ENABLE to switch this local app to Supabase and keep HQ two-factor verification > '))!=='ENABLE')return
    const updated=raw.replace(/^SUPABASE_AUTH_ENABLED=false[ \t]*$/m,'SUPABASE_AUTH_ENABLED=true')
      .replace(/^SUPABASE_HQ_USER_ID=[ \t]*$/m,'SUPABASE_HQ_USER_ID='+principal.uid)
    if(supabaseAuth(parseEnv(updated))?.hq!==principal.uid||fs.readFileSync(name,'utf8')!==raw)
      throw Error('Check the Supabase fields in backend/.env and retry.')
    const temp='backend/data/.auth-'+randomUUID()+'.tmp'
    try{
      fs.writeFileSync(temp,updated,{flag:'wx',mode:0o600})
      fs.renameSync(temp,name)
    }finally{if(fs.existsSync(temp))fs.unlinkSync(temp)}
    console.log('Local setup complete. Restart Phirse, then sign in at /hq with your email, password and authenticator.')
  }finally{rl.close()}
}
setup().catch(error=>{
  console.error(error.code||error.name!=='Error'||error.cause?'Setup interrupted. Check connectivity and your local settings.':error.message)
  process.exitCode=1
})
