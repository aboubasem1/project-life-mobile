// Original, restricted GLSL effects using the GL Transitions v1 interface.
// No upstream shader code or arbitrary shader inputs are executed.
export const shaders=Object.freeze({
  'studio-crosswarp':'vec4 transition(vec2 uv){float p=smoothstep(0.0,1.0,progress);return mix(getFromColor((uv-0.5)*(1.0-0.35*p)+0.5),getToColor((uv-0.5)*(0.65+0.35*p)+0.5),p);}',
  'studio-diagonal':'vec4 transition(vec2 uv){float edge=progress*1.4-0.2;float mask=1.0-smoothstep(edge-0.04,edge+0.04,(uv.x+uv.y)*0.5);return mix(getFromColor(uv),getToColor(uv),mask);}',
  'studio-rgb-split':'vec4 transition(vec2 uv){float d=0.035*sin(progress*3.14159265);vec4 a=getFromColor(uv);vec4 b=getToColor(uv);vec4 c=mix(a,b,progress);c.r=mix(getFromColor(uv+vec2(d,0.0)).r,getToColor(uv+vec2(d,0.0)).r,progress);c.b=mix(getFromColor(uv-vec2(d,0.0)).b,getToColor(uv-vec2(d,0.0)).b,progress);return c;}'
})
export function createTransition(canvas,id){
 if(!Object.hasOwn(shaders,id))throw new Error('Unknown shader')
 const gl=canvas.getContext('webgl',{preserveDrawingBuffer:true,alpha:false})
 if(!gl)throw new Error('WebGL unavailable')
 const resources=[]
 function shader(type,source){const s=gl.createShader(type);resources.push(()=>gl.deleteShader(s));gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s}
 try{
 const program=gl.createProgram();resources.push(()=>gl.deleteProgram(program))
 gl.attachShader(program,shader(gl.VERTEX_SHADER,'attribute vec2 position;varying vec2 uv;void main(){uv=(position+1.0)*0.5;gl_Position=vec4(position,0.0,1.0);}'))
 gl.attachShader(program,shader(gl.FRAGMENT_SHADER,'precision mediump float;varying vec2 uv;uniform sampler2D fromTex,toTex;uniform float progress;vec4 getFromColor(vec2 p){return texture2D(fromTex,clamp(p,0.0,1.0));}vec4 getToColor(vec2 p){return texture2D(toTex,clamp(p,0.0,1.0));}'+shaders[id]+'void main(){gl_FragColor=progress<=0.0?getFromColor(uv):progress>=1.0?getToColor(uv):transition(uv);}'))
 gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program))
 gl.useProgram(program)
 const buffer=gl.createBuffer();resources.push(()=>gl.deleteBuffer(buffer));gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW)
 const loc=gl.getAttribLocation(program,'position');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0)
 const textures=['fromTex','toTex'].map((name,i)=>{const t=gl.createTexture();resources.push(()=>gl.deleteTexture(t));gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);for(const [p,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,p,v);gl.uniform1i(gl.getUniformLocation(program,name),i);return t})
 let disposed=false
 return {draw(a,b,p){if(disposed||!Number.isFinite(p)||p<0||p>1)throw new Error('Invalid transition state');gl.useProgram(program);gl.viewport(0,0,canvas.width,canvas.height);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);[a,b].forEach((source,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,textures[i]);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source)});gl.uniform1f(gl.getUniformLocation(program,'progress'),p);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)},dispose(){if(!disposed){disposed=true;resources.reverse().forEach(fn=>fn())}}}
 }catch(e){resources.reverse().forEach(fn=>fn());throw e}
}
