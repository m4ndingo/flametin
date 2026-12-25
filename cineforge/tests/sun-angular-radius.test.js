import test from 'node:test';import assert from 'node:assert/strict';import {packGpuParams} from '../src/webgpu-renderer.js';import {traceWGSL,traceCompatibilityWGSL,traceNearCompatibilityWGSL,traceDirectionalCompatibilityWGSL} from '../src/webgpu-shaders.js';import {diagnosticTraceWGSL,diagnosticCompatibilityWGSL,diagnosticDirectionalWGSL} from '../src/webgpu-diagnostics.js';import {createProjectParameters,updateProjectParameter,applyProjectParameters,setParameterMode} from '../src/project-parameters.js';
const frame={camera:{eye:[0,1,2],target:[0,1,0]},sun:{direction:[1,1,0],color:[1,.8,.55],intensity:3},environment:{skyTop:[.14,.2,.24],skyHorizon:[.21,.26,.23],ambient:.49,exposure:1},objects:[],lights:Array.from({length:8},(_,i)=>({position:[i,1,0],color:[.5,.4,.7],intensity:i+1}))};
test('directional disk uses exactly one previously unused float, all eight local lights stay unchanged',()=>{
 const a=packGpuParams(frame,640,360,1).f32,b=packGpuParams({...frame,sun:{...frame.sun,angularRadius:.18}},640,360,1).f32;
 assert.equal(a.byteLength,448);assert.equal(a[79],0);assert.ok(Math.abs(b[79]-Math.tan(.18))<1e-6);
 assert.deepEqual([...a].map((x,i)=>i===79?b[79]:x),[...b]);assert.equal(packGpuParams({...frame,sun:{...frame.sun,angularRadius:0}},640,360,1).f32[79],-1);
 for(const q of [traceWGSL,traceCompatibilityWGSL,traceNearCompatibilityWGSL,traceDirectionalCompatibilityWGSL,diagnosticTraceWGSL,diagnosticCompatibilityWGSL,diagnosticDirectionalWGSL])assert.match(q,/diskRadius=select\(0.013,max\(0.0,diskPad\),diskPad!=0.0\)/);
});
test('sun aperture A/B is optional and reset preserves old frame, geometry and light color',()=>{
 const state=createProjectParameters('ceramica'),edited=updateProjectParameter(state,'sunSpread',10),b=applyProjectParameters(frame,edited);
 assert.strictEqual(applyProjectParameters(frame,state),frame);assert.ok(b.sun.angularRadius>0.17);
 assert.equal(b.sun.color,frame.sun.color);assert.equal(b.sun.intensity,frame.sun.intensity);assert.equal(b.objects,frame.objects);assert.equal(b.environment,frame.environment);
 assert.strictEqual(applyProjectParameters(frame,setParameterMode(edited,'A')),frame);
});
test('raster directional disk integration is opt-in and normalized without changing traced light',async()=>{
 const {readFileSync}=await import('node:fs');const gl=readFileSync(new URL('../src/renderer.js',import.meta.url),'utf8');
 assert.match(gl,/if\(uSunDiskTangent>0\.\)\{/);assert.match(gl,/int count=uPCF==0\?12:24/);
 assert.match(gl,/disk\/float\(count\)/);assert.match(gl,/max\(dd\*dd,1e-12\)/);
 assert.match(gl,/directed=\(diffuse\+spec\)\*\(uLightingParity==1\?uSunColor\*\(uSunIntensity\*2.2\):sun\)\*ndl\*lit/);
});
