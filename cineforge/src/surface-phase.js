/** Generic continuous scalar carried by each vertex, interpolated at the
 * hit/fragment. The mesh remains unchanged; individual materials choose how
 * to interpret the phase. Coordinate is in radians by convention. */
export function withSurfacePhase(mesh,valuesOrFunction){
 if(!mesh?.positions||mesh.positions.length%3!==0||!mesh.indices||!mesh.normals)throw TypeError('Expected indexed mesh with positions/normals');
 const count=mesh.positions.length/3,phase=new Float32Array(count);
 if(typeof valuesOrFunction==='function')for(let i=0;i<count;i++)phase[i]=valuesOrFunction([mesh.positions[3*i],mesh.positions[3*i+1],mesh.positions[3*i+2]],i,mesh);
 else{if(!valuesOrFunction||valuesOrFunction.length!==count)throw RangeError('Surface phase requires one value per vertex');phase.set(valuesOrFunction);}
 if(!phase.every(Number.isFinite))throw Error('Surface phase must contain finite values');
 return {...mesh,surfacePhase:phase};
}
