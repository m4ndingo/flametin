import {vec3Cross,vec3Sub,vec3Normalize,vec3Scale,vec3Add,vec3Dot} from './math.js';
const TAU=Math.PI*2;
function num(n,lo=1){ if(!Number.isInteger(n)||n<lo||n>2048)throw new RangeError('invalid subdivision count'); return n;}
function positive(...x){if(x.some(v=>!Number.isFinite(v)||v<=0))throw new RangeError('dimensions must be finite and positive');}
function flat(a){return Array.isArray(a[0])||ArrayBuffer.isView(a[0])?Array.from(a).flatMap(x=>Array.from(x)):a;}
export function mesh(positions,indices,normals){
  let p=new Float32Array(flat(positions)), raw=flat(indices);
  if(p.length%3||!p.every(Number.isFinite)||!p.length||raw.length%3||!raw.length||!Array.from(raw).every(x=>Number.isInteger(x)&&x>=0&&x<p.length/3))throw new Error('invalid mesh data');
  let i=new Uint32Array(raw), n;
  if(normals!==undefined){
    n=new Float32Array(flat(normals));
    if(n.length!==p.length||!n.every(Number.isFinite))throw new Error('invalid normals');
  }else{
    n=new Float32Array(p.length);
    for(let k=0;k<i.length;k+=3){
      const a=i[k]*3,b=i[k+1]*3,c=i[k+2]*3;
      const v=vec3Cross(vec3Sub(p.subarray(b,b+3),p.subarray(a,a+3)),vec3Sub(p.subarray(c,c+3),p.subarray(a,a+3)));
      for(const j of [a,b,c]) for(let d=0;d<3;d++)n[j+d]+=v[d];
    }
    for(let j=0;j<n.length;j+=3){let v=vec3Normalize(n.subarray(j,j+3));n.set(v.some(Boolean)?v:[0,1,0],j);}
  }
  return {positions:p,normals:n,indices:i};
}
export function box(w=1,h=1,d=1){
  positive(w,h,d);
  const x=w/2,y=h/2,z=d/2;
  const p=[],i=[],n=[];
  const face=(a,b,c,e,normal)=>{const k=p.length/3;p.push(...a,...b,...c,...e);for(let j=0;j<4;j++)n.push(...normal);i.push(k,k+1,k+2,k,k+2,k+3);};
  face([x,-y,-z],[x,y,-z],[x,y,z],[x,-y,z],[1,0,0]);
  face([-x,-y,z],[-x,y,z],[-x,y,-z],[-x,-y,-z],[-1,0,0]);
  face([-x,y,z],[x,y,z],[x,y,-z],[-x,y,-z],[0,1,0]);
  face([-x,-y,-z],[x,-y,-z],[x,-y,z],[-x,-y,z],[0,-1,0]);
  face([-x,-y,z],[x,-y,z],[x,y,z],[-x,y,z],[0,0,1]);
  face([x,-y,-z],[-x,-y,-z],[-x,y,-z],[x,y,-z],[0,0,-1]);
  return mesh(p,i,n);
}
/** fn(u,v) with normalized u,v in [0,1]. Winding follows du cross dv. */
export function parametric(fn,uSegments=32,vSegments=16,{wrapU=false,wrapV=false,poleVStart=false,poleVEnd=false}={}){
  const nu=num(uSegments),nv=num(vSegments),p=[],idx=[],lookup=[];
  if(wrapV&&(poleVStart||poleVEnd))throw new Error('V cannot wrap and have collapsed poles');
  const samePoint=(v,w)=>Math.hypot(v[0]-w[0],v[1]-w[1],v[2]-w[2])<1e-5*(1+Math.hypot(...v));
  for(let j=0;j<=nv;j++){
    const row=[];lookup.push(row);
    for(let k=0;k<=nu;k++){
      const v=fn(k/nu,j/nv);
      if(!v||v.length!==3||!Array.from(v).every(Number.isFinite))throw new Error('parametric function must return finite xyz');
      let a;
      if(wrapV&&j===nv)a=lookup[0][k];
      else if(k>0&&((wrapU&&k===nu)||(poleVStart&&j===0)||(poleVEnd&&j===nv)))a=row[0];
      if(a!==undefined){
        if(!samePoint(v,p.slice(a*3,a*3+3)))throw new Error('wrapped seam or pole does not coincide');
      }else{a=p.length/3;p.push(...v);}
      row.push(a);
    }
  }
  for(let j=0;j<nv;j++)for(let k=0;k<nu;k++){
    const a=lookup[j][k],b=lookup[j][k+1],c=lookup[j+1][k],d=lookup[j+1][k+1];
    if(a!==b&&b!==d&&a!==d)idx.push(a,b,d);
    if(a!==d&&d!==c&&a!==c)idx.push(a,d,c);
  }
  return mesh(p,idx);
}
export function sphere(r=1,segments=32,rings=16){
  positive(r);num(segments,3);num(rings,2);
  const p=[],n=[],idx=[];
  for(let j=0;j<=rings;j++)for(let k=0;k<=segments;k++){
    let phi=Math.PI*(j/rings-.5),theta=-TAU*k/segments;
    const v=[Math.cos(phi)*Math.cos(theta),Math.sin(phi),Math.cos(phi)*Math.sin(theta)];
    n.push(...v);p.push(...vec3Scale(v,r));
    if(j<rings&&k<segments){const a=j*(segments+1)+k,b=a+1,c=a+segments+1,d=c+1;
      if(j!==0)idx.push(a,b,d);
      if(j!==rings-1)idx.push(a,d,c);
    }
  }
  return mesh(p,idx,n);
}
export function cylinder(r1=1,r2=1,h=1,segments=32){
  positive(h);num(segments,3);
  if(![r1,r2].every(x=>Number.isFinite(x)&&x>=0)||r1+r2===0)throw new Error('invalid cylinder radii');
  const p=[],n=[],idx=[];
  for(let j=0;j<=1;j++)for(let k=0;k<=segments;k++){
    const t=-TAU*k/segments,r=j?r2:r1, x=Math.cos(t),z=Math.sin(t);
    p.push(r*x,(j-.5)*h,r*z);n.push(...vec3Normalize([x,(r1-r2)/h,z]));
  }
  for(let k=0;k<segments;k++) {const a=k,b=a+1,c=a+segments+1,d=c+1;if(r1)idx.push(a,b,d);if(r2)idx.push(a,d,c);}
  for(let j=0;j<=1;j++){
    const r=j?r2:r1;if(!r)continue;
    const center=p.length/3,y=(j-.5)*h;
    p.push(0,y,0);n.push(0,j?1:-1,0);
    for(let k=0;k<=segments;k++){
      const t=-TAU*k/segments;p.push(r*Math.cos(t),y,r*Math.sin(t));n.push(0,j?1:-1,0);
      if(k<segments) j?idx.push(center,center+k+1,center+k+2):idx.push(center,center+k+2,center+k+1);
    }
  }
  return mesh(p,idx,n);
}
export function torus(radius=1,tube=.2,segments=48,sides=12){
  positive(radius,tube);if(radius<=tube)throw new Error('torus radius must exceed tube');
  num(segments,3);num(sides,3);
  const p=[],n=[],idx=[];
  for(let j=0;j<=sides;j++)for(let k=0;k<=segments;k++){
    const t=-TAU*k/segments,b=TAU*j/sides,x=Math.cos(t),z=Math.sin(t),a=Math.cos(b),y=Math.sin(b);
    p.push((radius+tube*a)*x,tube*y,(radius+tube*a)*z);n.push(a*x,y,a*z);
    if(j<sides&&k<segments){const a=j*(segments+1)+k,b=a+1,c=a+segments+1,d=c+1;idx.push(a,b,d,a,d,c);}
  }
  return mesh(p,idx,n);
}
export function plane(w=1,d=1,n=1,m=n,heightFn=()=>0){
  positive(w,d);return parametric((u,v)=>{const x=w*(u-.5),z=d*(.5-v);return [x,heightFn(x,z),z];},n,m);
}
/** Revolve [radius,y] profile around Y. Profile ordered low to high. */
export function lathe(profile,segments=48){
  if(!Array.isArray(profile)||profile.length<2||profile.some(a=>a.length!==2||a[0]<0||!a.every(Number.isFinite)))throw new Error('invalid lathe profile');
  num(segments,3);
  const p=[],n=[],idx=[];
  for(let j=0;j<profile.length-1;j++){
    const [r1,y1]=profile[j],[r2,y2]=profile[j+1];
    const dr=r2-r1,dy=y2-y1,length=Math.hypot(dr,dy);
    if(length<1e-12||(!r1&&!r2))continue;
    // Each profile segment has outward analytic normals; duplicate hard
    // ring edges intentionally, but share the angular seam and pole vertex.
    const addRing=(r,y)=>{
      if(r===0){
        const id=p.length/3;p.push(0,y,0);
        n.push(0,dr>0?-1:1,0);return Array(segments).fill(id);
      }
      const ids=[];
      for(let k=0;k<segments;k++){
        const a=-TAU*k/segments,x=Math.cos(a),z=Math.sin(a);
        ids.push(p.length/3);p.push(r*x,y,r*z);
        n.push(dy*x/length,-dr/length,dy*z/length);
      }
      return ids;
    };
    const lo=addRing(r1,y1),hi=addRing(r2,y2);
    for(let k=0;k<segments;k++){
      const q=(k+1)%segments,a=lo[k],b=lo[q],c=hi[k],d=hi[q];
      if(a!==b)idx.push(a,b,d);
      if(c!==d)idx.push(a,d,c);
    }
  }
  return mesh(p,idx,n);
}
/** Tube following an arbitrary 3D path; stable frame by parallel transport. */
export function sweep(path,radius=.1,sides=12){
  positive(radius);num(sides,3);if(path.length<2)throw new Error('sweep needs 2 points');
  let frame;const rings=path.map((pt,i)=>{
    const tangent=vec3Normalize(vec3Sub(path[Math.min(path.length-1,i+1)],path[Math.max(0,i-1)]));
    if(!vec3Dot(tangent,tangent))throw new Error('degenerate sweep tangent');
    let normal=frame?vec3Normalize(vec3Sub(frame,vec3Scale(tangent,vec3Dot(frame,tangent)))):[0,0,0];
    if(!vec3Dot(normal,normal))normal=vec3Normalize(vec3Cross(Math.abs(tangent[1])<.9?[0,1,0]:[1,0,0],tangent));
    frame=normal;
    return {pt,normal,binormal:vec3Cross(tangent,normal)};
  });
  const p=[],n=[],idx=[];
  for(let j=0;j<rings.length;j++)for(let k=0;k<=sides;k++){
    let {pt,normal,binormal}=rings[j],t=k*TAU/sides,v=vec3Add(vec3Scale(normal,Math.cos(t)),vec3Scale(binormal,Math.sin(t)));
    p.push(...vec3Add(pt,vec3Scale(v,radius)));n.push(...v);
    if(j<rings.length-1&&k<sides){const a=j*(sides+1)+k,b=a+1,c=a+sides+1,d=c+1;idx.push(a,b,d,a,d,c);}
  }
  return mesh(p,idx,n);
}
function hash(x,y,seed){let n=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(seed,69069);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;}
export function noise2(x,y,seed=0){
  const a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b,s=u*u*(3-2*u),t=v*v*(3-2*v);
  const lerp=(x,y,k)=>x+(y-x)*k;return lerp(lerp(hash(a,b,seed),hash(a+1,b,seed),s),lerp(hash(a,b+1,seed),hash(a+1,b+1,seed),s),t);
}
export function fbm(x,y,octaves=5,seed=0){
  let a=.5,sum=0,total=0;for(let i=0;i<octaves;i++){sum+=a*noise2(x,y,seed+i);total+=a;a*=.5;x*=2;y*=2;}return total?sum/total:0;
}

/**
 * Rounded cuboid of exact outer dimensions. Six face grids share indexed
 * boundary vertices. Each grid point is projected onto the Minkowski sum
 * of the inner cuboid and a sphere, with analytic unit normals.
 */
export function roundedBox(w=1,h=1,d=1,radius=.1,segments=4){
  positive(w,h,d);num(segments);
  const half=[w/2,h/2,d/2],limit=Math.min(...half);
  if(!Number.isFinite(radius)||radius<0||radius>limit)throw new RangeError('bevel radius must be between zero and half the shortest side');
  if(radius===0)return box(w,h,d);
  if(segments>64)throw new RangeError('roundedBox supports at most 64 bevel segments');
  const inner=half.map(v=>v-radius);
  const coordinates=half.map((v,k)=>{
    const a=inner[k], values=[];
    for(let i=0;i<=segments;i++)values.push(-v+radius*i/segments);
    // Flat central face has one span; symmetry and exact seam indices are retained.
    for(let i=a<=1e-12?1:0;i<=segments;i++)values.push(a+radius*i/segments);
    return values;
  });
  const p=[],n=[],idx=[],lookup=new Map();
  function vertex(grid){
    const key=grid.join(',');
    if(lookup.has(key))return lookup.get(key);
    const q=grid.map((v,k)=>coordinates[k][v]);
    const base=q.map((v,k)=>Math.max(-inner[k],Math.min(inner[k],v)));
    const normal=vec3Normalize(vec3Sub(q,base));
    if(!vec3LengthSquared(normal))throw new Error('invalid bevel projection');
    const id=p.length/3;
    p.push(...vec3Add(base,vec3Scale(normal,radius)));n.push(...normal);
    lookup.set(key,id);return id;
  }
  for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
    const u=(axis+1)%3,v=(axis+2)%3,nu=coordinates[u].length,nv=coordinates[v].length;
    const at=(i,j)=>{const a=[0,0,0];a[axis]=sign===1?coordinates[axis].length-1:0;a[u]=i;a[v]=j;return vertex(a);};
    for(let j=0;j<nv-1;j++)for(let i=0;i<nu-1;i++){
      const a=at(i,j),b=at(i+1,j),c=at(i,j+1),d=at(i+1,j+1);
      if(sign===1)idx.push(a,b,d,a,d,c);else idx.push(a,d,b,a,c,d);
    }
  }
  return mesh(p,idx,n);
}
const vec3LengthSquared=v=>vec3Dot(v,v);

/** Seeded, closed rock mesh, initially from a welded cube-to-sphere projection. */
export function rock(seed=1,detail=8){
  if(!Number.isInteger(seed))throw new RangeError('seed must be an integer');
  num(detail);if(detail>32)throw new RangeError('rock detail at most 32');
  const m=roundedBox(2,2,2,1,detail), p=m.positions.slice();
  for(let i=0;i<p.length;i+=3){
    const x=p[i],y=p[i+1],z=p[i+2];
    const broad=(noise2(x*2+z*1.1,y*2.7,seed)+noise2(y*2+z*1.7,x*2,seed+19))*.5;
    const coarse=noise2(x*5.7+y*2.3,z*5.3,seed+37);
    const r=.8+.42*broad+.13*coarse;
    p[i]=x*r*(1.06+.18*noise2(y,z,seed+3));
    p[i+1]=y*r*.83;
    p[i+2]=z*r;
  }
  return mesh(p,m.indices);
}

/** Seeded terrain; options use world-space frequency, amplitude and octave count. */
export function terrain(w=20,d=20,subdivisions=64,{seed=1,amplitude=2,frequency=.15,octaves=5}={}){
  positive(w,d,frequency);num(subdivisions);num(octaves);
  if(!Number.isInteger(seed)||!Number.isFinite(amplitude)||amplitude<0||octaves>16)throw new RangeError('invalid terrain options');
  return plane(w,d,subdivisions,subdivisions,(x,z)=>amplitude*(2*fbm(x*frequency,z*frequency,octaves,seed)-1));
}
