// Fixed comparison plate. Times 0/1/2/3 are legacy / new / backlit / sky only.
import {material,parametric,sphere,roundedBox,createBryophyteCarpet} from '../src/engine.js';

const specimens=[
  ['mineral-translucent','mineral-microfacet-varied','#8ec6c6',.29],
  ['aged-ceramic','tactile-glaze','#bc6d42',.32],
  ['porous-limestone','weathered-limestone','#dac39d',.72],
  ['crystal-membrane','leaf-thin-parity','#edb555',.24],
  ['moss-cushion','moss','#77903d',.83]
];
// Open bent sheets have a single interface. The solids keep their rear wall.
const sheet=parametric((u,v)=>{
  const x=2*u-1,y=2*v-1;
  return [.435*x*(1-.18*y*y),.52*y*(1-.18*x*x),.16*(1-x*x)+.06*Math.sin(5*x+2*y)];
},48,32);
const solid=sphere(.445,56,36);
const limestone=roundedBox(.84,.9,.52,.11,6);
const moss=createBryophyteCarpet({center:[0,0,0],size:[.75,.65],seed:121,maxTriangles:4400,
  sample:(x,y)=>{
    const z=Math.sqrt(Math.max(0,.445**2-x*x-y*y));
    return z>.08?{position:[x,y,z],normal:[x,y,z]}:null;
  }});
const camera={eye:[0,.13,5.1],target:[0,0,0],near:.01,far:16};
const environment={skyTop:[.14,.20,.27],skyHorizon:[.25,.28,.32],ambient:.44,
  fogDensity:0,exposure:1,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',
  rasterFogMode:'physical-approx',rasterPointMode:'physical-approx'};
export const film={
  id:'shelter-materials',title:'Materiales · cinco muestras',duration:4,fps:24,
  description:'0 s originales · 1 s pátinas · 2 s contraluz · 3 s cielo sin sol',
  frame(time){return plateFrame(time,16/9);}
};

export function plateFrame(time,aspect){
  const objects=specimens.map(([kind,legacy,color,roughness],i)=>({
    id:kind,position:[i-2,0,0],rotation:[0,i===2?-.21:0,0],scale:[1,1,1],
    mesh:[sheet,solid,limestone,sheet,solid][i],
    material:material(color,{kind:time<1?legacy:kind,grain:1,roughness}),castShadow:true
  }));
  for(const o of moss)objects.push({...o,position:[2,0,0]});
  const sun={direction:time<2?[-.55,.65,.76]:[.22,.42,-1],color:[1,.97,.92],
    intensity:time<3?2.45:0,angularRadius:.018};
  const fov=2*Math.atan(2.69/(5.1*aspect))*180/Math.PI;
  return {objects,camera:{...camera,fov},sun,environment,lights:[],time,shadowTarget:[0,0,0],shadowRadius:3};
}
