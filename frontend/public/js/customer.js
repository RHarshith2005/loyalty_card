import {rewardPicker} from './reward-picker.js'
import {showReview} from './reviews/card-review.js'
import {choose,translate} from './localize.js'
import {offline} from './offline.js'
import {themes} from './theme.js'
import {update} from './motion.js'
import {draw,shine} from './card.js'
const $=s=>document.querySelector(s)
const live=document.body.classList.contains('live')
const slug=location.pathname.split('/')[2]
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1)
const mount=$('#mount')
let data
function appearance(d){
  const preference=live&&$('#personal').value
  return preference&&Object.hasOwn(themes,preference)?{...d,theme:preference,design:{...d.design,surface:'classic'}}:d
}
function mode(dark){
  document.documentElement.dataset.mode=dark?'dark':'light'
  document.querySelectorAll('meta[name="theme-color"]').forEach(m=>m.content=dark?'#191410':'#fcf8ef')
  $('#mode').textContent=dark?'☀':'☾'
}
mode(localStorage.mode?localStorage.mode==='dark':matchMedia('(prefers-color-scheme: dark)').matches)
$('#mode').onclick=()=>{mode(document.documentElement.dataset.mode!=='dark');localStorage.mode=document.documentElement.dataset.mode}
$('#help').onclick=()=>$('dialog').showModal()
$('#close').onclick=()=>$('dialog').close()
$('#flip').onclick=()=>mount.firstElementChild?.click()
async function get(){
  const response=await fetch((live?'/api/card/':'/api/landing/')+slug)
  if(!response.ok)throw Error()
  return response.json()
}
function info(d){
  document.title=d.name+' · Loyalty club'
  $('.brand span').textContent=d.name
  $('.brand img').classList.toggle('custom',!!d.has_logo)
  if(!d.has_logo)$('.brand img').src='/cup.svg'
  else $('.brand img').src='/img/logo/'+d.slug+'.png?r='+d.revision
  const reward=d.reward_text.replace(/^free /i,'')
  $('#terms').textContent='At '+d.goal+' stamps, ask staff to redeem your reward. Your next card starts automatically.'
  $('#offer').textContent=live?d.reward_text+' · '+d.goal+' stamps':'Collect '+d.goal+' stamps and enjoy '+(/^free /i.test(d.reward_text)?'a free '+reward:d.reward_text)+'.'
  if(live){
    if(!$('#code').hasAttribute('src'))$('#code').src='/c/'+slug+'/qr.png'
    $('#count').textContent=d.stamps+' / '+d.goal+' stamps'
    $('#banner').hidden=d.state!=='reward_ready'
    $('#completed').textContent=d.completed_count?d.completed_count+' card'+(d.completed_count===1?'':'s')+' completed':''
  }
}
function iphone(d){
  const token=live?slug:d.token
  const link='/c/'+token
  const pass='/pass/'+token+'.pkpass'
  const failed=new URLSearchParams(location.search).get('wallet')==='unavailable'
  $('#iphone').hidden=false
  $('dialog li').textContent='Keep this card in Wallet or save it to your Home Screen.'
  if(failed)$('#notice').textContent='Wallet is unavailable right now. This QR still works at checkout.'
  if(ios&&live&&d.apple&&!failed){
    $('#apple').hidden=false
    $('#apple').href=pass
  }
  if(ios&&!live){
    $('#open').href=link
    $('#wallet').textContent=d.apple?'Add to Apple Wallet':'Open my card'
    $('#wallet').href=d.apple?pass:link
    if(!d.apple)$('#open').hidden=true
    $('.actions small').textContent='No app needed. Save this card for your next visit.'
  }
  if(ios&&d.badge&&d.apple&&!failed){
    const button=live?$('#apple'):$('#wallet')
    const badge=new Image()
    badge.alt='Add to Apple Wallet'
    badge.onload=()=>{button.classList.add('native-badge');button.replaceChildren(badge)}
    badge.src='/apple-wallet.svg'
  }
  const dismissed='install:'+d.slug
  const installed=navigator.standalone||matchMedia('(display-mode: standalone)').matches
  $('#install').hidden=installed||localStorage.getItem(dismissed)==='1'
  $('#dismiss').onclick=()=>{
    $('#install').hidden=true
    localStorage.setItem(dismissed,'1')
  }
  $('#copy').onclick=async()=>{
    const url=new URL(link,location.origin).href
    try{
      await navigator.clipboard.writeText(url)
      $('#copy span').textContent='Link copied'
      setTimeout(()=>$('#copy span').textContent='Copy my card link',2000)
    }catch{window.prompt('Copy your private card link',url)}
  }
}
function googleWallet(d){
  const add=$('#wallet')
  const ready=(d.wallet||d.walletTest)&&!d.pending
  if(live){
    $('#wallet-hint').textContent=d.pending?'Wallet is syncing. Your checkout QR still works.':
      d.walletTest?'Test only · Use an approved Google account.':''
  }
  add.hidden=!ready
  if(!ready){
    add.removeAttribute('href')
    if(!live){
      $('#open').classList.add('primary')
      $('.actions small').textContent=d.pending?'Your Wallet pass is syncing. Your web card is ready.':'No app needed. Save your card link after opening it.'
    }
    return
  }
  add.href='/c/'+(live?slug:d.token)+'/save'+(d.walletTest?'?wallet=test':'')
  // Keep the accessible text link usable even if the official badge fails to load.
  if(!add.querySelector('img')){
    const badge=new Image()
    badge.alt='Add to Google Wallet'
    badge.onload=()=>{
      add.classList.add('official')
      add.replaceChildren(badge)
    }
    badge.src='/google-wallet.svg'
  }
}
async function start(){
  const initial=document.body.dataset.initial
  data=initial?JSON.parse(initial):await get()
  if(initial){
    delete document.body.dataset.initial
    $('#card-fonts').media='all'
  }
  $('#language').value=localStorage.getItem('language')||'en'
  $('#language').onchange=()=>{localStorage.setItem('language',$('#language').value);location.reload()}
  const flow=document.body.dataset.entry
  if(!live&&flow?.startsWith('ipad-')&&/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1){
    location.replace(flow==='ipad-pass'?'/pass/'+data.token+'.pkpass':'/c/'+data.token)
    return
  }
  info(data)
  if(live){
    showReview(data)
    const style=$('#personal')
    const key='theme:'+data.slug
    style.value=localStorage.getItem(key)||''
    style.onchange=()=>{
      localStorage.setItem(key,style.value)
      draw(mount,appearance(data),true)
    }
  }
  draw(mount,appearance(data),live)
  shine(mount)
  if(!live&&!matchMedia('(prefers-reduced-motion: reduce)').matches)mount.animate([{opacity:0,transform:'translateY(24px) rotate(-7deg)'},{opacity:1,transform:'none'}],{duration:850,easing:'cubic-bezier(.2,.8,.3,1)'})
  if(ios||live)iphone(data)
  if(ios&&live)$('#wallet-panel').hidden=true
  if(!ios){
    $('#shine').hidden=true
    if(!live)$('#open').href='/c/'+data.token
    googleWallet(data)
  }
  translate(data,ios)
  if(live){
    const renderChoices=rewardPicker(slug,async()=>receive(await get()))
    renderChoices(data)
    offline(slug).catch(()=>$('#keep-qr').hidden=true)
    let timer
    $('#make-code').onclick=async()=>{
      clearInterval(timer)
      const out=$('#temporary')
      try{
        const res=await fetch('/api/checkout-code',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:slug})})
        const {code}=await res.json()
        if(!code)throw Error()
        const expires=Date.now()+90000
        function tick(){
          const left=Math.ceil((expires-Date.now())/1000)
          out.textContent=left>0?code+' · '+left+'s':choose('Expired','ಅವಧಿ ಮುಗಿದಿದೆ','समय समाप्त')
          if(left<=0)clearInterval(timer)
        }
        tick();timer=setInterval(tick,1000)
      }catch{out.textContent=choose('Reconnect and try again.','ಮರುಸಂಪರ್ಕಿಸಿ.','फिर से जुड़ें।')}
    }
    function receive(d){
      if(Number(d.updated_at)<Number(data.updated_at))return
      if(!ios&&'wallet' in d&&(d.wallet!==data.wallet||d.walletTest!==data.walletTest||d.pending!==data.pending)){
        googleWallet(d)
        data={...data,wallet:d.wallet,walletTest:d.walletTest,pending:d.pending}
      }
      if(data.reviews!==d.reviews||d.stamps>data.stamps){
        showReview(d,d.stamps>data.stamps&&d.card_number===data.card_number)
        data.reviews=d.reviews
      }
      if(data.stamps===d.stamps&&data.card_number===d.card_number&&data.revision===d.revision&&data.updated_at===d.updated_at&&data.choice?.version===d.choice?.version&&data.choice?.pending===d.choice?.pending)return
      const previous=data
      data=d
      info(d)
      translate(d,ios)
      if(d.card_number!==previous.card_number){
        clearInterval(timer)
        $('#temporary').textContent=''
      }
      renderChoices(d)
      if(d.choice?.pending||previous.choice?.pending||d.choice?.selected!==previous.choice?.selected)
        draw(mount,appearance(d),true)
      else update(mount,appearance(d),appearance(previous))
    }
    function poll(){
      let running=false
      async function refresh(){
        if(running||document.hidden)return
        running=true
        try{receive(await get());if($('#notice').textContent==='Reconnecting to your card.')$('#notice').textContent=''}
        catch{$('#notice').textContent='Reconnecting to your card…'}
        finally{running=false}
      }
      document.addEventListener('visibilitychange',refresh)
      setInterval(refresh,4000)
    }
    if(data.poll||!window.EventSource)return poll()
    const events=new EventSource('/c/'+slug+'/events')
    events.onmessage=e=>receive(JSON.parse(e.data))
    events.onerror=()=>{events.close();poll()}
  }
}
start().catch(()=>$('#notice').textContent='Couldn’t open your card. Enable cookies and refresh.')
