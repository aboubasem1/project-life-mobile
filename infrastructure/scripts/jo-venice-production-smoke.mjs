// One production smoke request for the newly deployed explicit Venice option.
// Synthetic room only; keep the genuine expense ledger, remove the room and turns.
import { randomUUID } from 'node:crypto'
import pg from 'pg'
const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
const room = randomUUID(), device = randomUUID()
const url = 'http://127.0.0.1:3000/api/jo'
function check(name,good){ if(!good) throw Error('JO_VENICE_FAILED '+name); console.log('JO_VENICE_OK '+name) }
async function call(method,path='',body,token=device) {
  const r=await fetch(url+path,{method,headers:{Authorization:'Bearer '+token,'X-Life-Os-Room':room,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(60000)})
  return {status:r.status,body:await r.json().catch(()=>({}))}
}
await db.connect()
try {
  const knowledge=[{id:'synthetic-health',title:'Schlafprotokoll',summary:'Synthetischer Test ohne echte Nutzerdaten',lifeArea:'health',updatedAt:new Date().toISOString()}]
  await db.query('INSERT INTO lifeos_sync_rooms (room_id,device_tokens,snapshot,created_at,updated_at) VALUES ($1,$2,$3::jsonb,now(),now())',[room,[device],JSON.stringify({revision:1,updatedAt:new Date().toISOString(),entries:[],lifeOs:{knowledge}})])
  check('invalid authorization rejected',(await call('GET','',undefined,'invalid')).status===403)
  const initial=await call('GET')
  check('server configured and free-only default',initial.status===200&&initial.body.venice?.ready===true&&initial.body.venice?.model==='mistral-5-nano'&&initial.body.freeOnly===true&&initial.body.paid?.monthLimitEur===2)
  const ask=(question)=>call('POST','/ask',{id:randomUUID(),question,provider:'venice',newTopic:true})
  check('paid request blocked by default',(await ask('Was ist 2 plus 2?')).status===409)
  check('explicit paid opt-in accepted',(await call('PUT','/settings',{freeOnly:false})).status===200)
  check('private prompt blocked',(await ask('Was steht im Schlafprotokoll?')).status===409)
  const result=await ask('Was ist 2 plus 2? Antworte nur mit der Zahl.')
  const turn=result.body.turns?.at(-1)
  check('one real Venice inference',result.status===200&&turn?.route==='paid'&&turn?.model==='mistral-5-nano'&&turn?.status==='done'&&/\b4\b/.test(turn.answer??'')&&turn?.sources?.length===0&&turn?.private===false)
  check('bounded accounted cost',typeof turn.costEur==='number'&&turn.costEur>=0&&turn.costEur<=0.01)
  console.log('JO_VENICE_COST_EUR='+turn.costEur)
  check('free-only can be restored',(await call('PUT','/settings',{freeOnly:true})).body.freeOnly===true)
} finally {
  await db.query('DELETE FROM lifeos_sync_rooms WHERE room_id=$1',[room])
  await db.end()
}
