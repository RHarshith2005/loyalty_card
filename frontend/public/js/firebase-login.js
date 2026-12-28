import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'
import {initializeAuth,GoogleAuthProvider,inMemoryPersistence,browserPopupRedirectResolver,signInWithPopup,signOut} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js'

const {project,key,app}=document.body.dataset
const client=initializeApp({apiKey:key,appId:app,projectId:project,authDomain:project+'.firebaseapp.com'})
const auth=initializeAuth(client,{persistence:inMemoryPersistence,popupRedirectResolver:browserPopupRedirectResolver})
const provider=new GoogleAuthProvider()
provider.setCustomParameters({prompt:'select_account'})
const $=selector=>document.querySelector(selector)
const form=$('#auth'),hq=location.pathname==='/hq'
const invite=!hq&&new URLSearchParams(location.hash.slice(1)).get('invite')
history.replaceState({},'',location.pathname)
$('#portal').textContent=hq?'Provider HQ':'Café studio'
$('#shop-login').hidden=hq||!!invite
$('#otp').hidden=!hq
$('#auth h2').textContent=hq?'Provider sign in':invite?'Connect your café':'Welcome back'
$('#auth-help').textContent=hq?'Use your approved Google account and authenticator code.':
  invite?'Choose the Google account you will use to manage this café.':'Use the Google account linked to your café.'
for(const input of form.querySelectorAll('input')){
  input.disabled=input.parentElement.hidden
  input.required=!input.disabled
}
form.hidden=false
const status=$('#message'),button=$('#submit-login')
status.textContent=''
form.onsubmit=async event=>{
  event.preventDefault()
  const data=Object.fromEntries(new FormData(form))
  if(invite)data.invite=invite
  if(data.id)data.id=data.id.trim()
  button.disabled=true
  status.textContent='Waiting for Google…'
  try{
    const {user}=await signInWithPopup(auth,provider)
    const response=await fetch('/api/auth/'+(hq?'hq':'owner'),{method:'POST',redirect:'error',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+await user.getIdToken()},body:JSON.stringify(data)})
    if(response.ok){form.reset();location.replace(location.pathname);return}
    status.textContent=(await response.json()).error||'Sign-in failed.'
  }catch{status.textContent='Could not complete sign-in. Allow pop-ups and try again.'}
  finally{await signOut(auth).catch(()=>{});button.disabled=false}
}
