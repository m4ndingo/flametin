// NOCTIS: original seed-controlled procedural architecture. No external assets.
import {mesh, box, sphere, cylinder, roundedBox, parametric, sweep, lathe} from '../src/geometry.js';
import {appendLeaf} from '../src/organic-geometry.js';
const TAU=Math.PI*2, clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
let seed=0x9ca8d1;const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const range=(a,b)=>a+(b-a)*rng(), pick=a=>a[Math.floor(rng()*a.length)];
const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,s)=>a.map(v=>v*s);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], norm=a=>mul(a,1/(Math.hypot(...a)||1));
const mat=(color,roughness=.7,metallic=0,grain=.4,kind='default',emissive=0)=>({color,roughness,metallic,grain,kind,emissive});
const mortar=mat([.105,.106,.10],.67,0,.92,'soil');
const paving=[[.235,.255,.27],[.28,.27,.25],[.205,.23,.265],[.32,.30,.275],[.19,.20,.205],[.235,.29,.32]].map((c,i)=>mat(c,[.18,.32,.38,.28,.16,.24][i],0,.66,'wet-rock'));
const puddle=mat([.16,.19,.22],.062,0,.22,'water');
const plaster=[[.42,.39,.33],[.34,.37,.40],[.42,.34,.27],[.31,.30,.29],[.46,.44,.38],[.34,.30,.27]].map(c=>mat(c,.83,0,.92,'aged-plaster'));
const stone=[[.33,.34,.34],[.39,.38,.34],[.29,.29,.27],[.45,.42,.36]].map(c=>mat(c,.76,0,.92,'masonry'));
const bricks=[[.29,.22,.19],[.38,.26,.23],[.25,.21,.205],[.355,.295,.25]].map(c=>mat(c,.81,0,.9,'sandstone'));
const frameWood=mat([.16,.13,.105],.72,0,.72,'wood'), shutter=mat([.14,.20,.20],.74,0,.75,'wood');
const dark=mat([.047,.063,.078],.32,.15,.25), iron=mat([.12,.14,.15],.39,.72,.68,'steel'), lead=mat([.20,.22,.225],.34,.60,.68,'steel');
const warm=mat([1,.76,.44],.23,0,.1,'emissive',2.8), cool=mat([.21,.69,.83],.31,0,.1,'emissive',1.8);
const recessed=mat([.12,.15,.17],.38,.12,.32), amberPane=mat([.34,.22,.11],.27,.12,.38,'default',.32);
const unit=box(1,1,1), sphereUnit=sphere(1,12,8), pipeUnit=cylinder(1,1,1,8), bevel=roundedBox(1,1,1,.075,1);
const groups=new Map(), lights=[];
function group(m){if(!groups.has(m))groups.set(m,{p:[],i:[],n:[]});return groups.get(m)}
const basis0=[[1,0,0],[0,1,0],[0,0,1]];
function append(g,m,pos,sc=[1,1,1],ax=basis0){
 const b=group(m), base=b.p.length/3, p=g.positions,n=g.normals;
 for(let j=0;j<p.length;j+=3){
  let v=[0,0,0],nn=[0,0,0];
  for(let k=0;k<3;k++){
   v=add(v,mul(ax[k],p[j+k]*sc[k]));
   nn=add(nn,mul(ax[k],n[j+k]/sc[k]));
  }
  b.p.push(...add(v,pos));b.n.push(...norm(nn));
 }
 for(const i of g.indices)b.i.push(i+base);
}
function block(m,x,y,z,w,h,d,beveled=false){if(Math.min(w,h,d)>.005)append(beveled?bevel:unit,m,[x,y,z],[w,h,d])}
function rod(m,a,b,r){
 const v=sub(b,a), y=norm(v),x=norm(cross(Math.abs(y[1])>.9?[0,0,1]:[0,1,0],y)),z=cross(x,y);
 append(pipeUnit,m,mul(add(a,b),.5),[r,Math.hypot(...v),r],[x,y,z]);
}
const roadY=(x,z)=>.055*Math.pow(Math.abs(x)/2.28,1.6)+.012*Math.sin(z*.58)+.007*Math.sin(x*5+z*2);
const ground=parametric((u,v)=>{let x=-2.72+5.44*u,z=11-43*v;return[x,roadY(x,z)-.065,z]},30,125);
append(ground,mortar,[0,0,0]);
// Each stone has a deliberately irregular rounded bevel, not a texture tile.
function cobble(seedAngle){
 const p=[],i=[], sides=8;
 const rings=[[-.5,.94],[-.20,1],[.36,1],[.5,.94]];
 const irregular=Array.from({length:sides},()=>range(.93,1.07));
 for(const [Y,R] of rings)for(let k=0;k<sides;k++){
  const [x,z]=[[.5,.40],[.5,-.40],[.40,-.5],[-.40,-.5],[-.5,-.40],[-.5,.40],[-.40,.5],[.40,.5]][k];
  p.push(x*R*irregular[k],Y+.05*Math.sin(k*2.7+seedAngle),z*R*irregular[k]);
 }
 for(let r=0;r<3;r++)for(let k=0;k<sides;k++){
  const a=r*sides+k,b=r*sides+(k+1)%sides,c=b+sides,d=a+sides;i.push(a,b,c,a,c,d);
 }
 const top=p.length/3;p.push(.05*Math.sin(seedAngle),.48+.04*Math.cos(seedAngle),.045*Math.cos(seedAngle));
 for(let k=0;k<sides;k++)i.push(top,3*sides+k,3*sides+(k+1)%sides);
 return mesh(p,i);
}
const cobbles=Array.from({length:9},(_,i)=>cobble(i));
for(let z=10,row=0;z>-27;z-=.37,row++){
 for(let x=-2.24+(row%2)*.164;x<2.30;x+=.328){
  const px=x+range(-.006,.006),pz=z+range(-.009,.009),angle=range(-.045,.045),h=range(.034,.074);
  const a=[[Math.cos(angle),0,-Math.sin(angle)],[0,1,0],[Math.sin(angle),0,Math.cos(angle)]];
  append(pick(cobbles),pick(paving),[px,roadY(px,pz)-h*.30,pz],[range(.305,.327),h,range(.346,.367)],a);
 }
}
// Shallow puddles naturally intersect low stone crowns, mostly along the gutter.
for(const [x,z,rx,rz] of [[-.27,4.2,.43,1.62],[.33,1.0,.56,1.29],[-.7,-2.5,.55,1.75],[.40,-6.7,.58,2.1],[-.5,-11,.38,1.4],[.08,-17,.45,1.9]]){
 const surface=parametric((u,v)=>{const a=TAU*u,r=Math.max(.001,v),q=r*(1+.095*Math.sin(a*5+z)+.045*Math.sin(a*9));return[x+rx*q*Math.cos(a),roadY(x,z)+.010+.0014*Math.sin(a*5+v*9),z+rz*q*Math.sin(a)]},40,5,{wrapU:true});
 append(surface,puddle,[0,0,0]);
}
for(const side of [-1,1]){
 const curbX=side*2.35;
 for(let z=9;z>-28;z-=.68){
  block(pick(stone),curbX,.11,z,.20,.14,.65,true);
 }
}
function aperture(side,x,z,y,w,h,door=false,kind=0){
 const face=x, sign=side, X=d=>sign*(Math.abs(face)+d);
 // Actual room void extends from wall face to dark recessed window backing.
 block(recessed,X(.27),y,z,.055,h,w);
 const trim=stone[1];
 block(trim,X(-.036),y+h/2+.065,z,.14,.13,w+.28,true);
 block(trim,X(-.036),y-h/2-.055,z,.15,.12,w+.32,true);
 for(const s of [-1,1])block(trim,X(-.018),y,z+s*(w/2+.065),.12,h+.08,.13,true);
 if(door){
  block(frameWood,X(.16),y,z,.065,h-.13,w-.13);
  for(let k=0;k<6;k++)block(shutter,X(.12),y,z-w*.36+k*w*.144,.06,h-.2,w*.11);
  append(sphereUnit,lead,[X(.065),y-.13,z+w*.33],[.04,.04,.04]);
 }else{
  block(side===-1&&z>0&&y<4?amberPane:dark,X(.19),y,z,.04,h-.19,w-.17);
  block(frameWood,X(.12),y,z,.045,h-.15,.058);
  block(frameWood,X(.12),y,z,.045,.055,w-.11);
  for(const yy of [-.27,.27])block(frameWood,X(.115),y+yy*h,z,.052,.04,w-.12);
  for(const s of [-1,1]){
   block(frameWood,X(.12),y,z+s*w*.43,.06,h-.14,.065);
   if(kind%3!==0){
    const zz=z+s*w*.75;
    block(shutter,X(-.055),y,zz,.07,h-.14,w*.43);
    for(let k=0;k<10;k++)block(frameWood,X(-.105),y-h*.40+k*h*.083,zz,.047,.035,w*.36);
   }else if(y<3.6)rod(iron,[X(.02),y-h*.43,z+s*w*.28],[X(.02),y+h*.43,z+s*w*.28],.014);
  }
  if(kind%5===0)block(kind%2?warm:cool,X(.205),y+.10,z+w*.23,.01,h*.33,w*.22);
 }
}
// Chipped masonry variants: a front polygon with irregular bevel and facets.
// A separate seed avoids changing the facade positions and openings.
const irregularBlocks=(()=>{
 const before=seed; seed=0x9fe5d1;
 const result=Array.from({length:13},()=>{
  const p=[],i=[],outline=[[-.50,-.35],[-.34,-.50],[.35,-.50],[.50,-.34],[.50,.36],[.34,.50],[-.36,.50],[-.50,.34]];
  const q=outline.map(([y,z])=>[y+range(-.065,.065),z+range(-.060,.060)]);
  for(let ring=0;ring<3;ring++){
   const x=[-.50,.13,.50][ring],r=[.93,1,.85][ring];
   for(let j=0;j<8;j++)p.push(x+(ring>0?range(-.12,.10):0),q[j][0]*r,q[j][1]*r);
  }
  for(let r=0;r<2;r++)for(let j=0;j<8;j++){const a=r*8+j,b=r*8+(j+1)%8,c=b+8,d=a+8;i.push(a,b,c,a,c,d)}
  const center=p.length/3;p.push(range(.44,.62),range(-.11,.11),range(-.11,.11));
  // front viewed along +X: positive yz cross product gives +X
  for(let j=0;j<8;j++)i.push(center,16+j,16+(j+1)%8);
  return mesh(p,i);
 });
 seed=before;return result;
})();
function facade(side,z0,length,x,variant,H){
 const sign=side, wall=plaster[variant%plaster.length], masonry=stone[variant%stone.length], X=d=>sign*(Math.abs(x)+d);
 const tiled=side===-1&&z0>-8;
 function panel(y,z,h,d){
  if(h<.005||d<.005)return;
  block(tiled?stone[2]:wall,X(.22),y,z,.44,h,d);
  if(!tiled)return;
  // Weathered contiguous irregular masonry, with actual mortar joints and thin relief.
  for(let yy=y-h/2, row=0;yy<y+h/2-.022;row++){
   const height=Math.min(range(.21,.32),y+h/2-yy);
   for(let zz=z-d/2;zz<z+d/2-.02;){
    const len=Math.min(range(.29,.50),z+d/2-zz);
    if(len>.034&&height>.035){
     const depth=range(.065,.105), pos=X(-depth*.30);
     const variant=irregularBlocks[Math.abs(Math.round(yy*173+zz*277))%irregularBlocks.length];
     append(variant,pick(stone),[pos,yy+height*.5,zz+len*.5],[depth,Math.max(.018,height-.009),Math.max(.018,len-.011)]);
    }
    zz+=len;
   }
   yy+=height;
  }
 }
 // Courses split around window/door voids, not black rectangles pasted onto front.
 const bands=[[.14,3.0],[3,5.63],[5.63,8.05]];
 for(let level=0;level<bands.length;level++){
  const [bottom,top]=bands[level], h=level===0?2.16:1.26, y=level===0?1.32:(bottom+top)/2+.05;
  let slots=level===0&&variant%2===0?[{z:z0-length*.26,w:1.0,door:true},{z:z0+length*.27,w:.78,door:false}]:[{z:z0-length*.25,w:.86,door:false},{z:z0+length*.24,w:.87,door:level===0&&variant%3===0}];
  if(level===0&&slots[1].door)slots[1].w=1.05;
  const low=y-h/2,high=y+h/2,lo=z0-length/2,hi=z0+length/2;
  panel((bottom+low)/2,z0,low-bottom,length);
  panel((high+top)/2,z0,top-high,length);
  let edge=lo;
  for(let j=0;j<slots.length;j++){
   const q=slots[j],l=q.z-q.w/2,r=q.z+q.w/2;
   panel(y,(edge+l)/2,h,l-edge);
   aperture(side,x,q.z,y,q.w,h,q.door,variant+level+j);
   edge=r;
  }
  panel(y,(edge+hi)/2,h,hi-edge);
  block(masonry,X(-.035),top,z0,.14,.13,length,true);
 }
 panel((H+8.05)/2,z0,H-8.05,length);
 block(masonry,X(-.025),.24,z0,.16,.29,length,true);
 block(masonry,X(-.075),H-.16,z0,.27,.18,length+.07,true);
 // Corner quoins and irregular exposed masonry near the wet stone base.
 for(const s of [-1,1])for(let y=.45,k=0;y<H-.3;y+=.42,k++){
  block(stone[(variant+k)%stone.length],X(-.055),y,z0+s*(length/2-(k%2?.13:.22)),.15,.39,k%2?.23:.39,true);
 }
 for(let k=0;k<(tiled?0:12);k++){
  const z=z0+range(-length*.47,length*.47),y=range(.40,2.43);
  // Brick patches restricted to pier zones between openings.
  if(Math.abs(z-z0)<.42||Math.abs(z-z0)>length*.43)block(pick(bricks),X(-.003),y,z,.017,range(.11,.18),range(.18,.36),true);
 }
 // Eaves/roof edges; no sky plane assets.
 block(stone[2],X(.61),H+.09,z0,1.45,.17,length+.14);
 block(iron,X(-.11),H+.10,z0,.15,.105,length+.10);
 // Downpipes at façade joins and elbows at ground.
 const dz=z0+length*.42, px=X(-.15);
 rod(lead,[px,.38,dz],[px,H-.24,dz],.052);
 rod(lead,[px,H-.24,dz],[X(.02),H-.02,dz],.052);
 rod(lead,[px,.4,dz],[X(-.26),.22,dz+.13],.052);
 for(let yy=1.2;yy<H-1;yy+=2.2)block(iron,px,yy,dz,.125,.065,.13);
 // Balconettes at selected windows.
 if(variant%3===1){
  const zz=z0-length*.25;block(masonry,X(-.31),5.65,zz,.63,.115,1.25,true);
  for(let k=0;k<6;k++)rod(iron,[X(-.58),5.72,zz-.54+k*.217],[X(-.58),6.48,zz-.54+k*.217],.014);
  rod(iron,[X(-.58),6.48,zz-.60],[X(-.58),6.48,zz+.60],.022);
 }
}
for(const side of [-1,1])for(let i=0;i<8;i++){
 const z=8-i*4.65,H=range(8.7,10.6),x=side*(2.45+range(-.07,.15));
 facade(side,z,4.67,x,i+(side===1?2:0),H);
}
// Several grounded wall lanterns, each with a small emissive source and a co-located punctual light.
function lantern(side,z,y,isCool=false){
 const x=side*2.36, towards=-side, X=d=>x+towards*d, lightMat=isCool?cool:warm;
 block(iron,X(-.04),y+.02,z,.11,.44,.20,true);
 rod(iron,[X(.04),y+.17,z],[X(.39),y+.4,z],.031);
 rod(iron,[X(.39),y+.4,z],[X(.52),y+.25,z],.031);
 const px=X(.52), w=.24,h=.30;
 append(lathe([[0,0],[.255,0],[.24,.035],[.06,.16],[0,.19]],4),iron,[px,y+.20,z],[1,1,1],[[.7071068,0,-.7071068],[0,1,0],[.7071068,0,.7071068]]);
 append(sphereUnit,iron,[px,y+.40,z],[.045,.055,.045]);
 block(iron,px,y-.19,z,.29,.060,.29,true);
 append(sphereUnit,lightMat,[px,y,z],[.095,.155,.095]);
 // A wrought-iron scroll supports each lantern; visible curved metal, not a decal.
 const spiral=Array.from({length:18},(_,i)=>{const a=i/17*TAU*1.12,r=.095*(1-i/21);return[X(.23+r*Math.cos(a)),y+.16+r*Math.sin(a),z]});
 append(sweep(spiral,.013,6),iron,[0,0,0]);
 for(const dx of [-1,1])for(const dz of [-1,1])rod(iron,[px+dx*w*.5,y-.18,z+dz*w*.5],[px+dx*w*.65,y+.19,z+dz*w*.65],.014);
 // The roof is opaque metal; the point is displaced into the open alley below it.
 lights.push({position:[X(.75),y-.075,z],color:isCool?[.23,.72,.95]:[1,.75,.46],intensity:isCool?10.5:9.5});
}
lantern(-1,5.0,2.40);lantern(1,3.0,2.76);lantern(-1,-3.3,2.58);lantern(1,-8.1,2.52,true);lantern(-1,-13,2.62);lantern(1,-18.0,2.58);lantern(-1,-19.8,2.35);
// Weathered masonry arch at the end; a real opening reveals further alley geometry.
const endZ=-14.3, archR=1.38, archY=2.15, outerR=archR+.35;
for(let k=0;k<15;k++){
 const a=k*Math.PI/15,b=(k+1)*Math.PI/15;
 const p=[],idx=[];
 for(const z of [endZ-.38,endZ+.38])for(const r of [archR,outerR])for(const angle of [a+.006,b-.006])p.push(r*Math.cos(angle),archY+r*Math.sin(angle),z);
 idx.push(0,1,3,0,3,2,4,6,7,4,7,5,0,4,5,0,5,1,2,3,7,2,7,6,0,2,6,0,6,4,1,5,7,1,7,3);
 append(mesh(p,idx),stone[k%4],[0,0,0]);
}
for(let s of [-1,1])for(let y=.20;y<archY;y+=.30)block(stone[(Math.floor(y*4))%4],s*(archR+.16),y,endZ,.32,.28,.78,true);
// Course-by-course stone fill outside the circular arch; actual opening is visible.
// Opening radius evaluated at the lower course boundary prevents block intrusion.
for(let y=.20,row=0;y<5.38;y+=.26,row++){
 const inner=y<archY?outerR:y-archY<outerR?Math.sqrt(Math.max(0,outerR**2-(y-archY)**2)):0;
 for(const sign of [-1,1])for(let x=inner;x<2.58;){
  const L=Math.min(range(.29,.47),2.58-x);
  if(L>.04)block(pick(stone),sign*(x+L*.5),y+.12,endZ,.98*L,.242,.57,true);
  x+=L;
 }
}
for(const x of [-2.08,-1.03,0,1.03,2.08])block(stone[1],x,5.63,endZ,.60,.54,.64,true);
// The gateway opens into a second atmospheric lane, not a closed dark door.
block(plaster[2],0,4.4,-40,5.7,8.8,.55);
for(const side of [-1,1]){
 const xx=side*2.7;
 block(plaster[side===1?1:3],xx,3.8,-33,.53,7.6,13);
 for(let z=-28;z>-39;z-=2.2){
  block(dark,side*2.42,1.56,z,.055,2.38,.69);
  block(dark,side*2.42,4.38,z,.055,1.45,.60);
  block(stone[1],side*2.38,3.0,z,.13,.11,.82);
 }
}
block(mortar,0,-.045,-34,5.4,.08,14);
block(warm,-1.7,2.7,-32.5,.15,.25,.12,true);
block(cool,1.72,2.7,-36,.14,.22,.11,true);
// Potted foliage and a couple of modest hanging vine sprays.
const clay=mat([.30,.225,.16],.65,0,.82,'sandstone'), plantSoil=mat([.11,.085,.055],.9,0,.85,'soil');
const greens=[[.18,.32,.12],[.29,.42,.14],[.22,.37,.16]].map(c=>mat(c,.62,0,.3,'leaf'));
const leafBatches=greens.map(()=>({p:[],i:[]}));
for(const [x,z,H] of [[-2.03,2.28,.72],[2.04,-.85,.88],[-2.08,-5.7,.67],[2.05,-10,.6],[-2.04,-17.5,.52]]){
 const y=roadY(x,z)+.10, r=.23;
 append(lathe([[0,0],[r*.67,0],[r*.89,.08],[r,.34],[r*1.03,.39],[r*.87,.41],[r*.82,.36],[0,.35]],12),clay,[x,y,z]);
 append(cylinder(r*.82,r*.82,.027,12),plantSoil,[x,y+.354,z]);
 for(let j=0;j<15;j++){
  const a=j*2.399+range(-.3,.3), L=range(.55,1)*H, base=[x,y+.36,z], end=add(base,[Math.cos(a)*L*.42,L*.71,Math.sin(a)*L*.42]);
  rod(frameWood,base,end,.009);
  for(let k=0;k<9;k++){
   const t=.26+k*.087, p=add(base,mul(sub(end,base),t)), aa=a+(k%2?1.06:-1.06);
   appendLeaf(leafBatches[(j+k)%3],p,[Math.cos(aa),range(-.16,.5),Math.sin(aa)],range(.12,.21),range(.031,.058),{segments:3,curve:.14,fold:.25,seed:j*100+k});
  }
 }
}
for(const [side,z,y] of [[1,1.65,4.44],[1,-2.0,4.86],[-1,-7.2,5.8]]){
 const x=side*2.25;
 block(clay,x,y+.05,z,.26,.25,.58,true);
 for(let j=0;j<7;j++){
  const zz=z+range(-.24,.24),L=range(.55,1.15),p=[x,y-.08,zz],q=[x-side*.06,y-L,zz+range(-.1,.1)];
  rod(frameWood,p,q,.008);
  for(let k=0;k<12;k++){
   const t=k/12,b=add(p,mul(sub(q,p),t)),a=k*2.4+j;
   appendLeaf(leafBatches[(k+j)%3],b,[-side*.6,-.4,Math.sin(a)],range(.09,.17),range(.025,.048),{segments:3,curve:.18,seed:j*100+k});
  }
 }
}
leafBatches.forEach((b,i)=>append(mesh(b.p,b.i),greens[i],[0,0,0]));
// Sagging overhead cables and a narrow drain at the curb.
for(const [z,y] of [[2.3,5.1],[-6.3,4.85],[-15,5.6]]){
 const path=Array.from({length:15},(_,i)=>{const u=i/14;return[-2.37+4.74*u,y-.50*Math.sin(Math.PI*u),z+.12*Math.sin(Math.PI*u)]});
 append(sweep(path,.014,5),iron,[0,0,0]);
}
const objects=Array.from(groups,([material,b])=>({mesh:mesh(b.p,b.i,b.n),material,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}));
export const film={
 id:'noctis',hasLocalLights:true,title:'NOCTIS · El callejón de lluvia',description:'Un callejón antiguo después de la lluvia. Adoquines, fachadas perforadas, faroles y charcos calculados por código.',duration:10,fps:24,
 frame(t){
  const u=clamp(t/10,0,1);
  return {objects,lights,camera:{eye:[-.25+.11*Math.sin(u*Math.PI),1.63,7.0-2.6*u],target:[.10,1.65,-13],fov:67,near:.06,far:90},time:t,shadowRadius:28,
   sun:{direction:[-.32,.38,-.88],color:[.45,.63,.94],intensity:.36},
   environment:{skyTop:[.09,.17,.34],skyHorizon:[.19,.30,.49],fogColor:[.15,.22,.34],fogDensity:.014,ambient:.50,exposure:1.20}};
 },
 cues:[{start:0,end:3.3,es:'Adoquines irregulares mediante perfiles poligonales biselados.',en:'Irregular cobbles from beveled polygon profiles.',formula:'P(k,r)=Rᵣ·C(k)+δ(k,r)'},{start:3.3,end:6.7,es:'Huecos reales, jambas, persianas y arcos en las fachadas.',en:'Real apertures, jambs, shutters and arches in façades.',formula:'R(θ)=c+r(cosθ,sinθ)'},{start:6.7,end:10,es:'Luz puntual y reflexión sobre superficies mojadas.',en:'Point lighting and reflection on wet surfaces.',formula:'E ∝ I/d²'}]
};
export const noctis=film;
export default film;
