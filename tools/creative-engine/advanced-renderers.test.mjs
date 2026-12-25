import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {renderHyperframes,hyperframesArgs} from './hyperframes.mjs'
import {shaders,createTransition} from './gl-preview.mjs'

test('HyperFrames uses a local render and a single worker',()=>{
 assert.deepEqual(hyperframesArgs('/project','/out.mp4'),['render','/project','--output','/out.mp4','--workers','1','--low-memory-mode','--refuse-outside-files','--no-best-effort','--strict'])
})
test('HyperFrames validates version, publishes output and cleans up',()=>{
 const dir=mkdtempSync(join(tmpdir(),'hf-test-'))
 try{
  const project=join(dir,'project'),out=join(dir,'out.mp4')
  mkdirSync(project);writeFileSync(join(project,'index.html'),'<!doctype html>')
  const run=(cmd,args)=>{
   if(args[0]==='--version')return {status:0,stdout:'1.2.3'}
   if(cmd==='ffprobe')return {status:0,stdout:JSON.stringify({streams:[{codec_type:'video',width:720,height:1280}],format:{duration:2}})}
   writeFileSync(args[args.indexOf('--output')+1],'synthetic')
   return {status:0,stdout:''}
  }
  assert.throws(()=>renderHyperframes(project,out,{bin:'hyperframes',version:'9.9.9',run}),/version mismatch/)
  assert.equal(renderHyperframes(project,out,{bin:'hyperframes',version:'1.2.3',run}),out)
  assert.ok(existsSync(out))
  assert.throws(()=>renderHyperframes(project,out,{bin:'hyperframes',version:'1.2.3',run}),/new MP4/)
 }finally{rmSync(dir,{recursive:true,force:true})}
})
test('GL previews reject arbitrary shaders and unavailable contexts',()=>{
 assert.equal(Object.keys(shaders).length,3)
 for(const id of Object.keys(shaders))assert.match(shaders[id],/vec4 transition\(vec2 uv\)/)
 assert.throws(()=>createTransition({},'constructor'),/Unknown shader/)
 assert.throws(()=>createTransition({getContext:()=>null},'studio-crosswarp'),/WebGL unavailable/)
})

import {catalogFromPackage} from './gl-catalog.mjs'
test('official catalog retains attribution and gates unreviewed effects',()=>{
 const items=catalogFromPackage([{name:'Example',author:'Author',license:'MIT',paramsTypes:{strength:'float'},glsl:'untrusted'}])
 assert.deepEqual(items,[{name:'Example',author:'Author',license:'MIT',params:['strength'],reviewStatus:'unreviewed',renderEnabled:false}])
 assert.throws(()=>catalogFromPackage([{name:'X'},{name:'X'}]),/duplicate/)
 assert.throws(()=>catalogFromPackage(null),/Unsupported/)
})
