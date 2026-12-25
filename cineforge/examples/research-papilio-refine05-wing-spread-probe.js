import {film as current,replaceTaperedWingPose} from './research-papilio-refine05-wing-pitch-probe.js';
export const film={...current,id:'papilio-refine05-wing-spread-probe',title:'PAPILIO · Sólo pose alar: pitch -0,08 y diedro delantero 0,78',frame:t=>replaceTaperedWingPose(current.frame(t),{foreSpread:.78,hindSpread:.42,pitch:-.08})};
export default film;
