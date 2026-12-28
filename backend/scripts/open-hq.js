// Local desktop entry point. Open the normal authenticated portal only.
import {execFile} from 'node:child_process'
import {once} from 'node:events'
import {port,base,production} from '../src/config.js'
import {build} from '../src/server.js'
import {openDB} from '../src/database/db.js'
import {wallet} from '../src/wallet/wallet.js'
import {appleSettings} from '../src/wallet/apple.js'
import {expireBalances} from '../src/loyalty/expiry.js'

async function start(){
  const url='http://127.0.0.1:'+port
  if(production||![url,'http://localhost:'+port].includes(base))throw Error('This launcher requires a local development origin.')
  const ready=async()=>{
    try{
      const response=await fetch(url+'/hq',{signal:AbortSignal.timeout(2500),redirect:'error'})
      return response.ok&&(await response.text()).includes('Phirse')
    }catch{return false}
  }
  if(!await ready()){
    const db=await openDB()
    const w=wallet(db),apple=appleSettings()
    const app=await build(db,w,apple)
    const server=app.listen(port,'127.0.0.1')
    await once(server,'listening')
    if(!await ready()){server.close();await db.close();throw Error('Dashboard did not respond.')}
    setInterval(()=>expireBalances(db,w,apple).catch(()=>console.warn('Expiry refresh deferred')),60000).unref()
    if(w.enabled||apple.enabled)setInterval(()=>app.locals.drain().catch(()=>console.warn('Wallet refresh deferred')),3000).unref()
    console.log('Keep this window open while you use Phirse. Press Ctrl+C to stop.')
  }
  console.log('Provider HQ',base+'/hq')
  if(!process.argv.includes('--check'))execFile('explorer.exe',[base+'/hq'],()=>{})
}
start().catch(e=>{
  console.error(e.code==='EADDRINUSE'?'Another service is using the Phirse port.':'Could not start Phirse. Check the local settings and dependencies.')
  process.exitCode=1
})
