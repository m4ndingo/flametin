/** Bounded source specialization for the explicit dry-domain R factory.
 * Accept only actual host-validated packed ABI8 kinds and air params;
 * not a public cache key, user shader API, or ordinary-frame fallback. */
import {traceWGSL} from './webgpu-shaders.js';
import {shelterTrace} from './shelter-materials.js';
const reject=m=>{throw Error('Dry shelter domain: '+m)};
const mask=s=>s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,x=>x.replace(/[^\n]/g,' '));
function closeBrace(s,start){let d=1;for(let i=start+1;i<s.length;i++){if(s[i]==='{')d++;else if(s[i]==='}'&&!--d)return i}reject('unbalanced source')}
function exactRange(s,a,b){const x=s.indexOf(a),y=s.indexOf(b,x+a.length);if(x<0||y<0||s.indexOf(a,x+1)>=0)reject('anchor '+a);return[x,y]}
const removeIf=(s,needle)=>{const a=s.indexOf(needle);if(a<0||s.indexOf(needle,a+1)>=0)reject('condition '+needle);const z=a+needle.length-1,b=closeBrace(mask(s),z);return s.slice(0,a)+s.slice(b+1)};
function trimUnused(s){
 const m=mask(s),records=new Map(),rx=/\bfn\s+(\w+)\s*\(/g;let x;
 while((x=rx.exec(m))){const start=m.indexOf('{',rx.lastIndex),end=closeBrace(m,start);if(records.has(x[1]))reject('duplicate function');records.set(x[1],{start:x.index,end:end+1,body:m.slice(start,end+1)});rx.lastIndex=end+1}
 const seen=new Set(),visit=name=>{if(seen.has(name))return;seen.add(name);const r=records.get(name);if(!r)reject('missing function '+name);for(const call of r.body.matchAll(/\b(\w+)\s*\(/g))if(records.has(call[1]))visit(call[1])};
 visit('main');const dropped=[...records].filter(([n])=>!seen.has(n)).sort((a,b)=>b[1].start-a[1].start);
 for(const [,r] of dropped)s=s.slice(0,r.start)+s.slice(r.end);
 return {source:s,dropped:dropped.map(([n])=>n).sort(),reachable:seen.size};
}
export function specializeShelterDry(scene,params){
 if(!scene||!(scene.materials instanceof Float32Array)||scene.materials.length!==scene.materialCount*8||!scene.materials.length||scene.materialFloatStride!==undefined||scene.rectLight||scene.vertexColorMultiplier!==undefined||scene.materialStackRecords!==undefined||scene.materialCoordinateFrames!==undefined||!(scene.triangles instanceof Float32Array)||scene.triangles.length!==scene.triangleCount*24)reject('stock dry ABI8 only');
 if(!(params?.f32 instanceof Float32Array)||params.f32.length!==112||params.f32[87]!==0||params.atmosphereF32||params.lightingF32)reject('air marker0, no sidecar');
 const domain=new Set();for(let i=0;i<scene.materials.length;i+=8){if(!scene.materials.subarray(i,i+8).every(Number.isFinite))reject('nonfinite material');const k=scene.materials[i+7];if(!Number.isInteger(k))reject('fractional opacity');domain.add(k)}
 const kinds=[...domain].sort((a,b)=>a-b),shelterSuperset=[0,12,51,52,53,54,55],stockSuperset=[0,10,12,26,29,35];
 const shelter=kinds.some(k=>k>=51&&k<=55)&&kinds.every(k=>shelterSuperset.includes(k));
 const stock=kinds.length>0&&kinds.every(k=>stockSuperset.includes(k));
 if(!shelter&&!stock)reject('uncertified packed domain');
 const admittedSuperset=shelter?shelterSuperset:stockSuperset;
 for(let i=0;i<scene.triangles.length;i+=24){const k=scene.triangles[i+3];if(!Number.isInteger(k)||k<0||k>=scene.materialCount)reject('material link')}
 const original=shelter?shelterTrace(traceWGSL):traceWGSL;
 // Main named dispatch: actual dry domain only calls the shelter range;
 // ordinary fallback retains exactly kind0 and leaf12 (including thin transport).
 let [a,b]=exactRange(original,'  if(kind==20u||kind==21u){','  else{surface=organicSurface(m,q,n,gn,-d,phase);}');
 const selected=shelter?['  else if(kind>=51u&&kind<=55u){surface=shelterSurface(m,q,n,gn,-d);}']:['  else if(kind==26u||kind==27u){surface=sedimentaryRockSurface(m,q,n,gn,-d);}','  else if(kind==29u){surface=mineralVariedSurface(m,q,n,gn,-d);}','  else if(kind==35u){surface=tactileGlazeSurface(m,q,n,gn,-d);}'];
 for(const row of selected)if(original.slice(a,b).split(row).length!==2)reject('selected material dispatch');
 let s=original.slice(0,a)+selected.map((r,i)=>i?r:r.replace('else if','if')).join('\n')+'\n'+original.slice(b);
 // organicSurface is reached only for 0 and12. The early <9 return and
 // exact leaf body and final return are preserved. No thin sampling edit.
 [a,b]=exactRange(s,' if(kind==9u||kind==15u){',' return Surface(max(vec3f(.0005),c),bumpNormal(n,gn,v,grad),rough);');
 const leafStart=s.indexOf(' }else if(kind==12u){',a),leafEnd=s.indexOf(' }else if(kind==16u){',leafStart);
 if(leafStart<a||leafEnd<leafStart||leafEnd>b)reject('leaf dispatch anchor');
 const mossStart=s.indexOf(' }else if(kind==10u||kind==11u||kind==14u){',a);
 if(stock&&(mossStart<a||mossStart>=leafStart))reject('moss dispatch anchor');
 const body=(stock?s.slice(mossStart,leafStart).replace(' }else if',' if')+s.slice(leafStart,leafEnd):s.slice(leafStart,leafEnd).replace(' }else if',' if'))+' }\n';
 s=s.slice(0,a)+body+s.slice(b);
 // Unreachable media branches, exact dry domain + ordinary air marker.
 s=removeIf(s,'if((kind==40u||kind==41u)&&!front&&passCount<7u){');
 s=removeIf(s,'if(kind==41u){');
 [a,b]=exactRange(s,'  var cloudCol=vec3f(0.0);','  if(bounce==0u&&(!underwaterCamera||!inWater)){');s=s.slice(0,a)+s.slice(b);
 const water='if(kind==13u||kind==42u||kind==43u){\n   if(kind==43u){',wp=s.indexOf(water);if(wp<0||s.indexOf(water,wp+1)>=0)reject('water branch');
 s=s.slice(0,wp)+s.slice(closeBrace(mask(s),wp+water.indexOf('{'))+1);
 const under='if(inWater&&l.y>0.0&&p.sun.w>0.0){',w=s.indexOf(under);
 if(w<0)reject('underwater light');const e=closeBrace(mask(s),w+under.length-1),next=s.indexOf('else if(nl>0.0 && dot(gn,l)>0.0 && p.sun.w>0.0){',e);
 if(next<0||s.slice(e+1,next).trim())reject('underwater branch tail');
 s=s.slice(0,w)+s.slice(next+5);
 const result=trimUnused(s);return {...result,domain:kinds,original,identity:'cineforge-dry-material-domain-v1:'+(shelter?'shelter':'stock')+':'+admittedSuperset.join('.'),admittedSuperset,route:shelter?'shelter':'stock'};
}
