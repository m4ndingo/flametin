// Optional authored A/B/C scene for the Gaussian PSF route. Not in official
// catalog; still needs actual browser/device and visual-quality review.
import {box,sphere} from '../src/geometry.js';
const filament=box(.64,.032,.035),diagonal=box(.54,.032,.035),bulb=sphere(.048,24,16),panel=box(2.28,1.56,.04);
const steel={kind:'default',color:[.025,.028,.034],roughness:.72,metallic:.15,grain:0};
const glow=(color,emissive)=>({kind:'emissive',color,emissive,roughness:.3,grain:0});
const o=(id,mesh,material,position,rotation=[0,0,0])=>({id,mesh,material,position,rotation,scale:[1,1,1],castShadow:false});
function frame(t,mode){
 const time=Math.max(0,Math.min(3,t));const response={intensity:.3,threshold:1.05,radius:1.35};
 const bloom=mode==='off'?0:mode==='gaussian'?{...response,kernel:'gaussian'}:response;
 return {time,objects:[o('dark-panel',panel,steel,[0,0,-.08]),o('horizontal-emitter',filament,glow([1,.65,.25],9),[-.47,.34,.02]),o('diagonal-emitter',diagonal,glow([.3,.65,1],9),[.47,.32,.02],[0,0,Math.PI/4]),o('moving-point-emitter',bulb,glow([1,.2,.1],13),[-.35+.7*time/3,-.24,.02]),o('reference-dim-point',bulb,glow([.7,.7,.7],.28),[.76,-.28,.02])],camera:{eye:[0,0,3.8],target:[0,0,0],fov:36,near:.01,far:16},sun:{direction:[.15,1,.4],color:[1,1,1],intensity:0},environment:{skyTop:[0,0,0],skyHorizon:[0,0,0],fogColor:[0,0,0],fogDensity:0,ambient:.2,exposure:1,vacuum:{},bloom},shadowTarget:[0,0,0],shadowRadius:2};
}
export const films=['off','legacy','gaussian'].map(mode=>({id:'c63-bloom-'+mode,title:`C63 · HDR bloom ${mode}`,duration:3,fps:24,frame:t=>frame(t,mode)}));
