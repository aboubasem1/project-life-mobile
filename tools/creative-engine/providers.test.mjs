import {test} from 'node:test'
import assert from 'node:assert/strict'
import {configuredEndpoint,comfyQueue,comfyHistory,paperclipIssue} from './providers.mjs'
test('endpoint rejects credentials and remote cleartext',()=>{assert.throws(()=>configuredEndpoint('https://user:pass@example.com'));assert.throws(()=>configuredEndpoint('http://example.com'));assert.equal(configuredEndpoint('http://127.0.0.1:8188/'),'http://127.0.0.1:8188')})
test('ComfyUI adapter submits trusted API graph and polls history',async()=>{
 const fetchImpl=async(url,init)=>{assert.equal(init.redirect,'error');if(url.endsWith('/prompt')){assert.deepEqual(JSON.parse(init.body),{prompt:{'1':{class_type:'Test'}}});return new Response(JSON.stringify({prompt_id:'abc'}))}assert.ok(url.endsWith('/history/abc'));return new Response('{}')}
 const opts={base:'https://example.com',fetchImpl}
 assert.equal((await comfyQueue({'1':{class_type:'Test'}},opts)).prompt_id,'abc')
 await comfyHistory('abc',opts)
 await assert.rejects(comfyHistory('../bad',opts))
})
test('Paperclip sends only expected issue fields and bearer token',async()=>{
 const r=await paperclipIssue('company-1',{title:'Render review',description:'Review candidate',ignored:'x'},{base:'https://example.com',token:'test',fetchImpl:async(url,init)=>{assert.ok(url.endsWith('/api/companies/company-1/issues'));assert.equal(init.headers.Authorization,'Bearer test');assert.deepEqual(JSON.parse(init.body),{title:'Render review',description:'Review candidate'});return new Response('{"id":"issue"}')}})
 assert.equal(r.id,'issue')
})
