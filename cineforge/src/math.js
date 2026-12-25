/** Column-major matrices, right-handed Y-up coordinates, radians. */
export const vec3Add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const vec3Sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const vec3Scale=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
export const vec3Dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const vec3Cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const vec3Length=a=>Math.hypot(...a);
export const vec3Normalize=a=>{ const n=vec3Length(a); return n>1e-12?vec3Scale(a,1/n):[0,0,0]; };
export const vec3Lerp=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
export const add=vec3Add, sub=vec3Sub, dot=vec3Dot, cross=vec3Cross, normalize=vec3Normalize, scale=vec3Scale, lerp=vec3Lerp;
export function mat4Identity(){return new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);}
export function mat4Multiply(a,b){
  const c=new Float32Array(16);
  for(let col=0;col<4;col++)for(let row=0;row<4;row++)for(let k=0;k<4;k++)c[col*4+row]+=a[k*4+row]*b[col*4+k];
  return c;
}
export function mat4TRS(position=[0,0,0],eulerRadians=[0,0,0],scale=[1,1,1]){
  const [x,y,z]=eulerRadians, [sx,sy,sz]=typeof scale==='number'?[scale,scale,scale]:scale;
  const cx=Math.cos(x),cy=Math.cos(y),cz=Math.cos(z),ax=Math.sin(x),ay=Math.sin(y),az=Math.sin(z);
  // Rz Ry Rx, scale applied before rotation.
  return new Float32Array([
    sx*cz*cy,sx*az*cy,-sx*ay,0,
    sy*(cz*ay*ax-az*cx),sy*(az*ay*ax+cz*cx),sy*cy*ax,0,
    sz*(cz*ay*cx+az*ax),sz*(az*ay*cx-cz*ax),sz*cy*cx,0,
    position[0],position[1],position[2],1
  ]);
}
export function mat4LookAt(eye,target,up=[0,1,0]){
  const z=vec3Normalize(vec3Sub(eye,target));
  if(!vec3Length(z))throw new Error('eye and target must differ');
  let x=vec3Normalize(vec3Cross(up,z));
  if(!vec3Length(x)) x=vec3Normalize(vec3Cross(Math.abs(z[2])<.9?[0,0,1]:[1,0,0],z));
  const y=vec3Cross(z,x);
  return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-vec3Dot(x,eye),-vec3Dot(y,eye),-vec3Dot(z,eye),1]);
}
export function mat4Perspective(fovRadians,aspect,near,far){
  if(!(fovRadians>0&&fovRadians<Math.PI&&aspect>0&&near>0&&far>near))throw new Error('invalid perspective');
  const f=1/Math.tan(fovRadians/2),nf=1/(near-far);
  return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)*nf,-1,0,0,2*far*near*nf,0]);
}
export function mat4Ortho(l,r,b,t,n,f){
  if(l===r||b===t||n===f)throw new Error('invalid orthographic bounds');
  return new Float32Array([2/(r-l),0,0,0,0,2/(t-b),0,0,0,0,-2/(f-n),0,-(r+l)/(r-l),-(t+b)/(t-b),-(f+n)/(f-n),1]);
}
export function mat4TransformPoint(m,v){const [x,y,z]=v; const w=m[3]*x+m[7]*y+m[11]*z+m[15]; return [(m[0]*x+m[4]*y+m[8]*z+m[12])/w,(m[1]*x+m[5]*y+m[9]*z+m[13])/w,(m[2]*x+m[6]*y+m[10]*z+m[14])/w];}
export const clamp=(v,l=0,h=1)=>Math.max(l,Math.min(h,v));
export const smoothstep=(a,b,v)=>{const x=clamp((v-a)/(b-a));return x*x*(3-2*x);};
