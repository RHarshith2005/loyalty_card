export function csv(rows){
  return '\uFEFF'+rows.map(row=>row.map(value=>{
    let s=String(value??'').replace(/[\r\n\t]/g,' ')
    if(/^[\s\u0000-\u001f]*[=+@\-＝＋－＠]/u.test(s))s="'"+s
    return '"'+s.replaceAll('"','""')+'"'
  }).join(',')).join('\r\n')
}
