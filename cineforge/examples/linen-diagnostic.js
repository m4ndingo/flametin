import {createLinenCloth} from '../src/linen-geometry.js';
import {box} from '../src/geometry.js';
const opts={id:'ceramica-linen',center:[.16,0,.08],width:.52,length:.48,seed:285,flatZones:[{center:[0,-.025],radius:.115,fade:.035}],thickness:.0035};
const matte={color:[.58,.58,.58],roughness:.85,metallic:0,grain:0,kind:'default'};
const floor={id:'linen-diagnostic-table',mesh:box(1.2,.06,1.2),material:{...matte,color:[.35,.35,.35]},position:[.16,-.03,.08],rotation:[0,0,0],scale:[1,1,1],castShadow:false};
const instances=(revision,neutral)=>createLinenCloth({...opts,revision,material:{color:[.68,.60,.48],roughness:.94,metallic:0,grain:.28,kind:'default'}}).map(o=>{const a=-.30,c=Math.cos(a),s=Math.sin(a),x=.16,z=.08;return{...o,material:neutral?matte:o.material,rotation:[0,a,0],position:[x-c*x-s*z,0,z+s*x-c*z]};});
function make(revision,neutral){const objects=[...instances(revision,neutral),floor];return{id:'linen-'+revision+(neutral?'-neutral':'-material'),title:'Lino '+revision,description:'Actual cloth geometry at tabletop scale, identical camera and neutral light. No procedural texture fallback.',duration:2,fps:24,frame(t){return{objects,time:t,camera:{eye:[.41,.4,.56],target:[.16,.018,.08],fov:50,near:.01,far:10},sun:{direction:[-.55,.74,.72],color:[1,1,1],intensity:2.4},environment:{skyTop:[.25,.25,.25],skyHorizon:[.45,.45,.45],fogColor:[.45,.45,.45],fogDensity:0,ambient:.65,exposure:1},shadowTarget:[.16,.02,.08],shadowRadius:1}}};}
export const films=['baseline','refined'].flatMap(r=>[make(r,true),make(r,false)]);
