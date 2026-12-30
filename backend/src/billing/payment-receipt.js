import {day} from '../loyalty/business.js'

// A single-page, offline PDF. Only immutable ledger fields appear on the receipt.
// Use the permanent shop slug so changing the display name cannot alter a receipt.
export function receiptPdf(payment){
  const {id,shop_id,amount,method,at,paid_until}=payment
  const ink='0.08 0.23 0.19',muted='0.33 0.4 0.37',white='1 1 1'
  const draw=[]
  function label(x,y,size,value,color=ink,font='F1'){
    const safe=String(value).replace(/[^ -~]/g,'?').replace(/[()\\]/g,'\\$&')
    draw.push(`BT /${font} ${size} Tf ${color} rg ${x} ${y} Td (${safe}) Tj ET`)
  }
  draw.push(ink+' rg 0 690 595 152 re f')
  label(46,775,32,'Phirse',white,'F2')
  label(46,731,13,'PAYMENT RECEIPT',white)
  label(355,731,13,'PH-'+id,white)
  label(46,630,12,'AMOUNT RECEIVED',muted)
  label(46,580,36,'INR '+Number(amount).toLocaleString('en-IN'),ink,'F2')
  const rows=[['Business ID',shop_id],['Recorded on (IST)',day(Number(at))],['Payment method',method],['Paid through',paid_until]]
  rows.forEach(([key,value],i)=>{
    const y=495-i*65
    draw.push('0.84 0.88 0.85 rg 46 '+(y+32)+' 503 1 re f')
    label(46,y,13,key,muted)
    label(223,y,Math.min(14,320/String(value).length),value,ink,'F2')
  })
  label(46,158,14,'Thank you for using Phirse.',ink,'F2')
  label(46,128,11,'This acknowledges a payment recorded by Phirse. It is not a tax invoice.',muted)
  label(46,104,11,'For billing questions, share the receipt number with your provider.',muted)
  const stream=draw.join('\n')+'\n'
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    '<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream'
  ]
  let pdf='%PDF-1.4\n',xref='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'
  objects.forEach((obj,i)=>{
    xref+=String(pdf.length).padStart(10,'0')+' 00000 n \n'
    pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'
  })
  return Buffer.from(pdf+xref+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF\n','ascii')
}
