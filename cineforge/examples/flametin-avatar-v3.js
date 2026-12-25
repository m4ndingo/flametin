/** Same reference-constrained geometry as V2, with a calmer directional
 * studio lighting rig. No post-editing of the render or reference assets. */
import {film as base} from './flametin-avatar-v2.js';
export const film={...base,id:'flametin-avatar-v3',title:'Flametín · Procedural studio portrait',frame(t){
 const f=base.frame(t);
 return {...f,sun:{...f.sun,direction:[-.66,.49,.59],intensity:1.04,angularRadius:.19},
 environment:{...f.environment,ambient:.33,exposure:.86,toneMap:{shadows:.07,highlights:.65}},
 lights:[{position:[3.0,3.8,4.0],color:[1,.95,.9],intensity:1.65}]};
}};
export default film;
