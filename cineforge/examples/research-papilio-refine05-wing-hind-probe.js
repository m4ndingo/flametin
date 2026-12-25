import {film as current,replaceTaperedWingPose} from './research-papilio-refine05-wing-pitch-probe.js';
export const film={...current,id:'papilio-refine05-wing-hind-probe',title:'PAPILIO · Sólo pose alar: pitch -0,08 y diedros 0,78/0,12',frame:t=>replaceTaperedWingPose(current.frame(t),{foreSpread:.78,hindSpread:.12,pitch:-.08})};
export default film;
