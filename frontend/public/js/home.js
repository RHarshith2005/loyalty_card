import {draw,shine} from './card.js'
for(const [i,name] of ['sample','reverse'].entries()){
  const el=document.getElementById(name)
  draw(el,{theme:i?'rose':'aurora',name:'Noor Cafe',accent_word:'Cafe',seed:'preview',stamps:5,goal:8,card_number:1,reward_text:'Free bun maska'},!!i)
  shine(el)
}
