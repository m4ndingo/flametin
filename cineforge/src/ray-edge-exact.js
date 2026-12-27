/** Exact CPU-only rejected-bary fallback for stored IEEE754 triangle edges.
 * The authoring/renderer ABI stores base plus rounded F32 edge vectors.
 * This predicate uses those stored vectors, not reconstructed/expanded faces.
 * No geometric tolerance is accepted; determinant and strict t policy remain.
 * CPU double trigger is ONLY a bound on calling this rare predicate.
 */
export const CPU_EDGE_TIE_TRIGGER=2**-40;
const dv=new DataView(new ArrayBuffer(8));
function dy(x){
 if(x===0)return [0n,0];
 if(!Number.isFinite(x))throw Error('finite CPU edge predicate required');
 dv.setFloat64(0,x,false);const b=dv.getBigUint64(0,false),ex=Number((b>>52n)&2047n),m=(b&((1n<<52n)-1n))+(ex?1n<<52n:0n);
 return [(b>>63n)?-m:m,ex?ex-1075:-1074];
}
const neg=([m,e])=>[-m,e];
function plus(a,b){
 if(a[0]===0n)return b;if(b[0]===0n)return a;
 const e=Math.min(a[1],b[1]);return [(a[0]<<BigInt(a[1]-e))+(b[0]<<BigInt(b[1]-e)),e];
}
const minus=(a,b)=>plus(a,neg(b)),times=(a,b)=>[a[0]*b[0],a[1]+b[1]];
const diff=(a,b)=>a.map((x,i)=>minus(x,b[i])),dot=(a,b)=>plus(plus(times(a[0],b[0]),times(a[1],b[1])),times(a[2],b[2]));
const cross=(a,b)=>[minus(times(a[1],b[2]),times(a[2],b[1])),minus(times(a[2],b[0]),times(a[0],b[2])),minus(times(a[0],b[1]),times(a[1],b[0]))];
const cmp=(a,b)=>{const n=minus(a,b)[0];return n<0n?-1:n>0n?1:0;};
const threshold=dy(1e-9);
export function exactStoredEdgeHit(tris,i,o,d,max,min=1e-5){
 const t=i*24,base=[tris[t],tris[t+1],tris[t+2]],e1=[tris[t+4],tris[t+5],tris[t+6]],e2=[tris[t+8],tris[t+9],tris[t+10]];
 if(![...base,...e1,...e2,...o,...d].every(Number.isFinite)||(!Number.isFinite(max)&&max!==Infinity)||(!Number.isFinite(min)&&min!==-Infinity)||!(max>min))return false;
 const a=base.map(dy),b=e1.map(dy),c=e2.map(dy),q=o.map(dy),dir=d.map(dy),x=diff(q,a),p=cross(dir,c),r=cross(x,b);
 let det=dot(b,p),u=dot(x,p),v=dot(dir,r),dist=dot(c,r);
 if(det[0]===0n)return false;
 if(det[0]<0n){det=neg(det);u=neg(u);v=neg(v);dist=neg(dist);}
 if(cmp(det,threshold)<0||u[0]<0n||v[0]<0n||cmp(plus(u,v),det)>0)return false;
 if(min!==-Infinity&&cmp(dist,times(dy(min),det))<=0)return false;
 if(max!==Infinity&&cmp(dist,times(dy(max),det))>=0)return false;
 return true;
}
export function nearRejectedCpuBary(u,v){
 return Number.isFinite(u)&&Number.isFinite(v)&&u>=-CPU_EDGE_TIE_TRIGGER&&u<=1+CPU_EDGE_TIE_TRIGGER&&v>=-CPU_EDGE_TIE_TRIGGER&&u+v<=1+CPU_EDGE_TIE_TRIGGER;
}
