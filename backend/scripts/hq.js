import {randomBytes,createHmac} from 'node:crypto'
import fs from 'node:fs'
import bcrypt from 'bcryptjs'
import qr from 'qrcode'
const dir='backend/data/provider'
if(fs.existsSync(dir))throw Error('Setup already exists. Use the saved private folder.')
if(process.env.VERCEL)throw Error('Run locally only.')
const seed=randomBytes(20),password=randomBytes(24).toString('base64url')
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const bits=[...seed].map(v=>v.toString(2).padStart(8,'0')).join('')
const key=bits.match(/.{5}/g).map(b=>alphabet[parseInt(b,2)]).join('')
const codes=Array.from({length:8},()=>randomBytes(12).toString('hex'))
const hashes=codes.map(c=>createHmac('sha256',seed).update(c).digest('hex'))
fs.mkdirSync(dir,{recursive:true,mode:0o700})
fs.writeFileSync(dir+'/hq.env','HQ_PASSWORD_HASH='+await bcrypt.hash(password,12)+'\nHQ_TOTP_HEX='+seed.toString('hex')+'\nHQ_RECOVERY_HASHES='+hashes.join(',')+'\n',{mode:0o600,flag:'wx'})
fs.writeFileSync(dir+'/private.txt','Provider password\n'+password+'\n\nOne-use recovery codes\n'+codes.join('\n'),{mode:0o600,flag:'wx'})
await qr.toFile(dir+'/authenticator.png','otpauth://totp/Phirse:Provider?issuer=Phirse&secret='+key)
console.log('Private setup saved in backend/data/provider. Store the password and recovery codes separately, scan the QR in your authenticator, then restart.')
