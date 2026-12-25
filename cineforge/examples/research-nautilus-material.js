import {film as original} from './research-nautilus.js';
import {createNautilusShell} from '../src/nautilus-geometry.js';
import {withSurfacePhase} from '../src/surface-phase.js';
const TAU=Math.PI*2,T=TAU*3,segments=624,sectionSegments=52,innerSegments=64,seed=821;
const phase=((Math.imul(seed,1664525)+1013904223)>>>0)/4294967296*TAU;
const value=(t,p)=>19.5*t+1.65*Math.sin(p)+.36*Math.sin(2*p+phase)+.40*Math.sin(t*5.2+.65*Math.sin(p*3))+.22*Math.sin(t*26+p*6+phase);
const shell=createNautilusShell({revision:'refined',seed}),p=shell.mesh.positions,phaseByPosition=new Map();
const nOuter=(segments+1)*sectionSegments,nInner=(innerSegments+1)*sectionSegments;
for(let v=0;v<p.length/3;v++){
 let t,phi;
 if(v<nOuter){t=T*Math.floor(v/sectionSegments)/segments;phi=TAU*(v%sectionSegments)/sectionSegments;}
 else if(v===nOuter){t=0;phi=0;}
 else if(v<nOuter+1+nInner){const i=v-nOuter-1;t=T-1.48*Math.floor(i/sectionSegments)/innerSegments;phi=TAU*(i%sectionSegments)/sectionSegments;}
 else{t=T-1.48;phi=0;}
 const k=`${p[v*3]},${p[v*3+1]},${p[v*3+2]}`,g=Math.fround(value(t,phi));if(phaseByPosition.has(k)&&phaseByPosition.get(k)!==g)throw Error('Ambiguous shell growth vertex');phaseByPosition.set(k,g);
}
const cream={kind:'shell-nacre',color:[.86,.78,.62],roughness:.36,metallic:.02,grain:.75};
const lip={kind:'shell-nacre-interior',color:[.86,.77,.63],roughness:.29,metallic:.02,grain:.30};
const chamber={kind:'shell-nacre-interior',color:[.75,.65,.49],roughness:.30,metallic:.02,grain:.32};
const cache=new WeakMap();
function surface(o){if(o.groupId!=='shell')return o;const old=cache.get(o);if(old)return old;const pp=o.mesh.positions,growth=new Float32Array(pp.length/3);for(let i=0;i<growth.length;i++){const k=`${pp[3*i]},${pp[3*i+1]},${pp[3*i+2]}`,g=phaseByPosition.get(k);if(g===undefined||!Number.isFinite(g))throw Error('Missing growth coordinate '+o.id+':'+i);growth[i]=g;}const material=o.id==='shell-lip'?lip:o.id==='shell-chamber'?chamber:cream;const result={...o,mesh:withSurfacePhase(o.mesh,growth),material};cache.set(o,result);return result;}
export const film={...original,id:'nautilus-material',title:'NAUTILUS · Material nacarado continuo',description:'Experimento de material procedural continuo; idéntica geometría, cámara, luz y entorno de NAUTILUS.',frame(t){const f=original.frame(t);return {...f,objects:f.objects.map(surface)};}};
export default film;
