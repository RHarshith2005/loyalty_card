import {reportFailure,reportBrowserFailure,traceRequest} from './monitoring/sentry.js'
import {validReport} from './monitoring/browser-report.js'
import {publicDir,viewsDir} from './paths.js'
import {expireBalances} from './loyalty/expiry.js'
import {alertOperator} from './alert.js'
import {notice} from './routes/notice.js'
import {identity,protect} from './auth/identity.js'
import {firebaseAuth} from './auth/firebase.js'
import {hq} from './routes/provider-actions.js'
import {home,support} from './routes/home.js'
import {passDownload,passService} from './routes/passkit.js'
import {appleSettings} from './wallet/apple.js'
import {pushWorker} from './wallet/apns.js'
import {admin} from './routes/business-dashboard.js'
import {staff} from './routes/staff.js'
import {api,updates} from './routes/checkout-and-stamps.js'
import express from 'express'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import {rateLimit as limiter} from 'express-rate-limit'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {sharedStore} from './auth/limits.js'
import {equal,digest} from './auth/tokens.js'
import {session} from './routes/checkout-and-stamps.js'
import {base,production,live,port,secure,serverless,demoOnly,cronKey} from './config.js'
import {openDB} from './database/db.js'
import {wallet} from './wallet/wallet.js'
import {images} from './wallet/images.js'
import {customer} from './routes/customer-cards.js'

function harden(app){
  if(serverless)app.set('trust proxy',1)
  else if(live)app.set('trust proxy','loopback')
  app.use(helmet({frameguard:{action:'deny'},referrerPolicy:{policy:'no-referrer'},contentSecurityPolicy:{directives:{
    objectSrc:["'none'"],baseUri:["'none'"],defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'",'https://fonts.googleapis.com'],
    fontSrc:["'self'",'https://fonts.gstatic.com'],imgSrc:["'self'",'data:','blob:'],
    mediaSrc:["'self'",'blob:'],workerSrc:["'self'",'blob:'],frameAncestors:["'none'"],
    upgradeInsecureRequests:secure?[]:null
  }}}))
  app.use((req,res,next)=>{
    // Only the counter scanner needs access to a camera. Preserve Google sign-in popups.
    const camera=/^\/staff(?:\/|$)/i.test(req.path)?'(self)':'()'
    res.set('Permissions-Policy','camera='+camera+', microphone=(), display-capture=(), usb=(), serial=(), hid=()')
    if(/^\/(api|c|s|staff|admin|hq|pass|passkit)(?:\/|$)/i.test(req.path)){
      res.set('Cache-Control','private, no-store')
      res.set('X-Robots-Tag','noindex, nofollow, noarchive')
    }
    next()
  })
  if(live)app.use((req,res,next)=>{
    if(!req.secure)return res.status(400).send('HTTPS required')
    let path
    try{path=decodeURIComponent(req.path)}catch{return res.sendStatus(400)}
    if(/(?:^|[\\/])(?:demo|qr-studio)(?:\.html)?[. ]*$/i.test(path))return res.sendStatus(404)
    next()
  })
}
export async function build(db,w=wallet(db),apple=appleSettings(),firebase=firebaseAuth(process.env,fetch,live)) {
  const app=express()
  app.locals.firebase=firebase
  app.disable('x-powered-by')
  if(!production)app.get('/demo.html',(_,res)=>res.sendFile('demo.html',{root:publicDir}))
  harden(app)
  app.use(express.static(publicDir,{index:false}))
  app.use(traceRequest)
  if(!production)app.get('/qr-studio',(_,res)=>res.sendFile('qr-preview.html',{root:viewsDir}))
  app.use(cookieParser())
  app.param('slug',(req,res,next,value)=>/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)&&value.length<=48?next():res.sendStatus(404))
  app.use((req,res,next)=>{
    // cookie-parser can decode a JSON cookie into a non-string. Never use it as a credential.
    for(const [name,value] of Object.entries(req.cookies)){
      if(/^(staff$|phirse_(hq|owner)$|known_|card_|join_)/.test(name)&&typeof value!=='string')
        return res.sendStatus(400)
    }
    if(req.get('Content-Encoding')&&req.get('Content-Encoding').toLowerCase()!=='identity')return res.sendStatus(415)
    const entries=Object.entries(req.query)
    if(req.originalUrl.length>4096||entries.length>24||entries.some(([k,v])=>!/^[-.\w]{1,64}$/.test(k)||typeof v!=='string'||v.length>1024))return res.sendStatus(400)
    if(req.get('X-Portal')&&!['hq','owner'].includes(req.get('X-Portal')))return res.sendStatus(400)
    next()
  })
  app.use('/api',(req,res,next)=>{
    if(req.method!=='OPTIONS'){
      const site=req.get('Sec-Fetch-Site'),origin=req.get('Origin')
      if((site&&!['same-origin','none'].includes(site))||(origin&&origin!==base))return res.sendStatus(403)
    }
    next()
  })
  app.use(['/api/staff','/api/logout','/api/stamp','/api/redeem','/api/undo','/api/resolve-code'],(req,res,next)=>{
    if(req.method==='POST'&&req.cookies.staff&&!equal(req.get('X-CSRF')||'',digest('counter-csrf:'+req.cookies.staff)))return res.sendStatus(403)
    next()
  })
  app.use('/api',limiter({skip:req=>req.method==='GET'&&req.path.startsWith('/card/'),...sharedStore(db,'api'),limit:180,windowMs:60000,message:{error:'Please wait a minute.'}}))
  app.use(['/review','/c','/staff','/businesses','/admin','/hq'],limiter({...sharedStore(db,'pages'),limit:150,windowMs:60000}))
  app.use('/api/card',limiter({...sharedStore(db,'balance'),limit:1200,windowMs:60000}))
  // Anonymous diagnostics share the API protections but never need account credentials.
  app.post('/api/monitoring/browser-errors',(req,res,next)=>{
    res.set('Cache-Control','no-store')
    if(req.get('Origin')!==base||req.get('Cookie')||req.get('Authorization'))return res.sendStatus(403)
    if(!req.is('application/json')||req.get('Content-Encoding'))return res.sendStatus(415)
    next()
  },express.json({limit:512}),(req,res,next)=>{
    if(!validReport(req.body))return res.sendStatus(400)
    next()
  },limiter({...sharedStore(db,'browser-ip'),limit:4,windowMs:60000}),
  limiter({...sharedStore(db,'browser-total'),keyGenerator:()=>'all',limit:100,windowMs:86400000}),
  (req,res)=>{
    reportBrowserFailure(req.body)
    res.status(204).end()
  })
  // Check the session and CSRF before reading image payloads. Route-level guards
  // run again after parsing, so a session revoked during an upload cannot save it.
  const designBody=express.json({limit:'2mb',inflate:false})
  const regularBody=express.json({limit:'32kb',inflate:false})
  const walletLogs=express.json({limit:'2mb',inflate:false})
  app.post('/api/admin',protect(db),designBody)
  app.post('/api/studio',protect(db,true),designBody)
  app.post('/passkit/v1/log',walletLogs)
  app.use((req,res,next)=>{
    if(req.method==='POST'&&/^\/s\/[^/]+\/?$/i.test(req.path)&&req.is('application/x-www-form-urlencoded')){
      res.set('Cache-Control','private, no-store')
      return express.urlencoded({extended:false,inflate:false,limit:512,parameterLimit:1})(req,res,next)
    }
    if(req.method==='POST'&&!req.is('application/json'))return res.sendStatus(415)
    res.set('Cache-Control','private, no-store')
    next()
  },regularBody)
  app.use('/api',(req,res,next)=>{
    if(req.method==='POST'){
      if(!req.body||Array.isArray(req.body)||typeof req.body!=='object')return res.sendStatus(400)
      if(/^\/(logout|signout|staff\/sync|studio\/[^/]+\/remove)\/?$/i.test(req.path)&&Object.keys(req.body).length)return res.sendStatus(400)
    }
    next()
  })
  app.get('/health',async(_,res)=>{
    await db.one('SELECT 1 AS ok')
    res.json(live?{ok:true}:{ok:true,mode:'live',database:db.pg?'postgres':'sqlite'})
  })
  const appleFlush=pushWorker(db,apple)
  const drain=async shop=>{
    await Promise.all([w.flush(shop),appleFlush(shop)])
  }
  app.locals.drain=drain
  if(serverless&&live&&(w.enabled||apple.enabled)){
    const {waitUntil}=await import('@vercel/functions')
    app.locals.scheduleWallet=shop=>{
      waitUntil(drain(shop).catch(()=>console.warn('Wallet delivery deferred')))
    }
  }
  app.get('/api/cron/backup',async(req,res)=>{
    res.set('Cache-Control','no-store')
    if(req.method!=='GET'||!cronKey||!equal(req.get('authorization')||'','Bearer '+cronKey))return res.sendStatus(401)
    try{
      const {backupDatabase}=await import('./database/offsite-backup.js')
      await backupDatabase(db,process.env.BACKUP_PUBLIC_KEY)
      res.json({ok:true})
    }catch{
      throw Error('Daily database backup failed')
    }
  })
  app.get('/api/cron/wallet',async(req,res)=>{
    if(!cronKey||!equal(req.get('authorization')||'','Bearer '+cronKey))return res.sendStatus(401)
    await db.all('DELETE FROM rate_buckets WHERE expires<=?',[Date.now()])
    await db.all('DELETE FROM checkout_codes WHERE expires<=?',[Date.now()])
    await db.all('DELETE FROM sessions WHERE expires<=?',[Date.now()])
    await expireBalances(db,w,apple)
    await drain()
    const failed=await db.one('SELECT (SELECT count(*) FROM wallet_jobs WHERE attempts>0)+(SELECT count(*) FROM apple_jobs WHERE attempts>0) AS total')
    if(Number(failed.total))await alertOperator('Wallet updates pending after retry')
    res.json({ok:true})
  })
  app.post('/api/staff/sync',limiter({...sharedStore(db,'staff-sync'),limit:40,windowMs:60000}),async(req,res)=>{
    const staff=await session(req,db)
    if(!staff)return res.sendStatus(401)
    await drain(staff.id)
    res.status(204).end()
  })
  app.get(['/terms','/privacy'],notice)
  app.get('/',home)
  app.get('/support',support)
  app.use(['/img','/join','/staff-setup'],limiter({...sharedStore(db,'image'),windowMs:60000,limit:180}))
  images(app,db,!production)
  app.use(['/pass','/passkit'],limiter({...sharedStore(db,'passkit'),limit:120,windowMs:60000}))
  passDownload(app,db,apple)
  passService(app,db,apple)
  customer(app,db,w,apple,updates)
  api(app,db,w,apple)
  staff(app,db)
  identity(app,db)
  hq(app,db)
  admin(app,db,w,apple)
  app.use(async(err,req,res,next)=>{
    if(err.status===413)return res.status(413).json({error:'Request too large.'})
    if(err.status===415)return res.sendStatus(415)
    const invalid=err.name==='ZodError'||err.status===400
    if(!invalid&&!res.headersSent)reportFailure(err,req)
    if(res.headersSent)return next(err)
    if(!invalid){console.error('Request failed');await alertOperator('Application error')}
    res.status(invalid?400:500).json({error:invalid?'Check the details and try again.':'Could not complete this request.'})
  })
  return app
}
// Vercel detects the default Express export. Cold starts share one initialization.
const deployment=express()
deployment.disable('x-powered-by')
harden(deployment)
// Some Express builds route generated public assets through the function too.
if(serverless)deployment.use(express.static(fileURLToPath(new URL('../../public/',import.meta.url)),{index:false}))
let active
async function initialize(){
  const db=await openDB()
  try{return await build(db)}
  catch(error){await db.close();throw error}
}
// The public help page remains reachable even if PostgreSQL is unavailable.
deployment.get('/support',support)
deployment.use(async(req,res,next)=>{
  if(demoOnly){
    if(req.path==='/health')return res.json({ok:true,mode:'demo',persistent:false})
    if(['/terms','/privacy'].includes(req.path))return notice(req,res)
    if(req.path==='/'){
      res.set('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'")
      return home(req,res)
    }
    if(req.path==='/demo')return res.redirect('/demo.html')
    if(req.path==='/api/cron/wallet')return res.status(204).end()
    return res.status(503).type('text').send('Demo only. Configure PostgreSQL and the deployment secrets to enable live cards.')
  }
  try{
    active??=initialize().catch(error=>{active=undefined;throw error})
    const handler=await active
    return handler(req,res,next)
  }catch(error){
    reportFailure(error,req,'startup')
    await alertOperator('Database initialization failed')
    // Only log diagnostic categories. Driver errors may contain private connection details.
    const code=/^[A-Z0-9_]{3,48}$/.test(error.code||'')?error.code:'INITIALIZATION'
    const category=error.message==='Check Phirse role and schema version.'?'role or schema':
      error.message==='Database TLS verification failed'?'TLS':
      /tenant or user not found/i.test(error.message)?'pooler tenant':
      /password authentication failed/i.test(error.message)?'login':
      /timeout/i.test(error.message)?'timeout':'configuration'
    console.warn('Loyalty service initialization failed',code,category)
    res.status(503).json({error:'The card service is temporarily unavailable.'})
  }
})
deployment.use((err,req,res,next)=>{
  if(err.status!==400)reportFailure(err,req)
  if(res.headersSent)return res.end()
  res.status(err.status===400?400:500).json({error:'Unable to complete request.'})
})
export default deployment

if(!serverless&&process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const db=await openDB(), w=wallet(db)
  const apple=appleSettings()
  const app=await build(db,w,apple)
  setInterval(()=>expireBalances(db,w,apple).catch(()=>console.warn('Balance refresh deferred')),60000).unref()
  if(apple.enabled){
    const flush=pushWorker(db,apple)
    setInterval(()=>flush().catch(()=>console.warn('Apple outbox unavailable')),750).unref()
  }
  if(w.enabled) {
    for(const s of await db.all('SELECT id FROM shops'))await w.queue(db,'shop:'+s.id)
    const sync=()=>w.flush().catch(()=>console.error('Wallet queue unavailable'))
    sync()
    setInterval(sync,1500).unref()
  }
  app.listen(port,production?'0.0.0.0':'127.0.0.1',error=>{
    if(error){
      console.error(error.code==='EADDRINUSE'?'Port '+port+' is already in use. Stop the other server or set PORT and PUBLIC_URL.':'Server failed to start ('+error.code+').')
      process.exitCode=1
      return
    }
    console.log('Loyalty server on port '+port)
  })
}
