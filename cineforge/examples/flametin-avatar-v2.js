/** FLAMETÍN V2 — front-view geometry-first reconstruction of the original
 * tiny pixel mascot. The editable landmark coordinates are hand-authored
 * from visual inspection, in a 56×71 reference coordinate convention.
 * No bitmap, texture sampling, image plane, sprite, model import or reference
 * bytes are loaded. Each color region below is a beveled solid 3D component.
 */
import {mesh,parametric} from '../src/geometry.js';
const UNIT=.075, OX=28.75, OY=62.65;
const toWorld=([x,y])=>[(x-OX)*UNIT,(OY-y)*UNIT];
const rgb=(r,g,b)=>[r/255,g/255,b/255];
const mat=(color,roughness=.53,emissive=0)=>({kind:'default',color,roughness,metallic:0,emissive,grain:0});
const m={
 border:mat(rgb(90,26,10)), hood:mat(rgb(232,63,8)), hoodFront:mat(rgb(250,109,16)),
 hoodLeft:mat(rgb(215,39,7)), hoodGold:mat(rgb(252,167,18)),
 flameOuter:mat(rgb(128,36,5)), flameRed:mat(rgb(251,77,0),.48,.055),
 flameOrange:mat(rgb(249,131,0),.52,.07), flameYellow:mat(rgb(255,208,47),.55,.09),
 flameCore:mat(rgb(255,242,135),.58,.13), face:mat(rgb(249,209,169),.61),
 faceSide:mat(rgb(232,159,115),.59), faceHighlight:mat(rgb(255,236,202),.62,.02),
 cheek:mat(rgb(237,139,112),.64), eye:mat(rgb(39,18,14),.36),
 glint:mat(rgb(130,87,63),.45), glintHi:mat(rgb(255,229,191),.58),
 mouth:mat(rgb(130,47,25),.57), bodyEdge:mat(rgb(135,76,44),.60),
 body:mat(rgb(250,207,166),.60), bodyLight:mat(rgb(255,224,193),.60),
 plaque:mat(rgb(55,23,12),.51), plaqueBevel:mat(rgb(98,44,12),.50),
 backdrop:mat(rgb(14,11,10),.94)
};
/** Ear clipping for a simple CCW polygon. The editable silhouette outlines
 * become triangulated caps and rounded bevel rings, not painted pixels. */
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function trisFor(p){
 const idx=p.map((_,i)=>i),out=[];
 const inside=(q,a,b,c)=>cross(a,b,q)>1e-10&&cross(b,c,q)>1e-10&&cross(c,a,q)>1e-10;
 while(idx.length>3){let found=false;
  for(let k=0;k<idx.length;k++){const a=idx[(k+idx.length-1)%idx.length],b=idx[k],c=idx[(k+1)%idx.length];if(cross(p[a],p[b],p[c])<=1e-11)continue;
   if(idx.some(i=>i!==a&&i!==b&&i!==c&&inside(p[i],p[a],p[b],p[c])))continue;
   out.push(a,b,c);idx.splice(k,1);found=true;break;}
  if(!found)throw Error('Flametín contour is not a simple polygon');
 }
 out.push(...idx);return out;
}
function bevelSolid(points,depth,bevel=.13){
 let p=points.map(toWorld);
 let area=p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0);
 if(area<0)p=p.slice().reverse();
 const N=p.length,c=p.reduce((s,q)=>[s[0]+q[0]/N,s[1]+q[1]/N],[0,0]);
 const sx=Math.max(...p.map(q=>Math.abs(q[0]-c[0]))),sy=Math.max(...p.map(q=>Math.abs(q[1]-c[1])));
 const shrink=1-Math.min(.17,bevel*UNIT/Math.max(.001,Math.min(sx,sy)));
 const d=Math.min(depth*.42,bevel*UNIT*1.1),vol=[],normal=[],ix=[];
 const rings=[[-depth/2,shrink,-1,0],[-depth/2+d*.36,(shrink+1)/2,-.7071,.7071],[-depth/2+d,1,0,1],[depth/2-d,1,0,1],[depth/2-d*.36,(shrink+1)/2,.7071,.7071],[depth/2,shrink,1,0]];
 function unit(q){let h=Math.hypot(...q);return h?q.map(x=>x/h):[1,0];}
 const side=p.map((q,i)=>{const a=p[(i+N-1)%N],b=p[(i+1)%N],na=unit([q[1]-a[1],a[0]-q[0]]),nb=unit([b[1]-q[1],q[0]-b[0]]);return unit([na[0]+nb[0],na[1]+nb[1]]);});
 for(const [z,k,nz,ns] of rings)for(let i=0;i<N;i++){const q=p[i];vol.push(c[0]+k*(q[0]-c[0]),c[1]+k*(q[1]-c[1]),z);normal.push(side[i][0]*ns,side[i][1]*ns,nz);}
 for(let j=0;j<rings.length-1;j++)for(let i=0;i<N;i++){const a=j*N+i,b=j*N+(i+1)%N,C=(j+1)*N+i,D=(j+1)*N+(i+1)%N;ix.push(a,b,D,a,D,C);}
 const cap=trisFor(p),front=(rings.length-1)*N;
 for(let i=0;i<cap.length;i+=3){ix.push(cap[i+2],cap[i+1],cap[i]);ix.push(front+cap[i],front+cap[i+1],front+cap[i+2]);}
 return mesh(vol,ix,normal);
}
const oct=(x0,y0,x1,y1,r)=>[[x0+r,y0],[x1-r,y0],[x1,y0+r],[x1,y1-r],[x1-r,y1],[x0+r,y1],[x0,y1-r],[x0,y0+r]];
const objects=[];
function shape(id,outline,material,z,depth,bevel=.45,groupId='flametin'){
 objects.push({id,groupId,part:id,category:'character',mesh:bevelSolid(outline,depth,bevel),material,position:[0,0,z],rotation:[0,0,0],scale:[1,1,1],castShadow:true});
}
// Cream suit: total 15 pixels tall in landmark coordinates; no red jacket,
// waving arm, oversized body or pedestal. Feet and hands use real depth.
shape('suit-outline',[[20,47.7],[37.6,47.7],[39,50.2],[41.4,52.4],[41.3,55.0],[39.7,56.5],[37.7,56.5],[37.1,57.7],[37.6,61.8],[36.6,62.9],[31,62.9],[30,61.8],[30,59],[27.2,59],[27.1,61.8],[26,62.9],[20.9,62.9],[20,61.8],[20.8,58.4],[19.9,56.4],[18.1,56.4],[16.8,54.8],[16.8,52.0],[18.4,50],[19.2,48.6]],m.bodyEdge,0,.62,.65);
shape('suit-torso',[[20.3,47.8],[37.1,47.8],[38.1,50.2],[37.0,56.9],[35.8,59],[21.5,59],[20.0,56.5],[19.9,50.2]],m.body,.28,.22,.52);
shape('sleeve-left',[[19.9,49.5],[22.0,49.8],[22.0,52.2],[20.8,53.0],[20.3,55.7],[18.1,55.4],[17.5,54.3],[17.6,52.1]],m.body,.31,.22,.45);
shape('sleeve-right',[[37.2,49.5],[35.3,49.9],[35.5,52.1],[36.9,53.1],[37.5,55.5],[40.4,55.4],[40.9,54.3],[40.3,52.0]],m.body,.31,.22,.45);
shape('sleeve-left-highlight',[[18.3,51.3],[19.4,50.6],[20.7,50.7],[19.5,53.0],[18.5,53.8],[18.2,53.1]],m.bodyLight,.43,.045,.12);
shape('sleeve-right-highlight',[[37.0,50.7],[38.1,50.8],[40.0,53.0],[40.0,54.0],[38.7,53.1]],m.bodyLight,.43,.045,.12);
shape('foot-left',[[22.0,57.6],[27.0,57.6],[26.5,61.7],[21.0,62.1],[20.9,60.9],[21.7,59.7]],m.body,.27,.25,.44);
shape('foot-right',[[30.0,57.6],[35.7,57.6],[36.7,60.8],[36.5,62.1],[31.0,62.1],[30.5,60.7]],m.body,.27,.25,.44);
shape('foot-left-highlight',oct(21.3,60.4,25.9,61.55,.35),m.bodyLight,.405,.045,.13);
shape('foot-right-highlight',oct(31.3,60.4,36.1,61.55,.35),m.bodyLight,.405,.045,.13);
// The original small dark chest emblem has a bright flame inside.
shape('chest-emblem-rim',oct(25.15,50.1,33.15,56.6,.9),m.plaqueBevel,.415,.105,.32);
shape('chest-emblem-dark',oct(26.0,50.8,32.35,55.9,.45),m.plaque,.475,.07,.2);
shape('chest-emblem-fire-red',[[27.2,55.0],[26.85,53.25],[27.8,52.4],[27.65,51.6],[29.2,52.2],[29.4,51.5],[30.5,52.6],[31.3,53.25],[31.0,55.0]],m.flameRed,.52,.06,.12);
shape('chest-emblem-fire-gold',[[28.0,54.6],[28.2,52.85],[29.1,53.4],[29.6,52.5],[30.0,53.45],[30.0,54.75]],m.flameYellow,.56,.035,.09);
// Square-ish orange hood: flattened top and chin, much wider than torso.
// Actual left border is wider and redder, as on the original sprite.
shape('hood-dark-outline',[[16.1,28.6],[40.9,28.6],[43.0,30.5],[44.7,32.6],[44.7,44.1],[43.0,46.1],[41.4,47.7],[16.2,47.7],[14.2,46.1],[12.7,44.1],[12.7,32.6],[14.3,30.5]],m.border,0,.88,.7);
shape('hood-orange-main',[[16.45,29.3],[40.6,29.3],[42.75,31.0],[44.0,33.1],[44.0,43.7],[42.0,46.6],[16.3,46.6],[14.1,44.0],[13.8,33],[14.9,31.0]],m.hood,.30,.34,.7);
shape('hood-left-red-volume',[[16.4,30.0],[19.8,30.1],[19.4,45.55],[17.3,46.0],[15.4,44.7],[14.85,42.8],[14.9,33.0]],m.hoodLeft,.46,.12,.43);
shape('hood-right-orange-rim',[[40.1,30.45],[42.2,31.9],[43.35,33.6],[43.35,43.4],[41.6,45.4],[40.2,45.4]],m.hoodFront,.46,.13,.3);
shape('hood-top-gold-rim',[[16.8,29.1],[20.3,28.4],[39.5,28.4],[41.6,29.2],[42.1,30.4],[40.3,31.0],[20.1,31.0],[18.5,31.9],[17.2,33.3],[16.4,32.4]],m.hoodGold,.475,.10,.26);
// Flat peach face, offset +2px to reproduce the asymmetric sprite rim.
// No nose and no projecting human-shaped cheeks.
shape('face-dark-inner-boundary',oct(18.9,30.6,42.0,45.65,1.8),m.faceSide,.462,.18,.55);
shape('face-cream-volume',[[20.2,31.4],[39.6,31.4],[41.2,33.0],[41.2,43.7],[39.7,45.0],[20.0,45.0],[19.2,43.7],[19.2,33.1]],m.face,.56,.09,.38);
shape('face-top-left-highlight',[[20.65,32.0],[22.5,31.8],[21.5,33.45],[20.7,34.2],[19.95,33.7]],m.faceHighlight,.617,.022,.13);
// Original dark vertical eyes, 3×5 pixel proportions. Keep gaze straight.
shape('eye-left-shadow',oct(22.8,36.1,26.8,41.0,.38),m.glint,.618,.035,.12);
shape('eye-left',oct(23.05,36.3,26.0,40.8,.22),m.eye,.637,.04,.12);
shape('eye-right-shadow',oct(33.8,36.1,37.5,41.0,.38),m.glint,.618,.035,.12);
shape('eye-right',oct(34.15,36.3,37.0,40.8,.22),m.eye,.637,.04,.12);
shape('eye-left-glint',oct(24.75,36.45,25.7,37.7,.12),m.glintHi,.663,.021,.06);
shape('eye-right-glint',oct(34.45,36.45,35.35,37.65,.12),m.glintHi,.663,.021,.06);
shape('blush-left',[[20.7,41.15],[22.0,40.6],[23.25,41.3],[23.7,42.45],[22.25,43.05],[20.55,42.65]],m.cheek,.618,.026,.18);
shape('blush-right',[[37.1,41.15],[38.35,40.6],[39.75,41.25],[40.1,42.6],[38.8,43.0],[37.0,42.65]],m.cheek,.618,.026,.18);
shape('mouth',[[28.0,41.25],[28.8,41.25],[29.0,42.0],[31.1,42.0],[31.4,41.25],[32.2,41.25],[31.85,42.55],[28.4,42.55]],m.mouth,.618,.028,.12);
// Main flame: asymmetrical tall thin curled tip, left small tongue and
// right low hook. Outlines follow landmark proportions, no sprite tracing.
const flameOutline=[[29.1,6.85],[31.55,7.05],[30.15,9.25],[30.5,11.3],[33.5,12.7],[35.65,14.4],[37.65,16.75],[37.6,19.5],[36.55,21.5],[38.75,20.65],[40.8,21.8],[42.35,23.05],[42.75,26.0],[41.2,28.55],[17.65,28.55],[16.75,26.85],[16.85,23.3],[18.2,21.5],[20.1,20.55],[21.25,21.55],[20.45,24.25],[22.65,23.25],[23.15,19.8],[24.25,17.55],[26.45,16.1],[27.15,17.8],[26.55,20.0],[28.0,19.65],[28.55,16.1],[27.15,13.7],[25.85,12.2],[25.8,10.05],[27.0,8.55]];
shape('flame-dark-outline',flameOutline,m.flameOuter,-.015,.64,.62);
// The color lobes are layered beveled solid volumes, not a 2D decal.
shape('flame-red-body',[[29.3,7.8],[30.2,8],[28.6,10.1],[29.0,12.2],[33.35,14.4],[35.6,16.25],[36.5,18.6],[35.35,23.0],[37.8,22.0],[40.3,23.1],[41.75,25.1],[40.75,27.7],[18.15,27.7],[17.75,25.05],[18.4,23.0],[19.4,22.2],[19.6,24.7],[22.1,25.0],[23.6,22.6],[24.25,19.4],[25.75,17.75],[26.1,19.4],[25.85,21.9],[28.2,21.25],[29.1,18.0],[28.7,15.2],[26.75,12.4],[26.65,10.4],[28.25,8.75]],m.flameRed,.235,.22,.45);
shape('flame-orange-lobe',[[29.2,11.95],[32.8,14.5],[34.3,16.5],[34.2,19.2],[33.6,22.6],[35.55,25.1],[37.65,24.65],[39.0,23.25],[40.1,25.15],[39.55,27.15],[19.4,27.2],[18.9,25.25],[20.1,24.75],[22.25,25.6],[24.45,23.55],[25.1,21.2],[25.9,20.6],[26.65,22.2],[28.2,21.9],[30.15,19.55],[30.55,16.55],[29.7,14.2]],m.flameOrange,.356,.16,.36);
shape('flame-yellow-inner',[[30.8,17.0],[32.7,18.65],[32.25,21.45],[32.55,23.6],[34.0,25.35],[36.65,25.85],[38.9,25.0],[39.0,26.5],[28.7,27.35],[21.4,26.8],[23.15,25.75],[25.2,24.7],[26.4,23.3],[28.3,23.35],[29.55,21.6],[30.5,19.6]],m.flameYellow,.45,.115,.35);
shape('flame-light-core',[[30.05,22.1],[31.4,22.9],[31.1,24.4],[32.6,25.8],[34.9,26.4],[35.15,27.0],[26.05,27.0],[24.9,26.4],[27.3,25.95],[28.75,25.0]],m.flameCore,.514,.08,.28);
// Small highlight on left flame tongue, matching the original warm accent.
shape('flame-left-tongue-gold',[[18.5,22.65],[19.45,21.9],[19.1,24.0],[19.7,25.4],[18.7,25.0],[18.2,24.1]],m.flameYellow,.37,.09,.18);
// Near-black seamless studio, no display stand or extra props.
const cyc=parametric((u,v)=>{let y,z;if(v<.46){z=22+(-4-22)*v/.46;y=-.035;}else if(v<.76){const a=Math.PI/2*(v-.46)/.30;y=2.8*(1-Math.cos(a))-.035;z=-4-2.8*Math.sin(a);}else{z=-6.8;y=2.765+12*(v-.76)/.24;}return [(u-.5)*38,y,z];},12,120);
objects.push({id:'dark-cyclorama',groupId:'studio',part:'background',category:'studio',mesh:cyc,material:m.backdrop,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:false});
export const film={
 id:'flametin-avatar-v2',title:'Flametín · Faithful 3D avatar',
 description:'Front view of the original compact chibi character. Authored contour landmarks, beveled volumes, original warm palette, no texture.',
 duration:4,fps:24,cues:[{start:0,end:4,es:'Reconstrucción del avatar: volúmenes biselados, proporciones originales y llama estrecha. Sin texturas.',en:'Geometry-first mascot reconstruction with original proportions and a narrow flame; no imported textures.',formula:'P(x,y,z)'}],
 frame(t){return {time:t,objects,camera:{eye:[0,2.095,10],target:[0,2.095,0],fov:29.5,near:.035,far:45},sun:{direction:[-.28,.48,1],color:[1,.99,.97],intensity:1.55,angularRadius:.15},environment:{skyTop:[.10,.10,.10],skyHorizon:[.15,.135,.12],fogColor:[.015,.012,.01],fogDensity:0,ambient:.55,exposure:1.06,rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx',rasterLightingMode:'physical-approx',rasterPointMode:'physical-approx',toneMap:{shadows:.20,highlights:.44}},lights:[{position:[3.0,3.8,4.0],color:[1,.95,.9],intensity:5.5}],shadowTarget:[0,2,0],shadowRadius:5.5};}
};
export default film;
