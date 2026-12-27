const $=selector=>document.querySelector(selector)
const form=$('#auth'),hq=location.pathname==='/hq'
const invite=!hq&&new URLSearchParams(location.hash.slice(1)).get('invite')
history.replaceState({},'',location.pathname)
$('#portal').textContent=hq?'Provider HQ':'Café studio'
let legacy=false
function show(){
  $('#shop-login').hidden=hq||!!invite||legacy
  $('#legacy').hidden=!legacy
  $('#otp').hidden=!hq
  $('#changeover').hidden=hq||!!invite
  $('#changeover').textContent=legacy?'Back to sign in':'Use my existing owner key'
  $('#auth h2').textContent=hq?'Provider sign in':invite||legacy?'Link your café':'Welcome back'
  $('#auth-help').textContent=hq?'Use your provider account and authenticator code.':
    invite||legacy?'Sign in with your verified owner account to link this café.':
    'Enter your café link ID and verified owner account details.'
  for(const input of form.querySelectorAll('input')){
    input.disabled=input.parentElement.hidden
    input.required=!input.disabled
  }
  form.hidden=false
}
$('#changeover').onclick=()=>{legacy=!legacy;show()}
form.onsubmit=async event=>{
  event.preventDefault()
  const data=Object.fromEntries(new FormData(form))
  if(invite)data.invite=invite
  if(data.id)data.id=data.id.trim()
  $('#submit-login').disabled=true
  $('#message').textContent='Signing in…'
  try{
    const response=await fetch('/api/auth/'+(hq?'hq':'owner'),{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
    const result=await response.json()
    if(!response.ok){$('#message').textContent=result.error||'Sign-in failed.';return}
    form.reset()
    location.replace(location.pathname)
  }catch{$('#message').textContent='Could not sign in. Check your connection and try again.'}
  finally{$('#submit-login').disabled=false}
}
show()
