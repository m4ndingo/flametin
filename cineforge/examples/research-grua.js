// GRÚA · Contraluz en la bahía de Santander. Procedural reconstruction of
// three photographs of one viewpoint/scene. Photos used only for evaluation.
import {mesh,box,cylinder,roundedBox,parametric,noise2,fbm} from '../src/geometry.js';
import {createHarborCrane} from '../src/harbor-crane.js';
import {createHarborBench,createHarborRailing,createMooringBollard,createHarborBin,createHarborPerson,createFishingRod,createHarborGull,createHarborBuoy,createLifebuoyStand} from '../src/harbor-props.js';
const TAU=Math.PI*2,clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n)),smooth=t=>{t=clamp(t);return t*t*(3-2*t)};
const mix=(a,b,t)=>a+(b-a)*t,randFrom=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const mat=(color,roughness=.7,metallic=0,grain=.4,kind='default')=>({color,roughness,metallic,grain,kind});
const pavement=[mat([.48,.47,.44],.37,.02,.58,'aged-plaster'),mat([.52,.51,.47],.30,.025,.59,'aged-plaster'),mat([.43,.44,.45],.44,.02,.61,'aged-plaster'),mat([.46,.46,.45],.34,.025,.65,'aged-plaster'),mat([.51,.49,.45],.41,.03,.62,'aged-plaster'),mat([.38,.40,.42],.24,.02,.65,'aged-plaster')];
const wet=[mat([.38,.39,.39],.105,.06,.27),mat([.32,.34,.36],.125,.045,.30),mat([.39,.40,.39],.17,.04,.32)];
const wallM=[mat([.33,.35,.36],.88,0,.81,'masonry'),mat([.31,.33,.34],.92,0,.82,'masonry'),mat([.33,.34,.33],.93,0,.78,'masonry'),mat([.34,.35,.34],.86,0,.77,'masonry')];
const algae=[mat([.20,.24,.20],.90,0,.50,'moss'),mat([.21,.23,.20],.91,0,.60,'weathered-rock'),mat([.30,.30,.27],.96,0,.59,'weathered-rock'),mat([.26,.28,.24],.90,0,.62,'moss')];
const bayMat=mat([.27,.35,.41],.085,0,.68,'water');
const common=[],inv=[];
function instance(id,groupId,category,part,mesh,material,position=[0,0,0],rotation=[0,0,0],scale=[1,1,1],castShadow=true){return{id,groupId,category,part,mesh,material,position,rotation,scale,castShadow};}
function group(id,type,label,objects,position=[0,0,0],ext={}){if(!objects.length)return;common.push(...objects);inv.push({id,type,label,objectIds:objects.map(o=>o.id),position,...ext});}
const frontZ=x=>x<=-13?21.4:x>=-10?24:mix(21.4,24,(x+13)/3),xmin=-70,xmax=76,rearZ=-6.1;
// One continuous editable quay surface and discrete pavement slab groups.
const foundation=parametric((u,v)=>{const x=mix(xmin,xmax,u),z=mix(frontZ(x),rearZ,v);return[x,-.028,z]},73,15);
group('quay-foundation','quay','Superficie portuaria',[instance('quay-foundation-geometry','quay-foundation','quay','solid-surface',foundation,mat([.28,.29,.28],.92,0,.44,'masonry'))]);
function packedQuads(){return Array.from({length:pavement.length},()=>({p:[],i:[]}));}
function quad(g,a,b,c,d){const k=g.p.length/3;g.p.push(...a,...b,...c,...d);g.i.push(k,k+1,k+2,k,k+2,k+3);}
const paving=packedQuads(),rp=randFrom(72),tileW=2.28,tileD=1.66;
for(let r=0,zc=rearZ+tileD/2;zc<24.5;zc+=tileD,r++)for(let xc=xmin+tileW/2+(r%2?tileW*.5:0);xc<xmax;xc+=tileW){
 const a=xc-tileW/2+.011,b=Math.min(xmax,xc+tileW/2-.011),z0=zc-tileD/2+.011,z1=Math.min(zc+tileD/2-.011,frontZ((a+b)*.5)-.012);
 if(z0>=z1||b<=a)continue;const y=.0005+(rp()-.5)*.003,idx=Math.min(pavement.length-1,Math.floor(rp()*pavement.length));quad(paving[idx],[a,y,z1],[b,y,z1],[b,y,z0],[a,y,z0]);
}
const pavObj=paving.flatMap((g,i)=>g.i.length?[instance('quay-slab-tone-'+i,'quay-slabs','quay','slab-surfaces',mesh(g.p,g.i),pavement[i])]:[]);group('quay-slabs','quay','Losas de hormigón húmedas con juntas',pavObj);
// Puddles are thin, irregular reflective surface meshes (not image decals).
const pools=[],rpo=randFrom(671);for(let n=0;n<128;n++){
 const x=-19+38*rpo(),z=-4.5+27*rpo();if(z>frontZ(x)-.35||z<-5||Math.hypot(x-5.55,z)<3.15)continue;
 const rx=.14+1.15*rpo()**2,rz=.11+.62*rpo()**2,phase=rpo()*TAU,segments=16,p=[x,.006,z],i=[];
 for(let k=0;k<segments;k++){const a=TAU*k/segments,r=1+.22*Math.sin(3*a+phase)+.10*Math.sin(7*a+phase*.6);p.push(x+rx*r*Math.cos(a),.006,z-rz*r*Math.sin(a));}
 for(let k=0;k<segments;k++)i.push(0,k+1,(k+1)%segments+1);
 pools.push(instance('quay-puddle-'+n,'quay-puddles','quay','wet-reflection-patch',mesh(p,i),wet[n%wet.length],[0,0,0],[0,0,0],[1,1,1],false));
}
group('quay-puddles','quay','Charcos irregulares en el pavimento',pools);
// Seawall: full thickness below the paving, jointed front panels, runoff
// and tidal deposit strips moulded independently from the reference photographs.
let wallObjects=[];for(let i=0,x=xmin;i<74;i++,x+=2){if(x>=xmax)break;const l=x,r=Math.min(x+1.984,xmax),pL=frontZ(l),pR=frontZ(r),q=[];const yf=-4.5;
 const pp=[l,yf,pL,r,yf,pR,r,-.02,pR,l,-.02,pL];
 wallObjects.push(instance('wall-panel-'+i,'seawall','quay','front-concrete-panel',mesh(pp,[0,1,2,0,2,3]),wallM[i%4]));
 const cp=[l,-.045,pL-.24,r,-.045,pR-.24,r,-.045,pR+.045,l,-.045,pL+.045];wallObjects.push(instance('wall-cap-'+i,'seawall','quay','coping',mesh(cp,[0,2,1,0,3,2]),wallM[(i+2)%4]));
}
group('seawall','quay','Muro de muelle y canto de coronación',wallObjects);
const runoff=[],rr=randFrom(82);for(let i=0;i<118;i++){
 const x=-28+56*rr(),len=.5+3.45*rr(),w=.035+.20*rr()**2,phase=rr()*TAU,jag=rr()*.15,top=-.025-.2*rr(),rows=8,p=[],ix=[];
 for(let k=0;k<=rows;k++){const t=k/rows,cx=x+jag*Math.sin(t*7+phase)*t*.55,bw=w*(.16+.84*(1-t)**.55)*(.8+.18*Math.sin(t*12+phase)),y=top-len*t;for(const sign of [-1,1]){const xx=cx+sign*bw;p.push(xx,y,frontZ(xx)+.007);}}
 for(let k=0;k<rows;k++){const a=k*2,b=a+1,c=a+2,d=c+1;ix.push(a,c,b,b,c,d);}
 runoff.push(instance('runoff-'+i,'seawall-stains','quay','vertical-mineral-runoff',mesh(p,ix),algae[i%algae.length],[0,0,0],[1e-6,0,0],[1,1,1],false));
}
// Dark tidal band follows the wall base; water covers its lower part.
const tidal=parametric((u,v)=>{const x=mix(xmin,xmax,u),yt=-2.85+.28*(fbm(x*.30,6.1,3,32)-.5);return[x,mix(-4.3,yt,v),frontZ(x)+.009]},146,2);
runoff.push(instance('wall-tidal-band','seawall-stains','quay','tidal-growth-band',tidal,algae[0],[0,0,0],[0,0,0],[1,1,1],false));
group('seawall-stains','quay','Escorrentías y marcas de marea en hormigón',runoff);
const water=parametric((u,v)=>{const xx=2*u-1,x=650*(.16*xx+.84*xx**3),z=82-1250*v**2.2,y=-3.65+.023*Math.sin(x*.67+z*.44)+.013*Math.sin(x*1.3-z*.98);return[x,y,z]},100,72);
group('bay-water','water','Bahía: superficie de agua ondulada',[instance('bay-water-surface','bay-water','water','water-surface',water,bayMat,[0,0,0],[0,0,0],[1,1,1],false)]);
// Distant overlapping topography. The hills are three-dimensional height
// fields in the bay, not picture backgrounds or sky billboards.
const ranges=[
 {z:-730,d:185,amp:49,seed:182,c:[.35,.49,.59],peakX:-210,peak:13,w:110},
 {z:-510,d:150,amp:35,seed:215,c:[.29,.42,.53],peakX:60,peak:8,w:76},
 {z:-320,d:112,amp:20,seed:162,c:[.22,.34,.44],peakX:-68,peak:17,w:53}
];
for(let j=0;j<ranges.length;j++){
 const a=ranges[j],hill=parametric((u,v)=>{const x=-900+1800*u,z=a.z-a.d*v,profile=Math.sin(Math.PI*v)**1.05,noise=fbm(x*.027,z*.023,5,a.seed),ridge=.4+.65*fbm(x*.014,9.3,4,a.seed+9),prom=a.peak*Math.exp(-(((x-a.peakX)/a.w)**2)),y=-1.9+profile*(a.amp*(.34+.65*noise)*ridge+prom);return[x,y,z]},188,24);
 const id='range-'+j;group(id,'landscape','Relieve lejano de la bahía, capa '+(j+1),[instance(id+'-geometry',id,'landscape','heightfield',hill,mat(a.c,.90,0,.52,'soil'),[0,0,0],[0,0,0],[1,1,1],false)]);
}
const coast=[],rc=randFrom(512);for(let i=0;i<100;i++){const x=-35+365*rc(),z=-306-17*rc(),w=2+7*rc(),h=1.4+5.9*rc(),d=3+6*rc();coast.push(instance('city-block-'+i,'far-city','landscape','distant-building',box(w,h,d),mat([.36+.07*rc(),.43+.03*rc(),.48+.03*rc()],.83,0,.45,'aged-plaster'),[x,-1.85+h/2,z]));}
group('far-city','landscape','Silueta urbana portuaria distante, aproximada',coast);
// The partially visible modern, curved waterfront building on the right
// is an authored simplified volume with stair, platforms and opening frames.
const building=[],buildingID='east-building',buildingBase=mat([.51,.52,.52],.69,.13,.42,'aged-plaster'),buildingDark=mat([.26,.28,.29],.72,.17,.48,'steel'),buildingGlass=mat([.18,.24,.28],.30,.3,.2,'steel'),buildingRail=mat([.49,.50,.51],.67,.24,.28,'steel');
const bx=38,bz=.95,by=9.10;
function badd(id,m,c,p,rot=[0,0,0]){building.push(instance(buildingID+'-'+id,buildingID,'architecture',id,m,c,p,rot));}
// rounded hull with raised floor and curved lower end. Its visible left end
// starts near x=24, so it only appears in the wider camera looking right.
badd('curved-hull',roundedBox(28,9.30,8.0,2.25,10),buildingBase,[bx,by,bz]);
for(const x of [27.2,35.8,45.1,49.5])for(const z of [-1.40,3.8])badd('column-'+x+'-'+z,cylinder(.38,.47,4.52,20),buildingDark,[x,2.26,z]);
for(const [x,y,j] of [[27.7,10.64,1],[27.7,8.08,2],[36.2,9.95,3]]){badd('dark-opening-'+j,box(1.46,2.38,.055),buildingGlass,[x,y,bz+4.015]);badd('window-top-'+j,box(1.58,.075,.09),buildingRail,[x,y+1.22,bz+4.05]);badd('window-left-'+j,box(.075,2.48,.09),buildingRail,[x-.75,y,bz+4.05]);badd('window-right-'+j,box(.075,2.48,.09),buildingRail,[x+.75,y,bz+4.05]);}
for(const [y,j] of [[9.37,1],[6.88,2]]){badd('terrace-'+j,box(15.6,.18,2.23),buildingDark,[35.4,y,bz+4.84]);for(let k=0;k<=10;k++)badd('terrace-post-'+j+'-'+k,box(.06,.98,.06),buildingRail,[27.7+k*1.56,y+.57,bz+5.94]);badd('terrace-handrail-'+j,box(15.6,.07,.07),buildingRail,[35.4,y+1.08,bz+5.94]);}
// Stair treads and slanted structure on the outside of building, right of frame.
for(let k=0;k<27;k++){const t=k/26,x=32.4+6.6*t,y=4.46+4.8*t;badd('stair-tread-'+k,box(.34,.14,1.58),buildingRail,[x,y,bz+5.35]);}
for(const z of [bz+4.6,bz+6.12]){const L=Math.hypot(6.6,4.8);badd('stair-stringer-'+z,box(L,.16,.12),buildingRail,[35.7,6.86,z],[0,0,Math.atan2(4.8,6.6)]);}
group(buildingID,'architecture','Edificio curvo suspendido, fachada y pasarelas aproximadas',building,[bx,by,bz]);
// Dock furniture and anonymous passers-by; positions are reconstructed
// approximately, not identity-matched people or photographic likenesses.
function P(factory,id,type,label,options){const pos=options.position??[0,0,0];const o=factory({id,seed:options.seed??971,...options});group(id,type,label,o,pos);}
P(createHarborRailing,'rail-front-west','railing','Barandilla de primer plano oeste',{position:[-40,0,21.32],length:54,spacing:2.55,height:1.04,rails:3,seed:1});
const dx=3,dz=2.6,L=Math.hypot(dx,dz);P(createHarborRailing,'rail-front-corner','railing','Esquina de barandilla',{position:[-11.5,0,22.62],yaw:Math.atan2(-dz,dx),length:L,spacing:2.2,height:1.04,rails:3,includeFirstPost:false,includeLastPost:false,seed:2});
P(createHarborRailing,'rail-front-main','railing','Barandilla frontal extendida',{position:[24.5,0,23.90],length:69,spacing:2.52,height:1.04,rails:3,seed:3});
P(createHarborRailing,'rail-bay-left','railing','Barandilla junto a la bahía',{position:[-20.2,0,-5.52],length:41.5,spacing:1.95,height:.99,rails:3,seed:4});
P(createMooringBollard,'bollard-front','bollard','Noray negro de amarre',{position:[-2.95,0,23.42],scale:1.24,seed:5});
P(createHarborBin,'bin-front','bin','Papelera del paseo',{position:[-6.64,0,21.6],scale:1.12,yaw:.22,seed:6});
for(const [id,x,z,w] of [['1',-9.15,-3.12,3.0],['2',-2.82,-3.18,2.65],['3',-18.2,-3.35,3.0],['4',-26.9,-3.51,2.85]])P(createHarborBench,'bench-'+id,'bench','Banco del paseo '+id,{position:[x,0,z],yaw:Math.PI,width:w,seed:10+Number(id)});
// All generic silhouettes: people face the sea (-Z) when seated on benches.
for(const [id,x,z,pose,yaw,coat] of [['a',-10.12,-3.10,'seated',Math.PI,[.075,.085,.09]],['b',-8.13,-3.12,'seated',Math.PI,[.062,.068,.07]],['c',-3.49,-3.17,'seated',Math.PI,[.09,.091,.088]],['d',-2.48,-3.17,'seated',Math.PI,[.07,.08,.08]],['e',-18.1,-3.35,'seated',Math.PI,[.08,.09,.10]],['f',.03,-3.41,'standing',Math.PI*.86,[.17,.19,.20]],['g',14.3,-4.75,'standing',Math.PI*.92,[.06,.07,.08]],['h',16.15,-4.8,'walking',2.4,[.092,.10,.11]],['i',24.8,-1.25,'walking',-.3,[.085,.10,.11]],['j',26.2,-.9,'standing',2.2,[.115,.12,.12]],['k',31.2,-.45,'standing',2.7,[.09,.09,.10]],['l',34.2,-.8,'walking',1.2,[.08,.09,.10]],['m',35.8,-1.2,'walking',2.0,[.11,.12,.11]],['n',39.4,-1.0,'walking',2.8,[.09,.1,.11]]]){
 P(createHarborPerson,'person-'+id,'person','Silueta anónima '+id,{position:[x,0,z],yaw,pose,height:1.65+.13*Math.sin(id.charCodeAt(0)),seatHeight:.45,hood:id==='a'||id==='b',coatColor:coat,seed:101+id.charCodeAt(0)});
}
// Fishing rods near the two central seated figures, understated lines.
P(createFishingRod,'fishing-rod-a','fishing','Caña de pescar',{position:[-7.9,.97,-3.45],yaw:Math.PI*.94,reach:4.6,angle:1.31,curve:.08,seed:21});
P(createFishingRod,'fishing-rod-b','fishing','Caña de pescar',{position:[-3.4,.95,-3.52],yaw:Math.PI*1.04,reach:4.35,angle:1.48,curve:.07,seed:22});
P(createLifebuoyStand,'lifebuoy-right','lifebuoy','Aro de salvamento',{position:[13.6,0,-5.0],yaw:Math.PI*.05,seed:32});
P(createHarborBin,'bin-crane','bin','Papelera junto al pedestal',{position:[2.15,0,-.8],scale:.96,seed:33});
for(const [i,x,z] of [[1,-24,-65],[2,15,-42],[3,-5,-135],[4,43,-100]])P(createHarborBuoy,'buoy-'+i,'buoy','Boya distante '+i,{position:[x,-3.65,z],scale:.86,seed:40+i});
for(const [i,x,z] of [[1,9.25,1.8],[2,8.3,1.25],[3,10.8,2.2],[4,10.0,-.8]])P(createHarborGull,'gull-'+i,'bird','Ave marina '+i,{position:[x,0,z],pose:'standing',yaw:.7*i,scale:.76,seed:50+i});
P(createHarborGull,'flying-gull','bird','Ave marina en vuelo',{position:[29,6.0,-17],pose:'flying',yaw:-1.4,scale:.87,seed:60});
const baselineCrane=createHarborCrane({revision:'baseline',seed:821}),refinedCrane=createHarborCrane({revision:'refined',seed:821});
const cams={portrait:{eye:[0,2.65,42],target:[0,8.65,0],fov:56,near:.08,far:1700},left:{eye:[0,2.65,42],target:[-6.4,8.9,0],fov:42.5,near:.08,far:1700},right:{eye:[0,2.65,42],target:[6.4,8.3,0],fov:43,near:.08,far:1700}};
export const gruaViews=[{id:'portrait',aspect:[3,4],time:4,reference:'reference.webp',camera:cams.portrait},{id:'wide-left',aspect:[4,3],time:9,reference:'reference-wide-left.webp',camera:cams.left},{id:'wide-right',aspect:[4,3],time:14,reference:'reference-wide-right.webp',camera:cams.right}];
function frameFor(crane,t,clouds=true){const camera=t<6.5?cams.portrait:t<11.5?cams.left:cams.right;return{objects:[...crane.objects,...common],camera,time:t,shadowRadius:42,shadowTarget:[1,0,10],sun:{direction:[-.043,.265,-.965],color:[1,.91,.74],intensity:3.85},environment:{skyTop:[.10,.22,.40],skyHorizon:[.27,.38,.50],fogColor:[.36,.48,.60],fogDensity:.00048,ambient:.38,exposure:1.02,...(clouds?{clouds:{coverage:.35,scale:2.1,elevation:1.0,wind:[0,0],haze:.16,azimuth:0,sunDisk:.85}}:{})}};}
const cues=[{start:0,end:6.5,es:'La grúa de piedra reconstruida desde perfiles, sillería y cerchas calculadas.',en:'The stone crane reconstructed from calculated profiles, masonry and truss.',formula:'P(t,s,z)=h+(p−h)t+n s width(t)/2+e_z z depth(t)/2'},{start:6.5,end:11.5,es:'Misma geometría editable, segunda cámara girada hacia la izquierda.',en:'The same editable geometry, second camera viewing left.',formula:'Camera 2 · aspecto 4:3'},{start:11.5,end:16,es:'Tercera cámara hacia la derecha: edificio, paseo y bahía.',en:'Third camera viewing right: building, promenade and bay.',formula:'Camera 3 · aspecto 4:3'}];
export const film={id:'grua',title:'GRÚA · Contraluz en la bahía',description:'Reconstrucción procedural aproximada de tres fotografías aportadas por el usuario: misma escena tridimensional, tres cámaras con diferente encuadre. Ni fotografías ni modelos externos en el motor.',duration:16,fps:24,hasClouds:true,inventory:[...refinedCrane.inventory,...inv],frame:t=>frameFor(refinedCrane,t,true),cues};
export const baselineFilm={...film,id:'grua-baseline',title:'GRÚA · Proporciones iniciales',hasClouds:false,inventory:[...baselineCrane.inventory,...inv],frame:t=>frameFor(baselineCrane,t,false)};
export const cloudlessFilm={...film,id:'grua-cloudless',title:'GRÚA · Geometría refinada, cielo sin nubes',hasClouds:false,frame:t=>frameFor(refinedCrane,t,false)};
export const gruaEvidence={views:gruaViews,unit:'m',landmarks:refinedCrane.landmarks,method:'Proporciones y cámaras calibradas manualmente a tres encuadres; las fotos nunca se muestrean en el motor. Sin medidas topográficas/planos oficiales ni reconstrucción de rostros. Escena estática; la comparación neutral usa misma cámara, luz y materiales, nube separada como control.',baseline:{objects:baselineCrane.objects.length},refined:{objects:refinedCrane.objects.length}};
export function createGruaDiagnostic(type,{baseline=false}={}){const data=baseline?baselineCrane:refinedCrane;if(type==='crane')return data.objects;return [...data.objects,...common].filter(o=>o.groupId===type);}
export default film;
