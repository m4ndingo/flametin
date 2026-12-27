// Clear single-scattering spherical atmosphere experiment, independent ABI.
// All authored lengths are meters; coefficients RGB linear per meter.
// This 96-byte uniform is world-unit converted; never repurpose Params.
export const ATMOSPHERE_UNIFORM_BYTES=96;
export const earthAtmosphere=Object.freeze({
 enabled:true,center:Object.freeze([0,-6371,0]),metersPerUnit:1000,groundRadiusMeters:6371000,topRadiusMeters:6471000,
 rayleigh:Object.freeze({scaleHeightMeters:8000,scattering:Object.freeze([5.802e-6,13.558e-6,33.1e-6])}),
 mie:Object.freeze({scaleHeightMeters:1200,scattering:Object.freeze([3.996e-6,3.996e-6,3.996e-6]),extinction:Object.freeze([4.44e-6,4.44e-6,4.44e-6]),g:.8}),
 viewSteps:48,sunSteps:24
});
const err=x=>{throw Error('Physical atmosphere: '+x)};
const number=(x,lo,hi,name)=>{if(!Number.isFinite(x)||x<lo||x>hi)err(name+' out of range');return x};
const triplet=(a,lo,hi,name)=>{if(!Array.isArray(a)||a.length!==3)err(name+' must be RGB/XYZ triplet');return a.map(x=>number(x,lo,hi,name))};
export function packAtmosphere(frame){
 const a=frame?.environment?.atmosphere;
 if(a===undefined||a===null)return null;
 if(typeof a!=='object'||Array.isArray(a)||typeof a.enabled!=='boolean')err('explicit enabled boolean required');
 if(!a.enabled)return null;
 const s=number(a.metersPerUnit,1,1e6,'metersPerUnit');
 const r=number(a.groundRadiusMeters/s,64,20000,'groundRadiusWorld');
 const t=number(a.topRadiusMeters/s,r+.01,Math.min(r*1.2,24000),'topRadiusWorld');
 const c=triplet(a.center,-50000,50000,'center');
 const rh=number(a.rayleigh?.scaleHeightMeters/s,.001,t-r,'Rayleigh scale height');
 const mh=number(a.mie?.scaleHeightMeters/s,.001,t-r,'Mie scale height');
 const g=number(a.mie?.g,-.95,.95,'Mie anisotropy');
 const ray=triplet(a.rayleigh?.scattering,0,10/s,'Rayleigh scattering').map(x=>x*s);
 const ms=triplet(a.mie?.scattering,0,10/s,'Mie scattering').map(x=>x*s);
 const me=triplet(a.mie?.extinction,0,10/s,'Mie extinction').map(x=>x*s);
 if(ms.some((x,i)=>x>me[i]))err('Mie extinction must be >= scattering');
 const v=number(a.viewSteps,4,64,'viewSteps'),u=number(a.sunSteps,4,32,'sunSteps');
 if(!Number.isInteger(v)||!Number.isInteger(u))err('step counts must be integers');
 const packed=new Float32Array([...c,r,t,rh,mh,g,...ray,v,...ms,u,...me,0,s,0,0,0]);
 if(!packed.every(Number.isFinite)||packed[4]<=packed[3])err('float32 limits');
 return packed;
}
const forbidden=new Set(['water','water-surface-parity','water-clear-pool','water-clear-droplet','planetary-surface','orbital-clouds','atmosphere-shell','leaf','foliage','leaf-surface-parity','leaf-reflect-parity','leaf-thin-parity',12,13,39,40,41,42,43]);
export function atmosphereFrameEnabled(frame){
 const p=packAtmosphere(frame);if(!p)return false;
 const e=frame.environment,c=frame.camera??{},sun=frame.sun??{};
 if((e.fogDensity??0)!==0||e.volumetricFog?.enabled!==false&&e.volumetricFog||e.vacuum||e.clouds?.enabled!==false&&e.clouds||e.volumetricClouds?.enabled!==false&&e.volumetricClouds||
    (e.caustics?.enabled!==false&&(e.caustics?.intensity??0)>0)||(frame.lights?.length??0)>0||(frame.areaLights?.length??0)>0||
    c.guidedEntrancePort||c.guidedEntrancePortCertificate||(c.medium&&c.medium!=='air')||(c.aperture??0)>0||c.shutter||
    sun.angularRadius!==0)err('requires dry, directional sun with explicit angularRadius:0; no legacy fog/cloud/vacuum or other experimental media/lights/camera');
 const eye=triplet(c.eye,-80000,80000,'camera.eye');
 if(Math.hypot(...eye.map((x,i)=>x-p[i]))<p[3]-Math.max(6/p[20],p[3]*1e-6))err('camera inside solid planet');
 for(const o of frame.objects??[]){
  if(!o||o.visible===false||!o.mesh)continue;const m=o.material??{};
  if(forbidden.has(m.kind??m.materialName)||m.planarReflection||(m.opacity??1)<.999||
   (m.clearcoat??0)>0||(m.transmission??0)>0||(m.subsurface??0)>0||(m.edgeWearStrength??0)>0||(m.energySubstrate!==undefined&&m.energySubstrate!=='legacy'))
    err('requires dry opaque legacy materials without artistic planet haze');
 }
 return true;
}
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),sub=(a,b)=>a.map((x,i)=>x-b[i]),add=(a,b,t)=>a.map((x,i)=>x+t*b[i]);
export function sphereInterval(p,o,d,r){
 const rel=sub(o,Array.from(p.slice(0,3))),b=dot(rel,d),q=add(rel,d,-b),disc=r*r-dot(q,q);
 if(disc<0)return null;const t=Math.sqrt(Math.max(0,disc));return [-b-t,-b+t];
}
export function atmosphereGroundDistance(p,o,d){
 const rel=sub(o,Array.from(p.slice(0,3))),h=Math.hypot(...rel)-p[3],b=dot(rel,d);
 if(h< -Math.max(6/p[20],p[3]*1e-6))return 0;
 if(h<=0&&b<0)return 0;
 const roots=sphereInterval(p,o,d,p[3]);
 if(!roots||roots[1]<=0||roots[0]<=0)return Infinity;
 return roots[0];
}
function interval(p,o,d,dist){
 const outer=sphereInterval(p,o,d,p[4]);if(!outer)return null;
 const a=Math.max(0,outer[0]),b=Math.min(dist,outer[1],atmosphereGroundDistance(p,o,d));return b>a?[a,b]:null;
}
function cells(p,o,d,a,b,n,cb){
 const rel=sub(o,Array.from(p.slice(0,3))),c=Math.max(a,Math.min(b,-dot(rel,d)));
 const left=c-a>1e-6,right=b-c>1e-6,nl=left?(right?Math.ceil(n/2):n):0,nr=right?n-nl:0;
 for(let i=0;i<nl;i++){const u=1-i/nl,v=1-(i+1)/nl,x=c-(c-a)*u*u,y=c-(c-a)*v*v;cb((x+y)*.5,y-x);}
 for(let i=0;i<nr;i++){const u=i/nr,v=(i+1)/nr,x=c+(b-c)*u*u,y=c+(b-c)*v*v;cb((x+y)*.5,y-x);}
}
function density(p,x){const h=Math.max(0,Math.hypot(...sub(x,Array.from(p.slice(0,3))))-p[3]);return [Math.exp(-h/p[5]),Math.exp(-h/p[6])];}
export function atmosphereSunTransmittance(p,o,l,n=p[15]){
 if(atmosphereGroundDistance(p,o,l)<Infinity)return [0,0,0];
 const range=interval(p,o,l,Infinity);if(!range)return [1,1,1];let tr=0,tm=0;
 cells(p,o,l,...range,n,(t,ds)=>{const rho=density(p,add(o,l,t));tr+=rho[0]*ds;tm+=rho[1]*ds;});
 return [0,1,2].map(i=>Math.exp(-p[8+i]*tr-p[16+i]*tm));
}
export function atmosphereSegment(p,o,d,dist,sunDir,sunRadiance,n=p[11],m=p[15]){
 const range=interval(p,o,d,dist),T=[1,1,1],L=[0,0,0],ground=atmosphereGroundDistance(p,o,d)<dist;
 if(!range)return {T,L,ground};
 const mu=Math.max(-1,Math.min(1,dot(d,sunDir))),g=p[7],pr=3*(1+mu*mu)/(16*Math.PI),pm=(1-g*g)/(4*Math.PI*Math.pow(1+g*g-2*g*mu,1.5));
 cells(p,o,d,...range,n,(t,ds)=>{const q=add(o,d,t),rho=density(p,q),ts=atmosphereSunTransmittance(p,q,sunDir,m);
  for(let i=0;i<3;i++){const ext=p[8+i]*rho[0]+p[16+i]*rho[1],sc=p[8+i]*rho[0]*pr+p[12+i]*rho[1]*pm;
   const tc=Math.exp(-ext*ds),integral=ext>1e-10?-Math.expm1(-ext*ds)/ext:ds;
   L[i]+=T[i]*sc*sunRadiance[i]*ts[i]*integral;T[i]*=tc;}
 });
 return {T,L,ground};
}
