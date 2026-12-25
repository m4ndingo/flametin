import {films} from './research-ceramica-refined-candidates.js';
import {applyTactileGlaze} from './research-ceramica-tactile-glaze.js';
const refined=films.find(f=>f.id==='ceramica-refined-lens');
export const film={...refined,id:'ceramica',title:'CERÁMICA · La arcilla y el lino',description:'Bodegón procedural con vasija y platillo de perfil refinado, caída orgánica del lino, esmalte mineral irregular, luz de ventana aproximada y perspectiva comprimida. Referencia independiente, no usada como textura.',frame:t=>applyTactileGlaze(refined.frame(t))};
export default film;
