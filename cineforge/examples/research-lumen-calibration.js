import {film as current} from './research-lumen-composition.js';
export function reduceSun(frame){return {...frame,sun:{...frame.sun,intensity:.35}};}
export function darkenHorizon(frame){return {...frame,environment:{...frame.environment,skyHorizon:[.09,.12,.15],fogColor:[.14,.20,.25]}};}
export function blueStone(frame){return {...frame,objects:frame.objects.map(o=>o.id.startsWith('lumen-faro-tower-')&&['tower','masonry-facing'].includes(o.part)?{...o,material:{...o.material,kind:'rain-stained-masonry',color:[.69,.70,.70],grain:.66}}:o)};}
const make=(id,title,fn)=>({...current,id:'lumen-'+id,title:'LUMEN · '+title,description:'Experimento aislado sobre composición. '+title,frame:t=>fn(current.frame(t))});
export const films=[make('diffuse-sun','Menor luz direccional',reduceSun),make('low-horizon','Horizonte más oscuro',darkenHorizon),make('tower-stone','Piedra de torre envejecida',blueStone),make('calibrated','Ensamble calibrado',f=>blueStone(darkenHorizon(reduceSun(f))))];export const film=films[0];export default film;
