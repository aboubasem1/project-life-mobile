import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, symlink, writeFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { readMemory, exportMemory } from '../projectdashboardv1/src/lib/lifeos/memory.ts'
const date = new Date().toISOString()
const note = {id:'../test',title:'Kühltest',summary:'Versuch',notes:'![test](https://example.invalid)',content:'ä\n```\n'+ 'x'.repeat(5000)+'Messung',source:'',type:'thought',topics:['Labor'],tags:[],createdAt:date,updatedAt:date}
const {text,name} = await exportMemory(note)
assert(!name.includes('/') && !text.split('## LifeOS v1')[0].includes('!['))
assert.deepEqual(await readMemory(text),note)
assert.deepEqual(await readMemory(text.replaceAll('\n','\r\n')),note)
assert.notEqual((await exportMemory({...note,summary:'neu'})).name,name)
for (const bad of [text.slice(0,-8),text.replace('Versuch','Fehler'),text+'x','x'.repeat(4194305)]) await assert.rejects(readMemory(bad))
for (const patch of [{type:'video'},{tags:['import:reel']},{sourceUrl:'javascript:void(0)'},{extra:'secret'}]) await assert.rejects(exportMemory({...note,...patch}))
const dir = await mkdtemp(join(tmpdir(),'memory-'))
try {
  const path = join(dir,name)
  await writeFile(path,text,{mode:0o600})
  const input = ['initialize','tools/list','tools/call','tools/call','tools/call','resources/read'].map((method,id)=>JSON.stringify({jsonrpc:'2.0',method,id,params:{name:id===4?'write':'memory_search',arguments:{query:id===3?'absent':'Messung'}}})).join('\n')+'\n'
  const start = (...files) => spawnSync(process.execPath,
    ['--experimental-strip-types',fileURLToPath(new URL('./memory-mcp.mjs', import.meta.url)),...files],{input,encoding:'utf8',timeout:4000})
  const damaged = join(dir,'damaged.md')
  await writeFile(damaged,text.replace('Versuch','Fehler'),{mode:0o600})
  const missing = join(dir,'private-synthetic-path.md')
  const malformed = join(dir,'malformed.md')
  await writeFile(malformed,text.replace('{\n  "id"', 'SYNTHETIC-PRIVATE-CONTENT'),{mode:0o600})
  const sibling = await exportMemory({...note,id:'different',title:'SYNTHETIC-NEIGHBOR',content:'Messung absent'})
  const neighbor = join(dir,sibling.name)
  await writeFile(neighbor,sibling.text,{mode:0o600})
  for (const files of [[],[path,damaged],[path,missing],[path,malformed]]) {
    const rejected = start(...files)
    assert.equal(rejected.status,1)
    assert.equal(rejected.stdout,'')
    assert(!rejected.stderr.includes('Kühltest'))
    assert(!rejected.stderr.includes('SYNTHETIC-PRIVATE-CONTENT'))
    assert(!rejected.stderr.includes('private-synthetic-path'))
    assert(!rejected.stderr.includes(dir))
  }
  const vault = join(dir,'synthetic-vault')
  await mkdir(vault)
  const transfer = (...args) => spawnSync(process.execPath,[
    '--experimental-strip-types',fileURLToPath(new URL('./memory-obsidian.mjs',import.meta.url)),...args
  ],{encoding:'utf8',timeout:4000})
  assert.equal(transfer(vault,path).status,0)
  const alias = join(dir,'alias.md')
  await symlink(neighbor,alias)
  for(const invalid of [alias,damaged,malformed,missing]){
    const failure = transfer('--apply',vault,path,invalid)
    assert.equal(failure.status,1)
    assert(!failure.stderr.includes(dir) && !failure.stderr.includes('SYNTHETIC'))
  }
  assert.deepEqual(await readdir(vault),[])
  const copied = transfer('--apply',vault,path,path)
  assert.equal(copied.status,0)
  assert.deepEqual(await readdir(vault),[name])
  const destination = join(vault,name)
  assert.deepEqual(await readMemory(await readFile(destination,'utf8')),note)
  await writeFile(destination,'Synthetic local edit')
  assert.match(transfer('--apply',vault,path).stdout,/0 neu · 1 belegt/)
  assert.equal(await readFile(destination,'utf8'),'Synthetic local edit')
  const revision = await exportMemory({...note,summary:'Updated synthetic note'})
  const revised = join(dir,'revision.md')
  await writeFile(revised,revision.text)
  assert.equal(transfer('--apply',vault,revised).status,0)
  assert.deepEqual((await readdir(vault)).sort(),[name,revision.name].sort())
  assert.equal(await readFile(destination,'utf8'),'Synthetic local edit')
  const run = start(path)
  assert.equal(run.status,0,run.stderr)
  assert(!run.stdout.includes('SYNTHETIC-NEIGHBOR'))
  const both = start(path,neighbor)
  assert.equal(both.status,0)
  assert(both.stdout.includes('SYNTHETIC-NEIGHBOR'))
  const out = run.stdout.trim().split('\n').map(l=>JSON.parse(l))
  assert.equal(out[0].result.protocolVersion,'2025-06-18')
  assert.equal(out[1].result.tools.length,1)
  assert(out[2].result.content[0].text.includes('Messung'))
  assert.equal(out[3].result.content[0].text,'[]')
  assert(out[4].error && out[5].error)
} finally { await rm(dir,{recursive:true}) }
console.log('Memory roundtrip, rejection and MCP stdio checks passed')
