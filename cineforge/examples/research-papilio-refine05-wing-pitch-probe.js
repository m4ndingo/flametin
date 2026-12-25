import {film as current} from './research-papilio-refine05-wing.js';
import {createButterflyWings} from '../src/butterfly-wings.js';
import {applyPapilioThinWing} from './research-papilio-thin-wing.js';
export function replaceTaperedWingPose(frame,{foreSpread=.65,hindSpread=.42,pitch=-.08}={}) {
 const wings=createButterflyWings({revision:'tapered',seed:511,spread:.60,foreSpread,hindSpread,pitch,scalePalette:'matched'});
 return applyPapilioThinWing({...frame,objects:[...frame.objects.filter(o=>!o.id?.startsWith('papilio-wing-')),...wings]});
}
export const film={...current,id:'papilio-refine05-wing-pitch-probe',title:'PAPILIO · Sólo pose alar: pitch -0,08',frame:t=>replaceTaperedWingPose(current.frame(t))};
export default film;
