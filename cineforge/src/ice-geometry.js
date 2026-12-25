/** Procedural glacial formations, Y-up world, no external mesh or texture. */
import {mesh,parametric,noise2,fbm} from './geometry.js';
const TAU=Math.PI*2;
const scalar=(x,lo,hi,name)=>{if(!Number.isFinite(x)||x<lo||x>hi)throw new RangeError('Invalid '+name);return x;};
const integer=(x,lo,hi,name)=>{scalar(x,lo,hi,name);if(!Number.isInteger(x))throw new RangeError('Invalid '+name);return x;};
const evaluate=(fn,z,t,name,min=-1e6,max=1e6)=>scalar(typeof fn==='function'?fn(z,t):fn,min,max,name);
// Quintic fade makes value-noise first and second derivatives continuous
// across lattice cells. Use in the opt-in geometry profile only; the
// historical cubic noise field remains byte-for-byte unchanged.
const fade5=t=>t*t*t*(t*(t*6-15)+10);
function iceHash(x,y,seed){
  let n=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(seed,69069);
  n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;
}
function iceNoise(x,y,seed){
  const a=Math.floor(x),b=Math.floor(y),u=fade5(x-a),v=fade5(y-b);
  const c=iceHash(a,b,seed),d=iceHash(a+1,b,seed),e=iceHash(a,b+1,seed),f=iceHash(a+1,b+1,seed);
  return (c+(d-c)*u)*(1-v)+(e+(f-e)*u)*v;
}
function iceMacro(s,z,seed){
  return 2*((iceNoise(s*.19,z*.12,seed)*.60)+(iceNoise(s*.38,z*.24,seed+1)*.28)+(iceNoise(s*.76,z*.48,seed+2)*.12))-1;
}

/**
 * Open, inward-facing arch shell. All size/offset fields may be constants
 * or functions (z,t). width=full width, height=crown above floor; t=0 at
 * startZ, t=1 at endZ. The radial field has irregular glacial scallops,
 * broad asymmetric pockets and slight warped longitudinal striation.
 * Monotonic z plus positive radius prevents fold-back/self-intersections.
 * Exact triangle budget: 2 * segments * rings.
 */
export function iceCaveShell({
  startZ=8,endZ=-25,width=9,height=6.5,centerX=0,floorY=0,
  segments=72,rings=120,seed=1,roughness=.13,scallops=.09,archPower=.8,profile='legacy',strataAmplitude=.105,strataFrequency=2.15,
}={}){
  scalar(startZ,-1e6,1e6,'startZ');scalar(endZ,-1e6,1e6,'endZ');
  if(startZ===endZ)throw new RangeError('Cave length must be nonzero');
  integer(segments,8,512,'segments');integer(rings,2,1024,'rings');integer(seed,-2147483648,4294967295,'seed');
  scalar(roughness,0,.4,'roughness');scalar(scallops,0,.22,'scallops');scalar(archPower,.45,2,'archPower');
  if(profile!=='legacy'&&profile!=='smooth'&&profile!=='sculpted')throw new RangeError('Invalid cave profile');
  if(profile==='sculpted'){scalar(strataAmplitude,0,.17,'strataAmplitude');scalar(strataFrequency,.5,3.8,'strataFrequency');}
  // Sample each section once, so callbacks run once per ring.
  const sections=Array.from({length:rings+1},(_,j)=>{
    const t=j/rings,z=startZ+(endZ-startZ)*t;
    return {z,w:evaluate(width,z,t,'width',.05,1e4),h:evaluate(height,z,t,'height',.05,1e4),
      cx:evaluate(centerX,z,t,'centerX'),floor:evaluate(floorY,z,t,'floorY')};
  });
  const middle=sections[Math.floor(rings/2)],nominalArc=(middle.w*.5+middle.h)*.5;
  const direction=endZ<startZ?1:-1; // reverse angular ordering if z changes sign
  return parametric((u,t)=>{
    const {z,w,h,cx,floor}=sections[Math.round(t*rings)];
    const angle=Math.PI*(direction===1?u:1-u), x=Math.cos(angle), y=Math.pow(Math.max(0,Math.sin(angle)),archPower);
    // Intrinsic arc coordinate is in metres; distortion remains coherent if
    // the cave widens or bends. Longitudinal pockets extend along z.
    if(profile==='sculpted'){
      // Deep broad lobes crossed by oblique glacial layers. A fixed angular
      // metric and C2 noise keep derivatives continuous across lattice cells.
      // Bands follow the *unperturbed* vertical coordinate, never separate
      // or intersect as they would with stacked plate meshes.
      const s=angle*nominalArc;
      const broad=iceMacro(s,z,seed);
      const warp=iceNoise(s*.23,z*.15,seed+7);
      const scooped=iceNoise(s*.64+warp*1.25,z*.31+warp*.63,seed+19);
      const cavern=2*Math.pow(Math.max(0,1-scooped),1.5)-.86;
      const bent=z*.105+.42*Math.sin(z*.29+s*.22)+.38*(2*iceNoise(s*.18,z*.15,seed+31)-1);
      const phase=(y*h+bent)*strataFrequency;
      // Rounded asymmetric wave: wide ledge and narrow, but finite, shoulder.
      // Slow phase drift and local weight avoid identical repeating ribs.
      const modulation=iceNoise(s*.20,z*.18,seed+41);
      const band=(Math.sin(phase)+.20*Math.sin(2*phase+.55+1.25*modulation))/1.20;
      const weight=.52+.48*iceNoise(s*.34,z*.16,seed+49);
      const radial=1+roughness*broad*.96+scallops*cavern+strataAmplitude*band*weight;
      return [cx+x*w*.5*radial,floor+y*h*radial,z];
    }
    if(profile==='smooth'){
      // Fixed intrinsic angular metric avoids compressing/pulling relief
      // along z when an arch expands. Broad rounded scoops are geometry;
      // sub-metre scratches/strata should be supplied by the ice material.
      const s=angle*nominalArc;
      const broad=iceMacro(s,z,seed);
      const warp=iceNoise(s*.26,z*.17,seed+7);
      const pocket=iceNoise(s*.53+warp*.85,z*.27+warp*.45,seed+19);
      const scallop=2*Math.pow(Math.max(0,1-pocket),1.5)-.86;
      const ribs=Math.sin(s*1.6+z*.23+iceNoise(s*.20,z*.15,seed+37)*3.2);
      const radial=1+roughness*(broad*1.03+ribs*.11)+scallops*scallop;
      return [cx+x*w*.5*radial,floor+y*h*radial,z];
    }
    const s=angle*(w*.5+h)*.5;
    const broad=2*fbm(s*.32,z*.19,4,seed)-1;
    const warp=noise2(s*.51,z*.29,seed+7);
    const scoop=noise2(s*1.25+warp*1.9,z*.47+warp*.9,seed+19);
    const cavity=Math.pow(Math.max(0,1-scoop),1.7);
    const scallop=2*cavity-.72;
    const ribPhase=s*3.4+z*.43+noise2(s*.36,z*.22,seed+37)*5.7;
    const ribs=Math.sin(ribPhase)*(.25+.75*noise2(s*.57,z*.35,seed+41));
    const fine=2*noise2(s*3.2,z*1.35,seed+57)-1;
    const radial=1+roughness*(broad*.93+ribs*.23+fine*.08)+scallops*scallop;
    return [cx+x*w*.5*radial,floor+y*h*radial,z];
  },segments,rings);
}
/**
 * Closed tapering icicle, root at [0,0,0], tip at [drift.x,-length,drift.z].
 * Smooth faceted irregular profile, independent side/ring LOD. Radius is
 * root scale; convex/concave taper controls the shape without collapsed rings.
 * Exact triangle budget: 2 * sides * rings.
 */
export function iceStalactite({
  length=1,radius=.15,seed=1,sides=10,rings=8,drift=[.08,-.06],roughness=.16,taper=.8,
}={}){
  scalar(length,.001,1e4,'length');scalar(radius,.001,1e4,'radius');
  integer(sides,3,128,'sides');integer(rings,2,256,'rings');integer(seed,-2147483648,4294967295,'seed');
  scalar(roughness,0,.4,'roughness');scalar(taper,.35,2.4,'taper');
  if(drift?.length!==2||!Array.from(drift).every(Number.isFinite))throw new RangeError('Invalid icicle drift');
  const p=[],i=[];
  // Rings exclude the tip; the final cone fan has one shared apex.
  for(let j=0;j<rings;j++){
    const t=j/rings,y=-length*t, curve=t*t;
    const cx=drift[0]*curve,cz=drift[1]*curve;
    const neck=1+.09*Math.sin(t*14)*Math.exp(-t*3);
    const base=radius*Math.pow(1-t,taper)*neck;
    const phase=noise2(j*.4,seed*.0001,seed+13)*TAU;
    for(let k=0;k<sides;k++){
      const angle=TAU*k/sides;
      const irregular=1+roughness*(.63*Math.sin(angle*3+phase)+.28*Math.sin(angle*5-t*4.5+phase*.6));
      const r=base*irregular;
      p.push(cx+Math.cos(angle)*r,y,cz+Math.sin(angle)*r);
    }
    if(j){
      const offset=(j-1)*sides;
      for(let k=0;k<sides;k++){
        const a=offset+k,b=offset+(k+1)%sides,c=b+sides,d=a+sides;
        i.push(a,b,c,a,c,d);
      }
    }
  }
  const cap=p.length/3, tip=cap+1;p.push(0,0,0,...[drift[0],-length,drift[1]]);
  const last=(rings-1)*sides;
  for(let k=0;k<sides;k++){const a=k,b=(k+1)%sides;i.push(cap,b,a,last+a,last+b,tip);}
  return mesh(p,i);
}
