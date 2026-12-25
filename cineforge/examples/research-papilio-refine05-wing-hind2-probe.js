import {film as current,replaceTaperedWingPose} from './research-papilio-refine05-wing-pitch-probe.js';
export const film={...current,id:'papilio-refine05-wing-hind2-probe',title:'PAPILIO · Sólo pose alar: pitch -0,08 y diedros 0,90/0,12',frame:t=>replaceTaperedWingPose(current.frame(t),{foreSpread:.90,hindSpread:.12,pitch:-.08})};
export default film;
