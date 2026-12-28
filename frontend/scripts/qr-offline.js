// Portable editor for demonstrations. Only public assets and sample data are included.
import {readFileSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const read=file=>readFileSync(file,'utf8')
const art=name=>'data:image/svg+xml;base64,'+readFileSync('frontend/public/'+name+'.svg').toString('base64')
const style=read('frontend/public/css/style.css').replace(/^@import.*$/m,'')+read('frontend/public/css/visual-qr.css')
const source=['qr-encoder','qr-art','theme','visual-qr'].map(s=>read('frontend/public/js/'+s+'.js')
 .replace(/^import .*$/gm,'').replace(/^export /gm,'')).join('\n')
const scanner=read(require.resolve('html5-qrcode/third_party/zxing-js.umd.js'))
const license=read(require.resolve('html5-qrcode/LICENSE'))
const inline=(js,type)=>'<script type="'+type+'">'+js.replaceAll('</script','<\\/script')+'\n</script>'
let html=read('frontend/views/qr-preview.html')
 .replace(/<link rel="stylesheet"[\s\S]*?<\/script>/,()=>'<style>'+style+'</style>')
 .replace('<a class="brand" href="/">','<a class="brand">')
 .replace('<a href="/hq">Provider HQ ↗</a>','<strong>Offline studio</strong>')
 .replace('id="poster" data-sample>', 'id="poster" data-sample data-offline="https://example.com/">')
 .replace('</body>',()=>inline(scanner,'text/javascript')+inline(source,'module')+'\n<!-- html5-qrcode & ZXing\n'+license+'\n--></body>')
 .replace('Uses your existing customer sign-up link.','Example only. Choose Custom link for your public café address.')
 .replace('Noor Cafe · Sample program','Standalone editor')
for(const name of ['latte','bloom','citrus','phirse','grain','moon','sunrise','cherry'])html=html.replaceAll('/'+name+'.svg',art(name))
writeFileSync(process.argv[2]||'Phirse-Visual-Studio.html',html)
