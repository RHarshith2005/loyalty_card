import {serviceLabel} from './reviews/review-dashboard.js'
import {esc} from './theme.js'

const controls=group=>document.querySelectorAll('[data-'+group+']')
export function values(group){
  const result={}
  for(const el of controls(group)){
    const key=el.dataset[group]
    result[key]=el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):
      key==='branches'?[...new Set(el.value.split('\n').map(s=>s.trim()).filter(Boolean))]:el.value.trim()
  }
  return result
}
export function fill(group,data={}){
  for(const el of controls(group)){
    const value=data[el.dataset[group]]
    if(value===undefined)continue
    if(el.type==='checkbox')el.checked=!!value
    else el.value=Array.isArray(value)?value.join('\n'):value
  }
}
export function slug(name,shops){
  const base=name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,44).replace(/^-|-$/g,'')
  if(!base)return ''
  let result=base,n=2
  while(shops.some(s=>s.id===result))result=base+'-'+n++
  return result
}
export const presets={
  chai:['chai',8,'Free bun maska','cup'],
  rose:['rose',6,'Free brownie','heart'],
  mint:['mint',7,'Free fresh juice','flower'],
  aurora:['aurora',10,'Free cappuccino','cup'],
  salon:['chai',6,'50% off your next haircut','scissors','#17141e','#544338','#ffdea0'],
  pizza:['rose',5,'Free margherita','slice','#841924','#d54b20','#fff1ca'],
  auto:['aurora',10,'Free car wash','drop','#082450','#10678e','#f1ffff']
}
export function review(d,plan){
  const r=d.rules
  const rows=[['Business',d.name],['Permanent link','/s/'+d.id],['Owner',d.profile.owner||'Not added'],
    ['Branches',d.profile.branches.join(', ')||'Single location'],['Public directory',d.profile.listed?'Listed':'Hidden'],
    ['Reward',d.reward_text+' after '+d.goal+' stamps'],['Minimum spend','₹'+r.minimum],
    ['Welcome stamps',r.welcome],['Stamp interval',d.cooldown_minutes+' minutes'],
    ['Stamp expiry',r.stampDays?r.stampDays+' inactive days':'None'],['Reward expiry',r.rewardDays?r.rewardDays+' days':'None'],
    ['Redemption',r.repeat?'Repeatable':'One per cardholder'],['Staff PIN',d.pin?'Set':'Required'],
    ['Subscription',plan.plan+' · ₹'+plan.monthly+' / '+(plan.cycle==='yearly'?'year':'month')],
    ...(!plan.paid_until?[['One-time installation','₹'+plan.setup],['First payment','₹'+(plan.monthly+plan.setup)]]:[]),
    ['Trial through',plan.trial_end],['Paid through',plan.paid_until||'No payment yet']]
  if(d.reviews?.mode==='reviews')rows.splice(5,6)
  rows.splice(1,0,['Services',serviceLabel(d.reviews?.mode)])
  if(d.reviews?.url)rows.push(['Google reviews',d.reviews.url])
  return '<dl>'+rows.map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl><small>Publishing activates the customer link and generates a private owner invitation. '+(d.reviews?.mode==='reviews'?'Get your poster in Google Reviews.':'Get loyalty codes in Counter setup.')+'</small>'
}
