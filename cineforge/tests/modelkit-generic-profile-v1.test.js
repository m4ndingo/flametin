import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Renderer,rasterShaderSources} from '../src/renderer.js';
import {GENERIC_OPAQUE_PROFILE,assertGenericOpaqueFrame,genericOpaqueFragment} from '../src/opaque-raster-profile-v1.js';
import {buildModelkit,modelkitFrame} from '../src/modelkit-demo.js';
import {recordingGL} from './modelkit-shader-profile-harness.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const s=rasterShaderSources(),raw=s.FRAGMENT,short=genericOpaqueFragment(raw);
const stockProgram=sha(sha(s.VERTEX)+'/'+sha(raw)),profileProgram=sha(sha(s.VERTEX)+'/'+sha(short));
const normalized=h=>h===profileProgram?stockProgram:h;
const camera={eye:[0,1.4,2.2],target:[0,.57,0]};
const ordinary=()=>{const f=modelkitFrame(buildModelkit(),camera);return {...f,objects:f.objects.map(o=>({...o,material:{...o.material}}))};};
const opts={quality:'cine',aspect:16/9};
async function create(m,frame=ordinary(),more={}){return Renderer.createAsync(m.canvas,{shaderProfile:GENERIC_OPAQUE_PROFILE,initialFrame:frame,yieldToMain:async()=>{},...more});}

test('exact source-only two-range reduction, unchanged stock shader sources',()=>{
 const expected={VERTEX:'70f1be33583cbfc6cf5a2130928de9754f7a136aca4e79c2d1a0bdf5a52768fa',FRAGMENT:'56e49b078daadc071373c9111d300de99ee359f671156584e863d8a4236f5593',SHADOW_VERT:'1e1d029892e9e922b65d5bc182ba2f1ca253abc1fc677acfff4a73eb8a4e3d93',SHADOW_FRAG:'ce2bd2dfb4a3773ac555312dde792f19e5a332a53b12de691e15ea4a3413af37'};
 for(const [k,h] of Object.entries(expected))assert.equal(sha(s[k]),h);
 assert.equal(sha(raw),'56e49b078daadc071373c9111d300de99ee359f671156584e863d8a4236f5593');
 assert.equal(sha(short),'a1d24471bba4a4cfacaa3b3f00918fe7bc264a58ed45a3c6ddbb2ff1d63049b5');
 assert.equal(Buffer.byteLength(raw),80335);assert.equal(Buffer.byteLength(short),38849);
 // Reconstruct via the two independently located literal byte ranges;
 // all survivors (including global vars, generic noise and uniforms) exact.
 const a=raw.indexOf('  if(uMaterialKind==49){'),b=raw.indexOf('  }else if(uGrain>0.&&uMaterialKind!=47&&uMaterialKind!=48){'),c=raw.indexOf('  if(uMaterialKind==43&&viewUnderwater){'),d=raw.indexOf('  vec3 finalCol=mix(col,air,fog);');
 assert.deepEqual([a,b,c,d],[27511,59552,70544,79983]);
 assert.equal(short,raw.slice(0,a)+raw.slice(b,c).replace('  }else if(uGrain','  if(uGrain')+raw.slice(d));
 assert.throws(()=>genericOpaqueFragment(raw.replace('uEmissive','uEmissive2')),/unknown base/);
 assert.throws(()=>genericOpaqueFragment(raw.replace('n=geomN','n=vNorm')),/unknown base/);
});

test('real stock async renderer emits exactly same base shader submissions as synchronous ordinary renderer',async()=>{
 const a=recordingGL(),b=recordingGL(),r=new Renderer(a.canvas),q=await Renderer.createAsync(b.canvas,{yieldToMain:async()=>{}});
 try{
  assert.deepEqual(a.shaderSubmissions,b.shaderSubmissions);assert.deepEqual(a.programLinks,b.programLinks);assert.equal(a.programLinks.length,3);
  assert.deepEqual(a.shaderSubmissions.map(x=>x.bytes),[433,80335,214,220,171,7063]);
 }finally{r.dispose();q.dispose();}
});

test('real opt-in renderer compiles only reduced color source, no full base or extra group',async()=>{
 const m=recordingGL(),r=await create(m);
 try{
  assert.equal(m.programLinks.length,3);
  assert.deepEqual(m.shaderSubmissions.map(x=>x.bytes),[433,38849,214,220,171,7063]);
  assert.ok(!m.shaderSubmissions.some(x=>x.hash===sha(raw)));
  await r.prepareFrameAsync(ordinary(),{...opts,yieldToMain:async()=>{}});
  assert.equal(m.programLinks.length,3);
 }finally{r.dispose();}
});

test('real renderer ModelKit stock vs profile simulated GL commands equal after explicit shader identity normalization',async()=>{
 const a=recordingGL(),b=recordingGL({normalizeProgram:normalized});
 const stock=await Renderer.createAsync(a.canvas,{yieldToMain:async()=>{}}),profile=await create(b);
 const recordings=[a,b],rs=[stock,profile];recordings.forEach((m,i)=>m.attach(rs[i]));
 try{
  for(const [buildOptions,quality,wire,grain,turn] of [
   [{orientation:'vertical',slats:12,showStage:true},'cine',false,0,0],
   [{orientation:'horizontal',slats:9,showStage:false},'draft',true,0,.7],
   [{orientation:'vertical',slats:10,showStage:true},'cine',false,.32,1.1],
   [{orientation:'horizontal',slats:5,showStage:true},'standard',false,.15,1.9],
  ]){
   let f=modelkitFrame(buildModelkit(buildOptions),{eye:[Math.sin(turn)*2.1,1.4,Math.cos(turn)*2.1],target:[0,.57,0]});
   if(grain)f={...f,objects:f.objects.map(o=>({...o,material:{...o.material,grain,emissive:.04,opacity:1}}))};
   assert.equal(assertGenericOpaqueFrame(f),true);
   const options={quality,mesh:wire,aspect:16/9};
   for(const r of rs)await r.prepareFrameAsync(f,{...options,yieldToMain:async()=>{}});
   const receipts=[];
   for(let i=0;i<rs.length;i++){recordings[i].begin();const stats=rs[i].render(f,options),rec=recordings[i].finish();receipts.push({rec,stats:{triangles:stats.triangles,drawCalls:stats.drawCalls,visibleObjects:stats.visibleObjects,sceneObjects:stats.sceneObjects,uploadedMeshes:stats.uploadedMeshes,shadowMap:stats.shadowMap,lites:stats.localLights,hdr:stats.hdrEnabled,water:stats.planarReflectionPass,cache:stats.meshCache}});}
   assert.deepEqual(receipts[1],receipts[0],'host commands differ after program identity normalization');
   console.log(JSON.stringify({fixture:buildOptions,quality,wire,grain,hash:receipts[0].rec.hash,draws:receipts[0].rec.draws,uploadBytes:receipts[0].rec.uploadBytes,stats:receipts[0].stats}));
  }
  assert.equal(b.programLinks.length,3,'unexpected extra family/full base compiled');
 }finally{rs.forEach(r=>r.dispose());}
});

test('negative initial route matrix refuses special and unknown authored material/transport before any GL',async()=>{
 const variants=[
  ...['water','water-surface-parity','water-clear-pool','water-clear-droplet','planetary-surface','orbital-clouds','atmosphere-shell','ice','snow','shell-nacre','phase-pigment-worn','machined-metal','brushed-metal','weathered-masonry','sedimentary-rock','weathered-cut-stone','glazed-ceramic','woven-linen','planed-wood','leaf-thin-parity','rock','nonsense',0,null].map(kind=>f=>{f.objects[0]={...f.objects[0],material:{...f.objects[0].material,kind}}}),
  f=>{f.objects[0]={...f.objects[0],visible:false,material:{...f.objects[0].material,kind:'water-clear-pool'}}},
  ...['clearcoat','clearcoatRoughness','transmission','energySubstrate','subsurface','edgeWearStrength','planarReflection'].map(k=>f=>{f.objects[0]={...f.objects[0],material:{...f.objects[0].material,[k]:.2}}}),
  f=>{f.objects[0]={...f.objects[0],material:{...f.objects[0].material,opacity:.99}}},
  ...['volumetricFog','atmosphere','caustics','bloom','rasterAO','vacuum','clouds','rasterInspectionOptics','rasterRefractionProjection'].map(k=>f=>{f.environment={...f.environment,[k]:true}}),
  f=>{f.areaLights=[]},f=>{f.camera={...f.camera,freeInspection:true}},f=>{f.camera={...f.camera,medium:'water'}},
  f=>{f.lights=Array.from({length:9},()=>f.lights[0])},f=>{f.lights=[{...f.lights[0],direction:[0,-1,0],innerAngle:.1,outerAngle:.2}]},
  f=>{f.objects[0]={...f.objects[0],mesh:{...f.objects[0].mesh,growth:new Float32Array(20)}}}
 ];
 for(const mutate of variants){
  const m=recordingGL(),f=ordinary();mutate(f);
  await assert.rejects(create(m,f),/Generic opaque raster profile/);assert.equal(m.contextCalls,0);assert.equal(m.shaderSubmissions.length,0);
 }
 const m=recordingGL();await assert.rejects(create(m,ordinary(),{shaderProfile:'forged'}),/Unknown experimental/);assert.equal(m.contextCalls,0);
 console.log('initial negative routes:',variants.length+1);
});

test('accessor, inherited, hole and mutated frame negative paths fail before read or draw',async()=>{
 let getterCalls=0;const traps=[
  f=>{Object.defineProperty(f,'objects',{enumerable:true,get(){getterCalls++;return []}})},
  f=>{Object.defineProperty(f.objects[0],'material',{enumerable:true,get(){getterCalls++;return {kind:'steel'}}})},
  f=>{const mat={...f.objects[0].material};Object.defineProperty(mat,'kind',{enumerable:true,get(){getterCalls++;return 'water-clear-pool'}});f.objects[0]={...f.objects[0],material:mat}},
  f=>{Object.defineProperty(f.objects,'0',{enumerable:true,get(){getterCalls++;return {}}})},
  f=>{const rgb=[1,1,1];Object.defineProperty(rgb,'1',{enumerable:true,get(){getterCalls++;return 1}});f.objects[0]={...f.objects[0],material:{...f.objects[0].material,color:rgb}}},
  f=>{f.objects[0]={...f.objects[0],material:Object.create({kind:'water-clear-pool'})}},
  f=>{delete f.objects[0]}
 ];
 for(const mutate of traps){const f=ordinary(),m=recordingGL();mutate(f);await assert.rejects(create(m,f),/Generic opaque raster profile/);assert.equal(m.contextCalls,0);}
 assert.equal(getterCalls,0);
 const m=recordingGL(),f=ordinary(),r=await create(m,f);m.attach(r);
 try{
  await r.prepareFrameAsync(f,opts);f.objects[0]={...f.objects[0],material:{...f.objects[0].material,kind:'water-clear-pool'}};
  m.begin();assert.throws(()=>r.render(f,opts),/Generic opaque raster profile/);const rec=m.finish();assert.equal(rec.draws,0);assert.equal(rec.uploadBytes,0);
  await assert.rejects(r.prepareFrameAsync(f,opts),/Generic opaque raster profile/);
  const valid=ordinary();await assert.rejects(r.prepareFrameAsync(valid,{...opts,inspectionReceiver:true}),/Generic opaque raster profile/);
  assert.throws(()=>r.render(valid,{...opts,_reflectionPass:{}}),/Generic opaque raster profile/);
  await assert.rejects(r.prepareInspectionReceiver(),/Generic opaque raster profile/);
  assert.equal(m.programLinks.length,3);
 }finally{r.dispose();}
 // Authored data can change during async compile; revalidation at return refuses it.
 const late=ordinary(),q=recordingGL();let yields=0;
 await assert.rejects(create(q,late,{yieldToMain:async()=>{if(++yields===4)late.objects[0]={...late.objects[0],material:{...late.objects[0].material,kind:'water-clear-pool'}}}}),/Generic opaque raster profile/);
 assert.equal(q.programLinks.length,3);
});
