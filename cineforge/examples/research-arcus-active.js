import {createArcusLightStudy} from './arcus-light-study-poc.js';
/** Independently selected opt-in lighting only over the frozen combined geometry. */
const current=createArcusLightStudy('sun-sky-deep-brighter');
export const film={...current,id:'arcus',title:'ARCUS · El arco del viento'};
export default film;
