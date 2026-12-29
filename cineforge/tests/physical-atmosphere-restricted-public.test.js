import test from 'node:test';
import assert from 'node:assert/strict';
import {box,earthAtmosphere,atmosphereFrameEnabled,packAtmosphere} from '../src/engine.js';
import {ATMOSPHERE_UNIFORM_BYTES,sphereInterval,atmosphereGroundDistance,atmosphereSunTransmittance,atmosphereSegment} from '../src/physical-atmosphere.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {packGpuParams} from '../src/webgpu-renderer.js';
import {prepareOrdinaryGpuFrame} from '../src/gpu-preparation-core.js';
import {Renderer,rasterAtmosphereShaderSources,rasterShaderSources} from '../src/renderer.js';
import {physicalAtmosphereRasterSources,atmosphereUniformNames,rasterAtmosphereUniforms} from '../src/raster-physical-atmosphere.js';
import {traceWGSL,traceCompatibilityWGSL,traceNearCompatibilityWGSL,traceDirectionalCompatibilityWGSL} from '../src/webgpu-shaders.js';
import {atmosphereTraceWGSL} from '../src/physical-atmosphere-wgsl.js';

// Generic chart with a dry opaque block and explicit directional sun.
// CPU/ABI/source checks only; no native shader compilation, P/R/hardware
// parity, clouds, planetary art, performance or cinematic approval.
function fixture(mode='on'){
  const environment={fogDensity:0,ambient:.2,exposure:1};
  if(mode==='on')environment.atmosphere=structuredClone(earthAtmosphere);
  else if(mode==='off')environment.atmosphere={enabled:false};
  return {objects:[{id:'sample',mesh:box(.7,.5,.5),position:[0,.25,0],material:{kind:'default',color:[.55,.32,.2],roughness:.5,metallic:0,grain:0}}],
    camera:{eye:[0,2,4],target:[0,.3,0],fov:45},
    sun:{direction:[0,1,0],angularRadius:0,intensity:2,color:[1,1,1]},
    lights:[],environment,time:0};
}
const shaders=[traceWGSL,traceCompatibilityWGSL,traceNearCompatibilityWGSL,traceDirectionalCompatibilityWGSL];
const bytes=x=>new Uint8Array(x instanceof ArrayBuffer?x:x.buffer,x.byteOffset??0,x.byteLength);

test('physical atmosphere public export: explicit OFF and exact shared world-unit six-vec4 ABI',()=>{
  const absent=fixture('absent'),off=fixture('off'),on=fixture();
  for(const frame of [absent,off]){assert.equal(atmosphereFrameEnabled(frame),false);assert.equal(packAtmosphere(frame),null);}
  assert.equal(atmosphereFrameEnabled(on),true);
  const a=on.environment.atmosphere,s=a.metersPerUnit,pack=packAtmosphere(on);
  const expected=new Float32Array([...a.center,a.groundRadiusMeters/s,a.topRadiusMeters/s,
    a.rayleigh.scaleHeightMeters/s,a.mie.scaleHeightMeters/s,a.mie.g,
    ...a.rayleigh.scattering.map(x=>x*s),a.viewSteps,...a.mie.scattering.map(x=>x*s),
    a.sunSteps,...a.mie.extinction.map(x=>x*s),0,s,0,0,0]);
  assert.equal(pack.byteLength,ATMOSPHERE_UNIFORM_BYTES);assert.equal(pack.byteLength,96);
  assert.deepEqual(pack,expected);
  // P and R consume the same represented f32 values, not separate density/units.
  const uniform=rasterAtmosphereUniforms(pack,on.camera.eye);
  assert.deepEqual(uniform.slice(0,6).map(row=>row[0]),atmosphereUniformNames);
  for(let i=0;i<6;i++)assert.deepEqual(uniform[i],[atmosphereUniformNames[i],'v4',pack.slice(i*4,i*4+4)]);
  assert.deepEqual(uniform[6],['uAtmEye','v',on.camera.eye]);
  assert.throws(()=>rasterAtmosphereUniforms(new Float32Array(23),on.camera.eye),/six-vec4/);
  const stock=buildGpuScene(absent),p=packGpuParams(absent,64,32,stock.nodeCount);
  for(const f of [off,on]){
    const scene=buildGpuScene(f),q=packGpuParams(f,64,32,scene.nodeCount);
    for(const k of ['triangles','nodes','materials'])assert.deepEqual(bytes(scene[k]),bytes(stock[k]),k);
    assert.deepEqual(bytes(q.f32),bytes(p.f32));assert.equal(q.f32.byteLength,448);
    assert.deepEqual(bytes(q.postF32),bytes(p.postF32));assert.equal(q.postF32.byteLength,16);
    assert.equal(q.lightingF32,undefined);
    assert.deepEqual(q.atmosphereF32,f===on?pack:undefined);
  }
  // Alternate authored meters/radius scale uses the same scene world units.
  const scaled=fixture();const b=scaled.environment.atmosphere;b.metersPerUnit*=2;b.groundRadiusMeters*=2;b.topRadiusMeters*=2;
  b.rayleigh.scaleHeightMeters*=2;b.mie.scaleHeightMeters*=2;
  for(const row of [b.rayleigh.scattering,b.mie.scattering,b.mie.extinction])for(let i=0;i<3;i++)row[i]/=2;
  const converted=packAtmosphere(scaled);assert.deepEqual(converted.slice(0,20),pack.slice(0,20));assert.equal(converted[20],2*s);
});

test('physical atmosphere: reject malformed authored parameters and exclusive route conflicts',()=>{
  const packNegatives=[
    a=>{delete a.enabled;},a=>{a.enabled=1;},a=>{a.center=[0,0];},a=>{a.metersPerUnit=0;},
    a=>{a.topRadiusMeters=a.groundRadiusMeters;},a=>{a.topRadiusMeters=a.groundRadiusMeters*1.3;},
    a=>{a.rayleigh.scaleHeightMeters=0;},a=>{a.rayleigh.scattering=[1,-1,0];},
    a=>{a.mie.g=.96;},a=>{a.mie.extinction=[0,0,0];},a=>{a.viewSteps=65;},
    a=>{a.sunSteps=3;},a=>{a.viewSteps=48.2;},a=>{a.mie.scattering=[0,NaN,0];}
  ];
  for(const mutate of packNegatives){const f=fixture();mutate(f.environment.atmosphere);assert.throws(()=>packAtmosphere(f),/Physical atmosphere/);}
  const routes=[
    f=>{f.environment.fogDensity=.01;},f=>{f.environment.volumetricFog={enabled:true};},
    f=>{f.environment.vacuum={};},f=>{f.environment.clouds={enabled:true};},
    f=>{f.environment.volumetricClouds={enabled:true};},f=>{f.environment.caustics={intensity:.2};},
    f=>{f.lights=[{position:[0,2,0],color:[1,1,1],intensity:1}];},f=>{f.areaLights=[{}];},
    f=>{delete f.sun.angularRadius;},f=>{f.sun.angularRadius=.001;},
    f=>{f.camera.medium='water';},f=>{f.camera.aperture=.1;},f=>{f.camera.shutter={};},
    f=>{f.camera.guidedEntrancePortCertificate={};},f=>{f.camera.eye=[0,-1,0];},
    ...['water','leaf','orbital-clouds','planetary-surface','atmosphere-shell',12,13,39,40,41,42,43].map(kind=>f=>{f.objects[0].material.kind=kind;}),
    ...[{opacity:.8},{planarReflection:true},{clearcoat:.1},{transmission:.1},{subsurface:.1},{edgeWearStrength:.1},{energySubstrate:'paired-fresnel'}].map(m=>f=>Object.assign(f.objects[0].material,m))
  ];
  for(const mutate of routes){const f=fixture();mutate(f);assert.throws(()=>atmosphereFrameEnabled(f),/Physical atmosphere/);}
  const f=fixture();
  assert.throws(()=>prepareOrdinaryGpuFrame(f,{width:64,height:32,traversalDetail:'stack-near-first'}),/outside ordinary legacy authored-camera ABI8 scope/);
  f.environment.atmosphere={enabled:false};assert.equal(prepareOrdinaryGpuFrame(f,{width:64,height:32,traversalDetail:'stack-near-first'}).params.atmosphereF32,undefined);
});

test('physical atmosphere scalar: analytic vertical Beer–Lambert transmittance and solid-ground clipping',()=>{
  const p=packAtmosphere(fixture()),up=[0,1,0],down=[0,-1,0],top=p[4]-p[3],o=[0,0,0];
  assert.deepEqual(sphereInterval(p,o,up,p[4]),[-(p[3]+p[4]),top]);
  assert.equal(atmosphereGroundDistance(p,o,up),Infinity);
  assert.equal(atmosphereGroundDistance(p,o,down),0);
  assert.equal(atmosphereGroundDistance(p,[0,3,0],down),3);
  assert.deepEqual(atmosphereSunTransmittance(p,o,down),[0,0,0]);
  const analytic=(start,end)=>{
    const column=h=>h*(Math.exp(-start/h)-Math.exp(-end/h));
    return [0,1,2].map(i=>Math.exp(-p[8+i]*column(p[5])-p[16+i]*column(p[6])));
  };
  // Closed-form independent vertical column of an exponential density, not
  // a duplicate of the implementation's closest-approach midpoint sampling.
  for(const [alt,dist] of [[0,top],[.2,3],[3,12],[12,top-12],[80,top-80]]){
    const from=[0,alt,0],q=atmosphereSegment(p,from,up,dist,up,[1,1,1],64,32),truth=analytic(alt,alt+dist);
    for(let i=0;i<3;i++){
      assert.ok(Math.abs(q.T[i]-truth[i])<.001,`vertical T at ${alt}, channel ${i}: ${q.T[i]} vs ${truth[i]}`);
      assert.ok(Number.isFinite(q.L[i])&&q.L[i]>=0);
    }
    assert.equal(q.ground,false);
  }
  const sun=atmosphereSunTransmittance(p,o,up,32),expected=analytic(0,top);
  for(let i=0;i<3;i++)assert.ok(Math.abs(sun[i]-expected[i])<.0015);
  assert.ok(sun[0]>sun[1]&&sun[1]>sun[2]); // Rayleigh wavelength dependence
  const space=[0,top+10,0];
  assert.deepEqual(atmosphereSegment(p,space,up,Infinity,up,[1,1,1]),{T:[1,1,1],L:[0,0,0],ground:false});
  assert.deepEqual(atmosphereSunTransmittance(p,space,up),[1,1,1]);
  const blocked=atmosphereSegment(p,o,down,10,up,[1,1,1]);
  assert.deepEqual(blocked,{T:[1,1,1],L:[0,0,0],ground:true});
  // Zero solar irradiance removes scattering radiance, not extinction.
  const dark=atmosphereSegment(p,o,up,5,up,[0,0,0]);
  assert.deepEqual(dark.L,[0,0,0]);assert.ok(dark.T.every(x=>x>0&&x<1));
  const zero=p.slice();zero.fill(0,8,11);zero.fill(0,12,15);zero.fill(0,16,19);
  assert.deepEqual(atmosphereSegment(zero,o,up,top,up,[1,1,1]),{T:[1,1,1],L:[0,0,0],ground:false});
});

test('physical atmosphere source isolation: exact OFF, distinct P color+sky, four R bases with one new binding',()=>{
  const source=rasterAtmosphereShaderSources(false),active=rasterAtmosphereShaderSources(true);
  assert.equal(physicalAtmosphereRasterSources(source,false),source);
  assert.equal(source.FRAGMENT,rasterShaderSources(false).FRAGMENT);
  for(const stage of ['VERTEX','SKY_VERT','SHADOW_VERT','SHADOW_FRAG'])assert.equal(active[stage],source[stage]);
  assert.match(active.FRAGMENT,/atmTrace\(uEye,dir,dist,l,sun\)/);
  assert.match(active.FRAGMENT,/directed\*=atmSunT\(vWorld,l\)/);
  assert.match(active.FRAGMENT,/col\*aerial.trans\*\(1.-aerial.blocked\)\+aerial.scatter/);
  const skyMain=active.SKY_FRAG.split('void main(){').at(-1);
  assert.match(skyMain,/atmTrace\(uAtmEye,d,ATM_INF/);
  assert.doesNotMatch(skyMain,/stormSky|uSkyTop|glow=/);
  for(const base of shaders){
    assert.equal(atmosphereTraceWGSL(base,false),base);
    const s=atmosphereTraceWGSL(base);
    const slot=base.includes('@binding(7)')?8:7;
    assert.ok(s.includes(`@group(0) @binding(${slot}) var<uniform> atmo:Atmo;`));
    assert.equal((s.match(/@binding\(/g)||[]).length,(base.match(/@binding\(/g)||[]).length+1);
    assert.match(s,/atmoSegment\(o,d,distance,p.sun.xyz,p.sunColor.xyz\*p.sun.w\)/);
    assert.match(s,/radiance\+=throughput\*medium.L;throughput\*=medium.T;/);
    assert.match(s,/leafReflect\*atmoSunT\(q,l\)/);
    assert.throws(()=>atmosphereTraceWGSL(s),/exact ordinary legacy trace/);
  }
});

test('physical atmosphere P: lazy pair compiled once, mock sky failure deletes partial program and allows retry',()=>{
  let failedSky=false;const compiled=[],deleted=[],allocated=[];
  const gl={VERTEX_SHADER:1,FRAGMENT_SHADER:2,COMPILE_STATUS:3,LINK_STATUS:4,ACTIVE_UNIFORMS:5,
    createShader:k=>({k}),shaderSource:(shader,source)=>{shader.source=source;},
    compileShader:shader=>compiled.push(shader.source),
    getShaderParameter:shader=>!failedSky||!shader.source.includes('uniform vec3 uAtmEye;'),
    getShaderInfoLog:()=> 'synthetic rejected sky source',deleteShader:()=>{},
    createProgram:()=>{const p={};allocated.push(p);return p;},attachShader:()=>{},linkProgram:()=>{},
    deleteProgram:p=>deleted.push(p),getProgramParameter:(p,k)=>k===4?true:0};
  const renderer=()=>Object.assign(Object.create(Renderer.prototype),{gl,atmospherePrograms:null});
  const first=renderer();assert.equal(compiled.length,0);
  const pair=first._ensureAtmospherePrograms();assert.equal(compiled.length,4);
  assert.equal(first._ensureAtmospherePrograms(),pair);assert.equal(compiled.length,4);
  const retry=renderer();failedSky=true;
  assert.throws(()=>retry._ensureAtmospherePrograms(),/synthetic rejected sky source/);
  assert.equal(retry.atmospherePrograms,null);assert.deepEqual(deleted,[allocated[2]]);
  failedSky=false;
  const recovered=retry._ensureAtmospherePrograms();
  assert.ok(recovered.color&&recovered.sky);assert.notEqual(recovered,pair);
});
