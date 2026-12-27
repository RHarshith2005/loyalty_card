// Print the same schema that the normal Postgres migration builds. For a
// new private installation only. The runtime account gets no DDL privileges.
import {migrate} from '../src/database/schema.js'

const statements=[]
await migrate({
  one:async()=>undefined,
  all:async(sql,args=[])=>{
    if(args.length){
      if(!sql.startsWith('UPDATE cards SET updated_at='))throw Error('Unexpected migration parameters')
      sql=sql.replace('?', '(extract(epoch from now()) * 1000)::bigint')
    }
    statements.push(sql+';')
  }
},true)
const tables=statements.map(s=>/^CREATE TABLE IF NOT EXISTS (\w+)/.exec(s)?.[1]).filter(Boolean)
console.log(`CREATE SCHEMA phirse;
REVOKE ALL ON SCHEMA phirse FROM PUBLIC, anon, authenticated, service_role;
SET LOCAL search_path = phirse, pg_catalog, pg_temp;
CREATE ROLE phirse_app NOLOGIN NOINHERIT NOCREATEDB NOCREATEROLE NOBYPASSRLS CONNECTION LIMIT 12;
GRANT USAGE ON SCHEMA phirse TO phirse_app;
${statements.join('\n')}
CREATE INDEX IF NOT EXISTS stamp_log_card ON stamp_log(card_id);
CREATE INDEX IF NOT EXISTS sessions_shop ON sessions(shop_id);
CREATE INDEX IF NOT EXISTS payments_shop ON payments(shop_id);
CREATE INDEX IF NOT EXISTS checkout_shop ON checkout_codes(shop_id);
CREATE INDEX IF NOT EXISTS audit_shop ON audit_log(shop_id,id);
CREATE INDEX IF NOT EXISTS apple_jobs_registration ON apple_jobs(device_id,pass_type_id,serial);
REVOKE ALL ON ALL TABLES IN SCHEMA phirse FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA phirse FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON ALL TABLES IN SCHEMA phirse TO phirse_app;
GRANT INSERT ON ${tables.filter(t=>!['noor_migrations','apple_clock'].includes(t)).join(',')} TO phirse_app;
GRANT UPDATE ON studio,shops,cards,stamp_log,apple_clock,apple_devices,apple_jobs,apple_registrations,cashiers,rate_buckets,wallet_jobs,checkout_codes TO phirse_app;
GRANT DELETE ON studio,apple_devices,apple_jobs,apple_registrations,checkout_codes,rate_buckets,sessions,wallet_jobs TO phirse_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA phirse TO phirse_app;
${tables.map(t=>'ALTER TABLE '+t+' ENABLE ROW LEVEL SECURITY;\nCREATE POLICY phirse_backend ON '+t+" FOR ALL TO phirse_app USING (current_user = 'phirse_app') WITH CHECK (current_user = 'phirse_app');").join('\n')}`)
