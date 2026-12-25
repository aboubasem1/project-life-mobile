import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderArgs, transitions, render } from './render.mjs'
import { mkdtempSync, rmSync, statSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
const a={p:'/tmp/a.mp4',d:2}, b={p:'/tmp/b.mp4',d:3}
test('all recipes have a bounded normalized filter',()=> {
 for(const t of transitions) assert.ok(renderArgs(a,b,'/tmp/out.mp4',t,.4).join(' ').includes('offset=1.600'))
})
test('rejects invalid input',()=> {
 assert.throws(()=>renderArgs(a,b,'out.mp4','evil',.4))
 assert.throws(()=>renderArgs(a,b,'out.mp4','fade',2))
})
test('renders a synthetic transition when FFmpeg is installed',{skip:spawnSync('ffmpeg',['-version']).status!==0 || spawnSync('ffprobe',['-version']).status!==0},()=>{
 const dir=mkdtempSync(join(tmpdir(),'creative-test-'))
 try{
  for(const [name,color] of [['a','red'],['b','blue']]){
   const r=spawnSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c='+color+':s=160x240:r=30:d=1','-c:v','libx264',join(dir,name+'.mp4')])
   assert.equal(r.status,0)
  }
  for(const effect of transitions){
   const out=render(join(dir,'a.mp4'),join(dir,'b.mp4'),join(dir,effect+'.mp4'),effect,.2)
   assert.ok(statSync(out).size>1000)
   assert.throws(()=>render(join(dir,'a.mp4'),join(dir,'b.mp4'),out,effect,.2))
  }
  assert.throws(()=>render(join(dir,'a.mp4'),join(dir,'b.mp4'),join(dir,'invalid.mp4'),'unknown',.2))
  assert.ok(!readdirSync(dir).some(name=>name.startsWith('.creative-')||name==='invalid.mp4'))
 }finally{rmSync(dir,{recursive:true,force:true})}
})
