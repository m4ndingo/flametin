import {test} from 'node:test';import assert from 'node:assert/strict';
import {traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL} from '../src/webgpu-shaders.js';
import {diagnosticTraceWGSL,diagnosticCompatibilityWGSL,diagnosticDirectionalWGSL,instrumentDiagnosticTrace,DIAGNOSTIC_AUX_LAYERS} from '../src/webgpu-diagnostics.js';
const bindings=s=>[...s.matchAll(/@group\(0\) @binding\((\d+)\)/g)].map(m=>Number(m[1]));
test('isolated diagnostic kernels preserve production bindings and actual traversal variants',()=>{
 assert.equal(DIAGNOSTIC_AUX_LAYERS,6);
 for(const [prod,diag] of [[traceWGSL,diagnosticTraceWGSL],[traceCompatibilityWGSL,diagnosticCompatibilityWGSL],[traceDirectionalCompatibilityWGSL,diagnosticDirectionalWGSL]]){
  assert.notEqual(prod,diag);assert.ok(!prod.includes('diagRayCount'));assert.deepEqual(bindings(diag),bindings(prod));
  assert.equal((diag.match(/diagRayCount\+=1u;/g)||[]).length,1);assert.equal((diag.match(/diagTriangleTests\+=1u;/g)||[]).length,1);assert.equal((diag.match(/diagNodeTests\+=1u;/g)||[]).length,1);
  assert.match(diag,/if\(count!=0u\)\{return;\}/);assert.match(diag,/diagNormal=vec4f\(n,clamp\(surface\.roughness/);assert.match(diag,/diagMaterial=vec2f\(metal,f32\(kind\)\)/);
  assert.equal((diag.match(/let diagPart=/g)||[]).length,9);assert.equal((diag.match(/diagLastSpec=spec;/g)||[]).length,3);
  assert.match(diag,/fn brushedMaterialBrdf[\s\S]*?diagLastSpec=spec;/); // anisotropic GGX direct spec instrumentation
  assert.match(diag,/diagSpecular\+=throughput\*diagPointSpec/);assert.match(diag,/diagSpecular\+=throughput\*diagLastSpec\*nl/);
  assert.match(diag,/aux\[pixel\+diagPixels\*5u\]=vec4f\(diagOther,dot\(diagSpecular/);assert.match(diag,/diagDirect\*=diagRatio;diagIndirect\*=diagRatio;diagOther\*=diagRatio/);
  assert.ok(diag.includes('guides[pixel]=vec4f(0,0,0,-1);aux[pixel]=vec4f(0);'));
 }
 assert.match(diagnosticCompatibilityWGSL,/guides\[compactIndex\]=guides\[pixel\]/);assert.match(diagnosticDirectionalWGSL,/guides\[compactIndex\]=guides\[pixel\]/);
 assert.throws(()=>instrumentDiagnosticTrace(traceWGSL.replace('const MISS: u32 = 0xffffffffu;','')),/anchor expected once/);
});
