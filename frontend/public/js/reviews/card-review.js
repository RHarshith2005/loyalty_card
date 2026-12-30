import {choose} from '../localize.js'

// Optional inline prompt. Keep the checkout QR usable and never block redemption.
export function showReview(card,justStamped=false){
  const box=document.querySelector('#card-review')
  if(!box)return
  const prompt=box.querySelector('div')
  box.hidden=!card.reviews
  if(!card.reviews){prompt.hidden=true;return}
  const link=box.querySelector('a')
  link.href='/review/'+card.slug+'/card'
  link.textContent=choose('Review us on Google ↗','Google ನಲ್ಲಿ ವಿಮರ್ಶೆ ಬರೆಯಿರಿ ↗','Google पर समीक्षा लिखें ↗')
  if(!justStamped||box.dataset.dismissed)return
  prompt.hidden=false
  prompt.querySelector('strong').textContent=choose('How was your visit?','ನಿಮ್ಮ ಅನುಭವ ಹೇಗಿತ್ತು?','आपका अनुभव कैसा रहा?')
  const skip=prompt.querySelector('button')
  skip.textContent=choose('Maybe later','ನಂತರ','बाद में')
  skip.onclick=link.onclick=()=>{prompt.hidden=true;box.dataset.dismissed='yes'}
}
