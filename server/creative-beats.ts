import { spawn } from 'node:child_process'
const RATE = 8000
const HOP = 160
const MAX_BYTES = RATE * 2 * 180 + 4096
export type BeatReport = { status:'done'; method:'energy-onset-autocorrelation'; bpm:number|null; confidence:number; beatsMs:number[]; onsetsMs:number[] } | {status:'unavailable';reason:string}
export function analyzePcm(pcm: Buffer): BeatReport {
  const energy:number[]=[]
  for(let offset=0;offset+HOP*2<=pcm.length;offset+=HOP*2){
    let sum=0
    for(let i=0;i<HOP;i++){const x=pcm.readInt16LE(offset+i*2)/32768;sum+=x*x}
    energy.push(Math.log1p(100*Math.sqrt(sum/HOP)))
  }
  if(energy.length<150 || Math.max(...energy)<0.02)return {status:'unavailable',reason:'Too little audio or silence'}
  const flux=energy.map((v,i)=>i?Math.max(0,v-energy[i-1]):0)
  const mean=flux.reduce((a,b)=>a+b,0)/flux.length
  const centered=flux.map(v=>v-mean)
  const onsetsMs:number[]=[]
  for(let i=2;i<flux.length-2;i++){
    if(flux[i]>Math.max(.03,mean*2.5) && flux[i]>=flux[i-1] && flux[i]>flux[i+1] && (onsetsMs.length===0 || i*20-onsetsMs[onsetsMs.length-1]>=100))onsetsMs.push(i*20)
  }
  let bestLag=0,best=0
  for(let lag=17;lag<=43;lag++){
    let xy=0,xx=0,yy=0
    for(let i=lag;i<centered.length;i++){const x=centered[i],y=centered[i-lag];xy+=x*y;xx+=x*x;yy+=y*y}
    const score=xx&&yy?xy/Math.sqrt(xx*yy):0
    if(score>best){best=score;bestLag=lag}
  }
  const confidence=Math.round(Math.max(0,Math.min(1,best))*100)/100
  if(!bestLag||confidence<.2||onsetsMs.length<4)return {status:'done',method:'energy-onset-autocorrelation',bpm:null,confidence,beatsMs:[],onsetsMs}
  const period=bestLag*20
  let phase=0,phaseScore=-1
  for(let p=0;p<bestLag;p++){let score=0;for(let i=p;i<flux.length;i+=bestLag)score+=flux[i]+(flux[i+1]||0)*.5+(flux[i-1]||0)*.5;if(score>phaseScore){phaseScore=score;phase=p*20}}
  const beatsMs:number[]=[]
  for(let t=phase;t<energy.length*20;t+=period)beatsMs.push(t)
  return {status:'done',method:'energy-onset-autocorrelation',bpm:Math.round(60000/period),confidence,beatsMs,onsetsMs}
}
export function alignCutsToBeats(cutsMs:number[],beatsMs:number[],maxShiftMs=120){
 return cutsMs.map(cutMs=>{
  const nearest=beatsMs.reduce<number|null>((best,b)=>best===null||Math.abs(b-cutMs)<Math.abs(best-cutMs)?b:best,null)
  return {cutMs,suggestedMs:nearest!==null&&Math.abs(nearest-cutMs)<=maxShiftMs?nearest:cutMs}
 })
}
export async function analyzeCreativeBeats(path:string):Promise<BeatReport>{
 try{
  const pcm=await new Promise<Buffer>((resolve,reject)=>{
   const child=spawn('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-protocol_whitelist','file,pipe','-threads','1','-i',path,'-vn','-sn','-dn','-t','180','-ac','1','-ar',String(RATE),'-f','s16le','pipe:1'],{stdio:['ignore','pipe','ignore']})
   const chunks:Buffer[]=[];let total=0
   const timer=setTimeout(()=>{child.kill('SIGKILL');reject(new Error('Audio timeout'))},30000)
   child.stdout.on('data',(chunk:Buffer)=>{total+=chunk.length;if(total>MAX_BYTES){child.kill('SIGKILL');reject(new Error('Audio limit'))}else chunks.push(chunk)})
   child.on('error',e=>{clearTimeout(timer);reject(e)})
   child.on('close',code=>{clearTimeout(timer);if(code===0)resolve(Buffer.concat(chunks));else reject(new Error('Audio unavailable'))})
  })
  return analyzePcm(pcm)
 }catch{return {status:'unavailable',reason:'No audio, FFmpeg unavailable or analysis failed'}}
}
