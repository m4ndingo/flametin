import {film as current} from './research-lithos-fractured.js';
import {applyFraming} from './research-lithos-framing.js';
import {createLithosWoodland} from '../src/lithos-woodland.js';
const woodland=createLithosWoodland({seed:9711,treeCount:14});
// New background-only foliage behind the frozen wall, no textures or geometry
// changes to existing stones/moss/soil. Independent of chosen camera trial.
export function addWoodlandBackdrop(f){return {...f,objects:[...f.objects,...woodland.objects]};}
const make=(id,title,transform,trees)=>({...current,id,title,description:'Subprueba separada de composición y fondo forestal procedural. Conserva mallas de muro, materiales, musgo, suelo, sol y exposición.',inventory:trees?[...current.inventory,...woodland.inventory]:current.inventory,frame:t=>transform(current.frame(t))});
export const films=[make('lithos-woodland','LITHOS · Fondo de bosque',addWoodlandBackdrop,true),make('lithos-composed','LITHOS · Encuadre y bosque',f=>addWoodlandBackdrop(applyFraming(f,'d')),true)];
export const film=films[1];
export default film;
