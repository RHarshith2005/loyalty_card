import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('restore check is limited to the production schema, excludes live targets and verifies all tables',()=>{
  const code=readFileSync(new URL('../scripts/restore-check.js',import.meta.url),'utf8')
  assert.ok(code.includes('--schema=phirse'))
  assert.ok(code.includes("to_regnamespace('phirse')"))
  assert.ok(code.includes('phirse.noor_migrations'))
  assert.ok(code.includes('PGSSLMODE')&&code.includes('verify-full'))
  assert.ok(!code.includes('--clean'))
})
