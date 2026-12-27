import {Worker,parentPort,workerData} from 'node:worker_threads';
const bufferBytes=root=>{
 const seen=new WeakSet(),buffers=new Set();function visit(x){if(!x||typeof x!=='object'||seen.has(x))return;seen.add(x);if(ArrayBuffer.isView(x)){buffers.add(x.buffer);return;}if(x instanceof ArrayBuffer){buffers.add(x);return;}for(const v of Object.values(x))visit(v);}
 visit(root);return [...buffers].reduce((n,b)=>n+b.byteLength,0);
};
if(parentPort){
 globalThis.addEventListener=(type,listener)=>{if(type==='message')parentPort.on('message',data=>listener({data}));};
 globalThis.postMessage=(data,transfer=[])=>{
  const before=transfer.map(b=>b.byteLength),payloadBytes=bufferBytes(data),keys=Object.keys(data?.value??{});
  parentPort.postMessage(data,transfer);
  parentPort.postMessage({type:'observed-transfer',id:data.id,before,after:transfer.map(b=>b.byteLength),payloadBytes,keys});
 };
 await import(workerData.workerUrl);
}
export const actual=[];
export class ObservedNodeFrameWorker{
 constructor(url){this.worker=new Worker(new URL(import.meta.url),{workerData:{workerUrl:String(url)},type:'module',execArgv:[]});this.dispatched=[];this.replied=[];this.terminated=false;this.exit=new Promise(resolve=>this.worker.once('exit',resolve));this.worker.on('message',d=>{if(d?.type==='observed-transfer')this.replied.push(d);});actual.push(this);}
 addEventListener(type,fn){if(type==='message')this.worker.on(type,d=>{if(d?.type!=='observed-transfer')fn({data:d});});else this.worker.on(type,fn);}
 postMessage(message){this.dispatched.push({kind:message.kind,id:message.id,inputTypedBytes:bufferBytes(message),jsonUtf8Bytes:Buffer.byteLength(JSON.stringify(message)),keys:Object.keys(message)});this.worker.postMessage(message);}
 terminate(){this.terminated=true;return this.worker.terminate();}
}
