import {preC116PointShadowSource} from './c116-point-shadow-frozen-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {Renderer,rasterShaderSources} from '../src/renderer.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {packGpuParams} from '../src/webgpu-renderer.js';
import {probePackedScene} from '../src/gpu-compat.js';
import {traceWGSL,presentWGSL} from '../src/webgpu-shaders.js';
import {vertexColorMultiplierRoute,vertexColorNeedsShader,quantizeVertexMultiplier} from '../src/vertex-color-multiplier.js';
import {vertexColorRasterSources} from '../src/vertex-color-preview.js';
import {makeVertexColorMultiplierTraceWGSL as shaderFor} from '../src/vertex-color-multiplier-wgsl.js';
import {recordingGL,makeFrame,syntheticSequence,runSequence} from './renderer-mesh-cache-harness.mjs';
import {box} from '../src/geometry.js';
const opt={quality:'draft',vertexColorExperiment:true},material={kind:'sedimentary-rock-grain',color:[.56,.34,.215],roughness:.86,grain:.72,metallic:0};
const solid=(mesh=box(1,1,1),x=0)=>({mesh,position:[x,0,0],material});
const color=(obj,value=1)=>({...obj,vertexColorMultiplier:new Float32Array(obj.mesh.positions.length).fill(value)});
const frameOpts=(f,options={})=>[{frame:f,options:{quality:'draft',...options}}];
const bytes=v=>v instanceof ArrayBuffer?Buffer.from(v):Buffer.from(v.buffer,v.byteOffset,v.byteLength), sha=v=>crypto.createHash('sha256').update(typeof v==='string'?v:bytes(v)).digest('hex');
function packedEqual(a,b){assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort());for(const k of Object.keys(a))if(k!=='buildMs'){if(k==='triangles'||k==='nodes'||k==='materials')assert(bytes(a[k]).equals(bytes(b[k])),k);else assert.deepEqual(a[k],b[k],k);}}
function paramsEqual(fa,fb,pa,pb,w=640,h=360){const a=packGpuParams(fa,w,h,pa.nodeCount),b=packGpuParams(fb,w,h,pb.nodeCount);assert(bytes(a.f32).equals(bytes(b.f32)));assert(bytes(a.postF32).equals(bytes(b.postF32)));const x=probePackedScene(pa,a,w,h),y=probePackedScene(pb,b,w,h);assert(bytes(x.indices).equals(bytes(y.indices)));assert(bytes(x.hits).equals(bytes(y.hits)));return {params:sha(a.f32),post:sha(a.postF32),probes:sha(x.hits)};}
function oneRecorder(){const m=recordingGL(),r=new Renderer(m.canvas);m.attach(r);const programs=[],draws=[];const cp=m.g.createProgram,up=m.g.useProgram,bv=m.g.bindVertexArray,de=m.g.drawElements;let program,vao;m.g.createProgram=()=>{const p=cp();programs.push(p);return p;};m.g.useProgram=p=>{program=p;up(p);};m.g.bindVertexArray=v=>{vao=v;bv(v);};m.g.drawElements=(...args)=>{draws.push({program,vao,drawCount:args[1]});de(...args);};return {...m,r,programs,draws};}

test('V3 no-tag legacy stays exact to frozen stock sequence including water/wire',()=>{
 const result=runSequence(Renderer,syntheticSequence(3).frames);assert.equal(sha(JSON.stringify(result)),'072580df7ea3506834add1a7cbd3923e22f17d7fb50b92dcd8a99b82c07ed30b');
 const a=makeFrame([solid()]);assert.deepEqual(runSequence(Renderer,frameOpts(a)),runSequence(Renderer,frameOpts(a,opt)));packedEqual(buildGpuScene(a),buildGpuScene(a,opt));
});
test('explicit true zero/quantized zero P selects stock program and original VAOs; complete GL draw trace exact',()=>{
 const m=box(1,1,1),a=solid(m,-1),b=solid(m,1),stock=makeFrame([a,b]),zero=makeFrame([color(a,1),color(b,.9999)]);assert.equal(quantizeVertexMultiplier(.9999),0);assert.notEqual(Math.fround(.9999),1);const route=vertexColorMultiplierRoute(zero,{enabled:true});assert.equal(route.size,2);assert.equal(vertexColorNeedsShader(route),false);
 assert.deepEqual(runSequence(Renderer,frameOpts(stock,{mesh:true})),runSequence(Renderer,frameOpts(zero,{...opt,mesh:true})));const rec=oneRecorder();rec.begin();rec.r.render(zero,opt);const counts=rec.finish(),base=rec.r.cache.get(m);assert.equal(rec.r.vertexColorProgram,null);assert.equal(rec.programs.length,0);assert.equal(base.vertexColorViews?.size??0,0);assert.equal(counts.uploadBytes,m.positions.byteLength+m.normals.byteLength+m.indices.byteLength);assert.equal(rec.draws.filter(x=>x.program===rec.r.program.p&&x.vao===base.vao).length,2);assert.equal(rec.draws.some(x=>x.vao.attributes.has(3)),false);rec.r.dispose();
});
test('explicit quantized zero R packs ordinary complete metadata/bytes and stock trace+present source, no fake bypass flag',()=>{
 const m=box(1,1,1),a=solid(m,-1),b=solid(m,1),stock=makeFrame([a,b]),zero=makeFrame([color(a),color(b,1.001)]);const s=buildGpuScene(stock),n=buildGpuScene(zero,opt);packedEqual(s,n);assert.equal(n.vertexColorMultiplier,undefined);assert.equal(n.vertexColorEncoding,undefined);assert.equal(shaderFor(n),traceWGSL);assert.equal(sha(preC116PointShadowSource(traceWGSL)),'7d8e3a112f7c2e4884b3e6156a4dc9aad0c22feb9003df6c9db14ee377bd94f1');assert.equal(sha(presentWGSL),'9dc279998434ef28c11c86212b8b19d0365a45246831aca7a40355ea45c1d778');paramsEqual(stock,zero,s,n,128,64);
});
test('mixed zero+nonzero tags select pinned active shader and per-vertex stream',()=>{
 const m=box(1,1,1),a=color(solid(m,-1)),b=color(solid(m,1));b.vertexColorMultiplier[0]=.5;b.vertexColorMultiplier[4]=1.7;const f=makeFrame([a,b]);assert(vertexColorNeedsShader(vertexColorMultiplierRoute(f,{enabled:true})));const p=buildGpuScene(f,opt);assert.equal(p.vertexColorMultiplier,true);assert.equal(sha(preC116PointShadowSource(shaderFor(p))),'cbd4fbcdc0c19f1a1c18fb714d894685f84196aa899ca2a46449141eac3ba397');assert.notEqual(shaderFor(p),traceWGSL);let nonzero=0;for(let i=0;i<p.triangles.length;i+=24)for(const w of [15,19,23])if(p.triangles[i+w]!==0)nonzero++;assert(nonzero>0);const rec=oneRecorder();rec.r.render(f,opt);assert(rec.r.vertexColorProgram);assert.equal(rec.r.cache.get(m).vertexColorViews.size,2);rec.r.dispose();
});
test('zero bypass does not hide invalid getters, mismatched arrays, NaN, hidden/phase/optical routes, geometry and index errors in P/R',async()=>{
 let getterCalls=0;const m=box(1,1,1),hero=color(solid(m)),normal=solid(m),F=makeFrame([hero,normal]),get=x=>()=>{getterCalls++;return x;};
 const frameGetter={...F};Object.defineProperty(frameGetter,'objects',{enumerable:true,get:get([hero,normal])});const objects=[hero,normal];Object.defineProperty(objects,'0',{enumerable:true,get:get(hero)});const matGetter={...hero};Object.defineProperty(matGetter,'material',{enumerable:true,get:get(material)});const meshGetter={...hero};Object.defineProperty(meshGetter,'mesh',{enumerable:true,get:get(m)});const positionsGetter={...m};Object.defineProperty(positionsGetter,'positions',{enumerable:true,get:get(m.positions)});const ordinaryGetter={...normal};Object.defineProperty(ordinaryGetter,'material',{enumerable:true,get:get(material)});const tagGetter={...hero};Object.defineProperty(tagGetter,'vertexColorMultiplier',{enumerable:true,get:get(hero.vertexColorMultiplier)});
 const spoofPositions=new Float32Array(m.positions);Object.defineProperty(spoofPositions,'every',{get:get(()=>true)});const spoofTag=new Float32Array(hero.vertexColorMultiplier);Object.defineProperty(spoofTag,'every',{get:get(()=>true)});const malformedIndices={...m,indices:new Uint32Array(m.indices)};malformedIndices.indices[0]=m.positions.length/3;const malformedP={...m,positions:new Float32Array(m.positions)};malformedP.positions[0]=Infinity;const malformedN={...m,normals:new Float32Array(m.normals)};malformedN.normals[2]=NaN;const invalid=color(normal);invalid.vertexColorMultiplier[invalid.vertexColorMultiplier.length-1]=NaN;
 const cases=[[frameGetter,opt],[{...F,objects},opt],[makeFrame([matGetter]),opt],[makeFrame([meshGetter]),opt],[makeFrame([{...hero,mesh:positionsGetter}]),opt],[makeFrame([hero,ordinaryGetter]),opt],[makeFrame([tagGetter]),opt],[makeFrame([{...hero,mesh:{...m,positions:spoofPositions}}]),opt],[makeFrame([{...hero,vertexColorMultiplier:spoofTag}]),opt],[makeFrame([hero]),{}],[makeFrame([{...hero,vertexColorMultiplier:new Float32Array(2).fill(1)}]),opt],[makeFrame([{...hero,vertexColorMultiplier:new Uint8Array(m.positions.length).fill(1)}]),opt],[makeFrame([hero,invalid]),opt],[makeFrame([hero,color(solid(malformedIndices))]),opt],[makeFrame([color(solid(malformedP))]),opt],[makeFrame([color(solid(malformedN))]),opt],[makeFrame([{...hero,visible:false}]),opt],[makeFrame([hero,{...normal,mesh:{...m,surfacePhase:new Float32Array(m.positions.length/3)}}]),opt],[makeFrame([hero,{...normal,material:{kind:'water-clear-pool',color:[0,0,0]}}]),opt],[{...F,lights:[{}]},opt],[{...F,environment:{bloom:{intensity:.5}}},opt],[makeFrame(Array.from({length:9},()=>color(solid(m)))),opt]];
 const rec=oneRecorder();for(const [f,o] of cases){assert.throws(()=>buildGpuScene(f,o),/Vertex|Rectangle/i);assert.throws(()=>rec.r.render(f,o),/Vertex|Rectangle/i);await assert.rejects(rec.r.prepareFrameAsync(f,o),/Vertex|Rectangle/i);assert.equal(getterCalls,0);assert.equal(rec.r.vertexColorProgram,null);assert.equal(rec.r.resources.size,0);}assert.throws(()=>buildGpuScene(makeFrame([hero]),{...opt,materialExtension:()=>[0,0,0,0]}),/exclusive/);assert.throws(()=>rec.r.render(makeFrame([hero]),{...opt,inspectionReceiver:true}),/Vertex/);rec.r.dispose();console.log('22 combined P sync/async + R invalid cases; getters 0 calls');
});
test('async prewarm zero is stock, revalidates mutation after base await, mixed active still compiles and invalid zero mutation rejects',async()=>{
 const start=async()=>{const m=recordingGL(),programs=[];const cp=m.g.createProgram;m.g.createProgram=()=>{const p=cp();programs.push(p);return p;};const r=await Renderer.createAsync(m.canvas,{yieldToMain:async()=>{}});m.attach(r);return{m,r,programs};};
 let x=await start(),o=color(solid()),f=makeFrame([o]);await x.r.prepareFrameAsync(f,opt);assert.equal(x.programs.length,3);assert.equal(x.r.vertexColorProgram,null);x.r.render(f,opt);assert.equal(x.r.vertexColorProgram,null);x.r.dispose();
 x=await start();o=color(solid());f=makeFrame([o]);let p=x.r.prepareFrameAsync(f,opt);o.vertexColorMultiplier[0]=.5;await p;assert.equal(x.programs.length,4);assert(x.r.vertexColorProgram);x.r.render(f,opt);x.r.dispose();
 x=await start();o=color(solid(),.5);f=makeFrame([o]);p=x.r.prepareFrameAsync(f,opt);o.vertexColorMultiplier.fill(1);await p;assert.equal(x.programs.length,3);assert.equal(x.r.vertexColorProgram,null);x.r.render(f,opt);x.r.dispose();
 x=await start();o=color(solid());f=makeFrame([o]);p=x.r.prepareFrameAsync(f,opt);o.vertexColorMultiplier[0]=NaN;await assert.rejects(p,/finite/);assert.equal(x.programs.length,3);assert.equal(x.r.resources.size,0);x.r.dispose();
});
test('public example is directly usable, not a Film viewer promise',async()=>{
 const {vertexRgbFrame}=await import('../examples/vertex-rgb-direct.js');
 const stock=vertexRgbFrame('stock'),neutral=vertexRgbFrame('neutral'),active=vertexRgbFrame('active');
 packedEqual(buildGpuScene(stock),buildGpuScene(neutral,opt));
 assert.equal(sha(preC116PointShadowSource(shaderFor(buildGpuScene(active,opt)))),'cbd4fbcdc0c19f1a1c18fb714d894685f84196aa899ca2a46449141eac3ba397');
 assert.deepEqual(runSequence(Renderer,frameOpts(stock)),runSequence(Renderer,frameOpts(neutral,opt)));
 assert.notEqual(runSequence(Renderer,frameOpts(stock)).records[0].hash,runSequence(Renderer,frameOpts(active,opt)).records[0].hash);
});

test('unsupported parameter adapter rejects raw own hidden or accessor tags before spread, with zero getter calls',async()=>{
 const {applyProjectParameters,createProjectParameters}=await import('../src/project-parameters.js');
 let calls=0;const m=box(1,1,1),base=solid(m),data=new Float32Array(m.positions.length).fill(1),hidden={...base},accessor={...base};
 Object.defineProperty(hidden,'vertexColorMultiplier',{value:data});
 Object.defineProperty(accessor,'vertexColorMultiplier',{get(){calls++;return data;},enumerable:true});
 const params=createProjectParameters('generic');
 for(const o of [hidden,accessor])assert.throws(()=>applyProjectParameters(makeFrame([o]),params),/Vertex RGB multiplier.*project parameter adapter/);
 assert.equal(calls,0);
});

test('specialized ModelKit profile remains first guard before tag/accessor reads at direct sync/async entry',async()=>{
 const {GENERIC_OPAQUE_PROFILE}=await import('../src/opaque-raster-profile-v1.js');
 const {buildModelkit,modelkitFrame}=await import('../src/modelkit-demo.js');
 const {recordingGL:profileGL}=await import('./modelkit-shader-profile-harness.mjs');
 const frame=modelkitFrame(buildModelkit(),{eye:[0,1.4,2.2],target:[0,.57,0]});
 const m=profileGL(),r=await Renderer.createAsync(m.canvas,{shaderProfile:GENERIC_OPAQUE_PROFILE,initialFrame:frame,yieldToMain:async()=>{}});
 try{let calls=0;const bad={...frame,objects:frame.objects.map(o=>({...o}))};
 Object.defineProperty(bad.objects[0],'vertexColorMultiplier',{get(){calls++;return new Float32Array(3);},enumerable:true});
 const options={quality:'cine',vertexColorExperiment:true};
 assert.throws(()=>r.render(bad,options),/Generic opaque raster profile/);
 await assert.rejects(r.prepareFrameAsync(bad,options),/Generic opaque raster profile/);
 assert.equal(calls,0);
 }finally{r.dispose();}
});
