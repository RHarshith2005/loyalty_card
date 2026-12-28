import fs from 'node:fs'
import {validateProduction} from '../src/auth/production.js'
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
try{
  validateProduction(env,env.PUBLIC_URL?.replace(/\/$/,''),env.DATABASE_URL||env.POSTGRES_URL)
  check(true,'Live database, identity provider, second factor and wallet settings')
}catch{check(false,'Live database, identity provider, second factor and wallet settings')}
check(env.DEMO_ONLY!=='true','Live mode')
check(/^https:\/\//.test(env.ALERT_WEBHOOK_URL||''),'Operator alert destination')
check(/^\+?[1-9]\d{7,14}$/.test(env.WHATSAPP_NUMBER||''),'WhatsApp contact')
if(failed)process.exitCode=1
