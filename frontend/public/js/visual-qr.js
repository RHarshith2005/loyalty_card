import {drawQR,layout} from './qr-art.js'
import {encodeLink} from './qr-encoder.js'
import {esc} from './theme.js'

const inks={Espresso:'#341a14',Forest:'#103e34',Berry:'#60153a',Midnight:'#151b40',Black:'#050505'}
const controls={
  zoom:['Zoom',50,300,100],x:['Position X',-100,100,0],y:['Position Y',-100,100,0],
  brightness:['Brightness',20,200,100],contrast:['Contrast',20,200,100],
  saturation:['Saturation',0,200,100],opacity:['Image opacity',0,100,100],
  fx:['Horizontal',-50,50,0],fy:['Vertical',-50,50,0],fw:['Width',10,100,58],
  fh:['Height',10,100,60],feather:['Soft edge',0,100,35],
  inside:['Subject dots',0,100,52],outside:['Background dots',0,100,95],
  guard:['Scan protection',0,100,50],weight:['Dot size',38,100,64]
}
const options={
  area:{ellipse:'Ellipse',rectangle:'Rectangle',off:'Off'},
  format:{card:'Card',stamp:'Stamp'},scale:{1:'1×',2:'2×',4:'4×',6:'6×',8:'8×'},
  shape:{soft:'Soft squares',round:'Round dots',square:'Square'}
}
const defaults={art:'latte',ink:inks.Espresso,shape:'soft',area:'ellipse',outline:false,format:'card',scale:4}
for(const [key,range] of Object.entries(controls))defaults[key]=range[3]
function ranges(...names){
  return names.map(name=>{
    const [label,min,max]=controls[name]
    return `<div class="qr-range"><label>${label}<input type="range" name="${name}" min="${min}" max="${max}"></label>
      <output></output><button data-reset="${name}" aria-label="Reset ${label}" title="Reset ${label}">↺</button></div>`
  }).join('')
}
function group(name,title){
  return `<div class="qr-group" role="group" aria-label="${title}">${Object.entries(options[name]).map(([id,label])=>`<button data-${name}="${id}">${label}</button>`).join('')}</div>`
}
function pane(n,title,body,open=false){
  return `<details class="qr-pane" ${open?'open':''}><summary><span>0${n}</span>${title}</summary><div class="qr-body">${body}</div></details>`
}
let loading
function loadScanner(){
  if(window.ZXing)return Promise.resolve()
  return loading??=new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='/qr-reader.js'
    script.onload=resolve
    script.onerror=()=>{loading=null;reject(Error('Scanner unavailable'))}
    document.head.append(script)
  })
}

const png=canvas=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG failed'))))
// The camera library pads imported files. Check the exact pixels instead,
// including transparent stamp edges composited on white like a printout.
function check(z,canvas,target,width){
  const copy=document.createElement('canvas')
  copy.width=copy.height=width
  const ctx=copy.getContext('2d',{willReadFrequently:true})
  try{
    ctx.imageSmoothingQuality='high'
    ctx.fillStyle='#fff'
    ctx.fillRect(0,0,width,width)
    ctx.drawImage(canvas,0,0,width,width)
    const gray=new Uint8ClampedArray(width*width)
    for(let y=0;y<width;y+=128){
      const {data}=ctx.getImageData(0,y,width,Math.min(128,width-y))
      for(let i=0,j=y*width;i<data.length;i+=4,j++)gray[j]=(54*data[i]+183*data[i+1]+19*data[i+2])>>8
    }
    const source=new z.RGBLuminanceSource(gray,width,width)
    const result=new z.QRCodeReader().decode(new z.BinaryBitmap(new z.HybridBinarizer(source)))
    return result.getText()===target
  }catch{return false}
  finally{copy.width=copy.height=1}
}

async function readImage(src){
  const image=new Image()
  image.src=src
  await image.decode()
  return image
}

async function prepare(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error()
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer())
  const magic=String.fromCharCode(...bytes)
  if(!(magic.startsWith('\x89PNG\r\n\x1a\n')||magic.startsWith('\xff\xd8\xff')||
    magic.startsWith('RIFF')&&magic.endsWith('WEBP')))throw Error()
  const url=URL.createObjectURL(file)
  try{
    const image=await readImage(url)
    if(image.naturalWidth*image.naturalHeight>16000000)throw Error()
    const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight))
    const c=document.createElement('canvas')
    c.width=Math.max(1,Math.round(image.naturalWidth*scale))
    c.height=Math.max(1,Math.round(image.naturalHeight*scale))
    c.getContext('2d').drawImage(image,0,0,c.width,c.height)
    return c.toDataURL('image/webp',.9)
  }finally{URL.revokeObjectURL(url)}
}

function studioMarkup(shop,assets,sample){
  const destination=`<div class="qr-source"><button data-source="join">${sample?'Sample':'Join link'}</button><button data-source="custom">Custom link</button><span></span></div>
    <input type="url" class="qr-link" aria-label="Destination link" placeholder="https://your-site.com" maxlength="512" readonly>
    <small class="qr-link-note"></small>
    <label class="qr-shop" hidden>Poster name<input class="qr-link qr-name" maxlength="40" placeholder="Your business"></label>`
  const images=`<div class="qr-picks">${Object.entries(assets).map(([name,url])=>`<button data-art="${name}"><img alt="" src="${url}">${name}</button>`).join('')}
      <button data-art="plain"><span class="qr-classic"></span>Classic</button></div>
    <label class="qr-drop">＋ Drop a photo or choose a file<input type="file" aria-label="Choose artwork" accept="image/png,image/jpeg,image/webp"></label>
    <small>PNG, JPG, SVG or WebP · Up to 8 MB · Processed on this device</small>
    <div class="qr-photo" hidden><button data-art="photo">My photo</button><button class="qr-remove">Remove photo</button></div>
    <details class="qr-adjust"><summary>Crop &amp; colour</summary>${ranges('zoom','x','y','brightness','contrast','saturation','opacity')}</details>`
  const subject=`${group('area','Subject area')}
    <div class="qr-focus-controls"><label class="qr-show"><input type="checkbox"> Show outline on preview</label>
    <small>Drag the outline over the subject. It stays out of your export.</small>
    ${ranges('fx','fy','fw','fh','feather')}</div>`
  const dots=`<div class="qr-inks">${Object.entries(inks).map(([name,ink])=>`<button data-ink="${ink}" title="${name}" aria-label="${name}" style="--ink:${ink}"></button>`).join('')}
    <span></span></div>${group('shape','Dot shape')}${ranges('weight','inside','outside','guard')}
    <small>Increase protection for small prints. Phirse keeps the corner patterns and white border clear.</small>`
  return `<div class="qr-heading"><div><span class="qr-kicker">${sample?'Noor Cafe · Sample program':'Counter setup · '+esc(shop.name)}</span>
    <h2>Visual QR studio</h2></div><div class="qr-tools"><button class="qr-explore">Explore designs</button><button class="qr-reset">Reset design</button></div></div>
  <div class="qr-grid">
    <div class="qr-controls">
      ${pane(1,'Destination',destination,true)}
      ${pane(2,'Artwork',images,true)}
      ${pane(3,'Subject',subject)}
      ${pane(4,'Dots &amp; scan protection',dots)}
      <div class="qr-draft"><button class="qr-save">Save on this device</button><button class="qr-forget">Clear saved design</button></div>
      <small class="qr-note" role="status"></small>
    </div>
    <div class="qr-preview">
      <div class="qr-bar"><span class="qr-kicker">Preview</span>${group('format','Format')}</div>
      <article id="paper"><span class="qr-kicker"></span><h2>Scan to join</h2>
        <div class="qr-stage"><canvas aria-label="QR preview"></canvas><div class="qr-outline" hidden></div></div>
        <strong></strong><p>Show your card each time you visit.</p><small>Powered by Phirse</small></article>
      <div class="qr-status" role="status">Preparing your design…</div><button class="qr-retry" hidden>Retry scan check</button>
      <div class="qr-size">${group('scale','PNG size')}<span></span></div>
      <div class="qr-actions"><a class="qr-download" aria-disabled="true">Download PNG ↓</a>
        <button data-paper="A6" disabled>Print A6</button><button data-paper="A4" disabled>Print A4</button></div>
      <small class="qr-hint"></small>
    </div>
  </div>
  <div class="qr-faq"><h3>Before you print</h3>
  ${[
    ['How do I know the QR works?','We read each design at the export size and two preview sizes and compare the result with your link. Test a printed copy with two phones under the lighting at your counter.'],
    ['Can I change the link later?','Printed QR codes keep their original destination. Changes to a loyalty card’s design or rewards work with the existing join link. Print a new code if the address changes.'],
    ['Which artwork works best?','Choose a clear subject with a simple background. Move the outline over it, then adjust subject dots. Try stronger protection or lower image opacity if the check fails.'],
    ['Is the studio free? Will my code expire?','There is no extra QR export fee or built-in expiry. A working destination and an active loyalty program are still required.'],
    ['Where are my images saved?','We process uploaded images in your browser. Saving keeps one design per business on this device. Custom destinations are never saved. Clear the saved copy on shared devices.'],
    ['Can I print this for my business?','Use your own logo, licensed artwork or the included Phirse illustrations. Choose A6 for a counter sign or A4 for a full sheet.'],
    ['About & credits','Phirse uses original illustrations, the qrcode encoder and html5-qrcode for scanning. The visual editing approach was inspired by Aleksandra’s Visual QR Codes.']
  ].map(([q,a])=>`<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>
  <dialog class="qr-gallery" aria-label="Design gallery"><div class="qr-bar"><strong>Design gallery</strong>
  <div class="qr-group"><button data-view="spiral">Spiral</button><button data-view="orbit">Orbit</button></div>
  <button class="qr-close">Close</button></div><div class="qr-orbit"></div>
  <div class="qr-bar"><button class="qr-prev">← Previous</button><span>Choose a design to edit</span><button class="qr-next">Next →</button></div></dialog>
  <div class="qr-reader" aria-hidden="true"></div>`
}
function readSettings(key,assets){
  const s={...defaults}
  try{
    const data=JSON.parse(localStorage.getItem(key))
    if(!data)return s
    if(/^data:image\/(webp|png);base64,/.test(data.photo))assets.photo=data.photo
    if(Object.hasOwn(assets,data.art)||data.art==='plain')s.art=data.art
    if(Object.values(inks).includes(data.ink))s.ink=data.ink
    for(const k of Object.keys(options))if(Object.hasOwn(options[k],data[k]))s[k]=k==='scale'?Number(data[k]):data[k]
    for(const [k,[,min,max]] of Object.entries(controls)){
      if(Number.isFinite(data[k]))s[k]=Math.min(max,Math.max(min,data[k]))
    }
    if(!data.v){s.x=0;s.y=0}
  }catch{}
  return s
}

function target(value){
  if(!/^https?:\/\//i.test(value.trim()))throw Error('Enter a full link starting with https://')
  let url
  try{url=new URL(value.trim())}catch{throw Error('Enter a valid web address.')}
  if(url.username||url.password)throw Error('Remove the username and password from the link.')
  if(url.href.length>512)throw Error('Shorten this link to 512 characters or less.')
  return url.href
}

function printPoster(size){
  const css=document.createElement('style')
  css.textContent='@page{size:'+(size==='A4'?'210mm 297mm':'105mm 148mm')+';margin:0}'
  document.head.append(css)
  try{window.print()}finally{css.remove()}
}

export async function visualQR(root,shop){
  const sample=root.hasAttribute('data-sample')
  const key='phirse.visual-qr.v1.'+(sample?'sample:':'shop:')+shop.id
  const assets={latte:'/latte.svg',citrus:'/citrus.svg',bloom:'/bloom.svg',sunrise:'/sunrise.svg',cherry:'/cherry.svg',moon:'/moon.svg'}
  if(shop.has_logo)assets.logo='/img/logo/'+shop.id+'.png?r='+shop.revision
  if(shop.has_art)assets.card='/img/background/'+shop.id+'.webp?r='+shop.revision
  const panel=document.createElement('div')
  panel.className='qr-panel'
  root.replaceChildren(panel)
  const $=s=>panel.querySelector(s)
  const all=s=>panel.querySelectorAll(s)
  panel.innerHTML=studioMarkup(shop,assets,sample)
  const s=readSettings(key,assets)
  const url=$('.qr-link'),canvas=$('canvas'),outline=$('.qr-outline'),note=$('.qr-note')
  const download=$('.qr-download'),status=$('.qr-status'),paper=$('#paper')
  const images=new Map()
  function image(name){
    if(name==='plain')return null
    if(!images.has(name))images.set(name,readImage(assets[name]).catch(()=>{images.delete(name);throw Error('Artwork unavailable. Choose a different image.')}))
    return images.get(name)
  }
  let join,scanner,matrix,sequence=0,upload=0,busy=false,again=false,timer,blobURL
  let source='join',custom=''
  const active=()=>root.firstChild===panel
  function release(){
    if(blobURL)URL.revokeObjectURL(blobURL)
    blobURL=null
    download.removeAttribute('href')
  }
  const observer=new MutationObserver(()=>{
    if(!active()){
      release()
      clearTimeout(timer)
      observer.disconnect()
    }
  })
  observer.observe(root,{childList:true})
  function message(text,ok=false){
    status.textContent=text
    status.classList.toggle('checked',ok)
    panel.classList.toggle('qr-verified',ok)
    for(const button of all('[data-paper]'))button.disabled=!ok
    download.setAttribute('aria-disabled',String(!ok))
    if(!ok)release()
  }
  function position(){
    outline.hidden=!matrix||s.area==='off'||!s.outline||s.art==='plain'
    if(outline.hidden)return
    const {margin,side,pixels}=layout(matrix.size,s.format,s.scale)
    Object.assign(outline.style,{left:(margin+side*(.5+s.fx/100))*100/pixels+'%',top:(margin+side*(.5+s.fy/100))*100/pixels+'%',
      width:s.fw*side/pixels+'%',height:s.fh*side/pixels+'%',borderRadius:s.area==='ellipse'?'50%':'0'})
  }
  function sync(){
    for(const name of ['art','ink','source',...Object.keys(options)]){
      const value=name==='source'?source:s[name]
      for(const button of all('[data-'+name+']'))button.setAttribute('aria-pressed',String(String(value)===button.dataset[name]))
    }
    for(const input of all('input[type=range]')){
      const v=s[input.name]
      input.value=v
      input.closest('.qr-range').querySelector('output').textContent=input.name==='zoom'?(v/100).toFixed(2)+'×':v+'%'
    }
    $('.qr-photo').hidden=!assets.photo
    $('.qr-focus-controls').hidden=s.area==='off'
    $('.qr-show input').checked=s.outline
    $('.qr-inks span').textContent=Object.keys(inks).find(k=>inks[k]===s.ink)
    $('.qr-size span').textContent=(512*s.scale)+' × '+(512*s.scale)+' px'
    $('.qr-adjust').hidden=s.art==='plain'
    for(const pane of Array.from(all('.qr-pane')).slice(2))pane.hidden=s.art==='plain'
    paper.classList.toggle('qr-stamp',s.format==='stamp')
    const isJoin=source==='join'
    url.readOnly=isJoin
    const dest=isJoin?join?.link||'':custom
    if(url.value!==dest)url.value=dest
    $('.qr-link-note').textContent=isJoin?'Uses your existing customer sign-up link.':'Only this export changes. Your loyalty program link stays the same.'
    $('.qr-shop').hidden=isJoin
    $('#paper span').textContent=isJoin?shop.name:$('.qr-name').value||'Phirse'
    $('#paper h2').textContent=isJoin?'Scan to join':'Scan to open'
    $('#paper strong').textContent=isJoin?shop.reward_text+' after '+shop.goal+' stamps':''
    $('#paper p').hidden=!isJoin
    $('.qr-source span').textContent=''
    $('.qr-hint').textContent=''
    try{
      const link=isJoin?join.link:target(custom)
      if(matrix?.link!==link)matrix=isJoin?join:encodeLink(link)
      const u=new URL(link)
      $('.qr-source span').textContent=matrix.size+' × '+matrix.size
      if(!isJoin)$('#paper strong').textContent=u.host
      const local=/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(u.hostname)
      $('.qr-hint').textContent=local?'Local address. Use a public HTTPS link for customers.':'Test one printed copy with a phone before printing a batch.'
      $('.qr-hint').classList.toggle('local',local)
      position()
      return true
    }catch(e){
      matrix=null
      position()
      canvas.width=canvas.width
      message(isJoin?'Join link unavailable. Try a custom link.':e.message)
      return false
    }
  }

  // Draw while dragging. Only encode the high-resolution PNG after the controls
  // settle. Older scans cannot unlock an export for a newer destination.
  async function verify(){
    if(!active()||!scanner||!matrix)return
    if(busy){again=true;return}
    busy=true
    const id=sequence,config={...s},data=matrix
    const fresh=()=>active()&&id===sequence
    const full=document.createElement('canvas')
    try{
      const art=await image(config.art)
      for(let level=0;level<=3&&fresh();level++){
        drawQR(full,data,art,config,level)
        if([240,640,full.width].every(width=>check(scanner,full,data.link,width))){
          if(!fresh())return
          const blob=await png(full)
          if(!fresh())return
          canvas.width=canvas.height=full.width
          canvas.getContext('2d').drawImage(full,0,0)
          blobURL=URL.createObjectURL(blob)
          download.href=blobURL
          download.download=shop.id+'-'+source+'-'+config.art+'-'+config.scale+'x.png'
          message(level?'✓ Three sizes passed with extra protection':'✓ Scan check passed at three sizes',true)
          return
        }
        if(!art)break
      }
      if(fresh())message('Scan failed. Raise protection, lower image opacity or choose Classic.')
    }catch{if(fresh())message('Cannot verify this design. Try another image or a smaller PNG.')}
    finally{
      full.width=full.height=1
      busy=false
      if(again){again=false;verify()}
    }
  }
  let frame
  function update(){
    const id=++sequence
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    message('Checking this design…')
    if(!sync())return
    frame=requestAnimationFrame(async()=>{
      try{
        const art=await image(s.art)
        if(id!==sequence||!active())return
        drawQR(canvas,matrix,art,s,0,Math.min(2,s.scale))
        timer=setTimeout(verify,220)
      }catch(e){if(id===sequence)message(e.message)}
    })
  }
  function artChoice(name){
    ++upload
    Object.assign(s,{art:name,zoom:100,x:0,y:0})
    update()
  }
  for(const btn of all('[data-source]'))btn.onclick=()=>{
    source=btn.dataset.source
    update()
    if(source==='custom')url.focus()
  }
  $('.qr-name').value=sample?'':shop.name
  $('.qr-name').oninput=e=>{$('#paper span').textContent=e.target.value||'Phirse'}
  url.oninput=()=>{custom=url.value;update()}
  for(const btn of all('[data-art]'))btn.onclick=()=>artChoice(btn.dataset.art)
  for(const name of ['ink',...Object.keys(options)]){
    for(const btn of all('[data-'+name+']'))btn.onclick=()=>{
      s[name]=name==='scale'?Number(btn.dataset[name]):btn.dataset[name]
      update()
    }
  }
  for(const input of all('input[type=range]'))input.oninput=()=>{
    s[input.name]=input.valueAsNumber
    update()
  }
  for(const btn of all('[data-reset]'))btn.onclick=()=>{
    const name=btn.dataset.reset
    s[name]=defaults[name]
    update()
  }
  $('.qr-show input').onchange=e=>{s.outline=e.target.checked;position()}
  const subject=$('.qr-focus-controls').closest('details')
  subject.ontoggle=()=>{s.outline=subject.open;$('.qr-show input').checked=s.outline;position()}
  let drag
  outline.onpointerdown=e=>{
    if(!matrix||e.button!==0)return
    const {pixels,side}=layout(matrix.size,s.format,s.scale)
    drag={x:e.clientX,y:e.clientY,fx:s.fx,fy:s.fy,ratio:pixels*100/(side*canvas.getBoundingClientRect().width)}
    outline.setPointerCapture(e.pointerId)
  }
  outline.onpointermove=e=>{
    if(!drag)return
    const clamp=n=>Math.max(-50,Math.min(50,Math.round(n)))
    s.fx=clamp(drag.fx+(e.clientX-drag.x)*drag.ratio)
    s.fy=clamp(drag.fy+(e.clientY-drag.y)*drag.ratio)
    update()
  }
  outline.onlostpointercapture=()=>{drag=null}
  async function choose(file){
    if(!file)return
    const id=++upload
    note.textContent='Reading image…'
    try{
      const src=await prepare(file)
      if(!active()||id!==upload)return
      assets.photo=src
      images.delete('photo')
      artChoice('photo')
      $('.qr-adjust').open=true
      note.textContent='Photo loaded. Save on this device to keep it here.'
    }catch{if(id===upload)note.textContent='Choose a readable JPG, PNG, SVG or WebP up to 8 MB.'}
  }
  $('input[type=file]').onchange=e=>{choose(e.target.files[0]);e.target.value=''}
  const drop=$('.qr-drop')
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')}
  drop.ondragleave=()=>drop.classList.remove('over')
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');choose(e.dataTransfer.files[0])}
  $('.qr-remove').onclick=()=>{
    ++upload
    delete assets.photo
    images.delete('photo')
    if(s.art==='photo')artChoice('latte')
    else update()
    note.textContent='Photo removed from preview. Clear saved design to remove a stored copy.'
  }
  $('.qr-reset').onclick=()=>{
    ++upload
    Object.assign(s,defaults)
    subject.open=$('.qr-adjust').open=false
    note.textContent='Design reset. The destination and saved copy are unchanged.'
    update()
  }
  $('.qr-save').onclick=()=>{
    try{
      localStorage.setItem(key,JSON.stringify({...s,v:2,photo:s.art==='photo'?assets.photo:undefined}))
      note.textContent='Design saved in this browser. Custom links are not stored.'
    }catch{note.textContent='Storage unavailable or full. You can still download the PNG.'}
  }
  $('.qr-forget').onclick=()=>{
    try{localStorage.removeItem(key);note.textContent='Saved copy cleared. The current preview is still available.'}
    catch{note.textContent='Could not clear browser storage.'}
  }
  for(const button of all('[data-paper]'))button.onclick=()=>printPoster(button.dataset.paper)
  const gallery=$('.qr-gallery'),orbit=$('.qr-orbit')
  let view='spiral',angle=0
  function arrange(){
    const cards=Array.from(orbit.children)
    for(const b of all('[data-view]'))b.setAttribute('aria-pressed',String(view===b.dataset.view))
    cards.forEach((card,i)=>{
      const p=(i+angle+cards.length)%cards.length,a=2*Math.PI*p/cards.length
      const spiral=view==='spiral'
      const r=spiral?(p===0?0:24+1.48*p):35
      const theta=spiral?a*1.06:a
      card.style.left=(50+r*Math.sin(theta))+'%'
      card.style.top=(50+r*Math.cos(theta))+'%'
      card.style.transform='translate(-50%,-50%) scale('+(spiral?(p===0?1.35:.74):.85+.2*Math.cos(theta))+') rotate('+Math.round(Math.sin(a)*8)+'deg)'
      card.style.zIndex=String(20-p)
    })
  }
  function rotate(n){angle=(angle+n+orbit.children.length)%orbit.children.length;arrange()}
  $('.qr-prev').onclick=()=>rotate(1)
  $('.qr-next').onclick=()=>rotate(-1)
  for(const b of all('[data-view]'))b.onclick=()=>{view=b.dataset.view;arrange()}
  $('.qr-close').onclick=()=>gallery.close()
  gallery.onkeydown=e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();rotate(e.key==='ArrowRight'?-1:1)}
  }
  let scrollAt=0
  orbit.onwheel=e=>{
    e.preventDefault()
    if(Date.now()-scrollAt<220)return
    scrollAt=Date.now()
    rotate(e.deltaY>0?-1:1)
  }
  $('.qr-explore').onclick=async()=>{
    gallery.showModal()
    orbit.replaceChildren()
    const preview=matrix||join||encodeLink('https://example.com/')
    const presets=['latte','cherry','bloom','moon','citrus','sunrise']
    for(const [i,name] of presets.entries()){
      const button=document.createElement('button')
      button.title='Use '+name
      button.setAttribute('aria-label','Use '+name)
      const tile=document.createElement('canvas')
      tile.width=tile.height=256
      button.append(tile)
      orbit.append(button)
      const preset={...defaults,art:name,ink:[inks.Espresso,inks.Berry,inks.Forest,inks.Midnight][i%4],shape:i%2?'round':'soft'}
      button.onclick=()=>{
        ++upload
        Object.assign(s,{...preset,scale:s.scale,format:s.format,outline:subject.open})
        gallery.close()
        update()
      }
      image(name).then(art=>drawQR(tile,preview,art,preset,0,1)).catch(()=>{button.textContent=name})
    }
    arrange()
  }
  try{
    const offline=root.dataset.offline
    if(offline)join=encodeLink(offline)
    else{
      const response=await fetch('/join/'+shop.id+'/matrix')
      if(response.ok)join=await response.json()
    }
  }catch{}
  if(!active())return
  if(!join)source='custom'
  update()
  async function startCheck(){
    try{
      await loadScanner()
      if(!active())return
      scanner=window.ZXing
      if(!scanner)throw Error('QR reader unavailable')
      update()
    }catch{
      message('Scanner unavailable. Retry to enable export.')
      $('.qr-retry').hidden=false
    }
  }
  $('.qr-retry').onclick=()=>{$('.qr-retry').hidden=true;startCheck()}
  startCheck()
}

const sample=document.querySelector('#poster[data-sample]')
if(sample)visualQR(sample,{id:'noor-cafe',name:'Noor Cafe',reward_text:'Free bun maska',goal:8})
