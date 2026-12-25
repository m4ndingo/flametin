import {film as palette,films as paletteFilms,isPaletteStone} from './research-grua-masonry-palette.js';
/** Third isolated subtest: stronger rain runoff on the calibrated palette.
 * No changes to RGB, relief geometry, other material values or illumination. */
export function stainPedestal(frame){return {...frame,objects:frame.objects.map(o=>isPaletteStone(o)?{...o,material:{...o.material,kind:'rain-stained-masonry'}}:o)};}
export const film={...palette,id:'grua-masonry-rain',title:'GRÚA · Escorrentía de lluvia',description:'Subprueba aislada del contraste de escorrentías minerales sobre albedo calibrado. Solo cambia la clase de material.',frame:t=>stainPedestal(palette.frame(t))};
export const films=[film,{...paletteFilms[1],id:'grua-masonry-rain-close',title:'GRÚA · Escorrentía sobre sillería',frame:t=>stainPedestal(paletteFilms[1].frame(t))}];
export default film;
