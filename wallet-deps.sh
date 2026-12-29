set -e
cp package-lock.json /tmp/original.json
npm install --ignore-scripts --package-lock-only --save-exact @vercel/functions@4.0.8
node -e 'const o=require("/tmp/original.json").packages; for(const [k,v] of Object.entries(require("./package-lock.json").packages))if(JSON.stringify(o[k])!==JSON.stringify(v))console.log("DELTA",JSON.stringify([k,v]))'
