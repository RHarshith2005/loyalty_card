// No config module imports here. Check live settings before any connection or listener.
import {firebaseAuth} from './firebase.js'
import {clerkAuth} from './clerk.js'
import {supabaseAuth} from './supabase.js'
import {googleSettings} from '../wallet/google-settings.js'

export function validateProduction(env,origin,database){
  if(env.DEMO_ONLY==='true'||!database||!origin.startsWith('https://')||new URL(origin).origin!==origin)
    throw Error('Live mode requires HTTPS and a database')
  let db
  try{db=new URL(database)}catch{throw Error('Invalid live database configuration')}
  if(!/^postgres(ql)?:$/.test(db.protocol)||!/^phirse_app(?:\.[a-z0-9]+)?$/.test(db.username)||
    decodeURIComponent(db.password).length<20||new Set(decodeURIComponent(db.password)).size<10||db.search||db.hash||db.pathname!=='/postgres')throw Error('Use the restricted database role and verified TLS')
  const secrets=[env.QR_SIGNING_SECRET,env.ADMIN_KEY,env.CRON_SECRET]
  if(new Set(secrets).size!==3||secrets.some(v=>!v||v.trim().length<32||new Set(v).size<10||/change.?me|replace.?me|example|placeholder/i.test(v)))
    throw Error('Use three independent randomly generated production secrets')
  const clerk=clerkAuth(env,fetch,origin,true),supabase=supabaseAuth(env),firebase=firebaseAuth(env,fetch,true)
  if(!clerk){
    if(!firebase&&!supabase&&!/^\$2[aby]\$(1[2-9]|2\d|3[01])\$.{53}$/.test(env.HQ_PASSWORD_HASH||''))throw Error('Configure an HQ login')
    if(new Set(env.HQ_TOTP_HEX||'').size<8||new Set((env.HQ_RECOVERY_HASHES||'').split(',')).size!==8||
      !/^[a-f\d]{40}$/i.test(env.HQ_TOTP_HEX||'')||!/^([a-f\d]{64},){7}[a-f\d]{64}$/i.test(env.HQ_RECOVERY_HASHES||''))throw Error('Configure HQ two-step verification')
  }
  if([clerk,supabase,firebase].filter(Boolean).length>1)throw Error('Select one portal identity provider')
  if(env.ALERT_WEBHOOK_URL&&!/^https:\/\/[^\s@]+$/.test(env.ALERT_WEBHOOK_URL))throw Error('Configure an HTTPS alert destination')
  googleSettings(env.GOOGLE_ISSUER_ID,env.GOOGLE_SERVICE_ACCOUNT_JSON,origin)
  if(env.APPLE_WALLET_ENABLED==='true'&&['TEAM_ID','PASS_TYPE_ID','SIGNER_CERT_PEM','SIGNER_KEY_PEM','WWDR_PEM'].some(name=>!env['APPLE_'+name]?.trim()))throw Error('Configure Apple signing credentials')
}
