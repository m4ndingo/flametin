import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {box,plane,sphere} from '../src/geometry.js';
const digest=data=>createHash('sha256').update(data).digest('hex');
const numeric=v=>ArrayBuffer.isView(v)?Array.from(v):v;

// Record real renderer control flow, buffer bytes and draw state. This is a
// WebGL2 host mock, not a graphics driver: never interpret hashes as pixels.
export function recordingGL({useHashes=true}={}){
 let serial=1000,vao=null,arrayBuffer=null,framebuffer=null,currentProgram=null,activeTexture=0,readBuffer=null,error=0,lost=false,fail=null,hash=null,draws=0,uploadBytes=0,createdBuffers=0,deletedBuffers=0,deletedVAOs=0;
 let events=[];const constants=new Map(),seq=new Map(),buffers=new Set(),vaos=new Set();
 const obj=kind=>{const id=(seq.get(kind)??0)+1;seq.set(kind,id);return {kind,id,alive:true};};
 const trace=(...values)=>hash?.update(JSON.stringify(values)+'\n');
 const fault=name=>{if(fail?.name!==name)return false;if(--fail.remaining!==0)return false;const mode=fail.mode;fail=null;return mode;};
 const api={
  createFramebuffer:()=>obj('framebuffer'),createTexture:()=>obj('texture'),createRenderbuffer:()=>obj('renderbuffer'),
  createVertexArray:()=>{const v={...obj('vao'),attributes:new Map(),element:null};vaos.add(v);return v;},
  createBuffer:()=>{const mode=fault('createBuffer');if(mode==='null')return null;if(mode==='throw')throw Error('injected buffer allocation');const b={...obj('buffer'),bytes:0,hash:null};buffers.add(b);createdBuffers++;return b;},
  deleteVertexArray:v=>{assert.ok(vaos.delete(v),'VAO deleted twice');v.alive=false;deletedVAOs++;if(vao===v)vao=null;events.push('deleteVAO');},
  deleteBuffer:b=>{assert.ok(buffers.delete(b),'buffer deleted twice');b.alive=false;deletedBuffers++;if(arrayBuffer===b)arrayBuffer=null;events.push('deleteBuffer');},
  bindVertexArray:v=>{assert.ok(!v||v.alive,'VAO used after delete');vao=v;},
  bindBuffer:(target,b)=>{assert.ok(!b||b.alive,'buffer used after delete');if(target===g.ARRAY_BUFFER)arrayBuffer=b;else if(target===g.ELEMENT_ARRAY_BUFFER&&vao)vao.element=b;},
  bufferData:(target,data)=>{const b=target===g.ARRAY_BUFFER?arrayBuffer:vao?.element;assert.ok(b?.alive,'upload without live buffer');const mode=fault('bufferData');if(mode==='throw')throw Error('injected buffer upload');if(mode==='glError')error=0x0505;b.bytes=data.byteLength;uploadBytes+=b.bytes;if(useHashes)b.hash=digest(Buffer.from(data.buffer,data.byteOffset,data.byteLength));},
  vertexAttribPointer:(i,size,type,normalized,stride,offset)=>{assert.ok(vao&&arrayBuffer?.alive);vao.attributes.set(i,{buffer:arrayBuffer,size,type,normalized,stride,offset});},
  createShader:k=>({...obj('shader'),shaderKind:k}),createProgram:()=>({...obj('program'),shaders:[]}),
  shaderSource:(s,source)=>{s.hash=digest(source);},attachShader:(p,s)=>p.shaders.push(s),linkProgram:p=>{p.hash=digest(p.shaders.map(s=>s.hash).join('/'));},
  getShaderParameter:()=>true,getProgramParameter:(p,n)=>n===g.ACTIVE_UNIFORMS?0:true,isContextLost:()=>lost,getError:()=>{const v=error;error=0;return v;},
  getParameter:k=>k===g.MAX_TEXTURE_SIZE?4096:k===g.DRAW_FRAMEBUFFER_BINDING||k===g.READ_FRAMEBUFFER_BINDING?framebuffer:k===g.READ_BUFFER?readBuffer:0,
  checkFramebufferStatus:()=>g.FRAMEBUFFER_COMPLETE,getExtension:()=>null,
  bindFramebuffer:(target,f)=>{framebuffer=f;trace('fbo',target,f?.id??null);},readBuffer:x=>{readBuffer=x;trace('readBuffer',x);},
  activeTexture:x=>{activeTexture=x;trace('activeTexture',x);},bindTexture:(target,t)=>trace('texture',target,activeTexture,t?.id??null),
  useProgram:p=>{currentProgram=p;trace('program',p?.hash??null);},
  drawElements:(mode,count,type,offset)=>{assert.ok(vao?.alive&&vao.element?.alive,'indexed draw without live VAO/IB');const attributes=[...vao.attributes].map(([i,{buffer,...format}])=>{assert.ok(buffer.alive,'attribute used after delete');return [i,buffer.hash,buffer.bytes,format];});trace('elements',mode,count,type,offset,framebuffer?.id??null,currentProgram?.hash,vao.element.hash,attributes);recordDraw();},
  drawArrays:(mode,start,count)=>{assert.ok(vao?.alive,'array draw without live VAO');trace('arrays',mode,start,count,framebuffer?.id??null,currentProgram?.hash);recordDraw();},
  viewport:(...x)=>trace('viewport',...x),clear:(...x)=>trace('clear',...x),colorMask:(...x)=>trace('colorMask',...x),depthMask:(...x)=>trace('depthMask',...x),
  enable:x=>trace('enable',x),disable:x=>trace('disable',x),polygonOffset:(...x)=>trace('polygonOffset',...x),blendFunc:(...x)=>trace('blend',...x),cullFace:x=>trace('cull',x)
 };
 function recordDraw(){draws++;events.push('draw');const mode=fault('draw');if(mode==='throw')throw Error('injected draw');if(mode==='glError')error=0x0505;}
 const g=new Proxy(api,{get(t,k){if(k in t)return t[k];if(typeof k==='string'&&/^[A-Z_\d]+$/.test(k)){if(!constants.has(k))constants.set(k,++serial);return constants.get(k);}return ()=>{};}});
 for(let i=0;i<16;i++)constants.set('TEXTURE'+i,0x84c0+i);constants.set('NO_ERROR',0);activeTexture=g.TEXTURE0;
 return {g,canvas:{width:320,height:180,getContext:()=>g},
  attach(renderer){renderer._u=(p,name,type,value)=>trace('uniform',p.p.hash,name,type,numeric(value));},
  begin(){hash=useHashes?createHash('sha256'):null;draws=uploadBytes=0;events=[];},
  finish(){const out={hash:hash?.digest('hex')??null,draws,uploadBytes,liveBuffers:buffers.size,liveVAOs:vaos.size,liveBytes:[...buffers].reduce((n,b)=>n+b.bytes,0),createdBuffers,deletedBuffers,deletedVAOs,events:[...events]};hash=null;return out;},
  inject(name,remaining=1,mode='throw'){fail={name,remaining,mode};},lose(v=true){lost=v;}
 };
}
const material={kind:'stone',color:[.4,.5,.6],roughness:.7},obj=(mesh,position=[0,0,0],mat=material)=>({mesh,position,material:mat});
export const makeFrame=(objects,eye=[0,1.2,3],time=0)=>({objects,camera:{eye,target:[0,0,0],fov:48},sun:{direction:[.7,1,.4]},environment:{},time});
export function syntheticSequence(length=36){
 const bed=obj(box(8,.8,8),[0,-1,0]),a=obj(box(.2,.3,.4),[-.5,.4,0]),b=obj(box(.4,.2,.3),[.5,.4,0]),pool=obj(plane(5,5,4,4),[0,0,0],{kind:'water-clear-pool',color:[.4,.8,.9],absorption:[.5,.1,.04],waterLevel:0,depth:.7,planarReflection:true});
 const frames=[];
 for(let i=0;i<length;i++){
  const phase=box(.3+i*.001,.3,.3);phase.surfacePhase=new Float32Array(phase.positions.length/3).fill(.25+i/100);
  const active=i%2?a:b,objects=[bed,active,obj(phase,[0,.12,0],{kind:'phase-pigment-worn',color:[.6,.12,.08]})];
  if(i%6!==5){objects.push(pool,obj(sphere(.1+i*.001,8,6),[0,.25,0],{kind:'water-clear-droplet',absorption:[.2,.1,.03]}));}
  const f=makeFrame(objects,i%3===0?[0,-.3,1.2]:i%3===1?[0,1.2,3]:[0,3,.3],i/24);
  if(i%8===3&&i%6!==5)f.environment.rasterRefractionProjection='planar-snell';
  frames.push({frame:f,options:{quality:'draft',mesh:i%4===0},active:active.mesh,dynamic:phase});
 }
 return {frames,bed:bed.mesh,a:a.mesh,b:b.mesh,pool:pool.mesh};
}
export function runSequence(RendererClass,sequence){
 const m=recordingGL(),r=new RendererClass(m.canvas);m.attach(r);const records=[];
 for(const item of sequence){m.begin();const stats=r.render(item.frame,item.options),record=m.finish();delete record.events;records.push({...record,stats:{drawCalls:stats.drawCalls,triangles:stats.triangles,planar:stats.planarReflectionPass,refraction:stats.refractionOverscanPass,cache:stats.meshCache??null},entries:r.resources.size});}
 r.dispose();m.begin();const disposed=m.finish();return {records,disposed:{buffers:disposed.liveBuffers,vaos:disposed.liveVAOs,createdBuffers:disposed.createdBuffers,deletedBuffers:disposed.deletedBuffers}};
}

// The public branch retains its original standalone artistic shaft shader.
// This coupon uses the public authored API, not the private finite profile.
export function publicArtisticSequence(length=12){
 const matte={kind:'default',color:[.42,.51,.63],roughness:.7},fixed=obj(box(7,.5,7),[0,-.8,0],matte),frames=[];
 for(let i=0;i<length;i++){
  const f=makeFrame([fixed,obj(box(.7+i*.005,.8,.5),[.15,.25,-.2],matte)],[0,2,5],i/24);
  f.environment={skyTop:[.1,.2,.4],skyHorizon:[.4,.5,.6],fogColor:[.3,.35,.45],fogDensity:0,ambient:.3,exposure:1};
  f.lights=[{position:[.8,2,1],intensity:3,color:[1,.8,.6]}];
  if(i%3!==2)f.environment.volumetricFog={density:.03,scattering:1.2,steps:12,sunShafts:true,localShafts:true};
  frames.push({frame:f,options:{quality:'draft',mesh:i%4===0}});
 }
 return frames;
}
