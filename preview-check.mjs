import {readFileSync} from 'node:fs'
const before=JSON.parse(readFileSync('lock-baseline.json','utf8'))
const after=JSON.parse(readFileSync('package-lock.json','utf8')).packages
for(const [k,v] of Object.entries(after)){
  if(before[k]!==v.version){
    if(!v.resolved?.startsWith('https://registry.npmjs.org/'))throw Error('Verify source')
    const data=Buffer.from(JSON.stringify([k,v])).toString('base64')
    console.log('PKGCHANGE '+data)
  }
}
for(const k in before)if(!(k in after))console.log('PKGREMOVED '+k)
