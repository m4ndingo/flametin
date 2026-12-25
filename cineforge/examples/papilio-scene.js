import {createMacroGarden,createMacroUnderstory} from '../src/macro-garden.js';
import {createButterflyWings} from '../src/butterfly-wings.js';
import {createButterflyBody} from '../src/butterfly-body.js';
import {applyButterflyFaceRefinement} from '../src/butterfly-body-face-v2.js';
import {createPapilioLeaf} from '../src/papilio-leaf.js';
const backdrops={near:createMacroGarden({seed:811,depth:7,count:26}),far:createMacroGarden({seed:811,depth:20,count:16})};backdrops.understory=[...backdrops.far,...createMacroUnderstory()];
// Frozen framing for A/B geometry; low front three-quarter macro angle. The
// distant garden is real geometry and atmosphere, not true lens blur.
export const papilioCamera={eye:[.55,3.8,-5.7],target:[0,.49,0],fov:34,near:.035,far:90};
export const papilioSun={direction:[-.45,.85,-.45],color:[1,.88,.68],intensity:3.2,angularRadius:.15};
export const papilioEnvironment={skyTop:[.14,.20,.12],skyHorizon:[.035,.059,.024],fogColor:[.055,.091,.037],fogDensity:.019,ambient:.74,exposure:1.04,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx',rasterPointMode:'physical-approx',toneMap:{shadows:.19,highlights:.44}};
const cases=new Map();
function parts(variants){let k=JSON.stringify(variants);if(!cases.has(k)){
 const leaf=createPapilioLeaf({revision:variants.leaf,seed:5293});let body=createButterflyBody({id:'papilio-body',yLeaf:-.65,footHeight:leaf.height,revision:variants.body==='face'?'refined':variants.body});
 if(variants.body==='face')body=applyButterflyFaceRefinement(body);
 const wings=createButterflyWings({revision:variants.wings,seed:511,spread:variants.spread??.60,foreSpread:variants.foreSpread,hindSpread:variants.hindSpread,pitch:variants.pitch,scalePalette:variants.scalePalette,origin:[0,0,0]});
 cases.set(k,{leaf,body,wings,objects:[...backdrops[variants.background??'near'],...leaf.objects,...body.objects,...wings]});
 }return cases.get(k);}
export function createPapilio({id='papilio',title='PAPILIO · Ala de ámbar',wings='baseline',body='baseline',leaf='baseline',spread=.60,foreSpread=.65,hindSpread=.42,pitch=-.30,scalePalette='legacy',background='far',camera=papilioCamera,sun=papilioSun,environment=papilioEnvironment}={}){
 const variants={wings,body,leaf,spread,foreSpread,hindSpread,pitch,scalePalette,background};return {id,title,description:'Macro original de una mariposa sobre hoja húmeda, cuatro alas con estructura, venas y pigmentación procedurales, cuerpo, antenas y seis patas, hoja y gotas geométricas. Fondo de vegetación distante, sin fotografía/textura externa ni óptica de cámara focal real. F independiente sólo para evaluación.',duration:8,fps:24,hasLocalLights:false,cues:[{start:0,end:2.7,es:'Cuatro alas con forma paramétrica, venas y patrón.',en:'Four parametric wings with veins and pattern.',formula:'S(u,v)'},{start:2.7,end:5.3,es:'Tórax, segmentos, antenas y seis patas en contacto con hoja.',en:'Thorax, segments, antennae and six feet on the leaf.',formula:'pᵢ ∈ S_leaf'},{start:5.3,end:8,es:'Hoja curva, nervios, gotas y jardín procedural.',en:'Curved leaf, veins, droplets and procedural garden.',formula:'h(x,z)'}],frame(t){return {time:t,camera,sun,environment,shadowTarget:[0,0,0],shadowRadius:5,lights:[],objects:parts(variants).objects};}};
}
export const inspectPapilioParts=(variants={wings:'anatomy',body:'face',leaf:'refined',spread:.60,foreSpread:.65,hindSpread:.42,pitch:-.30,background:'far'})=>parts(variants);
