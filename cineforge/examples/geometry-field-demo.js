// Technical proof of reusable procedural geometry; this is not a research study.
import {sphere,plane} from '../src/geometry.js';
import {createMultiscaleField,sculptMesh,implicitSurface} from '../src/multiscale-geometry.js';
const base=sphere(1,56,36);
const field=createMultiscaleField({seed:734,macro:{amplitude:.19,frequency:[.7,.45,.6]},meso:{amplitude:.085,frequency:[2,3.8,1.3]},micro:{amplitude:.012,frequency:[6,7,5]},warp:{amplitude:.15,frequency:[.8,.7,.5]},strata:{amplitude:.065,frequency:2,normal:[.16,1,.08],warp:.12},features:[{center:[.46,.22,.85],radii:[.52,.18,.38],depth:.18,kind:'crevice',axis:[1,0,0],normal:[.46,.22,.85]},{center:[-.65,.24,.68],radii:[.34,.26,.38],depth:.22,kind:'pit',axis:[.5,.1,.7],normal:[-.65,.24,.68]}]});
const sculpt=sculptMesh(base,field,{maxDisplacement:.32,preserveBoundary:false,minFaceDot:.05});
const ellipsoid=(p,c,r)=>Math.min(...r)*(Math.hypot(...p.map((x,i)=>(x-c[i])/r[i]))-1);
const smin=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*.25;};
// Actual solid, including deep cavities and a re-entrant opening; not a heightfield or material pattern.
const solid=implicitSurface(p=>{
 const main=ellipsoid(p,[0,0,0],[.86,.79,.78]);
 const lobe=ellipsoid(p,[-.42,-.19,.25],[.64,.52,.57]);
 const secondary=ellipsoid(p,[.38,.36,-.10],[.55,.46,.53]);
 let f=smin(smin(main,lobe,.16),secondary,.13);
 f-=.38*field(p,.075);
 const notch=ellipsoid(p,[.39,.09,.75],[.50,.38,.54]);
 const tunnel=ellipsoid(p,[-.13,.14,0],[.28,.22,1.28]);
 f=Math.max(f,-notch,-tunnel);
 f=Math.max(f,-.68-p[1]);
 return f;
},{min:[-1.6,-1.3,-1.4],max:[1.6,1.4,1.4],resolution:[56,48,54],maxTriangles:65000,maxCells:160000,requireClosed:true});
const gray={color:[.58,.59,.61],roughness:.52,metallic:0,grain:0};
function grounded(m,x){let min=Infinity;for(let i=1;i<m.positions.length;i+=3)min=Math.min(min,m.positions[i]);return {mesh:m,material:gray,position:[x,-min+.09,0],rotation:[0,0,0],scale:[1,1,1]};}
const objects=[grounded(base,-3),grounded(sculpt.mesh,0),grounded(solid,3),{mesh:plane(12,6,1,1),material:{color:[.22,.24,.27],roughness:.86,grain:0,metallic:0},position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}];
export const metrics={baseline:{triangles:base.indices.length/3,vertices:base.positions.length/3},sculpt:sculpt.stats,implicit:{triangles:solid.indices.length/3,vertices:solid.positions.length/3}};
export const film={id:'geometry-field-demo',title:'Geometría · formas a varias escalas',description:'Prueba técnica neutral: esfera, misma malla esculpida y sólido implícito excavado.',duration:6,fps:24,frame(t){return {objects,camera:{eye:[Math.sin(t*.25)*.35,3.1,8.7],target:[0,1.06,0],fov:48,near:.06,far:50},sun:{direction:[-.65,.78,.37],color:[1,.97,.94],intensity:3.3},environment:{skyTop:[.14,.20,.27],skyHorizon:[.48,.53,.58],fogColor:[.35,.39,.45],fogDensity:.002,ambient:.45,exposure:1.04},time:t,shadowRadius:8}},cues:[]};
