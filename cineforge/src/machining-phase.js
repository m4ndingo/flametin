/** Encode an unwrapped, local machining coordinate in the existing scalar
 * surface phase. No geometry changes, no world-space center or texture.
 * Parallel phase is exact under triangle interpolation. Radial phase is a
 * tessellated approximation; choose sufficient subdivisions for fine rings.
 * pitch is one nominal groove spacing in the mesh's local scene units. */
export function withMachiningPhase(mesh,{mode='parallel',axis=[1,0,0],pitch=.07,center=[0,0,0],offset=0}={}){
 if(!mesh?.positions||mesh.positions.length%3||!['parallel','radial'].includes(mode)||!Number.isFinite(pitch)||pitch<=0||!Number.isFinite(offset)||!Array.isArray(axis)||axis.length!==3||!axis.every(Number.isFinite)||!Array.isArray(center)||center.length!==3||!center.every(Number.isFinite))throw Error('invalid machining phase options');
 const len=Math.hypot(...axis);if(!(len>1e-8))throw Error('machining axis must be nonzero');
 const [ax,ay,az]=axis.map(x=>x/len),k=2*Math.PI/pitch,p=mesh.positions,phase=new Float32Array(p.length/3);
 for(let i=0,j=0;i<p.length;i+=3,j++){
  const x=p[i]-center[0],y=p[i+1]-center[1],z=p[i+2]-center[2],d=x*ax+y*ay+z*az;
  phase[j]=offset+k*(mode==='parallel'?d:Math.hypot(x-d*ax,y-d*ay,z-d*az));
 }
 if(!phase.every(Number.isFinite))throw Error('nonfinite machining phase');
 return {...mesh,surfacePhase:phase};
}
