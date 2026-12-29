// An explicit production setup run registers just the public café template.
// Never issue customer passes or overwrite an existing class during deployment.
export async function ensureClass(request,template){
  const url='https://walletobjects.googleapis.com/walletobjects/v1/loyaltyClass'
  const read=async()=> (await request({method:'GET',url:url+'/'+template.id})).data
  let current
  try{current=await read()}
  catch(error){
    if(error.response?.status!==404)throw error
    try{await request({method:'POST',url,data:template})}
    catch(conflict){if(conflict.response?.status!==409)throw conflict}
    current=await read()
  }
  if(current.id!==template.id||current.programName!==template.programName)throw Error('Class mismatch')
  // The API supports both legacy "approved" and the current enum.
  return current.reviewStatus==='approved'?'APPROVED':current.reviewStatus
}

// Explicit, repeatable maintenance for the configured test cafe. Only upgrade
// artwork already served by this app. Never create passes or rewrite balances.
export async function refreshArtwork(request,template,passes){
  const base='https://walletobjects.googleapis.com/walletobjects/v1/'
  const classUrl=base+'loyaltyClass/'+template.id
  const read=async url=>(await request({method:'GET',url})).data
  const current=await read(classUrl)
  if(current.id!==template.id||current.programName!==template.programName||
     current.reviewStatus?.toUpperCase()!=='APPROVED')throw Error('Class mismatch')
  const logo=template.programLogo
  if(current.programLogo?.sourceUri?.uri!==logo.sourceUri.uri){
    await request({method:'PATCH',url:classUrl,data:{programLogo:logo,reviewStatus:'UNDER_REVIEW'}})
    const after=await read(classUrl)
    if(after.programLogo?.sourceUri?.uri!==logo.sourceUri.uri||after.reviewStatus?.toUpperCase()!=='APPROVED')
      throw Error('Class is not ready')
  }
  let verified=0
  for(const pass of passes){
    if(pass.classId!==template.id)throw Error('Class mismatch')
    const url=base+'loyaltyObject/'+pass.id
    let saved
    try{saved=await read(url)}
    catch(error){if(error.response?.status===404)continue;throw error}
    if(saved.id!==pass.id||saved.classId!==template.id)throw Error('Class mismatch')
    const uri=pass.heroImage.sourceUri.uri
    const old=saved.heroImage?.sourceUri?.uri
    if(old!==uri){
      // Skip concurrent purchases and any unrelated custom artwork.
      if(old+'&art=2'!==uri)continue
      await request({method:'PATCH',url,data:{heroImage:pass.heroImage}})
      if((await read(url)).heroImage?.sourceUri?.uri!==uri)throw Error('Artwork mismatch')
    }
    verified++
  }
  return verified
}

async function register(shop,refresh){
  if(!/^[a-z0-9-]{1,48}$/.test(shop)||shop!==process.env.GOOGLE_WALLET_TEST_SHOP)throw Error('Invalid setup shop')
  const {openDB}=await import('../database/db.js')
  const {wallet}=await import('./wallet.js')
  const {googleSettings}=await import('./google-settings.js')
  const {GoogleAuth}=await import('google-auth-library')
  const {GOOGLE_ISSUER_ID:issuer,GOOGLE_SERVICE_ACCOUNT_JSON:json,PUBLIC_URL:origin}=process.env
  const credentials=googleSettings(issuer,json,origin)
  if(!credentials)throw Error('Wallet is disabled')
  const auth=new GoogleAuth({credentials,scopes:['https://www.googleapis.com/auth/wallet_object.issuer']})
  const client=await auth.getClient()
  const request=async options=>{
    const result=await client.request({...options,timeout:12000,retry:false})
    if(!refresh)console.log('Wallet setup: class',options.method,'succeeded')
    return result
  }
  const db=await openDB()
  let template
  try{
    const row=await db.one('SELECT id,name,theme,design,revision,goal,reward_text FROM shops WHERE id=?',[shop])
    if(!row)throw Error('Unknown shop')
    const w=wallet(db)
    template=w.loyaltyClass(row)
    if(refresh){
      const cards=await db.all('SELECT id,shop_id,stamps,card_number,state,valid_until,completed_count FROM cards WHERE shop_id=? LIMIT 26',[shop])
      if(cards.length>25)throw Error('Test shop too large')
      const verified=await refreshArtwork(request,template,cards.map(c=>w.object(row,c)))
      console.log('Wallet setup: verified approved logo and pass artwork count',verified)
      return
    }
  }finally{await db.close()}
  console.log('Wallet setup: checking issuer access')
  const status=await ensureClass(request,template)
  if(status!=='APPROVED'){
    console.error('Wallet setup: class status',
      ['UNDER_REVIEW','underReview','DRAFT','draft','REJECTED','rejected'].includes(status)?status:'unknown')
    throw Error('Class is not ready')
  }
  console.log('Wallet setup: verified APPROVED class')
}
const mode=process.env.GOOGLE_WALLET_SETUP
if(process.env.VERCEL_ENV==='production'&&['true','refresh-art-v2'].includes(mode)){
  try{await register(process.env.GOOGLE_WALLET_TEST_SHOP,mode==='refresh-art-v2')}
  catch(error){
    const reason=error.response?.data?.error?.details?.[0]?.reason
    // Credential-bearing auth errors must never reach the build log.
    const allowed=['SERVICE_DISABLED','IAM_PERMISSION_DENIED','ACCESS_TOKEN_SCOPE_INSUFFICIENT',
      'ENOTFOUND','EAI_AGAIN','ECONNRESET','ETIMEDOUT','ERR_INVALID_ARG_TYPE','ERR_OSSL_UNSUPPORTED',
      'invalid_grant','invalid_client','unauthorized_client','Class mismatch','Class is not ready','Artwork mismatch']
    const label=[reason,error.code,error.cause?.code,error.response?.data?.error,error.message].find(k=>allowed.includes(k))
    console.error('Wallet setup failed',Number(error.response?.status)||0,
      label||(error instanceof TypeError?'type error':'unrecognized configuration or transport error'))
    process.exitCode=1
  }
}
