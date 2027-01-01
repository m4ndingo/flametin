/** Generic continuous scalar carried by each vertex, interpolated at the
 * hit/fragment. The mesh remains unchanged; individual materials choose how
 * to interpret the phase. Coordinate is in radians by convention. */
export function withSurfacePhase(mesh, valuesOrFunction) {
  if (!mesh?.positions || mesh.positions.length % 3 !== 0 || !mesh.indices || !mesh.normals) {
    throw TypeError('Expected indexed mesh with positions/normals');
  }
  const count = mesh.positions.length / 3;
  const phase = new Float32Array(count);
  if (typeof valuesOrFunction === 'function') {
    for (let i = 0; i < count; i++) {
      phase[i] = valuesOrFunction([mesh.positions[3 * i], mesh.positions[3 * i + 1], mesh.positions[3 * i + 2]], i, mesh);
    }
  } else {
    if (!valuesOrFunction || valuesOrFunction.length !== count) {
      throw RangeError('Surface phase requires one value per vertex');
    }
    phase.set(valuesOrFunction);
  }
  if (!phase.every(Number.isFinite)) throw Error('Surface phase must contain finite values');
  return { ...mesh, surfacePhase: phase };
}

/** Materials that require an authored continuous vertex phase in physical R.
 * Names are in the same order as their existing GPU material IDs below. */
export const PHASE_REQUIRED_MATERIAL_KINDS=Object.freeze([
 'shell-nacre','shell-nacre-interior','phase-pigment-worn','phase-laminate-worn','machined-metal','brushed-metal'
]);
const GPU_PHASE_IDS=[20,21,22,23,37,38];
const PHASE_BY_GPU_ID=new Map(GPU_PHASE_IDS.map((id,i)=>[id,PHASE_REQUIRED_MATERIAL_KINDS[i]]));
const PHASE_REQUIRED_SET=new Set(PHASE_REQUIRED_MATERIAL_KINDS);
const PLANAR_LENGTH=Math.hypot(.85,1.15,.65);
const PLANAR_DIRECTION=[.85/PLANAR_LENGTH,1.15/PLANAR_LENGTH,.65/PLANAR_LENGTH];

function requiredPhaseKind(kind){
 // The physical shader converts props.w to u32; packed fractional opacity
 // must not bypass the phase requirement. Numeric authored material IDs are
 // also floored by the existing GPU material resolver. No raster ID inference.
 if(typeof kind==='number'&&Number.isFinite(kind))return PHASE_BY_GPU_ID.get(Math.floor(kind));
 return PHASE_REQUIRED_SET.has(kind)?kind:undefined;
}
function validPhase(phase,count){
 return Number.isInteger(count)&&count>=0&&phase instanceof Float32Array&&phase.length===count&&phase.every(Number.isFinite);
}
function readPhase(mesh,count,requiredKind,context=''){
 // Keep the existing renderer's nullish precedence. An invalid authoritative
 // surfacePhase is not replaced by growth nor silently regenerated.
 const phase=mesh.surfacePhase??mesh.growth;
 const suffix=(requiredKind?` (material "${requiredKind}")`:'')+context;
 if(phase!=null&&!validPhase(phase,count))throw Error('Surface phase must contain one finite value per vertex'+suffix+'; correct the authored surfacePhase/growth array.');
 if(phase==null&&requiredKind){
  const shell=requiredKind==='shell-nacre'||requiredKind==='shell-nacre-interior';
  const machining=requiredKind==='machined-metal'||requiredKind==='brushed-metal';
  throw Error(`${shell?'Shell material':'Phase material'} "${requiredKind}"${context} requires one finite ${shell?'growth phase':'surface phase'} per vertex; use ${machining?'withMachiningPhase or explicit withSurfacePhase':'withSurfacePhase for an authored coordinate, or ensureSurfacePhase for a generic coordinate'}.`);
 }
 return phase??undefined;
}
/** Internal R packing bridge. Shares the same phase requirement/attribute
 * semantics as public preflight, using the actual encoded GPU material kind. */
export function surfacePhaseForGpuMesh(mesh,packedKind,vertexCount){
 return readPhase(mesh,vertexCount,requiredPhaseKind(packedKind));
}
function assertIndexedMesh(mesh){
 // The new helper accepts the public Mesh shape. This is not a geometry
 // repair/simplification step: degenerate faces and zero normals are left for
 // the existing geometry renderer. Empty/malformed vertex arrays are errors.
 if(!(mesh?.positions instanceof Float32Array)||!(mesh?.normals instanceof Float32Array)||!(mesh?.indices instanceof Uint32Array)||mesh.positions.length===0||mesh.positions.length%3!==0||mesh.normals.length!==mesh.positions.length||mesh.indices.length===0||mesh.indices.length%3!==0)throw TypeError('Expected a nonempty indexed Mesh with Float32 positions/normals and Uint32 triangle indices');
 if(!mesh.positions.every(Number.isFinite)||!mesh.normals.every(Number.isFinite))throw Error('Mesh positions/normals must contain finite values');
 const count=mesh.positions.length/3;
 if(!mesh.indices.every(i=>i<count))throw RangeError('Mesh triangle index is outside the vertex array');
 return count;
}
/** Ensure the canonical surfacePhase attribute without altering geometry.
 * Valid existing surfacePhase returns the original mesh; valid growth-only
 * returns a shallow wrapper that aliases the existing phase buffer. Invalid
 * authored phase is an error (use withSurfacePhase for explicit replacement).
 * Generic planar projection or radial distance about local Y, in radians per
 * local unit. The radial scalar is continuous across the former atan2 seam;
 * like any curved radius, its interpolation is approximated by tessellation. */
export function ensureSurfacePhase(mesh,options={}){
 if(options===null||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(k=>k!=='mode'&&k!=='scale'))throw TypeError('Expected surface phase options {mode, scale}');
 const {mode='planar',scale=1}=options;
 if(mode!=='planar'&&mode!=='radial')throw RangeError('Unknown ensureSurfacePhase mode: '+String(mode));
 if(!Number.isFinite(scale)||scale<=0)throw RangeError('Surface phase scale must be a positive finite number');
 const count=assertIndexedMesh(mesh),existing=readPhase(mesh,count);
 if(existing!==undefined)return mesh.surfacePhase==null?{...mesh,surfacePhase:existing}:mesh;
 return withSurfacePhase(mesh,mode==='radial'?([x,,z])=>Math.hypot(x,z)*scale:([x,y,z])=>(x*PLANAR_DIRECTION[0]+y*PLANAR_DIRECTION[1]+z*PLANAR_DIRECTION[2])*scale);
}
/** Phase-specific preflight for stock physical packing. Hidden/meshless
 * objects are skipped exactly as in buildGpuScene. Checks required phase and
 * any supplied effective phase (even on phase-optional material), including
 * legacy materialName and numeric GPU kind aliases. Returns the same frame;
 * it neither attaches phase nor certifies the rest of the frame/geometry. */
export function validateMaterialPhaseRequirements(frame){
 if(!Array.isArray(frame?.objects))throw TypeError('Expected frame.objects array for surface phase validation');
 for(let i=0;i<frame.objects.length;i++){
  const o=frame.objects[i];if(!o||o.visible===false||!o.mesh)continue;
  const material=o.material,authoredKind=material?.kind??material?.materialName;
  // Public material kinds are primitive names/finite numeric legacy IDs.
  // Reject malformed coercible objects (e.g. boxed names) rather than letting
  // the preflight miss a requirement due to implicit property-key coercion.
  if(authoredKind!=null&&typeof authoredKind!=='string'&&!(typeof authoredKind==='number'&&Number.isFinite(authoredKind)))throw TypeError(`Material kind on object #${i} must be a primitive string or finite number for surface phase validation`);
  const kind=requiredPhaseKind(authoredKind);
  readPhase(o.mesh,o.mesh.positions?.length/3,kind,` on object #${i}`);
 }
 return frame;
}
