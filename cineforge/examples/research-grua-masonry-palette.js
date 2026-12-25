import {film as shaderRevision} from './research-grua-masonry.js';
import {films as neutral} from './research-grua-masonry-diagnostic.js';
/** Separate sRGB palette calibration of the already-dressed stone shader.
 * These are artistic estimates for diffuse reflectance under equal backlight;
 * not pixel sampling, measured albedo, or baked shadow. Only RGB changes. */
export const isPaletteStone=o=>o.groupId==='crane-base'&&o.material.kind==='weathered-masonry';
export function calibrateMasonryPalette(frame){return {...frame,objects:frame.objects.map(o=>{
 if(!isPaletteStone(o))return o;
 const c=o.material.color,mean=c.reduce((a,b)=>a+b,0)/3, mortar=o.part==='mortar-core';
 // Preserve the five original stone hues/tone ranks but bring their base
 // reflectance nearer a dressed pale-grey sedimentary stone, not black rock.
 const tone=mortar?.54:.73+(mean-.465)*1.40;
 const color=c.map((v,i)=>Math.min(.80,Math.max(.45,tone+(v-mean)*.48+[.004,.003,.001][i])));
 return {...o,material:{...o.material,color}};
})};}
export const film={...shaderRevision,id:'grua-masonry-palette',title:'GRÚA · Sillería, albedo calibrado',description:'Subprueba aislada del albedo gris de la sillería. Mantiene el nuevo desgaste procedural, resto de materiales, geometría, luz, cámara y cielo.',frame:t=>calibrateMasonryPalette(shaderRevision.frame(t))};
export const films=[film,{...neutral[1],id:'grua-masonry-palette-close',title:'GRÚA · Sillería con albedo calibrado',frame:t=>calibrateMasonryPalette(neutral[1].frame(t))}];
export default film;
