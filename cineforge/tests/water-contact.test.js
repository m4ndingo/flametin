import test from 'node:test';
import assert from 'node:assert/strict';
import {createSphereWaterContact as make,buildSphereContactWaterMesh as mesh,radialWaterBoundary} from '../src/water-contact.js';
const R=.34,TAU=2*Math.PI,flat=()=>0;
const create=(center=[0,0,0],sample=flat,options={})=>make({center,radius:R,sample,...options});
const distance=(p,c)=>Math.hypot(p.x-c[0],p.y-c[1],p.z-c[2]);
test('dry approach and fully submerged sphere leave full water disk untouched',()=>{
 for(const c of [[0,1.3,0],[0,-.8,0]]){const m=create(c);assert.equal(m.hasContact,false);assert.equal(m.height(.14,.02),0);assert.equal(m.isInside(0,0),false);const g=mesh(m,{outerRadius:()=>2});assert.equal(g.positions.length/3,1+128*40);assert.ok(g.normals.every((v,i)=>v===(i%3===1?1:0)));}
});
test('free surface meets sphere on geometric annulus, no opaque material or fake geometry',()=>{
 const center=[.2,.03,-.12],sample=(x,z)=>.013*Math.sin(7*x+1.6*z)+.009*Math.cos(4*z),m=create(center,sample,{capillaryLength:.012});
 assert.ok(m.hasContact);assert.ok(m.isInside(center[0],center[2]));
 for(let i=0;i<512;i++){const p=m.contactAt(i*TAU/512);assert.ok(p.active);assert.ok(Math.abs(distance(p,center)-R)<.00001);assert.ok(Math.abs(m.height(p.x,p.z)-p.y)<1e-8);}
 const g=mesh(m,{outerRadius:()=>2});let min=Infinity;
 for(let i=0;i<g.positions.length;i+=3)min=Math.min(min,Math.hypot(g.positions[i]-center[0],g.positions[i+1]-center[1],g.positions[i+2]-center[2]));
 assert.ok(min>=R-1e-6);assert.ok(g.normals.every(Number.isFinite));assert.ok(g.indices.length>10000);
});
test('contact angle controls true surface normal, wetting rise and nonwetting depression',()=>{
 for(const angle of [45,72,90,110]){const m=create([0,0,0],flat,{contactAngle:angle,capillaryLength:.012}),p=m.contactAt(0),n=m.normalAt(p.x,p.z),dot=(p.x*n[0]+p.y*n[1])/R,measured=Math.acos(dot)*180/Math.PI;assert.ok(Math.abs(measured-angle)<2,`requested ${angle} measured ${measured}`);if(angle<90)assert.ok(p.rise>0);if(angle>90)assert.ok(p.rise<0);if(angle===90)assert.ok(Math.abs(p.rise)<1e-12);}
});
test('compact C2 radial band and no changes beyond; local annulus volume compensation',()=>{
 const m=create([0,.045,0],flat,{capillaryLength:.012,volumeCompensation:true});const {radius:r,rise}=m.contactAt(0),B=m.band;
 assert.ok(rise>.003);assert.equal(m.displacement(r+B+.001,0),0);const h=B/100000;
 assert.ok(Math.abs((m.height(r+B,0)-m.height(r+B-h,0))/h)<1e-7);
 let positive=0,net=0;for(let i=0;i<4000;i++){const dr=B/4000,q=r+dr*(i+.5),du=m.displacement(q,0)*TAU*q*dr;net+=du;positive+=Math.abs(du);}
 assert.ok(Math.abs(net)<positive*1e-6,`relative imbalance ${net/positive}`);
});
test('entry and emergence at inclined/wavy tangent stay finite and exclude solid vertices',()=>{
 const s=(x,z)=>.004*Math.sin(3*x+4*z);
 for(const y of [.35,.34,.339,.33,.31,.15,0,-.2,-.33,-.339,-.34,-.35]){
  const c=[0,y,0],m=create(c,s,{capillaryLength:.012}),g=mesh(m,{outerRadius:()=>2,thetaSegments:128,radialSegments:24});
  for(const a of [g.positions,g.normals])assert.ok(a.every(Number.isFinite));
  for(let i=0;i<g.positions.length;i+=3){const p=g.positions.subarray(i,i+3);assert.ok(Math.hypot(p[0],p[1]-y,p[2])>=R-2e-6,`inside sphere ${y}: ${p}`);}
  for(let j=0;j<g.indices.length;j+=3){const [a,b,d]=g.indices.slice(j,j+3);assert.notEqual(a,b);assert.notEqual(a,d);assert.notEqual(b,d);const P=i=>g.positions.slice(i*3,i*3+3),p=P(a),q=P(b),r=P(d);const nz=(q[2]-p[2])*(r[0]-p[0])-(q[0]-p[0])*(r[2]-p[2]);assert.ok(nz>=-1e-10,`winding ${y}: ${nz}`);}
 }
});
test('shoreline preserved relative to pool centre when sphere is offset',()=>{
 const center=[.3,0,-.22],m=create(center),contains=(x,z)=>(x*x/4+z*z/2.25)<1;
 const outer=radialWaterBoundary(center,contains,4),g=mesh(m,{outerRadius:outer});
 for(let i=0;i<128;i++){const p=g.positions.slice(g.positions.length-(128-i)*3,g.positions.length-(128-i)*3+3);assert.ok(Math.abs(p[0]**2/4+p[2]**2/2.25-1)<1e-6);}
});
