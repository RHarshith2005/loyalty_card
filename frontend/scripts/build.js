import {cpSync} from 'node:fs'
import {execFileSync} from 'node:child_process'

// Vercel serves static files from project-root public/. Templates stay private.
cpSync(new URL('../public/',import.meta.url),new URL('../../public/',import.meta.url),{recursive:true})
// Let reviewers exercise the studio without production credentials or customer records.
if(process.env.VERCEL_ENV==='preview'){
  execFileSync(process.execPath,['frontend/scripts/qr-offline.js','public/qr-studio.html'],{
    cwd:new URL('../../',import.meta.url)
  })
}
console.log('Prepared frontend assets for deployment.')
