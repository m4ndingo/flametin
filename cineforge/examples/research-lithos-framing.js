import {film as current} from './research-lithos-fractured.js';
/** Camera-only composition controls on frozen fracture geometry. No geometry,
 * materials, lighting or postprocess changes. Comparison at identical time. */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const framingProfiles={
 a:{eye:[2.45,.78,1.76],target:[.73,.54,.16],fov:42},
 b:{eye:[2.55,.65,1.72],target:[.76,.46,.16],fov:42},
 c:{eye:[2.40,.64,1.85],target:[.92,.52,.16],fov:39},
 d:{eye:[2.40,.64,1.85],target:[.92,.72,.16],fov:39}
};
export function applyFraming(frame,profile='d'){
 const p=framingProfiles[profile];if(!p)throw Error('invalid framing profile');const u=clamp(frame.time/10,0,1);
 return{...frame,camera:{...frame.camera,eye:[p.eye[0]+.17*u,p.eye[1]+.02*u,p.eye[2]-.08*u],target:p.target,fov:p.fov}};
}
export const films=Object.keys(framingProfiles).map(p=>({...current,id:'lithos-framing-'+p,title:'LITHOS · Encuadre '+p.toUpperCase(),description:'Subprueba aislada del encuadre; misma geometría fracturada, materiales, vegetación, sol y cielo.',frame:t=>applyFraming(current.frame(t),p)}));
export default films[3];
