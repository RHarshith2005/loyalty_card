import {reviewModeSQL} from '../reviews/review-settings.js'
import z from 'zod'
import sharp from 'sharp'
import {randomUUID} from 'node:crypto'
import {protect} from '../auth/identity.js'
import {lifecycle} from '../loyalty/business.js'
import {report} from './team.js'
import {slug} from './staff.js'
import {readFileSync} from 'node:fs'
import {render} from '../render.js'

const directory=readFileSync(new URL('../../../frontend/views/businesses.html',import.meta.url),'utf8')
const listing=readFileSync(new URL('../../../frontend/views/business.html',import.meta.url),'utf8')

const short=z.string().trim().max(100)
const link=z.union([z.literal(''),z.url({protocol:/^https?$/}).max(400)])
export const profile=z.object({
  category:short,owner:short,email:z.union([z.literal(''),z.email().max(180)]),
  phone:short,website:link,instagram:link,maps:link,gst:short,
  branches:z.array(short.min(1)).max(100),notes:z.string().trim().max(1500),
  listed:z.boolean()
}).strict().partial()
const color=z.string().regex(/^#[0-9a-f]{6}$/i)
export const design=z.object({
  surface:z.enum(['classic','solid','gradient']),background:color,accent:color,ink:color,
  type:z.enum(['serif','sans','mono']),shape:z.enum(['circle','square','ticket']),
  icon:z.enum(['initial','star','heart','cup','slice','flower','drop','check','scissors']),
  layout:z.enum(['centre','left','minimal']),tagline:z.string().trim().max(40),
  conditions:z.string().trim().max(500)
}).strict().partial()
const days=z.number().int().min(0).max(3650)
export const rules=z.object({
  minimum:z.number().int().min(0).max(1000000),welcome:z.number().int().min(0).max(5),
  stampDays:days,rewardDays:days,repeat:z.boolean()
}).strict().partial()
export const artwork=z.string().max(570000).nullable()
async function raster(data,max){
  const [prefix,encoded,extra]=data.split(',')
  const mime=/^data:image\/(png|jpeg|webp);base64$/.exec(prefix)?.[1]
  if(!mime||!encoded||extra!==undefined)return null
  const bytes=Buffer.from(encoded,'base64')
  if(bytes.length>max||bytes.toString('base64')!==encoded)return null
  const image=sharp(bytes,{limitInputPixels:16000000,failOn:'warning'})
  const meta=await image.metadata()
  if(meta.format!==mime||(meta.pages||1)!==1||meta.width>8192||meta.height>8192)return null
  return image
}
export async function rewardPhoto(data){
  try{
    const image=await raster(data,65536)
    if(!image)return null
    const bytes=await image.rotate().resize(192,192).webp({quality:80}).toBuffer()
    return bytes.length<=65536?bytes.toString('base64'):null
  }catch{return null}
}
export async function decodeLogo(data) {
  try {
    const src=await raster(data,1048576)
    if(!src)return null
    const image=await src.rotate().resize(466,466,{fit:'contain',background:'#ffffff00'}).extend({top:97,left:97,bottom:97,right:97,background:'#ffffff00'}).png().toBuffer()
    return 'data:image/png;base64,'+image.toString('base64')
  } catch {return null}
}
export async function decodeArt(data){
  try{
    const image=await raster(data,409600)
    if(!image)return null
    const result=await image.rotate().resize(1160,732).webp({quality:80}).toBuffer()
    if(result.length>409600)return null
    return 'data:image/webp;base64,'+result.toString('base64')
  }catch{return null}
}
export const unpack=v=>JSON.parse(v||'{}')
export async function archive(q,shop){
  const payload={design:unpack(shop.design),theme:shop.theme,accent_word:shop.accent_word,
    artwork:shop.artwork||'',logo:shop.logo_url||''}
  await q.all("INSERT INTO studio(id,kind,name,shop_id,payload,at) VALUES(?,'history',?,?,?,?)",
    [randomUUID(),'Revision '+shop.revision,shop.id,JSON.stringify(payload),Date.now()])
  await q.all("DELETE FROM studio WHERE kind='history' AND shop_id=? AND id NOT IN (SELECT id FROM studio WHERE kind='history' AND shop_id=? ORDER BY at DESC LIMIT 10)",[shop.id,shop.id])
}
export function studio(app,db,form){
  const gate=protect(db,true)
  const draft=form.omit({pin:true,original:true,draft:true,revision:true,restore:true}).partial()
  const template=form.pick({design:true,theme:true,goal:true,reward_text:true,cooldown_minutes:true,artwork:true}).partial()
  app.post('/api/studio',gate,async(req,res)=>{
    const {id,kind,name,payload}=z.object({id:z.uuid().optional(),kind:z.enum(['draft','template']),
      name:short.min(1),payload:z.unknown()}).strict().parse(req.body)
    const item=(kind==='draft'?draft:template).parse(payload)
    for(const [name,decode] of [['artwork',decodeArt],['logo',decodeLogo]]){
      if(!item[name])continue
      item[name]=await decode(item[name])
      if(!item[name])return res.status(400).json({error:'Choose a valid PNG, JPEG or WebP image.'})
    }
    for(const reward of item.menu?.items||[]){
      if(reward.photo)return res.status(400).json({error:'Upload a new photo for this draft.'})
      if(!reward.upload)continue
      const photo=await rewardPhoto(reward.upload)
      if(!photo)return res.status(400).json({error:'Choose a valid reward photo.'})
      reward.upload='data:image/webp;base64,'+photo
    }
    const key=id||randomUUID()
    const data=JSON.stringify(item)
    const saved=id?await db.one('UPDATE studio SET payload=?,name=?,at=? WHERE id=? AND kind=? RETURNING id',[data,name,Date.now(),id,kind]):
      await db.one('INSERT INTO studio(id,kind,payload,name,at) VALUES(?,?,?,?,?) RETURNING id',[key,kind,data,name,Date.now()])
    if(!saved)return res.sendStatus(404)
    res.json(saved)
  })
  app.get('/api/studio/:id',gate,async(req,res)=>{
    const row=await db.one('SELECT * FROM studio WHERE id=?',[z.uuid().parse(req.params.id)])
    if(!row)return res.sendStatus(404)
    res.json({...row,payload:unpack(row.payload)})
  })
  app.post('/api/studio/:id/remove',gate,async(req,res)=>{
    await db.all("DELETE FROM studio WHERE id=? AND kind IN ('draft','template')",[z.uuid().parse(req.params.id)])
    res.sendStatus(204)
  })
  app.get('/api/hq/:id/insights',gate,async(req,res)=>{
    const id=slug.parse(req.params.id)
    if(!await db.one('SELECT id FROM shops WHERE id=?',[id]))return res.sendStatus(404)
    const team=await db.all(`SELECT id,name,branch,enabled,
      (SELECT count(*) FROM stamp_log WHERE shop_id=? AND cashier_id=c.id AND action='stamp' AND undone=0) AS stamps
      FROM cashiers c WHERE shop_id=? ORDER BY enabled DESC,name`,[id,id])
    const events=await db.all('SELECT event,at FROM audit_log WHERE shop_id=? ORDER BY id DESC LIMIT 25',[id])
    const log=await db.all(`SELECT action,at,reason,undone,(SELECT name FROM cashiers WHERE shop_id=? AND id=cashier_id) AS cashier
      FROM stamp_log WHERE shop_id=? ORDER BY id DESC LIMIT 50`,[id,id])
    const cards=await db.all('SELECT created_at,last_stamp_at,stamps,state,valid_until,completed_count FROM cards WHERE shop_id=? ORDER BY created_at DESC LIMIT 100',[id])
    const history=await db.all("SELECT id,name,at FROM studio WHERE kind='history' AND shop_id=? ORDER BY at DESC",[id])
    res.json({team,events,log,cards,history,reports:[await report(db,id,7),await report(db,id,30)]})
  })
  app.get('/img/background/:id.webp',async(req,res)=>{
    const row=await db.one('SELECT artwork FROM shops WHERE id=?',[req.params.id])
    if(!row?.artwork)return res.sendStatus(404)
    res.type('webp').set('Cache-Control','public,max-age=300').send(Buffer.from(row.artwork.split(',')[1],'base64'))
  })
  app.get('/businesses',async(req,res)=>{
    const shops=await db.all(`SELECT id,name,address,profile,manual,trial_end,paid_until,grace,goal,reward_text FROM shops s WHERE COALESCE(${reviewModeSQL},'loyalty')<>'reviews' ORDER BY name`)
    const rows=shops.filter(s=>unpack(s.profile).listed&&!lifecycle(s).blocked)
    const html=rows.map(({name,address,reward_text,goal,id})=>render(listing,{name,address,reward_text,goal,id})).join('')
    res.send(directory.replace('{{listings}}',()=>html||'No public listings yet.'))
  })
}
