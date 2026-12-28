/** Regression witnesses: malformed authored descriptors cannot spoof typed
 * lengths/types or invoke accessors before the transport rejects them. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFrameTransportSender,createFrameTransportReceiver} from '../src/frame-preparation-transport.js';
function mesh(positions=new Float32Array([0,1,2])){return {positions,normals:new Float32Array([1,0,0]),indices:new Uint32Array([0,1,2])};}
function raw(positions){return {objects:[{id:'m',mesh:mesh(positions)}]};}
const reject=/Transporte de fotograma/;
const witnesses=[
 ['own length value',()=>{let x=new Float32Array([1,2,3]);Object.defineProperty(x,'length',{value:4});return {frame:raw(x),calls:()=>0};}],
 ['own length accessor',()=>{let x=new Float32Array([1,2,3]),calls=0;Object.defineProperty(x,'length',{get(){calls++;return 4;}});return {frame:raw(x),calls:()=>calls};}],
 ['own buffer accessor',()=>{let x=new Float32Array([1,2,3]),calls=0;Object.defineProperty(x,'buffer',{get(){calls++;return new ArrayBuffer(16);}});return {frame:raw(x),calls:()=>calls};}],
 ['own resizable accessor',()=>{let b=new ArrayBuffer(12),calls=0;Object.defineProperty(b,'resizable',{get(){calls++;return false;}});return {frame:raw(new Float32Array(b)),calls:()=>calls};}],
 ['spoofed actual typed kind',()=>{let x=new Uint32Array([1,2,3]);Object.setPrototypeOf(x,Float32Array.prototype);return {frame:raw(x),calls:()=>0};}],
 ['objects accessor',()=>{let calls=0,f={};Object.defineProperty(f,'objects',{enumerable:true,get(){calls++;return raw().objects;}});return {frame:f,calls:()=>calls};}],
 ['objects iterator accessor',()=>{let calls=0,f=raw();Object.defineProperty(f.objects,Symbol.iterator,{get(){calls++;return Array.prototype[Symbol.iterator];}});return {frame:f,calls:()=>calls};}],
 ['objects numeric accessor',()=>{let calls=0,f=raw(),o=f.objects[0];Object.defineProperty(f.objects,'0',{enumerable:true,get(){calls++;return o;}});return {frame:f,calls:()=>calls};}],
 ['extra nonenumerable',()=>{let x=new Float32Array([1,2,3]);Object.defineProperty(x,'extra',{value:7});return {frame:raw(x),calls:()=>0};}],
 ['extra symbol',()=>{let x=new Float32Array([1,2,3]);x[Symbol('meta')]=7;return {frame:raw(x),calls:()=>0};}],
 ['DataView',()=>({frame:raw(new DataView(new ArrayBuffer(12))),calls:()=>0})]
];
for(const [name,make] of witnesses)test(name,()=>{
 const {frame,calls}=make();
 let accepted=false,err=null;
 try{createFrameTransportSender().pack(frame);accepted=true;}catch(e){err=e;}
 assert.equal(accepted,false,name+' must be refused');assert.match(err.message,reject);assert.equal(calls(),0);
});
test('all supported actual typed kinds and alias offsets preserve intrinsic type and full buffer bytes',()=>{
 for(const T of [Float32Array,Float64Array,Uint32Array,Uint16Array,Uint8Array,Int32Array,Int16Array,Int8Array,Uint8ClampedArray]){
  const buffer=new ArrayBuffer(T.BYTES_PER_ELEMENT*8);
  new Uint8Array(buffer).set(Array.from({length:buffer.byteLength},(_,i)=>(i*31+17)&255));
  const a=new T(buffer,T.BYTES_PER_ELEMENT,4),b=new T(buffer,T.BYTES_PER_ELEMENT*2,3);
  const f={objects:[{id:'m',mesh:{positions:a,normals:b,indices:new Uint32Array([0,1,2])}}],also:a};
  for(const guardWorkerViews of [false,true]){
   const sender=createFrameTransportSender({guardWorkerViews}),receiver=createFrameTransportReceiver();
   const p=sender.pack(f),x=receiver.unpack(structuredClone(p.wire,{transfer:p.transfer})),m=x.objects[0].mesh;
   assert.equal(m.positions.constructor,T);assert.equal(m.normals.constructor,T);
   assert.equal(x.also,m.positions);assert.equal(m.positions.buffer,m.normals.buffer);
   assert.equal(m.positions.byteOffset,a.byteOffset);assert.equal(m.normals.byteOffset,b.byteOffset);
   assert.deepEqual(new Uint8Array(m.positions.buffer),new Uint8Array(buffer));
   assert.equal(buffer.byteLength,T.BYTES_PER_ELEMENT*8);
  }
 }
});
test('guarded static cache identity, mutable signed zero and unchanged prior frame',()=>{
 const f=raw(),sender=createFrameTransportSender({guardWorkerViews:true}),receiver=createFrameTransportReceiver();
 function recv(){const p=sender.pack(f);return [receiver.unpack(structuredClone(p.wire,{transfer:p.transfer})),p.metrics];}
 const [a,ma]=recv(),[b,mb]=recv();
 assert.equal(ma.bytes,36);assert.equal(mb.bytes,0);assert.equal(mb.reusedMeshes,1);assert.equal(a.objects[0].mesh,b.objects[0].mesh);
 f.objects[0].mesh.positions[0]=-0;
 const [c,mc]=recv();assert.equal(mc.reusedMeshes,0);assert.notEqual(c.objects[0].mesh,a.objects[0].mesh);assert(Object.is(c.objects[0].mesh.positions[0],-0));assert(Object.is(a.objects[0].mesh.positions[0],0));
});
