import z from 'zod'
import {validReviewUrl} from '../../../frontend/public/js/reviews/review-link.js'

// Accept only direct review forms. Never follow shorteners or arbitrary Maps links.
export const reviewUrl=z.string().trim().max(400).refine(validReviewUrl)
const mode=z.enum(['loyalty','both','reviews'])
export const reviewSettings=z.strictObject({mode,url:reviewUrl.or(z.literal(''))})
  .refine(d=>d.mode==='loyalty'||!!d.url)
export const reviewEdit=z.strictObject({mode:mode.optional(),url:reviewUrl.or(z.literal('')),version:z.number().int().nonnegative()})

// The studio table stores one configuration and up to three counter rows per business.
// Namespaced IDs cannot collide with UUIDs used by templates or design history.
export const reviewModeSQL="(SELECT name FROM studio WHERE id='review:' || s.id AND shop_id=s.id AND kind='review-settings')"
export async function reviewsOnly(q,id){
  return !!await q.one("SELECT id FROM studio WHERE id=? AND shop_id=? AND kind='review-settings' AND name='reviews'",['review:'+id,id])
}
export async function saveReviews(q,id,{mode,url},version=0){
  await q.all(`INSERT INTO studio(id,kind,name,shop_id,payload,at) VALUES(?,'review-settings',?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name,payload=excluded.payload,at=excluded.at`,
    ['review:'+id,mode,id,url,Math.max(Date.now(),version+1)])
}
export async function attachReviews(db,shops,scope){
  const rows=await db.all("SELECT shop_id,kind,name,payload,at FROM studio WHERE kind IN ('review-settings','review-count')"+(scope.length?' AND shop_id=?':''),scope)
  const cafes=new Map(shops.map(s=>[s.id,s]))
  for(const s of shops)s.reviews={mode:'loyalty',url:'',version:0,counts:{qr:0,nfc:0,card:0}}
  for(const row of rows){
    const r=cafes.get(row.shop_id)?.reviews
    if(!r)continue
    if(row.kind==='review-settings')Object.assign(r,{mode:row.name,url:row.payload,version:Number(row.at)})
    else if(Object.hasOwn(r.counts,row.name))r.counts[row.name]=Number(row.payload)
  }
}
export function incrementOpens(db,id,source){
  return db.all(`INSERT INTO studio(id,kind,name,shop_id,payload,at) VALUES(?,'review-count',?,?,'1',?)
    ON CONFLICT(id) DO UPDATE SET payload=CAST(CAST(studio.payload AS bigint)+1 AS text),at=excluded.at`,
    ['review-count:'+source+':'+id,source,id,Date.now()])
}
