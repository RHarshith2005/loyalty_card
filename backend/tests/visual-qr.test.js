import test from 'node:test'
import assert from 'node:assert/strict'
import qr from 'qrcode'
import {encodeLink} from '../../frontend/public/js/qr-encoder.js'
import {focusAt,layout,drawQR} from '../../frontend/public/js/qr-art.js'

test('browser and server use identical high-correction QR patterns',()=>{
  for(const link of ['https://example.com','https://cafe.example/s/noor-cafe','https://cafe.example/?q='+('a'.repeat(480)), 'https://example.org/ಬೆಂಗಳೂರು']){
    const {modules}=qr.create(link,{errorCorrectionLevel:'H'})
    const result=encodeLink(link)
    assert.deepEqual(result,{link,size:modules.size,bits:modules.data.join(''),fixed:modules.reservedBit.join('')})
  }
})

test('export sizes keep four modules of white border even beside perforations',()=>{
  for(const scale of [1,2,4,6,8])for(const format of ['card','stamp']){
    for(let size=21;size<=177;size+=4){
      const {pixels,cell,side,margin}=layout(size,format,scale)
      assert.equal(pixels,scale*512)
      assert.equal(side+margin*2,pixels)
      assert.ok(margin-(format==='stamp'?Math.min(pixels/73,cell*1.6):0)>=cell*4)
      assert.ok(Number.isInteger(cell)&&cell>0)
    }
  }
})

test('focus position, edge and shape affect the intended region',()=>{
  const s={area:'ellipse',fw:50,fh:50,fx:0,fy:0,feather:0}
  assert.equal(focusAt(.5,.5,s),1)
  assert.equal(focusAt(.7,.7,s),0)
  assert.equal(focusAt(.7,.7,{...s,area:'rectangle'}),1)
  assert.equal(focusAt(.5,.5,{...s,area:'off'}),0)
  assert.equal(focusAt(.72,.5,{...s,fx:22}),1)
  assert.equal(focusAt(.5,.5,{...s,fx:50}),0)
  assert.ok(Math.abs(focusAt(.6875,.5,{...s,feather:50})-.5)<1e-7)
})

test('zero opacity for subject dots cannot remove alignment or locator marks',()=>{
  const m=encodeLink('https://example.org/s/latte')
  const reserved=[]
  const noop=()=>{}
  const ctx={save:noop,restore:noop,beginPath:noop,rect:noop,clip:noop,drawImage:noop,translate:noop,scale:noop,fill:noop,roundRect:noop,resetTransform:noop,
    fillRect(x,y,w,h){
      if(w===1&&h===1){
        assert.equal(this.globalAlpha,1)
        assert.equal(this.fillStyle,m.bits[y*m.size+x]==='1'?'#111':'#fff')
        reserved.push(y*m.size+x)
      }
    }}
  drawQR({getContext:()=>ctx},m,{naturalWidth:50,naturalHeight:50},
    {zoom:100,x:0,y:0,opacity:100,area:'rectangle',fx:0,fy:0,fw:100,fh:100,feather:0,inside:0,outside:0,guard:0,weight:40,ink:'#111',scale:1})
  assert.deepEqual(reserved,[...m.fixed].flatMap((v,i)=>v==='1'?[i]:[]))
})
