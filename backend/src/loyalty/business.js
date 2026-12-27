import z from 'zod'
import {offer} from './plans.js'
import {randomBytes} from 'node:crypto'
import {digest} from '../auth/tokens.js'
const DAY=86400000
export const day=(at=Date.now())=>new Date(at+19800000).toISOString().slice(0,10)
export const addDays=(d,n)=>new Date(Date.parse(d)+n*DAY).toISOString().slice(0,10)
export const date=z.iso.date()
const money=z.number().int().min(0).max(10000000)
export const plan=z.object({
  cycle:z.enum(['monthly','yearly']).default('monthly'),plan:z.string().trim().min(1).max(48),monthly:money,setup:money,trial_end:date,
  grace:z.number().int().min(0).max(90),paid_until:date.nullable()
}).strict()
export const initial=()=>({cycle:'monthly',plan:offer.name,monthly:offer.monthly,setup:offer.setup,trial_end:addDays(day(),offer.trial-1),grace:offer.grace,paid_until:null})
export function lifecycle(s,now=Date.now()){
  if(s.manual==='archived'||s.manual==='paused')return {status:s.manual,blocked:true}
  if(!s.trial_end&&!s.paid_until)return {status:'active',legacy:true,blocked:false}
  const end=[s.trial_end,s.paid_until].filter(Boolean).sort().pop()
  const days=Math.round((Date.parse(end)-Date.parse(day(now)))/DAY)
  const status=days>=0?(s.paid_until&&s.paid_until>=day(now)?'active':'trial'):days>=-s.grace?'grace':'paused'
  return {end,days,status,blocked:status==='paused',due:days<=3}
}
export const lock=db=>db.pg?' FOR UPDATE':''
export function audit(q,event,id=null,actor='provider'){
  return q.all('INSERT INTO audit_log(actor,event,shop_id,at) VALUES(?,?,?,?)',[actor,event,id,Date.now()])
}
export async function invite(q,id){
  const token=randomBytes(32).toString('base64url')
  await q.all('UPDATE shops SET owner_hash=NULL,password_hash=NULL,supabase_owner=NULL,invite_hash=?,invite_expiry=? WHERE id=?',
    [digest('invite:'+token),Date.now()+86400000,id])
  await q.all("DELETE FROM sessions WHERE role='owner' AND shop_id=?",[id])
  await audit(q,'Owner invitation issued',id)
  return token
}
export async function subscribe(q,id,d){
  await q.all('UPDATE shops SET cycle=?,plan=?,monthly=?,setup=?,trial_end=?,paid_until=?,grace=? WHERE id=?',
    [d.cycle,d.plan,d.monthly,d.setup,d.trial_end,d.paid_until,d.grace,id])
}
