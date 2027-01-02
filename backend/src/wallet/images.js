import {viewsDir} from '../paths.js'
import sharp from 'sharp'
import {palette,symbol as stampSymbol,themes,angle} from '../../../frontend/public/js/theme.js'
import {digest} from '../auth/tokens.js'
export const seedFor=id=>digest('rotation:'+id).slice(0,12)
const cache=new Map()
const svg=(w,h,s)=>Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${s}</svg>`)
// SVG paths keep both Wallet renderers independent of system fonts on serverless hosts.
// Glyphs use a 20 by 30 grid. Only known shapes can enter the generated SVG.
const glyphs={
  0:'M10 0Q0 0 0 12V18Q0 30 10 30T20 18V12Q20 0 10 0Z',1:'M4 6L11 0V30M4 30H18',
  2:'M0 7C3 -5 24 -1 18 11Q16 15 0 30H20',3:'M0 0H19L8 13C26 10 23 37 0 28',
  4:'M15 30V0L0 20H20',5:'M19 0H2L1 14C25 5 26 36 0 28',
  6:'M17 0Q0 6 0 20A10 10 0 1 0 0 19',7:'M0 0H20L6 30',
  8:'M10 14A8 7 0 1 0 9.99 14A10 8 0 1 0 10 14',9:'M3 30Q20 24 20 10A10 10 0 1 0 20 11',
  A:'M0 30L10 0L20 30M4 20H16',B:'M0 0V30H10C24 30 24 15 10 15H0H10C22 15 22 0 10 0Z',
  C:'M20 4C-6 -14 -6 44 20 26',D:'M0 0V30H6C25 30 25 0 6 0Z',E:'M20 0H0V30H20M0 15H15',
  F:'M20 0H0V30M0 15H15',G:'M20 4C-6 -14 -6 44 20 26V16H12',H:'M0 0V30M20 0V30M0 15H20',
  I:'M3 0H17M10 0V30M3 30H17',J:'M18 0V21Q18 37 1 26',K:'M0 0V30M20 0L0 18M8 11L20 30',
  L:'M0 0V30H20',M:'M0 30V0L10 18L20 0V30',N:'M0 30V0L20 30V0',O:'M10 0C-4 0 -4 30 10 30S24 0 10 0Z',
  P:'M0 30V0H10C23 0 23 16 10 16H0',Q:'M10 0C-4 0 -4 30 10 30S24 0 10 0ZM13 21L21 31',
  R:'M0 30V0H10C23 0 23 16 10 16H0M10 16L20 30',S:'M19 3C0 -8 -8 12 10 15S19 39 0 27',
  T:'M0 0H20M10 0V30',U:'M0 0V20C0 34 20 34 20 20V0',V:'M0 0L10 30L20 0',
  W:'M0 0L4 30L10 13L16 30L20 0',X:'M0 0L20 30M0 30L20 0',Y:'M0 0L10 16L20 0M10 16V30',
  Z:'M0 0H20L0 30H20','/':'M3 33L17 -3'
}
function label(value,x,y,h,gap=10){
  const step=20+gap
  const paths=[...value].map((ch,i)=>`<path transform="translate(${i*step} 0)" d="${glyphs[ch]}"/>`).join('')
  return `<g transform="translate(${x} ${y}) scale(${h/30}) translate(${-(value.length*step-gap)/2} -15)" fill="none" stroke="currentColor" stroke-width="3.8" stroke-linejoin="round" stroke-linecap="round">${paths}</g>`
}
const icons={
  '☕':'M19 39H73Q72 76 46 76T19 39ZM74 42C97 37 93 64 70 63M16 78Q46 90 77 78M34 29C25 22 42 20 35 12M49 29C40 22 57 20 50 9M63 29Q59 25 66 18',
  '★':'M50 10L62 36L91 40L70 60L75 88L50 74L25 88L30 60L9 40L38 36Z',
  '♥':'M50 85Q-8 39 22 21Q39 12 50 33Q62 12 78 21Q108 39 50 85Z',
  '◭':'M13 32Q50 2 87 32L50 88ZM19 42Q50 18 81 42M40 47H41M56 57H57',
  '✿':'M50 37C21 -4 79 -4 50 37C91 8 98 59 61 48C110 71 61 99 57 61C61 106 16 87 40 60C3 95 -3 42 37 48C-2 44 16 0 50 37Z',
  '♦':'M50 9L80 50L50 91L20 50Z',
  '✓':'M13 51L39 76L86 23',
  '✂':'M34 64L80 13M66 64L20 13M39 73A13 13 0 1 1 38.99 73M87 73A13 13 0 1 1 86.99 73',
  gift:'M17 42H83V56H17ZM23 56V85H77V56M50 42V85M50 41C5 40 31 -5 50 41C95 40 69 -5 50 41'
}
function emblem(symbol,rotation=0){
  const ch=symbol.toUpperCase()
  const icon=Object.hasOwn(icons,symbol)?icons[symbol]:null
  const shape=!icon&&ch.length===1&&Object.hasOwn(glyphs,ch)?label(ch,50,50,61):
    `<path d="${icon||icons['★']}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>`
  return `<g transform="rotate(${rotation} 50 50)">${shape}</g>`
}
export async function logo(shop) {
  const [bg,ink]=palette(shop)
  const picture=shop.logo_url?sharp(Buffer.from(shop.logo_url.split(',')[1],'base64')).resize(660,660):
    sharp(svg(660,660,`<circle cx="330" cy="330" r="330" fill="${ink}"/>
      <circle cx="330" cy="330" r="296" fill="${bg}" stroke="${bg}" stroke-width="8"/>
      <circle cx="330" cy="330" r="275" fill="none" stroke="${ink}" stroke-width="5"/>
      <g transform="translate(102 102) scale(4.56)" color="${ink}">${emblem(stampSymbol(shop))}</g>`))
  return picture.composite([{input:svg(660,660,'<circle cx="330" cy="330" r="330"/>'),blend:'dest-in'}]).png().toBuffer()
}
export async function hero(shop,stamps,n,seed) {
  const {theme,goal}=shop
  const [bg,ink,...colors]=palette(shop)
  const cols=Math.ceil(goal/2)
  const gradients=colors.map((c,i)=>`<radialGradient id="g${i}"><stop stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('')
  const mesh=[[100,320],[490,-50],[780,300],[990,12]].map(([x,y],i)=>`<ellipse cx="${x}" cy="${y}" rx="530" ry="310" fill="url(#g${i})"/>`).join('')
  const waves=Array.from({length:11},(_,i)=>`<path d="M-10 ${238+i*9} Q170 ${355-i*4} 349 350M710 -10 Q950 ${i*7} 1040 ${174-i*10}"/>`).join('')
  const circles=Array.from({length:goal},(_,i)=>{
    const filled=i<stamps,last=i===goal-1
    const x=349+(i%cols+.5)*644/cols
    const y=i<cols?102:234
    const size=Math.min(1.07,5.4/cols)
    const symbol=last?'gift':stampSymbol(shop)
    return `<g transform="translate(${x} ${y}) scale(${size}) translate(-50 -50)" color="${filled?bg:ink}">
      <circle cx="50" cy="50" r="47" stroke="${ink}" stroke-width="3.6" stroke-opacity="${filled||last?1:.65}" fill="${filled?ink:bg}" fill-opacity="${filled?1:.24}"/>
      ${filled||last?`<g transform="translate(10 10) scale(.8)">${emblem(symbol,last?0:angle(seed,i))}</g>`:''}</g>`
  }).join('')
  const score=stamps+'/'+goal
  return sharp(svg(1032,336,`<defs>${gradients}</defs>
    <rect width="100%" height="100%" fill="${bg}"/><g opacity="${theme==='rose' ? 0.16 : 0.42}">${mesh}</g>
    <g fill="none" stroke="${ink}" opacity=".27" stroke-width="1.4">${waves}</g>
    <g color="${ink}">${label(score,169,136,Math.min(83,276/score.length),8)}
      ${label(stamps===goal?'REWARD':'STAMPS',169,225,31,18)}
      <path d="M329 52V284" stroke="${ink}" opacity=".55" stroke-width="2"/>${circles}</g>`)).png().toBuffer()
}
export function images(app,db,demo) {
  if(demo) app.get('/gallery',(_,res)=>res.sendFile('gallery.html',{root:viewsDir}))
  app.get(['/img/hero/:slug/:count.png','/img/logo/:slug.png'],async(req,res)=>{
    const {slug,count}=req.params
    const preset=slug.slice(5)
    const shop=demo && slug.startsWith('demo-') && Object.hasOwn(themes,preset)?
      {name:'Noor Cafe',theme:preset,goal:8}:await db.one('SELECT * FROM shops WHERE id=?',[slug])
    if(!shop) return res.sendStatus(404)
    const {v='1-0-active',s='sample',goal}=req.query
    if(goal!==undefined){
      if(count===undefined||typeof goal!=='string'||!/^(?:[3-9]|1[0-2])$/.test(goal))return res.sendStatus(400)
      shop.goal=Number(goal)
    }
    if(typeof v!=='string'||!/^\d{1,9}-\d{1,2}-(active|reward_ready)$/.test(v)||typeof s!=='string'||!/^[-\w]{1,12}$/.test(s)||
      (count!==undefined&&(!/^\d{1,2}$/.test(count)||+count>shop.goal))) return res.sendStatus(400)
    const key=[slug,shop.revision,shop.goal,count,v,s].join('/')
    if(!cache.has(key)){
      const png=count===undefined?await logo(shop):await hero(shop,+count,+v.split('-')[0],s)
      if(cache.size>=64)cache.delete(cache.keys().next().value)
      cache.set(key,png)
    }
    res.set('Cache-Control','public,max-age=300').type('png').send(cache.get(key))
  })
}



// Apple lays the primary field over the leading edge. Keep that area quiet.
export const appleSizes={icon:[38,38],logo:[50,50],strip:[375,144]}
function strip(shop,card) {
  const [bg,ink,a,b,c]=palette(shop)
  const cols=Math.ceil(shop.goal/2)
  const seed=seedFor(card.id)
  const unit=Math.min(43,197/cols)
  const circles=Array.from({length:shop.goal},(_,i)=>{
    const x=252+((i%cols)-(cols-1)/2)*unit
    const y=i<cols?49:95
    const filled=i<card.stamps
    const last=i===shop.goal-1
    const symbol=filled?emblem(stampSymbol(shop),angle(seed,i)):
      last?`<path fill="${ink}" d="M50 19 Q53 47 79 50 Q53 53 50 81 Q47 53 21 50 Q47 47 50 19"/>`:''
    return `<g transform="translate(${x} ${y}) scale(${unit*.0089}) translate(-50 -50)" color="${ink}">
      <circle cx="50" cy="50" r="47" fill="${filled?ink:'none'}" fill-opacity=".09" stroke="${ink}" stroke-width="3"/>${symbol}</g>`
  }).join('')
  const lights=[a,b,c].map((color,i)=>`<radialGradient id="m${i}"><stop stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`).join('')
  const lines=Array.from({length:13},(_,i)=>`<path d="M 120 ${145+i*2} Q 248 ${97+i*4} 395 ${142-i*2}"/>`).join('')
  return svg(1125,432,`<g transform="scale(3)"><defs>${lights}</defs>
    <rect width="375" height="144" fill="${bg}"/>
    <g opacity="${shop.theme==='rose'?0.15:0.46}">
    <ellipse cx="130" cy="135" rx="156" ry="93" fill="url(#m0)"/>
    <ellipse cx="352" cy="6" rx="147" ry="87" fill="url(#m1)"/>
    <ellipse cx="229" cy="40" rx="91" ry="70" fill="url(#m2)"/></g>
    <g fill="none" stroke="${ink}" opacity=".27" stroke-width=".4">${lines}</g>
    ${circles}</g>`)
}
export async function touchIcon(shop,size=180,art) {
  return sharp(art||await logo(shop)).resize(size,size).flatten({background:palette(shop)[0]}).png().toBuffer()
}
export async function appleArtwork(shop,card) {
  const art=await logo(shop)
  const ribbon=await sharp(strip(shop,card)).png().toBuffer()
  const files={}
  await Promise.all([1,2,3].map(async scale=>{
    const suffix=scale===1?'.png':'@'+scale+'x.png'
    files['icon'+suffix]=await touchIcon(shop,38*scale,art)
    files['logo'+suffix]=await sharp(art).resize(50*scale).png().toBuffer()
    files['strip'+suffix]=await sharp(ribbon).resize(375*scale,144*scale).png().toBuffer()
  }))
  return files
}
