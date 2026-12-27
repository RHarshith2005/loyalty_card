export const deadline=(days,now=Date.now())=>days?now+days*86400000:null
// A deadline is captured when progress is earned. Editing rules does not backdate it.
export function effective(card,now=Date.now()){
  if(!card?.valid_until||Number(card.valid_until)>now)return card
  return {...card,stamps:0,state:'active',valid_until:null,last_stamp_at:null}
}
