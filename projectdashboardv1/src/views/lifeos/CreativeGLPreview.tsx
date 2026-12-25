import { useEffect, useRef, useState } from 'react'

const effects = {
  crosswarp: 'vec4 transition(vec2 uv){float p=smoothstep(0.0,1.0,progress);return mix(getFromColor((uv-0.5)*(1.0-0.35*p)+0.5),getToColor((uv-0.5)*(0.65+0.35*p)+0.5),p);}',
  diagonal: 'vec4 transition(vec2 uv){float edge=progress*1.4-0.2;float mask=1.0-smoothstep(edge-0.04,edge+0.04,(uv.x+uv.y)*0.5);return mix(getFromColor(uv),getToColor(uv),mask);}',
  rgb: 'vec4 transition(vec2 uv){float d=0.035*sin(progress*3.14159265);vec4 a=getFromColor(uv);vec4 b=getToColor(uv);vec4 c=mix(a,b,progress);c.r=mix(getFromColor(uv+vec2(d,0.0)).r,getToColor(uv+vec2(d,0.0)).r,progress);c.b=mix(getFromColor(uv-vec2(d,0.0)).b,getToColor(uv-vec2(d,0.0)).b,progress);return c;}',
} as const
type Effect = keyof typeof effects
export function CreativeGLPreview() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const draw = useRef<((p:number)=>void)|null>(null)
  const [effect,setEffect]=useState<Effect>('crosswarp')
  const [progress,setProgress]=useState(0.5)
  const [error,setError]=useState('')
  useEffect(()=>{
    const target=canvas.current
    if(!target)return
    const gl=target.getContext('webgl',{alpha:false,preserveDrawingBuffer:true})
    if(!gl){setError('WebGL wird auf diesem Gerät nicht unterstützt.');return}
    const cleanup:Array<()=>void>=[]
    try {
      const compile=(type:number,source:string)=>{
        const shader=gl.createShader(type)
        if(!shader)throw new Error('Shader nicht verfügbar')
        cleanup.push(()=>gl.deleteShader(shader))
        gl.shaderSource(shader,source);gl.compileShader(shader)
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error('Shader-Kompilierung fehlgeschlagen')
        return shader
      }
      const program=gl.createProgram()
      if(!program)throw new Error('WebGL-Programm nicht verfügbar')
      cleanup.push(()=>gl.deleteProgram(program))
      gl.attachShader(program,compile(gl.VERTEX_SHADER,'attribute vec2 position;varying vec2 uv;void main(){uv=(position+1.0)*0.5;gl_Position=vec4(position,0.0,1.0);}'))
      gl.attachShader(program,compile(gl.FRAGMENT_SHADER,'precision mediump float;varying vec2 uv;uniform float progress;vec4 getFromColor(vec2 p){return vec4(mix(vec3(.12,.2,.4),vec3(.6,.8,1.),step(.2,length(p-vec2(.35,.5)))),1.);}vec4 getToColor(vec2 p){return vec4(mix(vec3(.95,.5,.2),vec3(.3,.08,.2),step(.25,length(p-vec2(.65,.5)))),1.);}'+effects[effect]+'void main(){gl_FragColor=progress<=0.0?getFromColor(uv):progress>=1.0?getToColor(uv):transition(uv);}'))
      gl.linkProgram(program)
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('Shader-Link fehlgeschlagen')
      gl.useProgram(program)
      const buffer=gl.createBuffer()
      if(!buffer)throw new Error('WebGL-Buffer nicht verfügbar')
      cleanup.push(()=>gl.deleteBuffer(buffer))
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW)
      const position=gl.getAttribLocation(program,'position')
      gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0)
      const uniform=gl.getUniformLocation(program,'progress')
      draw.current=(p)=>{gl.viewport(0,0,target.width,target.height);gl.uniform1f(uniform,p);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)}
      setError('')
    } catch(e){setError(e instanceof Error?e.message:'WebGL-Fehler')}
    return ()=>{draw.current=null;cleanup.reverse().forEach(fn=>fn())}
  },[effect])
  useEffect(()=>{draw.current?.(progress)},[effect,progress])
  return <section aria-label="GL Transition Vorschau">
    <h3>GL Transition Lab</h3>
    <p>Lokale synthetische Vorschau · keine Medienübertragung.</p>
    <label className="text-field"><span>Shader</span><select value={effect} onChange={e=>setEffect(e.target.value as Effect)}><option value="crosswarp">Crosswarp</option><option value="diagonal">Diagonal</option><option value="rgb">RGB Split</option></select></label>
    <canvas ref={canvas} width={270} height={480} style={{width:'100%',maxWidth:270,height:'auto',display:'block',margin:'0 auto'}} aria-label="Synthetische Transition-Vorschau"/>
    <label className="text-field"><span>Fortschritt: {Math.round(progress*100)} %</span><input type="range" min="0" max="1" step=".01" value={progress} onChange={e=>setProgress(Number(e.target.value))}/></label>
    {error&&<p role="alert">{error}</p>}
  </section>
}
