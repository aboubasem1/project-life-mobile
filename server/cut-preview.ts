import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile } from 'node:fs/promises'
import { planCuts, type Profile, type Report } from '../projectdashboardv1/src/lib/reels/cut-profiles.js'

export async function renderCutPreview(input: string, output: string, report: Report, profile: Profile) {
  const clips = planCuts(report, profile)
  const keepAudio = profile.id === 'music' || profile.id === 'educational'
  const selection = clips.map(c => 'gte(t,' + c.start/1000 + ')*lt(t,' + c.end/1000 + ')').join('+')
  const length = clips.reduce((n,c) => n + c.end - c.start, 0) / 1000
  const filters = [
    'setpts=PTS-STARTPTS', 'fps=24', "select='" + selection + "'", 'setpts=N/(24*TB)',
    'scale=540:960:force_original_aspect_ratio=decrease:force_divisible_by=2', 'setsar=1',
    'format=yuv420p',
  ]
  if (profile.id === 'premium') {
    const fade = Math.min(.32, length / 5)
    filters.push('fade=in:d=' + fade, 'fade=out:st=' + (length-fade) + ':d=' + fade)
  }
  await promisify(execFile)('ffmpeg', [
    '-nostdin','-v','error','-n','-protocol_whitelist','file,pipe','-threads','1',
    '-filter_threads','1','-t',String(clips[clips.length-1].end/1000),'-i',input,
    '-map','0:v:0','-vf',filters.join(','),'-map_metadata','-1','-map_chapters','-1',
    ...(keepAudio ? ['-map','0:a:0?','-c:a','aac','-b:a','96k'] : ['-an']),
    '-t',String(length),'-c:v','libx264','-threads','2','-preset','veryfast','-crf','23',
    '-maxrate','2M','-bufsize','4M','-movflags','+faststart',output,
  ], { timeout: 50000, killSignal: 'SIGKILL', maxBuffer: 65536 })
  return new Uint8Array(await readFile(output))
}
