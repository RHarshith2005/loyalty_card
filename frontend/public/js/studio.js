import {serviceLabel} from './reviews/review-dashboard.js'
import {billingReport} from './billing.js'
import {esc,palette} from './theme.js'

const $=s=>document.querySelector(s)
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
export function businessRow(s){
  const [bg,ink,accent]=palette(s)
  const logo=s.has_logo?'<img alt="" src="/img/logo/'+s.id+'.png?r='+s.revision+'" loading="lazy">':esc(s.name[0])
  return `<article class="business"><div class="identity"><span class="avatar" style="background:linear-gradient(135deg,${bg},${accent});color:${ink}">${logo}</span>
    <div><strong>${esc(s.name)}</strong><small>${esc(s.profile.category||'Business')} · /${esc(s.id)}${s.reviews.mode==='loyalty'?'':' · '+serviceLabel(s.reviews.mode)}</small></div></div>
    <div><b class="badge" data-state="${s.status}">${s.status}</b></div>
    <div>${s.cards}<small>Cards issued</small></div><div>${s.stamps}<small>Stamps today</small></div>
    <div>${esc(s.plan)}<small class="${s.due?'due':''}">${s.due?'Renewal due · ':''}${s.end||'No end date'}</small></div>
    <button aria-label="Manage ${esc(s.name)}">Manage →</button></article>`
}
export function review(d,plan){
  const r=d.rules
  const rows=[['Business',d.name],['Permanent link','/s/'+d.id],['Owner',d.profile.owner||'Not added'],
    ['Branches',d.profile.branches.join(', ')||'Single location'],['Public directory',d.profile.listed?'Listed':'Hidden'],
    ['Reward',d.reward_text+' after '+d.goal+' stamps'],['Minimum spend','₹'+r.minimum],
    ['Welcome stamps',r.welcome],['Stamp interval',d.cooldown_minutes+' minutes'],
    ['Stamp expiry',r.stampDays?r.stampDays+' inactive days':'None'],['Reward expiry',r.rewardDays?r.rewardDays+' days':'None'],
    ['Redemption',r.repeat?'Repeatable':'One per cardholder'],['Staff PIN',d.pin?'Set':'Required'],
    ['Subscription',plan.plan+' · ₹'+plan.monthly+' / '+(plan.cycle==='yearly'?'year':'month')],['Setup','₹'+plan.setup],
    ['Trial through',plan.trial_end],['Paid through',plan.paid_until||'No payment yet']]
  if(d.reviews?.mode==='reviews')rows.splice(5,6)
  rows.splice(1,0,['Services',serviceLabel(d.reviews?.mode)])
  if(d.reviews?.url)rows.push(['Google reviews',d.reviews.url])
  return '<dl>'+rows.map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl><small>Publishing activates the customer link and generates a private owner invitation. Download both QR codes in Counter setup.</small>'
}
export function customers(cards,when){
  return '<h3>Latest cards · '+cards.length+' shown</h3><small>Up to 100 recent cards. No customer names or phone numbers are required.</small>'+
  (cards.map(c=>{
    const expired=c.valid_until&&Number(c.valid_until)<=Date.now()
    return '<div class="event"><span>Joined '+when(c.created_at)+'</span><strong>'+(expired?'Expired':c.state==='reward_ready'?'Reward ready':c.stamps+' stamps')+'</strong><span>'+c.completed_count+' redeemed</span></div>'
  }).join('')||'<p>No cards issued yet.</p>')
}

export function portfolio(index,settings,open,when){
  const panel=$('#report')
  panel.hidden=!index
  $('#portfolio').hidden=!!index
  const lookup=new Map(settings.shops.map(s=>[s.id,s]))
  const manage=s=>'<button data-shop="'+esc(s.id)+'">'+esc(s.name)+' ↗</button>'
  if(index===1){
    const rows=settings.shops.slice().sort((a,b)=>b.visits-a.visits)
    const peak=Math.max(1,...rows.map(s=>Number(s.visits)))
    panel.innerHTML='<h2>Last 30 days</h2><small>Valid stamps and redemptions across all locations, including today in India.</small>'+
      (rows.map(s=>`<div class="trend">${manage(s)}<meter min="0" max="${peak}" value="${s.visits}"></meter><span>${s.visits} stamps</span><span>${s.recent_rewards} redeemed</span></div>`).join('')||'<p>No businesses yet.</p>')
  }
  if(index===2||index===3)billingReport(panel,index,settings,when,manage)
  panel.onclick=e=>{const s=lookup.get(e.target.dataset.shop);if(s)open(s,undefined,undefined,index===1?0:5)}
  $('#sections').querySelectorAll('button').forEach((b,i)=>{
    b.setAttribute('aria-pressed',String(i===index))
    b.onclick=()=>portfolio(i,settings,open,when)
  })
}
