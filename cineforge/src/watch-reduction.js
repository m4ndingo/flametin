// Optional lower two-wheel reduction stage, reusable with translated centers.
// Kinematic gear ratios and phased involutes, not a torque/escapement solver.
// A existing main axle; B stub axle seated in a separate collar on the mainplate.
import {createInvoluteSpurGear,involuteGearOutline} from './watch-gears.js';
import {turnedMechanicalProfile} from './watch-housing.js';
const bronze={kind:'brass',color:[.55,.39,.19],roughness:.36,metallic:.91,grain:.24};
const steel={kind:'steel',color:[.61,.64,.65],roughness:.30,metallic:.93,grain:.12};
export function reductionLayout({center=[-1.6,.15],direction=2.58,module=.045,teethA=40,teethB=16,baseY=.15,height=.27,thickness=.14}={}){
 if(!Array.isArray(center)||center.length!==2||!center.every(Number.isFinite)||![direction,module,baseY,height,thickness].every(Number.isFinite)||module<=0||thickness<=0||height-thickness/2<=baseY||![teethA,teethB].every(n=>Number.isInteger(n)&&n>=14&&n<=160))throw Error('reduction layout');
 const rA=module*teethA/2,rB=module*teethB/2,d=rA+rB,other=[center[0]+d*Math.cos(direction),center[1]+d*Math.sin(direction)];
 return {center,other,alpha:direction,rA,rB,module,teethA,teethB,baseY,height,thickness};
}
export function reductionAngles(angleA,layout){let {teethA:a,teethB:b,alpha}=layout;
 const offset=(Math.PI-a*alpha-b*(alpha+Math.PI))/b;
 return [angleA,offset-angleA*a/b];
}
const cache=new Map();
export function createAuxiliaryReduction(angleA=0,{id='h-gear-reduction',...options}={}){
 const layout=reductionLayout(options),{center,other,module,teethA,teethB,height,baseY,thickness}=layout;
 if(!Number.isFinite(angleA))throw Error('reduction angle');
 const key=JSON.stringify(layout),p=cache.get(key)??(()=>{
  const a=createInvoluteSpurGear({teeth:teethA,module,pressureAngle:26,backlash:module*.20,thickness,boreRadius:.042,spokes:4,bevel:module*.16,flankSamples:5,tipSamples:3,rootSamples:2});
  const b=createInvoluteSpurGear({teeth:teethB,module,pressureAngle:26,backlash:module*.20,thickness,boreRadius:.042,spokes:0,bevel:module*.16,flankSamples:5,tipSamples:3,rootSamples:2});
  // True stepped annular collar and solid stub shaft; base collar rests on
  // mainplate, and the gear face sits just above it with 0.006 clearance.
  const lo=height-thickness/2,hi=height+thickness/2;
  const collar=turnedMechanicalProfile([[.042,baseY],[.093,baseY],[.10,baseY+.012],[.074,lo-.006],[.042,lo-.006]],48);
  const shaft=turnedMechanicalProfile([[0,baseY],[.0405,baseY],[.0405,hi+.025],[.034,hi+.032],[0,hi+.032]],32);
  const item={a,b,collar,shaft};cache.set(key,item);return item;
 })();
 const angles=reductionAngles(angleA,layout),obj=(part,m,mat,x,y,z,rot=0)=>({id:id+'-'+part,groupId:id,category:'watch-gear',part,mesh:m,material:mat,position:[x,y,z],rotation:[0,rot,0],scale:[1,1,1],castShadow:true});
 return [obj('lower-wheel',p.a,bronze,center[0],height,center[1],angles[0]),obj('lower-pinion',p.b,bronze,other[0],height,other[1],angles[1]),obj('seat-collar',p.collar,steel,other[0],0,other[1]),obj('stub-shaft',p.shaft,steel,other[0],0,other[1])];
}
