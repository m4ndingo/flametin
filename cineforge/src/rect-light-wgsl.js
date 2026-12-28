/** Opt-in single finite rectangular source, isolated R experiment.
 * Legacy shader is NOT modified; this factory operates on the chosen exact
 * fast/compat/parent/directional variant only for an active rectangle.
 */
const rectCode=/* wgsl */`
struct RectConnection { wi:vec3f, pdf:f32, visible:bool }
fn rectNormal()->vec3f{return normalize(cross(p.rectU.xyz,p.rectV.xyz));}
fn rectPoint(u:vec2f)->vec3f {
 return p.rectCenterArea.xyz+p.rectU.xyz*((u.x-.5)*p.rectU.w)+p.rectV.xyz*((u.y-.5)*p.rectV.w);
}
fn rectPdf(q:vec3f,yLight:vec3f)->f32{
 let delta=yLight-q;let dist2=dot(delta,delta);
 if(dist2<=1e-12){return 0.0;}
 let cosine=dot(rectNormal(),-delta*inverseSqrt(dist2));
 if(cosine<=0.0){return 0.0;}
 return dist2/(p.rectCenterArea.w*cosine);
}
fn rectPowerWeight(a:f32,b:f32)->f32{
 if(a<=0.0){return 0.0;}if(b<=0.0){return 1.0;}
 let m=max(a,b);let x=a/m;let y=b/m;return x*x/(x*x+y*y);
}
fn rectConnection(q:vec3f,n:vec3f,gn:vec3f,yLight:vec3f,source:u32)->RectConnection{
 let pdf=rectPdf(q,yLight);
 if(pdf<=0.0){return RectConnection(vec3f(0),0.0,false);}
 let wi=normalize(yLight-q);
 if(dot(n,wi)<=0.0||dot(gn,wi)<=0.0){return RectConnection(wi,pdf,false);}
 // Recompute endpoint after scale-aware receiver offset. Stop just before
 // emitter, not at a fixed cm epsilon; a thin nearby occluder must still hit.
 let origin=rayOffset(q,gn);let delta=yLight-origin;let dist=length(delta);
 let endpointEps=max(.00001,max(dist,max(abs(yLight.x),max(abs(yLight.y),abs(yLight.z))))*.000002);
 if(dist<=endpointEps){return RectConnection(wi,pdf,false);}
 let blocked=intersect(origin,delta/dist,dist-endpointEps,true,source).index!=MISS;
 return RectConnection(wi,pdf,!blocked);
}
fn rectBsdfPdf(n:vec3f,v:vec3f,l:vec3f,metal:f32,a:f32,brush:BrushFrame)->f32{
 let nl=max(0.0,dot(n,l));if(nl<=0.0||dot(n,v)<=0.0){return 0.0;}
 let h=normalize(v+l);let nv=max(.0001,dot(n,v));let nh=max(0.0,dot(n,h));
 let chance=clamp(.18+.68*metal,.12,.9);
 var pdf=(1.0-chance)*nl/PI+chance*ggxD(nh,a)*smith(nv,a)/(4.0*nv);
 if(brush.enabled){pdf=(1.0-chance)*nl/PI+chance*brushD(n,h,brush)*brushSmith(n,v,brush)/(4.0*nv);}
 return pdf;
}
fn rectDirect(q:vec3f,n:vec3f,gn:vec3f,v:vec3f,base:vec3f,metal:f32,a:f32,kind:u32,source:u32,bounce:u32,s:ptr<function,u32>,brush:BrushFrame)->vec3f{
 let yLight=rectPoint(vec2f(rand(s),rand(s)));
 let connection=rectConnection(q,n,gn,yLight,source);
 if(!connection.visible){return vec3f(0);}
 let pdfB=rectBsdfPdf(n,v,connection.wi,metal,a,brush);
 // At terminal depth BSDF cannot hit a light in the next iteration:
 // NEE receives unit weight. NEE-only diagnostic is also unit weighted.
 let weight=select(1.0,rectPowerWeight(connection.pdf,pdfB),p.rectLeMode.w==1.0&&bounce<3u);
 return p.rectLeMode.xyz*brushedMaterialBrdf(n,v,connection.wi,base,metal,a,kind,brush)*max(0.0,dot(n,connection.wi))*(weight/connection.pdf);
}
`;
const swap=(s,old,next)=>{
 const at=s.indexOf(old);
 if(at<0||s.indexOf(old,at+old.length)>=0)throw Error('Study02A shader anchor absent/ambiguous: '+old.slice(0,80));
 return s.slice(0,at)+next+s.slice(at+old.length);
};
export function makeRectTraceWGSL(source,active=true){
 if(!active)return source;
 let s=swap(source,'lightHeader:vec4u, pointLights:array<PointLight,8>,','lightHeader:vec4u, pointLights:array<PointLight,8>,\n rectCenterArea:vec4f, rectU:vec4f, rectV:vec4f, rectLeMode:vec4f,');
 s=swap(s,'fn trace(o0:vec3f',rectCode+'\nfn trace(o0:vec3f');
 s=swap(s,'var o=o0; var d=d0; var radiance=vec3f(0);var throughput=vec3f(1);var source=MISS;',
 'var o=o0; var d=d0; var radiance=vec3f(0);var throughput=vec3f(1);var source=MISS;\n var rectPreviousQ=vec3f(0);var rectPreviousPdf=0.0;var rectPreviousEligible=false;');
 s=swap(s,'let metal=select(clamp(m.base.w,0.0,1.0),0.0,kind==18u||kind==39u||kind==40u);',
 `if(tr.e1.w==1.0){
    // Registered panel terminates path on both sides; no legacy emission.
    if(front){
      var weight=1.0;
      if(rectPreviousEligible && bounce>0u){
        if(p.rectLeMode.w==2.0){weight=0.0;}
        else if(p.rectLeMode.w==1.0){weight=rectPowerWeight(rectPreviousPdf,rectPdf(rectPreviousQ,q));}
      }
      // Both estimators describe the scattering vertex, not the endpoint:
      // direct (bounce zero) BSDF hits must be as unclamped as direct NEE.
      // Subsequent scattering retains the acknowledged legacy bias.
      let emissionDepth=select(bounce,max(1u,bounce)-1u,rectPreviousEligible&&bounce>0u);
      radiance+=limitIndirect(throughput*p.rectLeMode.xyz*weight+atmoAccum,emissionDepth);
    }
    break;
  }
  let metal=select(clamp(m.base.w,0.0,1.0),0.0,kind==18u||kind==39u||kind==40u);`);
 s=swap(s,'let specChance=clamp(0.18+0.68*metal,0.12,0.9);',`
  // Opaque scene scope enforced on CPU. Existing finite point contribution
  // remains unchanged. One new shadow ray per opaque bounce maximum.
  if(p.rectLeMode.w!=3.0){
   radiance+=limitIndirect(throughput*rectDirect(q,n,gn,v,base,metal,a,kind,hit.index,bounce,s,brush),bounce);
  }
  let specChance=clamp(0.18+0.68*metal,0.12,0.9);`);
 // Same conditional mixture pdf as the continuation. RR compensated
 // by original throughput/survive. No change to legacy clamp or limits.
 s=swap(s,'o=rayOffset(q,gn);d=next;source=hit.index;',
 'rectPreviousQ=q;rectPreviousPdf=pdf;rectPreviousEligible=true;\n  o=rayOffset(q,gn);d=next;source=hit.index;');
 return s;
}
