import {spawnSync} from 'node:child_process'
import {readdirSync} from 'node:fs'
if(process.env.VERCEL_ENV!=='preview')throw Error('Checks require preview')
const options={env:{PATH:process.env.PATH,HOME:'/tmp',NODE_ENV:'test'},encoding:'utf8',timeout:180000,maxBuffer:10000000}
for(const args of [['backend/scripts/check.js'],['--test','--test-reporter=tap','--test-concurrency=2',...readdirSync('backend/tests').filter(p=>p.endsWith('.test.js')).map(p=>'backend/tests/'+p)]]){
 const p=spawnSync(process.execPath,args,options)
 const out=(p.stdout||'')+'\n'+(p.stderr||'')
 for(const line of out.split(/\r?\n/)){
   const str=line.trim()
   if(/^(not ok |# (tests|pass|fail|skipped|cancelled) |SyntaxError|# Error: Cannot find|# Error \[ERR_|error: '[a-zA-Z ]+'$|code: '|expected: [0-9]+$|actual: [0-9]+$|at TestContext|Syntax, dependency)/.test(str))console.log('TEST '+str.slice(0,138))
 }
 console.log('TEST status '+p.status+' '+(p.error?.code||''))
 if(p.status!==0)process.exit(1)
}
