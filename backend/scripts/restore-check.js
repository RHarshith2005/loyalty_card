// A disposable database must be explicitly named. Never clean or overwrite an existing database.
import {execFileSync} from 'node:child_process'
import {mkdirSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const {SOURCE_SERVICE:source,RESTORE_SERVICE:target}=process.env
if(!source||!target||source===target||![source,target].every(v=>/^[a-zA-Z0-9_-]{1,60}$/.test(v)))throw Error('Set distinct SOURCE_SERVICE and RESTORE_SERVICE in your PostgreSQL service configuration.')
const run=(service,cmd,...args)=>execFileSync(cmd,args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],env:{...process.env,PGSSLMODE:'verify-full',PGSERVICE:service,PGCONNECT_TIMEOUT:'12'}}).trim()
const sql=(service,statement)=>run(service,'psql','-X','-At','-v','ON_ERROR_STOP=1','-c',statement)
const tables=['shops','cards','stamp_log','wallet_jobs','apple_clock','apple_devices','apple_registrations',
 'apple_jobs','rate_buckets','sessions','used_codes','audit_log','payments','cashiers','checkout_codes','studio']
const check="select (select max(version) from phirse.noor_migrations),"+tables.map(table=>'(select count(*) from phirse.'+table+')').join(',')
try{
 if(sql(target,"select to_regnamespace('phirse') is null")!=='t')throw Error()
 if(sql(target,"select count(*) from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p','v')")!=='0')throw Error()
 mkdirSync('backend/data/backups',{recursive:true,mode:0o700})
 const file='backend/data/backups/'+randomUUID()+'.dump'
 const expected=sql(source,check)
 run(source,'pg_dump','--schema=phirse','--format=custom','--no-owner','--no-acl','--file='+file)
 run(target,'pg_restore','--dbname=service='+target,'--single-transaction','--exit-on-error','--no-owner','--no-acl',file)
 if(sql(target,check)!==expected)throw Error()
 console.log('Restore verified against the migration version and all sixteen data counts. Private backup at '+file)
}catch{console.error('Restore check incomplete. Check the empty target, client tools, permissions and concurrent writes.');process.exitCode=1}
