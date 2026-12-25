import {film as current} from './horologium-housing-joined-diagnostic.js';
import {createJoinedWatchHousingSmooth} from '../src/watch-housing-joined-smooth.js';
const matte={kind:'default',color:[.49,.49,.49],roughness:.82,metallic:0,grain:0};
const housing=createJoinedWatchHousingSmooth().map(o=>({...o,material:matte}));
export const film={...current,id:'horologium-housing-neutral-smooth',title:'HOROLOGIUM · puente unido contorno suave neutro',description:'Únicamente la curva interior monotónica y su bisel .022, misma luz/material y seis bores/soportes.',frame(t){return {...current.frame(t),objects:housing};}};export default film;
