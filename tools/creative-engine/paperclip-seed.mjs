import { readFileSync } from 'node:fs'
import { requestJson } from './providers.mjs'
const base=process.env.CREATIVE_PAPERCLIP_URL
const token=process.env.CREATIVE_PAPERCLIP_TOKEN
const company=process.env.CREATIVE_PAPERCLIP_COMPANY_ID
const agent=process.env.CREATIVE_PAPERCLIP_AGENT_ID
const apply=process.argv.includes('--apply')
const valid=id=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(id)
if(!base||!token||!valid(company)||!valid(agent))throw new Error('Configured URL, authorized token, company ID and existing agent ID required')
const backlog=JSON.parse(readFileSync(new URL('./paperclip-backlog.json',import.meta.url),'utf8'))
const opts={token}
const agents=await requestJson(base,'/api/companies/'+company+'/agents',opts)
if(!Array.isArray(agents)||!agents.some(a=>a.id===agent&&!['terminated','paused','pending_approval'].includes(a.status)))throw new Error('Select an existing enabled agent in the target company')
const issues=await requestJson(base,'/api/companies/'+company+'/issues',opts)
if(!Array.isArray(issues))throw new Error('Unsupported issues response; verify API version before proceeding')
for(const task of backlog){
 const title='[LifeOS Creative '+task.key+'] '+task.title
 if(issues.some(i=>i.title===title)){console.log(task.key+': already present');continue}
 if(!apply){console.log(task.key+': would create');continue}
 const result=await requestJson(base,'/api/companies/'+company+'/issues',{token,body:{title,description:task.description+'\nRepository: aboubasem1/project-life-mobile; PR #66; branch feat/creative-engine-mvp. Use isolated worktree. No credentials in Git, no unapproved spend, no bypass of deployment protections.',status:'todo',priority:'medium',assigneeAgentId:agent}})
 console.log(task.key+': '+(result.id?'created':'response requires verification'))
}
