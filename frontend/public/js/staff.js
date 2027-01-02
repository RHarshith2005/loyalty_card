import './install.js'
import {staffMotion} from './motion.js'
const $=s=>document.querySelector(s)
const overlay=$('#overlay'),shopId=document.body.dataset.shop
const unlock=()=>location.replace('/staff/'+shopId+'/pin')
let lastSeen=0
let scanner,session,last='',time=0,busy=false
async function post(path,body={},key=crypto.randomUUID()) {
  const headers={'Content-Type':'application/json','X-CSRF':session.csrf,'Idempotency-Key':key}
  const response=await fetch('/api/'+path,{method:'POST',headers,body:JSON.stringify(body)})
  if(path==='logout'&&!response.ok)throw Error('Sign-out failed')
  if(response.status===401){unlock();throw Error('Session ended')}
  const result=await response.json()
  if(result.sync)fetch('/api/staff/sync',{method:'POST',headers,body:'{}',keepalive:true}).catch(()=>{})
  return result
}
$('#logout').onclick=async()=>{
  busy=true
  try{await post('logout');unlock()}
  catch{busy=false;$('#status').textContent='Connect to sign out and try again.'}
}
function total(){$('#today').textContent=session.total+' stamps today'}
function reset(){
  delete $('#status').dataset.error
  overlay.hidden=true
  busy=false
  $('#status').textContent='Point the camera at a card'
}
async function scan(token){
  const now=Date.now()
  const repeated=token===last&&(now-time<3000||now-lastSeen<900)
  if(token===last)lastSeen=now
  if(!navigator.onLine||document.hidden||document.querySelector('dialog[open]')||busy||repeated)return
  lastSeen=now
  last=token
  time=Date.now()
  busy=true
  $('#status').textContent='Adding stamp…'
  try{
    const body={token:token.slice(0,201)}
    const key=crypto.randomUUID()
    let r=await post('stamp',body,key)
    if(r.minimum){
      const amount=prompt('Enter purchase in ₹ (minimum ₹'+r.minimum+')')
      if(amount===null)return reset()
      r=await post('stamp',{...body,amount:Number(amount)||0},key)
    }
    if(r.error&&!r.ready){
      sound('error')
      $('#status').dataset.error='yes'
      $('#status').textContent=r.error
      setTimeout(reset,2100)
      return
    }
    if(!r.error){session.total++;total()}
    sound(r.ready?'reward':'ok')
    if(r.undo)allowUndo(r.undo)
    $('#undo-full').hidden=!(r.ready&&r.undo)
    show(r,token)
  }catch{$('#status').textContent='Connection lost. Check the card before retrying.';setTimeout(reset,3500)}
}
function show(r,token){
  $('#status').textContent=r.ready?'Reward ready':'Stamp saved'
  overlay.style.background=r.ready?'#ffd16e':'#174d3a'
  overlay.style.color=r.ready?'#4a2700':'white'
  $('#result').textContent=r.ready?'Reward ready':r.stamps+' of '+r.goal
  $('#detail').textContent=[r.error,r.reward].filter(Boolean).join(' · ')
  $('#redeem').hidden=$('#cancel').hidden=!r.ready
  overlay.hidden=false
  staffMotion(overlay)
  if(!r.ready){setTimeout(reset,1600);return}
  $('#cancel').onclick=reset
  const redemption=crypto.randomUUID()
  $('#redeem').onclick=async()=>{
    $('#redeem').disabled=$('#cancel').disabled=true
    try{
      const result=await post('redeem',{token},redemption)
      if(result.error)$('#detail').textContent=result.error
      else{
        allowUndo(null)
        sound('ok')
        $('#result').textContent='Redeemed'
        $('#detail').textContent=result.complete?'Program complete':result.chooseNext?'Ask the customer to pick their next reward on the web card.':'A fresh card is ready'
        $('#redeem').hidden=$('#cancel').hidden=true
        time=Date.now()
        setTimeout(reset,1600)
      }
    }catch{$('#detail').textContent='Check the card before retrying.'}
    finally{$('#redeem').disabled=$('#cancel').disabled=false}
  }
}
async function camera(){
  $('#retry').hidden=true
  try{
    scanner??=new Html5Qrcode('camera',{formatsToSupport:[Html5QrcodeSupportedFormats.QR_CODE],verbose:false})
    await scanner.start({facingMode:'environment'},{fps:10},scan)
    reset()
    const track=$('#camera video')?.srcObject?.getVideoTracks()[0]
    if(track?.getCapabilities?.().torch){
      $('#torch').hidden=false
      $('#torch').onclick=async()=>{
        try{const torch=!track.getSettings().torch;await track.applyConstraints({advanced:[{torch}]});$('#torch').textContent=torch?'Torch off':'Torch on'}catch{$('#torch').hidden=true}
      }
    }
  }catch{
    $('#status').textContent='Camera unavailable. Use HTTPS and allow camera access.'
    $('#retry').hidden=false
  }
}
$('#retry').onclick=camera
let expiry
async function checkSession(){
  const state=await (await fetch('/api/staff',{cache:'no-store'})).json()
  if(state.id!==shopId){unlock();return false}
  clearTimeout(expiry)
  expiry=setTimeout(unlock,Math.max(1000,state.expiresAt-Date.now()+500))
  session=state
  return true
}
async function start(){
  if(!await checkSession())return
  $('#scan').hidden=false
  $('#name').textContent=session.name+(session.cashier?" · "+session.cashier:"")
  $('#shop-title').textContent=session.name
  $('#join').src='/join/'+session.id+'.png'
  $('#change-theme').hidden=!session.staff_style
  $('#new-theme').value=session.theme
  total()
  await camera()
}
function disconnected(){
  $('#scan').hidden=false
  $('#status').textContent='Reconnect to use the scanner.'
  $('#retry').hidden=false
  $('#retry').textContent='Reconnect'
  $('#retry').onclick=()=>location.reload()
}
start().catch(disconnected)
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()})
document.addEventListener('visibilitychange',async()=>{
  if(!navigator.onLine||document.hidden||!session)return
  try{
    if(!await checkSession())return
    total()
    const video=$('#camera video')
    if(video?.srcObject?.active===false)location.reload()
    else if(video?.paused)await video.play()
  }catch{disconnected()}
})


$('#tools').onclick=()=>{
  if(!overlay.hidden)return
  $('#shop-tools').showModal()
}
$('#close').onclick=()=>$('#shop-tools').close()
$('#change-theme').onsubmit=async event=>{
  event.preventDefault()
  const theme=$('#new-theme').value
  const button=$('#change-theme button')
  button.disabled=true
  try{
    const result=await post('staff/theme',{theme})
    if(result.ok)session.theme=theme
    $('#theme-result').textContent=result.ok?'Theme saved for '+session.name:result.error
  }catch{$('#theme-result').textContent='Could not save. Please try again.'}
  finally{button.disabled=false}
}

const network=()=>{$('#network').hidden=navigator.onLine}
network()
window.addEventListener('online',network)
window.addEventListener('offline',network)
let audio,undoTimer
function sound(kind){
  if(!audio)return
  const notes={ok:[660,880],reward:[660,880,1320],error:[240,155]}[kind]
  notes.forEach((hz,i)=>{
    const o=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime+i*.12
    o.frequency.value=hz
    gain.gain.setValueAtTime(.06,t)
    gain.gain.exponentialRampToValueAtTime(.001,t+.11)
    o.connect(gain).connect(audio.destination);o.start(t);o.stop(t+.12)
  })
}
$('#audio').onclick=async()=>{
  if(audio){await audio.close();audio=null}
  else{audio=new AudioContext();await audio.resume();sound('ok')}
  $('#audio').textContent=audio?'Sound on':'Sound off'
}
function allowUndo(undo){
  clearTimeout(undoTimer)
  const buttons=[$('#undo'),$('#undo-full')]
  for(const b of buttons){
    b.hidden=!undo
    b.onclick=async()=>{
      if(!navigator.onLine||!confirm('Remove your last stamp?'))return
      busy=true
      try{
        const r=await post('undo',{undo})
        if(r.ok){session.total=Math.max(0,session.total-1);total()}
        allowUndo(null)
        reset()
        $('#status').textContent=r.ok?'Stamp removed':r.error
        time=Date.now()
      }catch{reset();$('#status').textContent='Check the card before trying again.'}
    }
  }
  if(undo)undoTimer=setTimeout(()=>allowUndo(null),60000)
}
const modal=$('#manual-dialog')
$('#manual').onclick=()=>{if(!busy&&session&&navigator.onLine){$('#manual-form').reset();$('#code-error').textContent='';modal.showModal()}}
$('#close-code').onclick=()=>modal.close()
$('#manual-form').onsubmit=async e=>{
  e.preventDefault()
  if(!navigator.onLine)return
  const b=e.target.querySelector('button')
  b.disabled=true
  try{
    const r=await post('resolve-code',{code:e.target.querySelector('input').value})
    if(!r.token){$('#code-error').textContent=r.error;return}
    modal.close();await scan(r.token)
  }catch{$('#code-error').textContent='Reconnect and try again.'}finally{b.disabled=false}
}
