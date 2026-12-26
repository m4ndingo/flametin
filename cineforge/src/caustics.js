/** Optional bounded procedural caustic approximation. This is a
 * moving focused-light pattern, not a path-traced specular caustic or
 * photon map. Region is used only by raster to mask underwater receivers;
 * R applies it only after an actual water transmission. */
export function causticUniforms(environment={},time=0){
 const c=environment.caustics;
 if(!c||c.enabled===false||environment.vacuum)return {params:[0,0,0,0],region:[0,0,1,1]};
 if(typeof c!=='object'||Array.isArray(c))throw Error('caustics expects an object');
 const number=(v,d,min,max)=>v==null?d:Number.isFinite(v)&&v>=min&&v<=max?v:(()=>{throw RangeError('caustic parameter out of range')})();
 const pair=(v,d,min,max)=>v==null?d:Array.isArray(v)&&v.length===2&&v.every(x=>Number.isFinite(x)&&x>=min&&x<=max)?v:(()=>{throw RangeError('caustics region must be finite x/z pair')})();
 const intensity=number(c.intensity,.7,0,1),scale=number(c.scale,6,.2,35),speed=number(c.speed,1.3,0,12),level=number(c.waterLevel,0,-1e4,1e4);
 const center=pair(c.center,[0,0],-1e4,1e4),radius=pair(c.radius,[2,2],.01,1000);
 return {params:[intensity,(Number.isFinite(time)?time:0)*speed,scale,level],region:[...center,...radius]};
}
const fract=x=>x-Math.floor(x);
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
const random=(x,z)=>[fract(Math.sin(x*127.1+z*311.7)*43758.5453),fract(Math.sin(x*269.5+z*183.3)*43758.5453)];
function line(qx,qz,phase){
 const ia=Math.floor(qx),ib=Math.floor(qz);let d1=1e9,d2=1e9;
 for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
  const r=random(ia+i,ib+j),sx=ia+i+.5+.38*Math.sin(6.283*r[0]+phase*.73),sz=ib+j+.5+.38*Math.sin(6.283*r[1]+phase*.61);
  const d=(sx-qx)**2+(sz-qz)**2;if(d<d1){d2=d1;d1=d}else if(d<d2)d2=d;
 }
 return 1-smooth(.027,.14,Math.sqrt(d2)-Math.sqrt(d1));
}
export function causticFocus(x,z,depth,{intensity=.7,phase=0,scale=6}={}){
 let a=x*scale,b=z*scale;
 const qa=a+.39*Math.sin(b*1.37+phase*.97)+.23*Math.sin(a*.79-phase*.71)+.11*Math.sin((a+b)*3.1+phase);
 const qb=b+.42*Math.sin(a*1.03-phase*.84)+.20*Math.sin(b*.75+phase*.63)+.12*Math.sin((a-b)*2.7-phase);
 const l1=line(qa,qb,phase),l2=line(.61*qa+.43*qb+.46,.61*qb-.43*qa-.62,phase*.83+1.36);
 const m=.32+.68*smooth(-.62,.76,Math.sin(.73*a+1.14*b+phase*.9)+.55*Math.cos(a*1.35-b*.63-phase*.5));
 const ridges=l1*m+.31*l2*(1-.45*m);
 return Math.max(.25,1+intensity*(ridges*2.35-.31)*Math.exp(-Math.max(0,depth)*.33));
}
