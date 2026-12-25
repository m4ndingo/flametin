// Optional post-only dynamic-range controls. Both zero retains the legacy ACES expression.
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));
const unit=x=>Number.isFinite(x)?clamp(x):0;
export const toneMapUniforms=environment=>({shadows:unit(environment?.toneMap?.shadows),highlights:unit(environment?.toneMap?.highlights)});
export const TONE_KNEE=.85,TONE_TOE=.22,TONE_POWER=.40;
export const legacyTone=x=>clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14));
const k=TONE_KNEE,n=2.51*k*k+.03*k,d=2.43*k*k+.59*k+.14,yk=n/d,sk=((5.02*k+.03)*d-n*(4.86*k+.59))/(d*d);
export function softShoulder(x){return x<=k?legacyTone(x):1-(1-yk)*Math.pow(1+(x-k)*sk/(TONE_POWER*(1-yk)),-TONE_POWER);}
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
// CPU reference of the shader mapping, before display gamma or dithering.
export function toneMapLinearRGB(rgb,{shadows=0,highlights=0}={}){
 const x=rgb.map(v=>Number.isFinite(v)?Math.max(0,v):0),s=unit(shadows),h=unit(highlights);let mapped=x.map(legacyTone);
 if(h>0){const peak=Math.max(...x);let shaped=x.map(softShoulder);if(peak>k){const peakOut=softShoulder(peak),weight=.65*smooth(k,2.4,peak);shaped=shaped.map((v,i)=>mix(v,x[i]*peakOut/peak,weight));}mapped=mapped.map((v,i)=>mix(v,shaped[i],h));}
 if(s>0){const y=.2126*mapped[0]+.7152*mapped[1]+.0722*mapped[2];if(y>0&&y<TONE_TOE){const z=1-y/TONE_TOE,gain=Math.min(1+2.4*s*z*z,1/Math.max(1e-8,...mapped));mapped=mapped.map(v=>v*gain);}}
 return mapped.map(v=>clamp(v));
}
