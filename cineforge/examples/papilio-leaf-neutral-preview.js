import {films as originals} from './papilio-leaf-neutral.js';
// Preview shadow-map only. Physical rays still see every blade and vein.
export const films=originals.filter(f=>f.id.endsWith('-refined')).map(f=>({...f,id:f.id+'-leaf-shadow-off',title:f.title+' · sombra propia P omitida',frame(t){const a=f.frame(t);return {...a,objects:a.objects.map(o=>o.part.startsWith('dew')?o:{...o,castShadow:false})};}}));export const film=films[0];export default film;
