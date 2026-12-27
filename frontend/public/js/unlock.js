import './install.js'
const $=s=>document.querySelector(s)
const shop=document.body.dataset.shop
const select=$('#shop'),pin=$('#pin'),message=$('#error')
let busy=false
if(matchMedia('(prefers-color-scheme:dark)').matches)document.documentElement.dataset.mode='dark'
if(!shop){
  $('#login').innerHTML='<h2>Open your scanner</h2><p>Use the setup QR from your café owner or enter your café link ID.</p><input id="cafe-id" aria-label="Café link ID" required maxlength="48" pattern="[a-z0-9]+(\\x2D[a-z0-9]+)*"><button class="primary">Continue</button>'
  $('#login').onsubmit=e=>{e.preventDefault();location.assign('/staff/'+$('#cafe-id').value)}
}else{
for(const key of '123456789⌫0→'){
  const b=document.createElement('button')
  b.type=key==='→'?'submit':'button'
  b.textContent=key
  if(key==='→')b.setAttribute('aria-label','Unlock scanner')
  if(key==='⌫')b.setAttribute('aria-label','Delete last digit')
  if(b.type==='button')b.onclick=()=>{
    if(busy)return
    message.textContent=''
    if(key==='⌫')pin.value=pin.value.slice(0,-1)
    else if(pin.value.length<8)pin.value+=key
  }
  $('#pad').append(b)
}
$('#login').onsubmit=async e=>{
  e.preventDefault()
  if(busy||!(shop||select.value))return
  busy=true
  message.textContent='Checking PIN…'
  try{
    const result=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({shop:shop||select.value,pin:pin.value})})
    const data=await result.json()
    if(data.ok){location.replace(data.scanner);return}
    message.textContent=data.error
  }catch{message.textContent='Could not sign in. Check your connection.'}
  finally{pin.value='';busy=false}
}
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()})

}
