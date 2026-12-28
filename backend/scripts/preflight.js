import fs from 'node:fs'
import {supabaseAuth} from '../src/auth/supabase.js'
import {clerkAuth} from '../src/auth/clerk.js'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
let failed=false
function check(ok,key){console.log(ok?'OK':'MISSING',key);if(!ok)failed=true}
if(!process.env.VERCEL&&process.argv[2])process.loadEnvFile(process.argv[2])
const env=process.env
const pkg=JSON.parse(fs.readFileSync('package.json'))
for(const n of ['sharp','node-forge']){
  check(require(n+'/package.json').version===pkg.dependencies[n],n+' release version')
}
check(!!require('sharp').versions.vips,'Sharp image library')
check(process.versions.node.split('.')[0]==='24','Node 24')
check(/^postgres(ql)?:\/\//.test(env.DATABASE_URL||env.POSTGRES_URL||''),'PostgreSQL URL')
check(/^https:\/\/[^/?#]+\/?$/.test(env.PUBLIC_URL||''),'Stable HTTPS origin')
const keys=['QR_SIGNING_SECRET','CRON_SECRET','ADMIN_KEY'].map(k=>env[k]||'')
check(keys.every(k=>k.length>=32)&&new Set(keys).size===3,'Independent platform secrets')
if(clerkAuth(env,fetch,env.PUBLIC_URL?.replace(/\/$/,''))){
  check(!supabaseAuth(env),'Clerk is the only portal identity provider')
}else{
  if(supabaseAuth(env))check(true,'Supabase portal configuration')
  else check(/^\$2[aby]\$\d\d\$.{53}$/.test(env.HQ_PASSWORD_HASH||''),'Password hash')
  check(/^[\da-f]{40}$/i.test(env.HQ_TOTP_HEX||''),'Authenticator seed')
  check(env.HQ_RECOVERY_HASHES?.split(',').length===8,'Recovery hashes')
}
check(env.DEMO_ONLY!=='true','Live mode')
check(/^https:\/\//.test(env.ALERT_WEBHOOK_URL||''),'Operator alert destination')
check(/^\+?[1-9]\d{7,14}$/.test(env.WHATSAPP_NUMBER||''),'WhatsApp contact')
if(failed)process.exitCode=1
