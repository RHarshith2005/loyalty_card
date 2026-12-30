import {audit,lock} from '../loyalty/business.js'
import {slug} from '../routes/slug.js'
import {reviewUrl,reviewEdit,saveReviews,incrementOpens} from './review-settings.js'

// Mounted after the dashboard's session and CSRF middleware.
export function reviewRoutes(app,db){
  app.post('/api/admin/reviews/:id',async(req,res)=>{
    const id=slug.parse(req.params.id)
    const data=reviewEdit.safeParse(req.body)
    if(!data.success)return res.status(400).json({error:'Copy the direct link from Google Business Profile → Read reviews → Get more reviews.'})
    const {mode,url,version}=data.data
    if(!req.operator&&(id!==req.owned||mode!==undefined))return res.sendStatus(403)
    const status=await db.tx(async q=>{
      if(!await q.one('SELECT id FROM shops WHERE id=?'+lock(db),[id]))return 404
      const row=await q.one("SELECT name,at FROM studio WHERE id=? AND shop_id=? AND kind='review-settings'",['review:'+id,id])
      const next=mode??row?.name??'loyalty'
      if(!req.operator&&next==='loyalty')return 403
      if(Number(row?.at||0)!==version)return 409
      if(!url&&next!=='loyalty')return 400
      await saveReviews(q,id,{mode:next,url},version)
      await audit(q,'Google review settings updated',id,req.operator?'provider':'owner')
      return 204
    })
    if(status===409)return res.status(409).json({error:'These settings changed. Reload before saving.'})
    if(status===400)return res.status(400).json({error:'Add the Google review link before enabling reviews.'})
    res.sendStatus(status)
  })

  app.get('/review/:id/:source',async(req,res)=>{
    const {id,source}=req.params
    res.set({'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Cache-Control':'private, no-store'})
    if(!slug.safeParse(id).success||!['qr','nfc','card'].includes(source))return res.sendStatus(404)
    const row=await db.one(`SELECT r.payload FROM studio r JOIN shops s ON s.id=r.shop_id
      WHERE r.id=? AND s.id=? AND s.manual IS NULL AND r.kind='review-settings' AND r.name IN ('reviews','both')`,['review:'+id,id])
    const target=reviewUrl.safeParse(row?.payload)
    if(!target.success)return res.status(404).type('text').send('This review link is unavailable. Please ask the café for its current link.')
    const preview=/bot|crawler|spider|preview|unfurl|whatsapp|telegram|facebookexternalhit|slurp/i.test(req.get('user-agent')||'')||
      /prefetch|preview|prerender/i.test([req.get('purpose'),req.get('sec-purpose'),req.get('x-purpose')].join(' '))
    if(req.method==='GET'&&!preview){
      // No card tokens, device IDs, IP addresses or review content in the counters.
      await incrementOpens(db,id,source).catch(()=>console.warn('Review counter unavailable'))
    }
    res.redirect(302,target.data)
  })
}
