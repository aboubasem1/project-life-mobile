import {test} from 'node:test'
import assert from 'node:assert/strict'
import {configuredEndpoint,comfyQueue,comfyHistory,paperclipIssue,requestJson} from './providers.mjs'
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

test('provider rejects oversized declared and streamed responses',async()=>{
 const base='https://example.com'
 await assert.rejects(requestJson(base,'/test',{fetchImpl:async()=>new Response('{}',{headers:{'content-length':'4000001'}})}),/too large/)
 let cancelled=false
 const stream=new ReadableStream({pull(controller){controller.enqueue(new Uint8Array(1000001))},cancel(){cancelled=true}})
 await assert.rejects(requestJson(base,'/test',{fetchImpl:async()=>new Response(stream)}),/too large/)
 assert.equal(cancelled,true)
})
test('provider decodes split UTF-8 and rejects invalid JSON',async()=>{
 const bytes=new TextEncoder().encode('{"name":"ü"}')
 const stream=new ReadableStream({start(c){for(const b of bytes)c.enqueue(Uint8Array.of(b));c.close()}})
 assert.deepEqual(await requestJson('https://example.com','/test',{fetchImpl:async()=>new Response(stream)}),{name:'ü'})
 await assert.rejects(requestJson('https://example.com','/test',{fetchImpl:async()=>new Response('not json')}),SyntaxError)
})
