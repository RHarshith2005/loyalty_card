import {digest,equal} from './tokens.js'
import {cookie} from '../config.js'

// A remembered device gets a separate lane, never a login or an IP-limit exemption.
const marker=s=>digest('counter:'+s.id+':'+s.pin_hash)
export function remember(res,s){
  res.cookie('known_'+s.id,marker(s),{...cookie,maxAge:30*86400000})
}
export async function admit(db,s,known='',now=Date.now()){
  if(equal(known,marker(s)))return true
  const bucket=digest('counter-limit:'+s.id)
  const row=await db.one(`INSERT INTO rate_buckets(bucket,hits,expires) VALUES(?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN rate_buckets.expires<=? THEN 1 ELSE rate_buckets.hits+1 END,
    expires=CASE WHEN rate_buckets.expires<=? THEN excluded.expires ELSE rate_buckets.expires END RETURNING hits`,
    [bucket,now+900000,now,now])
  if(row.hits<=15)return true
  const delay=row.hits>35?30000:10000
  return !!await db.one(`INSERT INTO rate_buckets(bucket,hits,expires) VALUES(?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET expires=excluded.expires WHERE rate_buckets.expires<=? RETURNING hits`,
    [bucket+'-slow',now+delay,now])
}
