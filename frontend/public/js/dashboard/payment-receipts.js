export async function downloadReceipt(btn,role){
  const id=btn.dataset.receipt
  btn.disabled=true
  try{
    const res=await fetch('/api/admin/receipts/'+encodeURIComponent(id),{headers:{'X-Portal':role}})
    if(!res.ok||!res.headers.get('content-type')?.includes('application/pdf'))throw Error()
    const a=document.createElement('a')
    a.href=URL.createObjectURL(await res.blob())
    a.download='Phirse-PH-'+id+'.pdf'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }catch{alert('Could not download this receipt. Refresh the dashboard and try again.')}
  finally{btn.disabled=false}
}
