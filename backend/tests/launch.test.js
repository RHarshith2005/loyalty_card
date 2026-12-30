import test from 'node:test'
import assert from 'node:assert/strict'
import {home} from '../src/routes/home.js'

test('Launch links show only configured public contacts',()=>{
  const oldEmail=process.env.BUSINESS_EMAIL,oldPhone=process.env.WHATSAPP_NUMBER
  const html=()=>{let result; home({},{send:v=>{result=v}});return result}
  try{
    delete process.env.BUSINESS_EMAIL
    delete process.env.WHATSAPP_NUMBER
    assert.doesNotMatch(html(),/mailto:|Chat on WhatsApp/)
    process.env.BUSINESS_EMAIL='hello@example.org'
    process.env.WHATSAPP_NUMBER='+919000000000'
    assert.match(html(),/href="mailto:hello@example.org"/)
    assert.match(html(),/href="https:\/\/wa.me\/919000000000\?text=/)
    process.env.BUSINESS_EMAIL='hello@example.org?bcc=private@example.org'
    process.env.WHATSAPP_NUMBER='000<script>'
    assert.doesNotMatch(html(),/mailto:|Chat on WhatsApp|bcc=private/)
  }finally{
    for(const [key,value] of Object.entries({BUSINESS_EMAIL:oldEmail,WHATSAPP_NUMBER:oldPhone})){
      if(value===undefined)delete process.env[key]
      else process.env[key]=value
    }
  }
})

