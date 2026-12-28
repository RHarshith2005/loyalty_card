// The PNG and the preview use the same grid. The perforations live outside
// the four-module white border. Never decorate the reserved QR patterns.
export function layout(size,format,scale){
  const pixels=512*scale
  const stamp=format==='stamp'
  // Whole-pixel origins prevent hairline seams in the solid finder patterns.
  const cell=2*Math.floor(pixels/(2*(size+(stamp?12:8))))
  return {pixels,cell,side:size*cell,margin:(pixels-size*cell)/2}
}

function background(ctx,art,o,side,level){
  const scale=side/Math.min(art.naturalWidth,art.naturalHeight)*o.zoom/100
  const w=art.naturalWidth*scale,h=art.naturalHeight*scale
  ctx.save()
  ctx.beginPath()
  ctx.rect(0,0,side,side)
  ctx.clip()
  ctx.filter='brightness('+o.brightness+'%) contrast('+o.contrast+'%) saturate('+o.saturation+'%)'
  ctx.globalAlpha=o.opacity/100*[1,.88,.67,.4][level]
  ctx.drawImage(art,(side-w)/2+o.x*side/200,(side-h)/2+o.y*side/200,w,h)
  ctx.restore()
}

export function focusAt(x,y,o){
  if(o.area==='off')return 0
  const dx=Math.abs((x-.5-o.fx/100)*200/o.fw)
  const dy=Math.abs((y-.5-o.fy/100)*200/o.fh)
  const radius=o.area==='ellipse'?Math.hypot(dx,dy):Math.max(dx,dy)
  if(!o.feather)return Number(radius<=1)
  const t=Math.min(1,Math.max(0,(1-radius)*100/o.feather))
  return t*t*(3-2*t)
}

export function drawQR(canvas,matrix,art,o,level=0,scale=o.scale){
  const {size,bits,fixed}=matrix
  const {pixels,margin,cell,side}=layout(size,o.format,scale)
  canvas.width=canvas.height=pixels
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,pixels,pixels)
  if(o.format==='stamp'){
    ctx.globalCompositeOperation='destination-out'
    const count=22
    for(let i=0;i<count;i++){
      const p=(i+.5)*pixels/count
      for(const [x,y] of [[p,0],[p,pixels],[0,p],[pixels,p]]){
        ctx.beginPath()
        ctx.arc(x,y,Math.min(pixels/73,cell*1.6),0,Math.PI*2)
        ctx.fill()
      }
    }
    ctx.globalCompositeOperation='source-over'
  }
  ctx.translate(margin,margin)
  const visual=art&&o.art!=='plain'
  if(visual)background(ctx,art,o,side,level)
  ctx.scale(cell,cell)
  const guard=visual?Math.min(1,o.guard/140+level*.22):1
  for(let i=0;i<bits.length;i++){
    const x=i%size,y=Math.floor(i/size)
    ctx.fillStyle=bits[i]==='1'?(visual?o.ink:'#090909'):'#fff'
    if(fixed[i]==='1'||!visual){
      ctx.globalAlpha=1
      ctx.fillRect(x,y,1,1)
      continue
    }
    const f=focusAt((x+.5)/size,(y+.5)/size,o)
    const strength=(o.outside*(1-f)+o.inside*f)/100
    ctx.globalAlpha=guard+(1-guard)*strength
    const dot=Math.min(1,Math.max(.38+guard*.42,o.weight/100+level*.08-f*.055))
    const inset=(1-dot)/2
    ctx.beginPath()
    ctx.roundRect(x+inset,y+inset,dot,dot,o.shape==='round'?dot/2:o.shape==='soft' ? .14 : 0)
    ctx.fill()
  }
  ctx.globalAlpha=1
  ctx.resetTransform()
}
