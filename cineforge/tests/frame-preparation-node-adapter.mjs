import {Worker,parentPort,workerData} from 'node:worker_threads';
if(parentPort){
 globalThis.addEventListener=(type,listener)=>{if(type==='message')parentPort.on('message',data=>listener({data}));};
 globalThis.postMessage=(data,transfer)=>parentPort.postMessage(data,transfer);
 await import(workerData.workerUrl);
}
export class NodeFrameWorker{
 constructor(url){this.worker=new Worker(new URL(import.meta.url),{workerData:{workerUrl:String(url)},type:'module',execArgv:[]});}
 addEventListener(type,fn){if(type==='message')this.worker.on(type,data=>fn({data}));else this.worker.on(type,fn);}
 postMessage(message){this.worker.postMessage(message);}
 terminate(){return this.worker.terminate();}
}
