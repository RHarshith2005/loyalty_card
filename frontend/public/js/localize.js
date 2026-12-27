const words={
 '#shine':['Enable shine','ಹೊಳಪು ಸಕ್ರಿಯಗೊಳಿಸಿ','चमक चालू करें'],
 '.credit a[href="/privacy"]':['Privacy','ಗೌಪ್ಯತೆ','गोपनीयता'],
 '.credit a[href="/terms"]':['Terms','ನಿಯಮಗಳು','शर्तें'],
 '#personal option:first-child':['Use the shop theme','ಅಂಗಡಿಯ ಥೀಮ್ ಬಳಸಿ','कैफ़े की थीम इस्तेमाल करें'],
 '#help':['How it works','ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ','कैसे काम करता है'],
 '#flip':['Tap to flip','ತಿರುಗಿಸಲು ಟ್ಯಾಪ್ ಮಾಡಿ','पलटने के लिए टैप करें'],
 '.qr strong':['Show at checkout','ಪಾವತಿಸುವಾಗ ತೋರಿಸಿ','भुगतान के समय दिखाएँ'],
 '#preferences summary':['Web card style','ಕಾರ್ಡ್ ವಿನ್ಯಾಸ','कार्ड का डिज़ाइन'],
 '#copy span':['Copy my card link','ಕಾರ್ಡ್ ಲಿಂಕ್ ನಕಲಿಸಿ','कार्ड लिंक कॉपी करें'],
 '#make-code':['Get checkout code','ಕೋಡ್ ಪಡೆಯಿರಿ','कोड पाएँ'],
 '#banner':['Reward unlocked','ಬಹುಮಾನ ಸಿದ್ಧವಾಗಿದೆ','इनाम तैयार है'],
 '#open':['Open my card →','ನನ್ನ ಕಾರ್ಡ್ ತೆರೆಯಿರಿ →','मेरा कार्ड खोलें →'],
 '#install strong':['Add to Home Screen','ಮುಖಪುಟಕ್ಕೆ ಸೇರಿಸಿ','होम स्क्रीन पर जोड़ें'],
 'dialog h2':['How it works','ಬಳಸುವ ವಿಧಾನ','कैसे काम करता है'],
 'dialog li:nth-child(1)':['Keep this card in your wallet or browser.','ಕಾರ್ಡ್ ಅನ್ನು ವಾಲೆಟ್ ಅಥವಾ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಉಳಿಸಿ.','कार्ड वॉलेट या ब्राउज़र में रखें।'],
 'dialog li:nth-child(2)':['Show the QR after paying.','ಪಾವತಿ ನಂತರ QR ತೋರಿಸಿ.','भुगतान के बाद QR दिखाएँ।'],
 '.intro .eyebrow':['Loyalty club','ಸದಸ್ಯರ ಕ್ಲಬ್','लॉयल्टी क्लब'],
 '.intro h1':['A little love for regulars.','ಪ್ರತಿ ಭೇಟಿಗೂ ಒಂದು ಮುದ್ರೆ.','हर बार आएँ, एक स्टैम्प पाएँ।']
}
const $=s=>document.querySelector(s)
export const choose=(a,b,c)=>[a,b,c][$('#language').selectedIndex]||a
export function translate(d,ios){
  const l=$('#language').value
  document.documentElement.lang=l
  for(const [k,v] of Object.entries(words))if($(k)&&!(l==='en'&&k==='.intro h1'))$(k).textContent=choose(...v)
  if($('#count')){
    $('#count').textContent=d.stamps+' / '+d.goal+' '+choose('stamps','ಮುದ್ರೆಗಳು','स्टैम्प')
    const left=d.goal-d.stamps
    $('#offer').textContent=left?choose(left+' more for '+d.reward_text,left+' ಮುದ್ರೆಗಳು ಬಾಕಿ · '+d.reward_text,left+' और स्टैम्प · '+d.reward_text):d.reward_text
    $('#completed').textContent=d.completed_count?choose('Cards completed','ಪೂರ್ಣಗೊಂಡ ಕಾರ್ಡ್‌ಗಳು','पूरे हुए कार्ड')+' · '+d.completed_count:''
    if(l!=='en')$('#preferences label').firstChild.textContent=choose('Theme','ಥೀಮ್','थीम')
  }else if(l!=='en'){
    $('#offer').textContent=d.goal+choose(' stamps',' ಮುದ್ರೆಗಳು',' स्टैम्प')+' · '+d.reward_text
    $('.actions small').textContent=choose('Save your link.','ನಿಮ್ಮ ಲಿಂಕ್ ಉಳಿಸಿ.','अपना लिंक सेव करें।')
  }
  $('#terms').textContent=choose('Ask staff to redeem at '+d.goal+' stamps.',d.goal+' ಮುದ್ರೆಗಳ ನಂತರ ಬಹುಮಾನ ಕೇಳಿ.',d.goal+' स्टैम्प पर इनाम माँगें।')
  const r=d.rules||{}
  const details=[r.minimum?'Minimum purchase ₹'+r.minimum:'',r.stampDays?'Stamps expire after '+r.stampDays+' days without a stamp.':'',
    r.rewardDays?'Redeem within '+r.rewardDays+' days.':'',r.repeat===false?'One reward per card.':'',d.design?.conditions]
  $('#terms').textContent+=' '+details.filter(Boolean).join(' ')
  if(r.repeat===false&&d.completed_count)$('#offer').textContent='Reward redeemed · Program complete'
  else if(d.valid_until)$('#offer').textContent+=' · Expires '+new Date(Number(d.valid_until)).toLocaleString('en-IN')
  if(!ios||l!=='en')$('#install p').textContent=choose('In Chrome, open the menu and choose Add to Home screen.', 'ಬ್ರೌಸರ್ ಮೆನುವಿನಲ್ಲಿ ಮುಖಪುಟಕ್ಕೆ ಸೇರಿಸಿ ಆಯ್ಕೆಮಾಡಿ.', 'ब्राउज़र मेनू से होम स्क्रीन पर जोड़ें चुनें।')
}
