import {roundedBox,cylinder,plane} from '../src/geometry.js';
import {withMachiningPhase} from '../src/machining-phase.js';
const brass={kind:'brass',color:[.78,.55,.29],roughness:.27,metallic:.95,grain:.72};
const steel={kind:'steel',color:[.74,.79,.82],roughness:.28,metallic:.95,grain:.72};
const base=roundedBox(1.65,.21,1.35,.055,7);
const phaseA=withMachiningPhase(base,{axis:[0,0,1],pitch:.075});
const phaseB=withMachiningPhase(base,{axis:[.65,0,1],pitch:.075});
const radial=withMachiningPhase(cylinder(.72,.72,.21,192),{mode:'radial',axis:[0,1,0],pitch:.075});
const object=(id,mesh,material,position,rotation=[0,0,0])=>({id,groupId:id,category:'test',part:id,mesh,material,position,rotation,scale:[1,1,1]});
const coupons=[
 object('brass-coupon',phaseA,brass,[-1.85,.13,0],[0,.12,0]),
 object('steel-coupon',phaseB,steel,[0,.13,0],[0,-.17,0]),
 object('radial-coupon',radial,steel,[1.76,.13,0])
];
function build(id,kind,grainValue=null,fine=false){return {id,title:id,description:'Isolated brushed metal material comparison',duration:1,fps:24,cues:[],frame:t=>({time:t,camera:{eye:[2,4.7,5.4],target:[0,.12,0],fov:36,near:.03,far:30},shadowRadius:8,shadowTarget:[0,0,0],sun:{direction:[-1,2.1,-.8],color:[1,.94,.86],intensity:1.55,angularRadius:.19},environment:{skyTop:[.25,.25,.25],skyHorizon:[.48,.47,.45],fogColor:[.07,.07,.07],fogDensity:0,ambient:.75,exposure:1.10,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx',toneMap:{shadows:.10,highlights:.65}},objects:[...coupons.map((o,i)=>({...o,...(fine?{mesh:withMachiningPhase(o.mesh,i===2?{mode:'radial',axis:[0,1,0],pitch:.035}:{axis:i?[.65,0,1]:[0,0,1],pitch:.035})}:{}),material:{...o.material,...(kind?{kind}:{}),...(grainValue!=null?{grain:grainValue}:{})}})),object('backdrop',plane(30,30),{color:[.055,.058,.065],roughness:.95,metallic:0,grain:0},[0,0,0])]})};}
export const films=[build('metal-coupon-a'),build('metal-coupon-b','machined-metal'),build('metal-coupon-soft','machined-metal',.35),build('metal-coupon-fine','machined-metal',.35,true),build('metal-coupon-neutral-a',null,0),build('metal-coupon-neutral-b','machined-metal',0)];
export const film=films[0];export default film;
