/** Reusable, low-poly dock furniture and anonymous generic silhouettes.
 * Y-up, metres; local X runs along benches/rail, local +Z is front/person
 * heading. All functions return SceneObject[]; transform at the group root.
 * Original procedural geometry, no external textures or source likenesses.
 */
import {mesh,box,roundedBox,cylinder,sphere,lathe,parametric,sweep,torus} from './geometry.js';
import {mat4TRS,mat4TransformPoint,vec3Sub,vec3Normalize,vec3Cross,vec3Dot} from './math.js';
const TAU=Math.PI*2;
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const vadd=(a,b)=>a.map((v,i)=>v+b[i]);
const vscale=(a,s)=>a.map(v=>v*s);
const randFrom=seed=>{let s=seed|0;return ()=>((s=(Math.imul(s,1664525)+1013904223)|0)>>>0)/4294967296;};
const mat=(kind,color,roughness=.7,metallic=0,grain=.28)=>({kind,color,roughness,metallic,grain});
const P={paint:mat('steel',[.095,.115,.13],.63,.65,.38),bolt:mat('steel',[.16,.17,.17],.59,.77,.23),rubber:mat('default',[.031,.034,.037],.88,0,.33),wood:mat('wood',[.19,.124,.081],.81,0,.79),darkWood:mat('wood',[.105,.075,.061],.82,0,.8),seatMetal:mat('steel',[.062,.069,.076],.71,.56,.4),
 red:mat('default',[.59,.085,.057],.65,0,.35),white:mat('default',[.66,.68,.67],.68,0,.20),cast:mat('steel',[.073,.081,.087],.65,.76,.53),
 gullBody:mat('default',[.70,.73,.75],.85,0,.16),gullWing:mat('default',[.30,.33,.36],.80,0,.23),gullDark:mat('default',[.07,.08,.08],.85,0,.30),beak:mat('default',[.66,.43,.13],.63,0,.15),gullLeg:mat('default',[.42,.34,.23],.78,0,.25)};
function rootOptions(opts,def){const id=opts.id??def,position=opts.position??[0,0,0],yaw=opts.yaw??opts.orientation??0,scale=opts.scale??1,seed=opts.seed??1;
 if(typeof id!=='string'||!id||position.length!==3||!position.every(Number.isFinite)||!Number.isFinite(yaw)||!Number.isFinite(scale)||scale<=0||!Number.isInteger(seed))throw RangeError('Bad harbor prop root');
 return {id,position:[...position],yaw,scale,seed};}
function transform(source,pos=[0,0,0],euler=[0,0,0],scale=[1,1,1]){
 const m=mat4TRS(pos,euler,scale),r=mat4TRS([0,0,0],euler),p=[],n=[];
 for(let i=0;i<source.positions.length;i+=3){const q=mat4TransformPoint(m,source.positions.subarray(i,i+3));p.push(...q);const a=source.normals.subarray(i,i+3).map((v,j)=>v/scale[j]);n.push(...vec3Normalize([r[0]*a[0]+r[4]*a[1]+r[8]*a[2],r[1]*a[0]+r[5]*a[1]+r[9]*a[2],r[2]*a[0]+r[6]*a[1]+r[10]*a[2]]));}
 return {p,n,i:Array.from(source.indices)};}
function batch(root,category){const groups=new Map();
 function add(name,source,material,pos=[0,0,0],rotation=[0,0,0],scale=[1,1,1],castShadow=true){if(!groups.has(name))groups.set(name,{p:[],n:[],i:[],material,castShadow});const g=groups.get(name),m=transform(source,pos,rotation,scale),k=g.p.length/3;g.p.push(...m.p);g.n.push(...m.n);g.i.push(...m.i.map(x=>x+k));}
 function rect(name,pos,size,material,bevel=.004,rotation=[0,0,0],castShadow=true){const d=Math.min(...size)/2;add(name,bevel>0?roundedBox(...size,Math.min(bevel,d*.85),1):box(...size),material,pos,rotation,[1,1,1],castShadow);}
 function orb(name,pos,axes,material,rotation=[0,0,0],detail=12){add(name,sphere(1,detail,Math.max(6,Math.floor(detail*.62))),material,pos,rotation,axes);}
 function tube(name,points,radius,material,sides=8){add(name,sweep(points,radius,sides),material);}
 function finish(){return Array.from(groups,([part,g])=>({id:root.id+':'+part,groupId:root.id,category,part,mesh:mesh(g.p,g.i,g.n),material:g.material,position:root.position,rotation:[0,root.yaw,0],scale:[root.scale,root.scale,root.scale],castShadow:g.castShadow}));}
 return {add,rect,orb,tube,finish};}
/** Tapered smooth capsule/rod along a polyline. End caps are nondegenerate. */
function taperedPath(points,radii,sides=10,cap=true){const p=[],i=[],rows=[];let normal;
 for(let j=0;j<points.length;j++){let tangent=vec3Normalize(vec3Sub(points[Math.min(j+1,points.length-1)],points[Math.max(j-1,0)]));if(!tangent.some(Boolean))throw Error('Degenerate path');
  normal=normal?vec3Normalize(vec3Sub(normal,vscale(tangent,vec3Dot(normal,tangent)))):[0,0,0];if(!normal.some(Boolean))normal=vec3Normalize(vec3Cross(Math.abs(tangent[1])<.9?[0,1,0]:[1,0,0],tangent));const binormal=vec3Cross(tangent,normal),r=radii[j],row=[];
  if(r<=1e-10){const n=p.length/3;p.push(...points[j]);for(let k=0;k<sides;k++)row.push(n);}else for(let k=0;k<sides;k++){const a=TAU*k/sides;row.push(p.length/3);p.push(...vadd(points[j],vscale(vadd(vscale(normal,Math.cos(a)),vscale(binormal,Math.sin(a))),r)));}rows.push(row);
  if(j>0){const prev=rows[j-1];for(let k=0;k<sides;k++){const q=(k+1)%sides,a=prev[k],b=prev[q],c=row[k],d=row[q];if(a!==b&&b!==d&&a!==d)i.push(a,b,d);if(a!==d&&d!==c&&a!==c)i.push(a,d,c);}}
 }
 if(cap)for(const j of [0,points.length-1]){if(radii[j]<=1e-10)continue;const row=rows[j],c=p.length/3;p.push(...points[j]);for(let k=0;k<sides;k++){const q=(k+1)%sides;if(j===0)i.push(c,row[(k+1)%sides],row[k]);else i.push(c,row[k],row[q]);}}
 // Path winding above matches the analytic sweep convention in geometry.js;
 // recompute smooth normals after taper. For a vertical tube, test outward
 // orientation empirically and flip if the principal radial face is inward.
 const out=mesh(p,i);let sign=0;for(let j=1;j<points.length-1;j++){if(radii[j]<1e-9)continue;const idx=rows[j][0]*3,rad=vec3Sub(out.positions.subarray(idx,idx+3),points[j]);sign=vec3Dot(rad,out.normals.subarray(idx,idx+3));if(Math.abs(sign)>1e-9)break;}if(!sign&&points.length>=2){const j=radii[0]>0?0:points.length-1,idx=rows[j][0]*3,rad=vec3Sub(out.positions.subarray(idx,idx+3),points[j]);sign=vec3Dot(rad,out.normals.subarray(idx,idx+3));}if(sign<0){for(let j=0;j<i.length;j+=3)[i[j+1],i[j+2]]=[i[j+2],i[j+1]];return mesh(p,i);}return out;
}
function segment(a,b,r1,r2,sides=8){return taperedPath([a,b],[r1,r2],sides);}
function addSeg(b,name,a,c,r1,r2,material,sides=8){b.add(name,segment(a,c,r1,r2,sides),material);}
function capsule(b,name,points,radii,material,sides=10){b.add(name,taperedPath(points,radii,sides),material);}
/** Bench 1.8 m wide, seat .45 m, front +Z. Slatted dark varnished timber
 * on curved cast-iron side frames, with actual gaps and little bolts. */
export function createHarborBench(opts={}){const root=rootOptions(opts,'harbor-bench'),b=batch(root,'bench'),w=opts.width??1.8,seat=opts.seatHeight??.45,armrests=opts.armrests??false;
 if(!Number.isFinite(w)||w<.8||w>3.5||seat<.32||seat>.62)throw RangeError('Invalid bench size');
 const wood=opts.woodMaterial??P.darkWood,metal=opts.metalMaterial??P.seatMetal;
 for(let j=0;j<6;j++){const z=-.205+j*.083,y=seat+.005*Math.cos(j/5*Math.PI);b.rect('seat-slats',[0,y,z],[w,.030,.070],wood,.006,[.02*Math.cos(j),0,0]);}
 for(let j=0;j<5;j++){const y=seat+.125+j*.082,z=-.23-(y-seat)*.18;b.rect('back-slats',[0,y,z],[w,.064,.035],wood,.006,[-.17,0,0]);}
 for(const x of [-w*.40,w*.40]){
  b.tube('side-frame',[[x,.019,-.25],[x,.15,-.17],[x,seat-.055,-.05],[x,seat-.050,.22],[x,.23,.17],[x,.018,.29]],.022,metal,7);
  b.tube('back-support',[[x,seat-.06,-.10],[x,seat+.16,-.28],[x,seat+.47,-.36]],.019,metal,7);
  for(const z of [-.25,.29])b.rect('feet',[x,.014,z],[.105,.025,.11],metal,.006);
  if(armrests)b.tube('arm-rest',[[x,seat+.06,.19],[x,seat+.22,.15],[x,seat+.225,-.16]],.018,metal,8);
  for(let j=0;j<5;j++){const y=seat+.125+j*.082,z=-.23-(y-seat)*.18;b.orb('fasteners',[x,y,z+.024],[.009,.009,.006],P.bolt,[0,0,0],8);}
 }
 b.rect('crossbrace',[0,seat-.11,.01],[w*.82,.040,.045],metal,.005);return b.finish();}
/** Centered railing along X. Each segment includes actual tubular rails,
 * posts, footplates and small fasteners. floor level is position.Y. */
export function createHarborRailing(opts={}){const root=rootOptions(opts,'harbor-rail'),b=batch(root,'railing'),length=opts.length??8,spacing=opts.spacing??1.8,height=opts.height??1.03,rails=opts.rails??3,lean=opts.lean??.012,metal=opts.material??P.paint;
 if(!(length>0&&length<=400&&spacing>0&&height>.5&&height<2&&Number.isInteger(rails)&&rails>=2&&rails<=5))throw RangeError('Invalid railing');const n=Math.max(1,Math.ceil(length/spacing)),includeFirst=opts.includeFirstPost??true,includeLast=opts.includeLastPost??true;
 const railY=Array.from({length:rails},(_,r)=>(.29+(height-.29)*r/(rails-1)));
 for(let j=0;j<=n;j++){if(j===0&&!includeFirst||j===n&&!includeLast)continue;const x=-length/2+length*j/n;
  b.rect('footplates',[x,.012,0],[.155,.023,.13],metal,.006);
  addSeg(b,'posts',[x,.022,0],[x,height+.015,lean],.023,.022,metal,8);
  for(const dx of [-.051,.051])for(const z of [-.043,.043])b.add('anchor-bolts',cylinder(.008,.009,.016,6),P.bolt,[x+dx,.031,z]);
 }
 for(let r=0;r<rails;r++){const y=railY[r],z=lean*y/height;addSeg(b,r===rails-1?'top-rail':'middle-rails',[-length/2,y,z],[length/2,y,z],r===rails-1?.020:.013,r===rails-1?.020:.013,metal,8);}
 return b.finish();}
/** Historic cast iron mushroom mooring bollard with mounting flange. */
export function createMooringBollard(opts={}){const root=rootOptions(opts,'mooring-bollard'),b=batch(root,'bollard'),body=opts.material??P.cast;
 b.add('casting',lathe([[0,0],[.235,0],[.24,.018],[.236,.042],[.17,.064],[.12,.101],[.115,.205],[.146,.23],[.212,.254],[.25,.292],[.244,.322],[.20,.341],[.09,.350],[0,.350]],32),body);
 for(let k=0;k<6;k++){const a=TAU*k/6;b.add('fixings',cylinder(.016,.017,.024,6),P.bolt,[.205*Math.cos(a),.050,.205*Math.sin(a)]);}
 return b.finish();}
/** Municipal dark metal bin, front slot and actual lid. */
export function createHarborBin(opts={}){const root=rootOptions(opts,'harbor-bin'),b=batch(root,'bin'),paint=opts.material??mat('steel',[.105,.16,.18],.76,.22,.46),rectangular=opts.rectangular??true;
 if(rectangular){b.rect('body',[0,.47,0],[.42,.88,.39],paint,.022);b.rect('foot',[0,.025,0],[.45,.05,.43],P.cast,.007);b.rect('cap',[0,.946,0],[.458,.082,.435],P.paint,.015);
 b.rect('opening-shadow',[0,.818,.197],[.30,.115,.006],P.rubber,.008);b.rect('opening-lip',[0,.756,.207],[.34,.028,.04],P.paint,.006);b.rect('hinge',[0,.935,-.220],[.25,.045,.02],P.bolt,.005);
 }else{b.add('body',lathe([[0,0],[.19,0],[.20,.085],[.205,.83],[.225,.87],[.225,.94],[.195,.97],[0,.97]],24),paint);b.rect('opening-shadow',[0,.81,.206],[.22,.11,.015],P.rubber,.01);}
 return b.finish();}
// Soft anatomical silhouettes built from closed tapered limb and trunk
// forms, clothing/poses, no face identity or sourced human likenesses.
function loft(rings,sides=12){const p=[],idx=[];for(let j=0;j<rings.length;j++){const [x,y,z,rx,rz]=rings[j];for(let k=0;k<sides;k++){const a=-TAU*k/sides;p.push(x+rx*Math.cos(a),y,z+rz*Math.sin(a));}}
 for(let j=0;j<rings.length-1;j++)for(let k=0;k<sides;k++){const q=(k+1)%sides,a=j*sides+k,b=j*sides+q,c=(j+1)*sides+k,d=(j+1)*sides+q;idx.push(a,b,d,a,d,c);}
 for(const j of [0,rings.length-1]){const n=p.length/3;p.push(...rings[j].slice(0,3));for(let k=0;k<sides;k++){const q=(k+1)%sides,a=j*sides+k,b=j*sides+q;if(j===0)idx.push(n,b,a);else idx.push(n,a,b);}}
 return mesh(p,idx);}
/** Anonymous adult silhouettes. Ground origin remains stable for seated,
 * standing, walking or rod-holding fishing stance. `seatHeight` in metres
 * before root scale; face direction +Z. Variation is deterministic. */
export function createHarborPerson(opts={}){const defaultPose=opts.pose??'standing';if(!['standing','walking','seated','fishing'].includes(defaultPose))throw Error('Unknown harbor person pose');
 const height=opts.height??1.75;if(!(height>.95&&height<2.2))throw RangeError('Person height');const root=rootOptions(opts,'harbor-person'),factor=height/1.75;root.scale*=factor;const b=batch(root,'person'),rand=randFrom(root.seed),bodyWidth=.90+.19*rand(),skinColor=opts.skinColor??[.35+.15*rand(),.23+.10*rand(),.17+.075*rand()],skin=mat('default',skinColor,.80,0,.12),hair=mat('default',[.065,.047,.034],.89,0,.33);
 const coats=[[.071,.092,.115],[.13,.14,.15],[.17,.13,.09],[.09,.13,.14],[.13,.12,.15],[.16,.17,.18]],pants=[[.075,.084,.093],[.12,.116,.107],[.09,.113,.14],[.16,.155,.14]];
 const coat=mat('default',opts.coatColor??coats[Math.floor(rand()*coats.length)],.88,0,.36),pant=mat('default',opts.pantsColor??pants[Math.floor(rand()*pants.length)],.86,0,.28),shoes=mat('default',[.047,.048,.045],.78,0,.38),liner=mat('default',[.053,.06,.065],.9,0,.22);
 const seated=defaultPose==='seated',walk=defaultPose==='walking',fish=defaultPose==='fishing',seat=(opts.seatHeight??.45)/factor,hip=seated?seat+.087:.91,lean=seated?.09:walk?.032:fish?.045:.008,stance=walk?(rand()>.5?1:-1):0,coatLen=opts.coatLength??(.03+.05*rand()),headY=hip+.70,cx=(rand()-.5)*.045;
 // Jacket follows pelvis and shoulders, with a round not boxy outline.
 b.add('jacket',loft([[0,hip-coatLen,0,.146*bodyWidth,.103],[0,hip+.055,lean*.06,.186*bodyWidth,.126],[cx*.5,hip+.245,lean*.46,.172*bodyWidth,.119],[cx,hip+.415,lean*.75,.220*bodyWidth,.133],[cx,hip+.482,lean,.186*bodyWidth,.111],[cx,hip+.523,lean,.079,.069]],14),coat);
 b.orb('pelvis',[0,hip+(seated?.010:-.025),0],[.167*bodyWidth,seated?.080:.125,.12],pant,[0,0,0],12);
 for(const side of [-1,1]){
  const hx=side*.09*bodyWidth,ankle=seated?[side*.12,.10,.34+side*.025]:[side*(walk?.125:.12),.10,walk?side*stance*.205:side*.026],knee=seated?[side*.108,seat+.035,.345]:[side*(walk?.10:.112),hip*.51,walk?side*stance*.097+.057:.033],upper=[hx,hip+.02,0];
  capsule(b,'trousers',[vadd(upper,[0,.02,0]),mix(upper,knee,.16),knee,mix(knee,ankle,.63),ankle],[.066,.085,.060,.050,.037],pant,10);
  b.orb('shoes',[ankle[0],.066,ankle[2]+.066],[.057,.064,.145],shoes,[0,side*.12,0],12);
  const shoulder=[cx+side*.198*bodyWidth,hip+.435,lean*.7];let elbow,hand;
  if(seated){elbow=[side*.227,hip+.19,lean+.075];hand=[side*.115,hip+.03,.22+side*.018];}
  else if(fish){elbow=[side*.20,hip+.22,.14];hand=[side*.070,hip+.305,.34+side*.07];}
  else if(walk){elbow=[side*.242,hip+.19,lean-side*stance*.08];hand=[side*.24,hip+.012,lean-side*stance*.13];}
  else{elbow=[side*.247,hip+.19,lean+.025];hand=[side*.208,hip-.012,lean+.048];}
  capsule(b,'sleeves',[shoulder,mix(shoulder,elbow,.35),elbow,mix(elbow,hand,.78)],[.085,.071,.050,.039],coat,10);b.orb('hands',hand,[.042,.059,.030],skin,[.1,0,side*.12],10);
 }
 // Neck and hood/collar with a small head, forehead/chin and nose silhouette.
 b.add('neck',cylinder(.052,.049,.112,10),skin,[cx,hip+.538,lean]);
 b.orb('head',[cx,headY,lean+.018],[.091,.116,.091],skin,[.01,0,0],16);
 b.orb('nose',[cx,headY-.002,lean+.104],[.023,.028,.032],skin,[0,0,0],9);
 b.orb('chin',[cx,headY-.057,lean+.045],[.061,.052,.065],skin,[0,0,0],10);
 const hood=opts.hood??rand()<.40;if(hood){b.orb('hood-back',[cx,headY+.016,lean-.032],[.102,.122,.082],coat,[0,0,0],14);b.orb('hood-collar',[cx,hip+.505,lean-.032],[.101,.072,.077],liner,[0,0,0],12);}else{
  b.add('hair',parametric((u,v)=>{const a=-TAU*u,t=v*Math.PI*.5,r=Math.max(0,Math.cos(t));return[cx+.095*r*Math.cos(a),headY+.008+.114*Math.sin(t),lean+.005+.093*r*Math.sin(a)];},16,8,{wrapU:true,poleVEnd:true}),hair);
  b.orb('hair-back',[cx,headY+.028,lean-.034],[.093,.096,.073],hair,[0,0,0],12);
 }
 const cap=opts.cap??false;if(cap){b.orb('cap',[cx,headY+.078,lean+.01],[.101,.062,.105],coat,[0,0,0],12);b.orb('cap-visor',[cx,headY+.058,lean+.103],[.093,.017,.074],liner,[.05,0,0],12);}
 return b.finish();}
/** Thin fibreglass fishing rod rooted at the hand; extends forward/up. The
 * optional line is a separate slender curve (no opaque strips). */
export function createFishingRod(opts={}){const root=rootOptions(opts,'fishing-rod'),b=batch(root,'fishing'),reach=opts.reach??3.6,angle=opts.angle??.90,curve=opts.curve??.34;if(!(reach>0&&reach<10&&angle>=-.4&&angle<=1.55&&Math.abs(curve)<2))throw RangeError('Invalid fishing rod');const rod=mat('default',[.074,.089,.092],.67,0,.12);const points=[],radii=[];
 for(let i=0;i<=12;i++){const t=i/12;points.push([0,reach*Math.sin(angle)*t-curve*t*t*t,reach*Math.cos(angle)*t]);radii.push(.008*(1-t)+.0016*t);}
 b.add('rod',taperedPath(points,radii,7),rod);b.add('grip',segment(points[0],mix(points[0],points[2],.80),.015,.013,8),P.rubber);
 b.add('reel',cylinder(.034,.034,.021,12),P.bolt,[.035,-.028,.105],[0,0,Math.PI/2]);
 if(opts.line){const tip=points[points.length-1],end=opts.lineEnd??[.15,-.2,reach*Math.cos(angle)+2.2];const middle=mix(tip,end,.5);middle[1]-=.18;b.tube('line',[tip,middle,end],.00075,P.bolt,5);}return b.finish();}
/** Small ground gull or in-flight gull, generic species silhouette. */
export function createHarborGull(opts={}){const root=rootOptions(opts,'harbor-gull'),b=batch(root,'gull'),flying=(opts.pose??'standing')==='flying',rand=randFrom(root.seed),y=flying?0:.19;
 b.orb('body',[0,y,0],[.107,.097,.225],P.gullBody,[.04,0,0],12);b.orb('neck',[0,y+.045,.137],[.075,.085,.081],P.gullBody,[0,0,0],10);b.orb('head',[0,y+.104,.198],[.066,.068,.075],P.gullBody,[0,0,0],10);addSeg(b,'beak',[0,y+.103,.25],[0,y+.086,.329],.026,.004,P.beak,8);
 b.orb('tail',[0,y-.017,-.212],[.082,.031,.13],P.gullDark,[0,0,0],10);
 if(flying){for(const side of [-1,1]){const lift=.15+.06*(rand()-.5);const p=[[side*.055,y+.02,.11],[side*.25,y+lift,.045],[side*.48,y+lift*.90,-.005],[side*.63,y+lift*.42,-.10],[side*.48,y+lift*.80,-.155],[side*.25,y+lift,-.20],[side*.055,y-.014,-.13]];
 // Thin wing with actual feathered outer silhouette; double faces close shell.
 const n=p.length,vol=p.concat(p.map(q=>[q[0],q[1]-.015,q[2]])),ix=[];for(let j=1;j<n-1;j++)ix.push(0,j,j+1,n,n+j+1,n+j);for(let j=0;j<n;j++){const k=(j+1)%n;ix.push(j,k,k+n,j,k+n,j+n);}b.add('wings',mesh(vol,ix),P.gullWing);b.orb('wingtips',[side*.54,y+lift*.68,-.08],[.10,.012,.07],P.gullDark,[0,side*.35,0],8);}}
 else{for(const side of [-1,1]){b.orb('folded-wings',[side*.071,y+.01,-.043],[.043,.069,.199],P.gullWing,[0,side*.09,side*.10],12);b.orb('folded-tips',[side*.063,y-.013,-.225],[.033,.036,.10],P.gullDark,[0,side*.09,0],10);addSeg(b,'legs',[side*.047,y-.063,.02],[side*.050,.014,.026],.010,.007,P.gullLeg,6);b.orb('feet',[side*.051,.010,.051],[.022,.010,.042],P.gullLeg,[0,0,0],8);}}
 return b.finish();}
/** Navigation buoy rooted at water surface, compact float and thin signal. */
export function createHarborBuoy(opts={}){const root=rootOptions(opts,'harbor-buoy'),b=batch(root,'buoy'),base=opts.material??P.paint;
 b.add('float',lathe([[0,-.10],[.135,-.08],[.19,-.01],[.21,.08],[.17,.16],[.09,.19],[0,.19]],20),base);
 addSeg(b,'mast',[0,.13,0],[0,.82,0],.015,.009,P.paint,7);b.add('top-mark',cylinder(.04,.035,.092,10),opts.markerMaterial??P.red,[0,.777,0]);b.orb('cap',[0,.829,0],[.031,.025,.031],P.paint,[0,0,0],8);return b.finish();}
/** Red/white lifesaving ring mounted upright on a thin metal stand. */
export function createLifebuoyStand(opts={}){const root=rootOptions(opts,'lifebuoy'),b=batch(root,'lifebuoy'),y=opts.ringHeight??1.13;rCheck(y);
 b.rect('mounting-plate',[0,.016,0],[.18,.03,.17],P.paint,.006);addSeg(b,'upright',[0,.025,0],[0,y+.23,0],.026,.023,P.paint,8);
 b.add('ring',torus(.254,.055,40,9),P.red,[0,y,.051],[Math.PI/2,0,0]);
 for(let k=0;k<4;k++){const a=k*Math.PI/2+.24;b.add('stripes',parametric((u,v)=>{const phi=a+(u-.5)*.33,t=TAU*v,r=.254+.0565*Math.cos(t);return[r*Math.cos(phi),y+r*Math.sin(phi),.051+.0565*Math.sin(t)];},5,9,{wrapV:true}),P.white);}
 return b.finish();}
function rCheck(x){if(!(x>.65&&x<2))throw RangeError('Invalid lifebuoy height');}
