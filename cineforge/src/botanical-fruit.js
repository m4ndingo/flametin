/** Botanical fruit silhouettes, seeded in metres. Only geometry: no textures,
 * shaders, pigments or lighting. The previous fruit generator is unchanged.
 */
import {mesh,parametric} from './geometry.js';
import {leafMesh} from './organic-geometry.js';
const TAU=Math.PI*2,clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const randFrom=seed=>{let s=seed>>>0;return ()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296)};
const part=(part,role,mesh)=>({part,role,mesh,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]});
// Piecewise Bezier meridians. Distinct from a cone/sine-radius linear-height
// parameterization: broad rounded shoulders, a horizontal tangent at each
// pole, real recessed apple blossom and stem bowls, a rounded pear neck.
const apple=[
 [[0,.057],[.12,.057],[.19,.006],[.35,.008]],
 [[.35,.008],[.58,.009],[.81,.16],[.94,.37]],
 [[.94,.37],[1.025,.51],[1.014,.73],[.90,.84]],
 [[.90,.84],[.79,.95],[.67,.99],[.50,.99]],
 [[.50,.99],[.35,.99],[.27,.915],[.18,.887]],
 [[.18,.887],[.11,.865],[.07,.864],[0,.864]],
];
const pear=[
 [[0,.034],[.10,.034],[.22,.006],[.37,.009]],
 [[.37,.009],[.63,.011],[.91,.132],[.98,.275]],
 [[.98,.275],[1.06,.43],[.925,.52],[.75,.585]],
 [[.75,.585],[.56,.655],[.43,.68],[.365,.78]],
 [[.365,.78],[.32,.851],[.325,.92],[.257,.96]],
 [[.257,.96],[.20,1.005],[.095,.992],[0,.985]],
];
function meridian(curves,t){const n=curves.length,k=Math.min(n-1,Math.floor(t*n)),u=t*n-k,v=1-u,c=curves[k];return c[0].map((p,i)=>v*v*v*p+3*v*v*u*c[1][i]+3*v*u*u*c[2][i]+u*u*u*c[3][i]);}
function hash3(x,y,z,seed){let n=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(z,1274126177)^Math.imul(seed|0,69069);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;}
function noise3(x,y,z,seed){const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z),s=t=>t*t*(3-2*t),u=s(x-i),v=s(y-j),w=s(z-k),lerp=(a,b,t)=>a+(b-a)*t;
 const zAt=dz=>lerp(lerp(hash3(i,j,k+dz,seed),hash3(i+1,j,k+dz,seed),u),lerp(hash3(i,j+1,k+dz,seed),hash3(i+1,j+1,k+dz,seed),u),v);return lerp(zAt(0),zAt(1),w);}
function fit(source,width,height,depth){const p=source.positions.slice(),min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let i=0;i<p.length;i+=3)for(let k=0;k<3;k++){min[k]=Math.min(min[k],p[i+k]);max[k]=Math.max(max[k],p[i+k]);}
 const scale=[width,height,depth].map((v,k)=>v/(max[k]-min[k])),origin=[(min[0]+max[0])/2,min[1],(min[2]+max[2])/2];
 const map=q=>q.map((v,k)=>(v-origin[k])*scale[k]);for(let i=0;i<p.length;i+=3)p.set(map([p[i],p[i+1],p[i+2]]),i);return {body:mesh(p,source.indices),map};}
function stemMesh(anchor,type,width,height,phase,bend){
 // Actual tapered woody stem; center is recessed into the apex, not atop
 // the shoulder. An apple stalk emerges beyond the rim of the stem bowl.
 const length=height*(type==='apple'?.23:type==='pear'?.147:.041),radius=width*(type==='orange'?.023:type==='apple'?.020:.022),dx=Math.cos(phase)*length*bend,dz=Math.sin(phase)*length*bend;
 const start=[anchor[0],anchor[1]-height*.014,anchor[2]],center=t=>[start[0]+dx*t*t,start[1]+length*t,start[2]+dz*t*t];
 const shape=parametric((u,t)=>{const a=-TAU*u,c=center(t),end=Math.sqrt(Math.max(0,Math.min(1,t/.09,(1-t)/.10))),r=radius*end*(1-.38*t)*(1+.11*Math.cos(3*a+phase+t));return[c[0]+r*Math.cos(a),c[1],c[2]+r*Math.sin(a)];},10,14,{wrapU:true,poleVStart:true,poleVEnd:true});
 return {shape,center};
}
function calyxMesh(anchor,type,width,height,phase){const p=[],i=[],up=type==='orange'?1:-1,length=width*(type==='orange'?.053:.045),spread=length*.28;
 for(let k=0;k<5;k++){const a=phase+TAU*k/5,x=Math.cos(a),z=Math.sin(a),s=[-z,x],o=p.length/3,base=anchor[1]+up*height*.002,tipY=base+(type==='orange'?.004:.004)*height;
 p.push(anchor[0]+x*length*.17,base,anchor[2]+z*length*.17,
 anchor[0]+x*length*.65+s[0]*spread,base+up*height*.002,anchor[2]+z*length*.65+s[1]*spread,
 anchor[0]+x*length,tipY,anchor[2]+z*length,
 anchor[0]+x*length*.65-s[0]*spread,base+up*height*.002,anchor[2]+z*length*.65-s[1]*spread);
 if(up===1)i.push(o,o+1,o+2,o,o+2,o+3);else i.push(o,o+2,o+1,o,o+3,o+2);
 }return mesh(p,i);}
/** Slice supports from real body triangles: sample horizontal cross-sections
 * and support functions at fixed azimuths. Suitable for conservative placement
 * tests, not rigid-body dynamics or exact triangle intersection certification.
 */
export function sectionSupports(body,height,levels=64,directions=48){
 if(!Number.isInteger(levels)||levels<8||!Number.isInteger(directions)||directions<16||height<=0)throw Error('Invalid slice resolution');
 const p=body.positions,index=body.indices,values=Array.from({length:levels+1},()=>new Float64Array(directions).fill(-Infinity)),vec=Array.from({length:directions},(_,j)=>[Math.cos(j*TAU/directions),Math.sin(j*TAU/directions)]);
 const at=(bin,x,z)=>{const row=values[bin];for(let j=0;j<directions;j++)row[j]=Math.max(row[j],x*vec[j][0]+z*vec[j][1]);};
 for(let n=0;n<index.length;n+=3)for(let e=0;e<3;e++){const a=index[n+e]*3,b=index[n+(e+1)%3]*3,ay=p[a+1],by=p[b+1],dy=by-ay,lo=clamp(Math.ceil(Math.min(ay,by)/height*levels-1e-5),0,levels),hi=clamp(Math.floor(Math.max(ay,by)/height*levels+1e-5),0,levels);
 for(let k=lo;k<=hi;k++){const y=height*k/levels;if(Math.abs(dy)<1e-10){if(Math.abs(y-ay)<1e-7){at(k,p[a],p[a+2]);at(k,p[b],p[b+2]);}}else{const t=clamp((y-ay)/dy,0,1);at(k,p[a]+t*(p[b]-p[a]),p[a+2]+t*(p[b+2]-p[a+2]));}}}
 // Roundoff at an exact top/bottom may leave no intersections: use nearest vertex.
 for(let k=0;k<=levels;k++)if(!Number.isFinite(values[k][0])){let best=Infinity,idx=0;for(let j=0;j<p.length;j+=3){const d=Math.abs(p[j+1]-k*height/levels);if(d<best){best=d;idx=j;}}at(k,p[idx],p[idx+2]);}
 function supportAt(y,angle){if(y<0||y>height)return -Infinity;const b=clamp(y/height*levels,0,levels),k=Math.min(levels-1,Math.floor(b)),u=b-k,a=((angle/TAU*directions)%directions+directions)%directions,j=Math.floor(a),r=(j+1)%directions,t=a-j;const lerp=(x,y,v)=>x+(y-x)*v;return lerp(lerp(values[k][j],values[k][r],t),lerp(values[k+1][j],values[k+1][r],t),u);}
 return {supportAt,levels,directions};
}
export function createBotanicalFruit({type='apple',width=.10,height=.10,depth=.10,seed=1}={}){
 if(!['apple','pear','orange'].includes(type)||![width,height,depth].every(x=>Number.isFinite(x)&&x>0)||!Number.isInteger(seed))throw Error('Invalid botanical fruit options');
 const rand=randFrom(seed),phase=rand()*TAU,phase2=rand()*TAU,variety=rand(),lean=(rand()*.10+.035),bend=.28+.38*rand();
 function surface(u,t){const a=-TAU*u;let r,y,lobe=1,cx=0,cz=0;
 if(type==='orange'){const phi=Math.PI*(t-.5),c=Math.cos(phi);r=Math.max(0,c);y=(1+Math.sin(phi))*.5;const pole=Math.pow(Math.abs(Math.sin(phi)),14);y-=.018*pole*Math.sin(phi);
  // Isotropic seedable relief on spherical 3-D coordinates, taper at poles;
  // no latitudinal ring noise or repeated horizontal bands.
  const xyz=[r*Math.cos(a),Math.sin(phi),r*Math.sin(a)],fine=noise3(xyz[0]*26+7,xyz[1]*26-4,xyz[2]*26+2,seed)-.5,broad=noise3(xyz[0]*3,xyz[1]*3,xyz[2]*3,seed+7)-.5;
  lobe+=.005*fine+.023*broad+.010*Math.cos(7*a+phase)*Math.pow(Math.abs(Math.sin(phi)),7)*r;}
 else{[r,y]=meridian(type==='apple'?apple:pear,t);
  if(type==='apple'){
   const shoulder=Math.exp(-(((y-.91)/.19)**2)),heel=Math.exp(-((y/.19)**2));
   lobe+=.031*Math.cos(5*a+phase)*(.22+.78*Math.max(shoulder,heel))+.019*Math.cos(2*a+phase2)+.012*Math.sin(3*a+phase2+y*2);
   y+=.016*Math.cos(5*a+phase)*(heel-.68*shoulder)*Math.pow(r,.75)+.008*Math.sin(a+phase2)*r;
   cx=.034*Math.sin(y*4+phase)*r;cz=.024*Math.sin(y*5+phase2)*r;
  }else{
   // Variable Bartlett-like shoulders and slender, round neck; a leaning
   // centerline makes the stalk attachment naturally offset.
   r*=1+(variety-.5)*.24*Math.exp(-(((y-.74)/.26)**2));
   lobe+=.028*Math.cos(3*a+phase+y*2)+.021*Math.sin(2*a+phase2);
   cx=lean*Math.pow(y,2.4)*Math.cos(phase);cz=lean*Math.pow(y,2.4)*Math.sin(phase);
   y+=.012*Math.sin(3*a+phase)*Math.exp(-((y/.2)**2))*r;
  }
 }
 if(t===0||t===1)r=0;
 return [cx+r*lobe*Math.cos(a),y,cz+r*lobe*Math.sin(a)];}
 // More meridian stations support the recesses and a rounded neck, while the
 // same bounds/seed hold in baseline comparisons. Normals are welded surfaces.
 const {body,map}=fit(parametric(surface,type==='orange'?80:64,type==='orange'?56:60,{wrapU:true,poleVStart:true,poleVEnd:true}),width,height,depth);
 const top=map(surface(0,1)),bottom=map(surface(0,0)),stem=stemMesh(top,type,width,height,phase,bend),parts=[part('body','skin',body),part('stem','stem',stem.shape),part('calyx','calyx',calyxMesh(type==='orange'?top:bottom,type,width,height,phase2))];
 if((type==='pear'&&seed%3===0)||(type==='apple'&&seed%5===0)){
  const origin=stem.center(.58),dir=[Math.cos(phase2),.34,Math.sin(phase2)];parts.push(part('leaf','leaf',leafMesh(origin,dir,width*.32,width*.084,{segments:9,curve:.14,fold:.22,serration:.06,seed,asymmetry:.10,droop:.12})));}
 const {supportAt,levels,directions}=sectionSupports(body,height);
 return {type,seed,dimensions:[width,height,depth],parts,top,bottom,supportAt,sectionResolution:[levels,directions],envelopeAt:y=>[Math.max(supportAt(y,0),supportAt(y,Math.PI)),Math.max(supportAt(y,Math.PI/2),supportAt(y,-Math.PI/2))]};
}
