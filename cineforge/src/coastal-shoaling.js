/** Localized analytical shoreward wave train. A geometry-only, finite-depth
 * approximation, not a shallow-water solver or overturning/free-surface CFD.
 * d is positive seawards, signed from actual rock/waterline geometry. The
 * asymmetric peaked profile has zero mean over a phase (Bessel/exponential
 * mean), envelope vanishes at dry edge and offshore beyond the chosen band.
 * Alongshore group/phase modulation prevents a uniform artificial wall.
 * The result's height/slope/curvature are used by water AND foam generation.
 */
const TAU=2*Math.PI,G=9.81,clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u);};
export const COASTAL_SHOALING_DEFAULTS=Object.freeze({wavelength:4.8,depth:1.10,amplitude:.79,phase:2.55,near:.22,inner:1.35,outer:5.2,far:8.4,sharpness:2});
// Numerically integrate the phase mean once, not fitted to a shot or image.
export function createCoastalShoaling(o={}){
 const p={...COASTAL_SHOALING_DEFAULTS,...o};
 if(!Number.isFinite(p.wavelength)||p.wavelength<2||p.wavelength>16||!Number.isFinite(p.depth)||p.depth<.25||p.depth>6||!Number.isFinite(p.amplitude)||p.amplitude<0||p.amplitude>1.5||!Number.isFinite(p.phase)||!Number.isFinite(p.near)||!(p.near>=.08&&p.near<p.inner&&p.inner<p.outer&&p.outer<p.far&&p.far<=20)||!Number.isFinite(p.sharpness)||p.sharpness<.8||p.sharpness>4)throw RangeError('coastal shoaling settings');
 const k=TAU/p.wavelength,omega=Math.sqrt(G*k*Math.tanh(k*p.depth));
 let mean=0;for(let i=0;i<512;i++)mean+=Math.exp(p.sharpness*(Math.cos(TAU*i/512)-1))/512;
 const support=d=>Number.isFinite(d)&&d>p.near&&d<p.far;
 const height=(d,z,t)=>{
  if(!support(d))return 0;
  const taper=smooth(p.near,p.inner,d)*(1-smooth(p.outer,p.far,d));
  const group=.7+.17*Math.sin(.28*z-.63*t)+.13*Math.sin(.49*z+.24*t+1.1);
  const phi=k*d+omega*t+p.phase+.33*Math.sin(.27*z+.21*t)+.17*Math.sin(.61*z-.29*t+.4);
  return p.amplitude*taper*group*(Math.exp(p.sharpness*(Math.cos(phi)-1))-mean);
 };
 // Derivatives of the local signed-distance profile, then chain rule using the
 // same distance sampler's derivative. Zero-height branch is exact elsewhere.
 const sample=(d,z,t,ddx,ddz)=>{
  if(!support(d))return {height:0,dx:0,dz:0,curvature:0};
  const h=.025,y=height(d,z,t),xp=height(d+h,z,t),xm=height(d-h,z,t),zp=height(d,z+h,t),zm=height(d,z-h,t);
  const hd=(xp-xm)/(2*h),hz=(zp-zm)/(2*h),hdd=(xp-2*y+xm)/(h*h),hzz=(zp-2*y+zm)/(h*h),hdz=(height(d+h,z+h,t)-height(d+h,z-h,t)-height(d-h,z+h,t)+height(d-h,z-h,t))/(4*h*h);
  return {height:y,dx:hd*ddx,dz:hd*ddz+hz,curvature:-(hdd*(ddx*ddx+ddz*ddz)+2*hdz*ddz+hzz)};
 };
 return {settings:p,phaseMean:mean,angularFrequency:omega,phaseSpeed:omega/k,support,height,sample};
}
