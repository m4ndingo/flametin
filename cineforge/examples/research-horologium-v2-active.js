import {film as current} from './research-horologium-bed-bridge.js';
import {applyWatchRubyTint} from './research-horologium-ruby-tint.js';
import {applyWatchBrush} from './research-horologium-brushed.js';
export const film={...current,id:'horologium',title:'HOROLOGIUM · Corazón mecánico',description:'Revisión macro: base fresada con cajeados ciegos y escalonados, diez taladros y asientos conservados; puente de hombros asimétricos con dos ventanas y seis apoyos; metal anisótropo óptico GGX y rubí granate opaco. Dientes involuta, espiral y reducción inferior. No escape/par/lubricación ni transmisión real de rubí; F independiente fuera del motor.',frame:t=>applyWatchBrush(applyWatchRubyTint(current.frame(t),{color:[.20,.008,.043]}))};export default film;
