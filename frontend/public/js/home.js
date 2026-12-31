import {draw,shine} from './card.js'

// This preview never issues a card or contacts the stamping API.
const sample=document.getElementById('sample')
const stamp=document.getElementById('stamp')
const progress=document.getElementById('progress')
const card={theme:'chai',name:'Noor Cafe',accent_word:'Cafe',seed:'preview',stamps:5,goal:8,card_number:1,reward_text:'Free bun maska'}
function paint(){
  draw(sample,card,true)
  const left=card.goal-card.stamps
  progress.textContent=left?card.stamps+' / '+card.goal+' stamps · Tap card to flip':'8 / 8 · Free bun maska!'
  stamp.textContent=left?'Add a stamp +':'Redeem reward ↗'
}
stamp.onclick=()=>{
  if(card.stamps===card.goal){
    card.stamps=0
    card.card_number++
  }else card.stamps++
  paint()
}
paint()
shine(sample)
stamp.parentElement.hidden=false
