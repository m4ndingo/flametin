import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {WebMMuxer, StoreZip, crc32, exportGpuClip} from '../src/gpu-export.js';

// Parse the Store-only ZIP independently to verify integrity, entry names, and
// the central directory offset. No platform unzip command required.
async function unzipStore(blob){
 const buf=Buffer.from(await blob.arrayBuffer()), entries=new Map();
 let i=0;
 while(buf.readUInt32LE(i)===0x04034b50){
  assert.equal(buf.readUInt16LE(i+8),0);
  const crc=buf.readUInt32LE(i+14),size=buf.readUInt32LE(i+18),nl=buf.readUInt16LE(i+26),xl=buf.readUInt16LE(i+28);
  const name=buf.subarray(i+30,i+30+nl).toString('utf8'),data=buf.subarray(i+30+nl+xl,i+30+nl+xl+size);
  assert.equal(crc32(data),crc);entries.set(name,data);i+=30+nl+xl+size;
 }
 assert.equal(buf.readUInt32LE(i),0x02014b50);
 const end=buf.length-22;
 assert.equal(buf.readUInt32LE(end),0x06054b50);
 assert.equal(buf.readUInt16LE(end+10),entries.size);
 assert.equal(buf.readUInt32LE(end+16),i);
 return entries;
}
test('CRC32 known vector and lossless UTF-8 ZIP entries',async()=>{
 assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);
 const zip=new StoreZip();await zip.add('frames/test.txt',new Blob(['abc']));await zip.add('manifestación.json','{"frameCount":1}');
 const entries=await unzipStore(zip.finish());
 assert.equal(entries.get('frames/test.txt').toString(),'abc');
 assert.deepEqual(JSON.parse(entries.get('manifestación.json')),{frameCount:1});
});
test('WebM rejects invalid first frame/order/size',()=>{
 const mux=()=>new WebMMuxer({width:128,height:72,fps:24,duration:1,codec:'vp8',limit:64});
 const a=mux();assert.throws(()=>a.addChunk(new Uint8Array(1),0,false),/first/);
 const b=mux();b.addChunk(new Uint8Array(1),50000,true);
 assert.throws(()=>b.addChunk(new Uint8Array(1),0,false),/reordered/);
 const c=mux();assert.throws(()=>c.addChunk(new Uint8Array(128),0,true),/Límite/);
});
function mock(){
 const calls=[];
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=','base64');
 const capture={convertToBlob:async()=>new Blob([png],{type:'image/png'})};
 return {calls,renderer:{canvas:{},setFrame:async(f,o)=>calls.push(['pose',f.t,o.width,o.height]),sample:async(n)=>calls.push(['samples',n]),captureCanvas:async()=>{calls.push(['capture']);return capture;}},film:{title:'Synthetic pose sequence',id:'test',duration:2,fps:4,frame:t=>({t})}};
}
test('export samples exact deterministic poses, batches, retained readback and manifest',async()=>{
 const {calls,renderer,film}=mock(),progress=[];
 const result=await exportGpuClip({renderer,film,start:.25,duration:1,fps:4,width:2,height:2,samples:10,forceFrames:true,onProgress:v=>progress.push(v)});
 assert.equal(result.format,'png-zip');assert.equal(result.frameCount,4);assert.equal(result.duration,1);assert.equal(result.fps,4);
 assert.deepEqual(calls.filter(x=>x[0]==='pose').map(x=>x[1]),[.25,.5,.75,1]);
 assert.deepEqual(calls.filter(x=>x[0]==='samples').map(x=>x[1]),[8,2,8,2,8,2,8,2]);
 assert.equal(calls.filter(x=>x[0]==='capture').length,4);
 assert.equal(progress[0].phase,'setup');assert.equal(progress.at(-1).phase,'done');assert.equal(progress.at(-1).fraction,1);
 const entries=await unzipStore(result.blob);
 assert.equal(entries.size,5);const manifest=JSON.parse(entries.get('manifest.json'));
 assert.deepEqual([manifest.frameCount,manifest.start,manifest.duration,manifest.fps,manifest.samples,manifest.silent],[4,.25,1,4,10,true]);
 for(let i=0;i<4;i++)assert(entries.has('frames/frame_'+String(i).padStart(6,'0')+'.png'));
});
test('export rejects unaligned duration and stops promptly on cancellation',async()=>{
 const {calls,renderer,film}=mock();
 await assert.rejects(exportGpuClip({renderer,film,duration:.72,forceFrames:true,width:2,height:2}),/alineada/);
 assert.equal(calls.length,0);
 const controller=new AbortController();
 await assert.rejects(exportGpuClip({renderer,film,duration:1,samples:2,width:2,height:2,forceFrames:true,signal:controller.signal,onProgress:v=>{if(v.frame===1)controller.abort()}}),{name:'AbortError'});
 assert.equal(calls.filter(x=>x[0]==='pose').length,1);
});
const ffmpeg=spawnSync('ffmpeg',['-version'],{stdio:'ignore'}).status===0, ffprobe=spawnSync('ffprobe',['-version'],{stdio:'ignore'}).status===0;
for(const [codec,encoder,fps] of [['vp8','libvpx',24],['vp9','libvpx-vp9',25]]){
 test('optional FFmpeg integration: '+codec+' WebM fully decodes with exact duration and frame count',{skip:!ffmpeg||!ffprobe},async t=>{
  const list=spawnSync('ffmpeg',['-hide_banner','-encoders'],{encoding:'utf8'}).stdout??'';
  if(!list.includes(encoder)){t.skip('Encoder unavailable: '+encoder);return;}
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cineforge-mux-'));
  const input=path.join(dir,'source.ivf'),output=path.join(dir,'result.webm');
  try{
   const encode=spawnSync('ffmpeg',['-v','error','-y','-f','lavfi','-i','testsrc2=size=128x72:rate='+fps,'-t','2','-c:v',encoder,'-deadline','realtime','-g',String(fps),'-f','ivf',input],{encoding:'utf8'});
   assert.equal(encode.status,0,encode.stderr);
   const ivf=await fs.readFile(input);assert.equal(ivf.subarray(0,4).toString(),'DKIF');
   const rate=ivf.readUInt32LE(16),scale=ivf.readUInt32LE(20),mux=new WebMMuxer({width:128,height:72,fps,duration:2,codec});
   let i=32,k=0;while(i<ivf.length){const size=ivf.readUInt32LE(i),stamp=Number(ivf.readBigUInt64LE(i+4)),bytes=ivf.subarray(i+12,i+12+size);assert.equal(bytes.length,size);mux.addChunk(new Uint8Array(bytes),Math.round(stamp*scale*1e6/rate),codec==='vp8'?(bytes[0]&1)===0:k%fps===0);i+=size+12;k++;}
   assert.equal(k,2*fps);const b=mux.finish();await fs.writeFile(output,new Uint8Array(await b.arrayBuffer()));
   const inspect=spawnSync('ffprobe',['-v','error','-select_streams','v:0','-count_frames','-show_entries','stream=codec_name,width,height,avg_frame_rate,nb_read_frames:format=duration','-of','json',output],{encoding:'utf8'});
   assert.equal(inspect.status,0,inspect.stderr);const p=JSON.parse(inspect.stdout),v=p.streams[0];
   assert.deepEqual([v.codec_name,v.width,v.height,v.avg_frame_rate,Number(v.nb_read_frames),Number(p.format.duration)],[codec,128,72,fps+'/1',2*fps,2]);
   const decoded=spawnSync('ffmpeg',['-v','error','-i',output,'-f','null','-'],{encoding:'utf8'});assert.equal(decoded.status,0,decoded.stderr);assert.equal(decoded.stderr,'');
  }finally{await fs.rm(dir,{recursive:true,force:true});}
 });
}

// Real geometry + plan with a mock renderer: ensures the export integration
// scans all requested times exactly once and only updates changing geometry.
const tri={positions:Float32Array.from([0,0,0,1,0,0,0,1,0]),normals:Float32Array.from([0,0,1,0,0,1,0,0,1]),indices:Uint32Array.from([0,1,2])};
function planFixture({unstable=false}={}){
 const {calls,renderer}=mock();
 const staticObject={mesh:tri,material:{color:[.4,.5,.6]},position:[0,0,0]};
 const dynamicObject=t=>({mesh:tri,material:{color:[.8,.4,.2]},position:[t,0,0]});
 const film={id:'planned',title:'Planned clip',duration:2,fps:4,frame:t=>({t,objects:unstable&&t>=.5?[staticObject]:[staticObject,dynamicObject(t)]})};
 renderer.info={};
 renderer.setAnimationFrame=async(plan,index,opts)=>{
  const update=plan.update(index);renderer.info.animationOptimized=update.optimized;
  calls.push(['plan',plan,index,update.frame.t,opts.width,opts.height,update.writes?.length??0]);
 };
 return {calls,renderer,film};
}
test('optimized export reuses one static plan across exact frame indices and times',async()=>{
 const {calls,renderer,film}=planFixture(),progress=[];
 const result=await exportGpuClip({renderer,film,start:.25,duration:1,width:2,height:2,samples:2,forceFrames:true,onProgress:v=>progress.push(v)});
 const plans=calls.filter(x=>x[0]==='plan');
 assert.equal(plans.length,4);assert(plans.every(x=>x[1]===plans[0][1]&&x[1].optimized&&x[6]>0));
 assert.deepEqual(plans.map(x=>[x[2],x[3]]),[[0,.25],[1,.5],[2,.75],[3,1]]);
 assert.equal(calls.filter(x=>x[0]==='pose').length,0);
 assert.equal(result.animationMode,'optimized');assert.equal(result.optimizedFrames,4);assert.equal(result.fullFrames,0);
 assert.equal(progress.at(-1).optimizedFrames,4);
 const manifest=JSON.parse((await unzipStore(result.blob)).get('manifest.json'));
 assert.equal(manifest.animationMode,'optimized');
});
test('unoptimizable timeline exports exact original poses through full renderer',async()=>{
 const {calls,renderer,film}=planFixture({unstable:true});
 const result=await exportGpuClip({renderer,film,duration:1,width:2,height:2,samples:1,forceFrames:true});
 assert.equal(result.animationMode,'full');assert.equal(result.fullFrames,4);assert.match(result.animationReason,/slot count/i);
 assert.equal(calls.filter(x=>x[0]==='plan').length,0);
 assert.deepEqual(calls.filter(x=>x[0]==='pose').map(x=>x[1]),[0,.25,.5,.75]);
});
test('update failure retries the same pose before sampling, then stays on full fallback',async()=>{
 const {calls,renderer,film}=planFixture(), original=renderer.setAnimationFrame;
 renderer.setAnimationFrame=async(plan,i,opts)=>{if(i===1)throw Error('test buffer invalidation');return original(plan,i,opts);};
 const result=await exportGpuClip({renderer,film,duration:1,width:2,height:2,samples:1,forceFrames:true});
 assert.equal(result.animationMode,'mixed');assert.equal(result.optimizedFrames,1);assert.equal(result.fullFrames,3);assert.match(result.animationReason,/test buffer invalidation/);
 assert.deepEqual(calls.filter(x=>x[0]==='plan').map(x=>x[3]),[0]);assert.deepEqual(calls.filter(x=>x[0]==='pose').map(x=>x[1]),[.25,.5,.75]);
 assert.equal(calls.filter(x=>x[0]==='samples').length,4);
});
test('renderer-provided exact fallback frame is not redundantly rebuilt',async()=>{
 const {calls,renderer,film}=planFixture(),original=renderer.setAnimationFrame;
 renderer.setAnimationFrame=async(plan,i,opts)=>{await original(plan,i,opts);if(i===1)renderer.info.animationOptimized=false;};
 const result=await exportGpuClip({renderer,film,duration:1,width:2,height:2,samples:1,forceFrames:true});
 assert.equal(result.animationMode,'mixed');assert.equal(result.optimizedFrames,1);assert.equal(result.fullFrames,3);
 assert.deepEqual(calls.filter(x=>x[0]==='plan').map(x=>x[3]),[0,.25]);assert.deepEqual(calls.filter(x=>x[0]==='pose').map(x=>x[1]),[.5,.75]);
 assert.equal(calls.filter(x=>x[0]==='samples').length,4);
});
test('optimized export cancellation is honored after first completed frame',async()=>{
 const {calls,renderer,film}=planFixture(),controller=new AbortController();
 await assert.rejects(exportGpuClip({renderer,film,duration:1,width:2,height:2,forceFrames:true,signal:controller.signal,onProgress:v=>{if(v.frame===1)controller.abort()}}),{name:'AbortError'});
 assert.equal(calls.filter(x=>x[0]==='plan').length,1);assert.equal(calls.filter(x=>x[0]==='pose').length,0);
});

 test('export rejects unverified geometry instead of encoding a background-only frame',async()=>{
 const {calls,renderer,film}=mock();renderer.verifyFrame=async()=>({status:'empty-geometry',reason:'CPU espera geometría, GPU sin impactos'});
 await assert.rejects(exportGpuClip({renderer,film,duration:1,width:2,height:2,samples:1,forceFrames:true}),/Fotograma 1 no verificado/);
 assert.equal(calls.filter(x=>x[0]==='capture').length,0);
 renderer.verifyFrame=async()=>({status:'sky-only'});
 const result=await exportGpuClip({renderer,film,duration:1,width:2,height:2,samples:1,forceFrames:true});assert.equal(result.frameCount,4);
 });
