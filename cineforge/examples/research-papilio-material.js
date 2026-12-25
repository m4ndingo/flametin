import {createPapilio} from './papilio-scene.js';
import {applyButterflyAntennaRefinement} from '../src/butterfly-antenna-v2.js';
import {applyPapilioCuticle} from './papilio-leaf-neutral-cuticle.js';
const base=createPapilio({id:'papilio-material',wings:'anatomy',body:'face',leaf:'refined',scalePalette:'matched'});
export const film={...base,title:'PAPILIO · Escamas y cutícula',description:'Ensamble con antenas elevadas, escala de color relativa a pigmento de célula, cutícula dieléctrica de hoja como proxy de cera. Misma geometría que la variante de antenas altas; sin óptica espectral ni verdadera transmisión alar.',frame(t){const f=base.frame(t);return applyPapilioCuticle({...f,objects:applyButterflyAntennaRefinement({objects:f.objects},{pose:'tall'}).objects});}};export default film;
