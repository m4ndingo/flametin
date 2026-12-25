import test from 'node:test';
import assert from 'node:assert/strict';
import {computeRgbMetrics,compareTripleMetrics,GRUA_ROIS} from '../src/triple-analysis.js';
const flat=(v,w=4,h=4)=>{const a=new Uint8ClampedArray(w*h*4);for(let i=0;i<w*h;i++)a.set([v,v,v,255],i*4);return a;};
test('display luma, white and black, contrast, saturation & edge statistics are grounded in actual RGB',()=>{
 let m=computeRgbMetrics(flat(255),4,4);assert.equal(m.lumaMedian,255);assert.equal(m.whitePct,100);assert.equal(m.saturationMedian,0);assert.equal(m.contrast,0);
 let a=new Uint8ClampedArray([0,0,0,255,255,0,0,255,255,255,255,255,255,255,255,255]);
 m=computeRgbMetrics(a,2,2,[0,0,1,.5]);assert.equal(m.pixels,2);assert.equal(m.blackPct,50);assert.equal(m.saturationMedian,50);assert.equal(m.edgePct,100);assert.ok(m.contrast>0);
 assert.throws(()=>computeRgbMetrics(a,4,4));
});
test('ref comparisons are gated by registered framing, and suggestions use observational language',()=>{
 const P=computeRgbMetrics(flat(180),4,4),R=computeRgbMetrics(flat(100),4,4),F=computeRgbMetrics(flat(50),4,4);
 const yes=compareTripleMetrics({P,R,F}),no=compareTripleMetrics({P,R,F},{aligned:false});
 assert.equal(yes.deltas.PminusR.lumaMedian,80);assert.equal(yes.deltas.RminusF.lumaMedian,50);assert.equal(no.deltas.RminusF,null);
 assert.ok(yes.recommendations.some(r=>r.id==='preview-physical-brightness'));assert.ok(yes.recommendations.some(r=>r.id==='reference-light'));assert.ok(no.recommendations.every(r=>!r.id.startsWith('reference')));
 assert.equal(GRUA_ROIS.length,8);assert.ok(GRUA_ROIS.every(r=>r.P.every(x=>x>=0&&x<=1)&&r.F.every(x=>x>=0&&x<=1)));
});
