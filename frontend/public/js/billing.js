import {esc} from './theme.js'

export const rupees=n=>'₹'+Number(n).toLocaleString('en-IN',{maximumFractionDigits:2})
const date=d=>d?new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'No end date'
const cycle=s=>s.cycle==='yearly'?'Annual':'Monthly'
const state=s=>s.billing.expired?(s.status==='grace'?'In grace':'Expired'):s.status
function countdown(s){
  const days=s.billing.days
  if(days===null)return s.manual?'On hold':'Open-ended'
  if(!days)return 'Ends today'
  return Math.abs(days)+(Math.abs(days)===1?' day':' days')+(days<0?' overdue':' left')
}
const status=s=>`<span class="badge" data-state="${s.billing.expired?'grace':s.status}">${esc(state(s))}</span>`
const item=(title,value)=>`<div><small>${title}</small><strong>${esc(value)}</strong></div>`
export function homeBilling(panel,s){
  panel.insertAdjacentHTML('afterbegin',`<div class="bill-notice ${s.due?'urgent':''}">
    <div><strong>${esc(s.plan)} · ${cycle(s)}</strong> ${status(s)}
    <div>${countdown(s)}${s.end?' · '+date(s.end):''}${s.due?' · Renewal '+rupees(s.billing.amount):''}</div></div>
    <button type="button">View billing ↗</button></div>`)
  panel.querySelector('.bill-notice button').onclick=()=>document.querySelector('#tabs [data-tab="5"]').click()
}

function history(rows,when,manage){
  if(!rows.length)return '<p class="bill-empty">No payments recorded yet.</p>'
  return rows.map(p=>`<div class="bill-row">
    <div>${manage?manage(p.shop_id):'<strong>PH-'+esc(p.id)+'</strong>'}
    <small>${manage?'PH-'+esc(p.id)+' · ':''}${esc(when(p.at))} IST</small></div>
    <div>${esc(p.method)}${p.note?' · '+esc(p.note):''}<small>Through ${date(p.paid_until)}</small></div>
    <strong>${rupees(p.amount)}</strong>
    <button type="button" data-receipt="${esc(p.id)}" aria-label="Download receipt PH-${esc(p.id)}">Receipt ↓</button>
    </div>`).join('')
}

export async function downloadReceipt(btn,role){
  const id=btn.dataset.receipt
  btn.disabled=true
  try{
    const res=await fetch('/api/admin/receipts/'+encodeURIComponent(id),{headers:{'X-Portal':role}})
    if(!res.ok||!res.headers.get('content-type')?.includes('application/pdf'))throw Error()
    const a=document.createElement('a')
    a.href=URL.createObjectURL(await res.blob())
    a.download='Phirse-PH-'+id+'.pdf'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }catch{alert('Could not download this receipt. Refresh the dashboard and try again.')}
  finally{btn.disabled=false}
}

export function billingReport(panel,index,settings,when,manage){
  const {shops,overview,payments}=settings
  const b=overview.billing
  const map=new Map(shops.map(s=>[s.id,s]))
  if(index===3){
    panel.innerHTML=`<h2>Payments received</h2>
      <div class="bill-stats">${item('This month',rupees(overview.income))}${item('All time',rupees(b.received))}${item('Transactions',payments.length)}</div>
      <input type="search" aria-label="Find a payment" placeholder="Search café, receipt number or reference">
      <div class="bill-results"></div>`
    const search=panel.querySelector('input')
    search.oninput=()=>{
      const term=search.value.trim().toLowerCase()
      const rows=payments.filter(p=>[p.shop_id,map.get(p.shop_id)?.name,'PH-'+p.id,p.note,p.method].join(' ').toLowerCase().includes(term))
      panel.querySelector('.bill-results').innerHTML=term&&!rows.length?'<p>No matching payments.</p>':history(rows,when,id=>map.has(id)?manage(map.get(id)):esc(id))
    }
    search.oninput()
    return
  }
  panel.innerHTML=`<h2>Renewal calendar</h2>
    <div class="bill-stats">${item('Monthly recurring revenue',rupees(b.mrr))}${item('Outstanding',rupees(b.outstanding))}${item('Next 30 days',b.upcoming)}${item('Expired incl. grace',b.expired)}</div>
    <p class="bill-info">MRR counts active paid plans, with annual fees divided by 12. Outstanding estimates one renewal per ended term, including grace and any first setup fee. Manually paused and archived cafés are excluded.</p>
    <select aria-label="Filter renewals"><option value="all">All businesses</option><option value="upcoming">Ending in 30 days</option><option value="expired">Expired, including grace</option><option value="trial">Trials</option><option value="manual">On hold</option></select>
    <div class="bill-results"></div>`
  const select=panel.querySelector('select')
  select.onchange=()=>{
    const key=select.value
    const rows=shops.filter(s=>key==='all'||(key==='manual'?s.manual:key==='trial'?s.status==='trial':s.billing[key]))
    rows.sort((a,b)=>(a.end||'z').localeCompare(b.end||'z'))
    panel.querySelector('.bill-results').innerHTML=rows.map(s=>`<div class="bill-row">
      <div>${manage(s)}<small>${esc(s.plan)} · ${cycle(s)}</small></div>
      <div>${date(s.end)}<small>${countdown(s)}</small></div>
      <div><strong>${s.manual?'—':rupees(s.billing.amount)}</strong><small>${s.billing.setup?'Incl. setup':'Per cycle'}</small></div>
      ${status(s)}</div>`).join('')||'<p class="bill-empty">No subscriptions in this view.</p>'
  }
  select.onchange()
}

function contact(s,provider,details){
  if(s.manual||!s.billing.amount)return ''
  const message=provider?`Hi ${s.name}, your Phirse ${s.status==='trial'?'trial':'subscription'} ${s.billing.expired?'ended':'ends'} on ${date(s.end)}. The next ${cycle(s).toLowerCase()} payment is ${rupees(s.billing.amount)}${s.billing.setup?' including setup':''}. Please contact us to renew. Thank you!`:
    `Hi Phirse, I’d like to renew the ${cycle(s).toLowerCase()} plan for ${s.name} (${s.id}). Please share payment instructions.`
  if(provider&&!s.end)return ''
  let phone=provider?(s.profile?.phone||'').replace(/[\s()+-]/g,''):details.phone
  if(phone?.length===10&&provider)phone='91'+phone
  const copy=provider?'<button type="button" data-copy>Copy reminder</button>':''
  const link=/^[1-9]\d{7,14}$/.test(phone)?'https://wa.me/'+phone+'?text='+encodeURIComponent(message):
    (!provider&&details.email?'mailto:'+details.email+'?body='+encodeURIComponent(message):'')
  return `<div class="links">${copy}${link?`<a target="_blank" rel="noopener noreferrer" href="${esc(link)}">${provider?'Review on WhatsApp ↗':'Contact Phirse to renew ↗'}</a>`:provider?'':'Contact your provider to renew.'}</div>
    ${provider?'<div hidden data-text>'+esc(message)+'</div>':''}`
}

export function showBilling(el,s,{provider,settings,when,planForm,terms,change,say}){
  const bill=s.billing
  const payments=settings.payments.filter(p=>p.shop_id===s.id)
  const auto=!!bill.quote
  el.innerHTML=`<div class="bill-hero">
    <div class="row"><div><span class="kicker">${cycle(s)} plan</span><h2>${esc(s.plan)} · ${rupees(s.monthly)} / ${s.cycle==='yearly'?'year':'month'}</h2></div>${status(s)}</div>
    <div class="bill-stats">${item('Subscription',countdown(s))}${item('Paid through',s.paid_until?date(s.paid_until):'—')}${item('Trial through',s.trial_end?date(s.trial_end):'—')}${item(bill.expired?'Outstanding':'Next payment',s.manual?'—':rupees(bill.amount))}</div>
    ${bill.setup&&!s.manual?'<p>First payment includes '+rupees(bill.setup)+' for setup.</p>':''}
    ${s.due?'<p><strong>'+(bill.expired?'Your term ended on ':'Renew by ')+date(s.end)+'.</strong> '+(s.status==='grace'?'The grace period is active. ':'')+'Renewal is manual.</p>':''}
    ${contact(s,provider,settings.contact)}</div>
    ${provider?`<div class="billing-grid">
      <form id="payment"><h3>Record a payment</h3>
        ${auto?`<label>Coverage<select name="coverage"><option value="renew">Renew one ${s.cycle==='yearly'?'year':'month'}</option><option value="payment">Custom amount and end date</option></select></label>
        <p class="bill-window">${date(bill.start)} – ${date(bill.through)}</p>`:'<p>Enter the agreed amount and paid-through date. Manual holds stay in place.</p>'}
        <label>Amount in rupees<input required name="amount" type="number" min="1" max="20000000" value="${bill.amount||''}"></label>
        <label>Method<select name="method"><option>UPI</option><option>Cash</option></select></label>
        <label>Paid through<input required type="date" name="paid_until" min="${s.paid_until||''}" value="${auto?bill.through:''}"></label>
        <label>Reference (optional)<input name="note" maxlength="80" placeholder="Receipt or UPI reference"></label>
        <small>Visible to the owner. Leave out bank and card details. Record funds only after receiving them.</small>
        <button class="primary">Record payment</button>
      </form>
      <form id="subscription"><h3>Plan settings</h3>${planForm({...s,trial_end:s.trial_end||settings.day})}
        <small>Rates apply to future payments. Saving a plan does not record a payment.</small><button class="primary">Save plan</button>
        <div class="links"><button type="button" data-mode="">Use dates</button><button type="button" data-mode="paused">Pause</button><button type="button" data-mode="archived">Archive</button></div>
      </form></div>`:''}
    <h3>Payment history</h3>${history(payments,when)}`
  if(!provider)return
  const copy=el.querySelector('[data-copy]')
  if(copy)copy.onclick=async()=>{
    const text=el.querySelector('[data-text]').textContent
    try{await navigator.clipboard.writeText(text);say('Reminder copied')}
    catch{window.prompt('Copy reminder',text)}
  }
  const form=el.querySelector('#payment'),fields=form.elements
  const plan=el.querySelector('#subscription')
  const receipt=crypto.randomUUID()
  const updateMode=()=>{
    const full=fields.coverage?.value==='renew'
    fields.amount.readOnly=full
    fields.amount.max=full?20000000:10000000
    fields.paid_until.disabled=full
    fields.paid_until.parentElement.hidden=full
    if(auto)el.querySelector('.bill-window').hidden=!full
    if(full){
      fields.amount.value=bill.amount
      fields.paid_until.value=bill.through
    }
  }
  if(auto)fields.coverage.onchange=updateMode
  updateMode()
  let edited=false
  plan.oninput=plan.onchange=()=>{edited=true}
  for(const btn of el.querySelectorAll('[data-mode]'))btn.onclick=()=>{
    if(confirm('Set '+s.name+' to '+(btn.dataset.mode||'date-based access')+'?'))change({action:'status',manual:btn.dataset.mode||null})
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if(edited)return say('Save your plan changes before recording payment.')
    const {amount,method,note,coverage,paid_until}=Object.fromEntries(new FormData(form))
    const full=coverage==='renew'
    if(!confirm('Confirm '+rupees(amount)+' received from '+s.name+' by '+method+' for coverage through '+date(full?bill.through:paid_until)+'?'))return
    change({receipt,amount:Number(amount),method,note,...(full?{action:'renew',quote:bill.quote}:{action:'payment',paid_until,expectedPaidUntil:s.paid_until})})
  }
  plan.onsubmit=e=>{
    e.preventDefault()
    change({action:'plan',terms:terms(plan),expectedPaidUntil:s.paid_until})
  }
}

