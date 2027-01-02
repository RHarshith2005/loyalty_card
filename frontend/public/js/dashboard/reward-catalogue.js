import {esc} from '../theme.js'

// Keep editor data separate from the shop object until Save changes succeeds.
export function catalogue(root,shop,notify,dirty){
  const model=structuredClone(shop.menu||{enabled:false,items:[]})
  const enabled=root.querySelector('[data-choice-mode]')
  const list=root.querySelector('[data-reward-list]')
  const add=root.querySelector('[data-add-reward]')
  const stats=root.querySelector('[data-reward-stats]')
  const section=root.querySelector('[data-menu-body]')
  let busy=0
  enabled.checked=model.enabled
  const photoURL=i=>i.upload||(i.photo?'/img/reward/'+shop.id+'/'+i.photo+'.webp':'')
  function render(){
    section.hidden=!model.enabled
    add.disabled=model.items.length>=8
    list.replaceChildren()
    for(const [n,i] of model.items.entries()){
      const row=document.createElement('div')
      row.className='catalogue-row'
      row.innerHTML=`<label class="photo-pick" title="Choose a reward photo"><span>+ Photo</span><input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Photo for reward ${n+1}"></label>
        <label>Reward ${n+1}<input type="text" maxlength="40" placeholder="Free brownie" value="${esc(i.name)}"></label>
        <label>Stamps<select>${Array.from({length:10},(_,j)=>'<option'+(j+3===i.goal?' selected':'')+'>'+(j+3)+'</option>').join('')}</select></label>
        <div class="catalogue-actions"><label><input type="checkbox" ${i.enabled?'checked':''}> Available</label>
        <button type="button" data-clear>Clear photo</button><button type="button" data-remove>Remove</button></div>`
      const file=row.querySelector('[type=file]')
      const photo=row.querySelector('.photo-pick span')
      const clear=row.querySelector('[data-clear]')
      function show(){
        const src=photoURL(i)
        clear.hidden=!src
        photo.textContent='+ Photo'
        if(src){
          const image=new Image()
          image.alt=''
          image.src=src
          photo.replaceChildren(image)
        }
      }
      show()
      row.querySelector('[type=text]').oninput=e=>i.name=e.target.value
      row.querySelector('select').onchange=e=>i.goal=Number(e.target.value)
      row.querySelector('[type=checkbox]').onchange=e=>i.enabled=e.target.checked
      file.onchange=async()=>{
        const source=file.files[0]
        if(!source)return
        busy++
        file.disabled=true
        try{
          if(!['image/png','image/webp','image/jpeg'].includes(source.type)||source.size>5000000)throw Error()
          const img=await createImageBitmap(source)
          try{
            if(img.width*img.height>16000000)throw Error()
            const canvas=document.createElement('canvas')
            canvas.width=canvas.height=192
            const side=Math.min(img.width,img.height)
            canvas.getContext('2d').drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,192,192)
            i.upload=canvas.toDataURL('image/jpeg',.8)
          }finally{img.close()}
          delete i.photo
          show()
          dirty()
        }catch{notify('Choose a PNG, JPEG or WebP under 5 MB and 16 megapixels.')}
        finally{busy--;file.disabled=false;file.value=''}
      }
      clear.onclick=()=>{delete i.photo;delete i.upload;show();dirty()}
      row.querySelector('[data-remove]').onclick=()=>{
        if(i.name&&!confirm('Remove this option for future selections? Existing choices will be honoured.'))return
        model.items.splice(n,1)
        dirty()
        render()
      }
      list.append(row)
    }
  }
  function append(name='',goal=6){
    if(model.items.length>=8)return
    model.items.push({id:crypto.randomUUID(),name,goal,enabled:true})
    render()
    dirty()
  }
  enabled.onchange=()=>{
    model.enabled=enabled.checked
    if(model.enabled&&!model.items.length)append(root.form.elements.reward_text.value||'Free coffee',Number(root.form.elements.goal.value)||6)
    else render()
    dirty()
  }
  add.onclick=()=>{append();list.lastElementChild.querySelector('[type=text]').focus()}
  stats.hidden=!shop.rewardStats?.length
  stats.innerHTML=stats.hidden?'':`<h3>Reward choices</h3><table><thead><tr><th>Item</th><th>Selected</th><th>Redeemed</th></tr></thead><tbody>${shop.rewardStats.map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+Number(r.selected)+'</td><td>'+Number(r.redeemed)+'</td></tr>').join('')}</tbody></table><small>Up to 30 favourites by name. Changing a choice before stamping counts only the final selection.</small>`
  render()
  return {
    value:()=>structuredClone(model),
    problem(welcome){
      if(busy)return 'Wait for the reward photos to finish.'
      if(model.items.some(i=>!i.name.trim()))return 'Enter a name for each reward or remove the empty row.'
      if(new Set(model.items.map(i=>i.name.trim().toLowerCase())).size!==model.items.length)return 'Give each reward a different name.'
      if(model.enabled&&!model.items.some(i=>i.enabled))return 'Keep at least one reward available or turn off customer choice.'
      if(model.enabled&&model.items.some(i=>i.enabled&&i.goal<=welcome))return 'Each reward needs more stamps than the welcome bonus.'
    }
  }
}
