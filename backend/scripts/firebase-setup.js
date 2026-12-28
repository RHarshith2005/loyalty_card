// Local, one-use assistant for the public Firebase Web configuration. No admin credentials.
import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'
import {existsSync,writeFileSync} from 'node:fs'
import {firebaseAuth} from '../src/auth/firebase.js'

const file='backend/.env.firebase.local'
if(process.env.VERCEL||process.env.NODE_ENV==='production'||existsSync(file))
  throw Error('Local setup only. Existing Firebase configuration will not be overwritten.')
if(existsSync('backend/.env'))process.loadEnvFile('backend/.env')
const port=Number(process.env.PORT||3000)
if(process.env.NODE_ENV==='production'||!Number.isInteger(port)||port<1||port>65535)
  throw Error('Use a local development environment.')
const project='phirse-loyalty',app='1:51602374827:web:b2520b673a3233f14a37ee'
const nonce=randomBytes(24).toString('hex')
let host
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'")
  const reject=()=>{res.writeHead(400);res.end('Check the public web configuration and try again.')}
  if(req.headers.host!==host||req.url!=='/')return reject()
  if(req.method==='GET'){
    res.setHeader('Content-Type','text/html; charset=utf-8')
    res.setHeader('Referrer-Policy','same-origin')
    return res.end(`<!doctype html><html lang="en"><title>Phirse setup</title>
      <h1>Phirse · Local Google sign-in</h1><p>Phirse Loyalty · Phirse Portal</p>
      <p>Use the public Web API key from Firebase Project settings. Never enter a private key.</p>
      <form method="post" autocomplete="off"><input type="hidden" name="nonce" value="${nonce}">
      <label>Firebase Web API key <input type="password" autocomplete="off" name="key" required minlength="39" maxlength="39"></label>
      <button>Save local configuration</button></form></html>`)
  }
  if(req.method!=='POST'||req.headers.origin!=='http://'+host||
     req.headers['content-type']!=='application/x-www-form-urlencoded')return reject()
  try{
    let body=''
    for await(const part of req){body+=part;if(body.length>512)return reject()}
    const data=new URLSearchParams(body),key=data.get('key')
    if(data.get('nonce')!==nonce||!/^AIza[\w-]{35}$/.test(key||''))return reject()
    const settings={FIREBASE_ENABLED:'true',FIREBASE_PROJECT_ID:project,FIREBASE_APP_ID:app,
      FIREBASE_API_KEY:key,FIREBASE_HQ_UID:'',CLERK_ENABLED:'false',SUPABASE_AUTH_ENABLED:'false',
      PUBLIC_URL:'http://localhost:'+port}
    firebaseAuth(settings)
    writeFileSync(file,Object.entries(settings).map(([k,v])=>k+'='+v+'\n').join(''),{flag:'wx',mode:0o600})
    res.end('Saved locally. Run npm start and open http://localhost:'+port+'/hq to verify your account.')
    server.close()
  }catch{reject()}
})
server.listen(0,'127.0.0.1',()=>{
  host='127.0.0.1:'+server.address().port
  console.log('Open http://'+host+'/ on this computer within five minutes.')
})
setTimeout(()=>server.close(),300000).unref()
