import {film as active} from './research-grua-active.js';
/** GRÚA material phase — only the machinery cabin. The historic casing is
 * painted pressed steel (a dielectric coating, not bare metallic reflectance).
 * Real corrugated ridges already exist as geometry. Use low-amplitude,
 * deterministic column-to-column coating variation; no emissive/lighting hack,
 * no image sampling, no replacement of the true window/mullion geometry.
 * This is a material-only approximation, not an actual glazing shader.
 */
const paint=(color,roughness,metallic,grain,kind='default')=>({color,roughness,metallic,grain,kind});
const families={
 housing:paint([.86,.89,.92],.57,.025,.060),
 door:paint([.83,.87,.91],.61,.030,.055),
 trim:paint([.62,.65,.69],.52,.11,.075,'steel'),
 panelJoint:paint([.75,.79,.83],.60,.045,.045),
 window:paint([.36,.44,.53],.24,.025,.012),
 roof:paint([.71,.75,.79],.58,.11,.085,'steel'),
 underside:paint([.62,.66,.70],.63,.085,.085,'steel'),
};
// Five restrained paint bands across existing vertical corrugation columns.
// Every interrupted segment of an individual corrugation receives the same
// paint. Values are generic/seeded, not extracted from any reference photo.
const ribPaint=new Map(Array.from({length:5},(_,k)=>[k-2,paint([.865,.895,.925].map(v=>v+(k-2)*.010),.59,.025,.058)]));
function columnVariation(part){const m=/^corrugation-(-?1)-(\d+)(?:-lo|-hi)?$/.exec(part);if(!m)return 0;const side=Number(m[1]),i=Number(m[2]),n=.65*Math.sin(i*.22+side*.9)+.35*Math.cos(i*.47-side*.45);return Math.round(n*2);}
export function cabinMaterial(o){if(o.groupId!=='crane-cabin')return o.material;const p=o.part;
 if(/^corrugation-/.test(p))return ribPaint.get(columnVariation(p));
 if(p==='housing')return families.housing;
 if(p==='side-service-door')return families.door;
 if(p.endsWith('-glass'))return families.window;
 if(p.includes('panel-joint')||p.includes('panel-seam'))return families.panelJoint;
 if(p==='pitched-roof'||p==='roof-vent')return families.roof;
 if(p==='floor-rim'||p.startsWith('underbrace'))return families.underside;
 return families.trim;
}
export function repaintCabin(frame){return {...frame,objects:frame.objects.map(o=>o.groupId==='crane-cabin'?{...o,material:cabinMaterial(o)}:o)};}
export const film={...active,id:'grua-cabin-material',title:'GRÚA · Acero pintado de la caseta',description:'Subprueba aislada del material de caseta y ventanas: recubrimiento dieléctrico gris, acero en perfilería y desgaste sutil por columnas reales. Misma geometría de todo el mundo, cámara, luz y cielo.',frame:t=>repaintCabin(active.frame(t))};
// Matched close-up on original-scale specimen, same neutral lighting/camera in
// both A/B. The main film above restores the exact active camera/light/sky.
const closeCamera={eye:[7.95,9.30,19.5],target:[5.55,7.40,0],fov:29,near:.06,far:90};
const closeSun={direction:[-.55,.74,.72],color:[1,1,1],intensity:2.4};
const closeEnvironment={skyTop:[.25,.25,.25],skyHorizon:[.45,.45,.45],fogColor:[.45,.45,.45],fogDensity:0,ambient:.65,exposure:1};
function close(original,state){return {...original,id:'grua-cabin-close-'+state,title:'GRÚA · Caseta gris pintada '+state,description:'Material original frente a pintura industrial, espécimen aislado a escala original. Misma luz neutra y cámara.',frame(t){const f=original.frame(t);return {...f,objects:f.objects.filter(o=>o.groupId==='crane-cabin'),camera:closeCamera,sun:closeSun,environment:closeEnvironment,shadowTarget:[5.55,7.40,0],shadowRadius:8}}};}
export const films=[film,close(active,'before'),close(film,'after')];
export default film;
