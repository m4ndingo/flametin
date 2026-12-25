import test from 'node:test';import assert from 'node:assert/strict';
import {reductionLayout,reductionAngles,createAuxiliaryReduction} from '../src/watch-reduction.js';
import {involuteGearOutline} from '../src/watch-gears.js';
import {WATCH_BRIDGES,WATCH_PLATE_FASTENERS} from '../src/watch-housing.js';
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function intersections(a,b){let cnt=0,lo=Math.min(...b.map(x=>x[0])),hi=Math.max(...b.map(x=>x[0]));for(let i=0;i<a.length;i++){let p=a[i],q=a[(i+1)%a.length];if(Math.max(p[0],q[0])<lo||Math.min(p[0],q[0])>hi)continue;for(let j=0;j<b.length;j++){let r=b[j],s=b[(j+1)%b.length];if(Math.max(p[0],q[0])<Math.min(r[0],s[0])||Math.min(p[0],q[0])>Math.max(r[0],s[0])||Math.max(p[1],q[1])<Math.min(r[1],s[1])||Math.min(p[1],q[1])>Math.max(r[1],s[1]))continue;if(cross(p,q,r)*cross(p,q,s)<-1e-14&&cross(r,s,p)*cross(r,s,q)<-1e-14)cnt++;}}return cnt;}
test('auxiliary reduction center distance and paired angular phase, sampled full-height involute non-crossing',()=>{
 const l=reductionLayout(),a=involuteGearOutline({teeth:l.teethA,module:l.module,pressureAngle:26,backlash:l.module*.2,flankSamples:5,tipSamples:3,rootSamples:2}),b=involuteGearOutline({teeth:l.teethB,module:l.module,pressureAngle:26,backlash:l.module*.2,flankSamples:5,tipSamples:3,rootSamples:2});
 assert.ok(Math.abs(Math.hypot(l.other[0]-l.center[0],l.other[1]-l.center[1])-l.rA-l.rB)<1e-12);
 const zero=reductionAngles(0,l);for(let n=0;n<64;n++){const q=reductionAngles(n/64*2*Math.PI/l.teethA,l);assert.ok(Math.abs(q[0]*l.teethA+(q[1]-zero[1])*l.teethB)<1e-10);const project=(g,c,ang)=>g.polar.map(([t,r])=>[c[0]+r*Math.cos(t-ang),c[1]+r*Math.sin(t-ang)]);assert.equal(intersections(project(a,l.center,q[0]),project(b,l.other,q[1])),0);}
});
test('lower stage is below upper gear and above mainplate; external pinion avoids housing columns and base fasteners',()=>{
 const l=reductionLayout(),a=createAuxiliaryReduction(.4),b=createAuxiliaryReduction(.6);assert.ok(l.height+l.thickness/2<.38);assert.ok(l.height-l.thickness/2>l.baseY);
 // All fixed housing supports and fasteners are clear of the lower pinion.
 for(const col of WATCH_BRIDGES)assert.ok(Math.hypot(l.other[0]-col.foot[0],l.other[1]-col.foot[1])>l.rB+l.module+.29);
 for(const p of WATCH_PLATE_FASTENERS)assert.ok(Math.hypot(l.other[0]-p[0],l.other[1]-p[1])>l.rB+l.module+.18);
 for(let i=0;i<a.length;i++){assert.strictEqual(a[i].mesh,b[i].mesh);assert.ok(a[i].mesh.positions.every(Number.isFinite));}
});
