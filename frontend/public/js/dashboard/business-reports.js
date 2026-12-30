import {esc,palette} from '../theme.js'
import {billingReport} from '../billing.js'
import {serviceLabel} from '../reviews/review-dashboard.js'
const $=s=>document.querySelector(s)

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
