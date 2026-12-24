import { spawnSync } from 'node:child_process'
import { statSync, existsSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import { pathToFileURL } from 'node:url'

export const transitions = Object.freeze(['fade','wipeleft','wiperight','wipeup','wipedown','slideleft','slideright','circleopen','circleclose','pixelize','dissolve','radial','smoothleft','smoothright'])
function run(cmd,args) {
  const r = spawnSync(cmd,args,{encoding:'utf8',timeout:120000,maxBuffer:2*1024*1024})
  if(r.error || r.status !== 0) throw new Error(cmd+' failed: '+(r.error?.message || r.stderr?.slice(-500) || r.status))
  return r.stdout
}
function media(path) {
  const p = resolve(path)
  if(!statSync(p).isFile()) throw new Error('Local regular file required')
  if(statSync(p).size>500*1024*1024) throw new Error('File exceeds 500 MB')
  const d=Number(run('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-show_entries','format=duration','-of','csv=p=0',p]).trim())
  if(!Number.isFinite(d)||d<0.5||d>60) throw new Error('Clip duration must be 0.5–60 seconds')
  return {p,d}
}
export function renderArgs(a,b,output,transition='fade',duration=0.4) {
  if(!transitions.includes(transition)) throw new Error('Unknown transition')
  if(!Number.isFinite(duration)||duration<0.1||duration>2||duration>=Math.min(a.d,b.d)) throw new Error('Invalid overlap')
  const offset=Math.max(0,a.d-duration).toFixed(3)
  const normalize='fps=30,scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,settb=AVTB,setpts=PTS-STARTPTS'
  const filter='[0:v]'+normalize+'[a];[1:v]'+normalize+'[b];[a][b]xfade=transition='+transition+':duration='+duration+':offset='+offset+'[v]'
  return ['-hide_banner','-loglevel','error','-nostdin','-n','-filter_complex_threads','1','-threads','1','-protocol_whitelist','file,pipe','-i',a.p,'-threads','1','-protocol_whitelist','file,pipe','-i',b.p,'-filter_complex',filter,'-map','[v]','-an','-c:v','libx264','-threads','2','-preset','veryfast','-crf','20','-movflags','+faststart',output]
}
export function render(aPath,bPath,outPath,transition='fade',duration=0.4) {
  const output=resolve(outPath)
  if(extname(output).toLowerCase()!=='.mp4'||existsSync(output)) throw new Error('Choose a new .mp4 output file')
  run('ffmpeg',renderArgs(media(aPath),media(bPath),output,transition,duration))
  return output
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [a,b,out,t='fade',d='0.4']=process.argv.slice(2)
    if(!a||!b||!out) throw new Error('Usage: node render.mjs A.mp4 B.mp4 output.mp4 [transition] [seconds]')
    console.log(JSON.stringify({output:render(a,b,out,t,Number(d)),audio:'not included; add licensed audio in editing'}))
  } catch(e) { console.error(e.message); process.exitCode=1 }
}
