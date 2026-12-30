import test from 'node:test';
import assert from 'node:assert/strict';
import {box,material} from '../src/engine.js';
import {rasterBeamUniforms,rasterBeamPreviewFrame,rasterBeamReferenceSample,rasterBeamRayInterval,rasterLightBeamShaderSources,rasterBeamUniformBindings} from '../src/raster-light-beams.js';
import {rasterLightBeamProgramSources,rasterAtmosphereShaderSources} from '../src/renderer.js';
const obj=(id,opts={})=>({id,mesh:box(1,1,1),material:material([.3,.3,.3],opts),position:[0,0,5],scale:[1,1,1],rotation:[0,0,0],castShadow:opts.opacity===undefined});
const beam=(o={})=>({position:[0,0,0],direction:[0,0,2],color:[.6,.8,1],intensity:70,innerAngle:.05,outerAngle:.12,range:10,density:.03,anisotropy:.1,...o});
const fixture=(b=beam())=>({objects:[obj('normal'),obj('legacy-proxy',{opacity:.02})],lights:[{position:[0,0,0],color:[1,1,1],intensity:10}],camera:{eye:[-5,0,5],target:[0,0,5],fov:48,far:90},time:0,sun:{direction:[0,1,0],color:[1,1,1],intensity:1},environment:{skyTop:[.1,.2,.3],skyHorizon:[.2,.3,.4],fogColor:[.1,.2,.3],fogDensity:.01,ambient:.4,rasterLightBeams:{beams:[b]}}});
const near=(v,w,eps=1e-5)=>assert.ok(Math.abs(v-w)<eps,`${v} != ${w}`);
test('ordinary P default/disabled/zero is exact path and does not hide R fallback',()=>{
 const f=fixture(),base={...f,environment:{...f.environment}};delete base.environment.rasterLightBeams;
 for(const x of [base,{...f,environment:{...f.environment,rasterLightBeams:false}},{...f,environment:{...f.environment,rasterLightBeams:{enabled:false}}},fixture(beam({intensity:0,fallbackObjectIds:['legacy-proxy'],fallbackLightIndex:0}))]){
  assert.equal(rasterBeamUniforms(x),null);assert.equal(rasterBeamPreviewFrame(x),x);
 }
 const n=rasterBeamUniforms(fixture(beam({density:0})));assert.equal(n.count,1);assert.equal(rasterBeamReferenceSample(n.beams[0],[-5,0,5],[1,0,0],20),0);
});
test('data and proxy validation, bounded counts and arrays',()=>{
 for(const b of [beam({direction:[0,0,0]}),beam({innerAngle:.2,outerAngle:.1}),beam({outerAngle:Math.PI}),beam({density:.9}),beam({range:Infinity}),beam({intensity:-1}),beam({color:[2,0,0]}),beam({fallbackObjectIds:['normal']}),beam({fallbackObjectIds:['missing']}),beam({fallbackLightIndex:3}),beam({hidden:true})]){
  assert.throws(()=>rasterBeamUniforms(fixture(b)),/Raster light beams:/);
 }
 const f=fixture();f.environment.rasterLightBeams.beams=Array.from({length:5},()=>beam());assert.throws(()=>rasterBeamUniforms(f),/1–4/);
 const active=fixture();active.environment.volumetricFog=true;assert.throws(()=>rasterBeamUniforms(active),/separate optics/);
 assert.throws(()=>rasterBeamUniforms(fixture(),{inspectionReceiver:true}),/ordinary authored-camera/);
});
test('explicit P fallback filtering does not mutate any R field or hide arbitrary objects',()=>{
 const f=fixture(beam({fallbackObjectIds:['legacy-proxy'],fallbackLightIndex:0})),before=structuredClone(f),p=rasterBeamUniforms(f),z=rasterBeamPreviewFrame(f,p);
 assert.deepEqual(f,before);assert.equal(p.count,1);assert.equal(z.objects.length,1);assert.equal(z.objects[0],f.objects[0]);assert.equal(z.lights.length,0);assert.equal(z.camera,f.camera);assert.equal(z.environment,f.environment);
 assert.deepEqual(rasterBeamUniformBindings(p).map(x=>x[0]),['uBeamCount','uBeamPositionInner[0]','uBeamDirectionOuter[0]','uBeamColorIntensity[0]','uBeamRangeScatter[0]','uBeamEye','uBeamFar']);
 assert.equal(p.positionInner.length,4);assert.equal(p.rangeScatter.length,4);near(p.directionOuter[2],1);
});
test('exact finite cone interval clips narrow beam, sky range, behind surfaces and inside rays',()=>{
 const b=rasterBeamUniforms(fixture()).beams[0];
 let span=rasterBeamRayInterval(b,[0,0,-2],[0,0,1],20);near(span[0],2);near(span[1],12);
 span=rasterBeamRayInterval(b,[-5,0,5],[1,0,0],20);
 const radius=5*Math.sqrt(1/(b.co*b.co)-1);near(span[0],5-radius);near(span[1],5+radius);
 assert.equal(rasterBeamRayInterval(b,[-5,0,5],[1,0,0],3),null);
 span=rasterBeamRayInterval(b,[-5,0,5],[1,0,0],5);near(span[0],5-radius);near(span[1],5);
 assert.equal(rasterBeamRayInterval(b,[-5,3,5],[1,0,0],20),null);
 assert.equal(rasterBeamRayInterval(b,[0,0,-2],[0,0,-1],20),null);
 assert.equal(rasterBeamRayInterval(b,[2,0,1],[0,0,1],20),null);
 span=rasterBeamRayInterval(b,[0,0,5],[1,0,0],20);near(span[0],0);near(span[1],radius);
 assert.throws(()=>rasterBeamRayInterval(b,[0,0,0],[0,0,0],10),/reference ray/);
});
test('finite nonnegative single-scattering reference fades to zero outside cone and clips visible segment',()=>{
 const b=rasterBeamUniforms(fixture()).beams[0],full=rasterBeamReferenceSample(b,[-5,0,5],[1,0,0],20,64),half=rasterBeamReferenceSample(b,[-5,0,5],[1,0,0],5,64);
 assert.ok(full>0&&half>0&&half<full);assert.equal(rasterBeamReferenceSample(b,[-5,0,5],[1,0,0],3),0);
 assert.equal(rasterBeamReferenceSample(b,[-5,3,5],[1,0,0],20),0);
 assert.ok(Number.isFinite(rasterBeamReferenceSample(b,[0,0,0],[0,0,1],20)));
 assert.throws(()=>rasterBeamReferenceSample(b,[-5,0,5],[1,0,0],20,0),/reference steps/);
});
test('actual opt-in shader pair uses finite ray intersection, direct BRDF and separate sky; stock shader strings unchanged',()=>{
 const before=rasterAtmosphereShaderSources(false),v=rasterLightBeamProgramSources();
 assert.equal(before.VERTEX,v.VERTEX);assert.equal(before.SKY_VERT,v.SKY_VERT);assert.equal(before.SHADOW_VERT,v.SHADOW_VERT);assert.equal(before.SHADOW_FRAG,v.SHADOW_FRAG);
 assert.ok(!before.FRAGMENT.includes('beamScatter('));assert.ok(!before.SKY_FRAG.includes('beamScatter('));
 assert.match(v.FRAGMENT,/beamScatter\(uBeamEye,dir,min\(dist,uBeamFar\)\)/);assert.match(v.FRAGMENT,/beamAngular\(bi,q,r\)/);
 assert.match(v.SKY_FRAG,/beamScatter\(uBeamEye,d,uBeamFar\)/);
 assert.throws(()=>rasterLightBeamShaderSources({FRAGMENT:'',SKY_FRAG:''}),/anchor mismatch/);
 assert.equal(rasterAtmosphereShaderSources(false).FRAGMENT,before.FRAGMENT);
});
