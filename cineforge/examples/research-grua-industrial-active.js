import {film as stone} from './research-grua-masonry-rain.js';
import {repaintCabin} from './research-grua-cabin-material.js';
export const film={...stone,id:'grua',title:'GRÚA · Contraluz en la bahía',description:'Recreación procedural de tres fotografías del usuario. Desgaste mineral y acero pintado calibrados por separado, con geometría, luz, cielo y cámaras conservados. No usa las fotos como textura.',frame:t=>repaintCabin(stone.frame(t))};
export const films=[film];
export default film;
