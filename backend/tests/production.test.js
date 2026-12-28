import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
const secret=()=>randomBytes(32).toString('hex')
const runtime={VERCEL:'1',VERCEL_ENV:'production',PUBLIC_URL:'https://shop.example.org',
  DATABASE_URL:'postgres://phirse_app:'+secret()+'@db.example.org/postgres',POSTGRES_URL:'',
  QR_SIGNING_SECRET:secret(),ADMIN_KEY:secret(),CRON_SECRET:secret(),CLERK_ENABLED:'true',
  CLERK_HQ_USER_ID:'user_Test',CLERK_PUBLISHABLE_KEY:'pk_live_'+Buffer.from('clerk.example.org$').toString('base64url'),
  SUPABASE_AUTH_ENABLED:'false',DEMO_ONLY:'false',FIREBASE_ENABLED:'false',APPLE_WALLET_ENABLED:'false',
  GOOGLE_SERVICE_ACCOUNT_JSON:'',GOOGLE_ISSUER_ID:'',HQ_PASSWORD_HASH:''}
function boots(extra){
  return spawnSync(process.execPath,['--input-type=module','-e',"import './backend/src/config.js'"],{
    env:{...process.env,...runtime,...extra},timeout:8000}).status===0
}
test('production requires the private DB, a complete identity provider and independent strong secrets',()=>{
  assert.ok(boots({}))
  for(const bad of [{DATABASE_URL:''},{DEMO_ONLY:'true'},{CRON_SECRET:''},{QR_SIGNING_SECRET:'x'.repeat(40)},
    {ADMIN_KEY:runtime.CRON_SECRET},{CLERK_ENABLED:'false'},{CLERK_HQ_USER_ID:''},
    {DATABASE_URL:'postgres://postgres:fixture@db.example.org/postgres'},{APPLE_WALLET_ENABLED:'true'}]){
    assert.equal(boots(bad),false,Object.keys(bad)[0])
  }
})

test('production refuses weak database passwords, missing Firebase provider binding and predictable OTP seeds',()=>{
  const opts={CLERK_ENABLED:'false',FIREBASE_ENABLED:'true',FIREBASE_PROJECT_ID:'valid-project',
    FIREBASE_API_KEY:'A'.repeat(39),FIREBASE_APP_ID:'1:123:web:abc',FIREBASE_HQ_UID:'provider123',
    HQ_TOTP_HEX:secret().slice(0,40),HQ_RECOVERY_HASHES:Array.from({length:8},secret).join(',')}
  assert.ok(boots(opts))
  assert.equal(boots({...opts,FIREBASE_HQ_UID:''}),false)
  assert.equal(boots({...opts,HQ_TOTP_HEX:'0'.repeat(40)}),false)
  assert.equal(boots({...opts,DATABASE_URL:'postgres://phirse_app:short@db.example.org/postgres'}),false)
})
