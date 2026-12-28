import z from 'zod'
import {protect} from '../auth/identity.js'
import {audit,invite,lock,subscribe,plan} from '../loyalty/business.js'
import {slug} from './staff.js'
import {base} from '../config.js'
const change=z.discriminatedUnion('action',[
 z.strictObject({action:z.literal('payment'),amount:z.number().int().positive().max(10000000),method:z.enum(['UPI','Cash']),note:z.string().trim().max(80),paid_until:z.iso.date(),receipt:z.uuid()}),
 z.strictObject({action:z.literal('plan'),terms:plan}),
 z.strictObject({action:z.literal('status'),manual:z.enum(['paused','archived',null])}),
 z.strictObject({action:z.literal('invite')})
])
export function hq(app,db){
  app.post('/api/hq/:id',protect(db,true),async(req,res)=>{
    const id=slug.parse(req.params.id),d=change.parse(req.body)
    const result=await db.tx(async q=>{
      const shop=await q.one('SELECT * FROM shops WHERE id=?'+lock(db),[id])
      if(!shop)return {error:'Unknown café.'}
      if(d.action==='invite')return {link:base+'/admin#invite='+await invite(q,id)}
      if(d.action==='payment'){
        if(d.paid_until<(shop.paid_until||''))return {error:'Choose a paid-through date at least as late as the current one.'}
        const row=await q.one('INSERT INTO payments(shop_id,amount,method,note,at,paid_until,receipt) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id',
          [id,d.amount,d.method,d.note,Date.now(),d.paid_until,d.receipt])
        if(!row)return {error:'Payment already recorded.'}
        await q.all('UPDATE shops SET paid_until=? WHERE id=?',[d.paid_until,id])
      }
      if(d.action==='plan')await subscribe(q,id,d.terms)
      if(d.action==='status')await q.all('UPDATE shops SET manual=? WHERE id=?',[d.manual,id])
      await audit(q,{plan:'Plan changed',status:'Status set to '+(d.manual||'automatic'),payment:'Recorded payment #'+(d.amount||0)+' INR'}[d.action],id)
      return {ok:true}
    })
    res.status(result.error?409:200).json(result)
  })
}
