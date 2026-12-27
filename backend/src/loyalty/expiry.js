import {changed} from '../wallet/apns.js'
import {lock} from './business.js'

// Reads and checkout enforce expiry immediately. Also reconcile saved wallet balances.
export async function expireBalances(db,w,apple,now=Date.now()){
  return db.tx(async q=>{
    const cards=await q.all('SELECT id,updated_at FROM cards WHERE valid_until<=? ORDER BY valid_until LIMIT 100'+lock(db),[now])
    for(const c of cards){
      await q.all("UPDATE cards SET stamps=0,state='active',last_stamp_at=NULL,valid_until=NULL WHERE id=?",[c.id])
      await changed(q,c,apple)
      await w.queue(q,'card:'+c.id)
    }
    return cards.length
  })
}
