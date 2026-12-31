import '../config.js'
import * as Sentry from '@sentry/node'
import {waitUntil} from '@vercel/functions'
import {validReport} from './browser-report.js'

// Express route templates are defined by the app. Never fall back to a raw URL,
// since paths can contain membership tokens, device IDs or staff links.
function operation(req){
  const route=req?.route?.path
  return typeof route==='string'&&/^\/[a-zA-Z0-9/:._-]{0,100}$/.test(route)&&
    ['GET','HEAD','POST','DELETE','PUT','PATCH'].includes(req.method)?
    req.method+' '+route:'Phirse request'
}
function safeFrames(value){
  return (value?.stacktrace?.frames||[]).flatMap(frame=>{
    const file=frame.filename?.replaceAll('\\','/').match(/(?:^|\/)(backend\/src\/(?:[\w-]+\/)*[\w-]+\.js)$/)
    if(!file)return []
    return [{filename:file[1],in_app:true,lineno:frame.lineno,colno:frame.colno,
      function:/^[a-zA-Z_][\w. ]{0,60}$/.test(frame.function||'')?frame.function:'<anonymous>'}]
  })
}

let client
export function startMonitoring(env,transport){
  if(!env.SENTRY_DSN||client)return client
  const production=env.VERCEL_ENV==='production'||env.NODE_ENV==='production'
  const environment=production?'production':env.VERCEL_ENV==='preview'?'preview':'development'
  const sha=env.VERCEL_GIT_COMMIT_SHA||env.SENTRY_RELEASE||''
  const release=/^[a-f0-9]{7,64}$/.test(sha)?sha:undefined
  // Rebuild both event types from an allowlist. No request, body, headers, user,
  // breadcrumbs, locals, DB text, source context, original messages or child spans.
  function common(e){
    const trace=e.contexts?.trace
    const contexts=trace?{trace:{trace_id:trace.trace_id,span_id:trace.span_id,op:'http.server',status:trace.status}}:{}
    return {event_id:e.event_id,platform:'node',timestamp:e.timestamp,environment,release,contexts}
  }
  client=Sentry.initWithoutDefaultIntegrations({
    dsn:env.SENTRY_DSN,environment,release,sendDefaultPii:false,sendClientReports:false,
    tracePropagationTargets:[],maxBreadcrumbs:0,traceLifecycle:'static',
    tracesSampleRate:production?0.05:1,
    // Node's default unhandled rejection policy also reaches uncaughtException.
    // Never log the original failure to stdout or stderr during shutdown.
    integrations:[Sentry.onUncaughtExceptionIntegration({onFatalError:async()=>{
      console.error('Unexpected server failure')
      const deadline=setTimeout(()=>process.exit(1),2000)
      try{await client?.flush(1500)}finally{
        clearTimeout(deadline)
        process.exit(1)
      }
    }})],
    ...(transport?{transport}:{}),
    beforeSend(e){
      const report=e.extra?.browserReport
      if(validReport(report)){
        const {file,kind,line,column}=report
        const frame={filename:'frontend/public/'+file,in_app:true}
        if(line)frame.lineno=line
        if(column)frame.colno=column
        return {...common(e),platform:'javascript',level:'error',transaction:'Browser '+file,
          fingerprint:['browser',file,kind],tags:{source:'browser'},
          exception:{values:[{type:kind,value:'Browser failure in '+file,stacktrace:{frames:[frame]}}]}}
      }
      const original=e.exception?.values?.at(-1)
      const frames=safeFrames(original)
      const type=['TypeError','RangeError','SyntaxError','ReferenceError','AggregateError'].includes(original?.type)?original.type:'Error'
      const action=e.tags?.operation||'Server process'
      return {...common(e),level:e.level==='fatal'?'fatal':'error',transaction:action,
        exception:{values:[{type,value:'Phirse failure in '+action,stacktrace:{frames},
          mechanism:{type:'generic',handled:original?.mechanism?.handled!==false}}]}}
    },
    beforeSendTransaction(e){
      return {...common(e),type:'transaction',transaction:e.transaction,
        transaction_info:{source:'route'},start_timestamp:e.start_timestamp,spans:[]}
    }
  })
  return client
}

if(process.env.SENTRY_DSN&&!process.env.NODE_TEST_CONTEXT){
  try{startMonitoring(process.env)}catch{console.warn('Server monitoring failed to start.')}
}

function deliver(){
  if(process.env.VERCEL==='1'&&client){
    waitUntil(client.flush(1800).catch(()=>false))
  }
}
export function reportBrowserFailure(report){
  if(!client||!validReport(report))return
  Sentry.captureEvent({message:'Browser failure',extra:{browserReport:report}})
  deliver()
}
export function traceRequest(req,res,next){
  if(!client)return next()
  return Sentry.withIsolationScope(()=>Sentry.startSpanManual({
    name:'Phirse request',op:'http.server',forceTransaction:true
  },span=>{
    let ended=false
    function finish(){
      if(ended)return
      ended=true
      Sentry.updateSpanName(span,operation(req))
      span.setStatus(Sentry.getSpanStatusFromHttpCode(res.statusCode))
      const sampled=span.isRecording()
      span.end()
      if(sampled||res.statusCode>=500)deliver()
    }
    res.once('finish',finish)
    res.once('close',finish)
    next()
  }))
}

export function reportFailure(error,req,stage){
  if(!client)return
  const action=stage==='startup'?'Database startup':operation(req)
  Sentry.captureException(error,{tags:{operation:action}})
  if(stage==='startup'||req?.res?.headersSent||!Sentry.getActiveSpan())deliver()
}
