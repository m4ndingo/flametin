/** ALTA regression: reject the roof-like blades from the v0.3 cliff profile.
 * These are geometry checks, not a visual/render quality score.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {films} from '../examples/films.js';
import {mat4TRS,vec3Cross,vec3Sub,vec3Dot,vec3Length} from '../src/math.js';

const frame=films.find(f=>f.id==='alta').frame(2.8);
const grouped=[...new Set(frame.objects
  .filter(o=>o.material.kind==='weathered-rock')
  .map(o=>o.mesh))];

test('ALTA layered mesa geometry does not recreate downward-facing blades',()=>{
  // The four sculpted mesae each have 28,800 triangles. Ground is a larger
  // heightfield, and scattered rocks are much smaller closed meshes.
  const mesae=grouped.filter(m=>m.indices.length/3>=10000&&m.indices.length/3<=50000);
  assert.equal(mesae.length,4,'all four featured mesa meshes must be checked');
  for(const [id,m] of mesae.entries()){
    let degenerate=0,down=0,mismatched=0;
    const count=m.indices.length/3;
    for(let i=0;i<m.indices.length;i+=3){
      const a=m.positions.subarray(m.indices[i]*3,m.indices[i]*3+3);
      const b=m.positions.subarray(m.indices[i+1]*3,m.indices[i+1]*3+3);
      const c=m.positions.subarray(m.indices[i+2]*3,m.indices[i+2]*3+3);
      const face=vec3Cross(vec3Sub(b,a),vec3Sub(c,a)),size=vec3Length(face);
      if(size<1e-8){degenerate++;continue;}
      // Negative Y component lower than -.6 means a strongly downward face,
      // which previously formed metre-scale overhanging geological sheets.
      if(face[1]/size<-.6)down++;
      const n=m.normals.subarray(m.indices[i]*3,m.indices[i]*3+3);
      if(vec3Dot(face,n)/size<-.1)mismatched++;
    }
    assert.equal(degenerate,0,'mesa '+id+' contains degenerate faces');
    assert.equal(down,0,'mesa '+id+' contains steep downward blade surfaces');
    assert(mismatched/count<.005,'mesa '+id+' has >0.5% opposite face/vertex normals');
  }
});

test('ALTA scattered rock surfaces intersect the actual triangulated ground',()=>{
  const ground=frame.objects.find(o=>o.material.kind==='sand'&&o.mesh.indices.length/3>50000);
  assert(ground,'ALTA ground mesh not found');
  const p=ground.mesh.positions;
  // plane() lays vertices out row-major, increasing X, decreasing Z. The
  // original vertex array is shared by the sand and elevated face sets.
  let columns=1;while(columns<p.length/3&&p[columns*3+2]===p[2])columns++;
  const rows=p.length/3/columns;
  assert(Number.isInteger(rows)&&rows>2&&columns>2);
  const x0=p[0],z0=p[2],dx=p[3]-x0,dz=z0-p[columns*3+2];
  // Use total span rather than the rounded Float32 first-step measurement.
  const width=p[(columns-1)*3]-x0,depth=z0-p[(rows-1)*columns*3+2];
  assert(dx>0&&dz>0&&width>0&&depth>0);
  function height(x,z){
    const u=(x-ground.position[0]-x0)/width*(columns-1);
    const v=(z0-(z-ground.position[2]))/depth*(rows-1);
    assert(u>=0&&u<=columns-1&&v>=0&&v<=rows-1,'scattered rock outside terrain');
    const i=Math.min(columns-2,Math.floor(u)),j=Math.min(rows-2,Math.floor(v));
    const s=u-i,t=v-j;
    const y0=p[3*(j*columns+i)+1],y1=p[3*(j*columns+i+1)+1];
    const y2=p[3*((j+1)*columns+i)+1],y3=p[3*((j+1)*columns+i+1)+1];
    return ground.position[1]+(s>=t?y0*(1-s)+y1*(s-t)+y3*t:y0*(1-t)+y2*(t-s)+y3*s);
  }
  // Procedural rock helper detail=3: 432 triangles, not architecture.
  const rocks=frame.objects.filter(o=>o.mesh.indices.length===1296&&
    ['weathered-rock','stone'].includes(o.material.kind));
  assert(rocks.length>=200,'expected scattered boulders and gravel');
  for(const [id,o] of rocks.entries()){
    const M=mat4TRS(o.position,o.rotation,o.scale),p=o.mesh.positions;
    let low=Infinity,high=-Infinity;
    for(let i=0;i<p.length;i+=3){
      const a=p[i],b=p[i+1],c=p[i+2];
      const x=M[0]*a+M[4]*b+M[8]*c+M[12];
      const y=M[1]*a+M[5]*b+M[9]*c+M[13];
      const z=M[2]*a+M[6]*b+M[10]*c+M[14];
      const gap=y-height(x,z);
      low=Math.min(low,gap);high=Math.max(high,gap);
    }
    assert(low<=1e-5,'rock '+id+' floats above the triangulated terrain');
    assert(high>=-1e-5,'rock '+id+' is completely buried');
  }
});
