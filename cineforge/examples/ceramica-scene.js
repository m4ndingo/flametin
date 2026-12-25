// Original asset-free ceramic still life. All object meshes are procedural.
// Camera, light, supports and palette are held constant in material/cloth experiments.
import {roundedBox,box,plane} from '../src/geometry.js';
import {createCeramicVase,createCeramicCup,createCeramicSaucer} from '../src/ceramic-geometry.js';
import {withSurfacePhase} from '../src/surface-phase.js';
import {createLinenCloth} from '../src/linen-geometry.js';
const material=(color,roughness=.65,grain=0,kind='default')=>({color,roughness,metallic:0,grain,kind});
const clay=material([.54,.35,.21],.82,.20,'default');
const tabletop=material([.34,.215,.125],.65,.8,'wood');
const wallMat=material([.31,.255,.211],.94,.5,'aged-plaster');
const linenMat=material([.68,.60,.48],.94,.28,'default');
const neutral=material([.47,.47,.47],.82,0,'default');
const instance=(id,groupId,category,part,mesh,material,position=[0,0,0],rotation=[0,0,0])=>({id,groupId,category,part,mesh,material,position,rotation,scale:[1,1,1],castShadow:true});
const table=instance('ceramica-table','ceramica-table','furniture','wood-tabletop',roundedBox(1.38,.048,1.0,.003,4),tabletop,[0,-.024,.08]);
const wall=instance('ceramica-wall','ceramica-wall','environment','plaster-wall',box(2.4,1.5,.04),wallMat,[0,.64,-.32]);
const memo=new Map();
export function makeCeramicStillLife({id='ceramica-base',title='CERÁMICA · Cerámica y lino',clothRevision='baseline',glaze=false,linen=false,neutralOnly=false}={}){
 const key=clothRevision+':'+glaze+':'+linen;let objects=memo.get(key);
 if(!objects){
  // Identical nominal sRGB color, roughness and grain in the smooth and ceramic
  // material comparisons; changing kind activates the different surface response.
  const olive=material([.38,.39,.20],.24,.68,glaze?'glazed-ceramic':'default');
  const ivory=material([.74,.68,.56],.34,.53,glaze?'glazed-ceramic':'default');
  const insideOlive=material([.31,.32,.16],.29,.50,glaze?'glazed-ceramic':'default');
  const insideIvory=material([.70,.64,.53],.36,.40,glaze?'glazed-ceramic':'default');
  const vase=createCeramicVase({id:'ceramica-vase',position:[-.16,0,-.045],height:.29,radius:.105,wall:.007,seed:324,yaw:0,materials:{body:olive,inner:insideOlive,foot:clay}});
  const cup=createCeramicCup({id:'ceramica-cup',position:[.16,.0115,.055],height:.095,radius:.06,wall:.005,seed:785,yaw:0,materials:{body:ivory,inner:insideIvory,foot:clay}});
  const saucer=createCeramicSaucer({id:'ceramica-saucer',position:[.16,.0035,.055],radius:.09,height:.018,seed:972,yaw:0,materials:{body:ivory,inner:insideIvory,foot:clay}});
  const cloth=createLinenCloth({id:'ceramica-linen',center:[.16,0,.08],width:.52,length:.48,seed:285,flatZones:[{center:[0,-.025],radius:.115,fade:.035}],thickness:.0035,revision:clothRevision,material:{...linenMat,kind:linen?'woven-linen':'default'}}).map(o=>{const a=-.30,c=Math.cos(a),s=Math.sin(a),x=.16,z=.08;return {...o,mesh:withSurfacePhase(o.mesh,()=>a),rotation:[0,a,0],position:[x-c*x-s*z,0,z+s*x-c*z]};});
  objects=[table,wall,...vase,...cup,...saucer,...cloth];memo.set(key,objects);
 }
 const shared={id,title,description:'Bodegón original de vasija torneada, taza hueca con asa, platillo real, lino plegado y madera. Geometría editable sin modelos/texturas externas.',duration:8,fps:24,cues:[{start:0,end:8,es:'Perfiles torneados de doble pared, asa soldada, tela continua y luz de ventana aproximada.',en:'Double-wall lathed profiles, welded handle, continuous cloth and approximate window light.',formula:'P(θ,y)=r(y,θ)(cos θ,y,sin θ)'}]};
 const environment={skyTop:[.20,.23,.27],skyHorizon:[.36,.29,.21],fogColor:[.20,.18,.16],fogDensity:0,ambient:.53,exposure:1.04,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx'};
 return {...shared,frame(t){const u=Math.max(0,Math.min(1,t/8));return {time:t,objects:neutralOnly?objects.map(o=>({...o,material:neutral})):objects,camera:{eye:[.025+.028*(u-.5),.35,.76-.035*(u-.5)],target:[.006,.14,.005],fov:30,near:.008,far:10},sun:{direction:[-.81,.64,.33],color:[1,.88,.71],intensity:2.6},environment,shadowTarget:[0,.13,.02],shadowRadius:.73};}};
}
export function ceramicElementFilm(id,selector,eye,target,fov=35,options={}){
 const main=makeCeramicStillLife(options);
 return {...main,id,title:'CERÁMICA · Diagnóstico '+id,frame(t){const f=main.frame(t),selected=f.objects.filter(selector);
  return {...f,objects:[instance('neutral-base','neutral-base','environment','plane',plane(1.4,1.4),neutral),...selected.map(o=>({...o,material:neutral}))],camera:{eye,target,fov,near:.005,far:6},environment:{skyTop:[.38,.41,.45],skyHorizon:[.58,.59,.60],fogColor:[.5,.5,.5],fogDensity:0,ambient:.72,exposure:1,rasterLightingMode:'physical-approx'},sun:{direction:[-.65,.85,.55],color:[1,.97,.95],intensity:2.4},shadowTarget:target,shadowRadius:.6};
 }};
}
