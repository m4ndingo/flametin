// Original, asset-free example productions. All time-dependent transforms are deterministic.
// The same immutable mesh objects are shared by all instances and frames.
import { box, sphere, cylinder, torus, plane, parametric, mesh, fbm, roundedBox, lathe, rock as proceduralRock } from '../src/geometry.js';
import { silvae } from './silvae-parity-active.js';

const PI = Math.PI, TAU = 2*PI;
const mat = (color, roughness=.6, metallic=0, grain=0, emissive=0, kind=undefined) =>
  ({color,roughness,metallic,grain,emissive,...(kind?{kind}:{})});
const instance = (mesh, material, position=[0,0,0], rotation=[0,0,0], scale=[1,1,1], castShadow=true) =>
  ({mesh,material,position,rotation,scale,castShadow});
const camera = (eye,target,fov=38,near=.1,far=220) => ({eye,target,fov,near,far});
const ease = t => {t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};
const mix = (a,b,t) => a+(b-a)*t;
const mix3 = (a,b,t) => a.map((v,i)=>mix(v,b[i],t));
function seedRandom(seed) {
  let n=seed>>>0;
  return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
}
const unitBox=box(1,1,1), unitSphere=sphere(1,24,16), rock=sphere(1,7,5);
const pipe=cylinder(1,1,1,24), cone=cylinder(0.06,1,1,12), ring=torus(1,.08,64,10);
const rod=(a,b,width,material,mesh=pipe)=>{
  const d=b.map((v,i)=>v-a[i]), len=Math.hypot(...d);
  // Rotation from +Y to the rod; all sample rods lie in XY or YZ.
  const rx=0;
  const rz=Math.atan2(-d[0],d[1]);
  return instance(mesh,material,a.map((v,i)=>(v+b[i])/2),[rx,0,rz],[width,len,width]);
};

// ALTA: a weathered, stratified desert, with a riveted observatory built in place.
const sand=mat([.58,.40,.25],.89,0,.8,0,'sand'), stone=mat([.37,.22,.15],.9,0,.78,0,'stone');
const chalk=mat([.80,.65,.46],.82,0,.58,0,'sandstone'), iron=mat([.23,.29,.30],.35,.72,.44,0,'steel');
const brass=mat([.72,.42,.18],.29,.70,.41,0,'brass');
const glow=mat([1,.65,.29],.36,.1,0,1.8,'emissive');
const floor=mat([.48,.33,.23],.81,0,.55,0,'sandstone');
// Keep the metadata import cheap for every unrelated viewer. Compute the exact
// procedural geometry only on ALTA's first frame; preserve shared mesh IDs.
let landscapeFrameCache;
function landscapeFrame(t){
  const draw=landscapeFrameCache??(landscapeFrameCache=buildLandscapeFrame());
  return draw(t);
}
function buildLandscapeFrame(){
const landscapeObjects=[];
const lr=seedRandom(22471);
// One continuous landscape: a meandering low valley, eroded flat-topped buttes
// and multiple scales of signed fractal noise. No repeated mountain mesh.
const summits=[[-24,-12,16,19,13],[-17,-36,12,17,14],[-29,-57,16,19,19],
 [12,-50,17,14,15],[29,-38,18,14,12],[23,-10,11,12,9],[-8,-65,11,12,12],
 [8,-78,18,19,15],[-39,4,13,16,13],[37,2,12,15,12],[-53,-35,16,25,17],
 [49,-52,17,14,19],[-52,-77,23,15,24],[44,-81,20,19,21]];
const sculptedSummits=new Set([0,1,4,5]);
function hillHeight(x,z,excludeSculpted=false){
  const axis=1.6*Math.sin(z*.09);
  const channel=Math.abs(x-axis);
  const open=ease((channel-4.1)/5.5);
  const wav=fbm(x*.15,z*.15,4,72), n=fbm(x*.044,z*.044,5,392);
  const ripple=.13*(fbm(x*.85,z*.76,4,118)-.5)+.055*(fbm(x*1.7,z*1.5,3,383)-.5);
  let ground=.05+(.19*wav+.11*Math.sin(z*.51+x*.8))*open+ripple*(.25+.75*open);
  let elev=0;
  for(let i=0;i<summits.length;i++){
    if(excludeSculpted&&sculptedSummits.has(i))continue;
    const [cx,cz,rx,rz,H]=summits[i];
    const d=Math.hypot((x-cx)/rx,(z-cz)/rz)+.21*fbm(x*.09,z*.09,4,41+i)+.20*(fbm(x*.22,z*.22,4,849+i)-.5);
    const bluff=1-ease((d-.30)/.96);
    elev=Math.max(elev,H*bluff);
  }
  // Narrow erosion grooves, broad weathered strata and broken ridge-lines.
  if(elev>0){
    // Gentle sediment shelves: d(height)/d(elev) stays positive for this
    // component, unlike the former tanh waveform that reversed steep slopes.
    const terrace=.12*Math.sin(elev*1.95+.65*wav)+.035*Math.sin(elev*3.6+1.25*wav);
    const erosion=(1.5*(fbm(x*.32,z*.32,4,561)-.5)+.72*(fbm(x*.45,z*.12,5,471)-.5)+.52*(fbm(x*.85,z*.85,3,191)-.5))*Math.min(3.2,elev*.27);
    ground+=open*(Math.max(0,elev + terrace+erosion+1.50*n*ease(elev/4)));
  }
  return ground-.17;
}
const terrainBands=[
 mat([.58,.39,.25],.91,0,.82,0,'weathered-rock'),
 mat([.49,.28,.16],.94,0,.86,0,'weathered-rock'),
 mat([.65,.43,.27],.93,0,.78,0,'weathered-rock'),
 mat([.45,.29,.21],.95,0,.68,0,'weathered-rock'),
 mat([.70,.47,.30],.88,0,.68,0,'weathered-rock')
];
const terrainBase=plane(126,148,280,320,(x,z)=>hillHeight(x,z-28,true));
// Single continuous mesh with original vertex normals; exactly the same geometry
// on either side of the material boundary. Two high-level semantic surfaces.
const lowFaces=[],cliffFaces=[];
for(let i=0;i<terrainBase.indices.length;i+=3){
 const a=terrainBase.indices[i],b=terrainBase.indices[i+1],c=terrainBase.indices[i+2];
 const y=(terrainBase.positions[a*3+1]+terrainBase.positions[b*3+1]+terrainBase.positions[c*3+1])/3;
 (y<.85?lowFaces:cliffFaces).push(a,b,c);
}
landscapeObjects.push(instance(mesh(terrainBase.positions,lowFaces,terrainBase.normals),mat([.49,.32,.225],.94,0,1,0,'sand'),[0,0,-28],[0,0,0],[1,1,1],false));
landscapeObjects.push(instance(mesh(terrainBase.positions,cliffFaces,terrainBase.normals),mat([.43,.28,.20],.95,0,1,0,'weathered-rock'),[0,0,-28],[0,0,0],[1,1,1],true));
// True layered cliff geometry. Each height samples the inverse of the former
// smooth mesa profile and adds broad sediment shelves and weathered fractures.
// Unlike a heightfield, these parametric walls can contain genuine overhangs.
function inverseEase(y){let a=0,b=1;for(let i=0;i<16;i++){const m=(a+b)/2;if(ease(m)<y)a=m;else b=m;}return (a+b)/2;}
function layeredMesa(id){
 const [cx,cz,rx,rz,H]=summits[id], layers=80;
 const contour=Array.from({length:layers+1},(_,i)=>.20+.96*inverseEase(1-i/layers));
 const m=parametric((u,v)=>{
   const a=-u*TAU,ca=Math.cos(a),sa=Math.sin(a);
   // Last section caps the buttress with a broad, naturally uneven plateau.
   const wall=Math.min(1,v/.94), k=Math.min(layers-1,Math.floor(wall*layers)),q=wall*layers-k;
   const h=mix(0,H,wall);
   const main=mix(contour[k],contour[k+1],q);
   const azimuth=fbm(ca*2.8+id*11,sa*2.8+4,4,801+id);
   const ridge=1+.16*(azimuth-.5)+.11*Math.sin(a*7+id)+.025*Math.sin(a*19+2*wall);
   const fracture=.035*(fbm(ca*9+wall*1.1,sa*9+wall*3.4,4,id+239)-.5);
   const layerHeight=h+.18*Math.sin(a*6+id)+.09*Math.sin(a*13+2*wall);
   // Harder caprock protrudes; recesses weather below it. Vary layer spacing.
   // Shelf relief in fraction of mesa radius: <.22m typical, not meter-scale blades.
   const bed=.009*Math.tanh(2.5*Math.sin(layerHeight*1.8+.23*Math.sin(layerHeight*.98)))+
    .004*Math.tanh(2.1*Math.sin(layerHeight*4.1+1.6))+
    .002*Math.sin(layerHeight*7.9+3.1*azimuth);
   const skirt=.095*Math.pow(1-wall,7);
   const cap= v>.94 ? Math.max(0,1-(v-.94)/.06):1;
   const r=(main*ridge+bed+fracture*Math.sin(PI*wall)+skirt)*cap;
   const x=cx+rx*r*ca,z=cz+rz*r*sa;
   const axis=1.6*Math.sin(z*.09), open=ease((Math.abs(x-axis)-4.1)/5.5);
   const noisy=.66*(fbm(ca*7+h*.35,sa*7+h*.37,3,id+721)-.5);
   const top=(v>.94?.42*Math.sin(PI*(v-.94)/.06):0);
   return [x,open*(h+noisy*ease(wall*7)*cap+top)-.36,z];
 },144,100,{wrapU:true,poleVEnd:true});
 return m;
}
for(const id of sculptedSummits){
 const color=id===0?[.42,.26,.18]:id===1?[.43,.30,.22]:id===4?[.47,.31,.21]:[.45,.29,.20];
 landscapeObjects.push(instance(layeredMesa(id),mat(color,.96,0,1,0,'weathered-rock'),[0,0,0],[0,0,0],[1,1,1],true));
}
// Wind-carved stones with uniquely irregular outlines, scattered at several scales.
// Boulders use closed mounds, asymmetrical flat fracture faces and layered relief.
function weatheredRock(s){
  // Closed welded procedural rock, avoids the former collapsed latitude poles.
  return proceduralRock(s,3);
}
const stones=Array.from({length:6},(_,i)=>weatheredRock(187+i*131));
for(let i=0;i<155;i++){
  const x=(lr()-.5)*51,z=(lr()-.5)*60-8;
  if((Math.abs(x)<2.5&&z>-13)||(x*x+(z+6)**2<24)||hillHeight(x,z)>.85)continue;
  const r=.06+Math.pow(lr(),3)*1.35;
  landscapeObjects.push(instance(stones[i%6],i%4?terrainBands[1+i%4]:stone,
   [x,hillHeight(x,z,true)+r*.14,z],[.12*(lr()-.5),lr()*TAU,.18*(lr()-.5)],
   [r*(1.2+lr()),r*(.45+lr()*.8),r*(.7+lr()*.7)],r>.30));
}
// Small angular clasts and gravel clustered where runoff exits the canyon.
// Use the same four meshes and seeded placement, with no imported assets.
const gr=seedRandom(264897);
for(let i=0;i<190;i++){
 const x=(gr()-.5)*18,z=10-gr()*29;
 if((Math.abs(x)<1.9&&z>-3)||(x*x+(z+6)**2<21)||hillHeight(x,z)>.55)continue;
 const r=.021+Math.pow(gr(),2)*.11;
 landscapeObjects.push(instance(stones[i%6],terrainBands[i%5],[x,hillHeight(x,z,true)+r*.14,z],
 [gr()*.3,gr()*TAU,.2*gr()],[r*(.8+gr()),r*.5,r*(.7+gr())],false));
}
const fr=seedRandom(8253);
for (let i=0;i<55;i++){
 const x=(i%2===0?-1:1)*(6.6+fr()*10.5),z=-16+fr()*22;
 const h=hillHeight(x,z,true);
 if(hillHeight(x,z)>.65)continue;
 const r=.08+Math.pow(fr(),1.7)*.4;
 landscapeObjects.push(instance(stones[i%6],terrainBands[i%5],[x,h+r*.02,z],
 [fr()*.2,fr()*TAU,.2*fr()],[r*(.8+fr()),r*.65,r*(.8+fr())],true));
}
// Architectural sweep: blocks with broken corners, layered stone plinths, paved
// radial apron, columns, structural ribs, and an engineered metallic gimbal.
function chamferBlock(w,h,d,c=.055){
  // Exact outer dimensions, rounded/chipped edge variants with geometric wear.
  const bounded=Math.min(c,Math.min(w,h,d)*.33);
  const piece=roundedBox(w,h,d,bounded,2), p=Float32Array.from(piece.positions);
  // Fine edge perturbation is periodic in object coordinates and not a texture.
  for(let i=0;i<p.length;i+=3){
   const x=p[i],y=p[i+1],z=p[i+2];
   const edge=(fbm(x*7+y*9,z*7+y*5,3,622)-.5)*Math.min(.018,bounded*.36);
   for(let j=0;j<3;j++)p[i+j]+=piece.normals[i+j]*edge;
  }
  return mesh(p,piece.indices,piece.normals);
}
function hoopSection(radius,width,depth,segments=72){
  // rectangular cross-section circular band; rounded corners approximate machining bevel.
  const bevel=Math.min(.025,width*.24,depth*.24);
  const profile=[[-width*.5+bevel,-depth*.5], [width*.5-bevel,-depth*.5],
   [width*.5,-depth*.5+bevel],[width*.5,depth*.5-bevel],
   [width*.5-bevel,depth*.5],[-width*.5+bevel,depth*.5],
   [-width*.5,depth*.5-bevel],[-width*.5,-depth*.5+bevel],[-width*.5+bevel,-depth*.5]];
  return parametric((u,v)=>{const a=u*TAU,p=v*8,j=Math.min(7,Math.floor(p)),q=p-j,[r,z]=mix3([...profile[j],0],[...profile[j+1],0],q);return [(radius+r)*Math.cos(a),(radius+r)*Math.sin(a),z];},segments,8,{wrapU:true,wrapV:true});
}
const baseTower=lathe([[0,-.5],[.985,-.5],[1,-.38],[1,.38],[.985,.5],[0,.5]],128), paving=chamferBlock(1.52,.19,.57,.035);
const pillar=chamferBlock(.41,2.1,.55,.055), pillarBlock=chamferBlock(.41,.405,.55,.038), columnCap=chamferBlock(.55,.18,.66,.035);
const rivet=cylinder(.027,.027,.038,9), plate=chamferBlock(.22,.072,.10,.018);
const primaryHoop=hoopSection(2.17,.25,.31,96), outerRib=hoopSection(2.335,.055,.22,96);
const innerHoop=hoopSection(2.04,.135,.17,96), gimbalRib=hoopSection(1.46,.12,.17,64);
const primaryRim=mat([.49,.36,.25],.40,.74,.46,0,'copper'), paleStone=mat([.69,.55,.36],.76,0,.73,0,'sandstone');
landscapeObjects.push(instance(baseTower,stone,[0,-.015,-6],[0,0,0],[4.4,.48,4.4]));
landscapeObjects.push(instance(baseTower,floor,[0,.195,-6],[0,0,0],[4.2,.15,4.2]));
landscapeObjects.push(instance(baseTower,paleStone,[0,.36,-6],[0,0,0],[3.95,.19,3.95]));
landscapeObjects.push(instance(baseTower,stone,[0,.48,-6],[0,0,0],[3.63,.18,3.63]));
landscapeObjects.push(instance(baseTower,chalk,[0,.605,-6],[0,0,0],[3.72,.085,3.72]));
// Individual approach blocks with gentle settle into the earth and hairline seams.
for(let i=0;i<13;i++)for(let side of [-1,1]){
  const z=6-i*.73, x=side*.82;
  landscapeObjects.push(instance(paving,i%3?floor:paleStone,[x,hillHeight(x,z,true)+.13,z],[0,.006*side*Math.sin(i),0],[1,1,1]));
}
// Stone voussoirs around outer apron.
for(let i=0;i<32;i++){
 const a=i*TAU/32;
 landscapeObjects.push(instance(columnCap,i%4?floor:paleStone,[4.10*Math.cos(a),.31,-6+4.10*Math.sin(a)],[0,-a,0],[.64,1,.91],false));
}
for(let i=0;i<8;i++){
  const a=i*TAU/8, x=3*Math.cos(a),z=-6+3*Math.sin(a);
  for(let j=0;j<5;j++){
    const jitter=.009*Math.sin(j*2.3+i*5.7), dy=-.84+j*.42;
    landscapeObjects.push(instance(pillarBlock,j%3===0?chalk:paleStone,[x+jitter,1.67+dy,z+jitter*.5],[0,-a+.009*Math.sin(j+i),0]));
  }
  landscapeObjects.push(instance(columnCap,stone,[x,.74,z],[0,-a,0],[1.21,.95,1.18]));
  landscapeObjects.push(instance(columnCap,brass,[x,2.77,z],[0,-a,0],[1,.65,1]));
  landscapeObjects.push(instance(columnCap,iron,[x,2.65,z],[0,-a,0],[1.06,1.12,1.07]));
  landscapeObjects.push(instance(unitSphere,mat([1,.74,.42],.24,.05,0,2.2,'emissive'),[x,2.92,z],[0,0,0],[.075,.075,.075],false));
}
// Main gimbal: physically supported by two symmetrical stone piers and metal brackets.
for(let side of [-1,1]){
 const x=side*1.52;
 landscapeObjects.push(instance(chamferBlock(.58,1.75,.9,.09),stone,[x,1.47,-6.25]));
 landscapeObjects.push(instance(chamferBlock(.65,.24,.98,.05),iron,[x,2.30,-6.15]));
 landscapeObjects.push(rod([x,.88,-5.70],[side*2.06,2.45,-5.70],.13,primaryRim));
 landscapeObjects.push(instance(pipe,brass,[side*2.17,3,-6],[0,0,PI/2],[.24,.49,.24]));
 for(let i=0;i<5;i++)landscapeObjects.push(instance(unitBox,iron,[x,1+i*.24,-5.79],[0,0,0],[.50,.055,.08]));
}
landscapeObjects.push(instance(chamferBlock(2.54,.6,1.7,.095),iron,[0,.91,-6]));
landscapeObjects.push(instance(chamferBlock(1.8,.29,1.2,.05),brass,[0,1.27,-6]));
landscapeObjects.push(instance(primaryHoop,primaryRim,[0,3,-6]));
landscapeObjects.push(instance(outerRib,iron,[0,3,-5.93]));
landscapeObjects.push(instance(innerHoop,brass,[0,3,-5.74]));
landscapeObjects.push(instance(torus(2.04,.020,96,7),glow,[0,3,-5.64],[PI/2,0,0], [1,1,1],false));
for(let i=0;i<64;i++){
  const a=i*TAU/64, c=Math.cos(a),s=Math.sin(a);
  landscapeObjects.push(instance(rivet,i%4?brass:iron,[2.17*c,3+2.17*s,-5.82],[PI/2,0,0],[1,1,1],false));
  if(i%4===0)landscapeObjects.push(instance(plate,iron,[2.25*c,3+2.25*s,-5.817],[0,0,a],[1,1,1],false));
}
const aperture=sphere(.72,48,30);
function drawLandscapeFrame(t){
  const u=t/10;
  const moving=[
    instance(aperture,mat([.22,.47,.57],.12,.64,.31,0,'orb'),[0,3,-5.88],[0,.6*t,.17],[1,1,1]),
    instance(ring,mat([1,.70,.27],.27,.1,0,3.8,'emissive'),[0,3,-5.86],[PI/2+.23+t*.16,.40*t,0],[1.14,1.14,1.14],false),
    instance(gimbalRib,brass,[0,3,-5.93],[-.35+t*.09,0,t*.32],[1,1,1])
  ];
  const eye=u<.45?mix3([7,3.4,11],[3.2,2.1,3],ease(u/.45)):
    mix3([3.2,2.1,3],[-1.2,3.15,-1.0],ease((u-.45)/.55));
  return {objects:[...landscapeObjects,...moving],camera:camera(eye,[0,2.3,-6],43),time:t,shadowRadius:12,
    sun:{direction:[-.78,.51,.22],color:[1,.82,.62],intensity:2.9},
    environment:{skyTop:[.20,.36,.56],skyHorizon:[.80,.60,.39],fogColor:[.64,.45,.32],fogDensity:.014,ambient:.38,exposure:.96}};
}

 return drawLandscapeFrame;
}

// KINEMA: brass crank-slider assembly with closed-loop linkage constraints.
const steel=mat([.65,.73,.77],.32,.68,.14);
const dark=mat([.26,.34,.40],.60,.28,.10);
const copper=mat([.82,.46,.23],.35,.63,.14);
const gold=mat([.95,.72,.36],.30,.65,.08);
const cream=mat([.56,.59,.63],.73,.12,.04);
const mechanismObjects=[
  instance(unitBox,dark,[0,-2.14,-.4],[0,0,0],[14,.25,6]),
  instance(unitBox,cream,[0,-2.3,-.4],[0,0,0],[30,.2,30],false),
  instance(unitBox,dark,[.4,0,-1.05],[0,0,0],[9,4.0,.38]),
  instance(unitBox,steel,[1.55,0,-.73],[0,0,0],[4.8,1.22,.16]),
  instance(unitBox,dark,[1.55,0,-.61],[0,0,0],[4.55,.72,.10]),
  instance(unitBox,steel,[2.1,.64,.06],[0,0,0],[4.5,.18,.28]),
  instance(unitBox,steel,[2.1,-.64,.06],[0,0,0],[4.5,.18,.28]),
  instance(pipe,steel,[-2.15,0,-.52],[PI/2,0,0],[1.52,.32,1.52]),
  instance(ring,dark,[-2.15,0,-.29],[PI/2,0,0],[1.38,1.38,1.38])
];
for(let i=0;i<16;i++){
  let a=i*TAU/16;
  mechanismObjects.push(instance(pipe,gold,[-2.15+1.65*Math.cos(a),1.65*Math.sin(a),-.77],[PI/2,0,0],[.065,.16,.065]));
}
for (const x of [-4.3,4.65]) for(const y of [-1.6,1.6]) mechanismObjects.push(instance(pipe,steel,[x,y,-.77],[PI/2,0,0],[.15,.32,.15]));
const wheelDisk=cylinder(1.33,1.33,.18,64);
const wheelRing=torus(1.30,.10,80,12);
function mechanismFrame(t){
  const a=t*TAU/3.2, center=-2.15, radius=.91, length=3.0;
  const pin=[center+radius*Math.cos(a),radius*Math.sin(a),.28];
  const end=[pin[0]+Math.sqrt(length*length-pin[1]*pin[1]),0,.28];
  const objs=[...mechanismObjects,
    instance(wheelDisk,copper,[center,0,-.16],[PI/2,0,a],[1,1,1]),
    instance(wheelRing,gold,[center,0,.02],[PI/2,0,0]),
    instance(pipe,steel,[center,0,.16],[PI/2,0,0],[.32,.42,.32]),
    instance(pipe,gold, pin,[PI/2,0,0],[.19,.47,.19]),
    rod(pin,end,.125,steel),
    instance(pipe,gold,end,[PI/2,0,0],[.20,.46,.20]),
    instance(unitBox,copper,[end[0]+.28,0,.01],[0,0,0],[.95,.85,.55]),
    instance(unitBox,steel,[end[0]+1.0,0,.02],[0,0,0],[.54,.32,.42]),
  ];
  for(let i=0;i<8;i++){
    const q=a+TAU*i/8;
    objs.push(instance(unitBox,dark,[center+.9*Math.cos(q),.9*Math.sin(q),.055],[0,0,q],[.61,.12,.06]));
    objs.push(instance(unitBox,gold,[center+1.37*Math.cos(q),1.37*Math.sin(q),.08],[0,0,q],[.16,.13,.14]));
  }
  for(let j=0;j<5;j++)objs.push(instance(unitBox,gold,[end[0]+.1+j*.12,.43,.19],[0,0,0],[.032,.07,.35]));
  const eye=t<3.6?mix3([-4.4,1.9,5],[-1.1,1.1,6.8],ease(t/3.6)):mix3([-1.1,1.1,6.8],[5.3,2.8,8.8],ease((t-3.6)/6.0));
  return {objects:objs,camera:camera(eye,[.1,0,-.1],43),time:t,shadowRadius:8,
    sun:{direction:[-.42,.62,.66],color:[1,.93,.8],intensity:4.7},
    environment:{skyTop:[.46,.60,.77],skyHorizon:[.69,.75,.80],fogColor:[.44,.50,.57],fogDensity:.005,ambient:.86,exposure:1.04}};
}

// TRANSFER: five pendulums; authored contact choreography, not a simulated solver.
const obsidian=mat([.23,.31,.36],.56,.20,.08);
const timber=mat([.54,.29,.15],.62,.10,.26);
const ballmats=[mat([.15,.64,.76],.23,.64,.08),steel,steel,steel,mat([.93,.55,.24],.24,.58,.08)];
const R=.52, L=2.6, pivotY=4.75;
const cradleObjects=[
 instance(unitBox,obsidian,[0,.16,0],[0,0,0],[7.8,.32,3.0]),
 instance(unitBox,timber,[0,.43,0],[0,0,0],[7.4,.22,2.6]),
 instance(unitBox,iron,[0,4.87,0],[0,0,0],[6.5,.19,.24]),
 instance(unitBox,obsidian,[0,-.12,0],[0,0,0],[50,.2,50],false)
];
for(const x of [-3.15,3.15]) {
  cradleObjects.push(instance(pipe,brass,[x,2.52,0],[0,0,0],[.13,4.52,.13]));
  cradleObjects.push(instance(pipe,gold,[x,.61,0],[0,0,0],[.27,.20,.27]));
  cradleObjects.push(instance(unitSphere,gold,[x,4.89,0],[0,0,0],[.24,.24,.24]));
}
// Stage panel ties the silhouette together against a dark background.
cradleObjects.push(instance(unitBox,obsidian,[0,3.0,-3.3],[0,0,0],[19,8,.35],false));
for(let i=0;i<7;i++) cradleObjects.push(instance(unitBox,brass,[-6+i*2,3,-3.05],[0,0,0],[.025,7,.035],false));
function pendulumAngles(t){
  // Quarter waves meeting exactly at theta=0. At contact, 2R spacing means spheres are tangent.
  let p=t%4.8;
  if(p<1.2) return [-.80*Math.cos(p*PI/2.4),0];
  if(p<3.6) return [0,.80*Math.sin((p-1.2)*PI/2.4)];
  return [-.80*Math.sin((p-3.6)*PI/2.4),0];
}
function cradleFrame(t){
  const angles=pendulumAngles(t), objs=[...cradleObjects];
  for(let i=0;i<5;i++){
    const theta=i===0?angles[0]:i===4?angles[1]:0, x=(i-2)*2*R;
    const c=[x+L*Math.sin(theta),pivotY-L*Math.cos(theta),0];
    objs.push(instance(unitSphere,ballmats[i],c,[0,0,theta],[R,R,R]));
    for(let s of [-1,1]) {
      const start=[x,pivotY,s*.115], finish=[c[0],c[1]+R*.90,s*.115];
      objs.push(rod(start,finish,.025,steel));
    }
  }
  const u=t/9.6, eye=u<.52?mix3([-4,3.2,9],[1.1,2.9,8.2],ease(u/.52)):mix3([1.1,2.9,8.2],[4.7,3.4,9],ease((u-.52)/.48));
  return {objects:objs,camera:camera(eye,[0,2.6,0],43),time:t,shadowRadius:7,
    sun:{direction:[-.52,.67,.63],color:[1,.92,.79],intensity:4.6},
    environment:{skyTop:[.39,.51,.66],skyHorizon:[.64,.72,.80],fogColor:[.38,.46,.54],fogDensity:.005,ambient:.90,exposure:1.06}};
}
export const films=[
 {id:'alta',title:'ALTA · El observatorio',description:'Un viaje al observatorio de cobre entre riscos de un desierto mineral.',duration:10,fps:24,frame:landscapeFrame,cues:[
  {start:0,end:3.7,es:'Relieve y estratos: mallas paramétricas e instancias sembradas.',en:'Terrain layers: parametric meshes and seeded instances.',formula:'H(x,z)=maxᵢ[Hᵢ·(1−smoothstep(dᵢ))]+FBM(x,z)'},
  {start:3.7,end:7,es:'La cámara atraviesa columnas de roca y revela el anillo de cobre.',en:'The camera passes stone columns to reveal a copper ring.',formula:'P(t) = mix(P₀,P₁,smoothstep(t))'},
  {start:7,end:10,es:'Tres aros y una esfera giran con transformaciones independientes.',en:'Three rings and a sphere use independent animated transforms.',formula:'θ(t)=ωt'}]},
 {id:'kinema',title:'KINEMA · Anatomía del movimiento',description:'Un mecanismo de latón transforma rotación en desplazamiento mediante una biela.',duration:9.6,fps:25,frame:mechanismFrame,cues:[
  {start:0,end:3.2,es:'La manivela gira en torno a un eje fijo.',en:'The crank rotates around a fixed axis.',formula:'P = O + r(cos θ, sin θ)'},
  {start:3.2,end:6.4,es:'La biela conserva su longitud durante toda la vuelta.',en:'The connecting rod maintains its length throughout each turn.',formula:'xₚ = xᶜ + √(ℓ² − yᶜ²)'},
  {start:6.4,end:9.6,es:'El pasador transmite el giro a un desplazamiento horizontal.',en:'The pin converts rotation to horizontal displacement.',formula:'θ = 2πt / 3.2'}]},
 {id:'transfer',title:'TRANSFER · El instante de contacto',description:'Una coreografía geométrica de cinco péndulos alineados. No es una simulación dinámica.',duration:9.6,fps:25,frame:cradleFrame,cues:[
  {start:0,end:1.2,es:'El primer péndulo desciende por un arco de radio fijo.',en:'The first pendulum swings on a fixed-radius arc.',formula:'x = x₀ + Lsinθ; y = H − Lcosθ'},
  {start:1.2,end:3.6,es:'Contacto tangente: la trayectoria del extremo derecho comienza en el instante de choque.',en:'Tangential contact: the right-hand trajectory begins at the impact instant.',formula:'d = 2R; θ₅ = .8sin((t−1.2)π/2.4)'},
  {start:3.6,end:9.6,es:'Movimiento periódico dirigido por fórmulas, no por un solver físico.',en:'Periodic motion authored with formulas rather than a physics solver.',formula:'p = t mod 4.8'}]}
];

films.push(silvae);
