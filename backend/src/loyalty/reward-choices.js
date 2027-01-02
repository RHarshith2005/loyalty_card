import z from 'zod'
import {digest,newId} from '../auth/tokens.js'
import {effective} from './program.js'

// Private, namespaced documents use the existing tenant-scoped studio store.
// Public design IDs are UUIDs. These IDs never enter the design library or URLs.
const menuKey=shop=>'menu:'+shop
const cycleKey=c=>'pick:'+c.id+':'+c.card_number
const item=z.strictObject({
  id:z.uuid(),name:z.string().trim().min(1).max(40).regex(/^[^\u0000-\u001f\u007f]+$/),
  goal:z.number().int().min(3).max(12),enabled:z.boolean(),
  photo:z.string().regex(/^[a-f0-9]{32}$/).optional(),upload:z.string().max(90000).regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/).optional()
})
export const rewardMenu=z.strictObject({enabled:z.boolean(),items:z.array(item).max(8)})
  .refine(m=>!m.enabled||m.items.some(i=>i.enabled))
  .refine(m=>new Set(m.items.map(i=>i.id)).size===m.items.length)
  .refine(m=>new Set(m.items.map(i=>i.name.toLowerCase())).size===m.items.length)

export const menuSQL="(SELECT m.payload FROM studio m WHERE m.id='menu:'||s.id AND m.kind='reward-menu' AND m.shop_id=s.id)"
export const pickSQL="(SELECT p.payload FROM studio p WHERE p.id='pick:'||c.id||':'||c.card_number AND p.shop_id=c.shop_id AND p.kind IN ('reward-pick','reward-wait'))"
export const readMenu=value=>value?JSON.parse(value):{enabled:false,items:[]}
export const readPick=value=>value?JSON.parse(value):null
export function rewardState(card,menu,pick,rules){
  const done=rules.repeat===false&&card.completed_count>0
  const chosen=pick?.name?pick:null
  const pending=!done&&menu.enabled&&!chosen&&(!card.stamps||pick?.waiting===true)
  return {chosen,pending,done}
}
export function personalCard(row,customer=false){
  if(!row)return
  const {reward_menu,reward_pick,binding_id,...fields}=row
  const card=effective(fields)
  const rules=JSON.parse(row.rules||'{}')
  const menu=readMenu(reward_menu),pick=readPick(reward_pick)
  const {chosen,pending,done}=rewardState(card,menu,pick,rules)
  if(chosen){
    card.goal=chosen.goal
    card.reward_text=chosen.name
  }else if(pending){
    card.reward_text='Choose your reward'
    card.goal=Math.max(...menu.items.filter(i=>i.enabled).map(i=>i.goal))
  }
  if(customer){
    const editable=!done&&menu.enabled&&(pending||(!card.stamps&&!chosen?.locked))
    if(chosen||pending){
      card.choice={
        pending,selected:chosen?.id||null,
        items:editable?menu.items.filter(i=>i.enabled):[],
        version:editable?digest(JSON.stringify([row.slug,binding_id,row.card_number,String(row.updated_at),menu.version,pick?.nonce])):null
      }
    }
  }else if(done){
    card.complete=true
    card.reward_text='Program complete'
  }else if(pending){
    card.chooseNext=true
  }
  return card
}
export async function saveMenu(q,shop,menu,old,photos){
  const now=Date.now()
  for(const i of menu.items){
    if(i.upload){
      const photo=newId()
      await q.all("INSERT INTO studio(id,kind,name,shop_id,payload,at) VALUES(?,'reward-photo','Photo',?,?,?)",
        ['photo:'+photo,shop,photos.get(i.id),now])
      delete i.upload
      i.photo=photo
    }
  }
  for(const i of old.items)if(i.photo&&!menu.items.some(n=>n.photo===i.photo))
    await q.all("DELETE FROM studio WHERE id=? AND shop_id=? AND kind='reward-photo'",['photo:'+i.photo,shop])
  await q.all(`INSERT INTO studio(id,kind,name,shop_id,payload,at) VALUES(?,'reward-menu','Rewards',?,?,?)
    ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,at=excluded.at`,
    [menuKey(shop),shop,JSON.stringify({...menu,version:newId()}),now])
}
export async function loadMenu(q,shop){
  return readMenu((await q.one("SELECT payload FROM studio WHERE id=? AND shop_id=? AND kind='reward-menu'",[menuKey(shop),shop]))?.payload)
}
export async function writePick(q,card,pick){
  await q.all(`INSERT INTO studio(id,kind,name,shop_id,payload,at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,name=excluded.name,payload=excluded.payload,at=excluded.at`,
    [cycleKey(card),pick.waiting?'reward-wait':'reward-pick',pick.name||'Pending',card.shop_id,JSON.stringify(pick),Date.now()])
}
export async function recordChoice(q,card,chosen,action){
  if(chosen&&action==='redeem'){
    await q.all("UPDATE studio SET kind='reward-used',at=? WHERE id=? AND shop_id=? AND kind='reward-pick'",
      [Date.now(),cycleKey(card),card.shop_id])
  }else if(chosen&&!chosen.locked){
    await writePick(q,card,{...chosen,locked:true})
  }else if(!chosen){
    await q.all("DELETE FROM studio WHERE id=? AND shop_id=? AND kind='reward-wait'",[cycleKey(card),card.shop_id])
  }
}
export async function rewardReports(db,scope){
  const rows=await db.all(`SELECT shop_id,name,count(*) AS selected,
    sum(CASE WHEN kind='reward-used' THEN 1 ELSE 0 END) AS redeemed FROM studio
    WHERE kind IN ('reward-pick','reward-used') ${scope.length?'AND shop_id=?':''}
    GROUP BY shop_id,name ORDER BY selected DESC,name`,scope)
  const reports=new Map()
  for(const row of rows){
    if(!reports.has(row.shop_id))reports.set(row.shop_id,[])
    const list=reports.get(row.shop_id)
    if(list.length<30)list.push({name:row.name,selected:Number(row.selected),redeemed:Number(row.redeemed)})
  }
  return reports
}
