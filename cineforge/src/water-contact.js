/** Spherical solid / height-field water contact. Geometry only; independent of solver and renderer.
 * `sample(x,z)` returns the undisturbed free surface at the frame's time. World units in metres.
 * Contact angle measured through the liquid (degrees), default capillary length for freshwater 2.7mm.
 * This is a quasi-static, locally radial capillary approximation, not a multiphase fluid solver.
 */
const TAU=2*Math.PI;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u)};
function rootLast(f,R,scan=24){
 // Last inside->outside crossing; fast path for normal centred intersection.
 const endpoint=f(R); if(endpoint<=0)return R;
 let hi=R,fh=endpoint;
 for(let j=1;j<=scan;j++){
  const lo=R*(1-j/scan),fl=f(lo);
  if(fl<=0&&fh>=0){let a=lo,b=hi;for(let n=0;n<36;n++){const m=(a+b)*.5;if(f(m)<=0)a=m;else b=m;}return (a+b)*.5;}
  hi=lo;fh=fl;
 }
 return null;
}
function radialHeightOffset(A,r0,B,r,compensate){
 const u=(r-r0)/B;
 if(u>=1||!A)return 0;
 // Continue the contact tangent only just inside the excluded solid, for finite-difference normals.
 if(u<0){const t=Math.max(u,-.02);return A*(1-3*t)*smooth(-.2,-.035,u);}
 const q=(1-u)**3;
 const C=compensate?-A*(r0/4+B/20)/(r0/60+B/140):0;
 return q*(A+C*u*u);
}
export function createSphereWaterContact({center,radius,sample,time=0,contactAngle=72,capillaryLength=.0027,bandMultiplier=3,angularSamples=128,volumeCompensation=true,maxSlope=1.5}={}){
 if(!Array.isArray(center)&&!ArrayBuffer.isView(center))throw TypeError('sphere center required');
 if(center.length!==3||!Array.from(center).every(Number.isFinite)||!Number.isFinite(radius)||radius<=0||typeof sample!=='function')throw RangeError('sphere or surface');
 if(!Number.isFinite(contactAngle)||contactAngle<=0||contactAngle>=180||!Number.isFinite(capillaryLength)||capillaryLength<=0||!Number.isFinite(bandMultiplier)||bandMultiplier<=0||!Number.isInteger(angularSamples)||angularSamples<16||angularSamples>2048||!Number.isFinite(maxSlope)||maxSlope<=0)throw RangeError('contact geometry options');
 const [cx,cy,cz]=center,R=radius,B=bandMultiplier*capillaryLength;
 const angle=contactAngle*Math.PI/180,eps=Math.max(1e-6,Math.min(R,B)*.004);
 const rays=[];
 // A height graph cannot impose a finite static contact angle near a grazing tangency.
 // Ease its amplitude in as a finite solid cross-section enters the surface.
 const centralClearance=R-Math.abs(sample(cx,cz)-cy);
 const topologyFade=smooth(0,Math.min(.2*R,Math.max(B*.8,.04*R)),centralClearance);
 for(let j=0;j<angularSamples;j++){
  const theta=j*TAU/angularSamples,ux=Math.cos(theta),uz=Math.sin(theta);
  const H=r=>sample(cx+ux*r,cz+uz*r);
  const f=(r,A=0)=>r*r+(H(r)+A-cy)**2-R*R;
  const initial=rootLast(f,R);
  if(initial===null||initial<1e-8*R){rays.push({radius:0,rise:0,active:false});continue;}
  let r0=initial,A=0;
  for(let k=0;k<8;k++){
   const d=clamp((H(r0)+A-cy)/R,-1,1),beta=Math.asin(d);
   const phi=clamp(Math.PI/2-angle-beta,-Math.atan(maxSlope),Math.atan(maxSlope));
   const targetSlope=-Math.tan(phi);
   const baseSlope=(H(r0+eps)-H(Math.max(0,r0-eps)))/(r0+eps-Math.max(0,r0-eps));
   const fade=smooth(0,Math.min(.22*R,Math.max(B*.8,.065*R)),initial);
   const wanted=clamp((baseSlope-targetSlope)*B/3,-1.5*capillaryLength,1.5*capillaryLength)*fade*topologyFade;
   const trial=(A+wanted)*.5;
   const rr=rootLast(r=>f(r,trial),R);
   // At a tangency near emergence, a prescribed contact angle cannot be imposed on a height graph.
   if(rr===null){A*=.45;const fallback=rootLast(r=>f(r,A),R);r0=fallback??initial;}else{A=trial;r0=rr;}
  }
  // Steep incoming waves may fold the displaced height graph back through the solid.
  // Ease the static offset, rather than invent a second interface crossing outside the contact line.
  for(let n=0;n<6;n++){
   let crosses=false;
   for(let j=1;j<=16;j++){const r=r0+B*j/16;if(f(r,radialHeightOffset(A,r0,B,r,volumeCompensation))< -R*R*1e-8){crosses=true;break;}}
   if(!crosses)break;
   A*=.5;r0=rootLast(r=>f(r,A),R)??initial;
  }
  rays.push({radius:r0,rise:A,active:true});
 }
 const lookup=(theta)=>{
  let q=(theta%TAU+TAU)%TAU/TAU*angularSamples;
  const n=Math.floor(q),u=q-n,a=rays[n%angularSamples],b=rays[(n+1)%angularSamples];
  // Piecewise Hermite interpolation in angle, including cyclic seam. Clamp interpolation at topology changes.
  const p=rays[(n+angularSamples-1)%angularSamples],c=rays[(n+2)%angularSamples];
  const interpolate=key=>{
   const a0=a[key],b0=b[key];
   if(u===0)return a0;
   const m0=(b[key]-p[key])*.5,m1=(c[key]-a[key])*.5;
   const v=(2*u**3-3*u*u+1)*a0+(u**3-2*u*u+u)*m0+(-2*u**3+3*u*u)*b0+(u**3-u*u)*m1;
   // Limiting only across contact topology transitions; smooth elsewhere.
   return a.active&&b.active&&p.active&&c.active?v:clamp(v,Math.min(a0,b0),Math.max(a0,b0));
  };
  const r=Math.max(0,interpolate('radius'));
  return {radius:r,rise:interpolate('rise'),active:r>1e-8*R};
 };
 const displacement=(x,z)=>{const dx=x-cx,dz=z-cz,r=Math.hypot(dx,dz),c=lookup(Math.atan2(dz,dx));return c.active&&r>1e-10?radialHeightOffset(c.rise,c.radius,B,r,volumeCompensation):0;};
 const height=(x,z)=>sample(x,z)+displacement(x,z);
 const contactAt=theta=>{const c=lookup(theta),x=cx+Math.cos(theta)*c.radius,z=cz+Math.sin(theta)*c.radius,y=sample(x,z)+c.rise;return {...c,x,y,z};};
 const normalAt=(x,z,delta=eps)=>{const dx=(height(x+delta,z)-height(x-delta,z))/(2*delta),dz=(height(x,z+delta)-height(x,z-delta))/(2*delta),m=Math.hypot(dx,1,dz);return [-dx/m,1/m,-dz/m];};
 const isInside=(x,z)=>Math.hypot(x-cx,z-cz)<lookup(Math.atan2(z-cz,x-cx)).radius;
 return {center:[cx,cy,cz],radius:R,time,band:B,angularSamples,hasContact:rays.some(c=>c.active),contactAt,height,displacement,normalAt,isInside};
}
/** Find maximum water radius along a ray in a star-shaped pool. Holds exact shoreline for offset solid. */
export function radialWaterBoundary(center,contains,maxRadius){
 if(typeof contains!=='function'||!Number.isFinite(maxRadius)||maxRadius<=0)throw RangeError('radial boundary');
 return theta=>{
  const u=Math.cos(theta),v=Math.sin(theta),at=r=>contains(center[0]+u*r,center[2]+v*r);
  if(!at(0)||at(maxRadius))throw RangeError('pool is not contained in ray bracket or centre outside');
  let lo=0,hi=maxRadius;for(let j=0;j<36;j++){const m=(lo+hi)*.5;if(at(m))lo=m;else hi=m;}return lo;
 };
}
/** Generate an annular water mesh with the solid excluded from the visible surface.
 * `outerRadius(theta)` is measured from the sphere's XZ centre; use radialWaterBoundary for offset pools.
 * Output is the engine's `{positions:Float32Array,normals:Float32Array,indices:Uint32Array}` mesh.
 * Contact vertices use the same radial discretization as the contact table by default, so y and r agree.
 * `innerOverlap` defaults to zero. A tiny positive overlap can eliminate an optical gap with a coarse sphere mesh;
 * it must be smaller than the solid mesh's faceting error. No opaque collar geometry is generated.
 */
export function buildSphereContactWaterMesh(contact,{outerRadius,thetaSegments=contact.angularSamples,radialSegments=40,contactSegments=8,innerOverlap=0,coarseExponent=1}={}){
 if(typeof outerRadius!=='function')throw TypeError('outerRadius(theta) required');
 if(!Number.isInteger(thetaSegments)||thetaSegments<16||thetaSegments>2048||!Number.isInteger(radialSegments)||radialSegments<2||radialSegments>1024||!Number.isInteger(contactSegments)||contactSegments<0||contactSegments>64||innerOverlap<0||!Number.isFinite(innerOverlap)||!Number.isFinite(coarseExponent)||coarseExponent<=0)throw RangeError('contact mesh subdivisions');
 const [cx,,cz]=contact.center,n=thetaSegments,p=[],normals=[],indices=[],rows=[];
 const near=contact.hasContact?contactSegments:0;
 let sharedPole=-1;
 function vertex(x,z){const i=p.length/3;p.push(x,contact.height(x,z),z);normals.push(...contact.normalAt(x,z));return i;}
 const rings=Array.from({length:n},(_,k)=>{
  const theta=k*TAU/n,hit=contact.contactAt(theta),out=outerRadius(theta),r0=Math.max(0,hit.radius-(hit.active?innerOverlap:0));
  if(!Number.isFinite(out)||out<=r0)throw RangeError('water boundary must enclose solid contact');
  return {theta,hit,out,r0,nearEnd:near?Math.min(out,r0+contact.band):r0};
 });
 for(let j=0;j<=near+radialSegments;j++){
  const row=[];rows.push(row);
  for(const a of rings){
   const r=j<near?a.r0+(a.nearEnd-a.r0)*j/near:a.nearEnd+(a.out-a.nearEnd)*((j-near)/radialSegments)**coarseExponent;
   if(j===0&&r<1e-9){if(sharedPole<0)sharedPole=vertex(cx,cz);row.push(sharedPole);}
   else row.push(vertex(cx+Math.cos(a.theta)*r,cz+Math.sin(a.theta)*r));
  }
 }
 for(let j=0;j<rows.length-1;j++)for(let k=0;k<n;k++){
  const a=rows[j][k],b=rows[j][(k+1)%n],c=rows[j+1][k],d=rows[j+1][(k+1)%n];
  if(a!==b&&b!==d&&a!==d)indices.push(a,b,d);
  if(a!==d&&d!==c&&a!==c)indices.push(a,d,c);
 }
 return {positions:new Float32Array(p),normals:new Float32Array(normals),indices:new Uint32Array(indices)};
}
