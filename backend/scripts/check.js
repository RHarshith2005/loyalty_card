import fs from 'node:fs'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

execFileSync(process.execPath,['--check','server.js'])
for(const dir of ['backend/src','frontend/public','frontend/scripts','backend/scripts','backend/tests']){
  for(const path of fs.readdirSync(dir,{recursive:true})){
    if(path.endsWith('.js'))execFileSync(process.execPath,['--check',dir+'/'+path])
  }
}
const read=p=>fs.readFileSync(p,'utf8')
const manifest=JSON.parse(read('package.json'))
assert.match(read('frontend/views/firebase.html'),/src="\/js\/firebase-login\.js(?:\?v=\d+)?"/)
assert.ok(!read('frontend/views/admin.html').includes('name="password"'))
const lock=JSON.parse(read('package-lock.json'))
assert.deepEqual(manifest.dependencies,lock.packages[''].dependencies)
assert.ok(read('backend/src/server.js').includes('export default deployment'))
assert.ok(read('server.js').includes('./backend/src/server.js'))
assert.ok(read('server.js').includes("import express from 'express'"))
for(const command of Object.values(manifest.scripts)){
  const target=command.match(/^node ((?:backend|frontend)\/\S+)/)?.[1]
  if(target)assert.ok(fs.existsSync(target),'Missing npm script '+target)
}
assert.ok(read('frontend/public/demo.html').includes('Practice only'))
for(const file of ['frontend/views/admin.html','frontend/views/landing.html','frontend/views/staff.html','frontend/views/home.html','frontend/public/wordmark.svg','frontend/public/phirse.svg','frontend/views/scanner.html','frontend/views/install.html','frontend/views/card.html','frontend/public/google-wallet.svg',require.resolve('html5-qrcode/html5-qrcode.min.js')])assert.ok(fs.statSync(file).size)
for(const item of JSON.parse(read('vercel.json')).crons)assert.ok(read('backend/src/server.js').includes(item.path))
for(const item of ['backend/.env','backend/data','node_modules'])assert.ok(read('.vercelignore').split(/\r?\n/).includes(item))
console.log('Syntax, dependency lock, static assets, deployment entry, ignore list and cron paths checked.')
