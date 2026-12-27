/** Experimental WebGL2 single-scattering atmosphere. No clouds. Shares the
 * validated world-unit environment contract with physical R. This P estimate
 * uses an opaque raster hit position, one reflected ray and one diffuse-sky
 * direction, not traced local GI, or hidden geometry/disocclusion. */
export const rasterAtmosphereGLSL=`
uniform vec4 uAtmCenterGround,uAtmTopHeightsG,uAtmRayleighSteps,uAtmMieSteps,uAtmMieExt,uAtmUnits;
const float ATM_PI=3.141592653589793;
const float ATM_INF=1e20;
// World-unit radius and optical coefficients, in a single camera/planet frame.
vec2 atmRoots(vec3 o,vec3 d,float r){
 vec3 p=o-uAtmCenterGround.xyz;float b=dot(p,d),per=length(p-d*b);
 float disc=(r-per)*(r+per);
 if(disc<0.)return vec2(ATM_INF,-ATM_INF);
 float s=sqrt(max(disc,0.)),lo=-b-s,hi=-b+s,rr=length(p),c=(rr-r)*(rr+r);
 if(abs(lo)>abs(hi)&&abs(lo)>1e-5)hi=c/lo;
 else if(abs(hi)>1e-5)lo=c/hi;
 return vec2(min(lo,hi),max(lo,hi));
}
float atmGroundTolerance(){return max(6./uAtmUnits.x,1e-6*uAtmCenterGround.w);}
float atmGroundHit(vec3 o,vec3 d){
 vec3 p=o-uAtmCenterGround.xyz;float h=length(p)-uAtmCenterGround.w;
 if(h < -atmGroundTolerance())return 0.;
 vec2 t=atmRoots(o,d,uAtmCenterGround.w);
 if(t.y<t.x||t.y<0.)return ATM_INF;
 // A tolerated surface at/below ground can look outward. An inward ray
 // intersects the planet immediately rather than sampling below ground.
 if(h<=0.&&dot(p,d)<0.)return 0.;
 // The nonzero near root is a real entry even if its distance is very short.
 if(t.x>0.)return t.x;
 return ATM_INF;
}
vec2 atmDensities(vec3 q){
 float h=max(0.,length(q-uAtmCenterGround.xyz)-uAtmCenterGround.w);
 return exp(-h/uAtmTopHeightsG.yz);
}
// Split at the closest point of the ray. Both halves allocate equal
// samples (left gets extra on odd N), concentrated toward closest height.
// Integrate in eye→far order for transmittance-weighted view radiance.
int atmLeftCount(float a,float c,float b,int n){
 bool left=c-a>1e-6,right=b-c>1e-6;
 return left?(right?(n+1)/2:n):0;
}
vec2 atmCell(float a,float c,float b,int count,int i,int leftN){
 if(i<leftN){
  float x=1.-float(i)/float(leftN),y=1.-float(i+1)/float(leftN);
  return c-(c-a)*vec2(x*x,y*y);
 }
 int m=count-leftN,j=i-leftN;float x=float(j)/float(m),y=float(j+1)/float(m);
 return c+(b-c)*vec2(x*x,y*y);
}
vec3 atmExt(vec2 r){return uAtmRayleighSteps.xyz*r.x+uAtmMieExt.xyz*r.y;}
vec2 atmOpticalDensity(vec3 o,vec3 d,float a,float b,int n){
 if(b<=a)return vec2(0.);
 float c=clamp(-dot(o-uAtmCenterGround.xyz,d),a,b);int leftN=atmLeftCount(a,c,b,n),rightN=b-c>1e-6?n-leftN:0;
 vec2 tau=vec2(0.);
 for(int i=0;i<32;i++){
  if(i>=leftN+rightN)break;vec2 e=atmCell(a,c,b,leftN+rightN,i,leftN);
  tau+=atmDensities(o+d*((e.x+e.y)*.5))*max(0.,e.y-e.x);
 }
 return tau;
}
vec3 atmSunT(vec3 q,vec3 s){
 if(atmGroundHit(q,s)<ATM_INF)return vec3(0.);
 vec2 t=atmRoots(q,s,uAtmTopHeightsG.x);if(t.y<=0.||t.y<=t.x)return vec3(1.);
 float a=max(0.,t.x),b=t.y;
 return exp(-atmExt(atmOpticalDensity(q,s,a,b,int(uAtmMieSteps.w))));
}
float atmRayleighPhase(float mu){return 3.*(1.+mu*mu)/(16.*ATM_PI);}
float atmMiePhase(float mu){float g=uAtmTopHeightsG.w;return (1.-g*g)/(4.*ATM_PI*pow(max(1e-8,1.+g*g-2.*g*mu),1.5));}
struct AtmPath{vec3 scatter;vec3 trans;float blocked;};
AtmPath atmTrace(vec3 o,vec3 d,float maxDist,vec3 sunDir,vec3 irradiance){
 AtmPath outp=AtmPath(vec3(0.),vec3(1.),0.);
 vec2 t=atmRoots(o,d,uAtmTopHeightsG.x);if(t.y<=0.||t.y<=t.x)return outp;
 float a=max(0.,t.x),g=atmGroundHit(o,d),b=min(min(t.y,maxDist),g);
 if(b>a){
  float c=clamp(-dot(o-uAtmCenterGround.xyz,d),a,b);int n=int(uAtmRayleighSteps.w),leftN=atmLeftCount(a,c,b,n),rightN=b-c>1e-6?n-leftN:0;
  float mu=clamp(dot(d,sunDir),-1.,1.),pr=atmRayleighPhase(mu),pm=atmMiePhase(mu);
  for(int i=0;i<64;i++){
   if(i>=leftN+rightN)break;vec2 e=atmCell(a,c,b,leftN+rightN,i,leftN);float ds=max(0.,e.y-e.x);
   vec3 q=o+d*((e.x+e.y)*.5);vec2 rho=atmDensities(q);vec3 sigma=atmExt(rho),T=exp(-sigma*ds);
   vec3 source=(uAtmRayleighSteps.xyz*(rho.x*pr)+uAtmMieSteps.xyz*(rho.y*pm))*irradiance*atmSunT(q,sunDir);
   vec3 x=sigma*ds,w=ds*mix((1.-T)/max(x,vec3(1e-7)),vec3(1.)-.5*x+x*x/6.,lessThan(x,vec3(.001)));
   outp.scatter+=outp.trans*source*w;outp.trans*=T;
  }
 }
 // Strictly clip the physical ray at the absorbing analytic ground before
 // an opaque receiver. Boundary tolerance is for origin validity only.
 if(g<maxDist&&g<=t.y)outp.blocked=1.;
 return outp;
}
`;
const once=(text,old,next)=>{const a=text.indexOf(old);if(a<0||text.indexOf(old,a+old.length)>=0)throw Error('Atmosphere P shader anchor must occur once: '+old.slice(0,60));return text.replace(old,()=>next);};
export function physicalAtmosphereRasterSources(src,active=false){
 if(!active)return src; // No atmosphere uniforms or shader changes OFF.
 let f=once(src.FRAGMENT,'precision highp float;','precision highp float;\n'+rasterAtmosphereGLSL);
 f=once(f,'vec3 sun=linearize(uSunColor)*uSunIntensity;','vec3 sun=max(uSunColor,vec3(0.))*(max(uSunIntensity,0.)*2.2);');
 // Undo authored legacy sky/ground/fake rim, replace with actual spherical
 // transport. One directional diffuse sample and one reflected sample are
 // explicitly approximate, not MIS hemispheric or rough-lobe integration.
 f=once(f,'vec3 env=skyRadiance(reflect(-v,n),rough,sun);',`amb=vec3(0.);if(m<.999)amb=base*(1.-m)*.96*atmTrace(vWorld,normalize(n),ATM_INF,l,sun).scatter;
  vec3 env=atmTrace(vWorld,normalize(reflect(-v,n)),ATM_INF,l,sun).scatter;`);
 f=once(f,'vec3 reflection=env*envF*(.22+.95*m)*(1.-rough*.62)*max(.28,uAmbient);','vec3 reflection=env*envF;');
 f=once(f,'float rimLight=pow(1.-ndv,2.4)*max(dot(n,fillDir),0.)*(.06+.13*m);','float rimLight=0.;');
 f=once(f,'  vec3 col=directed*((uMaterialKind==31||uMaterialKind==32)?.76:1.)+amb+reflection+vec3(.42,.58,.76)*rimLight+base*max(0.,uEmissive)+planetExtra;',`  // Existing shadow map is retained for direct light on the receiver.
  directed*=atmSunT(vWorld,l);
  vec3 col=directed+amb+reflection+base*max(0.,uEmissive);`);
 f=once(f,'vec3 finalCol=mix(col,air,fog);',`AtmPath aerial=atmTrace(uEye,dir,dist,l,sun);
  vec3 finalCol=col*aerial.trans*(1.-aerial.blocked)+aerial.scatter;`);
 let sky=once(src.SKY_FRAG,'precision highp float;','precision highp float;\nuniform vec3 uAtmEye;\n'+rasterAtmosphereGLSL);
 const a=sky.indexOf(' vec3 base=mix('),b=sky.indexOf(' if(uHdrOutput==1)',a);
 if(a<0||b<0)throw Error('Atmosphere P sky shader anchors missing');
 sky=sky.slice(0,a)+` // Physical atmosphere over black space/ground, no legacy gradient/glow.
 vec3 irradiance=max(uSunColor,vec3(0.))*(max(uIntensity,0.)*2.2);
 vec3 x=atmTrace(uAtmEye,d,ATM_INF,normalize(uSun),irradiance).scatter*uExposure;
`+sky.slice(b);
 return {...src,FRAGMENT:f,SKY_FRAG:sky};
}
export const atmosphereUniformNames=Object.freeze(['uAtmCenterGround','uAtmTopHeightsG','uAtmRayleighSteps','uAtmMieSteps','uAtmMieExt','uAtmUnits']);
export function rasterAtmosphereUniforms(packed,eye){
 if(!(packed instanceof Float32Array)||packed.length!==24)throw Error('Atmosphere P requires shared six-vec4 pack');
 return [...atmosphereUniformNames.map((name,i)=>[name,'v4',packed.slice(4*i,4*i+4)]),['uAtmEye','v',eye]];
}
