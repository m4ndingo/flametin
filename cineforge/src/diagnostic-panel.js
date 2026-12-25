/** Browser-only presentation of actual captured diagnostic pixels. No GPU
 * requests, sampling or scene construction on channel selection. */
export function createDiagnosticPanel({root,grid,select,heading,detail,stats,stale,label}={}){
 if(!root||!grid||!select||!heading||!detail||!stats||!stale||!label)throw Error('Panel de diagnóstico incompleto');
 let entries=[],url=null,token=0,selection='mosaic-0';
 const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
 const pages=()=>Math.ceil(entries.length/9);
 function choose(id){
  if(!entries.length)return false;
  const index=entries.findIndex(e=>e.id===id);
  let page=0,tiles;
  if(index>=0){tiles=[entries[index]];grid.dataset.single='true';detail.textContent=entries[index].description;selection=id;}
  else{
   const match=/^mosaic-(\d+)$/.exec(id);page=Math.min(pages()-1,Math.max(0,Number(match?.[1]??0)));
   tiles=entries.slice(page*9,(page+1)*9);grid.dataset.single='false';detail.textContent='Pulsa una vista o elige un canal para ampliarlo. No se vuelve a calcular.';selection='mosaic-'+page;
  }
  grid.dataset.count=String(tiles.length);grid.replaceChildren(...tiles.map(e=>e.tile));select.value=selection;return true;
 }
 function clear(){
  ++token;entries=[];grid.replaceChildren();select.replaceChildren();select.hidden=true;root.hidden=true;
  label.hidden=true;stale.hidden=true;stats.textContent='';detail.textContent='';if(url){URL.revokeObjectURL(url);url=null;}
 }
 function showStale(value,message='Diagnóstico anterior · cambia el instante o los ajustes y pulsa Recalcular.'){
  if(!entries.length)return;stale.hidden=!value;stale.textContent=value?message:'';
 }
 async function load({lit,visualization,time,mode,filmTitle,valid=()=>true}={}){
  clear();const current=token;
  const {width,height,samples,views,stats:s}=visualization??{};
  if(!(lit instanceof Blob)||!lit.size||!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||samples!==1||!Array.isArray(views)||!views.length)throw Error('No hay diagnóstico físico válido');
  const next=[];
  function makeTile(id,title,description,media){
   const tile=make('button','gpu-diagnostic-tile');tile.type='button';tile.setAttribute('aria-label','Ampliar '+title);tile.title=description;
   tile.append(media,make('span','gpu-diagnostic-tile-label',title));
   tile.addEventListener('click',()=>choose(selection===id?'mosaic-'+Math.floor(next.findIndex(e=>e.id===id)/9):id));
   next.push({id,title,description,tile});
  }
  try{
   const image=make('img','gpu-diagnostic-image');image.alt='Lit · fotograma físico real';url=URL.createObjectURL(lit);image.src=url;
   if(typeof image.decode==='function'){await image.decode();if(current!==token||!valid())return false;if(image.naturalWidth!==width||image.naturalHeight!==height)throw Error('Dimensiones del render Lit no coinciden con diagnóstico');}
   makeTile('lit','Lit · render físico','Fotograma real del mismo trazado de una muestra; no es el render final.',image);
   const ids=new Set(['lit']);
   for(const view of views){
    if(!view||typeof view.id!=='string'||!view.id||ids.has(view.id)||typeof view.label!=='string'||typeof view.description!=='string'||!(view.pixels instanceof Uint8ClampedArray)||view.pixels.length!==width*height*4)throw Error('Canal de diagnóstico inválido');
    ids.add(view.id);
    const canvas=make('canvas','gpu-diagnostic-image');canvas.width=width;canvas.height=height;canvas.setAttribute('aria-label',view.label);
    const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw Error('No se puede mostrar el canal '+view.label);
    ctx.putImageData(new ImageData(view.pixels,width,height),0,0);makeTile(view.id,view.label,view.description,canvas);
   }
   if(current!==token||!valid())return false;
   entries=next;
   const opts=[];
   for(let p=0;p<pages();p++){const item=make('option','',pages()>1?'Mosaico 3×3 · '+(p+1)+'/'+pages():'Mosaico 3×3');item.value='mosaic-'+p;opts.push(item);}
   for(const e of entries){const item=make('option','',e.title);item.value=e.id;opts.push(item);}
   select.replaceChildren(...opts);select.hidden=false;
   heading.textContent=filmTitle+' · '+time.toFixed(2)+' s · ajustes '+mode+' · '+width+'×'+height+' · 1 spp';
   stats.textContent=s&&Number.isFinite(s.hitPercent)?'Impactos '+s.hitPercent+'% · profundidad '+s.depthNear+'–'+s.depthFar+' · rayos mediana/máx. '+s.raysMedian+'/'+s.raysMax+' · nodos p95 '+s.nodesP95+' · triángulos p95 '+s.trianglesP95+' · trabajo BVH p95/máx. '+s.workP95+'/'+s.workMax+' (no ms)':'';
   label.textContent='DIAGNÓSTICO FÍSICO · 1 SPP';label.hidden=false;root.hidden=false;choose('mosaic-0');return true;
  }catch(error){if(current===token)clear();throw error;}
  finally{if(current===token&&!valid())clear();}
 }
 select.addEventListener('change',()=>choose(select.value));
 clear();
 return {load,clear,choose,showStale,get ready(){return entries.length>0;},get selection(){return selection;},dispose(){clear();}};
}
