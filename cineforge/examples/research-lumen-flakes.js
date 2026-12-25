import {film as current} from './research-lumen-active.js';
import {wideCoastOptions} from './research-lumen-proportion.js';
import {createCoastalRock} from '../src/coastal-rock-geometry.js';
import {widenCoastalForeground} from '../src/coastal-foreground-geometry.js';
import {refineCoastalFlakes} from '../src/coastal-flake-geometry.js';
// Exact actual broad rock macro, same source topology and widened planform.
const macro=widenCoastalForeground(createCoastalRock({...wideCoastOptions,revision:'refined'})[0].mesh,{startZ:0,fullZ:20,shift:6.4});
const opts={macroMesh:macro,seed:9813,support:wideCoastOptions.lighthouse,detailBounds:{minZ:1},detail:2,strength:1};
let cache=null;
export function applyCoastalFlakes(f){return {...f,objects:f.objects.map(o=>{if(o.id!=='lumen-promontory-bedrock')return o;if(!cache||cache.source!==o.mesh)cache={source:o.mesh,mesh:refineCoastalFlakes(o.mesh,opts)};return {...o,mesh:cache.mesh};})};}
export const film={...current,id:'lumen-flakes',title:'LUMEN · Láminas fracturadas',description:'Experimento de geometría únicamente: escamas de pizarra en planos inclinados irregulares, juntas de varias escalas, subdivisión adaptativa. Costa marina, soporte del faro, agua y materiales sin cambios.',frame:t=>applyCoastalFlakes(current.frame(t))};
