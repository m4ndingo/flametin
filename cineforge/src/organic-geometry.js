/** Reusable indexed single-sided foliage. Surfaces are oriented toward the
 * supplied up direction. No texture, billboard or external mesh is needed. */
import {mesh} from './geometry.js';
import {vec3Add as add,vec3Scale as mul,vec3Cross as cross,vec3Normalize as norm} from './math.js';
const validVec=v=>v?.length===3&&Array.from(v).every(Number.isFinite);
const finite=(x,lo,hi,name)=>{if(!Number.isFinite(x)||x<lo||x>hi)throw new RangeError('Invalid '+name);return x;};
const integer=(x,lo,hi,name)=>{finite(x,lo,hi,name);if(!Number.isInteger(x))throw new RangeError('Invalid '+name);return x;};
function basis(direction,up){
  if(!validVec(direction)||!validVec(up)||Math.hypot(...direction)<1e-10||Math.hypot(...up)<1e-10)throw new RangeError('Invalid leaf orientation');
  const f=norm(direction);
  let s=cross(f,norm(up));
  if(Math.hypot(...s)<1e-6)s=cross(f,Math.abs(f[0])<.9?[1,0,0]:[0,0,1]);
  s=norm(s);
  return [f,s,cross(s,f)];
}
function validateBatch(batch,origin,length,halfWidth){
  if(!Array.isArray(batch?.p)||!Array.isArray(batch?.i)||batch.p.length%3||batch.i.length%3)throw new TypeError('Expected batch {p:[],i:[]}');
  if(!validVec(origin)||!(Number.isFinite(length)&&length>0&&Number.isFinite(halfWidth)&&halfWidth>0))throw new RangeError('Invalid leaf dimensions');
}
function seedPhase(seed){return ((Math.imul(seed|0,1664525)+1013904223)>>>0)/4294967296*Math.PI*2;}
/**
 * Append an elliptical pointed leaf with longitudinal arch, transverse
 * fold (midrib ridge), asymmetric curved edges, and subtle serration.
 * length is measured along direction, halfWidth is maximum half-width.
 * segments=2/3/4/5 yield 4/8/12/16 triangles with shared vertices;
 * high serration detail uses more segments. No degenerate tip triangles.
 */
export function appendLeaf(batch,origin,direction,length,halfWidth,{
  segments=3,curve=.12,fold=.22,serration=.06,asymmetry=.05,seed=1,up=[0,1,0],droop=.05,taper=1.15,
}={}){
  validateBatch(batch,origin,length,halfWidth);
  integer(segments,2,64,'segments');integer(seed,-2147483648,4294967295,'seed');
  finite(curve,-.8,.8,'curve');finite(fold,-1,1,'fold');finite(serration,0,.4,'serration');
  finite(asymmetry,0,.5,'asymmetry');finite(droop,-.8,.8,'droop');finite(taper,.35,3.5,'taper');
  const [f,s,n]=basis(direction,up), phase=seedPhase(seed);
  let previous=null;
  const start=batch.p.length/3, index=v=>{const i=batch.p.length/3;batch.p.push(...v);return i;};
  index(origin);
  for(let j=1;j<segments;j++){
    const t=j/segments, envelope=Math.pow(Math.sin(Math.PI*t),taper);
    const shape=halfWidth*envelope*(1+serration*(j%2?1:-1)*.7);
    const sway=halfWidth*asymmetry*Math.sin(Math.PI*t)*Math.sin(phase+t*4);
    const center=add(add(add(origin,mul(f,length*t)),mul(n,length*(curve*Math.sin(Math.PI*t)-droop*t*t))),mul(s,sway));
    const skew=asymmetry*Math.sin(phase+2*t);
    const ridge=mul(n,fold*shape);
    const left=add(add(center,mul(s,shape*(1+skew))),mul(ridge,-1));
    const right=add(add(center,mul(s,-shape*(1-skew))),mul(ridge,-1));
    const current=[index(left),index(center),index(right)];
    const [a,b,c]=current;
    if(previous){
      const [d,e,g]=previous;
      batch.i.push(d,a,b,d,b,e,e,b,c,e,c,g);
    }else batch.i.push(start,a,b,start,b,c);
    previous=current;
  }
  const tip=index(add(add(origin,mul(f,length)),mul(n,-length*droop)));
  const [a,b,c]=previous;
  batch.i.push(a,tip,b,b,tip,c);
  return batch;
}
export function leafMesh(origin,direction,length,halfWidth,options){
  const batch={p:[],i:[]};
  appendLeaf(batch,origin,direction,length,halfWidth,options);
  return mesh(batch.p,batch.i);
}
/**
 * Append a single arching pinnate fern frond (deterministic). Each pair
 * of leaflets tapers toward the tip; exact rachis points returned for
 * optional stem sweep. The branch direction can be nonhorizontal.
 */
export function appendFernFrond(batch,origin,direction,length,{
  pairs=7,segments=3,spread=.32,arch=.52,widthRatio=.23,sweep=.3,seed=1,up=[0,1,0],tip=true,leafOptions={},
}={}){
  validateBatch(batch,origin,length,length*spread);
  integer(pairs,2,40,'pairs');integer(segments,2,16,'segments');
  finite(spread,.05,.8,'spread');finite(arch,0,1.4,'arch');finite(widthRatio,.05,.5,'widthRatio');finite(sweep,0,.95,'sweep');
  const [f,s,n]=basis(direction,up), phase=seedPhase(seed);
  const point=t=>add(add(origin,mul(f,length*t)),mul(n,length*arch*Math.sin(Math.PI*t*.86)));
  const tangent=t=>norm(add(f,mul(n,arch*Math.PI*.86*Math.cos(Math.PI*t*.86))));
  const rachis=[point(0)];
  for(let j=1;j<=pairs;j++){
    const t=j/(pairs+1), center=point(t), forward=tangent(t), rise=cross(s,forward);
    const size=length*spread*Math.pow(Math.sin(Math.PI*t),.75)*(1-.3*t);
    rachis.push(center);
    for(const sign of [-1,1]){
      const variation=1+.09*Math.sin(phase+j*1.27+sign);
      const dir=add(add(mul(s,sign),mul(forward,sweep)),mul(rise,.10+.13*Math.sin(j+phase)));
      appendLeaf(batch,center,dir,size*variation,size*widthRatio*variation,{segments,up:rise,curve:.08,fold:.25,droop:.12,serration:.09,asymmetry:.12,...leafOptions,seed:(seed*17+j*7+sign)|0});
    }
  }
  const end=point(1);
  if(tip){
    const t=.92, forward=tangent(t);
    appendLeaf(batch,point(t),forward,length*.12,length*.12*widthRatio,{segments,up:cross(s,forward),curve:.04,fold:.2,droop:.08,...leafOptions,seed:(seed*19)|0});
  }
  rachis.push(end);
  return {batch,rachis};
}
