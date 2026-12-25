import {film as current,compositionFrame} from './research-lumen-composition.js';
import {darkenHorizon} from './research-lumen-calibration.js';
export function raiseAmbient(f){return {...f,environment:{...f.environment,ambient:.65}}}
export function whitewash(f){return {...f,objects:f.objects.map(o=>o.id.startsWith('lumen-faro-tower-')&&['tower','masonry-facing'].includes(o.part)?{...o,material:{...o.material,color:[.86,.86,.83]}}:o)}}
export function slateMineral(f){return {...f,objects:f.objects.map(o=>o.id==='lumen-promontory-bedrock'?{...o,material:{...o.material,kind:'mineral-microfacet-varied',grain:.85}}:o)}}
const make=(id,title,fn)=>({...current,id:'lumen-'+id,title:'LUMEN · '+title,description:'Prueba de acabado aislada: '+title+'. Misma composición y geometría (excepto máscara de espuma).',frame:t=>fn(current.frame(t),t)});
export const films=[make('ambient-fill','Luz ambiente .65',raiseAmbient),make('whitewash','Albedo blanco del faro',whitewash),make('slate-mineral','Microfacetas minerales',slateMineral),make('foam-surf','Espuma costera encaje .18',(f,t)=>compositionFrame(t,{foamProfile:'lace',coastalThreshold:.18})),make('finish','Conjunto alternativo de acabado',(f,t)=>whitewash(raiseAmbient(darkenHorizon(compositionFrame(t,{foamProfile:'lace',coastalThreshold:.18})))))];export const film=films[0];export default film;
