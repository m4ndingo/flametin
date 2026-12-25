/** Procedural hero leaf for a macro shot. Graph skin, tapered anatomical ribs,
 * and physically seated closed dew caps. All geometry is derived by functions;
 * no image, external mesh or per-instance random material lookup. The water
 * BSDF is the existing engine's approximate IOR/absorption model (raster has
 * no refraction; no caustics claim). A flat interior support patch around all six feet
 * anchors the explicitly authored arthropod pose without a floating contact. */
import {mesh,noise2} from './geometry.js';
const X0=-4.5,X1=4.2,L=X1-X0,Y=-.65;
const contacts=Object.freeze([[-.40,-.64],[-.55,.04],[-.50,.64],[.40,-.64],[.55,.04],[.50,.64]].map(Object.freeze));
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const mix=(a,b,t)=>a+(b-a)*t;
const sm=(x,a,b)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
const revs=new Set(['baseline','refined']);
const MAT=Object.freeze({
  blade:Object.freeze({kind:'default',color:[.13,.285,.085],roughness:.245,metallic:0,grain:.72}),
  midrib:Object.freeze({kind:'default',color:[.39,.49,.135],roughness:.31,metallic:0,grain:.38}),
  secondary:Object.freeze({kind:'default',color:[.228,.36,.105],roughness:.31,metallic:0,grain:.52}),
  tertiary:Object.freeze({kind:'default',color:[.165,.305,.092],roughness:.33,metallic:0,grain:.42}),
  petiole:Object.freeze({kind:'default',color:[.30,.42,.11],roughness:.39,metallic:0,grain:.38}),
  dew:Object.freeze({kind:'water-surface-parity',color:[.89,.95,.90],roughness:.035,metallic:0,grain:0})
});
function validate(revision,seed){if(!revs.has(revision)||!Number.isInteger(seed)||!Number.isSafeInteger(seed))throw RangeError('leaf revision/seed');}
function central(u){const x=X0+L*u;return -1.02-.46*x+.075*Math.sin(2.1*Math.PI*u)*Math.sin(Math.PI*u);}
function width(u,side,revision,seed){
  if(u<=0||u>=1)return 0;
  const envelope=Math.pow(Math.sin(Math.PI*u),.69)*(1.02-.14*u);
  const edge=revision==='refined'?1+.038*Math.sin(36*u+seed*.37+side*.8)+.018*Math.sin(71*u-side*1.6)+.025*Math.sin(11*u+side*2):1;
  return (side>0?2.45:1.75)*envelope*edge;
}
function chart(u,s,revision,seed){return [X0+u*L,central(u)+s*width(u,s>=0?1:-1,revision,seed)];}
function uv(x,z,revision,seed){const u=(x-X0)/L;if(u<0||u>1)return null;const c=central(u),w=width(u,z>=c?1:-1,revision,seed);if(w<1e-10)return Math.abs(z-c)<1e-7?[u,0]:null;const s=(z-c)/w;return Math.abs(s)>1+1e-9?null:[u,clamp(s,-1,1)];}
function authoredHeight(x,z,revision,seed){
  const us=uv(x,z,revision,seed);if(!us)return null;const [u,s]=us;
  // Foot-contact pads are a deliberately flat interior area; the closest
  // non-flat grid vertices remain outside all toe footprints. All larger
  // arching and folds lie outside this authored support zone.
  const support=1-(1-sm(Math.abs(x),1.12,1.66))*(1-sm(Math.abs(z),1.05,1.65));
  const fine=revision==='refined'? .008*(noise2(x*13.2,z*12.7,seed)-.5)+.0045*(noise2(x*23.4,z*20.8,seed+7)-.5):0;
  const ripple=revision==='refined'?(.036*Math.sin(49*u+2.5*s+seed*.33)+.025*Math.sin(26*u-3*s)+.013*Math.sin(88*u+6*s))*Math.pow(Math.abs(s),.7):0;
  const fold=revision==='refined'? -.19*s*s+.07*Math.sin(8*u-1.6*s)*s*s : -.11*s*s;
  const arch=.23*(x/4.5)+.07*Math.sin(Math.PI*u)-.08*Math.sin(3*Math.PI*u);
  return Y+support*(arch+fold+ripple+fine);
}
/** Analytic height; exact Y=-.65 at the six central foot contacts. For all
 * locations use createPapilioLeaf().height, which interpolates actual mesh. */
export const papilioLeafHeight=(x,z)=>authoredHeight(x,z,'refined',5293);
function blade(revision,seed){
 const nu=revision==='refined'?104:48,nv=revision==='refined'?56:28;
 const positions=[],indices=[],top=[],bottom=[];
 const add=(p)=>{const i=positions.length/3;positions.push(...p);return i;};
 for(let i=0;i<=nu;i++){
   const u=i/nu,A=[],B=[]; top.push(A);bottom.push(B);
   for(let j=0;j<=nv;j++){
     const s=2*j/nv-1;
     // Exact tips are shared, eliminating collapsed polar triangles.
     if((i===0||i===nu)&&j){A.push(A[0]);B.push(B[0]);continue;}
     const [x,z]=chart(u,s,revision,seed), y=authoredHeight(x,z,revision,seed)??Y;
     const a=add([x,y,z]);A.push(a);
     const thick=.026*Math.pow(Math.sin(Math.PI*u),.46)*(1-Math.pow(Math.abs(s),2.6));
     B.push(add([x,y-thick,z])); // duplicated coincident rim keeps upper/lower shading normals separate
   }
 }
 const tri=(a,b,c)=>{if(a!==b&&b!==c&&a!==c)indices.push(a,b,c);};
 for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
 const a=top[i][j],b=top[i+1][j],c=top[i+1][j+1],d=top[i][j+1];tri(a,c,b);tri(a,d,c);
 const A=bottom[i][j],B=bottom[i+1][j],C=bottom[i+1][j+1],D=bottom[i][j+1];tri(A,B,C);tri(A,C,D);
 }
 const m=mesh(positions,indices);
 // Mesh interpolation at world x,z. At a fixed x the two triangles within
 // each cell form two linear z-intervals split by their diagonal. The output
 // equals the rendered facets, not an unrelated analytic height map.
 const point=id=>m.positions.subarray(id*3,id*3+3);
 const height=(x,z)=>{
   if(!Number.isFinite(x)||!Number.isFinite(z)||x<X0-1e-6||x>X1+1e-6)return null;
   const k=clamp((x-X0)/L)*nu, i=Math.min(nu-1,Math.floor(k)), t=clamp(k-i);
   const interp=(v,w)=>[mix(v[2],w[2],t),mix(v[1],w[1],t)];
   for(let j=0;j<nv;j++){
     const a=point(top[i][j]),b=point(top[i+1][j]),c=point(top[i+1][j+1]),d=point(top[i][j+1]);
     const lo=interp(a,b),mid=interp(a,c),hi=interp(d,c);
     if(z<lo[0]-1e-6||z>hi[0]+1e-6)continue;
     const pair=z<=mid[0]?[lo,mid]:[mid,hi];
     const dz=pair[1][0]-pair[0][0];
     return dz<1e-9?pair[0][1]:mix(pair[0][1],pair[1][1],clamp((z-pair[0][0])/dz));
   }
   return null;
 };
 return {mesh:m,height,nu,nv};
}
function o(id,part,m,material){return {id:'papilio-leaf-'+id,groupId:'papilio-leaf',category:part.startsWith('dew')?'dew':'vegetation',part,mesh:m,material,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true};}
const batch=()=>({p:[],i:[]});
// Add a real rounded ridge, following and embedded in the triangulated skin.
// A narrow strip avoids decorative floating pipes; the endpoints taper down
// below the local leaf. Input path is an ordered array of surface [x,z].
function ridge(b,path,height,halfWidth,rise,{widthEnd=.1,nv=8}={}){
 const N=path.length,local=[],triangles=[]; if(N<2)return;
 for(let i=0;i<N;i++){
   const t=i/(N-1),[x,z]=path[i],a=path[Math.max(0,i-1)],c=path[Math.min(N-1,i+1)];
   const len=Math.hypot(c[0]-a[0],c[1]-a[1]);if(len<1e-9)throw Error('degenerate vein path');
   const nx=-(c[1]-a[1])/len,nz=(c[0]-a[0])/len;
   const w=halfWidth*mix(1,widthEnd,Math.pow(t,.85))*mix(.8,1,sm(t,0,.1));
   const h=rise*mix(1,.08,t)*mix(.40,1,sm(t,0,.1));
   for(let j=0;j<=nv;j++){
     const v=2*j/nv-1, px=x+nx*w*v,pz=z+nz*w*v;
     const py=height(px,pz);if(py===null)throw Error('vein ridge extends outside blade');
     const footGate=Math.min(...contacts.map(([fx,fz])=>sm(Math.hypot(px-fx,pz-fz),.073,.115)));
     // A shallow crescent rises from just beneath the leaf; physical contact
     // and visually continuous shadow-free join at both edges.
     local.push([px,py+.0028+footGate*h*Math.pow(Math.max(0,1-v*v),1.3),pz]);
   }
 }
 for(let i=0;i<N-1;i++)for(let j=0;j<nv;j++){
 const a=i*(nv+1)+j,b0=a+nv+1,c=b0+1,d=a+1;triangles.push([a,c,b0],[a,d,c]);
 }
 // Intersecting upper strip facets caused dashed alias on the old version.
 // Lift upper vertices conservatively above the actual triangulated support,
 // then insert vertical side webs down into the leaf, not a floating overlay.
 const bary=[[1/3,1/3,1/3],[.5,.5,0],[.5,0,.5],[0,.5,.5],[.6,.2,.2],[.2,.6,.2],[.2,.2,.6]];
 const guard=ids=>ids.some(k=>contacts.some(([x,z])=>Math.hypot(local[k][0]-x,local[k][2]-z)<.092));
 const keep=triangles.filter(ids=>!guard(ids));
 for(let pass=0;pass<2;pass++)for(const ids of keep){
   let lift=0;
   for(const w of bary){let q=[0,0,0];for(let j=0;j<3;j++)for(let c=0;c<3;c++)q[c]+=local[ids[j]][c]*w[j];const y=height(q[0],q[2]);if(y!==null)lift=Math.max(lift,y+.0011-q[1]);}
   if(lift>0)for(const id of ids)local[id][1]+=lift;
 }
 const indexMap=new Map(),addTop=k=>{if(indexMap.has(k))return indexMap.get(k);const id=b.p.length/3;b.p.push(...local[k]);indexMap.set(k,id);return id;};
 for(const ids of keep)b.i.push(...ids.map(addTop));
 // The narrow edge walls (and ends) join the raised surface to the blade.
 // Separate indices preserve the smooth curved top profile from the walls.
 const addWall=(u,v)=>{if(guard([u,v]))return;const a=local[u],c=local[v],i=b.p.length/3,ay=height(a[0],a[2]),cy=height(c[0],c[2]);
   b.p.push(...a,a[0],ay-.003,a[2],c[0],cy-.003,c[2],...c);b.i.push(i,i+2,i+1,i,i+3,i+2);
 };
 for(let i=0;i<N-1;i++){addWall(i*(nv+1),(i+1)*(nv+1));addWall((i+1)*(nv+1)+nv,i*(nv+1)+nv);}
 for(let j=0;j<nv;j++){addWall(j+1,j);addWall((N-1)*(nv+1)+j,(N-1)*(nv+1)+j+1);}

}
function toMesh(b){return mesh(b.p,b.i);}
function veinObjects({height},revision,seed){
 const result=[],main=batch(),sec=batch(),ter=batch();
 const mainPath=Array.from({length:110},(_,i)=>chart(mix(.014,.984,i/109),0,revision,seed));
 ridge(main,mainPath,height,.069,.030,{widthEnd:.08,nv:10});
 result.push(o('midrib','midrib',toMesh(main),MAT.midrib));
 const count=revision==='refined'?10:6;
 let secondaryCount=0,tertiaryCount=0;
 for(let i=0;i<count;i++)for(const side of [-1,1]){
   const u0=.105+i*(.69/(count-1))+(side===1?.013:-.004)*Math.sin(i*1.38+seed);
   const advance=Math.min(.13-.032*u0,.965-u0),reach=.89+.045*Math.sin(i*1.21+side),bend=.045*Math.sin(i*1.37+side*2);
   const curve=t=>[u0+advance*(t*.52+.48*t*t)+bend*Math.sin(Math.PI*t)*.4,side*(reach*t+.045*Math.sin(Math.PI*t))];
   const path=Array.from({length:42},(_,k)=>chart(...curve(k/41),revision,seed));
   const radius=(.017+.010*Math.sin(Math.PI*u0))*(.9+.08*Math.sin(i*1.7));
   ridge(sec,path,height,radius,.011,{widthEnd:.10,nv:6});secondaryCount++;
   if(revision==='refined')for(let k=0;k<2;k++){
     const t=.34+.29*k, [u,s]=curve(t);for(const d of [-1,1]){
       const du=(.040+.012*Math.sin(2.73*i+k))*d,ds=(.104-.012*k)*side;
       const branch=Array.from({length:13},(_,j)=>{const q=j/12;return chart(clamp(u+du*(q*.75+.25*q*q),.035,.967),clamp(s+ds*q,-.93,.93),revision,seed);});
       ridge(ter,branch,height,.006,.0032,{widthEnd:.14,nv:4});tertiaryCount++;
     }
   }
 }
 result.push(o('secondary','secondary-veins',toMesh(sec),MAT.secondary));
 if(ter.i.length)result.push(o('tertiary','tertiary-branchlets',toMesh(ter),MAT.tertiary));
 return {objects:result,secondaryCount,tertiaryCount};
}
// Closed spherical-segment drop, with actual curved leaf under every ring
// location and a narrow contact footprint, not a generic floating sphere.
function dewCap(height,x,z,radius,aspect,segments){
 const p=[],idx=[],rows=[];const add=(x,y,z)=>{let i=p.length/3;p.push(x,y,z);return i;};
 const rings=Math.max(9,Math.ceil(segments/2)),thetaEnd=1.57+.115;
 for(let j=0;j<=rings;j++){
   const theta=thetaEnd*j/rings,R=radius*Math.sin(theta);const ids=[];rows.push(ids);
   const lift=radius*aspect*(Math.cos(theta)-Math.cos(thetaEnd));
   for(let k=0;k<segments;k++){
     if(j===0&&k){ids.push(ids[0]);continue;}
     const a=2*Math.PI*k/segments,px=x+R*Math.cos(a),pz=z-R*Math.sin(a),hy=height(px,pz);if(hy===null)throw Error('dew outside leaf');
     ids.push(add(px,hy+lift+(j===rings?-.0012:0),pz));
   }
 }
 for(let j=0;j<rings;j++)for(let k=0;k<segments;k++){
   const q=(k+1)%segments,a=rows[j][k],b=rows[j][q],c=rows[j+1][k],d=rows[j+1][q];
   // Angle increases clockwise in XZ; top pole fan winding positive Y.
   if(c!==d)idx.push(a,c,d);if(a!==b)idx.push(a,d,b);
 }
 // Correct the first-ring fan degeneracy: pole has shared index.
 const good=[];for(let i=0;i<idx.length;i+=3)if(idx[i]!==idx[i+1]&&idx[i+1]!==idx[i+2]&&idx[i]!==idx[i+2])good.push(idx[i],idx[i+1],idx[i+2]);
 const bottomRim=rows[rings].map(i=>add(p[i*3],p[i*3+1],p[i*3+2])); // same watertight positions, separate cap normals
 const center=add(x,height(x,z)-.0012,z);
 for(let k=0;k<segments;k++)good.push(center,bottomRim[(k+1)%segments],bottomRim[k]);
 return mesh(p,good);
}
// A dew bead may naturally straddle a fine lateral rib. Use actual triangle
// support there as well as the blade, rather than burying the water rim in
// an unrelated analytic plane. A tiny local list keeps this bounded.
function localDewHeight(bladeHeight,veins,cx,cz,radius){
  const nearby=[];
  for(const o of veins){const m=o.mesh;
    for(let i=0;i<m.indices.length;i+=3){
      const a=m.positions.subarray(m.indices[i]*3,m.indices[i]*3+3),b=m.positions.subarray(m.indices[i+1]*3,m.indices[i+1]*3+3),c=m.positions.subarray(m.indices[i+2]*3,m.indices[i+2]*3+3);
      if(Math.max(a[0],b[0],c[0])<cx-radius||Math.min(a[0],b[0],c[0])>cx+radius||Math.max(a[2],b[2],c[2])<cz-radius||Math.min(a[2],b[2],c[2])>cz+radius)continue;
      const ux=b[0]-a[0],uz=b[2]-a[2],vx=c[0]-a[0],vz=c[2]-a[2],den=ux*vz-uz*vx;
      if(Math.abs(den)>1e-12)nearby.push({a,b,c,ux,uz,vx,vz,den});
    }
  }
  return (x,z)=>{let y=bladeHeight(x,z);if(y===null)return null;
    for(const {a,b,c,ux,uz,vx,vz,den} of nearby){const qx=x-a[0],qz=z-a[2],u=(qx*vz-qz*vx)/den,v=(ux*qz-uz*qx)/den;if(u< -1e-7||v< -1e-7||u+v>1+1e-7)continue;y=Math.max(y,a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]));}
    return y;
  };
}
const DEW=Object.freeze([ // chart u, side, radius, aspect; deliberately away from foot tips or the raised main vein
 [.185,-.79,.090,.73],[.285,-.39,.092,.66],[.367,-.37,.132,.66],[.482,-.67,.053,.71],
 [.61,-.43,.123,.72],[.735,-.26,.105,.76],[.846,.26,.081,.72],[.674,.55,.062,.76],
 [.221,.64,.039,.65],[.317,-.73,.038,.62],[.413,-.69,.035,.79],[.573,-.84,.037,.66],
 [.628,-.73,.030,.67],[.785,-.62,.043,.66],[.801,.57,.038,.68],[.904,.29,.039,.78]
]);
/** Parameters are exposed as ordinary JS; returned mesh references are stable
 * per revision/seed and the object array is ready for CineForge Frame.objects. */
export function createPapilioLeaf({revision='refined',seed=5293}={}){
 validate(revision,seed);const key=revision+':'+seed;if(cache.has(key))return cache.get(key);
 const B=blade(revision,seed),V=veinObjects(B,revision,seed);
 const objects=[o('blade','leaf-blade',B.mesh,MAT.blade),...V.objects],drops=[];
 for(let i=0;i<DEW.length;i++){
   const [u,s,r,a]=DEW[i], [x,z]=chart(u,s,'baseline',seed);
   const support=localDewHeight(B.height,V.objects,x,z,r);const m=dewCap(support,x,z,r,a,i<8?24:16);
   objects.push(o('dew-'+String(i).padStart(2,'0'),'dew-'+String(i).padStart(2,'0'),m,MAT.dew));
   drops.push({id:objects.at(-1).id,x,z,leafY:B.height(x,z),seatY:support(x,z),radius:r,aspect:a});
 }
 const metrics={triangles:objects.reduce((n,o)=>n+o.mesh.indices.length/3,0),vertices:objects.reduce((n,o)=>n+o.mesh.positions.length/3,0),secondaryVeins:V.secondaryCount,tertiaryVeins:V.tertiaryCount,dewCount:drops.length,objects:objects.length,grid:[B.nu,B.nv],supportY:Y,water:{raster:'opaque parity approximation',physical:'engine IOR dielectric approximation, not caustics or validated droplet optics'}};
 const out={objects,height:B.height,contacts:contacts.map(([x,z])=>[x,B.height(x,z),z]),drops,metrics,revision,seed};cache.set(key,out);return out;
}
const cache=new Map();
