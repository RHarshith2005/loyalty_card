import test from 'node:test'
import assert from 'node:assert/strict'
import {cycleEnd,subscription,totals} from '../src/billing/subscription-periods.js'
import {lifecycle} from '../src/loyalty/business.js'
test('calendar cycles preserve unused service and handle leap days and short months',()=>{
  assert.equal(cycleEnd('2027-01-01','monthly'),'2027-01-31')
  assert.equal(cycleEnd('2027-01-31','monthly'),'2027-02-28')
  assert.equal(cycleEnd('2028-02-29','yearly'),'2029-02-28')
  assert.equal(cycleEnd('2027-12-12','yearly'),'2028-12-11')
})
test('in India only active paid plans count towards MRR and expired periods owe one renewal',()=>{
  const now=Date.parse('2027-01-31T18:30:00Z')
  const base={cycle:'yearly',monthly:4999,setup:999,grace:5,trial_end:'2027-01-31'}
  const shop=(changes={})=>{
    const s={...base,...changes}
    return {...s,...lifecycle(s,now),billing:subscription(s,null,now)}
  }
  const grace=shop(),paid=shop({paid_until:'2027-02-04'}),late=shop({paid_until:'2026-12-31',trial_end:null})
  assert.equal(grace.billing.start,'2027-02-01')
  assert.equal(grace.billing.outstanding,5998)
  assert.equal(late.billing.outstanding,4999)
  assert.equal(paid.billing.start,'2027-02-05')
  assert.equal(paid.billing.through,'2028-02-04')
  assert.equal(paid.billing.days,3)
  assert.deepEqual(totals([grace,late,paid,shop({manual:'paused'}),shop({manual:'archived'}),
    shop({trial_end:null}),shop({trial_end:'2027-04-01'})],[{amount:5998}]),
    {mrr:416.58,outstanding:10997,received:5998,expired:2,upcoming:1})
})
