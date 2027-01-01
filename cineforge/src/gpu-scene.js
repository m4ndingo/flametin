import {shelterKinds,assertShelterMaterialAlias} from './shelter-materials.js';
/** Deterministic world-space triangle packing and binned BVH for WebGPU path tracing.
 *
 * Triangle stride: six vec4<f32> = 96 bytes. a.xyz/materialId; b-a.xyz/opt-in rect emitter tag (stock 0);
 * c-a.xyz/0; three world-space normals.xyz/optional continuous surface phase. BVH node stride: two vec4 =
 * 32 bytes, bounds as f32, leftFirst and count as u32. Internal children
 * are adjacent; leaves index contiguous triangles in the final array.
 */
import {mat4TRS} from './math.js';
import {waterOpticalCoefficients} from './water-optics.js';
import {surfacePhaseForGpuMesh} from './surface-phase.js';
import {vertexColorMultiplierRoute,vertexColorNeedsShader,inspectVertexColorFrameObjects} from './vertex-color-multiplier.js';
import {resolveRectLightRoute,assertNoAuthoredRectTag,makeRectLightPanel,verifyGeneratedRectScene} from './rect-light-route.js';
export const GPU_TRIANGLE_FLOATS=24, GPU_NODE_BYTES=32, GPU_MATERIAL_FLOATS=8;
export const MATERIAL_KIND=Object.freeze({
  ...shelterKinds,
  default:0, sand:1, sandstone:2, stone:2, 'weathered-rock':3,
  copper:4, brass:5, steel:6, orb:7, emissive:8,
  bark:9, moss:10, soil:11, leaf:12, foliage:12, 'leaf-surface-parity':12, 'leaf-thin-parity':12, 'leaf-reflect-parity':12, water:13, 'water-surface-parity':13, 'water-clear-pool':13, 'water-clear-droplet':42, 'wet-rock':14, wood:15, masonry:16, 'aged-plaster':17, ice:18, 'glacial-ice':18, snow:19, 'shell-nacre':20, 'shell-nacre-interior':21, 'phase-pigment-worn':22, 'phase-laminate-worn':23, 'weathered-masonry':24, 'stained-masonry':24, 'rain-stained-masonry':25, 'sedimentary-rock':26, 'weathered-limestone':26, 'sedimentary-rock-grain':27, 'mineral-microfacet':28, 'mineral-microfacet-varied':29, 'glazed-ceramic':30, 'woven-linen':31, 'tactile-linen':36, 'planed-wood':32, 'speckled-glaze':33, 'planed-wood-varied':34, 'tactile-glaze':35, 'machined-metal':37, 'brushed-metal':38, 'planetary-surface':39, 'orbital-clouds':40, 'atmosphere-shell':41, 'weathered-cut-stone':44
});
const MAX_TRIANGLES=1_000_000;
const clamp=(x,a,b,d=a)=>Number.isFinite(x)?Math.max(a,Math.min(b,x)):d;
const srgb=x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
function materialKind(spec,c){
  const k=spec.kind??spec.materialName;
  if(typeof k==='number' && k>=0 && k<=41)return Math.floor(k);
  if(k && MATERIAL_KIND[k]!==undefined)return MATERIAL_KIND[k];
  if((spec.emissive??0)>.35)return MATERIAL_KIND.emissive;
  if((spec.metallic??0)>.35){
    if(c[2]>c[0]*1.5&&c[1]>c[0]*1.5&&(spec.roughness??1)<.25)return MATERIAL_KIND.orb;
    if(c[0]>c[2]*1.6)return c[1]>c[0]*.57?MATERIAL_KIND.brass:MATERIAL_KIND.copper;
    return MATERIAL_KIND.steel;
  }
  return 0;
}
function packMaterial(spec={}){
  assertShelterMaterialAlias(spec);
  let c=spec.color??[.6,.6,.6];
  if(typeof c==='string' && /^#[\da-f]{6}$/i.test(c))c=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255);
  if(!c||c.length!==3||!Array.from(c).every(Number.isFinite))throw Error('GPU material requires finite RGB or #RRGGBB');
  c=Array.from(c,x=>clamp(x,0,1));
  const optics=waterOpticalCoefficients(spec),drop=spec.kind==='water-clear-droplet';
  if(optics)return [...optics,0,clamp(spec.roughness,.025,1,drop?.035:.13),0,clamp(spec.grain,0,1,0),drop?42:43];
  const kind=materialKind(spec,c);
  const opacity=spec.opacity===undefined?1:clamp(spec.opacity,0,1,1);
  // Preserve exact integer kind for all opaque materials; pack opt-in alpha
  // into the fractional part so u32(props.w) still decodes kind identically.
  const packedKind=opacity<0.999?kind+(1-clamp(opacity,0,0.999))*0.99:kind;
  return [...c.map(srgb),clamp(spec.metallic,0,1,0),clamp(spec.roughness,.025,1,.65),clamp(spec.emissive,0,20,0),clamp(spec.grain,0,1,0),packedKind];
}
function worldGeometry(mesh,model,scale){
  const p=mesh.positions,n=mesh.normals;
  if(!p||!n||p.length!==n.length||p.length%3)throw Error('GPU mesh positions/normals must have equal XYZ lengths');
  const wp=new Float32Array(p.length),wn=new Float32Array(p.length);
  const a=model[0],b=model[1],c=model[2],d=model[4],e=model[5],f=model[6],g=model[8],h=model[9],i=model[10];
  // For a TRS linear part R*S, inverse transpose is R*inverse(S).
  // Matrix columns already include S, so divide each column by S².
  const sx=1/(scale[0]*scale[0]),sy=1/(scale[1]*scale[1]),sz=1/(scale[2]*scale[2]);
  for(let j=0;j<p.length;j+=3){
    const x=p[j],y=p[j+1],z=p[j+2];
    wp[j]=a*x+d*y+g*z+model[12];wp[j+1]=b*x+e*y+h*z+model[13];wp[j+2]=c*x+f*y+i*z+model[14];
    const nx=n[j]*sx,ny=n[j+1]*sy,nz=n[j+2]*sz;
    const u=a*nx+d*ny+g*nz,v=b*nx+e*ny+h*nz,w=c*nx+f*ny+i*nz;
    const l=Math.hypot(u,v,w);
    if(l>1e-10 && Number.isFinite(l)){wn[j]=u/l;wn[j+1]=v/l;wn[j+2]=w/l;}
  }
  return [wp,wn];
}
const area=(lx,ly,lz,hx,hy,hz)=>{
  const x=hx-lx,y=hy-ly,z=hz-lz;return x*y+y*z+z*x;
};
/** Build scene for one frame. Static scenes may cache this result; changes to
 * world transforms or geometry require a fresh pack/build before tracing.
 * Throws rather than silently decimating scenes over the triangle cap. */
export function buildGpuScene(frame,{maxTriangles=MAX_TRIANGLES,leafSize=6,materialExtension=null,vertexColorExperiment=false}={}){
  const start=performance.now();
  // Validate experimental authored metadata before Rect or stock frame reads.
  let vertexColors;try{vertexColors=vertexColorMultiplierRoute(frame,{enabled:vertexColorExperiment});}catch(error){
    // Preserve legacy Rect malformed-object error precedence without ever
    // invoking authored accessors or weakening the vertex route.
    if(frame&&typeof frame==='object'&&'areaLights' in frame)try{inspectVertexColorFrameObjects(frame);}catch{resolveRectLightRoute(frame);}
    throw error;
  }
  const rect=resolveRectLightRoute(frame);
  if(!frame||!Array.isArray(frame.objects))throw Error('GPU scene requires frame.objects');
  if(vertexColors&&(materialExtension||rect))throw Error('Vertex RGB multiplier requires exclusive ordinary ABI8 phase-free scene');
  const activeVertexColors=vertexColorNeedsShader(vertexColors)?vertexColors:null;
  if(!Number.isInteger(maxTriangles)||maxTriangles<1||maxTriangles>MAX_TRIANGLES)throw Error('Invalid GPU triangle budget');
  if(!Number.isInteger(leafSize)||leafSize<1||leafSize>32)throw Error('Invalid BVH leaf size');
  assertNoAuthoredRectTag(frame);
  if(rect&&materialExtension)throw Error('Rectangle R: legacy ABI8 only; material extension excluded');
  const panel=rect?makeRectLightPanel(rect):null;
  const objs=frame.objects.filter(o=>o&&o.visible!==false&&o.mesh);
  if(panel)objs.push(panel);
  if(!materialExtension&&objs.some(o=>o.material?.clearcoat>0))throw Error('Active clearcoat requires the explicit experimental material layout');
  if(!materialExtension&&objs.some(o=>o.material?.energySubstrate==='paired-fresnel'))throw Error('Active paired-Fresnel substrate requires its explicit experimental material layout');
  let cap=0;
  for(const {mesh:m} of objs){
    if(!m.indices||m.indices.length%3)throw Error('GPU scene requires indexed triangle meshes');
    cap+=m.indices.length/3;
  }
  if(cap>maxTriangles)throw Error('GPU triangle budget exceeded: '+cap+' > '+maxTriangles+'; simplify geometry explicitly');
  if(cap===0)throw Error('GPU scene has no triangles');
  const raw=new Float32Array(cap*24);
  // Center and conservative bounds for each packed triangle.
  const centers=new Float32Array(cap*3),bounds=new Float32Array(cap*6);
  const stride=materialExtension?12:8;
  const mdata=[],mmap=new Map();let count=0,skipped=0;
  function getMaterial(spec){
    const v=packMaterial(spec);
    if(materialExtension){const fields=materialExtension(spec??{},v);if(!Array.isArray(fields)||fields.length!==4||!fields.every(Number.isFinite))throw Error('Invalid candidate material extension');v.push(...fields);}
    const key=v.join(',');
    let id=mmap.get(key);
    if(id===undefined){id=mdata.length/stride;mmap.set(key,id);mdata.push(...v);}
    return id;
  }
  for(const o of objs){
    const materialId=getMaterial(o.material),position=o.position??[0,0,0],rotation=o.rotation??[0,0,0];
    const vertexColor=activeVertexColors?.get(o);
    const scale=typeof o.scale==='number'?[o.scale,o.scale,o.scale]:(o.scale??[1,1,1]);
    if([position,rotation,scale].some(a=>a.length!==3||!Array.from(a).every(Number.isFinite)))throw Error('GPU scene requires finite TRS transforms');
    if(scale.some(x=>Math.abs(x)<1e-10))throw Error('GPU scene cannot trace singular object transforms');
    const mirror=scale[0]*scale[1]*scale[2]<0,m=o.mesh,[p,n]=worldGeometry(m,mat4TRS(position,rotation,scale),scale);
    const growth=surfacePhaseForGpuMesh(m,mdata[materialId*stride+7],p.length/3);
    const indices=m.indices;
    for(let k=0;k<indices.length;k+=3){
      const a=indices[k]*3,b=indices[k+(mirror?2:1)]*3,c=indices[k+(mirror?1:2)]*3;
      if(a>=p.length||b>=p.length||c>=p.length||a<0||b<0||c<0||a%3||b%3||c%3)throw Error('Invalid GPU triangle index');
      const x=p[a],y=p[a+1],z=p[a+2],x1=p[b],y1=p[b+1],z1=p[b+2],x2=p[c],y2=p[c+1],z2=p[c+2];
      if(!Number.isFinite(x+y+z+x1+y1+z1+x2+y2+z2))throw Error('Nonfinite GPU triangle');
      const ux=x1-x,uy=y1-y,uz=z1-z,vx=x2-x,vy=y2-y,vz=z2-z;
      const gx=uy*vz-uz*vy,gy=uz*vx-ux*vz,gz=ux*vy-uy*vx,gl=Math.hypot(gx,gy,gz);
      if(gl<1e-12){skipped++;continue;}
      const off=count*24,bo=count*6,co=count*3;
      raw[off]=x;raw[off+1]=y;raw[off+2]=z;raw[off+3]=materialId;
      raw[off+4]=ux;raw[off+5]=uy;raw[off+6]=uz;
      if(panel&&o===panel)raw[off+7]=1;
      raw[off+8]=vx;raw[off+9]=vy;raw[off+10]=vz;
      const nx=gx/gl,ny=gy/gl,nz=gz/gl;
      for(let j=0;j<3;j++){
        const vi=j===0?a:j===1?b:c,ni=off+12+j*4;
        // Reject wrong-sided/zero normals rather than reflecting rays below the face.
        if(n[vi]*nx+n[vi+1]*ny+n[vi+2]*nz>.001){
          raw[ni]=n[vi];raw[ni+1]=n[vi+1];raw[ni+2]=n[vi+2];
        }else{raw[ni]=nx;raw[ni+1]=ny;raw[ni+2]=nz;}
        // Exclusive opt-in: reuse phase-only corner slots as exact numeric
        // 24-bit RGB signed delta integers. Original indexed winding/face
        // enumeration/BVH untouched; identity packs positive zero. No tag.
        if(vertexColor)raw[ni+3]=vertexColor.packedRGB[vi/3];
        else if(growth)raw[ni+3]=growth[vi/3];
      }
      // Use the rounded stored edge endpoints for conservative GPU bounds.
      const ax=x+raw[off+4],ay=y+raw[off+5],az=z+raw[off+6],
            bx=x+raw[off+8],by=y+raw[off+9],bz=z+raw[off+10];
      const eps=1e-5*(1+Math.max(Math.abs(x),Math.abs(y),Math.abs(z),Math.abs(ax),Math.abs(ay),Math.abs(az),Math.abs(bx),Math.abs(by),Math.abs(bz)));
      bounds[bo]=Math.min(x,ax,bx)-eps;bounds[bo+1]=Math.min(y,ay,by)-eps;bounds[bo+2]=Math.min(z,az,bz)-eps;
      bounds[bo+3]=Math.max(x,ax,bx)+eps;bounds[bo+4]=Math.max(y,ay,by)+eps;bounds[bo+5]=Math.max(z,az,bz)+eps;
      centers[co]=(x+ax+bx)/3;centers[co+1]=(y+ay+by)/3;centers[co+2]=(z+az+bz)/3;
      count++;
    }
  }
  if(!count)throw Error('GPU scene has only degenerate triangles');
  const order=new Uint32Array(count);
  for(let i=0;i<count;i++)order[i]=i;
  // Worst possible binary tree is 2N-1, but only populated bytes are returned.
  const nodeRaw=new ArrayBuffer(Math.max(32,(2*count-1)*32)),nf=new Float32Array(nodeRaw),nu=new Uint32Array(nodeRaw);
  let nodeCount=1,depthMax=0;
  const BINS=12,bn=new Uint32Array(BINS),bb=new Float64Array(BINS*6),leftCost=new Float64Array(BINS);
  function nodeBounds(lo,hi,node){
    let lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity;
    let cx=Infinity,cy=Infinity,cz=Infinity,dx=-Infinity,dy=-Infinity,dz=-Infinity;
    for(let i=lo;i<hi;i++){
      const n=order[i],b=n*6,c=n*3;
      lx=Math.min(lx,bounds[b]);ly=Math.min(ly,bounds[b+1]);lz=Math.min(lz,bounds[b+2]);
      hx=Math.max(hx,bounds[b+3]);hy=Math.max(hy,bounds[b+4]);hz=Math.max(hz,bounds[b+5]);
      cx=Math.min(cx,centers[c]);cy=Math.min(cy,centers[c+1]);cz=Math.min(cz,centers[c+2]);
      dx=Math.max(dx,centers[c]);dy=Math.max(dy,centers[c+1]);dz=Math.max(dz,centers[c+2]);
    }
    const p=node*8;nf[p]=lx;nf[p+1]=ly;nf[p+2]=lz;nf[p+4]=hx;nf[p+5]=hy;nf[p+6]=hz;
    return [[cx,cy,cz],[dx,dy,dz]];
  }
  function swap(i,j){const n=order[i];order[i]=order[j];order[j]=n;}
  function partition(lo,hi,axis,pivot){
    let i=lo,j=hi-1;
    while(i<=j){
      while(i<=j&&centers[order[i]*3+axis]<pivot)i++;
      while(i<=j&&centers[order[j]*3+axis]>=pivot)j--;
      if(i<j){swap(i,j);i++;j--;}
    }
    return i;
  }
  function median(lo,hi,axis){
    // Deterministic quickselect; three-way split handles duplicate centroids.
    const mid=(lo+hi)>>1;
    while(hi-lo>1){
      let pivot=centers[order[(lo+hi)>>1]*3+axis],i=lo,a=lo,b=hi;
      while(i<b){
        let x=centers[order[i]*3+axis];
        if(x<pivot){swap(i,a);a++;i++;}
        else if(x>pivot)swap(i,--b);
        else i++;
      }
      if(mid<a)hi=a;else if(mid>=b)lo=b;else break;
    }
    return mid;
  }
  function binSplit(lo,hi,axis,left,right){
    const width=right-left;
    if(width<1e-9)return (lo+hi)>>1;
    const scale=BINS/width;bn.fill(0);
    for(let k=0;k<BINS;k++){let j=k*6;bb[j]=bb[j+1]=bb[j+2]=Infinity;bb[j+3]=bb[j+4]=bb[j+5]=-Infinity;}
    for(let i=lo;i<hi;i++){
      const id=order[i],bin=Math.max(0,Math.min(BINS-1,Math.floor((centers[id*3+axis]-left)*scale))),a=bin*6,b=id*6;
      bn[bin]++;
      for(let d=0;d<3;d++){bb[a+d]=Math.min(bb[a+d],bounds[b+d]);bb[a+3+d]=Math.max(bb[a+3+d],bounds[b+3+d]);}
    }
    let lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity,n=0;
    for(let i=0;i<BINS-1;i++){
      let a=i*6;
      if(bn[i]){n+=bn[i];lx=Math.min(lx,bb[a]);ly=Math.min(ly,bb[a+1]);lz=Math.min(lz,bb[a+2]);hx=Math.max(hx,bb[a+3]);hy=Math.max(hy,bb[a+4]);hz=Math.max(hz,bb[a+5]);}
      leftCost[i]=n?area(lx,ly,lz,hx,hy,hz)*n:Infinity;
    }
    lx=ly=lz=Infinity;hx=hy=hz=-Infinity;n=0;
    let best=Infinity,split=-1;
    for(let i=BINS-1;i>=1;i--){
      let a=i*6;
      if(bn[i]){n+=bn[i];lx=Math.min(lx,bb[a]);ly=Math.min(ly,bb[a+1]);lz=Math.min(lz,bb[a+2]);hx=Math.max(hx,bb[a+3]);hy=Math.max(hy,bb[a+4]);hz=Math.max(hz,bb[a+5]);}
      const cost=n?area(lx,ly,lz,hx,hy,hz)*n+leftCost[i-1]:Infinity;
      if(cost<best){best=cost;split=i;}
    }
    if(split<0)return median(lo,hi,axis);
    const mid=partition(lo,hi,axis,left+width*(split/BINS));
    // Keep tree depth bounded on pathological input.
    if(mid-lo<(hi-lo)*.04||hi-mid<(hi-lo)*.04)return median(lo,hi,axis);
    return mid;
  }
  function build(lo,hi,node,depth){
    depthMax=Math.max(depthMax,depth);
    const [cl,ch]=nodeBounds(lo,hi,node),n=hi-lo,p=node*8;
    if(n<=leafSize){nu[p+3]=lo;nu[p+7]=n;return;}
    const span=ch.map((x,i)=>x-cl[i]);let axis=0;if(span[1]>span[axis])axis=1;if(span[2]>span[axis])axis=2;
    const mid=depth>=28||n<16?median(lo,hi,axis):binSplit(lo,hi,axis,cl[axis],ch[axis]);
    const kids=nodeCount;nodeCount+=2;nu[p+3]=kids;nu[p+7]=0;
    build(lo,mid,kids,depth+1);build(mid,hi,kids+1,depth+1);
  }
  build(0,count,0,0);
  const triangles=new Float32Array(count*24);
  for(let i=0;i<count;i++){
    const source=order[i]*24;
    triangles.set(raw.subarray(source,source+24),i*24);
  }
  const scene={triangles,nodes:nodeRaw.slice(0,nodeCount*32),materials:new Float32Array(mdata),
    triangleCount:count,nodeCount,materialCount:mdata.length/stride,...(materialExtension?{materialFloatStride:stride}:{}),buildMs:performance.now()-start,skippedDegenerate:skipped,maxDepth:depthMax,...(rect?{rectLight:true}:{}),...(activeVertexColors?{vertexColorMultiplier:true,vertexColorEncoding:'signed-delta-rgb8-f32-phase-v1'}:{})};
  if(rect)verifyGeneratedRectScene(rect,scene);
  return scene;
}
