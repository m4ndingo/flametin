/** FLAMETÍN — an original procedural 3D mascot inspired by the small flame-
 * haired avatar. All geometry is math-authored and editable in this module.
 * No image files, textures, imported models, prerendered backgrounds or fonts.
 */
import {sphere,parametric,sweep,plane,cylinder,torus,roundedBox} from '../src/geometry.js';
const TAU=Math.PI*2;
const material=(color,roughness=.46,metallic=0,emissive=0)=>({kind:'default',color,roughness,metallic,emissive,grain:0});
const palette={
 red:material([.87,.11,.025],.37), ginger:material([1,.30,.045],.34),
 orange:material([1,.51,.055],.36), gold:material([1,.78,.20],.34),
 skin:material([1,.79,.60],.48), blush:material([1,.45,.32],.59),
 cream:material([1,.91,.73],.52), trim:material([.98,.24,.055],.45),
 foot:material([.65,.095,.028],.39), dark:material([.055,.030,.023],.21),
 smile:material([.31,.074,.043],.43), glint:material([1,.98,.85],.13),
 pedestal:material([.085,.073,.067],.37,.12), side:material([.105,.075,.05],.46,.35),
 ring:material([.96,.21,.045],.32,.22,.28), floor:material([.105,.09,.082],.70),
 wall:material([.047,.042,.044],.82)
};
const unit=sphere(1,48,32), smallSphere=sphere(1,32,20);
function object(id,mesh,mat,position=[0,0,0],scale=[1,1,1],rotation=[0,0,0],groupId='flametin',castShadow=true){
 return {id,groupId,part:id,category:'character',mesh,material:mat,position,rotation,scale,castShadow};
}
const ell=(id,pos,scale,mat,rotation=[0,0,0],small=false)=>object(id,small?smallSphere:unit,mat,pos,scale,rotation);
function line(id,pts,radius,mat){
 const path=Array.from({length:25},(_,i)=>{const t=i/24,f=t*(pts.length-1),k=Math.min(pts.length-2,Math.floor(f)),u=f-k,A=pts[Math.max(0,k-1)],B=pts[k],C=pts[k+1],D=pts[Math.min(pts.length-1,k+2)];return B.map((b,j)=>.5*((2*b)+(-A[j]+C[j])*u+(2*A[j]-5*b+4*C[j]-D[j])*u*u+(-A[j]+3*b-3*C[j]+D[j])*u*u*u));});
 return object(id,sweep(path,radius,16),mat);
}
function capsule(id,a,b,radius,mat){
 const d=b.map((v,i)=>v-a[i]),len=Math.hypot(...d),unit=d.map(v=>v/len);
 const mid=a.map((v,i)=>(v+b[i])/2), z=Math.atan2(-unit[0],Math.hypot(unit[1],unit[2])),x=Math.atan2(unit[2],unit[1]);
 return ell(id,mid,[radius,len/2+radius*.65,radius],mat,[x,0,z],true);
}
// Seam-welded smooth loft from editable [y,centerX,centerZ,rx,rz] stations.
// Rounded flame tongues are actual 3D volumes, not silhouettes on a card.
function flameLoft(stations){
 const interp=(v,k)=>{const f=v*(stations.length-1),i=Math.min(stations.length-2,Math.floor(f)),t=f-i,A=stations[Math.max(0,i-1)][k],B=stations[i][k],C=stations[i+1][k],D=stations[Math.min(stations.length-1,i+2)][k];return .5*(2*B+(-A+C)*t+(2*A-5*B+4*C-D)*t*t+(-A+3*B-3*C+D)*t*t*t);};
 return parametric((u,v)=>{const a=-TAU*u,rx=v===0||v===1?0:Math.max(.00005,interp(v,3)),rz=v===0||v===1?0:Math.max(.00005,interp(v,4));return [interp(v,1)+rx*Math.cos(a),interp(v,0),interp(v,2)+rz*Math.sin(a)];},60,64,{wrapU:true,poleVStart:true,poleVEnd:true});
}
const parts=[];
const add=(...os)=>parts.push(...os);
// Feet and tiny cream outfit, with orange edging and rounded toy finish.
add(ell('shoe-left',[-.275,.305,.125],[.27,.15,.37],palette.foot,[0,.08,0]),
    ell('shoe-right',[.275,.305,.125],[.27,.15,.37],palette.foot,[0,-.08,0]),
    ell('toe-left',[-.277,.328,.277],[.215,.13,.22],palette.cream,[0,.08,0]),
    ell('toe-right',[.277,.328,.277],[.215,.13,.22],palette.cream,[0,-.08,0]),
    ell('leg-left',[-.23,.54,0],[.18,.32,.19],palette.cream),
    ell('leg-right',[.23,.54,0],[.18,.32,.19],palette.cream),
    ell('outfit-edge',[0,.98,0],[.54,.56,.365],palette.trim),
    ell('outfit',[0,.995,.075],[.475,.50,.345],palette.cream),
    ell('collar',[0,1.39,.07],[.36,.135,.28],palette.trim),
    ell('collar-cream',[0,1.405,.125],[.28,.115,.245],palette.cream));
add(capsule('sleeve-left',[-.40,1.17,.03],[-.65,.84,.09],.16,palette.cream),
    ell('cuff-left',[-.65,.82,.09],[.165,.115,.16],palette.trim,[0,0,-.37],true),
    ell('hand-left',[-.67,.744,.13],[.155,.17,.145],palette.skin,[0,0,-.27],true),
    ell('thumb-left',[-.54,.79,.21],[.070,.095,.065],palette.skin,[0,0,.4],true),
    capsule('sleeve-waving',[.40,1.14,.02],[.70,1.27,.04],.165,palette.cream),
    capsule('forearm-waving',[.66,1.25,.04],[.89,1.56,.075],.145,palette.cream),
    ell('cuff-right',[.88,1.53,.08],[.16,.11,.15],palette.trim,[0,0,-.52],true),
    ell('hand-waving',[.93,1.69,.105],[.155,.185,.135],palette.skin,[0,0,-.27],true),
    ell('thumb-waving',[.82,1.68,.22],[.08,.106,.064],palette.skin,[0,0,.45],true));
add(ell('outfit-button-top',[0,1.128,.411],[.045,.045,.02],palette.trim,[0,0,0],true),
    ell('outfit-button-bottom',[0,.927,.418],[.035,.035,.017],palette.trim,[0,0,0],true));
// The stylized head uses a hair hood behind the facial volume. Two warm ears
// peek out from the silhouette; eye positions follow the ellipsoidal face.
add(ell('hair-hood',[0,2.275,-.07],[1.025,.92,.74],palette.red),
    ell('ear-left',[-.887,2.176,.10],[.23,.265,.20],palette.trim),
    ell('ear-right',[.887,2.176,.10],[.23,.265,.20],palette.trim),
    ell('ear-soft-left',[-.972,2.176,.23],[.13,.185,.085],palette.skin),
    ell('ear-soft-right',[.972,2.176,.23],[.13,.185,.085],palette.skin),
    ell('face',[0,2.23,.17],[.91,.825,.69],palette.skin));
const main=flameLoft([[2.58,0,-.10,0,0],[2.77,-.03,-.12,.87,.58],[2.99,-.10,-.13,.83,.57],[3.22,-.24,-.11,.65,.49],[3.51,-.26,-.07,.42,.33],[3.76,-.10,-.03,.22,.22],[4.02,.20,.02,.12,.12],[4.18,.42,.025,0,0]]);
const left=flameLoft([[2.60,-.65,-.08,0,0],[2.79,-.67,-.08,.40,.45],[3.02,-.73,-.08,.36,.33],[3.23,-.86,-.04,.21,.23],[3.46,-.82,-.025,.10,.10],[3.60,-.64,-.02,0,0]]);
const right=flameLoft([[2.62,.65,-.07,0,0],[2.80,.65,-.08,.38,.43],[3.03,.78,-.06,.31,.32],[3.26,.94,-.035,.18,.19],[3.47,.85,.025,0,0]]);
const inner=flameLoft([[2.73,-.10,.19,0,0],[2.92,-.10,.24,.59,.22],[3.13,-.23,.30,.52,.24],[3.37,-.26,.30,.34,.19],[3.59,-.13,.25,.19,.12],[3.79,.15,.15,0,0]]);
const lit=flameLoft([[2.86,-.11,.35,0,0],[3.03,-.16,.41,.35,.15],[3.24,-.19,.43,.30,.13],[3.43,-.06,.40,.17,.10],[3.61,.12,.32,0,0]]);
add(object('flame-left',left,palette.ginger),object('flame-right',right,palette.ginger),
    object('flame-main',main,palette.ginger),object('flame-orange-core',inner,palette.orange),
    object('flame-golden-core',lit,palette.gold));
// Sculpted brows/eyes and face details. Dark eyes have real geometry and
// highlights from both lights and the tiny glossy catchlight accents.
for(const s of [-1,1]){
 const side=s<0?'left':'right';
 add(ell('eye-'+side,[s*.345,2.292,.806],[.122,.166,.086],palette.dark,[0,s*.14,s*.025],true),
     ell('eye-glint-'+side,[s*.345-.032,2.348,.877],[.031,.037,.014],palette.glint,[0,0,0],true),
     ell('eye-glint-small-'+side,[s*.345+.037,2.244,.875],[.013,.018,.009],palette.glint,[0,0,0],true),
     line('brow-'+side,[[s*.21,2.535,.786],[s*.34,2.574,.758],[s*.47,2.542,.705]],.035,palette.smile),
     ell('cheek-'+side,[s*.56,2.09,.697],[.13,.070,.023],palette.blush,[0,s*.57,0],true));
}
add(ell('nose',[0,2.139,.861],[.082,.071,.058],palette.skin,[0,0,0],true),
    line('smile',[[-.178,1.983,.812],[-.112,1.925,.814],[0,1.904,.812],[.112,1.925,.814],[.178,1.983,.812]],.026,palette.smile));
// Studio: physically modeled pedestal, floor and dark cyclorama wall.
const cyclorama=parametric((u,v)=>{const x=(u-.5)*38;let y,z;if(v<.46){z=22+( -4-22)*(v/.46);y=-.005;}else if(v<.76){const a=Math.PI/2*(v-.46)/.30;y=2.8*(1-Math.cos(a))-.005;z=-4-2.8*Math.sin(a);}else{z=-6.8;y=2.795+11*(v-.76)/.24;}return [x,y,z];},12,120);
parts.push(object('plinth',cylinder(1.34,1.34,.16,100),palette.pedestal,[0,.08,0],[1,1,1],[0,0,0],'studio'),
  object('plinth-top',cylinder(1.30,1.30,.038,100),palette.side,[0,.176,0],[1,1,1],[0,0,0],'studio'),
  object('plinth-ember-ring',torus(1.32,.018,100,16),palette.ring,[0,.16,0],[1,1,1],[0,0,0],'studio'),
  object('studio-cyclorama',cyclorama,palette.wall,[0,0,0],[1,1,1],[0,0,0],'studio',false));
const objects=Object.freeze(parts);
export const film={
 id:'flametin-avatar',title:'Flametín · Procedural mascot',
 description:'Original flame-haired 3D character with editable modeled expression and studio lighting. All assets generated by code.',
 duration:4,fps:24,cues:[{start:0,end:4,es:'Personaje modelado con superficies paramétricas y volúmenes procedurales. Sin texturas ni modelos externos.',en:'Procedural parametric character geometry, studio lighting, no external assets.',formula:'S(u,v)'}],
 frame(t){return {time:t,objects,camera:{eye:[1.55,2.65,8.8],target:[0,2.13,0],fov:33.5,near:.035,far:45},sun:{direction:[-.75,1,1.1],color:[1,.94,.86],intensity:1.55,angularRadius:.19},environment:{skyTop:[.14,.18,.25],skyHorizon:[.25,.22,.22],fogColor:[.06,.045,.045],fogDensity:0,ambient:.57,exposure:1.03,rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx',rasterLightingMode:'physical-approx',rasterPointMode:'physical-approx',toneMap:{shadows:.22,highlights:.48}},lights:[{position:[3.0,3.0,3.7],color:[.69,.77,1],intensity:10},{position:[-.35,4.3,-1.7],color:[1,.30,.055],intensity:14}],shadowTarget:[0,2,0],shadowRadius:5.5};}
};
export default film;
