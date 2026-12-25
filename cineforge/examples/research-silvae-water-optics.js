import {silvae as current} from './silvae.js';
const wrap=(suffix,color)=>({...current,id:'silvae-water-'+suffix,title:'SÍLVAE · Óptica del agua '+suffix,description:'Experimento material: color del agua controla absorción y dispersión existentes, resto exacto.',frame(t){const f=current.frame(t);return {...f,objects:f.objects.map(o=>o.material?.kind==='water'?{...o,material:{...o.material,color}}:o)};}});
export const films=[wrap('absorbing',[.08,.12,.065]),wrap('clear',[.5,.58,.48])];export const film=films[0];export default film;
