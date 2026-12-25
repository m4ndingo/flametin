import {film as current} from './research-papilio-active.js';
import {createButterflyWings} from '../src/butterfly-wings.js';
import {applyPapilioThinWing} from './research-papilio-thin-wing.js';
/** Candidate wing silhouette and venation only. Same body, leaf, background,
 * lighting, camera, scale palette, seed, root frame, and all other objects. */
export const film={...current,id:'papilio-refine05-wing',title:'PAPILIO · Anatomía afilada y venación fina',
 frame(t){
   const f=current.frame(t);
   const wings=createButterflyWings({revision:'tapered',seed:511,spread:.60,foreSpread:.65,hindSpread:.42,pitch:-.30,scalePalette:'matched'});
   return applyPapilioThinWing({...f,objects:[...f.objects.filter(o=>!o.id?.startsWith('papilio-wing-')),...wings]});
 }};
export default film;
