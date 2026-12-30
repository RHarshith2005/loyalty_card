import {encodeLink} from '../qr-encoder.js'
import {palette} from '../theme.js'

// Export with integer modules and at least four white modules on every side.
function copyGrid(ctx,matrix,x,y,width){
  const {size,bits}=matrix
  const unit=Math.floor(width/(size+8))
  const offset=Math.floor((width-unit*size)/2)
  ctx.fillStyle='#ffffff'
  ctx.fillRect(x,y,width,width)
  ctx.fillStyle='#101614'
  for(let i=0;i<bits.length;i++)if(bits[i]==='1'){
    ctx.fillRect(x+offset+(i%size)*unit,y+offset+Math.floor(i/size)*unit,unit,unit)
  }
}

export function reviewPoster(panel,shop,link){
  const matrix=encodeLink(link)
  const canvas=panel.querySelector('canvas'),ctx=canvas.getContext('2d')
  const nfc=panel.querySelector('[data-tap]'),scheme=panel.querySelector('[data-scheme]')
  const logo=new Image()
  const ink='#16372f',paper='#fff9ed'
  const text=(line,y,size,color,font='Arial',weight='normal',max=1290)=>{
    ctx.fillStyle=color
    ctx.font=weight+' '+size+'px '+font
    ctx.textAlign='center'
    ctx.fillText(line,750,y,max)
  }
  function render(){
    const bg=scheme.value==='brand'?palette(shop)[0]:scheme.value==='clay'?'#802f1b':ink
    ctx.fillStyle=paper
    ctx.fillRect(0,0,1500,2100)
    ctx.fillStyle=bg
    ctx.fillRect(0,0,1500,450)
    ctx.fillRect(0,1850,1500,250)
    // Use an opaque paper surface behind all text, even for pale café themes.
    ctx.fillStyle=paper
    ctx.beginPath();ctx.roundRect(60,60,1380,1980,110);ctx.fill()
    ctx.fillStyle=bg
    ctx.beginPath();ctx.arc(750,206,102,0,2*Math.PI);ctx.fill()
    if(logo.naturalWidth){
      ctx.save()
      ctx.beginPath();ctx.arc(750,206,96,0,2*Math.PI);ctx.clip()
      const side=Math.min(logo.naturalWidth,logo.naturalHeight)
      ctx.drawImage(logo,(logo.naturalWidth-side)/2,(logo.naturalHeight-side)/2,side,side,654,110,192,192)
      ctx.restore()
    }else{
      ctx.fillStyle=paper
      ctx.beginPath();ctx.arc(750,206,81,0,2*Math.PI);ctx.fill()
      text(Array.from(shop.name.trim())[0]||'P',240,102,ink,'Georgia')
    }
    text(shop.name,414,83,ink,'Georgia','bold',1210)
    text('How was your visit?',603,128,ink,'Georgia')
    text('Share your experience on Google',715,55,ink)
    ctx.fillStyle=bg
    ctx.beginPath();ctx.roundRect(258,793,984,984,54);ctx.fill()
    copyGrid(ctx,matrix,280,815,940)
    text(nfc.checked?'Tap or scan to review':'Scan to review',1904,67,ink,'Arial','bold')
    text('Powered by Phirse',1993,39,ink)
  }
  function save(target,label){
    target.toBlob(blob=>{
      if(!blob)return
      const a=document.createElement('a')
      a.href=URL.createObjectURL(blob)
      a.download=shop.id+'-google-review-'+label+'.png'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    })
  }
  nfc.onchange=scheme.onchange=render
  panel.querySelector('[data-poster]').onclick=()=>save(canvas,'poster')
  panel.querySelector('[data-code]').onclick=()=>{
    const qr=document.createElement('canvas')
    qr.width=qr.height=1536
    copyGrid(qr.getContext('2d'),matrix,0,0,1536)
    save(qr,'qr')
  }
  render()
  if(shop.has_logo){
    logo.onload=render
    logo.src='/img/logo/'+shop.id+'.png?r='+shop.revision
  }
}
