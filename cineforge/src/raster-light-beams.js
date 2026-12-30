/** Ordinary WebGL2 preview-only directional beam approximation.
 * Analytic finite cone interval + bounded single-scattering integration
 * between eye and visible world-space fragment. No proxy surface, no
 * source-side shadow ray, no physical multiple scattering or R transport.
 * The untouched base shader is used whenever this descriptor is absent/off.
 */
export const RASTER_BEAM_LIMIT=4;
const own=(o,k)=>Object.hasOwn(o??{},k),plain=o=>o&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype;
const fail=s=>{throw new RangeError('Raster light beams: '+s);};
const finite=(x,lo,hi)=>typeof x==='number'&&Number.isFinite(x)&&Number.isFinite(Math.fround(x))&&x>=lo&&x<=hi;
const keys=(o,allowed)=>plain(o)&&Reflect.ownKeys(o).every(k=>typeof k==='string'&&allowed.includes(k)&&Object.getOwnPropertyDescriptor(o,k)?.enumerable&&own(Object.getOwnPropertyDescriptor(o,k),'value'));
const arr=a=>Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&Reflect.ownKeys(a).length===a.length+1&&Array.from({length:a.length},(_,i)=>Object.getOwnPropertyDescriptor(a,String(i))).every(d=>d?.enumerable&&own(d,'value'));
const vec=(a,lo,hi)=>arr(a)&&a.length===3&&a.every(x=>finite(x,lo,hi));
const active=v=>!(v===undefined||v===null||v===false||v===0||(plain(v)&&v.enabled===false));
const soft=(a,b,x)=>{const u=Math.max(0,Math.min(1,(x-a)/(b-a)));return u*u*(3-2*u);};
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const scale=(a,k)=>a.map(x=>x*k);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const norm=a=>scale(a,1/Math.hypot(...a));
const rgb=c=>c.map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);

/** Strict opt-in. The old path stays totally unchanged when absent/off.
 * Fallback proxies are explicitly referenced by identity/index solely in P;
 * R receives the original frame unmodified. No arbitrary opaque-mesh hiding.
 */
export function rasterBeamUniforms(frame,options={}){
 const env=frame?.environment??{},d=Object.getOwnPropertyDescriptor(env,'rasterLightBeams');
 if(!d)return null;if(!own(d,'value')||!d.enumerable)fail('descriptor must be own enumerable data');
 const desc=d.value;if(desc===undefined||desc===null||desc===false)return null;
 if(!keys(desc,['enabled','beams']))fail('plain descriptor only');
 if(own(desc,'enabled')&&typeof desc.enabled!=='boolean')fail('enabled must be boolean');
 if(desc.enabled===false)return null;
 if(!arr(desc.beams)||!desc.beams.length||desc.beams.length>RASTER_BEAM_LIMIT)fail('1–4 authored beams required');
 if(options.inspectionReceiver||options._reflectionPass||options._transmissionPass||options.vertexColorExperiment||options.mesh)fail('ordinary authored-camera solid preview only');
 if(active(env.atmosphere)||active(env.vacuum)||active(env.volumetricFog)||frame?.areaLights?.length)fail('separate optics/volumetric route is not supported');
 if(frame?.camera?.medium&&frame.camera.medium!=='air'||frame?.camera?.guidedEntrancePort||frame?.camera?.guidedEntrancePortCertificate||frame?.camera?.freeInspection)fail('unsupported camera medium or guided camera');
 const lights=frame?.lights??[],objects=frame?.objects??[];
 if(!arr(lights)||lights.length>8||lights.some(l=>l&&['direction','innerAngle','outerAngle'].some(k=>own(l,k))))fail('ordinary legacy punctual lights only; no extended spot combination');
 if(!arr(objects)||objects.some(o=>o?.vertexColorMultiplier||o?.material?.kind==='water-clear-pool'||o?.material?.clearcoat>0||o?.material?.energySubstrate==='paired-fresnel'))fail('unsupported active material/optical route');
 const eye=frame?.camera?.eye,far=frame?.camera?.far??400;if(!vec(eye,-1e4,1e4)||!finite(far,.1,1e4))fail('finite authored eye and far clip required');
 const pos=[],directions=[],colors=[],ranges=[],excluded=new Set(),removed=new Set(),normalized=[];
 for(const raw of desc.beams){
  if(!keys(raw,['position','direction','color','intensity','intensityMode','innerAngle','outerAngle','range','density','anisotropy','fallbackObjectIds','fallbackLightIndex']))fail('plain beam data only');
  if(!vec(raw.position,-1e4,1e4)||!vec(raw.direction,-1e4,1e4)||Math.hypot(...raw.direction)<1e-6||!vec(raw.color,0,1))fail('position, direction and sRGB color must be finite');
  if(!finite(raw.intensity,0,1e4)||!finite(raw.innerAngle,0,1.3)||!finite(raw.outerAngle,.005,1.4)||raw.outerAngle<=raw.innerAngle||!finite(raw.range,.15,250)||!finite(raw.density,0,.25)||!finite(raw.anisotropy??.25,-.85,.85))fail('invalid intensity, angle, finite range or density');
  const mode=raw.intensityMode??'peak';if(mode!=='peak'&&mode!=='flux')fail('intensityMode must be peak or flux');
  const ci=Math.fround(Math.cos(raw.innerAngle)),co=Math.fround(Math.cos(raw.outerAngle));if(ci-co<.00015)fail('angular penumbra collapses in GPU precision');
  // Integrate the smooth angular distribution over solid angle. This treats
  // flux as total relative power, unlike the backward-compatible peak mode.
  const solidAngle=2*Math.PI*(1-(ci+co)*.5),peak=mode==='flux'?raw.intensity/solidAngle:raw.intensity;
  if(!finite(peak,0,1e4))fail('normalized peak intensity exceeds safe raster limit');
  // Explicit zero intensity: keep original fallback proxies untouched. Density zero still gives the directional surface light.
  if(raw.intensity===0)continue;
  const axis=norm(raw.direction),density=raw.density,anisotropy=raw.anisotropy??.25;
  if(own(raw,'fallbackObjectIds')){
   if(!arr(raw.fallbackObjectIds)||raw.fallbackObjectIds.length>16)fail('bounded proxy IDs required');
   for(const id of raw.fallbackObjectIds){
    if(typeof id!=='string'||!id||id.length>180||excluded.has(id))fail('unique fallback proxy id required');
    const hit=objects.filter(o=>o?.id===id);
    if(hit.length!==1||hit[0].castShadow!==false||!finite(hit[0].material?.opacity,0,.998))fail('proxy must be an explicit nonshadowing transparent scene object');
    excluded.add(id);
   }
  }
  if(own(raw,'fallbackLightIndex')){
   let i=raw.fallbackLightIndex;
   if(!Number.isInteger(i)||i<0||i>=lights.length||removed.has(i)||!lights[i])fail('unique valid fallback punctual light index required');
   removed.add(i);
  }
  pos.push(...raw.position,ci);directions.push(...axis,co);colors.push(...rgb(raw.color),peak);ranges.push(raw.range,density,anisotropy,.075);
  normalized.push({position:[...raw.position],direction:axis,color:[...raw.color],colorLinear:rgb(raw.color),intensity:peak,intensityMode:mode,solidAngle,ci,co,range:raw.range,density,anisotropy,softening:.075});
 }
 if(!normalized.length)return null;
 return {count:normalized.length,positionInner:pos,directionOuter:directions,colorIntensity:colors,rangeScatter:ranges,eye:[...eye],far,beams:normalized,fallbackObjectIds:[...excluded],fallbackLightIndices:[...removed]};
}
export function rasterBeamPreviewFrame(frame,packed=rasterBeamUniforms(frame)){
 if(!packed)return frame;
 const hidden=new Set(packed.fallbackObjectIds),disabled=new Set(packed.fallbackLightIndices);
 return {...frame,objects:frame.objects.filter(o=>!hidden.has(o?.id)),lights:(frame.lights??[]).filter((_,i)=>!disabled.has(i))};
}
export function rasterBeamUniformBindings(p){
 return p?[['uBeamCount','i',p.count],['uBeamPositionInner[0]','v4',new Float32Array(p.positionInner)],['uBeamDirectionOuter[0]','v4',new Float32Array(p.directionOuter)],['uBeamColorIntensity[0]','v4',new Float32Array(p.colorIntensity)],['uBeamRangeScatter[0]','v4',new Float32Array(p.rangeScatter)],['uBeamEye','v',new Float32Array(p.eye)],['uBeamFar','f',p.far]]:[];
}

/** CPU reference for the finite positive cone interval. Mirrors the GPU
 * quadratic and axial clip; used for reproducible narrow-beam regression tests.
 */
export function rasterBeamRayInterval(beam,eye,dir,limit){
 if(!vec(dir,-1e4,1e4)||Math.hypot(...dir)<1e-8||!finite(limit,1e-6,1e4))fail('invalid reference ray');
 dir=norm(dir);let lo=0,hi=limit;
 const axis=beam.direction,q=sub(eye,beam.position),ov=dot(q,axis),dv=dot(dir,axis),qp=sub(q,scale(axis,ov)),dp=sub(dir,scale(axis,dv)),tan2=1/(beam.co*beam.co)-1;
 if(Math.abs(dv)<1e-7){if(ov<0||ov>beam.range)return null;}
 else{const a=-ov/dv,b=(beam.range-ov)/dv;lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));}
 if(hi-lo<1e-5)return null;
 const a=dot(dp,dp)-tan2*dv*dv,b=2*(dot(qp,dp)-tan2*ov*dv),c=dot(qp,qp)-tan2*ov*ov;
 if(Math.abs(a)<1e-8){
  if(Math.abs(b)<1e-8){if(c>0)return null;}
  else if(b>0)hi=Math.min(hi,-c/b);else lo=Math.max(lo,-c/b);
 }else{
  const disc=b*b-4*a*c;if(disc<0){if(a>0)return null;}
  else{const root=Math.sqrt(Math.max(0,disc)),v=-.5*(b+(b>=0?root:-root));
   let r0,r1;if(Math.abs(v)<1e-8){r0=r1=-b/(2*a);}else{r0=v/a;r1=c/v;}
   const l=Math.min(r0,r1),h=Math.max(r0,r1);
   if(a>0){lo=Math.max(lo,l);hi=Math.min(hi,h);}
   else if(lo<l&&hi>h){if(l-lo>hi-h)hi=l;else lo=h;}
   else if(lo<l)hi=Math.min(hi,l);else if(hi>h)lo=Math.max(lo,h);else return null;
  }
 }
 return hi-lo>1e-5?[lo,hi]:null;
}
export function rasterBeamReferenceSample(beam,eye,dir,limit,steps=32){
 if(!Number.isInteger(steps)||steps<1||steps>256)fail('reference steps 1–256');
 const span=rasterBeamRayInterval(beam,eye,dir,limit);if(!span)return 0;dir=norm(dir);
 let sum=0;const g=beam.anisotropy,ds=(span[1]-span[0])/steps;
 for(let j=0;j<steps;j++){const s=span[0]+(j+.5)*ds,q=sub(eye.map((x,i)=>x+s*dir[i]),beam.position),r=Math.hypot(...q),z=dot(q,beam.direction);
  if(r<1e-6)continue;const gain=soft(beam.co,beam.ci,z/r)*(1-soft(.76*beam.range,beam.range,z))*soft(.035,.24,r);
  const phase=(1-g*g)/(4*Math.PI*Math.max(.04,1+g*g-2*g*dot(scale(q,1/r),scale(dir,-1)))**1.5);
  sum+=gain*beam.intensity*beam.density*phase*Math.exp(-beam.density*(s-span[0]+r))/Math.max(r*r,beam.softening)*ds;}
 return sum;
}
const glsl=`
uniform int uBeamCount;
uniform vec4 uBeamPositionInner[4],uBeamDirectionOuter[4],uBeamColorIntensity[4],uBeamRangeScatter[4];
uniform vec3 uBeamEye;
uniform float uBeamFar;
bool beamInterval(int i,vec3 eye,vec3 ray,float limit,out vec2 span){
 vec3 axis=uBeamDirectionOuter[i].xyz,q=eye-uBeamPositionInner[i].xyz;
 float range=uBeamRangeScatter[i].x,co=uBeamDirectionOuter[i].w,ov=dot(q,axis),dv=dot(ray,axis),lo=0.,hi=limit;
 if(abs(dv)<1e-7){if(ov<0.||ov>range)return false;}
 else{float l=-ov/dv,h=(range-ov)/dv;lo=max(lo,min(l,h));hi=min(hi,max(l,h));}
 if(hi-lo<1e-5)return false;
 vec3 qp=q-axis*ov,dp=ray-axis*dv;
 float tan2=1./(co*co)-1.,a=dot(dp,dp)-tan2*dv*dv,b=2.*(dot(qp,dp)-tan2*ov*dv),c=dot(qp,qp)-tan2*ov*ov;
 if(abs(a)<1e-8){if(abs(b)<1e-8){if(c>0.)return false;}else if(b>0.)hi=min(hi,-c/b);else lo=max(lo,-c/b);}
 else{
  float disc=b*b-4.*a*c;
  if(disc<0.){if(a>0.)return false;}
  else{
   float root=sqrt(max(0.,disc)),v=-.5*(b+(b>=0.?root:-root)),r0,r1;
   if(abs(v)<1e-8){r0=-b/(2.*a);r1=r0;}else{r0=v/a;r1=c/v;}
   float l=min(r0,r1),h=max(r0,r1);
   if(a>0.){lo=max(lo,l);hi=min(hi,h);}
   else if(lo<l&&hi>h){if(l-lo>hi-h)hi=l;else lo=h;}
   else if(lo<l)hi=min(hi,l);else if(hi>h)lo=max(lo,h);else return false;
  }
 }
 span=vec2(lo,hi);return hi-lo>1e-5;
}
float beamAngular(int i,vec3 q,float r){
 float z=dot(q,uBeamDirectionOuter[i].xyz),range=uBeamRangeScatter[i].x;
 if(z<=0.||z>=range||r<1e-6)return 0.;
 return smoothstep(uBeamDirectionOuter[i].w,uBeamPositionInner[i].w,z/r)*(1.-smoothstep(.76*range,range,z))*smoothstep(.035,.24,r);
}
vec3 beamScatter(vec3 eye,vec3 ray,float limit){
 vec3 outLight=vec3(0.);
 for(int i=0;i<4;i++){if(i>=uBeamCount)break;
  vec2 span;if(!beamInterval(i,eye,ray,limit,span))continue;
  float ds=(span.y-span.x)/20.,density=uBeamRangeScatter[i].y,g=uBeamRangeScatter[i].z;
  vec3 radiance=uBeamColorIntensity[i].rgb*uBeamColorIntensity[i].a;
  for(int j=0;j<20;j++){
   float t=span.x+(float(j)+.5)*ds;
   vec3 q=eye+ray*t-uBeamPositionInner[i].xyz;
   float r=length(q),gain=beamAngular(i,q,r);
   if(gain<=0.)continue;
   float ct=dot(q/max(r,1e-6),-ray);
   float phase=(1.-g*g)/(12.5663706*pow(max(.04,1.+g*g-2.*g*ct),1.5));
   // This density describes the beam-local illuminated medium. The camera
   // leg starts at cone entry, not at an unrelated distant eye position.
   float extinction=exp(-density*(max(0.,t-span.x)+r));
   outLight+=radiance*(gain*density*phase*extinction*ds/max(r*r,uBeamRangeScatter[i].w));
  }
 }
 return max(vec3(0.),outLight);
}
`;
const direct=`
  // Independent ordinary-P directional light. No source-side shadow map.
  for(int bi=0;bi<4;bi++){if(bi>=uBeamCount||(uCameraMedium>0&&submerged))break;
   vec3 q=vWorld-uBeamPositionInner[bi].xyz;
   float dist2=dot(q,q),r=sqrt(max(1e-10,dist2));
   float angular=beamAngular(bi,q,r);
   if(angular<=0.)continue;
   vec3 pl=-q/r;float pnl=max(dot(n,pl),0.);
   if(pnl<=0.||dot(geomN,pl)<=0.)continue;
   vec3 ph=normalize(pl+v+vec3(0.,.00001,0.));
   float pnh=max(dot(n,ph),.001),phv=max(dot(ph,v),0.);
   vec3 pf=f0+(1.-f0)*pow(1.-phv,5.);
   float pd0=pnh*pnh*(a2-1.)+1.;
   float pD=a2/(PI*max(pd0*pd0,(uMaterialKind==40||uMaterialKind==43||uMaterialKind==46)?1e-12:.0001));
   float pG=(2.*ndv/max(.00001,ndv+sqrt(a2+(1.-a2)*ndv*ndv)))*(2.*pnl/max(.00001,pnl+sqrt(a2+(1.-a2)*pnl*pnl)));
   if(brushed){pD=brushD(n,ph,brushTX,brushTY,brushWidths);pG=brushSmith(n,v,brushTX,brushTY,brushWidths)*brushSmith(n,pl,brushTX,brushTY,brushWidths);}
   vec3 ps=pD*pG*pf/max(4.*ndv*pnl,.001),pd=(1.-pf)*(1.-m)*base/PI;
   vec3 incident=uBeamColorIntensity[bi].rgb*uBeamColorIntensity[bi].a*angular*exp(-uBeamRangeScatter[bi].y*r)/max(dist2,uBeamRangeScatter[bi].w);
   col+=(pd+ps)*incident*pnl;
  }
`;
function replaceExact(s,from,to){
 if(s.split(from).length!==2)throw Error('Raster light beam shader anchor mismatch: '+from.slice(0,45));
 return s.replace(from,to);
}
export function rasterLightBeamShaderSources(sources){
 // Keep untouched stock sources on OFF; compile these separate variants only
 // for the validated explicit ordinary preview descriptor.
 let f=replaceExact(sources.FRAGMENT,'void main(){',glsl+'\nvoid main(){');
 f=replaceExact(f,'  // Exponential height-dependent aerial perspective',direct+'\n  // Exponential height-dependent aerial perspective');
 f=replaceExact(f,'  fragColor=uHdrOutput==1?vec4(max(finalCol*uExposure,vec3(0.)),outAlpha):vec4(grade(finalCol),outAlpha);',`  if(uTransparency<=.001)finalCol+=beamScatter(uBeamEye,dir,min(dist,uBeamFar));
  fragColor=uHdrOutput==1?vec4(max(finalCol*uExposure,vec3(0.)),outAlpha):vec4(grade(finalCol),outAlpha);`);
 let sky=replaceExact(sources.SKY_FRAG,'void main(){',glsl+'\nvoid main(){');
 sky=replaceExact(sky,' if(uHdrOutput==1){fragColor=vec4(max(x,vec3(0.)),1.);return;}',' x+=beamScatter(uBeamEye,d,uBeamFar)*uExposure;\n if(uHdrOutput==1){fragColor=vec4(max(x,vec3(0.)),1.);return;}');
 return {...sources,FRAGMENT:f,SKY_FRAG:sky};
}
