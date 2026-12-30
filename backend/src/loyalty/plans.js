export const offer={name:'Café',monthly:499,yearly:4999,setup:999,trial:14,grace:5}
// Public sales contacts only. Never infer a contact from a login or issuer account.
export function publicContacts(env=process.env){
  const phone=(env.WHATSAPP_NUMBER||'').trim().replace(/^\+/,'')
  const email=(env.BUSINESS_EMAIL||'').trim()
  const validEmail=email.length<=254&&/^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i.test(email)
  return {phone:/^[1-9]\d{7,14}$/.test(phone)?phone:'',email:validEmail?email:''}
}
