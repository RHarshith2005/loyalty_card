import {personalCard,menuSQL,pickSQL} from '../loyalty/reward-choices.js'
import {effective} from '../loyalty/program.js'
import google from 'google-auth-library'
import jwt from 'jsonwebtoken'
import {base,serverless} from '../config.js'
import {palette,number} from '../../../frontend/public/js/theme.js'
import {digest,sign,newId} from '../auth/tokens.js'
import {seedFor} from './images.js'
import {googleSettings} from './google-settings.js'

const api='https://walletobjects.googleapis.com/walletobjects/v1/'
const sleep=ms=>new Promise(done=>setTimeout(done,ms))
export function wallet(db,{issuer=process.env.GOOGLE_ISSUER_ID,json=process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
  request,wait=sleep,origin=base,testShop=process.env.GOOGLE_WALLET_TEST_SHOP}={}) {
  const key=googleSettings(issuer,json,origin)
  const enabled=!!key
  if(enabled){
    const auth=new google.GoogleAuth({credentials:key,scopes:['https://www.googleapis.com/auth/wallet_object.issuer']})
    request??=async options=>(await auth.getClient()).request({...options,timeout:serverless?5000:10000,retry:false})
  }
  const image=(uri,value)=>({sourceUri:{uri},contentDescription:{defaultValue:{language:'en-US',value}}})
  function loyaltyClass(s) {
    return {id:issuer+'.'+s.id,issuerName:s.name,programName:s.name+' Loyalty',
      programLogo:image(origin+'/img/logo/'+s.id+'.png?r='+s.revision+'&art=2',s.name),
      hexBackgroundColor:palette(s)[0],countryCode:'IN',reviewStatus:'UNDER_REVIEW'}
  }
  function object(s,c) {
    c=effective(c)
    const token=sign(c.id)
    const url=origin+'/img/hero/'+s.id+'/'+c.stamps+'.png?v='+[c.card_number,c.stamps,c.state].join('-')+'&s='+seedFor(c.id)+'&r='+s.revision+'&goal='+s.goal+'&art=2'
    return {id:issuer+'.'+digest('object:'+c.id).replaceAll('-','_'),classId:issuer+'.'+s.id,state:'ACTIVE',
      loyaltyPoints:{label:'Stamps',balance:{int:c.stamps}},
      secondaryLoyaltyPoints:{label:'Card',balance:{string:number(c.card_number)}},
      barcode:{type:'QR_CODE',value:token,alternateText:c.id.slice(-6)},
      heroImage:image(url,c.stamps+' of '+s.goal+' stamps'),
      textModulesData:[{id:'reward',header:'Reward',body:c.complete?'Reward redeemed · Program complete':c.chooseNext?'Open live card to pick your next reward':s.reward_text+' · '+s.goal+' stamps'},
        {id:'completed',header:'Cards completed',body:String(c.completed_count)}],
      linksModuleData:{uris:[{id:'live',uri:origin+'/c/'+token,description:'Open live card'}]},
      merchantLocations:s.lat==null?[]:[{latitude:s.lat,longitude:s.lng}]}
  }
  async function save(s,c) {
    if(!enabled||testShop&&s.id!==testShop)return null
    if(s.id!==c.shop_id)throw Error('Card does not belong to this cafe')
    // Register before redirecting. The full QR, artwork and reward text can
    // easily exceed Google's recommended 1800-character JWT length.
    const data=object(s,c)
    try {
      await request({method:'POST',url:api+'loyaltyObject',data})
    } catch(e) {
      if(e.response?.status!==409)throw e
      // The same membership may already be on a customer's other device.
      // Keep the existing balance and never change the pass's class.
      const existing=await request({method:'GET',url:api+'loyaltyObject/'+data.id})
      if(existing.data.classId!==data.classId)throw Error('Unexpected Wallet class')
    }
    // A concurrent purchase may have completed before Google created the
    // object. Its earlier update could have received 404.
    const latest=await db.one('SELECT updated_at FROM cards WHERE id=?',[c.id])
    if(latest&&latest.updated_at!==c.updated_at)await queue(db,'card:'+c.id)
    const token=jwt.sign({iss:key.client_email,aud:'google',typ:'savetowallet',origins:[new URL(origin).hostname],
      payload:{loyaltyObjects:[{id:data.id,classId:data.classId}]}},key.private_key,{algorithm:'RS256'})
    return 'https://pay.google.com/gp/v/save/'+token
  }
  // Persist intent inside the purchase transaction. Newer versions win during retries.
  async function queue(q,job) {
    if(!enabled)return
    const [kind,id]=job.split(':')
    if(testShop&&kind==='shop'&&id!==testShop)return
    // Check the test cafe in the insert itself, inside the purchase transaction.
    const scoped=testShop&&kind==='card'
    const condition=scoped?' WHERE EXISTS (SELECT 1 FROM cards WHERE id=? AND shop_id=?)':''
    await q.all(`INSERT INTO wallet_jobs (job,version,due) SELECT ?,?,?${condition}
      ON CONFLICT(job) DO UPDATE SET version=excluded.version,due=excluded.due,attempts=0`,
      [job,newId(),Date.now(),...(scoped?[id,testShop]:[])])
  }
  async function sync(job) {
    const [kind,id]=job.split(':')
    if(kind==='shop'){
      const data=loyaltyClass(await db.one('SELECT * FROM shops WHERE id=?',[id]))
      try {await request({method:'POST',url:api+'loyaltyClass',data})}
      catch(e){
        if(e.response?.status!==409) throw e
        const {id:classId,...changes}=data
        await request({method:'PATCH',url:api+'loyaltyClass/'+classId,data:changes})
      }
      return
    }
    const c=personalCard(await db.one(`SELECT c.*,s.rules,${menuSQL} AS reward_menu,${pickSQL} AS reward_pick,s.name,s.theme,s.design,s.revision,s.goal,s.reward_text,s.lat,s.lng
      FROM cards c JOIN shops s ON s.id=c.shop_id WHERE c.id=?`,[id]))
    const s={...c,id:c.shop_id}
    const {id:objectId,classId,state,barcode,linksModuleData,...changes}=object(s,c)
    const retries=serverless?1:3
    for(let i=0;i<=retries;i++){
      try {await request({method:'PATCH',url:api+'loyaltyObject/'+objectId,data:changes});return}
      catch(e){
        // A pass may not have been saved yet. The next save always signs current data.
        if(e.response?.status===404)return
        if(i===retries||serverless&&e.response?.status<500)throw e
        await wait(250*2**i)
      }
    }
  }
  // Serialize overlapping deliveries without discarding a later checkout.
  let tail=Promise.resolve()
  async function flush(shop) {
    if(!enabled||testShop&&shop&&shop!==testShop)return
    const run=tail.then(()=>drain(testShop||shop))
    tail=run.catch(()=>{})
    return run
  }
  async function drain(shop) {
    const scope=shop?" AND (job=? OR job IN (SELECT 'card:'||id FROM cards WHERE shop_id=?))":''
    const jobs=await db.all('SELECT * FROM wallet_jobs WHERE due<=?'+scope+' ORDER BY due LIMIT ?',
      [Date.now(),...(shop?['shop:'+shop,shop]:[]),serverless?3:12])
    for(const {job,version,attempts} of jobs){
      // Claim a lease. Another instance may already have processed this revision.
      const claimed=await db.one('UPDATE wallet_jobs SET due=? WHERE job=? AND version=? AND due<=? RETURNING version',
        [Date.now()+90000,job,version,Date.now()])
      if(!claimed)continue
      try {
        await sync(job)
        await db.all('DELETE FROM wallet_jobs WHERE job=? AND version=?',[job,version])
      } catch {
        await db.all('UPDATE wallet_jobs SET due=?,attempts=attempts+1 WHERE job=? AND version=?',
          [Date.now()+Math.min(3600000,5000*2**attempts),job,version])
      }
    }
  }
  return {enabled,testShop,save,queue,flush,object,loyaltyClass}
}
