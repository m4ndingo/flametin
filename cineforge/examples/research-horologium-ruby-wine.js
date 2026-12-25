import {film as current} from './research-horologium-active.js';
import {applyWatchRubyTint} from './research-horologium-ruby-tint.js';
export const film={...current,id:'horologium-ruby-wine',title:'HOROLOGIUM · Color rubí intermedio',description:'Experimento de tinte aislado, material opaco sin transmisión; geometría, luz, exposición, rugosidad y metalizado constantes.',frame:t=>applyWatchRubyTint(current.frame(t),{color:[.20,.008,.043]})};export default film;
