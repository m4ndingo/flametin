/** Author/entry scope for the exclusive one-rectangle physical still.
 * Metadata is inspected, never evaluated to discover active frames. */
import {hasRectLightDescriptor,resolveRectLightRoute} from './rect-light-route.js';
import {parameterSettingsKey} from './project-parameters.js';

export const RECT_PREVIEW_UNAVAILABLE='R disponible; iluminación rectangular no implementada en P. Pulsa Iniciar en Mi GPU para calcular un fotograma R.';
export const RECT_OFFLINE_UNAVAILABLE='RectLight R: exportación y animación no verificadas; usa fotograma R.';
export const rectLightAdvertised=film=>{
 const d=film&&Object.getOwnPropertyDescriptor(film,'hasAreaLights');
 return !!d&&d.enumerable&&Object.hasOwn(d,'value')&&d.value===true;
};
export function assertRectLightFilmFrame(film,frame,context){
 // Do not touch innocent film metadata, but never let a copied descriptor
 // acquire authority from an inherited property/getter or coercion.
 const active=hasRectLightDescriptor(frame);
 if(active&&!rectLightAdvertised(film))throw Error('RectLight R: module must advertise own hasAreaLights: true');
 resolveRectLightRoute(frame,context);
 return frame;
}
export function assertRectLightParameters(film,parameters){
 if(rectLightAdvertised(film)&&JSON.parse(parameterSettingsKey(parameters)).some(([id])=>id!=='exposure'))throw Error('RectLight R: solo se admite el ajuste de exposición; restaura los ajustes originales.');
}
export function assertRectLightAdjustment(film,raw,adjusted,context){
 assertRectLightFilmFrame(film,raw,context);
 assertRectLightFilmFrame(film,adjusted,context);
 // A parameter or camera adapter is never a route selector; raw authored
 // rectangle identity and contents must survive unchanged.
 if(hasRectLightDescriptor(raw)!==hasRectLightDescriptor(adjusted)||(hasRectLightDescriptor(raw)&&raw.areaLights!==adjusted.areaLights))throw Error('RectLight R: el descriptor original no coincide con los ajustes.');
 return adjusted;
}
export function denyRectLightPreview(frame,film){
 if(hasRectLightDescriptor(frame)||rectLightAdvertised(film))throw Error(RECT_PREVIEW_UNAVAILABLE);
 return frame;
}
export function denyRectLightOffline(frame,film){
 if(hasRectLightDescriptor(frame)||rectLightAdvertised(film))throw Error(RECT_OFFLINE_UNAVAILABLE);
 return frame;
}
