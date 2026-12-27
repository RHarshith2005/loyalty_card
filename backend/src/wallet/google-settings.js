import {createPrivateKey} from 'node:crypto'

// Shared by the server and the offline configuration check. Never print key data.
export function googleSettings(issuer,json,origin) {
  if(!issuer&&!json)return null
  if(!issuer||!json)throw Error('Set both GOOGLE_ISSUER_ID and GOOGLE_SERVICE_ACCOUNT_JSON.')
  if(!/^\d+$/.test(issuer))throw Error('GOOGLE_ISSUER_ID must contain only digits.')
  if(!URL.canParse(origin)||!origin.startsWith('https://')||new URL(origin).origin!==origin)
    throw Error('Set PUBLIC_URL to the HTTPS origin without a path.')
  try {
    const {type,client_email,private_key}=JSON.parse(json)
    if((type&&type!=='service_account')||!/^\S+@\S+\.\S+$/.test(client_email))throw Error()
    const key=createPrivateKey(private_key)
    if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails.modulusLength<2048)throw Error()
    return {type:'service_account',client_email,private_key}
  } catch {
    throw Error('Check GOOGLE_SERVICE_ACCOUNT_JSON. Expected a service account email and RSA private key.')
  }
}
