import {film as current} from './research-lumen-active.js';
import {wideCoastOptions} from './research-lumen-proportion.js';
import {createCoastalRock} from '../src/coastal-rock-geometry.js';
import {widenCoastalForeground} from '../src/coastal-foreground-geometry.js';
import {refineCoastalFlakes} from '../src/coastal-flake-geometry.js';
const macro=widenCoastalForeground(createCoastalRock({...wideCoastOptions,revision:'refined'})[0].mesh,{startZ:0,fullZ:20,shift:6.4});
const opts={macroMesh:macro,seed:9813,support:wideCoastOptions.lighthouse,detailBounds:{minZ:1},detail:2,strength:1,edgeFeather:.70};
let cache=null;
export function applyCoastalFlakesFeather(f){return {...f,objects:f.objects.map(o=>{if(o.id!=='lumen-promontory-bedrock')return o;if(!cache||cache.source!==o.mesh)cache={source:o.mesh,mesh:refineCoastalFlakes(o.mesh,opts)};return {...o,mesh:cache.mesh};})};}
export const film={...current,id:'lumen-flakes-feather',title:'LUMEN · Láminas fracturadas / transición',description:'Únicamente una transición geométrica local de 70 cm junto a borde preservado, con mismos estratos, escamas, cámara, luz, material, costa marina y soporte.',frame:t=>applyCoastalFlakesFeather(current.frame(t))};
