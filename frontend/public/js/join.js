// This script is only included on direct scans, never on cross-site links.
const form=document.querySelector('form')
function retry(){
  document.querySelector('.progress').hidden=true
  document.querySelector('#status').textContent='Taking longer than expected. Check your connection.'
  document.querySelector('#retry').hidden=false
}
// A fresh GET obtains a new challenge instead of replaying a previous POST.
window.addEventListener('pageshow',event=>{if(event.persisted)retry()})
setTimeout(retry,10000)
if(form.requestSubmit)form.requestSubmit()
else form.submit()
