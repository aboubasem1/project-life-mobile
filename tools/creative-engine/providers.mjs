import { spawnSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const PROVIDERS = Object.freeze(['hyperframes','gl-transitions','paperclip','comfyui'])
export function configuredEndpoint(value) {
  const url = new URL(value)
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Invalid configured endpoint')
  if (url.protocol==='http:' && !['localhost','127.0.0.1','[::1]'].includes(url.hostname)) throw new Error('Remote endpoint requires HTTPS')
  return url.href.replace(/\/$/,'')
}
export function localCommand(command,args) {
  const r=spawnSync(command,args,{encoding:'utf8',timeout:120000,maxBuffer:1024*1024})
  if(r.error||r.status!==0)throw new Error('Local command failed: '+command)
  return r.stdout
}
export async function requestJson(base,path,{token,body,fetchImpl=fetch}={}) {
  const url=configuredEndpoint(base)+path
  const response=await fetchImpl(url,{method:body===undefined?'GET':'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})})
  if(!response.ok)throw new Error('Provider HTTP '+response.status)
  const limit=4_000_000
  const declared=Number(response.headers.get('content-length'))
  if(declared>limit){await response.body?.cancel();throw new Error('Provider response too large')}
  const reader=response.body?.getReader()
  if(!reader)throw new Error('Provider response empty')
  const decoder=new TextDecoder('utf-8',{fatal:true})
  let bytes=0,raw=''
  try{
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      bytes+=value.byteLength
      if(bytes>limit)throw new Error('Provider response too large')
      raw+=decoder.decode(value,{stream:true})
    }
    raw+=decoder.decode()
    return JSON.parse(raw)
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
}
export async function comfyQueue(workflow,{base=process.env.CREATIVE_COMFY_URL,token=process.env.CREATIVE_COMFY_TOKEN,fetchImpl=fetch}={}) {
  if(!base)throw new Error('CREATIVE_COMFY_URL missing')
  if(!workflow||typeof workflow!=='object'||Array.isArray(workflow)||Object.keys(workflow).length===0||Object.keys(workflow).length>100)throw new Error('Invalid trusted API workflow')
  return requestJson(base,'/prompt',{token,body:{prompt:workflow},fetchImpl})
}
export async function comfyHistory(id,{base=process.env.CREATIVE_COMFY_URL,token=process.env.CREATIVE_COMFY_TOKEN,fetchImpl=fetch}={}){
  if(!/^[a-zA-Z0-9-]{1,80}$/.test(id))throw new Error('Invalid prompt id')
  return requestJson(base,'/history/'+id,{token,fetchImpl})
}
export async function paperclipIssue(companyId,issue,{base=process.env.CREATIVE_PAPERCLIP_URL,token=process.env.CREATIVE_PAPERCLIP_TOKEN,fetchImpl=fetch}={}){
  if(!base||!token)throw new Error('Paperclip endpoint and token required')
  if(!/^[a-zA-Z0-9-]{1,80}$/.test(companyId)||typeof issue?.title!=='string'||!issue.title.trim()||issue.title.length>200||typeof issue.description!=='string'||issue.description.length>10000)throw new Error('Invalid issue')
  return requestJson(base,'/api/companies/'+companyId+'/issues',{token,body:{title:issue.title,description:issue.description},fetchImpl})
}
export function readTrustedWorkflow(path){
  const p=resolve(path)
  if(!statSync(p).isFile()||statSync(p).size>500000)throw new Error('Invalid local workflow')
  return JSON.parse(readFileSync(p,'utf8'))
}
export async function doctor(){
  const output={}
  for(const [name,command,args] of [['ffmpeg','ffmpeg',['-version']],['hyperframes',process.env.CREATIVE_HYPERFRAMES_BIN||'hyperframes',['--version']]]){
    try{output[name]={available:true,version:localCommand(command,args).split('\n')[0].slice(0,200)}}catch{output[name]={available:false}}
  }
  for(const [name,base,path,token] of [['comfyui',process.env.CREATIVE_COMFY_URL,'/system_stats',process.env.CREATIVE_COMFY_TOKEN],['paperclip',process.env.CREATIVE_PAPERCLIP_URL,'/api/health',process.env.CREATIVE_PAPERCLIP_TOKEN]]){
    try{if(!base)throw new Error('missing');await requestJson(base,path,{token});output[name]={available:true}}catch{output[name]={available:false}}
  }
  return output
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
 const [action,a,b]=process.argv.slice(2)
 if(action==='doctor')console.log(JSON.stringify(await doctor(),null,2))
 else if(action==='comfy-queue')console.log(JSON.stringify(await comfyQueue(readTrustedWorkflow(a))))
 else if(action==='comfy-history')console.log(JSON.stringify(await comfyHistory(a)))
 else if(action==='paperclip-issue')console.log(JSON.stringify(await paperclipIssue(a,readTrustedWorkflow(b))))
 else throw new Error('Use doctor | comfy-queue WORKFLOW.json | comfy-history ID | paperclip-issue COMPANY ISSUE.json')
 }catch(e){console.error(e.message);process.exitCode=1}
}
