// Live Avenkin test on an isolated throwaway room. No real user data and no inference.
import { randomUUID, createHmac } from 'node:crypto'
import pg from 'pg'
const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
const room = randomUUID(), device = randomUUID(), path = 'http://127.0.0.1:3000/api/integrations/avenkin/mcp'
function token(scope, expiry=Date.now()+600000) {
  const payload = ['av1',room,scope,expiry].join('.')
  return payload+'.'+createHmac('sha256',device).update(payload).digest('hex')
}
async function rpc(key,method,params={}) {
  const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(10000)})
  return {status:res.status,body:await res.json().catch(()=>({}))}
}
function check(name,good){if(!good)throw Error('AVENKIN_FAILED '+name); console.log('AVENKIN_OK '+name)}
const capture=token('capture'), agenda=token('agenda')
await db.connect()
try {
  await db.query('INSERT INTO lifeos_sync_rooms (room_id,device_tokens,snapshot,created_at,updated_at) VALUES ($1,$2,$3::jsonb,now(),now())',[room,[device],JSON.stringify({revision:1,updatedAt:new Date().toISOString(),entries:[]})])
  check('invalid token rejected',(await rpc('invalid','ping')).status===401)
  check('expired token rejected',(await rpc(token('capture',Date.now()-1),'ping')).status===401)
  const init=await rpc(capture,'initialize',{protocolVersion:'2024-11-05'})
  check('Avenkin handshake',init.body.result?.protocolVersion==='2024-11-05')
  const list=await rpc(capture,'tools/list')
  check('capture-only scope',list.body.result?.tools.map(t=>t.name).join(',')==='lifeos_note,lifeos_task')
  check('agenda blocked without permission', (await rpc(capture,'tools/call',{name:'lifeos_agenda'})).body.error?.code===-32602)
  const note=await rpc(capture,'tools/call',{name:'lifeos_note',arguments:{text:'Synthetic Avenkin check only'}})
  check('note accepted',note.body.result?.content?.[0]?.text?.includes('Notiz gespeichert'))
  const task={name:'lifeos_task',arguments:{title:'Synthetic Avenkin task only',day:'tomorrow'}}
  const x=await rpc(capture,'tools/call',task);const y=await rpc(capture,'tools/call',task)
  check('task accepted',x.body.result?.content?.[0]?.text?.includes('Aufgabe gespeichert')&&y.body.result?.content?.[0]?.text===x.body.result?.content?.[0]?.text)
  const read=await rpc(agenda,'tools/call',{name:'lifeos_agenda',arguments:{day:'tomorrow'}})
  const tasks=JSON.parse(read.body.result?.content?.[0]?.text??'{}')
  check('opt-in agenda and retry dedupe',tasks.total===1&&tasks.tasks?.[0]==='Synthetic Avenkin task only')
} finally {
  await db.query('DELETE FROM lifeos_sync_rooms WHERE room_id=$1',[room])
  await db.end()
}
