// Fixed timestep, precomputed translational spheres; no soft body, torque, or arbitrary convex contact.
// Positions are 3D, ground y=0. Deterministic seek through a baked simulation.
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);const len=a=>Math.hypot(...a);
const add=(a,b)=>a.map((v,i)=>v+b[i]);const mul=(a,s)=>a.map(v=>v*s);
const copy=a=>({position:a.position.slice(),velocity:a.velocity.slice()});
export function bakeSpheres(spec,{duration=10,hz=120,gravity=[0,-9.81,0],iterations=4}={}){
  if(!(Number.isFinite(duration)&&duration>0&&Number.isInteger(hz)&&hz>0&&Number.isInteger(iterations)&&iterations>0))throw Error('Invalid physics settings');
  const bodies=spec.map(b=>{
    if(!Number.isFinite(b.radius)||!(b.radius>0)||!(b.mass>0)||b.position?.length!==3||!b.position.every(Number.isFinite)||(b.velocity!==undefined&&(b.velocity.length!==3||!b.velocity.every(Number.isFinite)))||![b.restitution??.4,b.friction??.2].every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw Error('Invalid sphere');
    return {radius:b.radius,invMass:1/b.mass,restitution:b.restitution??.4,friction:b.friction??.2,position:[...b.position],velocity:[...(b.velocity??[0,0,0])]};
  });
  const dt=1/hz,history=[bodies.map(copy)],contacts=[];
  for(let step=1;step<=Math.ceil(duration*hz);step++){
    for(let b of bodies)if(b.invMass){b.velocity=add(b.velocity,mul(gravity,dt));b.position=add(b.position,mul(b.velocity,dt))}
    const hit=new Set();
    for(let it=0;it<iterations;it++){
      for(let i=0;i<bodies.length;i++){
        const a=bodies[i];if(!a.invMass)continue;
        if(a.position[1]<a.radius){
          a.position[1]=a.radius;
          const speed=a.velocity[1];
          if(speed<0){a.velocity[1]=-speed*a.restitution;a.velocity[0]*=1-a.friction;a.velocity[2]*=1-a.friction;if(!hit.has('g'+i)){contacts.push({time:step*dt,a:i,b:'ground',impulse:-(1+a.restitution)*speed/a.invMass});hit.add('g'+i)}}
        }
      }
      for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++){
        const a=bodies[i],b=bodies[j],d=sub(b.position,a.position),dlen=len(d),penetration=a.radius+b.radius-dlen,inv=a.invMass+b.invMass;
        if(penetration<=0||inv===0)continue;
        const n=dlen>1e-8?mul(d,1/dlen):[1,0,0];
        a.position=sub(a.position,mul(n,penetration*a.invMass/inv));b.position=add(b.position,mul(n,penetration*b.invMass/inv));
        const approach=dot(sub(b.velocity,a.velocity),n);
        if(approach<0){
          const impulse=-(1+Math.min(a.restitution,b.restitution))*approach/inv;
          a.velocity=sub(a.velocity,mul(n,impulse*a.invMass));b.velocity=add(b.velocity,mul(n,impulse*b.invMass));
          if(!hit.has(i+':'+j)){contacts.push({time:step*dt,a:i,b:j,impulse});hit.add(i+':'+j)}
        }
      }
    }
    history.push(bodies.map(copy));
  }
  return {contacts,hz,duration,sample(t){
    const f=Math.max(0,Math.min(duration,t))*hz,i=Math.min(history.length-1,Math.floor(f)),next=history[Math.min(history.length-1,i+1)],u=f-i;
    return history[i].map((a,j)=>({position:a.position.map((v,k)=>v+(next[j].position[k]-v)*u),velocity:a.velocity.map((v,k)=>v+(next[j].velocity[k]-v)*u)}));
  }};
}
