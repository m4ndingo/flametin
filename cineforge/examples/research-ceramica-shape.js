import {film as current} from './research-ceramica-active.js';
import {films as neutral} from './ceramica-elements.js';
import {createCeramicVase,createCeramicSaucer,ceramicSaucerSeat} from '../src/ceramic-geometry.js';
const vaseOpts={id:'ceramica-vase',position:[-.16,0,-.045],height:.29,radius:.1092,wall:.007,seed:324,yaw:0,profile:'full-belly'};
const saucerOpts={id:'ceramica-saucer',position:[.16,.0035,.055],radius:.105,height:.024,seatHeight:.008,seed:972,yaw:0,profile:'broad-dish'};
const vaseMeshes=new Map(createCeramicVase(vaseOpts).map(o=>[o.part,o.mesh]));
const saucerMeshes=new Map(createCeramicSaucer(saucerOpts).map(o=>[o.part,o.mesh]));
if(Math.abs(saucerOpts.position[1]+ceramicSaucerSeat(saucerOpts)-.0115)>1e-8)throw Error('saucer support');
function substitute(frame,id,meshes){return {...frame,objects:frame.objects.map(o=>o.groupId===id?{...o,mesh:meshes.get(o.part)??o.mesh}:o)};}
export const applyFullBelly=frame=>substitute(frame,vaseOpts.id,vaseMeshes);
export const applyBroadDish=frame=>substitute(frame,saucerOpts.id,saucerMeshes);
const make=(base,id,fn,description)=>({...base,id,title:'CERÁMICA · '+id,description,frame:t=>fn(base.frame(t))});
export const vaseFilm=make(current,'ceramica-full-belly',applyFullBelly,'Solo vasija: base y hombro robustos, cuello/labio redondeados, materiales, resto y cámara originales.');
export const saucerFilm=make(current,'ceramica-broad-dish',applyBroadDish,'Solo platillo más amplio y profundo, asiento exacto mantiene taza inmóvil, material/luz/cámara originales.');
const vn=neutral.find(f=>f.id==='ceramica-vase-neutral'),sn=neutral.find(f=>f.id==='ceramica-cup-neutral');
export const films=[vaseFilm,saucerFilm,make(vn,'ceramica-full-belly-neutral-a',f=>f,'Control geometría neutral'),make(vn,'ceramica-full-belly-neutral-b',applyFullBelly,'Candidato geometría neutral'),make(sn,'ceramica-broad-dish-neutral-a',f=>f,'Control geometría neutral'),make(sn,'ceramica-broad-dish-neutral-b',applyBroadDish,'Candidato geometría neutral')];
export const film=vaseFilm;export default film;
