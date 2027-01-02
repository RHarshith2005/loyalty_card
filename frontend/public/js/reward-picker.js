import {choose} from './localize.js'

function element(type,text,cls){
  const el=document.createElement(type)
  if(text)el.textContent=text
  if(cls)el.className=cls
  return el
}

export function rewardPicker(token,refresh){
  const root=document.querySelector('#reward-chooser')
  return function render(d){
    const choice=d.choice
    const pending=!!choice?.pending
    document.body.dataset.picking=pending?'yes':'no'
    delete document.body.dataset.switching
    root.replaceChildren()
    root.hidden=!choice?.items.length
    if(root.hidden)return
    const panel=element('div',null,'choice-panel')
    panel.hidden=!pending
    if(!pending){
      const toggle=element('button',choose('Change reward','ಬಹುಮಾನ ಬದಲಿಸಿ','इनाम बदलें'),'choice-change')
      toggle.setAttribute('aria-expanded','false')
      toggle.onclick=()=>{
        panel.hidden=!panel.hidden
        document.body.dataset.switching=panel.hidden?'no':'yes'
        toggle.textContent=panel.hidden?choose('Change reward','ಬಹುಮಾನ ಬದಲಿಸಿ','इनाम बदलें'):choose('Cancel change','ರದ್ದುಮಾಡಿ','रद्द करें')
        toggle.setAttribute('aria-expanded',String(!panel.hidden))
      }
      root.append(toggle)
    }
    const title=d.card_number>1?
      choose('What’s next?','ಮುಂದೆ ಏನು?','अगला इनाम?'):
      choose('Pick your reward','ಬಹುಮಾನ ಆಯ್ಕೆ ಮಾಡಿ','अपना इनाम चुनें')
    const intro=d.stamps>0?
      choose('You have welcome stamps. Your choice will be locked immediately.','ಸ್ವಾಗತ ಮುದ್ರೆಗಳಿವೆ. ಆಯ್ಕೆಯನ್ನು ನಂತರ ಬದಲಿಸಲಾಗುವುದಿಲ್ಲ.','स्वागत स्टैम्प मिल चुके हैं। चुनाव बाद में बदल नहीं सकेंगे।'):
      choose('Choose one. You can change it until your first stamp.','ಮೊದಲ ಮುದ್ರೆಯವರೆಗೆ ಆಯ್ಕೆ ಬದಲಿಸಬಹುದು.','पहले स्टैम्प तक आप अपना चुनाव बदल सकते हैं।')
    const options=element('div',null,'choice-items')
    const confirm=element('button',choose('Confirm reward','ಆಯ್ಕೆ ಖಚಿತಪಡಿಸಿ','पुष्टि करें'),'choice-confirm')
    const message=element('div')
    message.setAttribute('role','status')
    confirm.disabled=true
    let selection
    for(const item of choice.items){
      const button=element('button',null,'choice-item')
      button.setAttribute('aria-pressed',String(item.id===choice.selected))
      const icon=element('span',Array.from(item.name.replace(/^free /i,''))[0]?.toUpperCase(),'choice-icon')
      if(item.photo){
        const img=new Image()
        img.alt=''
        img.onload=()=>icon.replaceChildren(img)
        img.src='/img/reward/'+d.slug+'/'+item.photo+'.webp'
      }
      const label=element('span',item.name)
      label.append(element('small',item.goal+' '+choose('stamps','ಮುದ್ರೆಗಳು','स्टैम्प')))
      button.append(icon,label,element('span','✓','choice-tick'))
      button.onclick=()=>{
        selection=item.id
        for(const b of options.children)b.setAttribute('aria-pressed',String(b===button))
        confirm.disabled=selection===choice.selected
      }
      options.append(button)
    }
    confirm.onclick=async()=>{
      if(!selection||confirm.disabled)return
      confirm.disabled=true
      for(const b of options.children)b.disabled=true
      message.textContent=choose('Saving…','ಉಳಿಸಲಾಗುತ್ತಿದೆ…','सहेज रहे हैं…')
      try{
        const response=await fetch('/api/reward-choice',{method:'POST',credentials:'omit',
          headers:{'Content-Type':'application/json'},body:JSON.stringify({token,item:selection,version:choice.version})})
        if(response.status===409){
          await refresh()
          document.querySelector('#notice').textContent=choose('Card updated. Check your reward.','ಕಾರ್ಡ್ ನವೀಕರಿಸಲಾಗಿದೆ.','कार्ड अपडेट हुआ। अपना इनाम देखें।')
        }else{
          if(!response.ok)throw Error()
          await refresh()
        }
      }catch{
        message.textContent=choose('Could not confirm. Refresh and try again.','ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.','फिर कोशिश करें।')
        confirm.disabled=false
        for(const b of options.children)b.disabled=false
      }
    }
    panel.append(element('small',choose('CARD','ಕಾರ್ಡ್','कार्ड')+' '+String(d.card_number).padStart(2,'0'),'choice-cycle'),
      element('h2',title),element('p',intro),options,confirm,message)
    root.append(panel)
    if(pending){
      document.querySelector('#terms').textContent=intro
      document.querySelector('#temporary').textContent=''
    }
  }
}
