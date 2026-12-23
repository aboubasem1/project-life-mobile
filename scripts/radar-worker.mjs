// Node 22+. Run once with --once, continuously without it.
// Optional env: RADAR_FILE, WATCH_SOLANA (comma separated public addresses),
// SOLANA_RPC, TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.
import {fresh,scan,tick} from '../projectdashboardv1/public/radar.mjs'
import fs from 'node:fs'
import {homedir} from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
const file=process.env.RADAR_FILE||homedir()+'/.lifeos-radar.json'
const wallets=(process.env.WATCH_SOLANA||'').split(',').filter(Boolean)
if(wallets.some(w=>!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w)))throw Error('Invalid public address')
const state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):fresh()
state.wallets??={}
state.running=state.log.length<500
async function post(url,body){
 const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)})
 if(!res.ok)throw Error('HTTP '+res.status)
 return res.json()
}
async function watch(w){
 const res=await post(process.env.SOLANA_RPC||'https://api.mainnet-beta.solana.com',{jsonrpc:'2.0',id:1,method:'getSignaturesForAddress',params:[w,{limit:10,commitment:'finalized'}]})
 if(!Array.isArray(res.result))throw Error('RPC')
 const previous=state.wallets[w]?.[0]?.signature
 state.wallets[w]=res.result
 if(previous&&res.result.length&&previous!==res.result[0].signature)return 'Aktivität '+w
}
do{
 const old=new Set(state.open.map(x=>x.id)),n=state.log.length
 const messages=[]
 try{
  tick(state,await scan(state))
  for(const t of state.open)if(!old.has(t.id))messages.push('Simulierter Einstieg '+t.id)
  for(const t of state.log.slice(0,state.log.length-n))messages.push(t.reason+' '+t.id+' USD '+t.pnl.toFixed(2))
  console.log(new Date().toISOString(),state.rows.length,'pools',state.open.length,'open',state.log.length,'closed')
 }catch{console.error('Market feed unavailable. No orders.');if(process.argv.includes('--once'))process.exitCode=1}
 for(const w of wallets){
  try{const msg=await watch(w);if(msg)messages.push(msg)}catch{console.error('Wallet feed unavailable')}
 }
 fs.writeFileSync(file+'.tmp',JSON.stringify(state),{mode:0o600})
 fs.renameSync(file+'.tmp',file)
 const {TELEGRAM_BOT_TOKEN:token,TELEGRAM_CHAT_ID:chat}=process.env
 if(token&&chat&&messages.length){
  try{await post('https://api.telegram.org/bot'+token+'/sendMessage',{chat_id:chat,text:'LifeOS Simulation\n'+messages.join('\n').slice(0,3950)})}
  catch{console.error('Telegram delivery failed')}
 }
 if(process.argv.includes('--once')||!state.running)break
 await delay(60000)
}while(true)
