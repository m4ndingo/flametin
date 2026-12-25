import {film as current} from './papilio-body-neutral-face.js';
import {applyButterflyAntennaRefinement} from '../src/butterfly-antenna-v2.js';
// Same neutral color/light/pose, a larger fixed crop includes both profiles.
const camera={eye:[1.15,1.75,-4.85],target:[0,.49,.02],fov:36,near:.025,far:25};
export const films=['before','tall'].map(pose=>({...current,id:'papilio-antenna-neutral-'+pose,title:'PAPILIO · Antenna neutral '+pose,frame(t){const f=current.frame(t);return {...f,camera,objects:pose==='tall'?applyButterflyAntennaRefinement({objects:f.objects},{pose:'tall'}).objects:f.objects};}}));
export const film=films[1];export default film;
