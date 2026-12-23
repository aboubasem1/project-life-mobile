import {fresh,scan,tick} from '../projectdashboardv1/public/radar.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
const row={id:'a',pool:'b',price:1,delta:3,flags:[] ,liq:50000}
const start=()=>{const s=fresh();s.running=true;tick(s,[row],1);return s}
test('entry, costs, exit and no second entry',()=>{
 const s=start();assert.equal(s.cash,990)
 tick(s,[{...row,price:1.5}],2)
 assert.equal(s.open.length,0);assert.equal(s.log.length,1)
 assert.ok(Math.abs(s.cash-1004.7015)<1e-8)
})
test('missing quotes, no pool switching, writeoff',()=>{
 const s=start();tick(s,[{...row,pool:'c'}],2)
 assert.equal(s.open[0].value,0)
 tick(s,[],3600002);assert.equal(s.log[0].pnl,-10)
})
test('pause and loss',()=>{
 const s=start();s.running=false;tick(s,[{...row,price:.5}],2)
 assert.equal(s.open.length,1);s.running=true;tick(s,[{...row,price:.5}],3)
 assert.equal(s.log[0].reason,'Verlustgrenze')
})
test('max five and stop at 500 synthetic exits',()=>{
 const s=fresh();s.running=true
 for(let i=0;i<101;i++){
 const rows=Array.from({length:8},(_,j)=>({...row,id:i+'-'+j,pool:i+'-'+j}))
 tick(s,rows,2*i+1);assert.ok(s.open.length<=5)
 tick(s,rows.slice(0,5).map(r=>({...r,delta:0,price:1.4})),2*i+2)
 }
 assert.equal(s.log.length,500);assert.equal(s.running,false)
})
test('ignore other chains, flag unknown metrics',async()=>{
 const id='A'.repeat(32)
 const rows=await scan(fresh(),async p=>p.startsWith('tokens')?[{chainId:'solana',baseToken:{address:id},pairAddress:id}]:[{chainId:'solana',tokenAddress:id}])
 assert.equal(rows[0].flags.length,6)
})
