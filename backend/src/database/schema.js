export const schemaVersion=8
// Serialize schema upgrades at cold start. Skip DDL on already migrated databases.
export async function migrate({all,one},pg){
  if(pg){
    await all('SELECT pg_advisory_xact_lock(34711527)')
    await all('CREATE TABLE IF NOT EXISTS noor_migrations(version int PRIMARY KEY)')
    if(await one('SELECT version FROM noor_migrations WHERE version='+schemaVersion))return
  }
  const time=pg?'timestamptz':'text'
  const serial=pg?'bigserial':'integer'
  await all(`CREATE TABLE IF NOT EXISTS shops (
    id text PRIMARY KEY, name text NOT NULL, accent_word text, theme text DEFAULT 'aurora',
    logo_url text, goal int NOT NULL DEFAULT 8 CHECK(goal BETWEEN 3 AND 12),
    reward_text text NOT NULL,pin_hash text NOT NULL, lat double precision,lng double precision,
    cooldown_minutes int DEFAULT 60, revision int DEFAULT 1, created_at ${time} DEFAULT CURRENT_TIMESTAMP)`)
  await all(`CREATE TABLE IF NOT EXISTS cards (
    id text PRIMARY KEY, shop_id text NOT NULL REFERENCES shops(id), card_number int DEFAULT 1,
    stamps int DEFAULT 0, state text DEFAULT 'active', completed_count int DEFAULT 0,
    last_stamp_at ${time},created_at ${time} DEFAULT CURRENT_TIMESTAMP)`)
  await all(`CREATE TABLE IF NOT EXISTS stamp_log (
    id ${serial} PRIMARY KEY,card_id text REFERENCES cards(id),shop_id text,action text,
    reason text, at ${time} DEFAULT CURRENT_TIMESTAMP)`)
  await all('CREATE INDEX IF NOT EXISTS log_shop ON stamp_log(shop_id,at)')
  await all('CREATE INDEX IF NOT EXISTS shop_cards ON cards(shop_id)')
  await all('CREATE TABLE IF NOT EXISTS wallet_jobs (job text PRIMARY KEY, version text, due bigint, attempts int DEFAULT 0)')
  // Upgrade existing installations without dropping shop or card records.
  async function column(table,name,definition) {
    if(pg)return all('ALTER TABLE '+table+' ADD COLUMN IF NOT EXISTS '+name+' '+definition)
    if(!(await all('SELECT name FROM pragma_table_info(?)',[table])).some(c=>c.name===name))
      await all('ALTER TABLE '+table+' ADD COLUMN '+name+' '+definition)
  }
  await column('shops','address','text')
  await column('cards','updated_at','bigint NOT NULL DEFAULT 0')
  await all('UPDATE cards SET updated_at=? WHERE updated_at=0',[Date.now()])
  await all('CREATE TABLE IF NOT EXISTS apple_clock (id int PRIMARY KEY,tick bigint NOT NULL)')
  await all('INSERT INTO apple_clock(id,tick) VALUES (1,0) ON CONFLICT DO NOTHING')
  await all('CREATE TABLE IF NOT EXISTS apple_devices (device_id text PRIMARY KEY,push_token text NOT NULL)')
  await all(`CREATE TABLE IF NOT EXISTS apple_registrations (
    device_id text REFERENCES apple_devices(device_id) ON DELETE CASCADE,
    pass_type_id text NOT NULL,serial text REFERENCES cards(id) ON DELETE CASCADE,
    registered_at bigint NOT NULL,PRIMARY KEY (device_id,pass_type_id,serial))`)
  await all('CREATE INDEX IF NOT EXISTS apple_serial ON apple_registrations(serial)')
  await all(`CREATE TABLE IF NOT EXISTS apple_jobs (
    device_id text,pass_type_id text,serial text,version bigint NOT NULL,due bigint NOT NULL,
    attempts int NOT NULL DEFAULT 0,PRIMARY KEY(device_id,pass_type_id,serial),
    FOREIGN KEY(device_id,pass_type_id,serial) REFERENCES apple_registrations(device_id,pass_type_id,serial) ON DELETE CASCADE)`)
  await column('shops','owner_hash','text')
  await column('shops','entry_mode',"text NOT NULL DEFAULT 'auto'")
  await column('shops','staff_style','int NOT NULL DEFAULT 0')
  await all('CREATE UNIQUE INDEX IF NOT EXISTS owner_hash_idx ON shops(owner_hash)')
  await all('CREATE TABLE IF NOT EXISTS rate_buckets(bucket text PRIMARY KEY,hits int NOT NULL,expires bigint NOT NULL)')
  await all('CREATE INDEX IF NOT EXISTS rate_expiry ON rate_buckets(expires)')
  for(const [name,type] of Object.entries({
    password_hash:'text',invite_hash:'text',invite_expiry:'bigint',plan:"text DEFAULT 'Legacy'",
    monthly:'int DEFAULT 0',setup:'int DEFAULT 0',trial_end:'text',paid_until:'text',grace:'int DEFAULT 5',manual:'text'
  }))await column('shops',name,type)
  await all('CREATE UNIQUE INDEX IF NOT EXISTS unique_invite ON shops(invite_hash)')
  await all('CREATE TABLE IF NOT EXISTS sessions(sid text PRIMARY KEY,role text NOT NULL,shop_id text REFERENCES shops(id),expires bigint NOT NULL)')
  await all('CREATE TABLE IF NOT EXISTS used_codes(proof text PRIMARY KEY,at bigint NOT NULL)')
  await all(`CREATE TABLE IF NOT EXISTS audit_log(id ${serial} PRIMARY KEY,actor text,event text,shop_id text,at bigint)`)
  await all(`CREATE TABLE IF NOT EXISTS payments(id ${serial} PRIMARY KEY,shop_id text REFERENCES shops(id),amount int NOT NULL,method text,note text,at bigint,paid_until text,receipt text UNIQUE)`)
  await column('shops','shared_enabled','int NOT NULL DEFAULT 1')
  await column('shops','shared_revision','int NOT NULL DEFAULT 0')
  await column('shops','supabase_owner','text')
  await column('stamp_log','cashier_id','text')
  await column('stamp_log','undone','int NOT NULL DEFAULT 0')
  await all(`CREATE TABLE IF NOT EXISTS cashiers(id text PRIMARY KEY,shop_id text REFERENCES shops(id),name text,pin_hash text,pin_index text UNIQUE,enabled int NOT NULL DEFAULT 1)`)
  await all('CREATE INDEX IF NOT EXISTS cashier_shop ON cashiers(shop_id)')
  await column('stamp_log','previous_at',time)
  await all('CREATE INDEX IF NOT EXISTS logs_card ON stamp_log(card_id,id)')
  await all('CREATE TABLE IF NOT EXISTS checkout_codes(card_id text PRIMARY KEY REFERENCES cards(id),shop_id text REFERENCES shops(id),lookup text UNIQUE,expires bigint)')
  // Existing SQLite installations have an inline CHECK that cannot be altered.
  if(pg){
    await all('ALTER TABLE shops DROP CONSTRAINT IF EXISTS shops_goal_check')
    await all('ALTER TABLE shops ADD CONSTRAINT shops_goal_check CHECK(goal BETWEEN 3 AND 12)')
  }else{
    const [table]=await all("SELECT sql FROM sqlite_master WHERE type='table' AND name='shops'")
    if(/goal\s+BETWEEN\s+6\s+AND\s+12/i.test(table.sql)){
      await all('ALTER TABLE shops RENAME COLUMN goal TO previous_goal')
      await all('ALTER TABLE shops ADD COLUMN goal int NOT NULL DEFAULT 8 CHECK(goal BETWEEN 3 AND 12)')
      await all('UPDATE shops SET goal=previous_goal')
      await all('ALTER TABLE shops DROP COLUMN previous_goal')
    }
  }
  for(const name of ['profile','design','rules','artwork'])await column('shops',name,'text')
  await column('shops','cycle',"text DEFAULT 'monthly'")
  await column('cards','valid_until','bigint')
  await all('CREATE INDEX IF NOT EXISTS card_expiry ON cards(valid_until) WHERE valid_until IS NOT NULL')
  await column('stamp_log','previous_until','bigint')
  await column('cashiers','branch','text')
  await all(`CREATE TABLE IF NOT EXISTS studio (
    id text PRIMARY KEY, kind text NOT NULL, name text NOT NULL, shop_id text REFERENCES shops(id),
    payload text NOT NULL, at bigint NOT NULL)`)
  await all('CREATE INDEX IF NOT EXISTS studio_kind ON studio(kind,shop_id,at)')
  if(pg)await all('INSERT INTO noor_migrations(version) VALUES (3),(4),(5),(6),(7),(8) ON CONFLICT DO NOTHING')
}
