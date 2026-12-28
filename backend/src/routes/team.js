import bcrypt from 'bcryptjs'
import z from 'zod'
import {digest,newId} from '../auth/tokens.js'
import {audit,lock} from '../loyalty/business.js'
import {slug} from './slug.js'
import {today} from '../database/db.js'
export const pinIndex=(id,pin)=>digest('cashier:'+id+':'+pin)
const name=z.string().trim().min(1).max(40)
const fields=z.discriminatedUnion('action',[
 z.strictObject({shop:slug.optional(),action:z.literal('add'),name,branch:z.string().trim().max(100).optional(),pin:z.string().regex(/^\d{6}$/)}),
 z.strictObject({shop:slug.optional(),action:z.literal('disable'),id:z.string().length(32)}),
 z.strictObject({shop:slug.optional(),action:z.literal('revoke')}),
 z.strictObject({shop:slug.optional(),action:z.literal('shared'),enabled:z.boolean()})
])
export async function report(db,id,days){
 const start=new Date(Date.parse(today())-(days-1)*86400000).toISOString()
 const stats=await db.one(`SELECT
  (SELECT count(*) FROM cards WHERE shop_id=? AND ${db.pg?'created_at>=?':'julianday(created_at)>=julianday(?)'}) AS joined,
  (SELECT count(*) FROM (SELECT card_id FROM stamp_log WHERE shop_id=? AND at>=? AND action='stamp' AND undone=0 GROUP BY card_id HAVING count(*)>1) AS repeats) AS repeat_cards,
  (SELECT count(*) FROM stamp_log WHERE shop_id=? AND at>=? AND action='stamp' AND undone=0) AS stamps,
  (SELECT count(*) FROM stamp_log WHERE shop_id=? AND at>=? AND action='redeem') AS rewards`,Array(4).fill([id,start]).flat())
 return {days,...stats}
}
export function team(app,db){
 app.post('/api/admin/team',async(req,res)=>{
   if(!req.owned&&!req.operator||!req.operator&&req.body.shop)return res.sendStatus(403)
   const d=fields.parse(req.body),id=req.operator?slug.parse(req.body.shop):req.owned
   const actor=req.operator?'provider':'owner'
   const hash=d.action==='add'?await bcrypt.hash(d.pin,12):null
   const result=await db.tx(async q=>{
     const shop=await q.one('SELECT * FROM shops WHERE id=?'+lock(db),[id])
     if(!shop)return 'Unknown business.'
     if(d.action==='revoke'){
       await q.all("DELETE FROM sessions WHERE role='staff' AND shop_id=?",[id])
       await audit(q,'Signed out all staff',id,actor)
     }else if(d.action==='add'){
       if(d.branch&&!(JSON.parse(shop.profile||'{}').branches||[]).includes(d.branch))return 'Unknown branch.'
       if(await bcrypt.compare(d.pin,shop.pin_hash))return 'Choose a different PIN.'
       const row=await q.one('INSERT INTO cashiers(id,shop_id,name,pin_hash,pin_index,branch) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id',
         [newId(),id,d.name,hash,pinIndex(id,d.pin),d.branch||null])
       if(!row)return 'Choose a different PIN.'
       await audit(q,'Cashier added',id,actor)
     }else if(d.action==='disable'){
       const row=await q.one('UPDATE cashiers SET enabled=0 WHERE id=? AND shop_id=? AND enabled=1 RETURNING name',[d.id,id])
       if(!row)return 'Cashier unavailable.'
       await audit(q,'Cashier disabled',id,actor)
     }else{
       await q.all('UPDATE shops SET shared_enabled=?,shared_revision=shared_revision+1 WHERE id=?',[Number(d.enabled),id])
       await audit(q,d.enabled?'Counter PIN enabled':'Counter PIN disabled',id,actor)
     }
   })
   res.status(result?409:200).json(result?{error:result}:{ok:true})
 })
}
