// The billing engine adds installation to one paid month on the first invoice.
const monthly=250,first=499,firstNfc=599
export const offer={name:'Café',monthly,first,firstNfc,setup:first-monthly,setupNfc:firstNfc-monthly,trial:14,grace:5}
// Public sales contacts only. Never infer a contact from a login or issuer account.
export function publicContacts(env=process.env){
  const phone=(env.WHATSAPP_NUMBER||'').trim().replace(/^\+/,'')
  const email=(env.BUSINESS_EMAIL||'').trim()
  const validEmail=email.length<=254&&/^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i.test(email)
  return {phone:/^[1-9]\d{7,14}$/.test(phone)?phone:'',email:validEmail?email:''}
}
