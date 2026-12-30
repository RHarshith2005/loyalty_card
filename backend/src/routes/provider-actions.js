import z from 'zod'
import {subscription} from '../billing/subscription-periods.js'
import {protect} from '../auth/identity.js'
import {audit,invite,lock,subscribe,plan} from '../loyalty/business.js'
import {slug} from './staff.js'
import {base} from '../config.js'
const expectedPaidUntil=z.iso.date().nullable().optional()
const paymentFields={method:z.enum(['UPI','Cash']),note:z.string().trim().max(80),receipt:z.uuid()}
const change=z.discriminatedUnion('action',[
 z.strictObject({action:z.literal('renew'),amount:z.number().int().positive().max(20000000),...paymentFields,quote:z.string().length(43)}),
 z.strictObject({action:z.literal('payment'),amount:z.number().int().positive().max(10000000),...paymentFields,paid_until:z.iso.date(),expectedPaidUntil}),
 z.strictObject({action:z.literal('plan'),terms:plan,expectedPaidUntil}),
 z.strictObject({action:z.literal('status'),manual:z.enum(['paused','archived',null])}),
 z.strictObject({action:z.literal('invite')})
])
export function hq(app,db){
  app.post('/api/hq/:id',protect(db,true),async(req,res)=>{
    const id=slug.parse(req.params.id),d=change.parse(req.body)
    const result=await db.tx(async q=>{
      const shop=await q.one('SELECT * FROM shops WHERE id=?'+lock(db),[id])
      if(!shop)return {error:'Unknown café.'}
      if(d.expectedPaidUntil!==undefined&&d.expectedPaidUntil!==shop.paid_until)return {error:'A payment or plan changed. Refresh before saving.'}
      if(d.action==='invite')return {link:base+'/admin#invite='+await invite(q,id)}
      if(d.action==='payment'||d.action==='renew'){
        const now=Date.now()
        if(d.action==='renew'){
          const last=await q.one('SELECT id FROM payments WHERE shop_id=? ORDER BY id DESC LIMIT 1',[id])
          const bill=subscription(shop,last?.id,now)
          if(bill.quote!==d.quote||bill.amount!==d.amount)return {error:'Subscription changed. Refresh billing before recording another payment.'}
          d.paid_until=bill.through
        }
        if(d.paid_until<(shop.paid_until||''))return {error:'Choose a paid-through date at least as late as the current one.'}
        const row=await q.one('INSERT INTO payments(shop_id,amount,method,note,at,paid_until,receipt) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id',
          [id,d.amount,d.method,d.note,now,d.paid_until,d.receipt])
        if(!row)return {error:'Payment already recorded.'}
        await q.all('UPDATE shops SET paid_until=? WHERE id=?',[d.paid_until,id])
      }
      if(d.action==='plan')await subscribe(q,id,d.terms)
      if(d.action==='status')await q.all('UPDATE shops SET manual=? WHERE id=?',[d.manual,id])
      await audit(q,{plan:'Plan changed',status:'Status set to '+(d.manual||'automatic'),payment:'Recorded payment #'+(d.amount||0)+' INR',renew:'Recorded renewal of '+d.amount+' INR'}[d.action],id)
      return {ok:true}
    })
    res.status(result.error?409:200).json(result)
  })
}
