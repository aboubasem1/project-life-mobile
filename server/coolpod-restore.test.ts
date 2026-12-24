import { it } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

function card(saved: Record<string,string> = {}, blocked = false) {
  const html = readFileSync(new URL('../projectdashboardv1/public/coolpod-messkarte.html',import.meta.url),'utf8')
  const script = html.split('<script>')[1].split('</script>')[0]
  const noop = () => {}
  const field = () => ({ inputMode:'decimal',oninput:noop,value:'', textContent:'', setAttribute:noop, addEventListener:noop })
  const fields = (n:number) => Array.from({length:n},field)
  const fit = fields(4), cold = fields(14)
  type Control = ReturnType<typeof field> & { onclick:()=>void; onchange:(event:unknown)=>Promise<void> }
  const controls = new Map<string,Control>()
  const getElementById = (id:string) => {
    if(!controls.has(id)) controls.set(id,Object.assign(field(),{onclick:noop,append:noop,querySelectorAll:()=>fields(5),onchange:async()=>{}}))
    return controls.get(id)!
  }
  let approved=false, prompt=''
  const writes:string[]=[]
  const localStorage = {
    getItem:(key:string)=>saved[key] ?? null,
    setItem:(key:string,data:string)=>{if(blocked) throw Error('quota');writes.push(data)},
    removeItem:()=>{if(blocked) throw Error('blocked');writes.push('removed')},
  }
  const document = {getElementById,createElement:field,querySelector:field,querySelectorAll:(s:string)=>s.startsWith('#cold')?cold:fit}
  runInNewContext(script,{document,localStorage,setInterval:noop,confirm:(msg:string)=>{prompt=msg;return approved}})
  return {fit,cold,getElementById,writes,approve:(value:boolean)=>{approved=value},resetPrompt:()=>{prompt=""},lastPrompt:()=>prompt}
}

it('checks synthetic fit and cooling backups without overwriting a live draft', async () => {
  const {fit,cold,getElementById,writes,approve,lastPrompt,resetPrompt}=card()
  for(const [id,inputs,data] of [
    ['file',fit,{schema:'coolpod55-v04-fit-mm',mm:['50,1','50','51','51']}],
    ['coldFile',cold,{schema:'coolpod55-v04-temperature-v1',start:100000,values:['20','10','40','2','5','5','6','8','','','','','','']}]
  ] as const){
    const read = async (raw:string) => {
      resetPrompt()
      await getElementById(id).onchange({target:{files:[{size:raw.length,text:async()=>raw}]}})
    }
    inputs[0].value='23'
    const before=writes.length
    const raw=JSON.stringify(data)
    approve(false)
    await read(raw)
    assert.match(lastPrompt(),id==='file'?/50,1/:/15 min · 6 \/ 8/)
    assert.equal(inputs[0].value,'23')
    assert.equal(writes.length,before)
    approve(true)
    await read(raw)
    assert.equal(writes[before],raw)
    await read(raw)
    assert.equal(lastPrompt(),'')
    assert.match(getElementById(id==='file'?'status':'coldStatus').textContent,/stimmen überein/)
    await read(raw.slice(0,-2))
    assert.equal(lastPrompt(),'')
    assert.equal(writes.length,before+1)
  }
})

it('weights synthetic readings by elapsed minutes and withholds incomplete comparisons', () => {
  const {cold,getElementById}=card()
  const summary=(values:string[])=>{
    values.forEach((value,i)=>cold[i].value=value)
    ;(cold[0] as typeof cold[number] & {oninput:()=>void}).oninput()
    return getElementById('summary').textContent
  }
  // Only the last 60 minutes have a rising gap, from 0 to 4 degrees.
  const values=['22','30','50','6','5','5','6','6','7','7','8','8','9','13']
  assert.match(summary(values),/4,00 °C kälter.*Mittel 1,00 °C kälter/)
  values[13]='5'
  assert.match(summary(values),/4,00 °C wärmer.*Mittel 1,00 °C wärmer/)
  values[13]='9'
  assert.match(summary(values),/Mittel gleich warm/)
  for(const [i,v,pattern] of [[9,'',/30 min.*freien Probe/],[0,'',/Raumtemperatur/],[4,'4',/Starttemperaturen/],[8,'101',/Eingabe prüfen/]] as const){
    const edited=values.slice()
    edited[i]=v
    const msg=summary(edited)
    assert.match(msg,pattern)
    assert.doesNotMatch(msg,/Mittel/)
  }
})

it('loads existing synthetic drafts without writing and preserves them on failed import or reset', async () => {
  const fitSchema='coolpod55-v04-fit-mm'
  const coldSchema='coolpod55-v04-temperature-v1'
  const saved={
    [fitSchema]:JSON.stringify({schema:fitSchema,mm:['51','51','52','52']}),
    [coldSchema]:JSON.stringify({schema:coldSchema,start:100000,values:['20','10','40','2','5','5','6','8','','','','','','']}),
  }
  const writable=card(saved)
  assert.deepEqual(writable.writes,[])
  writable.getElementById('coldReset').onclick()
  assert.deepEqual(writable.writes,[])
  writable.approve(true)
  writable.getElementById('coldReset').onclick()
  assert.equal(writable.cold.every(f=>f.value===''),true)
  assert.equal(writable.getElementById('startClock').textContent,'Stoppuhr starten')
  assert.equal(writable.fit[0].value,'51')
  writable.getElementById('reset').onclick()
  assert.equal(writable.fit.every(f=>f.value===''),true)
  assert.deepEqual(writable.writes,['removed','removed'])
  const {fit,cold,approve,getElementById}=card(saved,true)
  approve(true)
  const before=()=>[...fit,...cold].map(f=>f.value)
  const original=before()
  assert.equal(fit[0].value,'51')
  assert.equal(cold[0].value,'20')
  for(const [id,reset,status,data] of [
    ['file','reset','status',{schema:fitSchema,mm:['50','50','52','52']}],
    ['coldFile','coldReset','coldStatus',{schema:coldSchema,start:null,values:['22','10','40','2','5','5','6','8','','','','','','']}]
  ] as const){
    const raw=JSON.stringify(data)
    await getElementById(id).onchange({target:{files:[{size:raw.length,text:async()=>raw}]}})
    assert.deepEqual(before(),original)
    assert.match(getElementById(status).textContent,/unverändert/)
    getElementById(reset).onclick()
    assert.deepEqual(before(),original)
    assert.match(getElementById(status).textContent,/unverändert/)
    assert.equal(getElementById('startClock').textContent,'Stoppuhr läuft')
  }
})

it('supports signed mobile temperatures without changing mass or duration fields', () => {
  const {cold,getElementById,writes}=card()
  const keyboard=getElementById('tempKeyboard')
  keyboard.onclick()
  assert.deepEqual(cold.map(f=>f.inputMode),cold.map((_,i)=>i===0||i>=4?'text':'decimal'))
  assert.equal(writes.length,0)
  for(const i of [0,4,5]){
    cold[i].value='−3,25'
    cold[i].oninput()
    assert.equal(cold[i].value,'-3,25')
    assert.equal(JSON.parse(writes[writes.length-1]).values[i],'-3,25')
  }
  keyboard.onclick()
  assert(cold.every(f=>f.inputMode==='decimal'))
  assert.equal(cold[4].value,'-3,25')
  const count=writes.length
  for(const [index,value] of [[4,'−50,01'],[1,'-5'],[2,'-4'],[3,'-1']] as const){
    const original=cold[index].value
    cold[index].value=value
    cold[index].oninput()
    assert.match(getElementById('summary').textContent,/Eingabe prüfen/)
    assert.equal(writes.length,count)
    cold[index].value=original
  }
  cold[4].value='−50,00'
  cold[4].oninput()
  assert.equal(JSON.parse(writes[writes.length-1]).values[4],'-50,00')
})

it('compares synthetic pairs read-only and discards stale results',async()=>{
  const {cold,getElementById,writes}=card()
  cold[0].value='23'
  const result=getElementById('comparison')
  const select=(...files:unknown[])=>getElementById('compareFiles').onchange({target:{files}})
  const values=['22','30','50','6','5','5','6','6','7','7','8','8','9','13']
  const file=(row:string[])=>{
    const raw=JSON.stringify({schema:'coolpod55-v04-temperature-v1',start:null,values:row})
    return {name:'synthetic.json',size:raw.length,text:async()=>raw}
  }
  const a=file(values),b=file([...values.slice(0,-1),'5'])
  await select(a,b)
  assert.match(result.textContent,/Nach 120 min 4,00 °C · Mittel 1,00 °C/)
  assert.match(result.textContent,/Nach 120 min -4,00 °C · Mittel -1,00 °C/)
  await select(a,a)
  assert.match(result.textContent,/Identische/)
  await select(a,file(['21','20',...values.slice(2)]))
  assert.match(result.textContent,/Raumtemperatur, PCM-Masse/)
  await select(a,file([...values.slice(0,-1),'']))
  assert.match(result.textContent,/unvollständig/)
  await select(a,{...b,text:async()=>'{bad'})
  assert.match(result.textContent,/keine gültige/)
  await select(a)
  assert.match(result.textContent,/genau zwei/)
  const pending=select(a,b)
  getElementById('clearComparison').onclick()
  await pending
  assert.equal(result.textContent,'')
  assert.equal(cold[0].value,'23')
  assert.equal(writes.length,0)
})
