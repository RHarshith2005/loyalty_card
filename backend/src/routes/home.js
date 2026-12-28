import {readFileSync} from 'node:fs'
import {offer,phone} from '../loyalty/plans.js'
import {base,live} from '../config.js'
import {render} from '../render.js'
const html=readFileSync(new URL('../../../frontend/views/home.html',import.meta.url),'utf8')
export function home(req,res){
  const contact=/^[1-9]\d{7,14}$/.test(phone)
  res.send(render(live?html.replace(/<a class="pill" href="\/demo\.html">[^<]+<\/a>/,''):html,{
    ...offer,action:contact?'Chat on WhatsApp':'Share on WhatsApp',
    url:'https://wa.me/'+(contact?phone:'')+'?text='+encodeURIComponent(contact?'I’d like to try Phirse at my café.':'Try Phirse for your café. '+base+'/')
  }))
}
