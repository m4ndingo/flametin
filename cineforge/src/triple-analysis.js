/** Three-way display RGB diagnostic. Measures image code values, not recovered
 * HDR lighting, geometry, roughness or material ground truth in a photograph.
 * ROI coordinates are normalized independently per source. */
export const METRIC_FIELDS=Object.freeze(['lumaMean','lumaMedian','contrast','saturationMedian','edgePct','edgeMean','whitePct','blackPct','channelWhitePct']);
const clamp=(v,l=0,h=1)=>Math.max(l,Math.min(h,v));
const round=v=>Math.round(v*1000)/1000;
const normBox=(r,w,h)=>[r[0]/w,r[1]/h,r[2]/w,r[3]/h];
const whole=Object.freeze([0,0,1,1]);
const named=(id,label,p,f,description)=>Object.freeze({id,label,description,P:Object.freeze(normBox(p,480,640)),R:Object.freeze(normBox(p,480,640)),F:Object.freeze(normBox(f,480,640))});
export const GRUA_ROIS=Object.freeze([
 {id:'whole',label:'Imagen completa',description:'Estadísticas globales; sensibles a ocupación del encuadre.',P:whole,R:whole,F:whole},
 named('cielo','Cielo alto',[15,20,465,145],[15,20,465,145],'Cielo sin grúa; las nubes pueden ocupar áreas distintas.'),
 named('halo','Halo solar',[220,185,300,245],[220,185,300,245],'Cielo próximo al contraluz; posición del sol no registrada píxel a píxel.'),
 named('caseta','Caseta gris',[288,312,376,360],[286,324,366,366],'Cara de chapa visible con ventanas.'),
 named('piedra','Pedestal de piedra',[282,397,364,447],[274,404,365,447],'Cara de sillería por debajo de collar, por encima del pavimento.'),
 named('pavimento_luz','Pavimento iluminado',[162,446,251,460],[153,464,251,478],'Tramos comparables de suelo iluminado; no son las mismas losas.'),
 named('pavimento_sombra','Pavimento en sombra',[375,457,465,489],[375,465,465,505],'Suelo a la derecha del pedestal, sombra aproximada.'),
 named('muro','Muro inferior',[32,525,448,590],[32,537,448,595],'Cara de muro, escorrentías y juntas; no registro exacto.')
]);
function percentile(a,p){if(!a.length)return 0;const k=(a.length-1)*p,i=Math.floor(k),f=k-i;return a[i]*(1-f)+a[Math.min(a.length-1,i+1)]*f;}
export function computeRgbMetrics(rgba,width,height,roi=whole){
 if(!(rgba instanceof Uint8Array||rgba instanceof Uint8ClampedArray)||!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||rgba.length!==width*height*4)throw Error('Datos RGB no válidos');
 if(!Array.isArray(roi)||roi.length!==4||!roi.every(Number.isFinite)||roi[2]<=roi[0]||roi[3]<=roi[1])throw Error('Región no válida');
 const x0=clamp(Math.floor(roi[0]*width),0,width-1),y0=clamp(Math.floor(roi[1]*height),0,height-1),x1=clamp(Math.ceil(roi[2]*width),x0+1,width),y1=clamp(Math.ceil(roi[3]*height),y0+1,height);
 const w=x1-x0,h=y1-y0,n=w*h,lum=new Float64Array(n),sat=new Float64Array(n);let sr=0,sg=0,sb=0,sum=0,white=0,black=0,channelWhite=0,edge=0,edgeSum=0,edgeCount=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,j=((y+y0)*width+x+x0)*4,r=rgba[j],g=rgba[j+1],b=rgba[j+2],Y=.2126*r+.7152*g+.0722*b,max=Math.max(r,g,b),min=Math.min(r,g,b);
  lum[i]=Y;sat[i]=max?(max-min)/max*100:0;sr+=r;sg+=g;sb+=b;sum+=Y;if(Y>=250)white++;if(Y<=5)black++;if(max>=250)channelWhite++;
  if(x>0){const d=Math.abs(Y-lum[i-1]);edgeSum+=d;edgeCount++;if(d>=12)edge++;}
  if(y>0){const d=Math.abs(Y-lum[i-w]);edgeSum+=d;edgeCount++;if(d>=12)edge++;}
 }
 lum.sort();sat.sort();
 return {pixels:n,meanRgb:[sr,sg,sb].map(v=>round(v/n)),lumaMean:round(sum/n),lumaMedian:round(percentile(lum,.5)),contrast:round(percentile(lum,.9)-percentile(lum,.1)),saturationMedian:round(percentile(sat,.5)),edgePct:round(edgeCount?100*edge/edgeCount:0),edgeMean:round(edgeCount?edgeSum/edgeCount:0),whitePct:round(100*white/n),blackPct:round(100*black/n),channelWhitePct:round(100*channelWhite/n)};
}
const delta=(a,b)=>Object.fromEntries(METRIC_FIELDS.map(k=>[k,round(a[k]-b[k])]));
const number=v=>Number(v.toFixed(1)).toLocaleString('es-ES');
const dir=v=>v>0?'superior':'inferior';
export function compareTripleMetrics({P,R,F},{aligned=true}={}){
 if(!P||!R||!F||![P,R,F].every(m=>METRIC_FIELDS.every(k=>Number.isFinite(m[k]))))throw Error('Faltan métricas RGB completas');
 const PminusR=delta(P,R),RminusF=aligned?delta(R,F):null,PminusF=aligned?delta(P,F):null,recommendations=[];
 const push=(id,priority,title,description)=>recommendations.push({id,priority,title,description});
 if(Math.abs(PminusR.lumaMedian)>=12)push('preview-physical-brightness',1,'Calibrar respuesta P frente a R',`La mediana de P es ${number(Math.abs(PminusR.lumaMedian))} niveles ${dir(PminusR.lumaMedian)} a R. Con poses y ajustes iguales, prueba separadamente relleno ambiental, luz directa y curva, sin cambiar exposición global hasta aislar la causa.`);
 if(Math.abs(PminusR.contrast)>=15||Math.abs(PminusR.saturationMedian)>=12)push('preview-physical-response',2,'Comparar respuesta de materiales y luz en P/R',`Contraste P−R ${number(PminusR.contrast)} y saturación ${number(PminusR.saturationMedian)} puntos. Comprueba los canales reales de material e iluminación; los valores RGB no demuestran causalidad.`);
 if(aligned){
  if(Math.abs(RminusF.lumaMedian)>=14)push('reference-light',2,'Examinar iluminación regional de R frente a F',`Brillo aparente de R ${number(Math.abs(RminusF.lumaMedian))} niveles ${dir(RminusF.lumaMedian)} a F. Comprueba la luz directa/indirecta y el albedo del motor en esta región antes de decidir un cambio; exposición de cámara de la foto no calibrada.`);
  if(Math.abs(RminusF.contrast)>=18)push('reference-contrast',2,'Recuperar variación tonal local',`Contraste P90−P10 de R ${number(Math.abs(RminusF.contrast))} niveles ${dir(RminusF.contrast)} a F. Aísla material, reflejos, geometría o sombras; no intentes resolver todas las regiones con una sola exposición.`);
  if(Math.abs(RminusF.saturationMedian)>=12)push('reference-color',2,'Revisar color en la región comparable',`Saturación mediana R ${number(Math.abs(RminusF.saturationMedian))} puntos ${dir(RminusF.saturationMedian)} a F. Contrasta albedo y tintes del motor por separado; la foto no proporciona albedo absoluto.`);
  if(R.whitePct>F.whitePct+4||R.blackPct>F.blackPct+4)push('reference-dynamic-range',1,'Revisar rango dinámico de la salida',`R muestra ${number(R.whitePct)}% casi blancos y ${number(R.blackPct)}% casi negros frente a ${number(F.whitePct)}% y ${number(F.blackPct)}% en F. Analiza HDR antes de la curva y luz en esa región; esto no mide clipping del sensor.`);
  if(Math.abs(RminusF.edgePct)>=12)push('reference-detail',3,'Investigar detalle visible',`La proporción de vecinos con salto de luminancia ≥12 difiere ${number(Math.abs(RminusF.edgePct))} puntos. Revisa contornos, normales y detalle mineral. El ruido y el filtrado también afectan esta métrica: no demuestra diferencia geométrica.`);
 }
 if(!recommendations.length)push('no-large-delta',3,'Sin discrepancia RGB dominante en esta región','Las métricas medidas están próximas según los límites orientativos. No demuestra coincidencia fotográfica ni calidad suficiente; inspecciona el conjunto y los canales físicos.');
 recommendations.sort((a,b)=>a.priority-b.priority);
 return {aligned:!!aligned,deltas:{PminusR,RminusF,PminusF},recommendations};
}
