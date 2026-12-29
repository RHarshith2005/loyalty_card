set -eu
npm install --ignore-scripts --package-lock-only --save-exact @vercel/functions
node --input-type=module -e "import {readFileSync} from 'node:fs';let d=JSON.parse(readFileSync('package-lock.json')).packages;console.log('FUNCTIONS',d[''].dependencies['@vercel/functions']);for(const [name,v] of Object.entries(d))if(name.includes('@vercel/')||name.includes('@edge-runtime/')||name.includes('server-only'))console.log('LOCKFILE',JSON.stringify([name,v]))"
