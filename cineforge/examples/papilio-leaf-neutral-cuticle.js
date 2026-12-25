import {films as originals} from './papilio-leaf-neutral.js';
/** POC: same geometry, numeric color/roughness/grain and lighting; reuse the
 * existing filtered shallow dielectric glaze coating as a wax-cuticle optical
 * proxy. It is not a botanical BSDF, and no new shader is introduced. */
export const applyPapilioCuticle=frame=>({...frame,objects:frame.objects.map(o=>o.id==='papilio-leaf-blade'?{...o,material:{...o.material,kind:'glazed-ceramic'}}:o)});
export const film={...originals.find(f=>f.id==='papilio-leaf-natural-refined'),id:'papilio-leaf-cuticle',title:'PAPILIO · Cutícula dieléctrica P/R',description:'Experimento aislado: película de brillo de esmalte reutilizada como aproximación de la cera foliar; no altera geometría, luz, color, rugosidad ni grano nominales. No es BSDF foliar validada ni modelo de transmisión.',frame(t){return applyPapilioCuticle(originals.find(f=>f.id==='papilio-leaf-natural-refined').frame(t));}};export const films=[film];export default film;
