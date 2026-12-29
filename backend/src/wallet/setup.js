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

async function register(shop){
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
    console.log('Wallet setup: class',options.method,'succeeded')
    return result
  }
  const db=await openDB()
  let template
  try{
    const row=await db.one('SELECT id,name,theme,design,revision FROM shops WHERE id=?',[shop])
    if(!row)throw Error('Unknown shop')
    template=wallet(db).loyaltyClass(row)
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
if(process.env.VERCEL_ENV==='production'&&process.env.GOOGLE_WALLET_SETUP==='true'){
  try{await register(process.env.GOOGLE_WALLET_TEST_SHOP)}
  catch(error){
    const reason=error.response?.data?.error?.details?.[0]?.reason
    // Credential-bearing auth errors must never reach the build log.
    const allowed=['SERVICE_DISABLED','IAM_PERMISSION_DENIED','ACCESS_TOKEN_SCOPE_INSUFFICIENT',
      'ENOTFOUND','EAI_AGAIN','ECONNRESET','ETIMEDOUT','ERR_INVALID_ARG_TYPE','ERR_OSSL_UNSUPPORTED',
      'invalid_grant','invalid_client','unauthorized_client','Class mismatch','Class is not ready']
    const label=[reason,error.code,error.cause?.code,error.response?.data?.error,error.message].find(k=>allowed.includes(k))
    console.error('Wallet setup failed',Number(error.response?.status)||0,
      label||(error instanceof TypeError?'type error':'unrecognized configuration or transport error'))
    process.exitCode=1
  }
}
