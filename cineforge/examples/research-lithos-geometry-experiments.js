import {films as originals} from './research-lithos.js';
export const films=originals.map(f=>({...f,id:f.id==='lithos'?'lithos-refined':f.id}));
export const film=films[1]; 
export default films;
