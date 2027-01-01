const $=id=>document.getElementById(id),canvas=$('view'), fallback=$('wire-view');let gpu=null,build=null,demo=null,ready=false,starting=null,generation=0,drawTicket=0,frameTicket=0,yaw=.20,pitch=.12,distance=2.7,playing=false,mesh=false,activeDrag=null,last=0;

// Keep the shell responsive before any engine imports/context/driver work.
// Every device can inspect the options before deliberately starting 3D.
const startButton=document.createElement('button');
startButton.type='button';startButton.id='start-3d';startButton.textContent='Abrir vista 3D';
startButton.style.cssText='position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);z-index:2';
$('stage-view').append(startButton);
const badge=$('backend'),status=$('status');
// URL opt-in only. Do not import a renderer, compile or build geometry to
// identify the profile, and never treat an unknown/duplicate value as stock.
const GENERIC_PROFILE='modelkit-generic-opaque-v1';
const requestedProfiles=new URLSearchParams(window.location?.search??'').getAll('shaderProfile');
const useGenericProfile=requestedProfiles.length===1&&requestedProfiles[0]===GENERIC_PROFILE;
const invalidProfile=requestedProfiles.length>0&&!useGenericProfile;
const profileLabel='Perfil experimental ModelKit';
const idleLabel=useGenericProfile?profileLabel+' · pulsa para abrir':invalidProfile?'Perfil de shaders no reconocido · revisa la URL':'Vista 3D en espera · pulsa para abrir';
const buildLabel=useGenericProfile?'Construcción ejecutada · perfil experimental; tiempo real no certificado.':'Construcción ejecutada en este navegador.';
function startupMessage(text){badge.textContent=text;status.textContent=text;}
startupMessage(idleLabel);
const nextTask=()=>new Promise(resolve=>setTimeout(resolve,0));
async function start(){
 if(starting||ready)return;
 if(invalidProfile){startupMessage('Perfil de shaders no reconocido o duplicado. Abre modelkit.html sin shaderProfile para usar el raster completo.');return;}
 const token=++generation,controller=new AbortController();starting=controller;
 let candidate=null;
 startButton.disabled=true;startupMessage(useGenericProfile?profileLabel+' · cargando motor 3D…':'Cargando motor 3D…');
 try{
  await nextTask();
  const [engine,kit]=await Promise.all([import('./renderer.js'),import('./modelkit-demo.js')]);
  if(token!==generation||controller.signal.aborted)return;
  demo=kit;rebuild();
  if(!build)throw Error('No se pudo construir la rejilla');
  const onStatus=({message,parallel})=>{
   if(token===generation&&!controller.signal.aborted)startupMessage((useGenericProfile?profileLabel+' · ':'')+message+(parallel===false?' · el controlador puede tardar':''));
  };
  try{
   const initialFrame=useGenericProfile?demo.modelkitFrame(build,camera()):null;
   candidate=await engine.Renderer.createAsync(canvas,{signal:controller.signal,onStatus,...(useGenericProfile?{shaderProfile:GENERIC_PROFILE,initialFrame}: {})});
   if(token!==generation||controller.signal.aborted)return;
   // Await the exact frame before the first draw. Camera and geometry controls
   // remain usable while base shaders compile; resize uses their latest state.
   const rect=canvas.getBoundingClientRect();
   await candidate.prepareFrameAsync(demo.modelkitFrame(build,camera()),{aspect:Math.max(1,rect.width)/Math.max(1,rect.height),quality:'cine',signal:controller.signal,onStatus});
   if(token!==generation||controller.signal.aborted)return;
   gpu=candidate;candidate=null;canvas.hidden=false;fallback.hidden=true;
   badge.textContent=useGenericProfile?'WebGL2 · raster experimental reducido (ModelKit)':'WebGL2 · raster real';
  }catch(error){
   if(token!==generation||controller.signal.aborted)return;
   candidate?.dispose();candidate=null;
   if(useGenericProfile){gpu=null;canvas.hidden=true;fallback.hidden=true;throw Error(profileLabel+' no disponible (sin sustituir el raster): '+(error?.message||String(error)));}
   gpu=null;canvas.hidden=true;fallback.hidden=false;
   badge.textContent='WebGL2 no disponible · proyección de malla real';
   status.textContent='Raster no disponible: '+(error?.message||String(error));
  }
  ready=true;startButton.hidden=true;
  if(gpu)status.textContent=buildLabel;
  draw();
 }catch(error){
  if(token===generation&&!controller.signal.aborted){startupMessage('No se pudo abrir la vista: '+(error?.message||String(error)));startButton.hidden=false;}
 }finally{
  candidate?.dispose();
  if(token===generation){starting=null;startButton.disabled=false;}
 }
}
startButton.addEventListener('click',start);
window.addEventListener('pagehide',()=>{
 generation++;starting?.abort();starting=null;
 if(drawTicket)cancelAnimationFrame(drawTicket);drawTicket=0;
 if(frameTicket)cancelAnimationFrame(frameTicket);frameTicket=0;
 gpu?.dispose();gpu=null;demo=null;build=null;ready=false;playing=false;activeDrag=null;last=0;
 for(const id of ['parts','unique','cached','slots','triangles','bytes','ms'])$(id).textContent='—';
 $('play').textContent='▶ Girar';startButton.hidden=false;startButton.disabled=false;
 canvas.hidden=false;fallback.hidden=true;startupMessage(idleLabel);
});

let target=[0,.57,0]; const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
function camera(){return {eye:[target[0]+Math.sin(yaw)*Math.cos(pitch)*distance,target[1]+Math.sin(pitch)*distance,target[2]+Math.cos(yaw)*Math.cos(pitch)*distance],target};}
function rebuild(){$('slat-count').textContent=$('slats').value;$('radius-count').textContent=$('radius').value+' mm';if(!demo)return;try{build=demo.buildModelkit({orientation:$('orientation').value,slats:+$('slats').value,radius:+$('radius').value/1000,showStage:$('stage').checked});gpu?.clearMeshes();$('slat-count').textContent=$('slats').value;$('radius-count').textContent=$('radius').value+' mm'; let s=build.stats; $('parts').textContent=s.parts;$('unique').textContent=s.uniqueMeshBuilds;$('cached').textContent=s.reusedMeshBuilds;$('triangles').textContent=s.triangles.toLocaleString('es-ES');$('bytes').textContent=Math.round(s.expandedMeshBytes/1024)+' KB';$('ms').textContent=build.ms.toFixed(2)+' ms';$('slots').textContent=build.panel.openSlots.length;if(ready)$('status').textContent=buildLabel;draw();}catch(e){$('status').textContent='Error: '+e.message;}}
function fallbackDraw(cam,w,h){const ctx=fallback.getContext('2d');ctx.clearRect(0,0,w,h);ctx.fillStyle='#0c1521';ctx.fillRect(0,0,w,h);const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),scale=h*1.65/distance;const p=(x,y,z)=>{x-=target[0];y-=target[1];z-=target[2];let a=x*cy-z*sy,b=x*sy+z*cy;return [w/2+a*scale,h/2-(y*cp-b*sp)*scale];};ctx.strokeStyle='#94cedb';ctx.lineWidth=.6;for(const o of build.objects.filter(o=>o.groupId==='modelkit'&&/^(slat|rail)-/.test(o.id))){let m=o.mesh,pts=m.positions,i=m.indices;for(let j=0;j<i.length;j+=3){ctx.beginPath();for(let k=0;k<3;k++){let n=i[j+k]*3,[x,y]=p(pts[n]+o.position[0],pts[n+1]+o.position[1],pts[n+2]+o.position[2]);k?ctx.lineTo(x,y):ctx.moveTo(x,y);}ctx.closePath();ctx.stroke();}}}
function draw(){if(!ready||!build||drawTicket)return;drawTicket=requestAnimationFrame(()=>{drawTicket=0;drawNow();});}
function drawNow(){if(!ready||!build)return;const c=gpu?canvas:fallback,b=c.getBoundingClientRect(),d=Math.min(window.devicePixelRatio||1,1.5),w=Math.max(16,Math.round(b.width*d)),h=Math.max(16,Math.round(b.height*d));if(c.width!==w||c.height!==h){c.width=w;c.height=h;}const cam=camera();try{gpu?gpu.render(demo.modelkitFrame(build,cam),{quality:'cine',mesh,aspect:w/h}):fallbackDraw(cam,w,h);}catch(e){if(!useGenericProfile){$('status').textContent='Error raster: '+e.message;return;}
 // The explicit experimental raster cannot become a wireframe or stock
 // renderer on failure. Clear its displayed frame and stop the loop.
 ready=false;playing=false;last=0;if(frameTicket)cancelAnimationFrame(frameTicket);frameTicket=0;gpu?.dispose();gpu=null;canvas.hidden=true;fallback.hidden=true;startButton.hidden=false;$('play').textContent='▶ Girar';startupMessage(profileLabel+' detenido (sin sustituir el raster): '+e.message);}}
function loop(t){frameTicket=0;if(playing&&ready){if(last)yaw+=Math.min(.06,(t-last)/1000*.42);last=t;draw();frameTicket=requestAnimationFrame(loop);}}
$('play').addEventListener('click',()=>{if(!ready)return;playing=!playing;$('play').textContent=playing?'⏸ Pausar giro':'▶ Girar';if(playing){last=0;if(!frameTicket)frameTicket=requestAnimationFrame(loop);}else if(frameTicket){cancelAnimationFrame(frameTicket);frameTicket=0;}});
$('reset').addEventListener('click',()=>{yaw=.20;pitch=.12;distance=2.7;target=[0,.57,0];draw();});$('top').addEventListener('click',()=>{pitch=1.48;draw();});$('zoom-in').onclick=()=>{distance=clamp(distance*.83,.7,6);draw();};$('zoom-out').onclick=()=>{distance=clamp(distance/ .83,.7,6);draw();};$('wire').addEventListener('click',()=>{mesh=!mesh;$('wire').setAttribute('aria-pressed',mesh);draw();});
for(const id of ['orientation','slats','radius','stage'])$(id).addEventListener('input',rebuild);for(const c of [canvas,fallback]){c.addEventListener('pointerdown',e=>{c.setPointerCapture(e.pointerId);activeDrag={x:e.clientX,y:e.clientY,pan:e.button===2||e.shiftKey,id:e.pointerId};});c.addEventListener('contextmenu',e=>e.preventDefault());c.addEventListener('pointermove',e=>{if(activeDrag?.id!==e.pointerId)return;let dx=e.clientX-activeDrag.x,dy=e.clientY-activeDrag.y;if(activeDrag.pan){target[0]-=dx*.002*Math.cos(yaw)*distance;target[2]+=dx*.002*Math.sin(yaw)*distance;target[1]+=dy*.002*distance;}else{yaw-=dx*.009;pitch=clamp(pitch+dy*.009,-1.45,1.48);}activeDrag.x=e.clientX;activeDrag.y=e.clientY;draw();});for(const name of ['pointerup','pointercancel','lostpointercapture'])c.addEventListener(name,()=>activeDrag=null);c.addEventListener('wheel',e=>{e.preventDefault();distance=clamp(distance*Math.exp(e.deltaY*.001),.7,6);draw();},{passive:false});}
new ResizeObserver(draw).observe($('stage-view'));rebuild();window.modelkitInspector={get build(){return build;},draw};
