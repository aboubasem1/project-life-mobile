import { it } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

it('checks synthetic fit and cooling backups without overwriting a live draft', async () => {
  const html = readFileSync(new URL('../projectdashboardv1/public/coolpod-messkarte.html',import.meta.url),'utf8')
  const script = html.split('<script>')[1].split('</script>')[0]
  const noop = () => {}
  const field = () => ({ value:'', textContent:'', setAttribute:noop, addEventListener:noop })
  const fields = (n:number) => Array.from({length:n},field)
  const fit = fields(4), cold = fields(14)
  type Control = ReturnType<typeof field> & { onchange:(event:unknown)=>Promise<void> }
  const controls = new Map<string,Control>()
  const getElementById = (id:string) => {
    if(!controls.has(id)) controls.set(id,Object.assign(field(),{append:noop,querySelectorAll:()=>fields(5),onchange:async()=>{}}))
    return controls.get(id)!
  }
  let approved=false, prompt=''
  const writes:string[]=[]
  const localStorage = {getItem:noop,setItem:(key:string,data:string)=>writes.push(data),removeItem:()=>assert.fail()}
  const document = {getElementById,createElement:field,querySelector:field,querySelectorAll:(s:string)=>s.startsWith('#cold')?cold:fit}
  runInNewContext(script,{document,localStorage,setInterval:noop,confirm:(msg:string)=>{prompt=msg;return approved}})
  for(const [id,inputs,data] of [
    ['file',fit,{schema:'coolpod55-v04-fit-mm',mm:['50,1','50','51','51']}],
    ['coldFile',cold,{schema:'coolpod55-v04-temperature-v1',start:100000,values:['20','10','40','2','5','5','6','8','','','','','','']}]
  ] as const){
    const read = async (raw:string) => {
      prompt=''
      await getElementById(id).onchange({target:{files:[{size:raw.length,text:async()=>raw}]}})
    }
    inputs[0].value='23'
    const before=writes.length
    const raw=JSON.stringify(data)
    approved=false
    await read(raw)
    assert.match(prompt,id==='file'?/50,1/:/15 min · 6 \/ 8/)
    assert.equal(inputs[0].value,'23')
    assert.equal(writes.length,before)
    approved=true
    await read(raw)
    assert.equal(writes[before],raw)
    await read(raw)
    assert.equal(prompt,'')
    assert.match(getElementById(id==='file'?'status':'coldStatus').textContent,/stimmen überein/)
    await read(raw.slice(0,-2))
    assert.equal(prompt,'')
    assert.equal(writes.length,before+1)
  }
})
