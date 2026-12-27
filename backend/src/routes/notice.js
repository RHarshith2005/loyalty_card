import {readFileSync} from 'node:fs'

const privacy=readFileSync(new URL('../../../frontend/views/privacy.html',import.meta.url),'utf8')
const terms=readFileSync(new URL('../../../frontend/views/terms.html',import.meta.url),'utf8')

export function notice(req,res){
  res.set('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'")
    .send(req.path==='/terms'?terms:privacy)
}
