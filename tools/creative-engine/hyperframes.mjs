import { spawnSync } from 'node:child_process'
import { realpathSync, statSync, existsSync, mkdtempSync, linkSync, rmSync } from 'node:fs'
import { resolve, join, dirname, extname } from 'node:path'
import { pathToFileURL } from 'node:url'

export function hyperframesArgs(project, output) {
  return ['render', project, '--output', output, '--workers', '1', '--low-memory-mode', '--refuse-outside-files', '--no-best-effort', '--strict']
}
export function renderHyperframes(projectPath, outputPath, {bin=process.env.CREATIVE_HYPERFRAMES_BIN,version=process.env.CREATIVE_HYPERFRAMES_VERSION,run=spawnSync}={}) {
  if(!bin || !version || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Configured local binary and pinned version required')
  const project=realpathSync(projectPath), output=resolve(outputPath)
  if(!statSync(project).isDirectory()||!statSync(join(project,'index.html')).isFile())throw new Error('Trusted project directory with index.html required')
  if(extname(output)!=='.mp4'||existsSync(output))throw new Error('Choose a new MP4 output')
  const opts={encoding:'utf8',timeout:120000,maxBuffer:2*1024*1024,env:{...Object.fromEntries(['PATH','HOME','TMPDIR','LANG','TZ','PRODUCER_HEADLESS_SHELL_PATH'].filter(k=>process.env[k]).map(k=>[k,process.env[k]])),CI:'true',PRODUCER_RESTRICT_PAGE_NETWORK:'1',PRODUCER_LOW_MEMORY_MODE:'1'}}
  const check=run(bin,['--version'],opts)
  if(check.status!==0||!String(check.stdout).trim().split(/\s+/).includes(version)&&String(check.stdout).trim()!=='v'+version)throw new Error('HyperFrames version mismatch')
  const temp=mkdtempSync(join(dirname(output),'.hf-'))
  try{
    const video=join(temp,'render.mp4')
    const result=run(bin,hyperframesArgs(project,video),{...opts,cwd:project,timeout:300000})
    if(result.error||result.status!==0)throw new Error('HyperFrames render failed')
    const probe=run('ffprobe',['-v','error','-show_entries','stream=codec_type,width,height:format=duration','-of','json',video],opts)
    if(probe.status!==0)throw new Error('Invalid video')
    const info=JSON.parse(probe.stdout)
    if(!info.streams?.some(s=>s.codec_type==='video'&&s.width>0&&s.height>0)||!(Number(info.format?.duration)>0))throw new Error('Invalid video')
    linkSync(video,output)
    return output
  }finally{rmSync(temp,{recursive:true,force:true})}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{console.log(renderHyperframes(process.argv[2],process.argv[3]))}catch(e){console.error(e.message);process.exitCode=1}
}
