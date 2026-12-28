export const themes={
  aurora:['#1B1464','#FFFFFF','#7C5CFF','#2EE6A8','#FF7AC6','#FF9A3C'],
  rose:['#FFF0F3','#D0102F','#FFD9E2','#FFB3C6','#FF6B8A','#FFD9E2'],
  chai:['#1E120B','#FFE9C7','#C2410C','#F59E0B','#7C2D12','#C2410C'],
  mint:['#DFF7EC','#0B5D4B','#2BD9A0','#BFF5E1','#7ADBC0','#BFF5E1']
}
export const number=n=>'Nº '+String(n).padStart(2,'0')
export function angle(seed,i) {
  let h=2166136261
  for(const c of seed+':'+i) h=Math.imul(h^c.charCodeAt(0),16777619)
  return (h>>>0)%19-9
}
export function esc(t) {
  return String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
}
export function mark(letter,rotation) {
  return `<g transform="rotate(${rotation} 50 50)" filter="url(#rough)" fill="none" stroke="currentColor">
    <circle cx="50" cy="50" r="37" stroke-width="3.6"/><circle cx="50" cy="50" r="31" stroke-width="1.6"/>
    <text x="50" y="65" font-size="46" font-family="Georgia,serif" text-anchor="middle" fill="currentColor" stroke="none">${esc(letter)}</text></g>`
}
export const rough='<filter id="rough"><feTurbulence type="fractalNoise" baseFrequency=".3" numOctaves="2" result="noise"/><feDisplacementMap in="SourceGraphic" in2="noise" scale="2.6" xChannelSelector="R" yChannelSelector="G"/></filter>'

const styleOf=d=>typeof d.design==='string'?JSON.parse(d.design):d.design||{}
export function palette(d){
  const s=styleOf(d)
  if(!s.surface||s.surface==='classic')return themes[d.theme]
  const base=s.background||'#163b31',tone=s.surface==='solid'?base:s.accent||'#aa703b'
  return [base,s.ink||'#ffffff',tone,tone,base,tone]
}
export function symbol(d){
  const letter=[...d.name][0]
  return ({star:'★',heart:'♥',cup:'☕',slice:'◭',flower:'✿',drop:'♦',check:'✓',scissors:'✂'})[styleOf(d).icon]||letter
}
