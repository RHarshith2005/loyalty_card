import {esc} from '../theme.js'
import {reviewPoster} from './review-poster.js'
import {validReviewUrl} from './review-link.js'

const modes={loyalty:'Loyalty only',both:'Loyalty + Google Reviews',reviews:'Google Reviews only'}
const hint='Google Business Profile → Read reviews → Get more reviews → Copy link'
const linkError='Use the direct Google review link from Get more reviews. A Maps directions link won’t work.'
export const serviceLabel=mode=>modes[mode]||modes.loyalty
export function reviewInputs(root,settings={},provider=true){
  const {mode='loyalty',url=''}=settings
  root.innerHTML=(provider?`<label>Services<select data-service>${Object.entries(modes).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select></label>`:'')+
    `<div data-destination><label>Google review link<input type="url" maxlength="400" data-review-url placeholder="https://g.page/r/…/review"></label>
    <small>${hint}</small><a data-test-link target="_blank" rel="noopener noreferrer" hidden>Check the Google listing ↗</a>
    <small data-link-error hidden>${linkError}</small></div>
    <p data-mode-tip></p>`
  const select=root.querySelector('select'),input=root.querySelector('input')
  const test=root.querySelector('[data-test-link]')
  const read=()=>{
    const selected=select?.value||mode
    return {mode:selected,url:selected==='loyalty'?'':input.value.trim()}
  }
  function update(){
    const {mode,url}=read()
    input.disabled=root.querySelector('[data-destination]').hidden=mode==='loyalty'
    test.hidden=!validReviewUrl(url)
    if(!test.hidden)test.href=url
    else test.removeAttribute('href')
    root.querySelector('[data-link-error]').hidden=!url||!test.hidden
    root.querySelector('[data-mode-tip]').textContent=mode==='reviews'?
      'New guests go to Google. New cards and stamps stop. Existing cards and earned rewards stay available.':
      mode==='both'?'Guests can review from their web card or a separate stand. Reviews are optional and never earn stamps.':
      'Guests get a loyalty card. Review links are off.'
  }
  if(select){select.value=mode;select.onchange=update}
  input.value=url
  input.oninput=update
  update()
  return read
}

export function validSettings(settings,say){
  if(settings.mode==='loyalty'||validReviewUrl(settings.url))return true
  say(linkError)
  return false
}

export function reviewPanel(panel,shop,{provider,origin,api,refresh,say,dirty}){
  const {mode,counts,version}=shop.reviews
  const enabled=mode!=='loyalty'
  const active=enabled&&!shop.manual
  const link=origin+'/review/'+shop.id
  const metrics=[['QR opens',counts.qr],['NFC opens',counts.nfc],['Card opens',counts.card]]
  panel.innerHTML=`<div class="review-title"><div><span class="kicker">Customer feedback</span>
    <h2>Google Reviews</h2></div><span class="badge" data-state="${active?'active':'paused'}">${active?'Live':enabled?'On hold':'Off'}</span></div>
    ${enabled||metrics.some(([,n])=>n)?`<div class="review-counts">${metrics.map(([label,num])=>'<div><strong>'+num.toLocaleString('en-IN')+'</strong><span>'+label+'</span></div>').join('')}</div>
    <p class="review-note">All-time link opens, including repeat visits. Google handles posted reviews. These totals can’t confirm who scanned a tag or submitted a review.</p>`:''}
    <div class="review-layout"><div>
    <form><h3>Review destination</h3><div data-fields></div>
    <button class="primary">Save review settings</button>
    <p class="review-note">Check that the listing matches this location before sharing. Existing Phirse tags and posters follow the saved link.</p></form>
    ${enabled&&!active?'<p>This business is on hold. Its review links are unavailable until HQ resumes it.</p>':''}
    ${active?`<div class="review-box"><h3>NFC tag &amp; QR link</h3>
    <p>Write the NFC link to a physical tag as a URL. Test it with a phone before mounting. Use the QR link for printed materials.</p>
    ${['nfc','qr'].map(k=>'<label>'+k.toUpperCase()+' link<div class="review-copy"><input readonly value="'+esc(link+'/'+k)+'"><button type="button">Copy</button></div></label>').join('')}
    </div>`:''}
    </div>
    ${active?`<div class="review-box review-art"><h3>Counter poster</h3>
    <canvas width="1500" height="2100" aria-label="Google review poster for ${esc(shop.name)}"></canvas>
    <label>Poster colour<select data-scheme><option value="brand">Café theme</option><option value="green">Forest</option><option value="clay">Terracotta</option></select></label>
    <label class="review-switch"><input type="checkbox" data-tap> NFC tag installed · show “Tap or scan”</label>
    <div class="review-actions"><button class="primary" data-poster>Download poster ↓</button><button data-code>QR only ↓</button></div></div>`:
    '<div class="review-box review-empty"><span class="kicker">Counter kit</span><h3>One link for every visit</h3><p>Once reviews are live, download a branded QR poster and copy a separate link for your NFC tag here.</p></div>'}
    </div>`
  const read=reviewInputs(panel.querySelector('[data-fields]'),shop.reviews,provider)
  const form=panel.querySelector('form')
  form.oninput=()=>dirty(true)
  form.onsubmit=async e=>{
    e.preventDefault()
    const d=read()
    if(!validSettings(d,say))return
    if(d.mode==='reviews'&&mode!=='reviews'&&!confirm('Stop issuing new cards and stamps for '+shop.name+'? Earned rewards can still be redeemed.'))return
    if(d.mode==='loyalty'&&enabled&&!confirm('Turn off reviews and clear this destination? Printed review links will stop working.'))return
    const button=form.querySelector('button')
    button.disabled=true
    try{
      await api('admin/reviews/'+shop.id,{version,url:d.url,...(provider?{mode:d.mode}:{})})
      if(!panel.contains(form)||panel.hidden)return
      dirty(false)
      await refresh(shop.id)
      say('Review settings saved')
    }catch(err){say(err.message)}finally{button.disabled=false}
  }
  for(const button of panel.querySelectorAll('.review-copy button'))button.onclick=async()=>{
    const field=button.previousElementSibling
    try{await navigator.clipboard.writeText(field.value);say('Link copied')}
    catch{field.select();say('Select Copy to save this link')}
  }
  if(active)reviewPoster(panel,shop,link+'/qr')
}
