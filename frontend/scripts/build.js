import {cpSync} from 'node:fs'

// Vercel serves static files from project-root public/. Templates stay private.
cpSync(new URL('../public/',import.meta.url),new URL('../../public/',import.meta.url),{recursive:true})
console.log('Prepared frontend assets for deployment.')
