import {mesh,sweep} from './geometry.js';
/** A seeded, three-dimensional distant garden canopy for macro subjects.
 * Broad leaves are actual curved low-detail geometry; no texture, reference
 * image, screen-space blur or depth-of-field claim. Controlled contrast and
 * depth separate the foreground from distant foliage. */
const mulberry=seed=>()=>{let t=seed+=0x6D2B79F5;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
export function gardenLeafMesh(length,width,bend=0.25,twist=.12){
 if(![length,width,bend,twist].every(Number.isFinite)||length<=0||width<=0)throw RangeError('leaf dimensions');
 const p=[],i=[],nu=14,nv=10;
 // Narrow tips and asymmetric curvature. Both tips use one vertex rather
 // than collapsed quads. Centerline follows +Z; X is across blade.
 p.push(0,0,0);
 for(let j=1;j<nu;j++){let t=j/nu,s=Math.sin(Math.PI*t),w=width*.5*Math.pow(s,.76);for(let k=0;k<=nv;k++){let v=2*k/nv-1;p.push(w*v*(1+.07*Math.sin(5*t)),bend*Math.sin(Math.PI*t)+.16*w*(1-v*v)+twist*v*t,length*t);}}
 p.push(0,0,length);const end=p.length/3-1;
 for(let k=0;k<nv;k++)i.push(0,1+k,2+k);
 for(let j=1;j<nu-1;j++)for(let k=0;k<nv;k++){let a=1+(j-1)*(nv+1)+k,b=a+1,c=a+nv+1,d=c+1;i.push(a,c,b,b,c,d);}
 let last=1+(nu-2)*(nv+1);for(let k=0;k<nv;k++)i.push(last+k,end,last+k+1);
 return mesh(p,i);
}
export function createMacroGarden({seed=811,depth=7,count=26}={}){
 if(!Number.isInteger(count)||count<1||count>120)throw RangeError('count');const rng=mulberry(seed),objects=[];
 for(let j=0;j<count;j++){
  const layer=j%3, z=depth+layer*2.35+rng()*1.5,x=(rng()-.5)*(11+layer*3),y=-2.2+rng()*7.2;
  const l=1.6+rng()*3.8,w=.6+rng()*1.4;
  let tint=rng();let color=[.024+.043*tint,.045+.085*tint,.013+.032*tint];
  objects.push({id:`papilio-bg-leaf-${j+1}`,groupId:'papilio-distant-garden',category:'environment',part:'distant-leaf',mesh:gardenLeafMesh(l,w,.15+rng()*.45,(rng()-.5)*.8),material:{kind:'default',color,roughness:.92,metallic:0,grain:.05},position:[x,y,z],rotation:[-1.1+rng()*.65,(rng()-.5)*Math.PI*2,(rng()-.5)*1.5],scale:[1,1,1],castShadow:false});
 }
 // Distant upright stems are actual swept curves behind the focal subject.
 for(let j=0;j<5;j++){let x=-8+j*4,z=depth+6+rng()*2,h=7+rng()*3;objects.push({id:`papilio-bg-stem-${j+1}`,groupId:'papilio-distant-garden',category:'environment',part:'distant-stem',mesh:sweep([[x,-4,z],[x+.4,0,z+.1],[x-.2,h,z+.5]],.16+rng()*.15,8),material:{kind:'default',color:[.038,.052,.025],roughness:1,metallic:0,grain:.08},position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:false});}
 return objects;
}
/** Lower understory layer for an elevated macro lens. Real foliage surfaces
 * below/behind the perched subject; controlled matte colors and broad low
 * contrast forms, not synthetic blur. */
export function createMacroUnderstory({seed=213,count=18}={}){
 const rng=mulberry(seed),objects=[];
 for(let j=0;j<count;j++){
  let t=j/count,z=2.8+6.8*rng(),x=(rng()-.5)*12,y=-2.7-2.7*rng();
  let tint=.25+.75*rng();const l=2.6+3.0*rng(),w=1.6+2.1*rng();
  objects.push({id:`papilio-understory-leaf-${j+1}`,groupId:'papilio-understory',category:'environment',part:'understory-leaf',mesh:gardenLeafMesh(l,w,.28+.28*rng(),.13*(rng()-.5)),material:{kind:'default',color:[.025+.055*tint,.045+.106*tint,.012+.035*tint],roughness:.93,metallic:0,grain:.08},position:[x,y,z],rotation:[-.22+.44*rng(),(rng()-.5)*Math.PI*2,(rng()-.5)*.8],scale:[1,1,1],castShadow:false});
 }
 // Curved large ground sheet below all leaves; helps avoid an empty sky
 // behind a downward-looking macro camera. Procedural broad undulations.
 const p=[],i=[],n=12;for(let j=0;j<=n;j++)for(let k=0;k<=n;k++){let x=-14+28*k/n,z=-7+30*j/n; p.push(x,-6.2+.22*Math.sin(.53*x)*Math.cos(.27*z),z);}
 for(let j=0;j<n;j++)for(let k=0;k<n;k++){let a=j*(n+1)+k,b=a+1,c=a+n+1,d=c+1;i.push(a,c,b,b,c,d);}
 objects.push({id:'papilio-understory-ground',groupId:'papilio-understory',category:'environment',part:'understory-ground',mesh:mesh(p,i),material:{kind:'default',color:[.026,.041,.013],roughness:1,metallic:0,grain:.08},position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:false});
 return objects;
}
