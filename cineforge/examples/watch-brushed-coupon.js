import {films as originals} from './watch-metal-coupon.js';
const c=originals[0],neutral=originals.find(f=>f.id==='metal-coupon-neutral-a');
const make=(id,source,enable)=>({...source,id,frame:t=>{const f=source.frame(t);return {...f,objects:f.objects.map(o=>enable&&o.id!=='backdrop'?{...o,material:{...o.material,kind:'brushed-metal'}}:o)};}});
export const films=[make('brush-coupon-a',c,false),make('brush-coupon-b',c,true),make('brush-coupon-neutral-a',neutral,false),make('brush-coupon-neutral-b',neutral,true)]; export const film=films[0];export default film;
