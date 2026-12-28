import {base} from '../src/config.js'
// Simulate the same-origin form submission a browser makes after scanning a new card.
export async function visitCard(url,options={}){
  const page=await fetch(url,options)
  if(!new URL(url).pathname.startsWith('/s/')||!page.headers.get('set-cookie')?.startsWith('join_'))return page
  const proof=(await page.text()).match(/name="proof" value="([^"]+)"/)[1]
  const headers=new Headers(options.headers)
  headers.set('Origin',base)
  headers.set('Cookie',page.headers.get('set-cookie').split(';')[0])
  return fetch(url,{...options,method:'POST',headers,body:new URLSearchParams({proof})})
}
