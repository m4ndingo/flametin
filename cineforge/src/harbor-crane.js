/** Procedural reconstruction of a historic quay crane from architectural
 * proportions. Units metres, Y up. Geometry assembled from indexed solids,
 * truss members, tapered masonry joints, rods and mechanical components.
 * No image/texture/model imports, no simulation or load rating claim. */
import {mesh,box,cylinder,sphere,sweep,parametric,noise2} from './geometry.js';
const TAU=Math.PI*2;
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,n)=>a.map(v=>v*n),mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>mul(a,1/Math.hypot(...a));
const mat=(color,roughness=.7,metallic=0,grain=.5,kind='default')=>({color,roughness,metallic,grain,kind});
const M={steel:mat([.35,.38,.40],.66,.35,.27,'steel'),darkSteel:mat([.18,.21,.23],.63,.32,.38,'steel'),rail:mat([.23,.26,.27],.66,.45,.24,'steel'),grey:mat([.48,.50,.51],.78,.09,.38,'aged-plaster'),greyLight:mat([.55,.56,.56],.74,.12,.43,'aged-plaster'),greyDark:mat([.35,.37,.38],.72,.16,.41,'steel'),glass:mat([.18,.24,.29],.24,.30,.15,'steel'),frame:mat([.28,.30,.31],.64,.27,.25,'steel'),black:mat([.045,.055,.064],.65,.31,.16,'steel'),stoneCore:mat([.45,.46,.44],.90,0,.68,'masonry'),mortar:mat([.28,.30,.29],.96,0,.46,'masonry'),pipe:mat([.40,.41,.39],.56,.36,.53,'steel'),roof:mat([.40,.42,.43],.64,.21,.45,'steel'),plate:mat([.42,.48,.50],.77,.04,.5,'aged-plaster')};
const stone=[mat([.46,.47,.46],.89,0,.79,'masonry'),mat([.49,.49,.47],.85,0,.84,'masonry'),mat([.45,.46,.44],.89,0,.68,'masonry'),mat([.50,.50,.48],.93,0,.62,'masonry'),mat([.42,.44,.42],.88,0,.81,'masonry')];
function between(source,a,b,widthA=1,widthB=widthA,depthA=widthA,depthB=depthA){
 // source unit geometry centred around local Y ±.5; base section XZ ±.5.
 const length=Math.hypot(...sub(b,a));if(!(length>1e-8))throw Error('zero length member');
 const d=norm(sub(b,a)),x=norm(cross(d,Math.abs(d[2])<.9?[0,0,1]:[1,0,0])),z=cross(x,d),p=source.positions.slice();
 for(let i=0;i<p.length;i+=3){const t=p[i+1]+.5,wx=widthA+(widthB-widthA)*t,wz=depthA+(depthB-depthA)*t,v=add(add(mix(a,b,t),mul(x,p[i]*wx)),mul(z,p[i+2]*wz));p.set(v,i);}
 return mesh(p,source.indices);
}
const unitBox=box(1,1,1),unitCylinder=cylinder(.5,.5,1,12),unitRoundCylinder=cylinder(.5,.5,1,28);
function beam(a,b,w,d=w,wb=w,db=d){return between(unitBox,a,b,w,wb,d,db)}
function tube(a,b,diam,round=false){return between(round?unitRoundCylinder:unitCylinder,a,b,diam)}
// A radial stone sector, a real wedge rather than a texture stripe.
function stoneSector({a,b,y0,y1,r0,r1,depth=.16,steps=3}){
 const p=[],i=[];const N=steps+1;
 for(let layer=0;layer<4;layer++)for(let k=0;k<N;k++){
  const t=k/steps,v=a+(b-a)*t,top=layer%2===1,inner=layer>=2,r=(top?r1:r0)-(inner?depth:0);
  p.push(r*Math.cos(v),top?y1:y0,r*Math.sin(v));
 }
 const F=(x,y,z,w)=>i.push(x,y,z,x,z,w);
 for(let k=0;k<steps;k++){const a=k,b=k+1,c=N+k,d=N+k+1,e=2*N+k,f=e+1,g=3*N+k,h=g+1;
  F(a,c,d,b);F(e,f,h,g);F(c,g,h,d);F(a,b,f,e);
 }
 F(0,2*N,3*N,N);F(steps,N+steps,3*N+steps,2*N+steps);
 return mesh(p,i);
}
function roofMesh(x0,x1,z0,z1,y,e=.16){
 // Two slightly pitched metal panels meeting along X; low roof, not a tower.
 const xm0=x0-.13,xm1=x1+.13,zm0=z0-.13,zm1=z1+.13,zc=(z0+z1)/2;
 const p=[xm0,y,zm0,xm1,y,zm0,xm0,y+e,zc,xm1,y+e,zc,xm0,y,zm1,xm1,y,zm1];
 return mesh(p,[0,2,3,0,3,1,2,4,5,2,5,3]);
}
/** Generates separate IDs for editable masonry, mechanics, cabin, lattice
 * boom, access ladder and the freely suspended, unloaded hook. */
export function createHarborCrane({revision='refined',seed=821,position=[5.55,0,0],yaw=.36}={}){
 if(!['baseline','refined'].includes(revision))throw Error('invalid crane revision');
 const refined=revision==='refined',C=Math.cos(yaw),S=Math.sin(yaw),objs=[],groups={};
 function world(p){return[position[0]+C*p[0]+S*p[2],position[1]+p[1],position[2]-S*p[0]+C*p[2]];}
 function obj(group,id,m,material,p=[0,0,0],localYaw=0){const o={id:`${group}-${id}`,groupId:group,category:group,part:id,mesh:m,material,position:world(p),rotation:[0,yaw+localYaw,0],scale:[1,1,1]};objs.push(o);(groups[group]??=[]).push(o.id);return o;}
 function B(g,id,p,size,material,rot=0){return obj(g,id,box(...size),material,p,rot);}
 function CY(g,id,p,r1,r2,h,m,segs=72){return obj(g,id,cylinder(r1,r2,h,segs),m,p);}
 function BM(g,id,a,b,w,d,m,wb=w,db=d){return obj(g,id,beam(a,b,w,d,wb,db),m);}
 function TB(g,id,a,b,d,m,round=false){return obj(g,id,tube(a,b,d,round),m);}
 let g='crane-base'; // masonry strata and slightly conical pedestal
 CY(g,'mortar-core',[0,1.67,0],3.05,2.77,3.34,M.mortar);
 CY(g,'foundation',[0,.08,0],3.18,3.19,.16,stone[2]);
 if(refined){
  const courses=6,n=28,H=3.23;
  for(let j=0;j<courses;j++)for(let k=0;k<n;k++){
   const y0=.15+j*H/courses+.012,y1=.15+(j+1)*H/courses-.012,theta=(k+(j%2)*.5)*TAU/n+.008,theta2=theta+TAU/n-.016;
   const jtr=s=>.035*(noise2(k*.81,j*.77,seed+s)-.5),r0=3.12-.33*(y0/3.38)+jtr(2),r1=3.12-.33*(y1/3.38)+jtr(2);
   obj(g,`stone-${j}-${k}`,stoneSector({a:theta,b:theta2,y0,y1,r0,r1,depth:.17,steps:3}),stone[Math.floor(noise2(k*.65,j*.93,seed+7)*stone.length)%stone.length]);
  }
  // Inset service/notice plaque: a plain anonymous weathered plate, no text.
  B(g,'service-plate',[.28,.68,3.086],[.72,1.1,.035],M.plate);
 }else CY(g,'dressed-stone-shell',[0,1.75,0],3.12,2.79,3.24,M.stoneCore);
 CY(g,'stone-cap',[0,3.42,0],2.96,2.89,.16,stone[0]);
 g='crane-turntable';
 CY(g,'bottom-flange',[0,3.55,0],2.91,2.91,.16,M.greyDark);
 CY(g,'crown-root',[0,3.83,0],2.80,2.80,.39,M.steel);
 CY(g,'gear-rim',[0,4.08,0],2.90,2.90,.17,M.rail);
 if(refined){const n=88;for(let i=0;i<n;i++){const a=TAU*i/n;B(g,'gear-tooth-'+i,[2.93*Math.cos(a),4.095,2.93*Math.sin(a)],[.19,.21,.128],M.rail,-a);}}
 CY(g,'upper-flange',[0,4.27,0],2.86,2.79,.15,M.steel);
 CY(g,'bearing-casing',[0,4.80,0],2.54,2.46,.92,M.greyDark);
 CY(g,'upper-cap',[0,5.29,0],2.70,2.70,.17,M.steel);
 if(refined){for(let i=0;i<16;i++){const a=TAU*i/16;B(g,'casing-rib-'+i,[2.52*Math.cos(a),4.80,2.52*Math.sin(a)],[.09,.92,.11],M.steel,-a);}}
 g='crane-cabin';
 const x0=-3.28,x1=3.35,z0=-2.44,z1=2.44,y0=5.56,y1=9.16,xc=(x0+x1)/2;
 // Upper machinery house, long sidewall plus narrow windowed end. All sides genuine geometry.
 B(g,'housing', [xc,(y0+y1)/2,0],[x1-x0,y1-y0,z1-z0],M.grey);
 B(g,'floor-rim',[xc,y0-.075,0],[x1-x0+.16,.17,z1-z0+.16],M.greyDark);
 B(g,'top-frame',[xc,y1-.05,0],[x1-x0+.12,.14,z1-z0+.12],M.frame);
 obj(g,'pitched-roof',roofMesh(x0,x1,z0,z1,y1+.075,.16),M.roof);
 B(g,'roof-vent',[-1.60,9.42,-.50],[1.68,.22,.85],M.greyDark);
 // Four lower triangular support frames under the overhanging cabin floor.
 for(const a of [-1,1])for(const z of [-1.52,1.52]){
  BM(g,`underbrace-${a}-${z}`,[a*1.78,5.29,z],[a*3.06,5.59,z],.34,.40,M.greyDark);
  BM(g,`underbrace-web-${a}-${z}`,[a*1.68,5.25,z],[a*1.72,5.63,z],.22,.30,M.greyDark);
 }
 // Wide side-wall windows with genuinely raised mullions, frames and panes.
 function sideWindow(id,x,y,z,w,h,sign){
  B(g,id+'-frame',[x,y,z],[w+.14,h+.14,.12],M.frame);
  B(g,id+'-glass',[x,y,z+sign*.068],[w,h,.035],M.glass);
  for(const d of [-1,0,1])B(g,id+'-mullion-v'+d,[x+d*w*.35,y,z+sign*.100],[.045,h+.04,.05],M.frame);
  B(g,id+'-mullion-h',[x,y,z+sign*.103],[w+.04,.045,.046],M.frame);
 }
 sideWindow('side-window-a',-.54,7.99,z1+.03,.73,.85,1);
 sideWindow('side-window-b',1.48,7.81,z1+.03,.73,.85,1);
 sideWindow('back-window',.85,7.91,z0-.03,.73,.85,-1);
 B(g,'side-service-door',[2.66,6.99,z1+.05],[1.01,2.08,.055],M.greyLight);
 B(g,'door-header',[2.66,8.05,z1+.09],[1.1,.07,.06],M.greyDark);
 B(g,'door-handle',[2.30,6.92,z1+.11],[.07,.15,.06],M.greyDark);
 // Boom-side broad window grid facing -X, nearly upper half of the cabin.
 const xx=x0-.06,yl=7.51,yh=8.92,zl=-2.14,zh=2.08;
 B(g,'front-window-frame',[xx,(yl+yh)/2,(zl+zh)/2],[.10,yh-yl+.13,zh-zl+.14],M.frame);
 B(g,'front-window-glass',[xx-.061,(yl+yh)/2,(zl+zh)/2],[.031,yh-yl,zh-zl],M.glass);
 const gridCols=refined?10:5,gridRows=refined?5:3;
 for(let i=0;i<=gridCols;i++)B(g,'front-window-col-'+i,[xx-.086,(yl+yh)/2,zl+(zh-zl)*i/gridCols],[.05,yh-yl+.06,.035],M.frame);
 for(let i=0;i<=gridRows;i++)B(g,'front-window-row-'+i,[xx-.088,yl+(yh-yl)*i/gridRows,(zl+zh)/2],[.052,.035,zh-zl+.05],M.frame);
 for(let j=0;j<4;j++)B(g,'front-lower-panel-seam-'+j,[x0-.025,5.78+j*.47,0],[.055,.035,4.76],M.frame);
 if(refined){
  // Real pressed-metal vertical corrugation, interrupted at window openings.
  for(const sign of [-1,1])for(let i=0;i<79;i++){
   const x=x0+.055+(x1-x0-.11)*i/78,z=sign*(z1+.019),w=.028;
   const spans=sign>0?[[-.97,-.11,7.48,8.47],[1.05,1.91,7.30,8.31],[2.12,3.21,5.88,8.06]]:[[.40,1.30,7.43,8.38]];
   const hit=spans.find(s=>x>=s[0]&&x<=s[1]);
   if(!hit)B(g,`corrugation-${sign}-${i}`,[x,(y0+y1)/2,z],[w,y1-y0-.16,.045],M.greyLight);
   else for(const [a,b,k] of [[y0+.07,Math.max(y0+.07,hit[2]-.10),'lo'],[Math.min(y1-.07,hit[3]+.10),y1-.07,'hi']])if(b-a>.025)B(g,`corrugation-${sign}-${i}-${k}`,[x,(a+b)/2,z],[w,b-a,.045],M.greyLight);
  }
  for(let i=0;i<6;i++)B(g,'long-panel-joint-'+i,[x0+.4+i*1.2,(y0+y1)/2,z1+.018],[.035,y1-y0-.04,.055],M.frame);
 }
 g='crane-boom';
 // Four tapering chords define an inclined 3D rectangular lattice. A deep
 // upper front web and thinner lower chord read correctly in silhouette.
 const hinge=[-2.95,7.12,0],tip=[-11.85,18.0,0],d=norm(sub(tip,hinge)),n=norm([d[1],-d[0],0]);
 const width=t=>1.50*(1-t)+.51*t,depth=t=>1.23*(1-t)+.64*t;
 function at(t,side,zside){return add(add(mix(hinge,tip,t),mul(n,side*width(t)*.5)),[0,0,zside*depth(t)*.5]);}
 const cells=9;
 for(const face of [-1,1]){
  for(const side of [-1,1])BM(g,`chord-${face}-${side}`,at(0,side,face),at(1,side,face),side===1?.68:.27,side===1?.30:.22,M.steel,side===1?.29:.16,.15);
  for(let i=0;i<cells;i++){
   const a=i/cells,b=(i+1)/cells;
   BM(g,`lattice-diagonal-${face}-${i}`,at(a,-1,face),at(b,1,face),refined?.16:.22,.15,M.steel,.12,.12);
   if(refined&&i%2===0)BM(g,`lattice-return-${face}-${i}`,at(a,1,face),at(b,-1,face),.11,.12,M.steel);
   BM(g,`lattice-vertical-${face}-${i}`,at(a,-1,face),at(a,1,face),.13,.14,M.steel);
   if(refined&&i<3)BM(g,`heavy-web-${face}-${i}`,at(a,1,face),at(b,1,face),.30,.16,M.steel,.23,.14);
  }
 }
 for(let i=0;i<=cells;i++)for(const side of [-1,1]){const t=i/cells;BM(g,`cross-tie-${side}-${i}`,at(t,side,-1),at(t,side,1),.14,.14,M.steel);if(refined&&i<cells)BM(g,`cross-lattice-${side}-${i}`,at(t,side,-1),at((i+1)/cells,side,1),.105,.105,M.steel);}
 TB(g,'pivot-shaft',[-3.14,7.12,-.97],[-3.14,7.12,.97],.65,M.darkSteel,true);
 for(const f of [-1,1]){BM(g,`pivot-bracket-${f}`,[-3.04,6.30,f*.82],[-2.65,7.31,f*.82],.38,.26,M.steel);TB(g,`pivot-endcap-${f}`,[-3.14,7.12,f*.92],[-3.14,7.12,f*1.01],.81,M.greyDark,true);}
 // Double steady rods from the head to the cabin roof (backstays).
 const top=add(tip,mul(n,.26));for(const face of [-1,1]){
  const a=add(top,[0,0,face*.38]),b=[.38,9.38,face*.83];
  TB(g,`rear-stay-${face}`,a,b,.115,M.rail);
  const mid=mix(a,b,.58);BM(g,`stay-spacer-${face}`,mid,at(.48,1,face),.13,.13,M.steel);
 }
 // Head plate and twin sheaves, transverse axes. The rope hangs from the head only.
 B(g,'tip-cheek-left',add(tip,[0,0,.40]),[.64,.61,.12],M.darkSteel);
 B(g,'tip-cheek-right',add(tip,[0,0,-.40]),[.64,.61,.12],M.darkSteel);
 TB(g,'tip-axle',add(tip,[0,0,-.53]),add(tip,[0,0,.53]),.29,M.greyDark,true);
 for(const f of [-1,1])TB(g,`tip-sheave-${f}`,add(tip,[0,0,f*.18-.10]),add(tip,[0,0,f*.18+.10]),.63,M.rail,true);
 g='crane-cables';
 const hookY=6.45,hookCenter=[tip[0]-.12,hookY,0];
 for(const z of [-.22,-.08,.08,.22]){const bend=(z===-.22||z===.22)?.12:-.09;TB(g,`rope-${String(z).replace('.','_')}`,add(tip,[bend,-.09,z]),[hookCenter[0]+bend,hookY+.68,z],.056,M.black);}
 for(const f of [-1,1])TB(g,`secondary-line-${f}`,add(tip,[.36,-.22,f*.30]),[hookCenter[0]+.31,hookY+.72,f*.25],.038,M.black);
 g='crane-hook';
 // Solid pulley block, neck and curved J-hook create a recognisable free silhouette.
 const hx=hookCenter[0];
 TB(g,'pulley-axle',[hx,hookY+.30,-.45],[hx,hookY+.30,.45],.36,M.black,true);
 for(const f of [-1,1])TB(g,`block-cheek-${f}`,[hx,hookY+.30,f*.34-.095],[hx,hookY+.30,f*.34+.095],1.04,M.black,true);
 B(g,'block-middle',[hx,hookY+.25,0],[.79,.83,.68],M.black);
 CY(g,'hoist-swivel',[hx,hookY-.27,0],.28,.24,.24,M.black,28);
 B(g,'collar',[hx,hookY-.46,0],[.64,.20,.49],M.black);
 CY(g,'hook-neck',[hx,hookY-.64,0],.13,.12,.25,M.black,24);
 const hookPts=[];for(let i=0;i<=18;i++){const a=Math.PI*.94+Math.PI*1.48*i/18;hookPts.push([hx+.245+.24*Math.cos(a),hookY-.92+.26*Math.sin(a),0]);}
 obj(g,'curved-hook',sweep(hookPts,.092,10),M.black);
 g='crane-access';
 // Inclined external maintenance ladder at the rear side of cabin. No implied operational access guidance.
 for(const z of [1.73,2.19])TB(g,'ladder-rail-'+z,[3.19,3.51,z],[2.89,5.88,z],.075,M.steel);
 for(let i=0;i<11;i++){const t=i/10,x=3.19-.30*t,y=3.51+2.37*t;TB(g,'ladder-rung-'+i,[x,y,1.73],[x,y,2.19],.06,M.steel);}
 B(g,'ladder-platform',[3.06,3.50,1.97],[.75,.12,.89],M.greyDark);
 BM(g,'ladder-platform-support',[2.53,3.20,1.94],[3.32,3.50,1.94],.14,.16,M.greyDark);
 TB(g,'side-pipe',[-3.21,3.69,1.39],[-3.21,6.88,1.39],.18,M.pipe,true);
 TB(g,'pipe-elbow',[-3.21,6.88,1.39],[-2.89,7.04,1.39],.18,M.pipe);
 const inventory=Object.entries(groups).map(([id,objectIds])=>({id,type:'crane',label:({ 'crane-base':'Pedestal de sillería', 'crane-turntable':'Corona de giro', 'crane-cabin':'Caseta y ventanas', 'crane-boom':'Pluma reticulada y tirantes', 'crane-cables':'Cables suspendidos', 'crane-hook':'Aparejo y gancho', 'crane-access':'Escalera y mantenimiento'})[id],objectIds,position,seed}));
 return {objects:objs,inventory,landmarks:{pivot:position,hinge:world(hinge),tip:world(tip),hook:world(hookCenter),cabinRoof:world([0,y1,0])}};
}
