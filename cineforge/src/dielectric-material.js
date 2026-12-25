/** Calibrate an opaque nonmetallic surface's microfacet roughness with an
 * affine mapping of its authored value. This is a material authoring helper:
 * it does not alter lighting/tone mapping, geometry, pigment, or shader types.
 * A rougher distribution can spread reflected highlights on damp rough stone
 * while separate standing-water patches retain their own materials.
 */
export function calibrateDielectricMaterial(material,{offset=0,scale=1}={}){
 if(!material||typeof material!=='object'||!Number.isFinite(offset)||!Number.isFinite(scale))throw new TypeError('Expected material and finite roughness calibration');
 const r=material.roughness??.65;
 if(!Number.isFinite(r))throw new RangeError('Expected finite material roughness');
 return {...material,metallic:0,roughness:Math.max(0,Math.min(1,offset+scale*r))};
}
