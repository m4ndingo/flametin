// Procedural butterfly anatomy, asset-free. Dimensions in Y-up scene units:
// thorax origin, head towards -Z, wings toward +/- X. Six jointed appendages
// are posed at given leaf contacts; this is a geometric stance, not IK,
// entomological species identification, or a biomechanical simulation.
import {mesh} from './geometry.js';
const TAU=2*Math.PI;
const vadd=(a,b)=>a.map((x,i)=>x+b[i]),vsub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,s)=>a.map(x=>x*s);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>mul(a,1/Math.max(1e-14,Math.hypot(...a)));
const mix=(a,b,t)=>a+(b-a)*t,lerp=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
function random(seed){let n=seed>>>0;return ()=>{n=(n+0x6d2b79f5)>>>0;let t=n;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
const mat=(color,roughness,grain=0)=>Object.freeze({kind:'default',color,roughness,grain,metallic:0});
export const butterflyBodyMaterials=Object.freeze({
 thorax:mat([.105,.075,.045],.73,.19), abdomen:mat([.135,.098,.064],.62,.14), head:mat([.09,.068,.045],.58,.12),
 eyes:mat([.12,.084,.057],.31,.055), chitin:mat([.105,.085,.064],.44,.085), antenna:mat([.12,.087,.052],.46,.11),
 fur:mat([.14,.095,.049],.88,.08), guardHairs:mat([.32,.22,.115],.79,.11), cream:mat([.36,.27,.15],.75,.09),
 claw:mat([.15,.102,.056],.52,.05)
});
// A row is either a welded pole or a closed ring. Winding oriented outward
// along the path; tip/root caps use actual collapsed ends, never duplicated
// zero-area faces. Combined components retain independent closed meshes.
function stitch(rows,sides,idx){
 for(let j=0;j<rows.length-1;j++)for(let k=0;k<sides;k++){
  const q=(k+1)%sides,a=rows[j][k],b=rows[j][q],c=rows[j+1][k],d=rows[j+1][q];
  if(a!==b&&b!==d&&a!==d)idx.push(a,b,d);
  if(a!==d&&d!==c&&a!==c)idx.push(a,d,c);
 }
}
function ringRow(p,pt,r,n,b,sides){
 if(r===0){const j=p.length/3;p.push(...pt);return Array(sides).fill(j);}
 return Array.from({length:sides},(_,i)=>{const a=TAU*i/sides,j=p.length/3;p.push(...vadd(pt,vadd(mul(n,r*Math.cos(a)),mul(b,r*Math.sin(a)))));return j;});
}
function appendTube(p,idx,path,radii,sides=8){
 let n;
 const rows=path.map((pt,i)=>{
  const t=norm(vsub(path[Math.min(i+1,path.length-1)],path[Math.max(0,i-1)]));
  const project=n?vsub(n,mul(t,dot(n,t))):[0,0,0];
  n=Math.hypot(...project)>1e-10?norm(project):norm(cross(Math.abs(t[1])<.9?[0,1,0]:[1,0,0],t));
  return ringRow(p,pt,radii[i],n,cross(t,n),sides);
 });
 stitch(rows,sides,idx);
}
function tube(path,radii,sides=8){const p=[],i=[];appendTube(p,i,path,radii,sides);return mesh(p,i);}
function cubic(a,b,c,d,t){const s=1-t;return a.map((x,i)=>s*s*s*x+3*s*s*t*b[i]+3*s*t*t*c[i]+t*t*t*d[i]);}
function sampleCurve(a,b,c,d,n){return Array.from({length:n+1},(_,i)=>cubic(a,b,c,d,i/n));}
function scalarCatmull(a,b,c,d,t){return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t);}
function makeProfile(knots,start,end){return z=>{
  const zz=clamp(z,start,end);
  let k=0;while(k<knots.length-2&&knots[k+1][0]<zz)k++;
  const b=knots[k],c=knots[k+1],a=knots[Math.max(0,k-1)],d=knots[Math.min(knots.length-1,k+2)],t=(zz-b[0])/(c[0]-b[0]);
  return [Math.max(0,scalarCatmull(a[1],b[1],c[1],d[1],t)),Math.max(0,scalarCatmull(a[2],b[2],c[2],d[2],t)),scalarCatmull(a[3],b[3],c[3],d[3],t)];
 };}
// Elongated organic thorax, cuticle abdomen with genuine annular pleats, and
// laterally widened head. The reference is not an input.
const Q={
 thorax:{z0:-.35,z1:.38,profile:makeProfile([[-.35,0,0,.065],[-.30,.15,.13,.04],[-.18,.238,.215,.015],[.00,.265,.245,0],[.18,.228,.215,-.04],[.30,.14,.12,-.07],[.38,0,0,-.10]],-.35,.38)},
 abdomen:{z0:.11,z1:1.04,profile:makeProfile([[.11,0,0,-.11],[.20,.17,.17,-.12],[.36,.176,.173,-.16],[.54,.159,.16,-.20],[.73,.137,.127,-.23],[.88,.103,.086,-.27],[.98,.055,.05,-.30],[1.04,0,0,-.315]],.11,1.04)},
 head:{z0:-.68,z1:-.21,profile:makeProfile([[-.68,0,0,.15],[-.63,.105,.108,.14],[-.56,.160,.165,.13],[-.45,.182,.179,.10],[-.34,.154,.144,.073],[-.25,.09,.087,.046],[-.21,0,0,.03]],-.68,-.21)}
};
function surface(name,z,a,refined=true){
 const q=Q[name],[rx,ry,cy]=q.profile(z);let shape=1+.025*Math.cos(3*a+z*9)+.016*Math.sin(5*a-z*8);
 if(name==='thorax'&&refined)shape*=1+.018*Math.sin(29*z+5*a)*Math.cos(13*a);
 if(name==='abdomen'){
  const t=(z-q.z0)/(q.z1-q.z0),phase=(t*7+.18+.042*Math.cos(a*2))*TAU;
  // Narrow troughs cut into the radial profile, retaining a connected skin.
  const groove=Math.pow(.5+.5*Math.cos(phase),refined?12:5);
  shape*=1-(refined?.11:.055)*groove+.013*Math.sin(phase);
 }
 if(name==='head'&&refined)shape*=1+.013*Math.sin(30*z+5*a)*Math.cos(9*a);
 return [rx*shape*Math.cos(a),cy+ry*shape*Math.sin(a),z];
}
function shell(name,refined){
 const q=Q[name],ns=name==='abdomen'?(refined?112:64):refined?46:32,sides=refined?40:32,p=[],idx=[],rows=[];
 for(let i=0;i<=ns;i++){
  const z=mix(q.z0,q.z1,i/ns);
  if(i===0||i===ns){const j=p.length/3;p.push(...surface(name,z,0,refined));rows.push(Array(sides).fill(j));continue;}
  rows.push(Array.from({length:sides},(_,k)=>{const j=p.length/3;p.push(...surface(name,z,TAU*k/sides,refined));return j;}));
 }
 stitch(rows,sides,idx);return mesh(p,idx);
}
function normalAt(name,z,a,refined){
 const q=Q[name],dz=.0003,da=.001;
 const daVec=vsub(surface(name,z,a+da,refined),surface(name,z,a-da,refined));
 const dzVec=vsub(surface(name,Math.min(q.z1,z+dz),a,refined),surface(name,Math.max(q.z0,z-dz),a,refined));
 return norm(cross(daVec,dzVec));
}
// Globular compound-eye envelope with a shallow staggered local hex relief.
// Not a claim that individual ommatidia/optical behavior are simulated.
function eye(side,refined){
 const p=[],i=[],rows=[],n=refined?60:34,ntheta=refined?37:22;
 const cx=side*.16,cy=.128,cz=-.535,rx=.108,ry=.139,rz=.112;
 for(let j=0;j<=ntheta;j++){
  const theta=Math.PI*j/ntheta,s=Math.sin(theta),cos=Math.cos(theta);
  if(j===0||j===ntheta){const id=p.length/3;p.push(cx,cy,cz-rz*cos);rows.push(Array(n).fill(id));continue;}
  const row=[];
  for(let k=0;k<n;k++){
   const a=TAU*(k+.3*(j%2))/n;
   const lobed=1+(refined?.006:0)*Math.sin((j+.43*k)*2.399963)*Math.cos(k*1.381);
   row.push(p.length/3);p.push(cx+rx*lobed*s*Math.cos(a),cy+ry*lobed*s*Math.sin(a),cz-rz*lobed*cos);
  }
  rows.push(row);
 }
 stitch(rows,n,i);return mesh(p,i);
}
const footXZ=Object.freeze([[-.4,-.64],[-.55,.04],[-.50,.64],[.40,-.64],[.55,.04],[.50,.64]].map(x=>Object.freeze(x)));
export function butterflyFootContacts({yLeaf=-.65,footHeight}={}){
 if(!Number.isFinite(yLeaf)||footHeight!==undefined&&typeof footHeight!=='function')throw RangeError('leaf height');
 return footXZ.map(([x,z])=>{const y=footHeight?footHeight(x,z):yLeaf;if(!Number.isFinite(y))throw RangeError('leaf function');return [x,y,z];});
}
function legPose(index,tip){
 const side=index<3?-1:1,j=index%3,[x,y,z]=tip;
 const baseZ=[-.20,.015,.22][j],base=[side*[.129,.158,.136][j],[-.123,-.164,-.168][j],baseZ];
 const knee=[side*[.30,.43,.365][j],[-.11,-.16,-.255][j],[-.40,-.06,.43][j]];
 const ankle=[side*[.36,.51,.46][j],y+.11,z+[-.018,-.015,-.035][j]];
 if(y>knee[1]-.12||y<-.95)throw RangeError('contact outside posed leg range');
 return [base,knee,ankle,tip];
}
function curvedSegment(a,b,r0,r1,steps,bulge=.016){
 const dir=vsub(b,a),ctrl1=vadd(lerp(a,b,.30),[0,bulge,.006]),ctrl2=vadd(lerp(a,b,.69),[0,bulge,.002]);
 const path=sampleCurve(a,ctrl1,ctrl2,b,steps);
 const rad=path.map((_,j)=>j===0||j===steps?0:mix(r0,r1,j/steps)*(1+.12*Math.sin(Math.PI*j/steps)));
 return tube(path,rad,10);
}
// Knee, tibia, and foot are genuinely bent; they share geometric overlap at
// the joints. Toe apex equals the leaf surface, preceding ring always above.
function legParts(index,tip,refined){
 const [base,knee,ankle,foot]=legPose(index,tip),side=index<3?-1:1;
 const femur=curvedSegment(vadd(base,[0,0,0]),vadd(knee,[side*.012,.004,.004]),.036,.025,10);
 const shin=curvedSegment(vadd(knee,[-side*.009,.020,-.006]),vadd(ankle,[side*.005,-.014,.005]),.026,.018,12,-.006);
 const kneeMesh=smallJoint(knee,.028,.022);
 const ankleMesh=smallJoint(ankle,.018,.016);
 const p=[],i=[];
 // Three tarsal taper rings + tiny distal claw. Geometric microsteps on foot.
 const path=sampleCurve(vadd(ankle,[0,.016,-.012]),lerp(ankle,foot,.35),vadd(lerp(ankle,foot,.77),[-side*.008,.028,-.016]),foot,14);
 const radii=path.map((pt,j)=>{
  if(j===0||j===path.length-1)return 0;
  let r=mix(.018,.004,j/(path.length-1))*(1-(refined?.17:.09)*Math.pow(.5+.5*Math.cos(j*Math.PI*.72),5));
  return Math.min(r,Math.max(.0007,(pt[1]-foot[1])*.60));
 });
 appendTube(p,i,path,radii,9);
 if(refined){
  // Separate paired claw branches end above the tip and never penetrate leaf.
  for(const s of [-1,1]){
   const start=vadd(lerp(ankle,foot,.73),[s*.003,.012,0]),end=vadd(foot,[s*.018,.007,0]);
   const pa=sampleCurve(start,vadd(lerp(start,end,.30),[s*.004,.007,.003]),vadd(lerp(start,end,.74),[s*.004,.006,.002]),end,6);
   appendTube(p,i,pa,pa.map((_,j)=>j===0||j===6?0:mix(.0032,.0014,j/6)),6);
  }
 }
 return {femur,shin,knee:kneeMesh,ankle:ankleMesh,foot:mesh(p,i)};
}
function smallJoint(center,r,l){
 const [x,y,z]=center,p=[],i=[],rows=[],n=12,m=10;
 for(let j=0;j<=m;j++){
  const a=Math.PI*j/m,rr=r*Math.sin(a),pt=[x,y,z-l*Math.cos(a)];
  rows.push(ringRow(p,pt,(j===0||j===m)?0:rr,[1,0,0],[0,1,0],n));
 }
 stitch(rows,n,i);return mesh(p,i);
}
function antenna(side,refined){
 const a=[side*.090,.242,-.55],b=[side*.23,.49,-.69],c=[side*.46,.65,-.79],d=[side*.68,.705,-1.02],
 path=sampleCurve(a,b,c,d,refined?36:24),n=path.length-1;
 const radii=path.map((_,i)=>{const t=i/n;if(i===0||i===n)return 0;
  return mix(.016,.008,t)+.025*Math.exp(-(((t-.895)/.095)**2));});
 return tube(path,radii,refined?11:8);
}
function proboscis(refined){
 const p=[],i=[],path=[],n=refined?43:23;
 for(let k=0;k<=n;k++){const t=k/n,a=t*TAU*1.21;const r=mix(.081,.022,t);path.push([.011*Math.sin(a),.018+r*Math.sin(a),-.638-r*Math.cos(a)]);}
 appendTube(p,i,path,path.map((_,k)=>k===0||k===n?0:mix(.015,.006,k/n)),9);
 return mesh(p,i);
}
function palp(side){return curvedSegment([side*.055,.037,-.59],[side*.071,-.048,-.675],.022,.013,10,.008);}
function makeFur(name,refined,count,seed,highlight=false){
 const q=Q[name],rng=random(seed),p=[],idx=[];let made=0;
 for(let k=0;k<count;k++){
  const z=mix(q.z0+.055,q.z1-.048,rng()),a=rng()*TAU;
  const normal=normalAt(name,z,a,refined),pt=surface(name,z,a,refined);
  // Setae are directional: longer over exposed dorsal thorax and head,
  // sparser on ventral contact side, combed towards abdomen.
  if((name==='thorax'&&normal[1]<-.42&&rng()<.61)||(name==='head'&&Math.abs(pt[0])>.105&&pt[2]<-.42))continue;
  const length=(name==='thorax'?(refined?.080:.045):name==='head'?(refined?.046:.029):(refined?.032:.019))*(.62+.77*rng())*(highlight?1.18:1);
  // Penetrating roots eliminate floating hairs.
  const start=vadd(pt,mul(normal,-.007));
  const posterior=norm(vsub([0,0,1],mul(normal,normal[2]))),around=norm(cross(normal,posterior));
  const az=norm(vadd(vadd(mul(normal,.74),mul(posterior,.58+.17*rng())),mul(around,(rng()-.5)*.19)));
  const tip=vadd(start,mul(az,length));
  const path=[start,lerp(start,tip,.19),lerp(start,tip,.45),lerp(start,tip,.73),tip];
  const rad=(highlight?.0028:.0034)*(.76+.4*rng());
  appendTube(p,idx,path,[0,rad,rad*.67,rad*.34,0],5);
  made++;
 }
 if(!made)throw Error('empty setae');return {mesh:mesh(p,idx),count:made};
}
function localSpots(name,refined){
 // Sparse tiny organic pale cuticle flecks as deformed patches below the hairs.
 const p=[],i=[];const rng=random(0x894ecc7);let n=0;
 for(const side of [-1,1]){
  const N=name==='thorax'?10:9;
  for(let j=0;j<N;j++){
   const z=name==='thorax'?mix(-.20,.20,j/(N-1)):mix(.30,.87,j/(N-1));
   const a=(side===1?0:Math.PI)+(.12+.46*rng())*(side===1?1:-1);
   const length=.022+.018*rng(),width=.091+.036*rng();
   if(j===0&&name==='abdomen')continue;
   const c=surface(name,z,a,refined),no=normalAt(name,z,a,refined),u=norm(vsub([0,0,1],mul(no,no[2]))),v=cross(no,u);
   // Small lens in local tangent plane, embedded root beneath cuticle.
   const ct=p.length/3;p.push(...vadd(c,mul(no,-.0033)));
   const row=[];const widthMetres=width*.10;
   for(let j=0;j<10;j++){let th=TAU*j/10;row.push(p.length/3);p.push(...vadd(c,vadd(mul(u,length*.52*Math.cos(th)),mul(v,widthMetres*Math.sin(th)))));}const top=p.length/3;p.push(...vadd(c,mul(no,.0014)));
   for(let j=0;j<10;j++){const next=(j+1)%10;i.push(ct,row[next],row[j],top,row[j],row[next]);}
   n++;
  }
 }return {mesh:mesh(p,i),count:n};
}
const staticCache=new Map();
function staticBody(refined){
 if(staticCache.has(refined))return staticCache.get(refined);
 const o=[['thorax',shell('thorax',refined),'thorax'],['abdomen',shell('abdomen',refined),'abdomen'],['head',shell('head',refined),'head']];
 for(const s of [-1,1]){const k=s<0?'left':'right';o.push(['eye-'+k,eye(s,refined),'eyes'],['antenna-'+k,antenna(s,refined),'antenna'],['palp-'+k,palp(s),'chitin']);}
 o.push(['proboscis',proboscis(refined),'chitin']);
 for(const [name,counts] of Object.entries({thorax:[refined?690:210,refined?255:74],head:[refined?220:70,refined?85:27],abdomen:[refined?210:60,refined?67:20]})){
  for(let q=0;q<2;q++){
   const f=makeFur(name,refined,counts[q],0x47891b+q*1328+name.length*733+name.charCodeAt(0),q===1);
   o.push([name+(q?'-guard-hairs':'-setae'),f.mesh,q?'guardHairs':'fur',{strandCount:f.count}]);
  }
 }
 // Pigment patches are optional distinct pieces; only refined state uses them.
 if(refined){for(const name of ['thorax','abdomen']){const f=localSpots(name,refined);o.push([name+'-cuticle-flecks',f.mesh,'cream',{spotCount:f.count}]);}}
 staticCache.set(refined,o);return o;
}
const defaultCache=new Map();
export function createButterflyBody({id='papilio-body',yLeaf=-.65,footHeight,revision='refined'}={}){
 if(typeof id!=='string'||!id||!['baseline','refined'].includes(revision))throw Error('body options');
 const refined=revision==='refined',feet=butterflyFootContacts({yLeaf,footHeight});
 const key=id+revision+JSON.stringify(feet);
 if(defaultCache.has(key))return defaultCache.get(key);
 const objects=[];
 const push=(part,m,material,group='anatomy',data={})=>objects.push({id:id+'-'+part,groupId:id+'-'+group,category:'animal',part,mesh:m,material:butterflyBodyMaterials[material],position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true,...data});
 for(const [part,m,matName,data] of staticBody(refined))push(part,m,matName,part.includes('hair')||part.includes('setae')?'setae':part.includes('flecks')?'cuticle-pigment':'anatomy',data);
 feet.forEach((tip,index)=>{const side=index<3?'left':'right',j=index%3,k=side+'-'+['front','middle','rear'][j],p=legParts(index,tip,refined);
  for(const [part,m] of Object.entries(p))push('leg-'+k+'-'+part,m,part==='foot'?'claw':'chitin','legs',{leg:k,contact:part==='foot'?tip:undefined});
 });
 const result={objects,feet,landmarks:{thorax:[0,0,0],head:[0,.13,-.45],abdomenTail:[0,-.315,1.04],wingRoots:[[-.23,.08,-.14],[-.23,.08,.13],[.23,.08,-.14],[.23,.08,.13]],legs:feet.map((tip,i)=>legPose(i,tip))},revision};
 if(defaultCache.size>20)defaultCache.clear();
 defaultCache.set(key,result);return result;
}
