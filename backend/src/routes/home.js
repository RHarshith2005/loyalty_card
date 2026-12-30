import {readFileSync} from 'node:fs'
import {offer,publicContacts} from '../loyalty/plans.js'
import {base,live} from '../config.js'
import {render} from '../render.js'
const html=readFileSync(new URL('../../../frontend/views/home.html',import.meta.url),'utf8')
export function home(req,res){
  const {phone,email}=publicContacts()
  const page=live?html.replace(/<a class="pill" href="\/demo\.html">[^<]+<\/a>/,''):html
  const template=page.replace('<!--EMAIL-->',email?'<a href="mailto:{{email}}">Email Phirse</a>':'')
  const text=phone?'I’d like to try Phirse at my café.':'Try Phirse for your café. '+base+'/'
  res.send(render(template,{
    ...offer,email,action:phone?'Chat on WhatsApp':email?'Email Phirse':'Share on WhatsApp',
    url:!phone&&email?'mailto:'+email:'https://wa.me/'+phone+'?text='+encodeURIComponent(text)
  }))
}
