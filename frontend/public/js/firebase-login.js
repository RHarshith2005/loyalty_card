import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'
import {initializeAuth,GoogleAuthProvider,inMemoryPersistence,browserPopupRedirectResolver,signInWithPopup,signOut} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js'

const {project,key,app}=document.body.dataset
const client=initializeApp({apiKey:key,appId:app,projectId:project,authDomain:project+'.firebaseapp.com'})
const auth=initializeAuth(client,{persistence:inMemoryPersistence,popupRedirectResolver:browserPopupRedirectResolver})
const provider=new GoogleAuthProvider()
provider.setCustomParameters({prompt:'select_account'})
const $=selector=>document.querySelector(selector)
const form=$('#auth'),hq=location.pathname==='/hq'
const enroll=hq&&document.body.hasAttribute('data-enroll')
const invite=!hq&&new URLSearchParams(location.hash.slice(1)).get('invite')
history.replaceState({},'',location.pathname)
$('#portal').textContent=hq?'Provider HQ':'Café studio'
$('#shop-login').hidden=hq||!!invite
$('#otp').hidden=true
$('#auth h2').textContent=hq?'Provider sign in':invite?'Connect your café':'Welcome back'
$('#auth-help').textContent=hq?'Choose your registered Google account first. Then enter your Phirse code.':
  invite?'Choose the Google account you will use to manage this café.':'Use the Google account linked to your café.'
for(const input of form.querySelectorAll('input')){
  input.disabled=input.parentElement.hidden
  input.required=!input.disabled
}
if(enroll){
  $('#auth h2').textContent='Verify your Google account'
  $('#auth-help').textContent='Local setup only. Sign in to see your Firebase UID. No access is granted here.'
}
form.hidden=false
const status=$('#message'),button=$('#submit-login')
// Local servers running the previous template can still load this updated script.
const switchAccount=$('#switch-google')||document.createElement('button')
if(!switchAccount.isConnected){
  switchAccount.type='button'
  switchAccount.hidden=true
  switchAccount.textContent='Use another Google account'
  form.append(switchAccount)
}
const code=form.elements.code
let selected=null,expiry
function chooseAccount(message=''){
  clearTimeout(expiry)
  selected=null
  code.value=''
  code.disabled=true
  code.required=false
  $('#otp').hidden=switchAccount.hidden=true
  $('#auth-help').textContent='Choose the Google account you registered for Provider HQ.'
  button.textContent='Continue with Google'
  status.textContent=message
  signOut(auth).catch(()=>{})
}
switchAccount.onclick=()=>chooseAccount()
status.textContent=''
form.onsubmit=async event=>{
  event.preventDefault()
  if(button.disabled)return
  const data=Object.fromEntries(new FormData(form))
  if(invite)data.invite=invite
  if(data.id)data.id=data.id.trim()
  button.disabled=switchAccount.disabled=true
  status.textContent=selected?'Checking your code…':'Waiting for Google…'
  try{
    const user=selected||(await signInWithPopup(auth,provider)).user
    if(hq&&!enroll&&!selected){
      selected=user
      $('#auth-help').textContent='Selected '+user.email+'. Enter the latest six-digit Phirse code or an unused recovery code.'
      $('#otp').hidden=switchAccount.hidden=false
      code.disabled=false
      code.required=true
      button.textContent='Verify and sign in'
      status.textContent=''
      code.focus()
      expiry=setTimeout(()=>chooseAccount('Google verification expired. Sign in again.'),290000)
      return
    }
    if(selected){
      data.code=data.code.trim().replace(/^(\d{3})\s+(\d{3})$/,'$1$2')
      code.value=''
    }
    const response=await fetch('/api/auth/'+(hq?'hq':'owner'),{method:'POST',redirect:'error',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+await user.getIdToken()},body:JSON.stringify(data)})
    if(response.ok){
      clearTimeout(expiry)
      selected=null
      form.reset()
      location.replace(location.pathname)
      return
    }
    const result=await response.json()
    if(enroll&&result.uid){
      status.textContent='Your verified UID is '+result.uid+'. Set FIREBASE_HQ_UID in backend/.env.firebase.local and restart Phirse.'
      return
    }
    if(hq&&result.restart)return chooseAccount(result.error)
    if(hq&&result.error?.includes('invite'))return chooseAccount('Check your registered Google account and use a fresh Phirse code.')
    status.textContent=result.error||'Sign-in failed.'
    if(selected)code.focus()
  }catch{
    status.textContent=selected?'Could not verify the code. Check your connection and try again.':
      'Could not complete Google sign-in. Allow pop-ups and try again.'
  }finally{
    if(!selected)await signOut(auth).catch(()=>{})
    button.disabled=switchAccount.disabled=false
  }
}
