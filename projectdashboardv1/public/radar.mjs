export const fresh=()=>({cash:1000,open:[],log:[],last:0,rows:[],running:false})
const valid=x=>typeof x==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x)
const pos=x=>Number.isFinite(+x)&&+x>0?+x:0
export async function scan(state,get=async path=>{
 const r=await fetch('https://api.dexscreener.com/'+path,{cache:'no-store',signal:AbortSignal.timeout(15000)})
 if(!r.ok)throw Error('DEX Screener HTTP '+r.status)
 return r.json()
}){
 const profiles=await get('token-profiles/latest/v1')
 const ids=[...new Set([...state.open.map(t=>t.id),...profiles.filter(p=>p.chainId==='solana').map(p=>p.tokenAddress)].filter(valid))]
 if(!ids.length)throw Error('Keine Solana-Profile')
 const pools=[]
 for(let i=0;i<ids.length;i+=30){
  const batch=await get('tokens/v1/solana/'+ids.slice(i,i+30).join(','))
  if(!Array.isArray(batch))throw Error('Ungültige Pooldaten')
  pools.push(...batch)
 }
 const rows=[]
 for(const id of ids){
  const held=state.open.find(t=>t.id===id)
  const p=pools.filter(v=>v.chainId==='solana'&&v.baseToken?.address===id&&valid(v.pairAddress)&&(!held||held.pool===v.pairAddress))
    .sort((a,b)=>pos(b.liquidity?.usd)-pos(a.liquidity?.usd))[0]
  if(!p)continue
  const price=pos(p.priceUsd),liq=pos(p.liquidity?.usd),vol=pos(p.volume?.h1),delta=p.priceChange?.m5
  const flags=[]
  if(!price)flags.push('Kein Kurs')
  if(liq<25000)flags.push('Liquidität < 25k')
  if(vol<10000)flags.push('Volumen < 10k')
  if(!pos(p.pairCreatedAt)||Date.now()-p.pairCreatedAt<3600000)flags.push('Pool jung oder Alter unbekannt')
  if(!Number.isFinite(delta)||Math.abs(delta)>15)flags.push('5 min extrem oder unbekannt')
  if(!pos(p.txns?.m5?.sells))flags.push('Keine Verkäufe erfasst')
  rows.push({id,pool:p.pairAddress,symbol:String(p.baseToken.symbol||'?').slice(0,20),price,liq,vol,delta,flags})
 }
 if(!rows.length)throw Error('Keine verwertbaren Pools')
 return rows.sort((a,b)=>a.flags.length-b.flags.length||b.vol-a.vol)
}
export function tick(s,rows,now=Date.now()){
 if(now<=s.last)return
 s.rows=rows;s.last=now
 for(const t of [...s.open]){
  const r=rows.find(x=>x.pool===t.pool&&x.id===t.id)
  const ok=r&&r.price>0&&r.liq>=1000
  t.value=ok?10*r.price/t.price*.99*.99:0
  t.missing=!ok
  if(!s.running)continue
  if(!ok)t.lostSince??=now
  else delete t.lostSince
  const reason=!ok?(now-t.lostSince>=3600000?'Abschreibung':null):
   t.value<=8?'Verlustgrenze':t.value>=13?'Gewinnziel':now-t.start>=3600000?'Zeitlimit':null
  if(reason){
   s.cash+=t.value
   s.open.splice(s.open.indexOf(t),1)
   s.log.unshift({...t,end:now,reason,pnl:t.value-10,exit:ok?r.price:null})
  }
 }
 if(!s.running)return
 for(const r of rows){
  if(s.open.length>=5||s.open.length+s.log.length>=500||s.cash<10)break
  if(r.flags.length||!(r.delta>0)||[...s.open,...s.log].some(t=>t.id===r.id))continue
  s.cash-=10
  s.open.push({...r,start:now,value:9.801})
 }
 if(s.log.length>=500)s.running=false
}
