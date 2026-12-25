import test from 'node:test';
import assert from 'node:assert/strict';
import {createDesertWindTerrain} from '../src/desert-wind-terrain.js';
import {auditContinuousTerrain,terrainDigest} from '../scripts/arcus_ripple_continuous_audit.mjs';
const a=createDesertWindTerrain({detail:'ripples'}),b=createDesertWindTerrain({detail:'ripple-continuous'}),measure=auditContinuousTerrain(a,b);
test('legacy baseline and ripples are byte-exact and opt-in remains deterministic',()=>{
 assert.equal(terrainDigest(createDesertWindTerrain({detail:'baseline'})),'a7da95c02e092f05cef8e75cee2f386379841366ab13cf62e74b17624ee2f0ed');
 assert.equal(terrainDigest(a),'1ee634bb5c711cbf07a16ccc2c6b215777b2bf9e0c6ab3a57b1269642fc8db77');
 assert.equal(terrainDigest(b),terrainDigest(createDesertWindTerrain({detail:'ripple-continuous'})));
 assert.notEqual(terrainDigest(b),terrainDigest(createDesertWindTerrain({seed:2402,detail:'ripple-continuous'})));
});
test('refinement stays under terrain/ARCUS triangle budgets with no invalid orientation',()=>{
 assert(b.metadata.triangles<405000);
 assert(b.metadata.triangles+94464<500000);
 assert.equal(measure.candidate.ground.degenerate,0);
 assert.equal(measure.candidate.ground.reversed,0);
 assert(measure.candidate.ground.allMinDot>0);
 assert(measure.candidate.ground.maxNormalLengthError<1e-5);
 for(const o of b.objects){assert(o.mesh.positions.every(Number.isFinite));assert(o.mesh.normals.every(Number.isFinite));}
});
test('near-field diagonal and shading-normal disagreement reduces without flattening wave slopes',()=>{
 assert(measure.comparisons.p95DiagonalReduction>.45);
 assert(measure.comparisons.rmsDiagonalReduction>.45);
 assert(measure.comparisons.p95FaceVertexReduction>.4);
 assert(measure.comparisons.slopeRmsRatio>.85&&measure.comparisons.slopeRmsRatio<1.10);
});
test('original mesa bytes, sand material, far old vertices and arch contact remain frozen',()=>{
 assert(measure.comparisons.mesasExactlySame);
 assert(measure.comparisons.oldSandMaterialExactlySame);
 assert(measure.comparisons.farOldVerticesCompared>1000);
 assert(measure.comparisons.farMaxYDelta<1e-6);
 assert(measure.comparisons.archSupportMaxAbsY<1e-7);
});
test('existing rubble selectively reseats by vertical translation, exact x/z and topology, on actual triangle surface',()=>{
 const s=measure.stones;
 assert.equal(s.count,a.stones.length);
 assert(s.idsExact&&s.xzExact&&s.indicesExact);
 assert(s.maxNonRigidY<1e-6);
 assert(s.minimumYShift>-.06&&s.maximumYShift<.06);
 assert(s.minContactClearance>-.02&&s.maxMinimumContactClearance<0&&s.minExposedTopClearance>0);
 const p=b.ground.mesh.positions,i=b.ground.mesh.indices;
 for(let k=0;k<i.length;k+=211*3){const v=i.slice(k,k+3);const x=(p[v[0]*3]+p[v[1]*3]+p[v[2]*3])/3,z=(p[v[0]*3+2]+p[v[1]*3+2]+p[v[2]*3+2])/3,y=(p[v[0]*3+1]+p[v[1]*3+1]+p[v[2]*3+1])/3;assert(Math.abs(y-b.height(x,z))<1e-6);}
});
