// A fresh source handoff, excluding installed modules, local state and generated output.
import {existsSync,lstatSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {zipSync} from 'fflate'

const files={}
function include(path){
  if(!lstatSync(path).isFile())throw Error('Expected a regular file: '+path)
  const content=readFileSync(path)
  if(path.endsWith('.env.example')&&/^(?!PORT=|PUBLIC_URL=http:\/\/localhost:\d+$|NODE_ENV=development$|STAMP_COOLDOWN_MINUTES=|DEMO_ONLY=false$|SUPABASE_AUTH_ENABLED=false$|APPLE_WALLET_ENABLED=false$)[A-Z_]+=.+$/m.test(content.toString().replaceAll('\r','')))
    throw Error('Clear private settings from '+path+' before sharing')
  files['Phirse/'+path.replaceAll('\\','/')]=content
}
function collect(dir,types){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    const path=join(dir,entry.name)
    if(entry.name.startsWith('.')||['data','node_modules'].includes(entry.name))continue
    if(entry.isDirectory())collect(path,types)
    else if(entry.isFile()&&types.test(entry.name))include(path)
  }
}
for(const path of ['README.md','package.json','package-lock.json','.gitignore','.vercelignore',
  'Open-Phirse-HQ.cmd','server.js','vercel.json','frontend/README.md','backend/README.md',
  'backend/.env.example','backend/vercel.env.example'])include(path)
collect('frontend/views',/\.html$/)
collect('frontend/public',/\.(js|css|svg|html)$/)
collect('frontend/scripts',/\.js$/)
for(const dir of ['src','scripts','tests'])collect('backend/'+dir,/\.js$/)
collect('backend/docs',/\.md$/)
const guide='backend/docs/Phirse-Guide.pdf'
if(existsSync(guide))include(guide)
collect('backend/migrations',/\.sql$/)
const output='Phirse-Source.zip'
writeFileSync(output,zipSync(files,{level:6}))
console.log('Created '+output+' with '+Object.keys(files).length+' files.')
