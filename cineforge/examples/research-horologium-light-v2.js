import {film as current} from './research-horologium-active.js';
// Direction of studio key only. Aim near—but deliberately not exactly at—the
// dominant +Y plane's mirror direction for the locked macro camera. Existing
// finite solar disk, energy, color, environment and display remain identical.
// This models a distant finite directional source rather than a true softbox.
export function applyWatchRakingKey(f) {
  return {...f,sun:{...f.sun,direction:[.14,.86,-.80]}};
}
export const film={...current,id:'horologium-light-v2',title:'HOROLOGIUM · Luz de estudio en reflexión oblicua',description:'Experimento controlado de dirección solar solamente. Disco direccional finito y potencia intactos; se orienta hacia el cuadrante de reflexión de los planos metálicos para evaluar gradiente y separación visual, sin cambiar cámara, mallas, materiales, ambiente ni exposición.',frame:t=>applyWatchRakingKey(current.frame(t))};
export default film;
