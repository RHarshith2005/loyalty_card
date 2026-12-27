import {existsSync} from 'node:fs'
import {googleSettings} from '../src/wallet/google-settings.js'

if(!process.env.VERCEL&&existsSync('backend/.env'))process.loadEnvFile('backend/.env')
const {GOOGLE_ISSUER_ID:issuer,GOOGLE_SERVICE_ACCOUNT_JSON:json,PUBLIC_URL:url}=process.env
try {
  const key=googleSettings(issuer,json,(url||'').replace(/\/$/,''))
  if(!key)console.log('Google Wallet is off. Web cards remain available. Set both Google settings and a public HTTPS origin to enable it.')
  else console.log('Local Google Wallet settings are valid. Issuer access, public images and publishing status still require a live test.')
} catch(e) {
  console.error(e.message)
  process.exitCode=1
}
