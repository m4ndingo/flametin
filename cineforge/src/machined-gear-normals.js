// Machined gear shading experiment. Geometry positions/indices unchanged.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const norm=a=>{const l=Math.hypot(...a);return l>1e-14?a.map(x=>x/l):null;};
const sub=(a,b)=>a.map((x,j)=>x-b[j]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function withMachinedGearNormals(m,{capBevelTilt=.055,capWallTilt=.18,shoulderTilt=.15}={}){
 if(!m?.positions||!m?.indices||m.normals.length!==m.positions.length||![capBevelTilt,capWallTilt,shoulderTilt].every(x=>Number.isFinite(x)&&x>0&&x<.6))throw RangeError('machined gear normals');
 const p=m.positions,I=m.indices,count=p.length/3,incident=Array.from({length:count},()=>[]),low=p.reduce((a,x,i)=>i%3===1?Math.min(a,x):a,Infinity),high=p.reduce((a,x,i)=>i%3===1?Math.max(a,x):a,-Infinity),eps=Math.max(1e-8,(high-low)*1e-5),mid=(low+high)*.5,pos=i=>[p[3*i],p[3*i+1],p[3*i+2]];
 for(let k=0;k<I.length;k+=3){const ids=[I[k],I[k+1],I[k+2]],ps=ids.map(pos),n=norm(cross(sub(ps[1],ps[0]),sub(ps[2],ps[0])));if(!n)throw Error('degenerate mesh in machined gear normal pass');for(let j=0;j<3;j++){const a=norm(sub(ps[(j+1)%3],ps[j])),b=norm(sub(ps[(j+2)%3],ps[j])),weight=Math.acos(clamp(dot(a,b),-1,1));incident[ids[j]].push({n,weight});}}
 const N=new Float32Array(p.length);
 for(let i=0;i<count;i++){
  const y=p[3*i+1],onCap=Math.abs(y-low)<=eps||Math.abs(y-high)<=eps,sign=y>=mid?1:-1,list=incident[i],legacy=Array.from(m.normals.subarray(3*i,3*i+3));if(!list.length){N.set(legacy,3*i);continue;}
  let h=[0,0,0],wall=false,flank=false;
  for(const {n,weight} of list){const hlen=Math.hypot(n[0],n[2]);if(hlen<1e-7)continue;if(Math.abs(n[1])<1e-6)wall=true;else flank=true;const w=weight*(onCap?1:Math.abs(n[1])<1e-6?1:.30);h[0]+=n[0]/hlen*w;h[2]+=n[2]/hlen*w;}
  const horizontal=norm(h);let desired;
  if(onCap){const tilt=wall?capWallTilt:capBevelTilt;desired=horizontal?[horizontal[0]*tilt,sign*Math.sqrt(1-tilt*tilt),horizontal[2]*tilt]:[0,sign,0];}
  else if(horizontal){desired=flank?[horizontal[0]*Math.sqrt(1-shoulderTilt*shoulderTilt),sign*shoulderTilt,horizontal[2]*Math.sqrt(1-shoulderTilt*shoulderTilt)]:horizontal;}else desired=legacy;
  // Positive half-space of every incident face; never introduce shading flips.
  const margin=.001,ok=v=>list.every(f=>dot(v,f.n)>=margin);let n=norm(desired)??legacy;
  if(!ok(n)){for(let j=0;j<24;j++){for(const f of list){const d=margin*2-dot(n,f.n);if(d>0)n=n.map((x,k)=>x+f.n[k]*d);}n=norm(n)??legacy;if(ok(n))break;}if(!ok(n))n=legacy;}
  if(list.some(f=>dot(n,f.n)<=0))n=legacy;N.set(n,3*i);
 }
 return {...m,normals:N};
}
