import {addDays,day,lifecycle} from '../loyalty/business.js'
import {digest} from '../auth/tokens.js'

// Dates are inclusive IST service dates. Clamp missing anniversaries to month end.
export function cycleEnd(start,cycle){
  const next=new Date(start)
  const wanted=next.getUTCDate()
  next.setUTCMonth(next.getUTCMonth()+(cycle==='yearly'?12:1),1)
  const last=new Date(next)
  last.setUTCMonth(last.getUTCMonth()+1,0)
  next.setUTCDate(Math.min(wanted-1,last.getUTCDate()))
  return next.getUTCFullYear()>9999?null:next.toISOString().slice(0,10)
}

export function subscription(s,lastId,now=Date.now()){
  const life=lifecycle(s,now)
  const {days,end}=life
  const setup=!lastId&&!s.paid_until&&s.trial_end?s.setup:0
  // The historic "monthly" column stores the fee for the selected cycle.
  const amount=s.monthly+setup
  const start=days>=0?(end==='9999-12-31'?null:addDays(end,1)):day(now)
  const through=start?cycleEnd(start,s.cycle):null
  const expired=days<0
  const upcoming=days>=0&&days<30
  const quote=through&&amount>0&&!s.manual?digest('billing:'+JSON.stringify([
    s.id,s.plan,s.cycle,s.monthly,s.setup,s.trial_end,s.paid_until,s.grace,
    String(lastId||''),start,through,amount
  ])):null
  return {days:days??null,expired,upcoming,outstanding:expired?amount:0,amount,setup,start,through,quote}
}

export function totals(shops,payments){
  // Sum annualised whole rupees first so rounding happens once across the portfolio.
  const yearly=shops.reduce((sum,s)=>sum+(s.status==='active'&&s.paid_until?s.monthly*(s.cycle==='yearly'?1:12):0),0)
  return {
    mrr:Math.round(yearly*100/12)/100,
    received:payments.reduce((sum,p)=>sum+p.amount,0),
    outstanding:shops.reduce((sum,s)=>sum+s.billing.outstanding,0),
    expired:shops.filter(s=>s.billing.expired).length,
    upcoming:shops.filter(s=>s.billing.upcoming).length
  }
}
