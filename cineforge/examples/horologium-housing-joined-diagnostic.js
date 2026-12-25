import {films} from './horologium-housing-diagnostic.js';
import {createJoinedWatchHousing} from '../src/watch-housing-joined.js';
const base=films.find(f=>f.id==='horologium-housing-neutral-refined');
const matte={kind:'default',color:[.49,.49,.49],roughness:.82,metallic:0,grain:0};
const housing=createJoinedWatchHousing().map(o=>({...o,material:matte}));
export const film={...base,id:'horologium-housing-neutral-joined',title:'HOROLOGIUM · puente unido neutro',description:'Únicamente la geometría del puente superior unido, seis agujeros reales, comparación neutral con cámara y luz fijas.',frame(t){return {...base.frame(t),objects:housing};}};export default film;
