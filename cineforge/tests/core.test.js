import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/geometry.js';
import {Film,material,seeded,keyframes} from '../src/engine.js';
import {bakeSpheres} from '../src/physics.js';
import {films} from '../examples/films.js';
const validMesh=m=>{
  assert.ok(m.positions instanceof Float32Array && m.normals instanceof Float32Array && m.indices instanceof Uint32Array);
  assert.equal(m.positions.length,m.normals.length);
  assert.ok(m.positions.every(Number.isFinite)&&m.normals.every(Number.isFinite)&&m.indices.every(i=>i<m.positions.length/3));
};
for(const name of ['box','sphere','cylinder','torus','plane'])test(name+' produces valid mesh',()=>validMesh(g[name]()));
test('parametric mesh works',()=>validMesh(g.parametric((u,v)=>[u,Math.sin(u*6)*.1,v],10,10)));
test('seed deterministic',()=>{let a=seeded(7),b=seeded(7);assert.deepEqual(Array.from({length:10},a),Array.from({length:10},b))});
test('keyframe smooth and exact boundaries',()=>{const f=keyframes([[0,[0,0]],[1,[2,4]],[2,[4,8]]]);assert.deepEqual(f(1),[2,4]);assert.deepEqual(f(.5),[1,2]);assert.deepEqual(f(3),[4,8])});
test('Film timeline rejects gaps; exact duration & independent seek',()=>{
  let f=new Film({id:'new',duration:2,fps:24});
  f.world.add(g.box(),material('#808080')).animate(t=>({position:[t,0,0]}));
  f.shot(0,1,{eye:[1,1,1],target:[0,0,0],fov:45});
  assert.throws(()=>f.descriptor());
  f.shot(1,2,{eye:[2,1,1],target:[0,0,0],fov:40});
  const d=f.descriptor(),q=d.frame(1.7);d.frame(.1);assert.deepEqual(d.frame(1.7),q);assert.equal(d.frame(2).time,2);
});
test('physics drop has ground impact & rebound, deterministic seek',()=>{
  let baked=bakeSpheres([{radius:.5,mass:1,position:[0,3,0],restitution:.7}],{duration:2});
  assert.ok(baked.contacts.some(c=>c.b==='ground'&&c.impulse>0));
  for(let t=0;t<=2;t+=.01)assert.ok(baked.sample(t)[0].position[1]>=.5-1e-8);
  assert.deepEqual(baked.sample(.25),baked.sample(.25));
});
test('two-sphere contact transfers momentum',()=>{
  const b=bakeSpheres([{radius:.5,mass:1,position:[-2,2,0],velocity:[3,0,0],restitution:1},{radius:.5,mass:1,position:[0,2,0],restitution:1}],{duration:1,gravity:[0,0,0]});
  assert.ok(b.contacts.some(c=>c.b===1&&c.impulse>0));assert.ok(b.sample(.9)[1].velocity[0]>2.5);
});
for(const f of films)test(f.id+' frame contract across timeline',()=>{
  assert.equal(Math.round(f.duration*f.fps),f.duration*f.fps);
  for(const t of [0,f.duration/3,f.duration/2,f.duration-.001]){
    const frame=f.frame(t);assert.ok(frame.objects.length>0);assert.ok(frame.camera.eye.every(Number.isFinite));
    for(const o of frame.objects){validMesh(o.mesh);assert.ok(o.position.every(Number.isFinite));assert.ok(o.rotation.every(Number.isFinite));assert.ok(o.scale.every(Number.isFinite))}
  }
});
