import {film as current} from './research-ceramica-speckled.js';
import {film as linen} from './research-ceramica-linen.js';
const tone=(frame,selected,fn)=>({...frame,objects:frame.objects.map(o=>selected(o)?{...o,material:fn(o.material)}:o)});
const scale=(m,f)=>({...m,color:m.color.map(x=>x*f)});
export const tuneCup=frame=>tone(frame,o=>['ceramica-cup','ceramica-saucer'].includes(o.groupId)&&o.part!=='foot',m=>scale(m,.80));
export const tuneLinen=frame=>tone(frame,o=>o.id==='ceramica-linen-fabric',m=>scale(m,.83));
export const tuneWall=frame=>tone(frame,o=>o.id==='ceramica-wall',m=>({...m,grain:.22,color:[.28,.235,.20]}));
const make=(f,id,fn)=>({...f,id,title:'CERÁMICA · Calibración '+id,description:'Experimento aislado de material por región, no cambio de cámara/sol/geo/exposición.',frame:t=>fn(f.frame(t))});
export const films=[make(current,'ceramica-cup-tone',tuneCup),make(linen,'ceramica-linen-tone',tuneLinen),make(current,'ceramica-wall-tone',tuneWall)];export const film=films[0];export default film;
