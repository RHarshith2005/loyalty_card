import {visualQR} from './visual-qr.js'
import {csv} from './export.js'
import {portfolio,fill,values,slug,presets,businessRow,review,customers} from './studio.js'
let restored,tab=0,artwork=null,draftId,customId=false,changed=false,loadingMedia=0,epoch=0
const surface=()=>document.querySelector('[data-design=surface]')
import {draw,shine} from './card.js'
import {esc} from './theme.js'
const $=s=>document.querySelector(s)
const editor=$('#editor'),mount=$('#mount'),fields=editor.elements
const provider=location.pathname==='/hq',role=provider?'hq':'owner'
const remote=document.body.hasAttribute('data-supabase')
const useClerk=!!document.body.dataset.clerk
let clerkPortal
let current=null,settings,logo=null,timer,step=0
const invite=new URLSearchParams(location.hash.slice(1)).get('invite')
if(invite)history.replaceState({},'',location.pathname)
const auth=$('#auth')
$('#portal').textContent=provider?'Provider HQ':'Café studio'
function say(t){
  $('#message').textContent=t
  clearTimeout(timer)
  timer=setTimeout(()=>$('#message').textContent='',7000)
}
async function api(path,body){
  const headers={'X-Portal':role,'X-CSRF':settings?.csrf||'','Content-Type':'application/json'}
  if(useClerk)headers.Authorization='Bearer '+await clerkPortal.token()
  const res=await fetch('/api/'+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined})
  if(res.status===204)return {}
  const data=await res.json().catch(()=>({}))
  if(!res.ok){
    if(res.status===401&&!path.startsWith('auth/')){
      settings=null
      $('#studio').hidden=$('#exit').hidden=true
      if(useClerk)clerkPortal.expired()
      else if(remote)location.replace(location.pathname)
      else auth.hidden=false
    }
    throw Object.assign(Error(data.error||'Request failed. Please try again.'),{status:res.status})
  }
  return data
}
function login(useKey=false){
  auth.hidden=false
  $('#shop-login').hidden=provider||!!invite||useKey
  $('#otp').hidden=!provider
  $('#legacy').hidden=!useKey
  $('#changeover').hidden=provider||!!invite
  $('#changeover').textContent=useKey?'Back to sign in':'Use my existing owner key'
  $('#changeover').onclick=()=>login(!useKey)
  $('#auth h2').textContent=provider?'Provider sign in':invite||useKey?'Set your password':'Welcome back'
  $('#auth-help').textContent=invite||useKey?'Choose at least 12 characters. Save your café link ID after signing in.':provider?'Use your password and the code from your authenticator.':'Use the ID at the end of your café link.'
  $('#submit-login').textContent=invite||useKey?'Create password':'Sign in'
  auth.elements.password.autocomplete=invite||useKey?'new-password':'current-password'
  for(const el of auth.querySelectorAll('input'))el.required=!(el.parentElement.hidden)
  auth.onsubmit=async e=>{
    e.preventDefault()
    const d=Object.fromEntries(new FormData(auth))
    $('#submit-login').disabled=true
    try{
      await api('auth/'+role,{password:d.password,...(provider?{code:d.code}:invite?{invite}:useKey?{key:d.key}:{id:d.id.trim()})})
      auth.reset()
      await load()
      if(!provider)openShop(settings.shops[0])
    }catch(e){say(e.message)}finally{$('#submit-login').disabled=false}
  }
}
function read(){
  const d=Object.fromEntries(new FormData(editor))
  for(const name of ['goal','cooldown_minutes','lat','lng'])d[name]=d[name]===''?null:Number(d[name])
  return {...d,...(provider?{profile:values('profile')}:{}),design:values('design'),rules:values('rules'),
    artwork:$('#remove-art').checked?'':artwork,revision:current?.revision,draft:draftId,staff_style:$('#staff-style').checked,original:current?.id||null,logo:$('#remove').checked?'':logo}
}
function preview(){
  const d=read()
  $('#permalink').textContent= (settings.origin||location.origin)+'/s/'+(d.id||'your-business')
  $('#simulate').max=Math.min(12,Math.max(3,d.goal||8))
  $('#fineprint').textContent=[d.reward_text,d.design.conditions].filter(Boolean).join(' · ')
  const custom=!!(d.logo||(current?.has_logo&&d.logo===null))
  draw(mount,{...d,has_art:d.artwork===null&&current?.has_art,slug:current?.id,has_logo:custom&&!d.logo,revision:current?.revision,
    goal:Math.min(12,Math.max(3,Math.round(d.goal||8))),name:d.name||'Your brand',reward_text:d.reward_text||'Your reward',
    seed:'preview',card_number:1,stamps:Number($("#simulate").value)},!!mount.querySelector('.flipped'))
  if(d.logo){
    const img=mount.querySelector('img')
    img.src=d.logo
    img.classList.add('custom')
  }
}
$('#flip-preview').onclick=()=>mount.firstElementChild?.click()
mount.addEventListener('click',()=>$('#flip-preview').textContent=mount.querySelector('.flipped')?'Show front':'Show stamps')
$('#simulate').oninput=()=>{preview();if(!mount.querySelector('.flipped'))mount.firstElementChild.click()}
function edit(s,seed){
  editor.reset()
  restored=null
  logo=seed?.logo||null
  artwork=seed?.artwork||null
  current=s||null
  customId=!!(s||seed?.id)
  changed=false
  mount.replaceChildren()
  $('#simulate').value=3
  $('#flip-preview').textContent='Show stamps'
  const initial=s||{goal:8,cooldown_minutes:settings.cooldown,reward_text:'Free coffee',...seed}
  for(const k of ['profile','design','rules'])fill(k,initial[k])
  $('#tools').hidden=!provider
  $('#history').replaceChildren()
  $('#visit').hidden=!s
  for(const [k,v] of Object.entries(initial))if(fields.namedItem(k))fields.namedItem(k).value=v??''
  fields.namedItem('pin').required=!s
  fields.namedItem('pin').placeholder=s?'Leave blank to keep current PIN':''
  fields.namedItem('id').readOnly=!!s
  $('#staff-style').checked=!!initial.staff_style
  $('#starters').hidden=!!s
  $('#counter').hidden=!s
  $('#access').hidden=!settings.operator
  $('#wallet-sync').hidden=!settings.wallet&&!settings.apple
  $('#copy-owner').hidden=$('#owner-result').hidden=true
  $('#copy-owner').onclick=null
  $('#owner-result').textContent=''
  if(s){
    const path='/s/'+s.id
    $('#visit').href=path+'?manual=1'
    $('#join-image').src='/join/'+s.id+'.png'
    $('#save-qr').href='/join/'+s.id+'.png?download=1'
    const staffPath='/staff/'+s.id+'/scan'
    $('#staff-link').href=staffPath
    $('#staff-download').href=$('#staff-setup').src='/staff-setup/'+s.id+'.png'
    $('#staff-url').textContent=(settings.origin||location.origin)+staffPath
    $('#public-url').textContent=(settings.origin||location.origin)+path
    $('#issue').textContent=s.registered?'Reset owner access':'Issue new invite'
  }else $('#visit').removeAttribute('href')
  preview()
}
const when=t=>new Date(Number.isFinite(Number(t))?Number(t):/^\d{4}-\d\d-\d\d /.test(t)?t.replace(' ','T')+'Z':t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})
function metrics(items){
  $('#metrics').innerHTML=items.map(([k,v])=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div>').join('')
}
function list(){
  const search=$('#filters input').value.toLowerCase(),status=$('#filters select').value
  const rows=settings.shops.filter(s=>(!status||status===s.status)&&[s.name,s.id,s.profile.category,s.profile.owner,s.profile.phone,s.profile.email].join(' ').toLowerCase().includes(search))
  $('#shops').innerHTML=rows.map(businessRow).join('')||'<p class="empty">No matching businesses. Add a business or clear your filters.</p>'
  document.querySelectorAll('#shops button').forEach((b,i)=>b.onclick=()=>openShop(rows[i]))
}
async function load(){
  settings=await api('admin')
  auth.hidden=true
  $('#exit').hidden=$('#studio').hidden=false
  $('#dash').hidden=!provider
  $('#sync').textContent=[settings.wallet?'Google Wallet active':'Web cards active',settings.apple?'Apple Wallet active':''].join(' ')
  $('#log').innerHTML=settings.log.map(e=>`<div class="event"><strong>${esc(e.shop_id)}</strong><span>${esc(e.action)} ${esc(e.reason||'')}</span><time>${new Date(e.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</time></div>`).join('')||'No activity yet.'
  if(provider){
    const {overview:o,shops}=settings
    const count=f=>shops.filter(f).length
    const sum=k=>shops.reduce((a,s)=>a+Number(s[k]),0).toLocaleString('en-IN')
    metrics([['Businesses',shops.length],['Live programs',count(s=>!s.blocked)],['Cards issued',sum('cards')],['Rewards redeemed',sum('rewards')],['Renewals due',count(s=>s.due)],['Collected this month','₹'+o.income.toLocaleString('en-IN')]])
    $('#sync').textContent+=' · '+o.failed+' sync failures · '+count(s=>s.status==='trial'&&s.due)+' trials ending soon'
    library()
    const buttons=Array.from($('#sections').querySelectorAll('button'))
    portfolio(Math.max(0,buttons.findIndex(b=>b.getAttribute('aria-pressed')==='true')),settings,openShop,when)
    $('#audit div').innerHTML=o.history.map(a=>'<p>'+when(a.at)+' · '+esc(a.shop_id||a.actor)+' · '+esc(a.event)+'</p>').join('')
    list()
  }
}
$('#filters').oninput=list
$('#exit').onclick=async()=>{
  try{
    if(useClerk)return await clerkPortal.signOut()
    await api('signout',{})
    location.replace(location.pathname)
  }catch(e){say(e.message)}
}
$('#refresh').onclick=()=>refresh().catch(e=>say(e.message))
$('#add').onclick=()=>openShop(null)
$('#back-list').onclick=()=>{
  if(changed&&!confirm('Leave without saving these changes?'))return
  epoch++
  $('#workspace').hidden=true
  $('#dash').hidden=$('#activity').hidden=false
  current=null
  $('#owner-result').textContent=''
  $('#copy-owner').onclick=null
  $('#editor').reset()
  changed=false
  load().catch(e=>say(e.message))
  scrollTo(0,0)
}
editor.oninput=e=>{
  changed=true
  const target=e.target
  if(target.name==='id')customId=!!target.value
  if(!current&&!customId&&target.name==='name')fields.namedItem('id').value=slug(target.value,settings.shops)
  if(target.type==='color'&&surface().value==='classic')surface().value='gradient'
  if(target.name==='theme')surface().value='classic'
  preview()
}
shine(mount)
for(const id of ['logo','art'])$('#'+id).onchange=async e=>{
  const file=e.target.files[0],start=epoch
  const limit=id==='logo'?1048576:409600
  if(!file)return
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)){e.target.value='';return say('Choose a PNG, JPEG or WebP image.')}
  if(file.size>limit){e.target.value='';return say(id==='logo'?'Choose a logo under 1 MB.':'Choose a photo under 400 KB.')}
  loadingMedia++
  try{
    const reader=new FileReader()
    const url=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file)})
    const img=new Image()
    img.src=url
    await img.decode()
    if(start!==epoch||file!==e.target.files[0])return
    if(!/^data:image\/(jpeg|webp|png);base64,/.test(url)||img.width*img.height>16000000)throw Error()
    if(id==='logo'){logo=url;$('#remove').checked=false}
    else{artwork=url;$('#remove-art').checked=false}
    preview()
  }catch{e.target.value='';say('Use a valid PNG, JPEG or WebP up to 16 megapixels.')}
  finally{loadingMedia--}
}
editor.onsubmit=async e=>{
  e.preventDefault()
  if(loadingMedia)return say('Wait for the image preview.')
  if(!validate())return
  if(!current&&step<5)return wizard(step+1)
  const data=read()
  if(restored){
    data.restore=restored.id
    if(data.logo===restored.logo)data.logo=null
    if(data.artwork===restored.artwork)data.artwork=null
  }
  if(current&&tab!==3)data.pin=''
  if(!current)data.terms=terms($('#wizard-plan'))
  $('#save').disabled=true
  try{
    const result=await api('admin',data)
    if(result.sync)api('admin/sync',{id:data.id}).catch(()=>{})
    changed=false
    if(result.link)tab=4
    await refresh(data.id)
    if(result.link)showInvite(result.link)
    say(result.link?'Published. Copy the owner invitation now.':'Changes saved')
  }catch(err){say(err.message)}finally{$('#save').disabled=false}
}

for(const b of document.querySelectorAll('[data-template]'))b.onclick=()=>{
  const [theme,goal,reward,icon,background,accent,ink]=presets[b.dataset.template]
  fields.namedItem('theme').value=theme
  fields.namedItem('goal').value=goal
  fields.namedItem('reward_text').value=reward
  fill('design',{icon,background,accent,ink,surface:background?'gradient':'classic'})
  changed=true
  preview()
}
$('#copy-url').onclick=async()=>{
  try{await navigator.clipboard.writeText($('#public-url').textContent);say('Shop link copied')}
  catch{window.prompt('Copy shop link',$('#public-url').textContent)}
}
function showInvite(link){
  $('#owner-result').textContent='Private invitation · expires in 24 hours · copy now\n'+link
  $('#copy-owner').hidden=$('#owner-result').hidden=false
  $('#copy-owner').onclick=async()=>{
    try{await navigator.clipboard.writeText(link);say('Invitation copied. Share only with the owner.')}
    catch{window.prompt('Copy private invitation',link)}
  }
  $('#owner-result').scrollIntoView({block:'center'})
}
$('#issue').onclick=async()=>{
  if(!current||!provider||!confirm('This ends current owner sessions and replaces any existing invite or password. Continue?'))return
  try{showInvite((await api('hq/'+current.id,{action:'invite'})).link)}catch(e){say(e.message)}
}
$('#wallet-sync').onclick=async()=>{
  try{await api('admin/sync',{id:current.id});say('Wallet sync requested')}catch(e){say(e.message)}
}
$('#copy-staff').onclick=async()=>{
  const link=$('#staff-url').textContent
  try{await navigator.clipboard.writeText(link);say('Staff link copied')}
  catch{window.prompt('Copy staff link',link)}
}

function planForm(s){
  return '<label>Billing cycle<select data-plan="cycle"><option value="monthly">Monthly</option><option value="yearly" '+(s.cycle==='yearly'?'selected':'')+'>Yearly</option></select></label>'+[['plan','Plan','text'],['monthly','Fee per cycle (₹)','number'],['setup','Setup fee (₹)','number'],['trial_end','Trial through','date'],['paid_until','Paid through','date'],['grace','Grace days','number']].map(([k,title,t])=>
    `<label>${title}<input data-plan="${k}" value="${esc(s[k]??'')}" type="${t}" ${k==='paid_until'?'':'required'} ${t==='number'?'min="0"':''}></label>`).join('')
}
function terms(root){
  return Object.fromEntries(Array.from(root.querySelectorAll('[data-plan]'),i=>[i.dataset.plan,i.type==='number'?Number(i.value):i.value||null]))
}
const steps=['Business','Card design','Rewards','Access','Subscription','Review']
function group(el){
  if(el.id==='wizard-plan')return 4
  if(el.id==='company'||el.id==='permalink')return 0
  if(el.id==='program')return 2
  if(el.id==='review')return 5
  const name=el.querySelector('input,select')?.name
  if(['id','name','address','lat','lng'].includes(name))return 0
  if(name==='pin'||el.classList.contains('grant'))return 3
  if(['goal','reward_text','cooldown_minutes','entry_mode'].includes(name))return 2
  return 1
}
function validate(){
  const d=read()
  if(d.profile&&[d.profile.website,d.profile.instagram,d.profile.maps].some(v=>v&&!/^https?:\/\//i.test(v))){say('Use links beginning with https:// or http://.');return false}
  if(!current&&step===4){
    const p=terms($('#wizard-plan'))
    if(!p.plan?.trim()||p.plan.trim().length>48||p.grace>90||p.monthly>10000000||p.setup>10000000){say('Check the plan name, fees and grace period (0 to 90 days).');return false}
  }
  if(!current&&settings.shops.some(s=>s.id===d.id)){say('That link is taken. Choose another link ID.');return false}
  if((d.lat===null)!==(d.lng===null)){say('Enter both coordinates or leave both empty.');return false}
  if(d.profile&&(d.profile.branches.length>100||d.profile.branches.some(x=>x.length>100))){say('Use up to 100 branches, each under 101 characters.');return false}
  if((current||step===2||step===5)&&d.rules.welcome>=d.goal){say('Welcome stamps must be lower than the goal.');return false}
  if(!d.name.trim()||!d.reward_text.trim()){say('Enter a name and reward.');return false}
  return true
}
function wizard(n){
  step=n
  $('#steps').hidden=!!current
  $('#steps').innerHTML=steps.map((s,i)=>'<span class="'+(i===n?'here':i<n?'done':'')+'">'+(i+1)+' · '+s+'</span>').join('')
  $('#editor h2').textContent=current?'Card details':steps[n]
  for(const el of editor.querySelectorAll(':scope > label,:scope > fieldset,#wizard-plan,#review,#permalink')){
    el.hidden=current?['starters','wizard-plan','review'].includes(el.id):group(el)!==n
    for(const input of el.querySelectorAll('input,select'))input.required=
      !el.hidden&&(['name','id','reward_text','goal','cooldown_minutes'].includes(input.name)||
      input.name==='pin'&&!current||!!input.dataset.plan&&input.dataset.plan!=='paid_until')
  }
  $('#draft').hidden=!!current
  $('#previous').hidden=!!current||n===0
  $('#save').textContent=current?'Save changes':n===5?'Publish business':'Continue →'
  if(!current){
    $('#visit').hidden=true
    if(n===5)$('#review').innerHTML=review(read(),terms($('#wizard-plan')))
    if(n===2&&!mount.querySelector('.flipped')||n===1&&mount.querySelector('.flipped'))mount.firstElementChild.click()
    $('#steps').scrollIntoView({block:'start'})
  }
}
$('#previous').onclick=()=>wizard(step-1)
async function refresh(id=current?.id){
  const openTab=tab
  await load()
  if(id)await openShop(settings.shops.find(s=>s.id===id),undefined,undefined,openTab)
}
function library(){
  const items=settings.overview.library
  $('#library').hidden=!items.length
  $('#library').innerHTML=items.map(i=>`<div><button data-use="${i.id}">${i.kind==='draft'?'Resume':'Use template'} · ${esc(i.name)}</button><button data-remove="${i.id}" aria-label="Delete ${esc(i.name)}">×</button></div>`).join('')
  $('#my-templates').innerHTML=items.filter(i=>i.kind==='template').map(i=>`<button type="button" data-apply="${i.id}">${esc(i.name)}</button>`).join('')
}
$('#library').onclick=async e=>{
  const {use,remove}=e.target.dataset
  try{
    if(use){
      const {payload,kind}=await api('studio/'+use)
      openShop(null,payload,kind==='draft'?use:undefined)
    }else if(remove&&confirm('Delete this saved item?')){
      await api('studio/'+remove+'/remove',{})
      await load()
    }
  }catch(e){say(e.message)}
}
function designSource(d){
  const {theme,design,goal,reward_text,cooldown_minutes,artwork}=d
  return {theme,design,goal,reward_text,cooldown_minutes,artwork}
}
async function saveItem(kind){
  if(loadingMedia)return say('Wait for the image preview.')
  const d=read(),draft=kind==='draft'
  if(!draft&&(!d.reward_text.trim()||!d.goal))return say("Enter a reward and stamp goal first.")
  const name=draft?d.name.trim():prompt('Template name',d.name)?.trim()
  if(!name)return say('A name is required.')
  const payload=draft?{...d,terms:terms($('#wizard-plan'))}:designSource(d)
  for(const key of ['original','pin','draft','revision'])delete payload[key]
  if(draft&&!payload.id)delete payload.id
  if(draft&&!payload.reward_text.trim())delete payload.reward_text
  const btn=$(draft?'#draft':'#save-template')
  btn.disabled=true
  try{
    if(!draft&&current?.has_art&&payload.artwork==null)payload.artwork=await existingArt(current)
    const result=await api('studio',{kind,name,payload,id:draft?draftId:undefined})
    if(draft){draftId=result.id;changed=false}
    else{settings.overview.library.unshift({id:result.id,kind,name});library()}
    say(draft?'Draft saved in HQ. Set the PIN again when you resume.':'Template saved without company details or logo.')
  }catch(e){say(e.message)}finally{btn.disabled=false}
}
async function existingArt(s){
  const response=await fetch('/img/background/'+s.id+'.webp?r='+s.revision)
  if(!response.ok)throw Error('Could not load the background.')
  const blob=await response.blob()
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result)
    reader.onerror=reject
    reader.readAsDataURL(blob)
  })
}
$('#draft').onclick=()=>saveItem('draft')
$('#save-template').onclick=()=>saveItem('template')
$('#duplicate').onclick=async()=>{
  if(changed&&!confirm('Duplicate the last saved setup and discard unsaved changes?'))return
  const s=current
  try{
    const copy=designSource(s)
    if(s.has_art)copy.artwork=await existingArt(s)
    if(s===current)openShop(null,{...copy,rules:s.rules,entry_mode:s.entry_mode,profile:{category:s.profile.category}})
  }catch(e){say(e.message)}
}
async function applyItem(e){
  const id=e.target.dataset.apply,start=epoch
  if(!id)return
  try{
    const {payload:d,kind,shop_id}=await api('studio/'+id)
    if(start!==epoch||kind==='history'&&shop_id!==current?.id)return
    if(kind==='history'){
      restored={id,logo:d.logo,artwork:d.artwork}
      logo=d.logo
      $('#remove').checked=!logo
      fields.namedItem('accent_word').value=d.accent_word||''
    }
    for(const el of editor.querySelectorAll('[data-design]'))el.value=el.tagName==='SELECT'?el.options[0].value:el.defaultValue
    fill('design',d.design)
    for(const key of ['theme','reward_text','goal','cooldown_minutes'])if(d[key]!=null)fields.namedItem(key).value=d[key]
    artwork=d.artwork||''
    $('#remove-art').checked=!artwork
    preview()
    changed=true
    say('Preview updated. Save to apply.')
  }catch(err){say(err.message)}
}
$('#history').onclick=$('#my-templates').onclick=applyItem
function billing(s){
  const el=$('#billing')
  const payments=settings.payments.filter(p=>p.shop_id===s.id)
  el.innerHTML=`<h2>Billing · ${s.status}</h2><p>${esc(s.plan)} · ₹${s.monthly}/${s.cycle==='yearly'?'year':'month'} · ₹${s.setup} setup · Paid through ${s.paid_until||'—'} · Trial through ${s.trial_end||'—'}</p>
    ${s.due?'<p>Payment due. Contact the '+(provider?'owner':'provider')+' to renew.</p>':''}
    ${provider?`<div class="links"><button data-mode="">Use dates</button><button data-mode="paused">Pause</button><button data-mode="archived">Archive</button></div>
    <div class="billing-grid"><form id="subscription"><h3>Plan settings</h3>${planForm({...s,trial_end:s.trial_end||settings.day})}<button class="primary">Save plan</button></form>
    <form id="payment"><h3>Record a payment</h3><label>Amount in rupees<input required name="amount" type="number" min="1" value="${s.monthly}"></label>
    <label>Method<select name="method"><option>UPI</option><option>Cash</option></select></label>
    <label>Paid through<input required type="date" name="paid_until"></label>
    <label>Reference note<input name="note" maxlength="80" placeholder="Receipt number only"></label>
    <small>Keep bank and card details out of this field.</small><button class="primary">Record payment</button></form></div>`:''}
    <h3>Payment history</h3>${payments.map(p=>'<p>'+when(p.at)+' · ₹'+p.amount+' · '+esc(p.method)+' · '+esc(p.note)+' · through '+p.paid_until+'</p>').join('')||'No payments recorded.'}`
  if(!provider)return
  const receipt=crypto.randomUUID()
  async function change(d){
    try{await api('hq/'+s.id,d);await refresh(s.id);say('Updated')}catch(e){say(e.message)}
  }
  for(const btn of el.querySelectorAll('[data-mode]'))btn.onclick=()=>change({action:'status',manual:btn.dataset.mode||null})
  $('#payment').onsubmit=e=>{
    e.preventDefault()
    const data=Object.fromEntries(new FormData(e.target))
    change({...data,amount:Number(data.amount),action:'payment',receipt})
  }
  $('#subscription').onsubmit=e=>{e.preventDefault();change({action:'plan',terms:terms(e.target)})}
}
async function openShop(s,seed,id,active=0){
  const start=++epoch
  draftId=id||undefined
  tab=active
  $('#workspace').hidden=false
  $('#dash').hidden=true
  $('#activity').hidden=true
  $('#back-list').hidden=!provider
  $('#duplicate').hidden=!s||!provider
  $('#selected').textContent=s?s.name:id?'Resume draft':'Add business'
  $('#wizard-plan').innerHTML=s?'':planForm(seed?.terms||settings.overview.initial)
  for(const k of ['tabs','home-panel','billing','cashiers','poster','customers'])$('#'+k).hidden=true
  $('#design').hidden=!!s
  editor.hidden=$('aside').hidden=false
  edit(s,seed)
  wizard(0)
  if(s){
    try{
      const details=provider?await api('hq/'+s.id+'/insights'):settings.owner
      if(start!==epoch)return
      billing(s)
      $('#poster').replaceChildren()
      $('#tabs').hidden=false
      ownerView(s,details)
    }catch(e){say(e.message)}
  }
  scrollTo(0,0)
}
async function start(){
  if(useClerk){
    try{
      const {portal}=await import('./clerk.js')
      clerkPortal=portal({provider,invite,api,load:async()=>{
        await load()
        if(!provider)openShop(settings.shops[0])
      }})
      await clerkPortal.start()
    }catch{
      auth.hidden=false
      auth.textContent='Sign-in is unavailable. Check your connection and reload this page.'
    }
    return
  }
  if(remote){
    if(invite&&!provider)return location.replace('/admin?link=1#invite='+encodeURIComponent(invite))
    try{await load();if(!provider)openShop(settings.shops[0])}catch(e){say(e.message)}
    return
  }
  login()
  if(invite)return
  try{await load();if(!provider)openShop(settings.shops[0])}catch(e){login();if(e.message!=='Sign in to continue.')say(e.message)}
}
start()

function ownerView(s,details){
  const {team,reports,events,log=settings.log}=details
  if(provider){
    $('#customers').innerHTML=customers(details.cards,when)
    $('#history').innerHTML=details.history.length?'<small>Preview an earlier design</small>'+details.history.map(h=>`<button type="button" data-apply="${h.id}">${esc(h.name)} · ${when(h.at)}</button>`).join(''):''
  }
  const tabs=['Home','Card design','Reward rules','Staff','Counter setup','Billing']
  if(provider)tabs.push('Profile','Customers')
  const order=provider?[0,6,1,2,7,3,4,5]:[0,1,2,3,4,5]
  $('#tabs').innerHTML=order.map(i=>'<button data-tab="'+i+'">'+tabs[i]+'</button>').join('')
  $('#home-panel').innerHTML=`<div class="row"><h2>Visits & rewards</h2><button id="export">Export CSV ↓</button></div>
    <div class="billing-grid">${reports.map(r=>`<article><h3>Last ${r.days} days</h3>
    <dl><dt>Stamps</dt><dd>${r.stamps}</dd><dt>New cards</dt><dd>${r.joined}</dd><dt>Repeat cards</dt><dd>${r.repeat_cards}</dd><dt>Redemptions</dt><dd>${r.rewards}</dd></dl></article>`).join('')}</div><small>Repeat cards received at least two valid stamps during the period. Dates use India time.</small>`
  $('#export').onclick=()=>{
    const text=csv([['Café','Days','Stamps','New cards','Repeat cards','Rewards'],...reports.map(r=>[s.name,r.days,r.stamps,r.joined,r.repeat_cards,r.rewards]),[],['Date (IST)','Action','Cashier','Details'],...log.map(e=>[new Date(e.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}),e.action,e.cashier,e.reason])])
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}))
    a.download=s.id+'-'+settings.day+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
  }
  const names={stamp:'Stamp added',refused:'Scan refused',redeem:'Reward redeemed',undo:'Stamp reversed'}
  $('#log').innerHTML=[...events.map(e=>({t:Number(e.at),text:e.event})),...log.map(e=>({t:Date.parse(e.at),text:[names[e.action],e.undone?'Reversed':'',e.cashier,e.reason].filter(Boolean).join(' · ')}))].sort((a,b)=>b.t-a.t).map(e=>'<div class="event"><strong>'+esc(e.text)+'</strong>'+when(e.t)+'</div>').join('')||'No recent activity.'
  $('#cashiers').innerHTML=`<h2>Cashiers</h2><form id="add-person">${s.profile?.branches?.length?'<label>Branch<select name="branch"><option value="">All branches</option>'+s.profile.branches.map(b=>'<option>'+esc(b)+'</option>').join('')+'</select></label>':''}<label>Name<input required name="name" maxlength="40"></label><label>6-digit PIN<input type="password" inputmode="numeric" name="pin" required pattern="[0-9]{6}" maxlength="6" autocomplete="new-password"></label><button class="primary">Add cashier</button></form>
    ${team.map(p=>`<div class="shop"><strong>${esc(p.name)}<small>${esc(p.branch||'All branches')}${p.stamps==null?'':' · '+p.stamps+' stamps'}</small></strong>${p.enabled?'<button data-disable="'+p.id+'">Disable</button>':'Disabled'}</div>`).join('')}
    <p>Each cashier enters their own PIN on the same scanner. Disable the shared counter PIN after testing individual access.</p><button id="revoke-staff">Sign out all staff devices</button> <button id="shared">${s.shared_enabled?'Disable':'Enable'} shared PIN</button>`
  const change=async d=>{try{await api('admin/team',provider?{...d,shop:s.id}:d);await refresh();say('Cashier access updated')}catch(e){say(e.message)}}
  $('#add-person').onsubmit=e=>{e.preventDefault();change({action:'add',...Object.fromEntries(new FormData(e.target))})}
  for(const b of document.querySelectorAll('[data-disable]'))b.onclick=()=>change({action:'disable',id:b.dataset.disable})
  $('#revoke-staff').onclick=()=>{if(confirm('Sign out all staff devices for this café?'))change({action:'revoke'})}
  $('#shared').onclick=()=>change({action:'shared',enabled:!s.shared_enabled})
  function select(i){
    if(changed&&tab!==i){
      if(!confirm('Discard unsaved changes on this tab?'))return
      edit(s)
      wizard(0)
      if(provider)$('#history').innerHTML=details.history.map(h=>'<button type="button" data-apply="'+h.id+'">'+esc(h.name)+'</button>').join('')
    }
    tab=i
    $('#customers').hidden=i!==7
    $('#permalink').hidden=i!==6
    for(const [n,b] of $('#tabs').querySelectorAll('button').entries())b.setAttribute('aria-pressed',String(i===order[n]))
    $('#home-panel').hidden=$('#activity').hidden=i!==0
    $('#billing').hidden=i!==5
    $('#poster').hidden=i!==4
    if(i===4&&!$('#poster').firstChild)visualQR($('#poster'),s)
    $('#cashiers').hidden=i!==3
    $('#design').hidden=[0,5,7].includes(i)
    editor.hidden=i===4
    $('#counter').hidden=i!==4
    $('aside').hidden=i===3||i===6
    if(i===2&&!mount.querySelector('.flipped')||i===1&&mount.querySelector('.flipped'))mount.firstElementChild.click()
    $('#editor h2').textContent=tabs[i]
    for(const el of editor.querySelectorAll(':scope > label,:scope > fieldset')){
      const section=group(el)
      el.hidden=el.id==='starters'||el.id==='company'&&!provider||(section===0?(provider?i!==6:i!==1):i!==section)
    }
  }
  for(const [i,b] of $('#tabs').querySelectorAll('button').entries())b.onclick=()=>select(order[i])
  select(tab)
}
