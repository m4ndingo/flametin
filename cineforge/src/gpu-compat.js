import {atmosphereGroundDistance} from './physical-atmosphere.js';
import {CPU_EDGE_TIE_TRIGGER,nearRejectedCpuBary,exactStoredEdgeHit} from './ray-edge-exact.js';
/** Threaded traversal uses the existing adjacent-child BVH ABI, plus one
 * escape u32 per node. No geometry simplification or reordered triangles. */
export const ESCAPE_END=0xffffffff;
export function buildBvhEscapes(nodes,nodeCount=nodes.byteLength/32){
  if(!(nodes instanceof ArrayBuffer)||nodes.byteLength%32||!Number.isInteger(nodeCount)||nodeCount<1||nodeCount>nodes.byteLength/32)throw Error('Invalid threaded BVH buffer');
  const data=new Uint32Array(nodes),escapes=new Uint32Array(nodes.byteLength/32);
  escapes.fill(ESCAPE_END);
  const seen=new Uint8Array(escapes.length);
  const stack=[[0,ESCAPE_END]];
  let visited=0;
  while(stack.length){
    const [i,escape]=stack.pop();
    if(i>=escapes.length||seen[i])throw Error('Invalid BVH child graph');
    seen[i]=1;visited++;escapes[i]=escape;
    const first=data[i*8+3],count=data[i*8+7];
    if(count===0){stack.push([first+1,escape],[first,first+1]);}
  }
  if(visited!==nodeCount)throw Error('Threaded BVH node count mismatch');
  return escapes;
}

export function chooseGpuTraversal(adapter,userAgent=globalThis.navigator?.userAgent??'',requested='auto'){
  if(requested==='compat')return 'threaded-compat';
  if(requested==='fast')return 'stack-bvh';
  if(requested!=='auto')throw Error('Invalid GPU traversal mode');
  const info=adapter?.info??{};
  const identity=[info.vendor,info.architecture,info.device,info.description].join(' ');
  return /android/i.test(userAgent)||/qualcomm|adreno|0x5143/i.test(identity)||Number(info.vendor_id)===0x5143
    ?'threaded-compat':'stack-bvh';
}

function boxHit(nodes,i,o,d,max){
  const at=i*8;let lo=0,hi=max;
  for(let k=0;k<3;k++){
    const a=nodes[at+k],b=nodes[at+4+k];
    if(Math.abs(d[k])<1e-10){if(o[k]<a||o[k]>b)return false;}
    else{
      const inv=1/d[k],x=(a-o[k])*inv,y=(b-o[k])*inv;
      lo=Math.max(lo,Math.min(x,y));hi=Math.min(hi,Math.max(x,y));
      if(lo>hi)return false;
    }
  }
  return true;
}
function triangleHit(tris,i,o,d,max,min=1e-5){
  const t=i*24,ax=tris[t+4],ay=tris[t+5],az=tris[t+6],bx=tris[t+8],by=tris[t+9],bz=tris[t+10];
  const px=d[1]*bz-d[2]*by,py=d[2]*bx-d[0]*bz,pz=d[0]*by-d[1]*bx;
  const det=ax*px+ay*py+az*pz;if(Math.abs(det)<1e-9)return false;
  const di=1/det,x=o[0]-tris[t],y=o[1]-tris[t+1],z=o[2]-tris[t+2];
  const u=(x*px+y*py+z*pz)*di;
  if(u<0||u>1){
    if(u < -CPU_EDGE_TIE_TRIGGER || u > 1+CPU_EDGE_TIE_TRIGGER)return false;
    const qx=y*az-z*ay,qy=z*ax-x*az,qz=x*ay-y*ax;
    const v=(d[0]*qx+d[1]*qy+d[2]*qz)*di;
    return nearRejectedCpuBary(u,v)&&exactStoredEdgeHit(tris,i,o,d,max,min);
  }
  const qx=y*az-z*ay,qy=z*ax-x*az,qz=x*ay-y*ax;
  const v=(d[0]*qx+d[1]*qy+d[2]*qz)*di;
  if(v<0||u+v>1)return nearRejectedCpuBary(u,v)&&exactStoredEdgeHit(tris,i,o,d,max,min);
  const distance=(bx*qx+by*qy+bz*qz)*di;
  return distance>min&&distance<max;
}
/** CPU any-hit probe for the exact first-sample center rays. Independent
 * traversal implementation; no dependence on the device or its shader. */
export function cpuAnyHit(scene,o,d,max=1e5,escapes=null,min=1e-5){
  const f=new Float32Array(scene.nodes),u=new Uint32Array(scene.nodes);
  if(escapes){
    let i=0,visits=0;
    while(i!==ESCAPE_END&&visits++<scene.nodeCount){
      if(!boxHit(f,i,o,d,max)){i=escapes[i];continue;}
      const first=u[i*8+3],count=u[i*8+7];
      if(!count){i=first;continue;}
      for(let j=0;j<count;j++)if(triangleHit(scene.triangles,first+j,o,d,max,min))return true;
      i=escapes[i];
    }
    return false;
  }
  const stack=[0];
  while(stack.length){
    const i=stack.pop();
    if(!boxHit(f,i,o,d,max))continue;
    const first=u[i*8+3],count=u[i*8+7];
    if(!count){stack.push(first+1,first);continue;}
    for(let j=0;j<count;j++)if(triangleHit(scene.triangles,first+j,o,d,max,min))return true;
  }
  return false;
}
export function cameraProbeKey(params){
  const v=Array.from(params.f32.slice(0,16)),marker=params.f32[87];
  if(marker<=-6&&marker>=-11)v.push(marker);
  return JSON.stringify(v);
}
export function probePixels(width,height){
  const nx=Math.min(width,16),ny=Math.min(height,9),indices=new Uint32Array(nx*ny);
  let i=0;
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)indices[i++]=Math.floor((y+.5)*height/ny)*width+Math.floor((x+.5)*width/nx);
  return indices;
}
export function probePackedScene(scene,params,width,height,{entranceRadius=null}={}){
  const indices=probePixels(width,height),hits=new Uint8Array(indices.length),p=params.f32;
  const o=[p[0],p[1],p[2]];
  let expectedHitPixels=0;
  for(let i=0;i<indices.length;i++){
    const x=indices[i]%width,y=Math.floor(indices[i]/width);
    const u=((x+.5)/width*2-1)*p[7],v=((y+.5)/height*2-1)*p[15];
    const d=[p[4]+p[8]*u-p[12]*v,p[5]+p[9]*u-p[13]*v,p[6]+p[10]*u-p[14]*v];
    const length=Math.hypot(...d);for(let j=0;j<3;j++)d[j]/=length;
    const marker=p[87],freeClear=marker<=-6&&marker>=-11,mode=Math.floor(Math.abs(marker));
    let origin=o;
    if(entranceRadius!==null){if(!Number.isFinite(entranceRadius)||entranceRadius<=0)throw Error('Invalid guided probe entrance radius');origin=o.map((v,j)=>v+entranceRadius*d[j]);}
    else if(freeClear&&mode<8){
      const packed=Math.round((Math.abs(marker)-mode)*1048576),nx=(packed&1023)/1023*2-1,nz=(packed>>10)/1023*2-1;
      const n=[nx,Math.sqrt(Math.max(0,1-nx*nx-nz*nz)),nz],len=Math.hypot(...n);
      for(let j=0;j<3;j++)n[j]/=len;
      const sign=n.reduce((sum,v,j)=>sum+v*d[j],0)<0?-1:1,eps=2*Math.max(.000002,Math.max(...o.map(Math.abs))*.00000096);
      origin=o.map((v,j)=>v+n[j]*eps*sign);
    }
    const limit=params.atmosphereF32?Math.min(1e5,atmosphereGroundDistance(params.atmosphereF32,origin,d)):1e5;
    if(cpuAnyHit(scene,origin,d,limit,null,freeClear?1e-7:1e-5)){hits[i]=1;expectedHitPixels++;}
  }
  return {indices,hits,expectedHitPixels,key:cameraProbeKey(params)+(entranceRadius===null?'':':radius:'+entranceRadius)};
}

/** Compare the deterministic packed center-ray mask, not the radiance or
 * nearest surface. No mismatch tolerance is implied by a positive depth. */
export function compareFirstHitProbe(depths,expected){
  const n=depths.length;
  const comparable=n>0&&!!expected&&expected.hits?.length===n&&expected.hits.every(h=>h===0||h===1);
  let hitPixels=0,invalid=0,matches=0,missing=0,unexpected=0;
  for(let i=0;i<n;i++){
    const d=depths[i],hit=Number.isFinite(d)&&d>0;
    if(hit)hitPixels++;else if(d!==-1){invalid++;continue;}
    if(comparable){
      if(hit===!!expected.hits[i])matches++;
      else if(hit)unexpected++;
      else missing++;
    }
  }
  return {hitPixels,invalid,maskStatus:invalid?'invalid-depth':!comparable?'not-compared':matches===n?'match':'mismatch',
    maskMatches:comparable?matches:null,missingHitPixels:comparable?missing:null,unexpectedHitPixels:comparable?unexpected:null};
}

/** One u32/node, unchanged storage footprint. The 21-bit parent index fits
 * the scene's max 1M triangles (binary BVH <=1,999,999 nodes). Eight high bits
 * select the first child for each ray-direction octant. Child ordering is
 * an approximation from child-bound centers; all branches remain traversed. */
export const PARENT_END=0x1fffff;
export function buildBvhParentLinks(nodes,nodeCount=nodes.byteLength/32){
  if(!(nodes instanceof ArrayBuffer)||nodes.byteLength%32||!Number.isInteger(nodeCount)||nodeCount<1||nodeCount>nodes.byteLength/32||nodes.byteLength/32>=PARENT_END)throw Error('Invalid parent-linked BVH buffer');
  const f=new Float32Array(nodes),u=new Uint32Array(nodes),links=new Uint32Array(nodes.byteLength/32);
  links.fill(PARENT_END);const seen=new Uint8Array(links.length);
  const stack=[[0,PARENT_END]];let visited=0;
  while(stack.length){
    const [i,parent]=stack.pop();
    if(i>=links.length||seen[i])throw Error('Invalid BVH child graph');
    seen[i]=1;visited++;
    const first=u[i*8+3],count=u[i*8+7];
    let mask=0;
    if(count===0){
      if(first+1>=links.length)throw Error('Invalid BVH child index');
      const a=first*8,b=(first+1)*8;
      const delta=[0,1,2].map(k=>(f[b+k]+f[b+k+4])-(f[a+k]+f[a+k+4]));
      let axis=0;if(Math.abs(delta[1])>Math.abs(delta[axis]))axis=1;if(Math.abs(delta[2])>Math.abs(delta[axis]))axis=2;
      if(Math.abs(delta[axis])>1e-10){
        const leftLower=delta[axis]>0;
        for(let oct=0;oct<8;oct++){
          const negative=!!(oct&(1<<axis));
          if(leftLower===negative)mask|=1<<oct;
        }
      }
      stack.push([first+1,i],[first,i]);
    }
    links[i]=(parent|(mask<<21))>>>0;
  }
  if(visited!==nodeCount)throw Error('Parent-linked BVH node count mismatch');
  return links;
}

/** Four directional escape ropes (XZ ray signs) avoid parent revisits.
 * Y order is fixed to the positive-direction order. Each word stores a
 * compact next node and first-child bit: 16 bytes/node, versus 4 safe.
 * For forest/alley camera rays this keeps near ordering on their dominant
 * horizontal travel axes while avoiding eight-octant buffer growth. */
export function buildBvhDirectionalEscapes(nodes,nodeCount=nodes.byteLength/32){
  const parents=buildBvhParentLinks(nodes,nodeCount),u=new Uint32Array(nodes);
  const links=new Uint32Array(parents.length*4);
  for(let direction=0;direction<4;direction++){
    const oct=(direction&1)|((direction&2)<<1);
    const stack=[[0,PARENT_END]];
    while(stack.length){
      const [i,escape]=stack.pop();
      const near=(parents[i]>>>(21+oct))&1;
      links[i*4+direction]=(escape|(near<<31))>>>0;
      const first=u[i*8+3],count=u[i*8+7];
      if(!count){const a=first+near,b=first+(1-near);stack.push([b,escape],[a,b]);}
    }
  }
  return links;
}
