/** Stationary geometry audit for the opt-in desert refinement. Does not
 * render, and its angle/slope measurements are NOT perceptual scores. */
import {createDesertWindTerrain} from '../src/desert-wind-terrain.js';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const angle=(a,b)=>Math.acos(Math.max(-1,Math.min(1,a.reduce((s,v,i)=>s+v*b[i],0))))*180/Math.PI;
const meshDigest=m=>{const h=createHash('sha256');for(const arr of [m.positions,m.indices,m.normals])h.update(Buffer.from(arr.buffer,arr.byteOffset,arr.byteLength));return h.digest('hex');};
export function terrainDigest(t){const h=createHash('sha256');for(const o of t.objects){h.update(o.id);for(const arr of [o.mesh.positions,o.mesh.indices,o.mesh.normals])h.update(Buffer.from(arr.buffer,arr.byteOffset,arr.byteLength));}return h.digest('hex');}
function stats(x){x.sort((a,b)=>a-b);return{n:x.length,p50:x[Math.floor(x.length*.5)],p95:x[Math.floor(x.length*.95)],max:x.at(-1),rms:Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length)};}
function angleAudit(t){
 const {positions:p,indices:i,normals:n}=t.ground.mesh,diagonal=[],faceVertex=[],slopes=[];
 let degenerate=0,reversed=0,allMinDot=1,maxNormalLengthError=0;
 for(let j=0;j<n.length;j+=3)maxNormalLengthError=Math.max(maxNormalLengthError,Math.abs(1-Math.hypot(n[j],n[j+1],n[j+2])));
 const normal=k=>{const a=i[k]*3,b=i[k+1]*3,c=i[k+2]*3,dx=p[b]-p[a],dy=p[b+1]-p[a+1],dz=p[b+2]-p[a+2],ex=p[c]-p[a],ey=p[c+1]-p[a+1],ez=p[c+2]-p[a+2],v=[dy*ez-dz*ey,dz*ex-dx*ez,dx*ey-dy*ex],len=Math.hypot(...v);if(!(len>1e-10))degenerate++;return v.map(d=>d/len);};
 for(let k=0;k<i.length;k+=6){
  const aa=i[k]*3,bb=i[k+5]*3,x=(p[aa]+p[bb])/2,z=(p[aa+2]+p[bb+2])/2,v=normal(k),w=normal(k+3),near=Math.abs(x)<=4&&z>=12&&z<=20;
  if(v[1]<=0||w[1]<=0)reversed++;
  for(let o=0;o<=3;o+=3){const q=i[k+o]*3,a=o?w:v,b=Array.from(n.slice(q,q+3));allMinDot=Math.min(allMinDot,a.reduce((s,v,j)=>s+v*b[j],0));if(near)faceVertex.push(angle(a,b));}
  if(!near)continue;
  diagonal.push(angle(v,w));slopes.push(Math.hypot(v[0],v[2])/v[1]);
 }
 return {nearSample:'quad centers x[-4,4], z[12,20]; first face v; angles degrees',diagonalAngles:stats(diagonal),faceFirstVertexNormalAngles:stats(faceVertex),geometricSlope:stats(slopes),degenerate,reversed,allMinDot,maxNormalLengthError};
}
export function auditContinuousTerrain(old=createDesertWindTerrain({detail:'ripples'}),now=createDesertWindTerrain({detail:'ripple-continuous'})){
 let maxNonRigidY=0,minGap=Infinity,maxLow=-Infinity,minHigh=Infinity,xzExact=true,indicesExact=true,idsExact=true;
 const shifts=[];
 for(let k=0;k<old.stones.length;k++){
  const a=old.stones[k],b=now.stones[k],p=a.mesh.positions,q=b.mesh.positions;const shift=q[1]-p[1];shifts.push({id:a.id,shiftY:shift});
  idsExact&&=a.id===b.id;indicesExact&&=a.mesh.indices.every((v,j)=>v===b.mesh.indices[j]);let low=Infinity,hi=-Infinity;
  for(let j=0;j<p.length;j+=3){
   xzExact&&=p[j]===q[j]&&p[j+2]===q[j+2];
   maxNonRigidY=Math.max(maxNonRigidY,Math.abs(q[j+1]-p[j+1]-shift));
   const d=q[j+1]-now.height(q[j],q[j+2]);low=Math.min(low,d);hi=Math.max(hi,d);
  }
  minGap=Math.min(minGap,low);maxLow=Math.max(maxLow,low);minHigh=Math.min(minHigh,hi);
 }
 let farMax=0,farCount=0,rootMax=0;
 const p=old.ground.mesh.positions;
 for(let j=0;j<p.length;j+=3)if(p[j+2]<=-42){farCount++;farMax=Math.max(farMax,Math.abs(now.height(p[j],p[j+2])-p[j+1]));}
 for(const x of [-8,-6.6,-4,0,4,6.9,8])for(const z of [-2,-1,0,1,2])rootMax=Math.max(rootMax,Math.abs(now.height(x,z)));
 const b=angleAudit(old),c=angleAudit(now);
 return {method:'Geometric comparison of stationary authored ground meshes, not image aesthetics or physical device performance.',
  legacy:{...old.metadata,meshDigest:terrainDigest(old),ground:angleAudit(old)},candidate:{...now.metadata,meshDigest:terrainDigest(now),ground:c},
  comparisons:{p95DiagonalReduction:1-c.diagonalAngles.p95/b.diagonalAngles.p95,rmsDiagonalReduction:1-c.diagonalAngles.rms/b.diagonalAngles.rms,p95FaceVertexReduction:1-c.faceFirstVertexNormalAngles.p95/b.faceFirstVertexNormalAngles.p95,slopeRmsRatio:c.geometricSlope.rms/b.geometricSlope.rms,farOldVerticesCompared:farCount,farMaxYDelta:farMax,archSupportMaxAbsY:rootMax,mesasExactlySame:old.mesas.length===now.mesas.length&&old.mesas.every((o,k)=>meshDigest(o.mesh)===meshDigest(now.mesas[k].mesh)),oldSandMaterialExactlySame:JSON.stringify(old.ground.material)===JSON.stringify(now.ground.material)},
  stones:{count:shifts.length,idsExact,xzExact,indicesExact,maxNonRigidY,minimumYShift:Math.min(...shifts.map(o=>o.shiftY)),maximumYShift:Math.max(...shifts.map(o=>o.shiftY)),minContactClearance:minGap,maxMinimumContactClearance:maxLow,minExposedTopClearance:minHigh,perStoneYTranslations:shifts}};
}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))console.log(JSON.stringify(auditContinuousTerrain(),null,2));
