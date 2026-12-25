/** Explicit opt-in radiometric vacuum environment. Values are linear RGB
 * radiance (not material sRGB colors). Never alters the legacy sky mode. */
export function vacuumUniforms(environment={},sun={}){
 const mode=environment.vacuum;
 if(mode===undefined||mode===null||mode===false)return {rgba:[0,0,0,0],angularRadius:0,cosRadius:1};
 if(typeof mode!=='object'||Array.isArray(mode))throw Error('vacuum requires an object');
 const radiance=mode.radiance??[0,0,0];
 if(!Array.isArray(radiance)||radiance.length!==3||!radiance.every(x=>Number.isFinite(x)&&x>=0&&x<=16))throw Error('vacuum radiance requires three finite linear RGB values 0..16');
 const angular=Number.isFinite(sun.angularRadius)?Math.min(.6,Math.max(0,sun.angularRadius)):.00465;
 return {rgba:[...radiance,1],angularRadius:angular,cosRadius:Math.cos(angular)};
}
