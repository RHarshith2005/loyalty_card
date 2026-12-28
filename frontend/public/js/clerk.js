// Loaded only for Clerk-enabled dashboards. Invitations remain in this tab during OAuth.
const pending='phirse.owner-invite'
const $=id=>document.getElementById(id)
function script(src,key){
  return new Promise((resolve,reject)=>{
    const el=document.createElement('script')
    el.crossOrigin='anonymous'
    if(key)el.dataset.clerkPublishableKey=key
    el.src=src
    el.onload=resolve
    el.onerror=reject
    document.head.append(el)
  })
}
export function portal({provider,invite,api,load}){
  const {clerk:key,clerkHost:host}=document.body.dataset
  const setup=provider&&document.body.hasAttribute('data-setup-provider')
  const auth=$('auth'),role=provider?'hq':'owner',url=location.origin+location.pathname
  let clerk,sessionId,opened=false,leaving=false
  const message=text=>{$('clerk-note').textContent=text}
  function expired(){
    if(opened&&!leaving)location.replace(url)
  }
  async function token(){
    const value=await clerk.session?.getToken()
    if(!value||clerk.session.id!==sessionId){
      expired()
      throw Error('Please sign in again.')
    }
    return value
  }
  async function signOut(){
    leaving=true
    sessionStorage.removeItem(pending)
    try{
      if(opened)await api('signout',{}).catch(()=>{})
      await clerk.signOut({redirectUrl:url})
    }finally{leaving=false}
  }
  async function enter(){
    await load()
    opened=true
    auth.hidden=true
  }
  async function start(){
    auth.hidden=false
    if(!provider){
      if(invite)sessionStorage.setItem(pending,JSON.stringify({code:invite,until:Date.now()+900000}))
      const saved=JSON.parse(sessionStorage.getItem(pending)||'null')
      invite=saved?.until>Date.now()?saved.code:null
      if(!invite)sessionStorage.removeItem(pending)
    }
    auth.innerHTML='<img src="/phirse.svg" alt="" width="46" height="46"><h1></h1><p id="clerk-note" role="status">Connecting to Clerk…</p><div id="clerk-controls"></div>'
    auth.querySelector('h1').textContent=provider?'Provider access':invite?'Link your café':'Welcome back'
    await script(host+'/npm/@clerk/ui@1/dist/ui.browser.js')
    await script(host+'/npm/@clerk/clerk-js@6/dist/clerk.browser.js',key)
    clerk=window.Clerk
    await clerk.load({ui:{ClerkUI:window.__internal_ClerkUICtor},afterSignOutUrl:url})
    sessionId=clerk.session?.id
    clerk.addListener(({session})=>{
      if(!leaving&&session?.id!==sessionId)location.replace(url)
    })
    const controls=$('clerk-controls')
    if(!clerk.isSignedIn){
      message(setup?'Sign in or create your provider account to see your Clerk user ID.':provider?'Use your provider account and two-step verification.':invite?
        'Sign in or create an account to accept your invitation.':'Sign in to manage your loyalty program.')
      controls.innerHTML='<button class="primary" id="clerk-in">Sign in</button>'
      $('clerk-in').onclick=()=>clerk.openSignIn({forceRedirectUrl:url,signUpForceRedirectUrl:url})
      if(!provider||setup){
        controls.insertAdjacentHTML('beforeend','<button id="clerk-up">Create an account</button>')
        $('clerk-up').onclick=()=>clerk.openSignUp({forceRedirectUrl:url,signInForceRedirectUrl:url})
      }
      return
    }
    const account=document.createElement('div')
    $('exit').before(account)
    clerk.mountUserButton(account)
    $('exit').hidden=false
    if(setup){
      auth.querySelector('h1').textContent='Link provider HQ'
      message('Send this Clerk user ID to the person configuring Phirse. Only the approved account can access HQ.')
      controls.innerHTML='<label>Your Clerk user ID<input readonly id="provider-id"></label><button class="primary" id="copy-id">Copy user ID</button>'
      const id=$('provider-id')
      id.value=clerk.user.id
      $('copy-id').onclick=async()=>{
        try{await navigator.clipboard.writeText(id.value);$('copy-id').textContent='Copied'}
        catch{id.select();message('Copy the selected user ID.')}
      }
      return
    }
    if(!invite){
      try{await enter();return}
      catch(error){if(error.status!==401){message(error.message);return}}
    }
    controls.innerHTML='<form><button class="primary" type="submit"></button></form>'
    const form=controls.querySelector('form'),button=form.querySelector('button')
    button.textContent=provider?'Open provider HQ':invite?'Accept invitation':'Open café'
    if(!provider&&!invite){
      form.insertAdjacentHTML('afterbegin','<label>Café link ID<input name="id" required maxlength="48" placeholder="noor-cafe" autocomplete="off"></label>')
    }
    message(provider?'Checking provider access…':invite?
      'Link this café to '+(clerk.user.primaryEmailAddress?.emailAddress||'your current account')+'?':
      'Enter the ID at the end of your café link. New owners need an invitation.')
    if(invite){
      controls.insertAdjacentHTML('beforeend','<button id="cancel-link">Cancel invitation</button>')
      $('cancel-link').onclick=()=>{sessionStorage.removeItem(pending);location.replace(url)}
    }
    form.onsubmit=async event=>{
      event.preventDefault()
      button.disabled=true
      try{
        await api('auth/'+role,provider?{}:invite?{invite}:{id:form.elements.id.value.trim()})
        if(!provider)sessionStorage.removeItem(pending)
        await enter()
      }catch(error){message(error.message)}
      finally{button.disabled=false}
    }
    if(provider)form.requestSubmit()
  }
  return {start,token,expired,signOut}
}
