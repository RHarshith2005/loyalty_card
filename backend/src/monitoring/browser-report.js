// Keep the reporting surface finite. Even a forged report cannot embed arbitrary
// strings or URL fragments, or create a separate issue for every line number.
const files=new Set([
  'admin','billing','card','customer','export','firebase-login','gallery','home','install',
  'join','localize','motion','offline','qr-art','qr-encoder','staff','studio','theme',
  'unlock','visual-qr','dashboard/business-reports','dashboard/payment-receipts',
  'reviews/card-review','reviews/review-dashboard','reviews/review-link','reviews/review-poster'
].map(name=>'js/'+name+'.js'))
files.add('scanner.js')
const kinds=new Set(['TypeError','ReferenceError','SyntaxError','RangeError','Error','UnhandledRejection','ScriptLoadError'])
const position=n=>Number.isInteger(n)&&n>=0&&n<=100000
export function validReport(data){
  return !!data&&typeof data==='object'&&!Array.isArray(data)&&Object.keys(data).length===4&&
    files.has(data.file)&&kinds.has(data.kind)&&position(data.line)&&position(data.column)
}
