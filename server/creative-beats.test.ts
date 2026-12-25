import { describe,it,expect } from 'vitest'
import { analyzePcm,alignCutsToBeats } from './creative-beats.js'
describe('creative beat estimates',()=>{
 it('rejects silence',()=>expect(analyzePcm(Buffer.alloc(8000*2*4)).status).toBe('unavailable'))
 it('finds a synthetic 120 BPM pulse train',()=>{
  const pcm=Buffer.alloc(8000*2*12)
  for(let i=0;i<8000*12;i++)if(i%4000<160)pcm.writeInt16LE(Math.round(18000*Math.sin(i*.4)),i*2)
  const r=analyzePcm(pcm)
  expect(r.status).toBe('done')
  if(r.status==='done'){expect(r.bpm).toBe(120);expect(r.beatsMs.length).toBeGreaterThan(15)}
 })
 it('only suggests shifts within tolerance',()=>expect(alignCutsToBeats([490,780],[500,1000])).toEqual([{cutMs:490,suggestedMs:500},{cutMs:780,suggestedMs:780}]))
})
