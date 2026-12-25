import { buildGpuScene } from './gpu-scene.js';
import {cloudUniforms} from './clouds.js';
import {toneMapUniforms} from './tone-map.js';
import {bloomUniforms} from './bloom.js';
import {vacuumUniforms} from './vacuum.js';
import {causticUniforms} from './caustics.js';
import {validatePointLights,MAX_POINT_LIGHTS} from './engine.js';
import { traceWGSL, traceCompatibilityWGSL, traceDirectionalCompatibilityWGSL, presentWGSL } from './webgpu-shaders.js';
import {buildBvhEscapes,buildBvhDirectionalEscapes,chooseGpuTraversal,probePackedScene,probePixels,cameraProbeKey} from './gpu-compat.js';
import { vec3Normalize, vec3Cross, vec3Sub } from './math.js';

const finite=(v,f)=>Number.isFinite(v)?v:f;
const vec=(v,f)=>Array.isArray(v)||ArrayBuffer.isView(v)?[0,1,2].map(i=>finite(v[i],f[i])):f;
const linear=(c)=>c.map(x=>Math.max(0,x));
const srgb=x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
const byteSize=n=>Math.max(32,Math.ceil(n/4)*4);
const usage=()=>globalThis.GPUBufferUsage;
export const GPU_DIAGNOSTIC_AUX_LAYERS=6;
const now=()=>globalThis.performance?.now()??Date.now();
const MOBILE_SCHEDULES=Object.freeze({safe:Object.freeze({tileSize:128,tileBatch:1,postTileBatch:1}),balanced:Object.freeze({tileSize:256,tileBatch:2,postTileBatch:2})});
function* renderTiles(width,height,size=128){
  for(let y=0;y<height;y+=size)for(let x=0;x<width;x+=size)yield {x,y,width:Math.min(size,width-x),height:Math.min(size,height-y)};
}

export function packGpuParams(frame,width,height,nodeCount){
    // Keep original 44 floats and sample-count offset ABI unchanged.
    // Append vec4u count/padding, followed by 8 position+power/color vec4 pairs.
    const p=new Float32Array(48+MAX_POINT_LIGHTS*8);
    const u=new Uint32Array(p.buffer);
    const set=(i,v,w)=>p.set([...v,w],i*4);
    const c=frame.camera??{};
    const eye=vec(c.eye,[0,3,7]),target=vec(c.target,[0,0,0]);
    const f=vec3Normalize(vec3Sub(target,eye));
    if(!Math.hypot(...f))throw new Error('Camera eye and target must differ');
    let r=vec3Normalize(vec3Cross(f,[0,1,0]));
    if(Math.hypot(...r)<0.001)r=vec3Normalize(vec3Cross(f,[0,0,1]));
    const up=vec3Cross(r,f);
    const vf=Math.tan(Math.max(1,Math.min(175,finite(c.fov,38)))*Math.PI/360);
    const sun=frame.sun??{},env=frame.environment??{};
    let d=vec3Normalize(vec(sun.direction,[0.3,1,0.2]));if(!Math.hypot(...d))d=[0,1,0];
    set(0,eye,0);set(1,f,vf*width/height);set(2,r,0);set(3,up,vf);
    set(4,d,Math.max(0,finite(sun.intensity,1.2))*2.2);
    set(5,linear(vec(sun.color,[1,.86,.66])),0);
    set(6,linear(vec(env.skyTop,[.16,.27,.42])),0);
    set(7,linear(vec(env.skyHorizon,[.46,.40,.34])),0);
    set(8,linear(vec(env.fogColor,[.48,.42,.37])),Math.max(0,finite(env.fogDensity,0)));
    u.set([width,height,0,nodeCount],36);
    p.set([Math.max(.15,Math.min(1.0,finite(env.ambient,.38)))*1.45,Math.max(.1,finite(env.exposure,1)),0,0],40);
    const lights=frame.lights===undefined?[]:validatePointLights(frame.lights);
    u[44]=lights.length;
    for(let i=0;i<lights.length;i++){
      const light=lights[i],offset=48+i*8;
      const packed=[...light.position,light.intensity,...Array.from(light.color,srgb),0];
      if(!packed.every(v=>Number.isFinite(Math.fround(v))))throw RangeError('Point light exceeds GPU float range');
      p.set(packed,offset);
    }
    // Optional sky uses only existing reserved float components, keeping 448 B,
    // camera, tile, sample, light count and light data offsets unchanged.
    const clouds=cloudUniforms(env,frame.time),a=clouds.a,b=clouds.b;
    p[27]=a[0];p[31]=a[1];p[3]=a[2];p[11]=a[3];p[23]=b[3];p.set(b.slice(0,3),45);
    // Point-light color.w pads 0/1 are unused by trace and all light code.
    // Read only by the post pass; no changes to 448-byte uniform ABI.
    const tone=toneMapUniforms(env);p[55]=tone.shadows;p[63]=tone.highlights;
    // Post-only optional confidence-adaptive detail recovery; third light pad.
    p[71]=Math.min(1,Math.max(0,finite(env.reconstructionDetail,0)));
    // Directional disk tangent, 0 retains old .013; -1 is explicit zero radius.
    if(Number.isFinite(sun.angularRadius))p[79]=sun.angularRadius<=0?-1:Math.tan(Math.min(.6,sun.angularRadius));
    // Bloom belongs to a separate post-only 16-byte buffer. misc.zw are trace tile origins.
    const bloom=bloomUniforms(env),postF32=new Float32Array([bloom.intensity,bloom.threshold,bloom.radius,0]);
    // Vacuum consumes only remaining color.w padding of light slots 4..7.
    const vacuum=vacuumUniforms(env,sun);
    if(vacuum.rgba[3]){p[87]=1;p[95]=vacuum.rgba[0];p[103]=vacuum.rgba[1];p[111]=vacuum.rgba[2];p[35]=0;p[40]=Math.max(0,Math.min(1,finite(env.ambient,.38)))*1.45;p[79]=vacuum.angularRadius>0?Math.tan(vacuum.angularRadius):-1;}
    // Mutually exclusive with vacuum, use same four existing optional pads.
    // Marker -1 is water caustics, +1 is vacuum; preserve the 448-byte ABI.
    const caustics=causticUniforms(env,frame.time);
    if(caustics.params[0]>0){p[87]=-1;p[95]=caustics.params[0];p[103]=caustics.params[1];p[111]=caustics.params[2];}
    return {f32:p,u32:u,postF32};
  }

/** Prefer a high-performance adapter, but allow the browser's regular hardware
 * selection if a mobile implementation declines that preference. Never force
 * a software adapter. The returned adapter identity remains reported. */
export async function requestWebGpuAdapter(gpu=globalThis.navigator?.gpu){
  if(!gpu)return null;
  const preferred=await gpu.requestAdapter({powerPreference:'high-performance'});
  return preferred??await gpu.requestAdapter();
}
/** Progressive native-WebGPU renderer. No fallback or implicit emulation. */
export class WebGpuRenderer {
  static async create(canvas,{onStatus=()=>{},traversal='auto',mobileMode='auto',diagnostics=false}={}){
    if(!['auto','balanced','safe'].includes(mobileMode))throw Error('Invalid mobile scheduling mode');
    if (!globalThis.navigator?.gpu) throw new Error('WebGPU unavailable. Requires a secure context and a browser with WebGPU enabled.');
    try{onStatus({state:'requesting-adapter',message:'Solicitando adaptador WebGPU…'});}catch{}
    const adapter=await requestWebGpuAdapter(navigator.gpu);
    if(!adapter)throw new Error('No WebGPU adapter available on this device.');
    try{onStatus({state:'requesting-device',message:'Solicitando dispositivo WebGPU…'});}catch{}
    const device=await adapter.requestDevice();
    const context=canvas.getContext('webgpu');
    if(!context){device.destroy();throw new Error('WebGPU canvas unavailable. Use a new canvas without a WebGL context.');}
    const format=navigator.gpu.getPreferredCanvasFormat();
    const renderer=new WebGpuRenderer(canvas,adapter,device,context,format,onStatus,traversal,mobileMode,{diagnostics});
    try{await renderer.#initialize();return renderer;}
    catch(error){renderer.dispose();throw error;}
  }
  constructor(canvas,adapter,device,context,format,onStatus,traversal='auto',mobileMode='auto',{diagnostics=false}={}){
    Object.assign(this,{canvas,adapter,device,context,format,onStatus,samples:0,_outputSamples:0,width:0,height:0,disposed:false});
    this.diagnostics=diagnostics===true;
    this.traversal=chooseGpuTraversal(adapter,globalThis.navigator?.userAgent??'',traversal);
    if(!['auto','balanced','safe'].includes(mobileMode))throw Error('Invalid mobile scheduling mode');
    this.mobileMode=this.traversal==='threaded-compat'?(mobileMode==='safe'?'safe':'balanced'):null;
    this._mobileSchedule=this.mobileMode?MOBILE_SCHEDULES[this.mobileMode]:null;
    this.traversalDetail=this.mobileMode==='balanced'?'directional-xz-ropes':this.mobileMode==='safe'?'escape-left-first':'stack-near-first';
    this.info={backend:'WebGPU compute path tracing',...(this.diagnostics?{diagnostics:true,diagnosticAuxLayers:GPU_DIAGNOSTIC_AUX_LAYERS}:{}),traversal:this.traversal,traversalDetail:this.traversalDetail,mobileMode:this.mobileMode,mobileModeRequested:mobileMode,
      tileSize:this._mobileSchedule?.tileSize??null,tileBatch:this._mobileSchedule?.tileBatch??null,postTileBatch:this._mobileSchedule?.postTileBatch??null,adapter:{
      vendor:adapter.info?.vendor??'',architecture:adapter.info?.architecture??'',
      device:adapter.info?.device??'',description:adapter.info?.description??'',
      isFallbackAdapter:adapter.info?.isFallbackAdapter??adapter.isFallbackAdapter??null
    },maxStorageBuffer:device.limits.maxStorageBufferBindingSize,maxTextureDimension2D:device.limits.maxTextureDimension2D,maxDimension:Math.min(4096,device.limits.maxTextureDimension2D)};
    this._queue=Promise.resolve();
    this._buffers=[];
    this._lost=null;
    this._gpuError=null;
    this._reuseKey=null;
    this.device.lost.then(info=>{this._lost=info.message||info.reason;this._reuseKey=null;if(!this.disposed)this.#status('device-lost',{message:this._lost});});
    this.device.addEventListener?.('uncapturederror',event=>{this._reuseKey=null;this._gpuError=event.error?.message||'Uncaptured WebGPU error';this.#status('error',{message:this._gpuError});});
  }
  get outputSamples(){return this._outputSamples;}
  get isUsable(){return !this.disposed&&!this._lost&&!this._gpuError;}
  get lost(){return this._lost;}
  #status(state,extra={}){try{this.onStatus({state,samples:this.samples,width:this.width,height:this.height,info:this.info,...extra});}catch{}}
  #check(){if(this.disposed)throw new Error('WebGPU renderer disposed');if(this._lost)throw new Error('WebGPU device lost: '+this._lost);if(this._gpuError)throw new Error('WebGPU device error: '+this._gpuError);}
  #enqueue(task){
    const promise=this._queue.then(()=>{this.#check();return task();});
    this._queue=promise.catch(()=>{this._reuseKey=null;});
    return promise;
  }
  async #initialize(){
    this.#status('compiling',{message:'Compilando los shaders WebGPU. En móviles esta etapa puede tardar.'});
    let trace=this.traversalDetail==='directional-xz-ropes'?traceDirectionalCompatibilityWGSL:this.traversal==='threaded-compat'?traceCompatibilityWGSL:traceWGSL;
    if(this.diagnostics){
      const {diagnosticTraceWGSL,diagnosticCompatibilityWGSL,diagnosticDirectionalWGSL}=await import('./webgpu-diagnostics.js');
      trace=this.traversalDetail==='directional-xz-ropes'?diagnosticDirectionalWGSL:this.traversal==='threaded-compat'?diagnosticCompatibilityWGSL:diagnosticTraceWGSL;
      if(typeof trace!=='string'||!trace.length)throw Error('WebGPU diagnostic shader unavailable');
    }
    const mod=this.device.createShaderModule({label:this.diagnostics?'CineForge diagnostic trace WGSL':'CineForge path trace WGSL',code:trace});
    const post=this.device.createShaderModule({label:'CineForge spatial filter and tone mapping WGSL',code:presentWGSL});
    for(const shader of [mod,post]){
      if(!shader.getCompilationInfo)continue;
      const result=await shader.getCompilationInfo();
      const errors=result.messages.filter(m=>m.type==='error');
      if(errors.length)throw new Error(errors.map(e=>`${e.lineNum}:${e.linePos} ${e.message}`).join('\n'));
    }
    this.tracePipeline=await this.device.createComputePipelineAsync({layout:'auto',compute:{module:mod,entryPoint:'main'}});
    this.presentPipeline=await this.device.createRenderPipelineAsync({
      layout:'auto',vertex:{module:post,entryPoint:'vertex'},fragment:{module:post,entryPoint:'fragment',targets:[{format:this.format}]},
      primitive:{topology:'triangle-list'}
    });
    this.#check();
    this.#status('ready',{message:'Motor WebGPU inicializado.'});
  }
  #buffer(label,data,size=null,extraUsage=0){
    const flags=usage();
    const n=byteSize(size??data.byteLength);
    if(n>this.device.limits.maxStorageBufferBindingSize||n>this.device.limits.maxBufferSize)throw new Error(`${label}: ${n} bytes exceed GPU buffer limit`);
    const b=this.device.createBuffer({label,size:n,usage:flags.STORAGE|flags.COPY_DST|extraUsage});
    this._buffers.push(b);
    if(data?.byteLength)this.device.queue.writeBuffer(b,0,data);
    return b;
  }
  // Validation-only scopes miss mobile allocation/driver failures. Capture
  // all three WebGPU error classes and balance every scope, even on throws.
  #pushGpuScopes(){for(const filter of ['internal','out-of-memory','validation'])this.device.pushErrorScope(filter);}
  async #popGpuScopes(){
    let error=null;
    for(let i=0;i<3;i++){try{error=(await this.device.popErrorScope())??error;}catch(e){error??=e;}}
    return error;
  }
  #release(){
    this._reuseKey=null;
    for(const b of this._buffers)b.destroy();
    this._buffers=[];
    this._sceneBuffers=null;this._guideBuffer=null;this._diagnosticAuxBuffer=null;this._expectedProbe=null;this._probeResult=null;this._probeFrame=null;
    this.traceGroup=null;this.presentGroup=null;
    this._output?.destroy();
    this._output=null;this._outputSamples=0;
    this.uniform?.destroy();this.postUniform?.destroy();this.postUniform=null;
    this.uniform=null;
  }
  async #uploadScene(frame,scene,width,height,start,notify=true){
      width=Math.floor(width);height=Math.floor(height);
      const max=this.info.maxDimension;
      if(!(width>0&&height>0&&width<=max&&height<=max))throw new Error(`Invalid WebGPU dimensions: use 1–${max} pixels per axis`);
      const workLimit=this.device.limits.maxComputeWorkgroupsPerDimension*8;
      if(width>workLimit||height>workLimit)throw new Error('Image exceeds adapter dispatch limits');
      this.#check();
      const auxBytes=width*height*16*(this.diagnostics?GPU_DIAGNOSTIC_AUX_LAYERS:1);
      const sizes=[scene.triangles.byteLength,scene.nodes.byteLength,scene.materials.byteLength,width*height*16,auxBytes];
      const limit=Math.min(this.device.limits.maxStorageBufferBindingSize,this.device.limits.maxBufferSize);
      if(sizes.some(n=>n>limit))throw new Error('Scene or image storage exceeds WebGPU adapter limits; reduce scene complexity or resolution.');
      const params=packGpuParams(frame,width,height,scene.nodeCount);
      const escapes=this.traversalDetail==='directional-xz-ropes'?buildBvhDirectionalEscapes(scene.nodes,scene.nodeCount):this.traversal==='threaded-compat'?buildBvhEscapes(scene.nodes,scene.nodeCount):null;
      const compactProbeBytes=escapes?probePixels(width,height).length*16:0;
      if(width*height*16+compactProbeBytes>limit)throw Error('Image guide storage exceeds WebGPU adapter limit');
      const expected=probePackedScene(scene,params,width,height);
      this.#release();
      this._animationPlan=null;
      this.samples=0;this.width=width;this.height=height;
      this.canvas.width=width;this.canvas.height=height;
      this._params=params;this._expectedProbe=expected;this._probeFrame=frame;
      const flags=usage();
      this.#pushGpuScopes();
      let uploadError;
      try{
        this.context.configure({device:this.device,format:this.format,alphaMode:'opaque',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
        this.uniform=this.device.createBuffer({label:'frame parameters',size:params.f32.byteLength,usage:flags.UNIFORM|flags.COPY_DST});
        this.postUniform=this.device.createBuffer({label:'optical bloom post parameters',size:params.postF32.byteLength,usage:flags.UNIFORM|flags.COPY_DST});
        const tri=this.#buffer('triangles',scene.triangles),nodes=this.#buffer('BVH',scene.nodes),materials=this.#buffer('materials',scene.materials);
        this._sceneBuffers={triangles:tri,nodes,materials};
        const acc=this.#buffer('accumulation',null,width*height*16),guide=this.#buffer('normal/depth guides',null,width*height*16+compactProbeBytes,flags.COPY_SRC??0),aux=this.#buffer(this.diagnostics?'diagnostic aux layers':'linear albedo and luminance squared moment',null,auxBytes,this.diagnostics?(flags.COPY_SRC??0):0);
        this._output=this.device.createTexture({label:'persistent rendered frame',size:[width,height],format:this.format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
        this._guideBuffer=guide;
        this._diagnosticAuxBuffer=this.diagnostics?aux:null;
        const items=[this.uniform,tri,nodes,materials,acc,guide,aux];
        if(escapes)items.push(this.#buffer(this.traversalDetail==='directional-xz-ropes'?'threaded BVH directional ropes':'threaded BVH escapes',escapes));
        this.traceGroup=this.device.createBindGroup({layout:this.tracePipeline.getBindGroupLayout(0),entries:items.map((buffer,binding)=>({binding,resource:{buffer}}))});
        this.presentGroup=this.device.createBindGroup({layout:this.presentPipeline.getBindGroupLayout(0),entries:[this.uniform,acc,guide,aux,this.postUniform].map((buffer,binding)=>({binding,resource:{buffer}}))});
      }catch(error){uploadError=error;}
      const gpuError=await this.#popGpuScopes();
      if(uploadError||gpuError){this.#release();this.samples=0;throw uploadError??new Error('WebGPU allocation/configuration: '+gpuError.message);}
      this.#check();
      const sceneBytes=scene.triangles.byteLength+scene.nodes.byteLength+scene.materials.byteLength+(escapes?.byteLength??0);
      this.info={...this.info,sceneBytes,frameStorageBytes:width*height*52+compactProbeBytes+(this.diagnostics?auxBytes-width*height*16:0),tileSize:escapes?this._mobileSchedule.tileSize:null,tileBatch:escapes?this._mobileSchedule.tileBatch:null,postTileBatch:escapes?this._mobileSchedule.postTileBatch:null,compactProbe:!!escapes,pointLightCount:params.u32[44],triangleCount:scene.triangleCount,nodeCount:scene.nodeCount,materialCount:scene.materialCount,buildMs:scene.buildMs,uploadAndBuildMs:now()-start,totalSampleMs:0,lastSampleMs:0,totalTraceMs:this.mobileMode?0:null,lastTraceMs:this.mobileMode?0:null,totalFilterMs:this.mobileMode?0:null,lastFilterMs:this.mobileMode?0:null,animationOptimized:false,animationWriteBytes:0,geometryReused:false};
      if(notify)this.#status('frame-ready');
      return this;
  }
  /** Opt-in reuseKey is the caller's assertion that every visible object's
   * mesh, transform and material are identical to the last uploaded pose.
   * It must change for any geometry/material change. Never inferred from time. */
  async setFrame(frame,{width=this.canvas.width||640,height=this.canvas.height||360,reuseKey=null}={}){
    return this.#enqueue(async()=>{
      const start=now();
      width=Math.floor(width);height=Math.floor(height);
      const key=typeof reuseKey==='string'&&reuseKey.length?reuseKey:null;
      if(key!==null&&key===this._reuseKey&&!this._animationPlan&&
         this.width===width&&this.height===height&&this._sceneBuffers&&this.uniform&&this.traceGroup&&this.presentGroup&&this._output){
        const params=packGpuParams(frame,width,height,this.info.nodeCount);
        // Count zero overwrites all accumulation and guide storage in WGSL.
        this.samples=0;this._outputSamples=0;this._params=params;this._probeResult=null;this._probeFrame=frame;
        if(this._expectedProbe?.key!==cameraProbeKey(params))this._expectedProbe=null;
        this.info={...this.info,pointLightCount:params.u32[44],buildMs:0,uploadAndBuildMs:now()-start,totalSampleMs:0,lastSampleMs:0,totalTraceMs:this.mobileMode?0:null,lastTraceMs:this.mobileMode?0:null,totalFilterMs:this.mobileMode?0:null,lastFilterMs:this.mobileMode?0:null,
          animationOptimized:false,animationWriteBytes:0,geometryReused:true};
        this.#status('frame-ready');
        return this;
      }
      this._reuseKey=null;
      this.#status('building',{message:'Preparando geometría y BVH…'});
      const scene=await buildGpuScene(frame);
      await this.#uploadScene(frame,scene,width,height,start,false);
      this._reuseKey=key;
      this.#status('frame-ready');
      return this;
    });
  }
  /** Set a pose from a reusable, partitioned animation scene. Static uploads
   * are retained; changed dynamic buffers use validated byte ranges. */
  async setAnimationFrame(plan,index,{width=this.canvas.width||640,height=this.canvas.height||360}={}){
    if(typeof plan?.frame!=='function'||typeof plan.update!=='function')throw new Error('Invalid GPU animation plan');
    return this.#enqueue(async()=>{
      width=Math.floor(width);height=Math.floor(height);
      const start=now();
      this._reuseKey=null;
      this.#status('building',{message:'Preparando geometría y BVH…'});
      if(this.traversal==='threaded-compat'){
        // Threaded escape indices depend on exact complete node topology.
        // Build each compatibility pose, retaining the desktop animation path.
        const frame=plan.frame(index);
        this.#status('animation-fallback',{message:'BVH completa en modo compatible móvil'});
        return this.#uploadScene(frame,await buildGpuScene(frame),width,height,start);
      }
      const update=await plan.update(index);
      this.#check();
      if(!update)throw new Error('Invalid animation buffer update');
      if(update.optimized===false){
        this.#status('animation-fallback',{message:update.reason});
        return this.#uploadScene(update.frame??plan.frame(index),update.scene??await buildGpuScene(plan.frame(index)),width,height,start);
      }
      if(!Array.isArray(update.writes))throw new Error('Invalid animation buffer update');
      const frame=update.frame??plan.frame(index);
      const params=packGpuParams(frame,width,height,update.nodeCount);
      if(this._animationPlan!==plan||this.width!==width||this.height!==height||!this.uniform){
        await this.#uploadScene(frame,plan.initialScene,width,height,start,false);
        this._animationPlan=plan;
      }
      const prepared=[];
      for(const {buffer,offset,data} of update.writes){
        const target=this._sceneBuffers?.[buffer];
        if(!target||!Number.isSafeInteger(offset)||offset<0||offset%4||
          !(data instanceof ArrayBuffer||ArrayBuffer.isView(data))||!Number.isSafeInteger(data.byteLength)||data.byteLength%4||
          offset+data.byteLength>target.size)throw new Error('Invalid animation buffer byte range: '+buffer);
        if(data.byteLength)prepared.push({target,offset,data});
      }
      this.#pushGpuScopes();
      let writeError;
      try{
        for(const {target,offset,data} of prepared)this.device.queue.writeBuffer(target,offset,data);
      }catch(error){writeError=error;}
      const validation=await this.#popGpuScopes();
      if(writeError||validation){this.#release();this._animationPlan=null;this.samples=0;throw writeError??new Error(validation.message);}
      this.samples=0;this._outputSamples=0;this._params=params;this._expectedProbe=null;this._probeResult=null;this._probeFrame=frame;
      this.info={...this.info,pointLightCount:params.u32[44],triangleCount:update.triangleCount,nodeCount:update.nodeCount,
        materialCount:update.materialCount,buildMs:update.buildMs,uploadAndBuildMs:now()-start,totalSampleMs:0,lastSampleMs:0,totalTraceMs:this.mobileMode?0:null,lastTraceMs:this.mobileMode?0:null,totalFilterMs:this.mobileMode?0:null,lastFilterMs:this.mobileMode?0:null,
        geometryReused:false,animationOptimized:true,animationWriteBytes:prepared.reduce((n,x)=>n+x.data.byteLength,0)};
      this.#status('frame-ready');
      return this;
    });
  }
  async #sampleCompatibility(count,baseSamples,present,filter){
    const {tileSize,tileBatch,postTileBatch}=this._mobileSchedule;
    const tiles=[...renderTiles(this.width,this.height,tileSize)];
    let computeWaits=0,postPasses=0,lastProgress=now();const traceStart=now();
    const progress=(stage,data,force=false)=>{const at=now();if(force||at-lastProgress>=500){lastProgress=at;this.#status('sampling-progress',{stage,batchTarget:baseSamples+count,...data});}};
    for(let i=0;i<count;i++){
      this._params.u32[38]=baseSamples+i;
      for(let j=0;j<tiles.length;j++){
        this.#check();const tile=tiles[j];
        this._params.f32[42]=tile.x;this._params.f32[43]=tile.y;
        // writeBuffer and submit operations are ordered on the same queue:
        // each tile sees its own coordinates, never the last CPU update.
        this.device.queue.writeBuffer(this.uniform,0,this._params.f32);
        const enc=this.device.createCommandEncoder();
        const pass=enc.beginComputePass();pass.setPipeline(this.tracePipeline);pass.setBindGroup(0,this.traceGroup);
        pass.dispatchWorkgroups(Math.ceil(tile.width/8),Math.ceil(tile.height/8));pass.end();
        this.device.queue.submit([enc.finish()]);
        if((j+1)%tileBatch===0||j===tiles.length-1){
          await this.device.queue.onSubmittedWorkDone();this.#check();computeWaits++;
          progress('compute',{tile:j+1,tiles:tiles.length,sample:baseSamples+i+1,completedSamples:baseSamples+i+(j===tiles.length-1?1:0),completedTiles:i*tiles.length+j+1,totalTiles:count*tiles.length},i===count-1&&j===tiles.length-1);
        }
      }
    }
    const traceMs=now()-traceStart;
    this.info.lastComputeTiles=tiles.length*count;this.info.lastComputeWaits=computeWaits;
    this.info.lastTraceMs=traceMs;this.info.totalTraceMs+=traceMs;
    if(!filter){this.info.lastPostTiles=0;this.info.lastPostPasses=0;this.info.lastPostWaits=0;this.info.lastFilterMs=0;return;}
    await this.#filterCompatibility(present,progress,baseSamples+count);
  }
  async #filterCompatibility(present,progress=()=>{},completedSamples=this.samples){
    const {tileSize,postTileBatch}=this._mobileSchedule;
    const tiles=[...renderTiles(this.width,this.height,tileSize)];
    let postPasses=0;const filterStart=now();
    // Postfilter has the same absolute fragment coordinates and read-only
    // input as the full-screen pass. Group adjacent scissored tiles in one
    // pass; this saves load/store cycles and waits without changing pixels.
    this._params.f32[42]=0;this._params.f32[43]=0;
    this.device.queue.writeBuffer(this.uniform,0,this._params.f32);
    for(let i=0;i<tiles.length;i+=postTileBatch){
      this.#check();const end=Math.min(i+postTileBatch,tiles.length);
      const enc=this.device.createCommandEncoder();
      const render=enc.beginRenderPass({colorAttachments:[{view:this._output.createView(),loadOp:i===0?'clear':'load',storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});
      render.setPipeline(this.presentPipeline);render.setBindGroup(0,this.presentGroup);
      for(let j=i;j<end;j++){
        const tile=tiles[j];render.setScissorRect(tile.x,tile.y,tile.width,tile.height);render.draw(3);
      }
      render.end();
      if(end===tiles.length&&present)enc.copyTextureToTexture({texture:this._output},{texture:this.context.getCurrentTexture()},[this.width,this.height]);
      this.device.queue.submit([enc.finish()]);
      await this.device.queue.onSubmittedWorkDone();this.#check();postPasses++;
      progress('post',{tile:end,tiles:tiles.length,sample:completedSamples,completedSamples,completedTiles:end,totalTiles:tiles.length},end===tiles.length);
    }
    this.info.lastFilterMs=now()-filterStart;this.info.totalFilterMs+=this.info.lastFilterMs;
    this.info.lastPostTiles=tiles.length;
    this.info.lastPostPasses=postPasses;
    this.info.lastPostWaits=postPasses;
  }
  async sample(count=1,{present=true,filter=true}={}){
    if(!Number.isInteger(count)||count<1||count>4096)throw new Error('Invalid sample count');
    return this.#enqueue(async()=>{
      if(!this.traceGroup||!this.uniform)throw new Error('Call setFrame before sample');
      if(this.diagnostics&&(count!==1||this.samples!==0))throw Error('Diagnostic rendering requires exactly one sample per pose');
      const start=now(),baseSamples=this.samples;present=!!present&&!!filter;
      this.#status('sampling',this.traversal==='threaded-compat'?{message:'Calculando por bloques WebGPU de '+this._mobileSchedule.tileSize+'×'+this._mobileSchedule.tileSize+' · modo '+this.mobileMode+'…'}:{});
      // Each sample has ordered uniform data; present only after the final
      // pass. Bound outstanding submissions to eight for device safety.
      this.#pushGpuScopes();
      let sampleError;
      try{
        this.device.queue.writeBuffer(this.postUniform,0,this._params.postF32);
        if(this.traversal==='threaded-compat'){await this.#sampleCompatibility(count,baseSamples,present,filter);}
        else for(let i=0;i<count;i++){
          this.#check();
          this._params.u32[38]=baseSamples+i;
          this.device.queue.writeBuffer(this.uniform,0,this._params.f32);
          const encoder=this.device.createCommandEncoder();
          const pass=encoder.beginComputePass();
          pass.setPipeline(this.tracePipeline);pass.setBindGroup(0,this.traceGroup);
          pass.dispatchWorkgroups(Math.ceil(this.width/8),Math.ceil(this.height/8));pass.end();
          if(i===count-1&&filter){
            const render=encoder.beginRenderPass({colorAttachments:[{view:this._output.createView(),loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});
            render.setPipeline(this.presentPipeline);render.setBindGroup(0,this.presentGroup);render.draw(3);render.end();
            if(present)encoder.copyTextureToTexture({texture:this._output},{texture:this.context.getCurrentTexture()},[this.width,this.height]);
          }
          this.device.queue.submit([encoder.finish()]);
          if(i%8===7||i===count-1){
            await this.device.queue.onSubmittedWorkDone();this.#check();
          }
        }
      }catch(error){sampleError=error;}
      finally{this._params.f32[42]=0;this._params.f32[43]=0;}
      const validation=await this.#popGpuScopes();
      if(sampleError||validation){
        // A failed pass can leave accumulation inconsistent. Never report
        // stale samples; a retry starts at zero and rewrites guides.
        this.samples=0;this._outputSamples=0;this._probeResult=null;
        throw sampleError??new Error(validation.message);
      }
      this.samples=baseSamples+count;if(filter)this._outputSamples=this.samples;
      this.info.lastSampleMs=(now()-start)/count;
      this.info.totalSampleMs+=now()-start;
      this.#status('sample-ready',{presented:!!present,filtered:!!filter,outputSamples:this._outputSamples});
      return this;
    });
  }
  /** Apply the same final postfilter to all already-completed samples.
   * Useful after pausing an accumulation-only batch. No ray is retraced. */
  async filterAccumulation({present=true}={}){
    return this.#enqueue(async()=>{
      if(!this.samples||!this.uniform||!this._output)throw Error('No completed physical samples to filter');
      if(this._outputSamples===this.samples&&!present)return this;
      this.#pushGpuScopes();let error;
      try{
        this._params.u32[38]=this.samples-1;this.device.queue.writeBuffer(this.postUniform,0,this._params.postF32);
        if(this.traversal==='threaded-compat')await this.#filterCompatibility(present);
        else{
          this.device.queue.writeBuffer(this.uniform,0,this._params.f32);
          const enc=this.device.createCommandEncoder();
          const render=enc.beginRenderPass({colorAttachments:[{view:this._output.createView(),loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});
          render.setPipeline(this.presentPipeline);render.setBindGroup(0,this.presentGroup);render.draw(3);render.end();
          if(present)enc.copyTextureToTexture({texture:this._output},{texture:this.context.getCurrentTexture()},[this.width,this.height]);
          this.device.queue.submit([enc.finish()]);await this.device.queue.onSubmittedWorkDone();this.#check();
        }
      }catch(e){error=e;}
      const gpuError=await this.#popGpuScopes();
      if(error||gpuError){this._outputSamples=0;throw error??new Error(gpuError.message);}
      this._outputSamples=this.samples;this.#status('sample-ready',{presented:!!present,filtered:true,outputSamples:this._outputSamples});
      return this;
    });
  }
  /** Verify actual first-hit guide depths at a deterministic pixel grid.
   * CPU ray tests identify expected geometry without keeping large scene
   * buffers alive. Cached until a new pose or failed accumulation. */
  async verifyFrame(){
    try{
      return await this.#enqueue(async()=>{
        if(this._probeResult)return this._probeResult;
        let expected=this._expectedProbe;const indices=expected?.indices??probePixels(this.width,this.height);
        const common={pixelCount:indices.length,expectedHitPixels:expected?.expectedHitPixels??null,
          expectedHitFraction:expected?expected.expectedHitPixels/indices.length:null,traversal:this.traversal,readback:this.traversal==='threaded-compat'?'compact':'sparse'};
        const unavailable=reason=>({...common,status:'unavailable',hitPixels:null,hitFraction:null,reason});
        if(!this.samples||!this._guideBuffer||!indices.length)return unavailable('No completed physical sample');
        this.#pushGpuScopes();
        let buffer=null,depths=null,readError;
        try{
          const compact=this.traversal==='threaded-compat';
          buffer=this.device.createBuffer({label:'geometry verification readback',size:indices.length*(compact?16:4),usage:usage().COPY_DST|usage().MAP_READ});
          const enc=this.device.createCommandEncoder();
          if(compact)enc.copyBufferToBuffer(this._guideBuffer,this.width*this.height*16,buffer,0,indices.length*16);
          else for(let i=0;i<indices.length;i++)enc.copyBufferToBuffer(this._guideBuffer,indices[i]*16+12,buffer,i*4,4);
          this.device.queue.submit([enc.finish()]);
          await this.device.queue.onSubmittedWorkDone();this.#check();
          await buffer.mapAsync(GPUMapMode.READ);this.#check();
          const values=new Float32Array(buffer.getMappedRange());
          depths=compact?Float32Array.from({length:indices.length},(_,i)=>values[i*4+3]):values.slice();
          buffer.unmap();
        }catch(e){readError=e;}
        finally{buffer?.destroy();}
        const gpuError=await this.#popGpuScopes();
        if(readError||gpuError){const detail=(readError??gpuError).message;if(/device.*lost|lost.*device/i.test(detail))this._lost=detail;return unavailable('GPU depth readback failed: '+detail);}
        let hitPixels=0,invalid=0;
        for(const depth of depths){if(Number.isFinite(depth)&&depth>0)hitPixels++;else if(depth!==-1)invalid++;}
        // A camera-only or optimized animation update need not retain the
        // large packed scene. Only if the device reports all sky, rebuild a
        // temporary CPU BVH for the exact current pose before rejecting it.
        if(!invalid&&!hitPixels&&!expected&&this._probeFrame){
          try{expected=probePackedScene(buildGpuScene(this._probeFrame),this._params,this.width,this.height);this._expectedProbe=expected;}catch{}
        }
        const result={...common,expectedHitPixels:expected?.expectedHitPixels??null,
          expectedHitFraction:expected?expected.expectedHitPixels/indices.length:null,hitPixels,hitFraction:hitPixels/indices.length};
        if(invalid){this._probeResult={...result,status:'unavailable',reason:'GPU returned '+invalid+' invalid first-hit depths'};}
        else if(hitPixels>0){this._probeResult={...result,status:'ok',reason:'GPU first-hit geometry verified'};}
        else if(expected?.expectedHitPixels>0){this._probeResult={...result,status:'empty-geometry',reason:'CPU predicts visible geometry but GPU reported only sky rays'};}
        else if(expected?.expectedHitPixels===0){this._probeResult={...result,status:'sky-only',reason:'CPU and GPU both report sky-only rays on the probe grid'};}
        else{this._probeResult={...result,status:'unavailable',reason:'GPU reports only sky; no CPU expectation for this changed pose'};}
        this.info={...this.info,geometryVerification:this._probeResult};
        return this._probeResult;
      });
    }catch(error){return {status:'unavailable',hitPixels:null,hitFraction:null,pixelCount:0,expectedHitPixels:null,expectedHitFraction:null,traversal:this.traversal,reason:String(error?.message??error)};}
  }
  /** Present the retained physical frame after the host reveals its canvas.
   * Useful on mobile where a hidden swapchain may be discarded by compositor.
   * Does not trace, filter, change sample count, or read back into CPU memory.
   */
  async present(){
    return this.#enqueue(async()=>{
      if(!this.samples||!this._output)throw new Error('No rendered sample to present');
      if(this._outputSamples!==this.samples)throw Error('Retained image is stale; filterAccumulation before presenting');
      this.#pushGpuScopes();
      let error;
      try{
        const encoder=this.device.createCommandEncoder();
        encoder.copyTextureToTexture({texture:this._output},{texture:this.context.getCurrentTexture()},[this.width,this.height]);
        this.device.queue.submit([encoder.finish()]);
        await this.device.queue.onSubmittedWorkDone();
        this.#check();
      }catch(e){error=e;}
      const gpuError=await this.#popGpuScopes();
      if(error||gpuError)throw error??new Error('WebGPU presentation: '+gpuError.message);
      this.#status('presented');
      return this;
    });
  }
  /** Read back a durable rendered frame, independent of canvas swapchain lifetime. */
  async captureCanvas(){
    return this.#enqueue(async()=>{
      if(!this.samples||!this._output)throw new Error('No rendered sample to capture');
      if(this._outputSamples!==this.samples)throw Error('Retained image is stale; filterAccumulation before capturing');
      const width=this.width,height=this.height,bytesPerRow=Math.ceil(width*4/256)*256;
      this.#pushGpuScopes();
      let buffer=null,pixels=null,captureError;
      try{
        buffer=this.device.createBuffer({size:bytesPerRow*height,usage:usage().COPY_DST|usage().MAP_READ});
        const encoder=this.device.createCommandEncoder();
        encoder.copyTextureToBuffer({texture:this._output},{buffer,bytesPerRow,rowsPerImage:height},[width,height]);
        this.device.queue.submit([encoder.finish()]);
        await buffer.mapAsync(GPUMapMode.READ);
        this.#check();
        const source=new Uint8Array(buffer.getMappedRange());
        pixels=new Uint8ClampedArray(width*height*4);
        const bgra=this.format.startsWith('bgra');
        for(let y=0;y<height;y++)for(let x=0;x<width;x++){
          const i=y*bytesPerRow+x*4,j=(y*width+x)*4;
          pixels[j]=source[i+(bgra?2:0)];pixels[j+1]=source[i+1];
          pixels[j+2]=source[i+(bgra?0:2)];pixels[j+3]=255;
        }
        buffer.unmap();
      }catch(error){captureError=error;}
      finally{buffer?.destroy();}
      const gpuError=await this.#popGpuScopes();
      if(captureError||gpuError)throw captureError??new Error('WebGPU readback: '+gpuError.message);
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Unable to allocate capture canvas');
      ctx.putImageData(new ImageData(pixels,width,height),0,0);
      return canvas;
    });
  }
  /** Read the actual first-hit guide and diagnostic aux storage. One-sample
   * only: the layer semantics are per primary ray, not averages of material
   * IDs or normals. The compatibility compact probe tail is excluded. No
   * extra GPU context or re-trace; returned arrays own their CPU copies. */
  async captureDiagnosticBuffers(){
    return this.#enqueue(async()=>{
      if(!this.diagnostics)throw Error('Diagnostic mode was not enabled');
      if(this.samples!==1||!this._guideBuffer||!this._diagnosticAuxBuffer)throw Error('Complete exactly one diagnostic sample before readback');
      if(!['ok','sky-only'].includes(this._probeResult?.status))throw Error('Diagnostic geometry must pass verifyFrame before readback');
      const {width,height,samples}=this,n=width*height;
      const guideBytes=n*16,auxBytes=n*16*GPU_DIAGNOSTIC_AUX_LAYERS;
      this.#pushGpuScopes();let staging=[],guides,aux,error;
      try{
        const flags=usage();
        for(const [label,size] of [['diagnostic guide readback',guideBytes],['diagnostic aux readback',auxBytes]])staging.push(this.device.createBuffer({label,size,usage:flags.COPY_DST|flags.MAP_READ}));
        const enc=this.device.createCommandEncoder();
        enc.copyBufferToBuffer(this._guideBuffer,0,staging[0],0,guideBytes);
        enc.copyBufferToBuffer(this._diagnosticAuxBuffer,0,staging[1],0,auxBytes);
        this.device.queue.submit([enc.finish()]);await this.device.queue.onSubmittedWorkDone();this.#check();
        // Sequential mapping keeps failure handling deterministic on phones.
        const read=async b=>{await b.mapAsync(GPUMapMode.READ);try{this.#check();return new Float32Array(b.getMappedRange()).slice();}finally{b.unmap();}};
        guides=await read(staging[0]);aux=await read(staging[1]);
        if(guides.length!==n*4||aux.length!==n*4*GPU_DIAGNOSTIC_AUX_LAYERS||!guides.every(Number.isFinite)||!aux.every(Number.isFinite))throw Error('Diagnostic GPU readback contained invalid or incomplete values');
        for(let i=3;i<guides.length;i+=4)if(!(guides[i]===-1||guides[i]>0))throw Error('Diagnostic GPU readback contained invalid first-hit depth');
        const indices=this._expectedProbe?.indices??probePixels(width,height);
        let actualHits=0;for(const pixel of indices)if(guides[pixel*4+3]>0)actualHits++;
        if(actualHits!==this._probeResult.hitPixels)throw Error('Diagnostic full guide did not match verified GPU geometry probe');
      }catch(e){error=e;}
      finally{for(const b of staging)b.destroy();}
      const gpuError=await this.#popGpuScopes();
      if(error||gpuError)throw error??new Error('WebGPU diagnostic readback: '+gpuError.message);
      this.#check();return {width,height,samples,guides,aux,auxLayers:GPU_DIAGNOSTIC_AUX_LAYERS};
    });
  }
  async capture(){
    const canvas=await this.captureCanvas();
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Canvas capture failed')),'image/png'));
  }
  dispose(){
    if(this.disposed)return;
    this.disposed=true;this.#release();
    try{this.context.unconfigure();}catch{}
    try{this.device.destroy();}catch{}
  }
}
