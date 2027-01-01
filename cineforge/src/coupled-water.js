/**
 * A deterministic coupled sphere + linear free-surface model for small waves
 * over stationary bathymetry. Staggered finite-volume fluxes, no-flow shore,
 * and a momentum sponge at the rim. Archimedes uses a local water plane;
 * changes in spherical-cap volume displace the same volume into the grid.
 * This is not a nonlinear Navier–Stokes / breaking-wave fluid solver.
 */
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const TAU=Math.PI*2;
export function sphericalCapVolume(radius,height){
 const h=clamp(height,0,2*radius);return Math.PI*h*h*(radius-h/3);
}

export function bakeCoupledFloatingSphere({
 radius=.34,densityRatio=.45,initialY=1.3,initialVY=0,release=.65,duration=10,
 gravity=9.81,waterDensity=1000,drag=1.1,viscous=3.0,entryDrag=1.3,
 hydrodynamics='legacy',addedMassCoefficient=.5,
 surfaceY=0,ballX=-.15,ballZ=.12,basinRadiusX=2.30,basinRadiusZ=1.77,
 domainContains=(x,z)=>Math.hypot(x/basinRadiusX,z/basinRadiusZ)<1,
 depthAt=(x,z)=>Math.max(.055,.76*(1-.83*Math.pow(Math.min(1,Math.hypot(x/basinRadiusX,z/basinRadiusZ)),4))),
 dt=1/240,spacing=.065,fps=24,fluidDamping=1.1,shoreDamping=5,shoreWidth=.25,
 coupling=true,feedback=true,sourceRadius=1.10*radius,sourceWidth=.37*radius,
 sampleRadius=1.05*radius,sampleWidth=.25*radius,landingEvents=[],
}={}){
 const positive=[radius,densityRatio,duration,gravity,waterDensity,basinRadiusX,basinRadiusZ,dt,spacing,fps,shoreWidth,sourceWidth,sampleWidth];
 const nonnegative=[release,drag,viscous,entryDrag,addedMassCoefficient,fluidDamping,shoreDamping,sourceRadius,sampleRadius];
 if(!positive.every(v=>Number.isFinite(v)&&v>0)||!nonnegative.every(v=>Number.isFinite(v)&&v>=0)||![initialY,initialVY,surfaceY,ballX,ballZ].every(Number.isFinite)||dt>.025||release>duration||typeof domainContains!=='function'||typeof depthAt!=='function'||!Array.isArray(landingEvents)||fps>1/dt)throw Error('invalid coupled water parameters');
 if(!['legacy','sphere-entry'].includes(hydrodynamics)||addedMassCoefficient>1)throw Error('invalid hydrodynamic model');
 const nx=2*Math.ceil(basinRadiusX/spacing)+3,nz=2*Math.ceil(basinRadiusZ/spacing)+3,n=nx*nz;
 const dx=spacing,area=dx*dx,x0=-(nx-1)*dx/2,z0=-(nz-1)*dx/2;
 const steps=Math.ceil(duration/dt),frameCount=Math.ceil(duration*fps)+1;
 if(n>100000||steps*n>150000000||frameCount*n>25000000)throw Error('coupled water grid/time budget exceeded');
 const mask=new Uint8Array(n),depth=new Float64Array(n),distance=new Float64Array(n);
 const wet=[];let maxDepth=0;
 for(let iz=0;iz<nz;iz++)for(let ix=0;ix<nx;ix++){
  const i=iz*nx+ix,x=x0+ix*dx,z=z0+iz*dx;if(!domainContains(x,z))continue;
  const h=depthAt(x,z);if(!Number.isFinite(h)||h<=0)continue;
  mask[i]=1;depth[i]=h;distance[i]=Infinity;wet.push(i);maxDepth=Math.max(maxDepth,h);
 }
 if(!wet.length||!domainContains(ballX,ballZ))throw Error('ball not inside wet basin');
 // Conservative CFL bound for the 2-D explicit staggered wave step.
 const cfl=Math.sqrt(2*gravity*maxDepth)*dt/dx;
 if(cfl>.9)throw Error(`coupled water CFL ${cfl.toFixed(3)} > 0.9; decrease dt or increase spacing`);
 // Approximate distance to each dry face; damp flux near the shoreline, not
 // elevation, to avoid changing volume just to hide boundary reflection.
 for(const i of wet){if(!mask[i-1]||!mask[i+1]||!mask[i-nx]||!mask[i+nx]||i%nx===0||i%nx===nx-1)distance[i]=.5*dx;}
 for(let p=0;p<2;p++){
  for(const i of wet){if(i%nx)distance[i]=Math.min(distance[i],distance[i-1]+dx);if(i>=nx)distance[i]=Math.min(distance[i],distance[i-nx]+dx);}
  for(let k=wet.length-1;k>=0;k--){const i=wet[k];if(i%nx!==nx-1)distance[i]=Math.min(distance[i],distance[i+1]+dx);if(i<n-nx)distance[i]=Math.min(distance[i],distance[i+nx]+dx);}
 }
 const east=[],north=[],he=new Float64Array(n),hn=new Float64Array(n),de=new Float64Array(n),dn=new Float64Array(n),ge=new Float64Array(n),gn=new Float64Array(n);
 function face(i,j,faces,hf,df,gf){
  if(!mask[j])return;
  const h=2*depth[i]*depth[j]/(depth[i]+depth[j]);
  const sponge=clamp(1-Math.min(distance[i],distance[j])/shoreWidth,0,1);
  hf[i]=h;df[i]=Math.exp(-dt*(fluidDamping+shoreDamping*sponge*sponge));gf[i]=gravity*h*dt/dx;faces.push(i);
 }
 for(const i of wet){if(i%nx!==nx-1)face(i,i+1,east,he,de,ge);if(i<n-nx)face(i,i+nx,north,hn,dn,gn);}
 const eta=new Float64Array(n),pred=new Float64Array(n),qx=new Float64Array(n),qz=new Float64Array(n),limiter=new Float64Array(n);
 // Redistribute displaced cap volume around the waterline in a smooth annular
 // kernel. Pressure sampling uses a separate ring near the waterline; the
 // region hidden by the solid does not exclusively determine its buoyancy.
 function kernel(center,width){
  const pairs=[];let sum=0;
  for(const i of wet){const r=Math.hypot(x0+(i%nx)*dx-ballX,z0+Math.floor(i/nx)*dx-ballZ),q=(r-center)/width;if(Math.abs(q)>3.5)continue;
   const w=Math.exp(-.5*q*q);pairs.push([i,w]);sum+=w;
  }
  if(sum===0)throw Error('sphere kernel lies outside wet cells');
  return pairs.map(([i,w])=>[i,w/sum]);
 }
 const source=kernel(sourceRadius,sourceWidth),probe=kernel(sampleRadius,sampleWidth);
 const weighted=(field,weights)=>weights.reduce((sum,[i,w])=>sum+field[i]*w,0);
 const sphereV=4*Math.PI*radius**3/3,mass=waterDensity*densityRatio*sphereV,crossSection=Math.PI*radius**2;
 // A returning drop creates a local depression and surrounding raised ring.
 // Its airborne mass is not solved, so inject a volume-neutral disturbance
 // rather than adding fictitious water. The optional landing energy limits
 // the isolated pulse's gravitational potential energy. Event times may be
 // approximated by a separate ballistic splash system.
 const events=[];
 for(const event of landingEvents){
  const {time,x,z,radius:er,volume=0,amplitude,energy}=event;
  if(![time,x,z,er,volume].every(Number.isFinite)||time<0||er<=0||volume<0||(amplitude!==undefined&&(!Number.isFinite(amplitude)||amplitude<0))||(energy!==undefined&&(!Number.isFinite(energy)||energy<0)))throw Error('invalid landing event');
  if(time>duration||!domainContains(x,z))continue;
  const rr=Math.max(1.05*dx,er),core=[],rim=[];let cs=0,rs=0;
  for(const i of wet){const r=Math.hypot(x0+(i%nx)*dx-x,z0+Math.floor(i/nx)*dx-z);if(r>3.1*rr)continue;
   const a=Math.exp(-.5*(r/(.52*rr))**2),b=Math.exp(-.5*((r-1.42*rr)/(.44*rr))**2);core.push([i,a]);rim.push([i,b]);cs+=a;rs+=b;
  }
  if(!cs||!rs)continue;
  const shape=core.map(([i,w],k)=>[i,rim[k][1]/rs-w/cs]);
  const mx=Math.max(...shape.map(([,w])=>Math.abs(w)));if(mx<1e-10)continue;
  let amp=amplitude??clamp(volume/(Math.PI*rr*rr),.0005,.018);
  amp=Math.min(.025,amp);
  const norm=shape.reduce((s,[,w])=>s+(w/mx)**2,0),unitEnergy=.5*waterDensity*gravity*area*norm;
  if(energy!==undefined)amp=Math.min(amp,Math.sqrt(energy/unitEnergy));
  events.push({time,pulse:shape.map(([i,w])=>[i,amp*w/mx]),energy:amp*amp*unitEnergy});
 }
 events.sort((a,b)=>a.time-b.time);let eventIndex=0,landingEnergy=0;

 const states=[],frames=[],frameTimes=[];
 let y=initialY,vy=initialVY,waterY=surfaceY,waterVY=0;
 let submerged=sphericalCapVolume(radius,waterY-(y-radius));
 // A sphere already immersed at t=0 starts with a hydrostatic rise rather
 // than an artificial impact sourced by its whole initial cap volume.
 if(coupling&&submerged>0){for(let i=0;i<8;i++){waterY=surfaceY+(feedback?submerged/(wet.length*area):0);submerged=sphericalCapVolume(radius,waterY-(y-radius));}eta.fill(0);for(const i of wet)eta[i]=submerged/(wet.length*area);}
 const initialVolume=submerged;
 let contact=submerged>0?0:null,minY=y,maxY=y,peakEta=0,maxVolumeError=0,minDepth=Infinity,peakWaveEnergy=0,endWaveEnergy=0,peakDrag=0,peakBuoyancy=0,peakSourceRate=0;
 let peakAddedMass=0,peakEntrainmentForce=0;
 let nextFrame=0,limiterActivations=0,sourceLimitActivations=0,eventLimitActivations=0;
 const floorDepth=i=>Math.min(.015,.1*depth[i]);
 function saveFrame(time){frames.push(Float32Array.from(eta));frameTimes.push(time);}
 function energy(){let sum=0;for(const i of wet)sum+=eta[i];const mean=sum/wet.length;let e=0;for(const i of wet)e+=gravity*(eta[i]-mean)**2;for(const i of east)e+=qx[i]*qx[i]/he[i];for(const i of north)e+=qz[i]*qz[i]/hn[i];return .5*waterDensity*area*e;}
 for(let step=0;step<=steps;step++){
  const t=step*dt;
  const fraction=submerged/sphereV,relV=vy-waterVY,h=clamp(waterY-(y-radius),0,radius*2),wetted=clamp(h/radius,0,1);
  const buoyancyForce=waterDensity*gravity*submerged;
  // Optional entry model: projected wetted disk area and entrained water
  // inertia. Added mass is a spherical-cap proxy, with the fully immersed
  // ideal-sphere coefficient by default. On entry, advancing cap entrains
  // water at body-relative speed: dMa/dt = Ca*rho*pi*h*(2R-h)*(-relV).
  // Do not return exit momentum as an instantaneous thrust. This is not a
  // solved free-surface potential flow / air-cavity model.
  const sphereEntry=hydrodynamics==='sphere-entry';
  const projected=sphereEntry&&h<radius?Math.PI*h*(2*radius-h):crossSection;
  const addedMass=sphereEntry?addedMassCoefficient*waterDensity*submerged:0;
  const entrainment=sphereEntry&&relV<0?addedMassCoefficient*waterDensity*Math.PI*h*(2*radius-h)*(-relV):0;
  const dragForce=sphereEntry?-.5*waterDensity*projected*drag*relV*Math.abs(relV)-mass*viscous*fraction*relV-entrainment*relV:-.5*waterDensity*crossSection*drag*wetted*relV*Math.abs(relV)-mass*viscous*fraction*relV-mass*entryDrag*(relV<0?Math.sin(Math.PI*fraction):0)*relV*Math.abs(relV);
  peakAddedMass=Math.max(peakAddedMass,addedMass);peakEntrainmentForce=Math.max(peakEntrainmentForce,Math.abs(entrainment*relV));
  peakDrag=Math.max(peakDrag,Math.abs(dragForce));peakBuoyancy=Math.max(peakBuoyancy,buoyancyForce);
  if(contact===null&&fraction>0)contact=t;
  states.push({time:t,y,vy,fraction,submergedVolume:submerged,waterY,waterVY,dragForce,buoyancyForce,impact:contact!==null?Math.max(0,t-contact):null,...(sphereEntry?{addedMass,entrainmentForce:-entrainment*relV,projectedWettedArea:projected}:{})});
  if(t+dt*.5>=nextFrame||step===steps){saveFrame(t);nextFrame=frameTimes.length/fps;}
  if(step%6===0||step===steps){let sum=0;for(const i of wet){sum+=eta[i];peakEta=Math.max(peakEta,Math.abs(eta[i]));minDepth=Math.min(minDepth,depth[i]+eta[i]);}maxVolumeError=Math.max(maxVolumeError,Math.abs(sum*area-(coupling?submerged:0)));endWaveEnergy=energy();peakWaveEnergy=Math.max(peakWaveEnergy,endWaveEnergy);}
  if(step===steps)break;
  // Momentum faces first, then mass divergence. Every interior flux appears
  // twice with opposite signs in the continuity update (closed-basin mass).
  for(const i of east)qx[i]=(qx[i]-ge[i]*(eta[i+1]-eta[i]))*de[i];
  for(const i of north)qz[i]=(qz[i]-gn[i]*(eta[i+nx]-eta[i]))*dn[i];
  const scale=dt/dx;
  // Positivity limiter: where a shallow donor cell could drain below its
  // retained depth in this step, proportionally limit *all* its outgoing
  // face fluxes. The neighboring cells receive exactly the limited flux;
  // this avoids the mass errors of simply clamping the elevation.
  let limited=false;
  for(const i of wet){const out=Math.max(0,qx[i])+Math.max(0,-(qx[i-1]||0))+Math.max(0,qz[i])+Math.max(0,-(qz[i-nx]||0));const avail=Math.max(0,depth[i]+eta[i]-floorDepth(i));const f=out*scale>avail?avail/(out*scale):1;limiter[i]=f;if(f<1){limiterActivations++;limited=true;}}
  if(limited){for(const i of east)qx[i]*=qx[i]>=0?limiter[i]:limiter[i+1];for(const i of north)qz[i]*=qz[i]>=0?limiter[i]:limiter[i+nx];}
  for(const i of wet)pred[i]=eta[i]-scale*(qx[i]-(qx[i-1]||0)+qz[i]-(qz[i-nx]||0));
  const externalRise=weighted(pred,probe);
  const localV=feedback?clamp((externalRise-weighted(eta,probe))/dt,-2,2):0;
  // Symplectic integration of the rigid body. For drag, use the change in
  // the fluid-only predicted plane; cap-volume update would include the
  // body's own instantaneous displacement and unrealistically double-count it.
  if(t>=release){const accel=sphereEntry?(-mass*gravity+buoyancyForce+dragForce)/(mass+addedMass):-gravity+(buoyancyForce+dragForce)/mass;vy+=accel*dt;y+=vy*dt;}
  minY=Math.min(minY,y);maxY=Math.max(maxY,y);
  waterY=surfaceY+(feedback?externalRise:0);
  waterVY=localV;
  const nextSubmerged=sphericalCapVolume(radius,waterY-(y-radius));
  const dV=nextSubmerged-submerged;
  peakSourceRate=Math.max(peakSourceRate,Math.abs(dV)/dt);
  // Coupling via a physically dimensioned displacement flux (m^3/s).
  // A positive source lifts the nearby surface and outgoing flux transports
  // it; retreat removes displaced volume. No authored radial packet is used.
  if(coupling){
   // Positive displacements can always be deposited. Withdrawals are drawn
   // from cells with remaining volume; in the unusually shallow case where
   // the local ring is exhausted, use the surrounding basin as a reservoir.
   if(dV>=0)for(const [i,w] of source)pred[i]+=dV*w/area;
   else{
    let missing=0;for(const [i,w] of source){const want=-dV*w/area,avail=Math.max(0,depth[i]+pred[i]-floorDepth(i)),take=Math.min(want,avail);pred[i]-=take;missing+=want-take;}
    if(missing>1e-12){sourceLimitActivations++;let sum=0;for(const i of wet)sum+=Math.max(0,depth[i]+pred[i]-floorDepth(i));if(sum<missing)throw Error('coupled water exhausted its wet volume');for(const i of wet)pred[i]-=missing*Math.max(0,depth[i]+pred[i]-floorDepth(i))/sum;}
   }
  }
  while(eventIndex<events.length&&events[eventIndex].time<=t+dt){
   const e=events[eventIndex++];let f=1;for(const [i,h] of e.pulse)if(h<0)f=Math.min(f,Math.max(0,depth[i]+pred[i]-floorDepth(i))/-h);
   if(f<1)eventLimitActivations++;for(const [i,h] of e.pulse)pred[i]+=f*h;landingEnergy+=f*f*e.energy;
  }
  for(const i of wet){eta[i]=pred[i];if(!Number.isFinite(eta[i])||Math.abs(eta[i])>5)throw Error('coupled water unstable or outside the linear-wave regime');}
  submerged=nextSubmerged;
 }
 function bracket(times,t){
  const tt=clamp(t,0,duration);let lo=0,hi=times.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(times[mid]<=tt)lo=mid;else hi=mid;}
  const w=times[hi]===times[lo]?0:clamp((tt-times[lo])/(times[hi]-times[lo]),0,1);return [lo,hi,w];
 }
 function at(t){const time=clamp(t,0,duration),u=time/dt,i=Math.min(states.length-2,Math.floor(u)),w=clamp(u-i,0,1),a=states[i],b=states[i+1];const out={time,impact:contact===null||time<contact?null:time-contact};for(const key of ['y','vy','fraction','submergedVolume','waterY','waterVY','dragForce','buoyancyForce'])out[key]=lerp(a[key],b[key],w);if(hydrodynamics==='sphere-entry')for(const key of ['addedMass','entrainmentForce','projectedWettedArea'])out[key]=lerp(a[key],b[key],w);return out;}
 function gridValue(field,x,z){
  const u=(x-x0)/dx,v=(z-z0)/dx,ix=Math.floor(u),iz=Math.floor(v),fx=u-ix,fz=v-iz;let h=0,ws=0;
  for(let dz=0;dz<2;dz++)for(let di=0;di<2;di++){
   const k=ix+di,l=iz+dz;if(k<0||l<0||k>=nx||l>=nz)continue;const i=l*nx+k;if(!mask[i])continue;
   const w=(di?fx:1-fx)*(dz?fz:1-fz);h+=field[i]*w;ws+=w;
  }
  return ws>1e-12?h/ws:0;
 }
 function heightFrom(b,x,z){return lerp(gridValue(frames[b[0]],x,z),gridValue(frames[b[1]],x,z),b[2]);}
 function surfaceAt(t,x,z){if(!domainContains(x,z))return surfaceY;return surfaceY+heightFrom(bracket(frameTimes,t),x,z);}
 function sample(t,x,z){if(!domainContains(x,z))return {wet:false,height:0,y:surfaceY,velocity:0,slopeX:0,slopeZ:0};const b=bracket(frameTimes,t),[i,j]=b,h=heightFrom(b,x,z);return {
  wet:true,height:h,y:surfaceY+h,
  velocity:(gridValue(frames[j],x,z)-gridValue(frames[i],x,z))/Math.max(dt,frameTimes[j]-frameTimes[i]),
  slopeX:(heightFrom(b,x+dx*.5,z)-heightFrom(b,x-dx*.5,z))/dx,
  slopeZ:(heightFrom(b,x,z+dx*.5)-heightFrom(b,x,z-dx*.5))/dx,
 };}
 const last=at(duration);
 return {radius,densityRatio,release,duration,surfaceY,ballX,ballZ,contact,impact:contact,minY,maxY,states,frames,frameTimes,at,surfaceAt,sample,
  grid:{nx,nz,dx,x0,z0,mask,depth},metrics:{cfl,wetCells:wet.length,wetArea:wet.length*area,volumeError:maxVolumeError,peakEta,minDepth,peakWaveEnergy,endWaveEnergy,peakDrag,peakBuoyancy,peakSourceRate,limiterActivations,sourceLimitActivations,eventLimitActivations,landingEventsApplied:eventIndex,landingEnergy,equilibriumError:Math.abs(last.fraction-densityRatio),finalVY:last.vy,sphereVolume:sphereV,ballMass:mass,initialVolume,...(hydrodynamics==='sphere-entry'?{hydrodynamics,addedMassCoefficient,peakAddedMass,peakEntrainmentForce}:{})}};
}
