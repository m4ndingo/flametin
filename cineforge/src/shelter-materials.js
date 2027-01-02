// Adapted from The Living Shelters, Generators/ (MIT).
// Copyright (c) 2026 The Living Shelters contributors.
// Full notice in ../licenses/the-living-shelters-MIT.txt
// Shared IDs avoid translating between the two renderers. No new ABI fields.
export const shelterKinds=Object.freeze({
  'mineral-translucent':51, 'aged-ceramic':52, 'porous-limestone':53,
  'crystal-membrane':54, 'moss-cushion':55
});
export const shelterKind=k=>Object.hasOwn(shelterKinds,k)?shelterKinds[k]:0;
// The new shader family is explicit by kind. The legacy materialName alias is
// deliberately not admitted: R understands legacy aliases, P does not. Reject
// a new shelter alias (including conflicts) rather than silently diverge.
export function assertShelterMaterialAlias(material){
  if(shelterKind(material?.materialName)&&material.kind!==material.materialName)
    throw Error('Shelter materials require explicit matching material.kind; unsupported materialName alias');
  return material;
}
export function shelterFrame(f){
  let active=false;
  for(const o of f?.objects??[]){
    if(!o||o.visible===false)continue;
    assertShelterMaterialAlias(o.material);
    active=Boolean(shelterKind(o.material?.kind))||active;
  }
  return active;
}
export function shelterScene(scene){
  const stride=scene.materialFloatStride??8;
  for(let i=7;i<scene.materials.length;i+=stride){
    const kind=Math.floor(scene.materials[i]);
    if(kind>=51&&kind<=55)return true;
  }
  return false;
}

// Live P/R are intentionally scoped to the #19/#20 dry baseline. Packing
// itself still represents legacy opacity/ABI8 for diagnostics; reject the
// unsupported combinations at each actual shader entry, never downgrade it.
const waterKinds=new Set(['water','water-surface-parity','water-clear-pool','water-clear-droplet','planetary-surface','orbital-clouds','atmosphere-shell',13,39,40,41,42,43]);
const active=value=>value!==undefined&&value!==null&&value!==false&&value!==0&&value?.enabled!==false;
const unsupported=detail=>{throw Error('Shelter materials require ordinary dry opaque P/R: '+detail);};
export function assertShelterLiveFrame(frame,{inspection=false,vertexColor=false,diagnostics=false,previewOptics=false,guided=false}={}){
  if(!shelterFrame(frame))return false;
  const env=frame.environment??{},cam=frame.camera??{},lights=frame.lights??[];
  if(inspection||vertexColor||diagnostics||previewOptics||guided||cam.guidedEntrancePort||cam.guidedEntrancePortCertificate||(cam.medium&&cam.medium!=='air')||frame.areaLights?.length)unsupported('experimental inspection/transport/area-light routes');
  if(active(env.atmosphere)||active(env.volumetricFog)||active(env.vacuum)||active(env.volumetricClouds)||(env.caustics?.enabled!==false&&(env.caustics?.intensity??0)>0)||(env.bloom?.kernel==='gaussian'&&(env.bloom?.intensity??1)>0)||lights.length>8||lights.some(l=>l&&((l.kind!==undefined&&l.kind!=='point')||['direction','cone','innerAngle','outerAngle','spot'].some(k=>k in l))))unsupported('extended lighting, volumetrics, caustics or Gaussian routes');
  for(const o of frame.objects??[]){
    if(!o?.mesh||o.visible===false)continue;
    const m=o.material??{},kind=m.kind??m.materialName;
    if(waterKinds.has(kind)||m.planarReflection||(m.opacity??1)!==1||(m.clearcoat??0)!==0||(m.energySubstrate!==undefined&&m.energySubstrate!=='legacy')||(m.transmission??0)!==0||(m.subsurface??0)!==0)unsupported('water/optics, alpha or experimental material layers');
    if(shelterKind(kind)&&((m.metallic??0)!==0||(m.emissive??0)!==0||m.shelterCoordinateSpace!==undefined||(m.coordinateSpace!==undefined&&m.coordinateSpace!=='world')))unsupported('new fields are non-emissive, dielectric and world-anchored');
  }
  return true;
}
export function assertShelterLiveScene(scene){
  if(!shelterScene(scene))return false;
  if((scene.materialFloatStride??8)!==8||scene.rectLight||scene.vertexColorMultiplier||scene.materialCoordinateFrames||scene.shelterLocalFrames)unsupported('packed ordinary ABI8 only');
  const data=scene.materials;
  for(let i=0;i<data.length;i+=8){
    const k=Math.floor(data[i+7]);
    if(data[i+7]!==k||[13,39,40,41,42,43].includes(k))unsupported('packed water/optics or alpha');
    if(k>=51&&k<=55&&(data[i+3]!==0||data[i+5]!==0))unsupported('packed shelter material must be dielectric and non-emissive');
  }
  return true;
}

// Fail closed on upstream shader changes. Only the opt-in variants are modified.
function replace(src,from,to,count=1){
  const parts=src.split(from);
  if(parts.length!==count+1)throw Error('Shelter shader anchor changed: '+from);
  return parts.join(to);
}

// One field for P and R. Only local declarations and vector constructors
// differ. q is world space. Keep the high bands below the pixel footprint.
// The existing integer hash, analytic gradients and grazing normal guard
// are shared with weathered-cut-stone.
function field(wgsl){
  const body=`
  vec4 broad=cutStoneNoise(q*3.7,921u);
  vec4 mid=cutStoneNoise(q*12.0+vec3(0.35)*broad.x,253u);
  vec4 fine=cutStoneNoise(mineralRotate(q)*42.0,1709u);
  vec3 micro=mineralUnrotate(fine.yzw);
  float mb=cutStoneBand(12.0,fp);
  float fb=cutStoneBand(42.0,fp);
  float cloud=(broad.x-0.5)*cutStoneBand(3.7,fp);
  float fleck=(fine.x-0.5)*fb;
  float patchiness=(mid.x-0.5)*mb;
  vec3 slope=mid.yzw*mb*0.045+micro*fb*0.035;
  vec3 tint=pigment;
  float dr=0.0;
  if(k==51){
    // Calcite growth bands and an angular nacre tint, not spectral film.
    float phase=dot(q,vec3(6.0,27.0,-5.0))+8.0*cloud+2.6*patchiness;
    float bed=sin(phase)*cutStoneBand(9.0,fp);
    float facing=clamp(dot(n,v),0.0,1.0);
    vec3 film=vec3(0.90)+0.23*cos(vec3(0.3,2.4,4.6)+vec3(6.8*facing+3.4*cloud+bed));
    tint=pigment*film*(0.90+0.19*bed+0.38*fleck);
    dr=0.11*patchiness+0.06*fleck;
    slope+=vec3(0.008,0.036,-0.007)*cos(phase)*cutStoneBand(9.0,fp);
  }else if(k==52){
    // Earthenware stain, exposed body, pale grains and dull pitting.
    float stain=1.0-smoothstep(-0.31,-0.08,cloud+0.46*patchiness);
    float pit=1.0-smoothstep(-0.37,-0.19,fleck);
    float speck=smoothstep(0.22,0.40,fleck);
    tint=mix(pigment*(1.0+0.64*patchiness),vec3(0.038,0.041,0.013),stain*0.82);
    tint=mix(tint,vec3(0.69,0.48,0.24),speck*0.65)*(1.0-0.76*pit);
    dr=0.28*pit+0.19*stain+0.08*speck;
    slope+=micro*fb*(0.18*pit+0.07*speck);
  }else if(k==53){
    float strata=sin(q.y*32.0+5.0*cloud+1.6*patchiness)*cutStoneBand(10.0,fp);
    float pore=1.0-smoothstep(-0.36,-0.12,fleck+0.34*patchiness);
    float salt=smoothstep(0.15,0.39,fleck);
    tint=pigment*(0.89+0.14*strata+0.41*cloud+0.18*patchiness);
    tint=mix(tint,vec3(0.96,0.92,0.78),salt*0.58)*(1.0-0.68*pore);
    dr=0.13*pore-0.09*salt+0.08*cloud;
    slope+=micro*fb*(0.09+0.22*pore);
  }else if(k==54){
    // F2-F1 cellular seam in 3D, no planar projection or UV seam.
    float gate=cutStoneBand(24.0,fp);
    float vein=0.0;
    if(gate>0.0){
      vec3 pos=q*5.8+vec3(0.42*cloud);
      ivec3 cell=ivec3(floor(pos));
      vec3 local=fract(pos);
      float d1=9.0;
      float d2=9.0;
      for(int j=0;j<27;j++){
        ivec3 off=ivec3(j%3-1,(j/3)%3-1,j/9-1);
        ivec3 site=cell+off;
        vec3 jitter=vec3(cutStoneHash(site,61u),cutStoneHash(site,83u),cutStoneHash(site,109u));
        vec3 delta=vec3(off)+vec3(0.16)+0.68*jitter-local;
        float ds=dot(delta,delta);
        d2=min(d2,max(ds,d1));
        d1=min(d1,ds);
      }
      vein=gate*(1.0-smoothstep(0.008,0.103,sqrt(d2)-sqrt(d1)));
    }
    tint=mix(pigment*(1.0+0.48*cloud+0.28*fleck),vec3(0.14,0.046,0.013),vein*0.90);
    dr=0.16*vein+0.09*cloud;
    slope*=0.42+vein;
  }else{
    // Cushion underlayer. Fronds and silhouettes remain actual geometry.
    float tuft=smoothstep(-0.25,0.32,cloud+0.68*patchiness+0.51*fleck);
    tint=pigment*mix(vec3(0.19,0.28,0.14),vec3(1.46,1.32,0.68),tuft);
    tint*=1.0+0.86*fleck;
    dr=0.10*tuft-0.06;
    slope=mid.yzw*mb*0.22+micro*fb*0.23;
  }
  vec3 albedo=clamp(mix(pigment,tint,grain),vec3(0.0),vec3(1.0));
  float finish=clamp(roughness+grain*dr,0.11,1.0);
`;
  if(!wgsl)return body.replaceAll('ivec3 ','highp ivec3 ');
  return body.replace(/\b(float|vec3|vec4|ivec3|int) (\w+)=/g,'var $2=')
    .replaceAll('ivec3(','vec3i(').replaceAll('vec3(','vec3f(');
}

export function shelterRaster(src){
  src=replace(src,'  if(uMaterialKind==50){',`  if(uMaterialKind>=51&&uMaterialKind<=55){
    int k=uMaterialKind;
    vec3 q=vWorld;
    float fp=max(length(dFdx(q)),length(dFdy(q)));
    vec3 c=clamp(uColor,0.,1.);
    vec3 pigment=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
    float roughness=uRough;
    float grain=clamp(uGrain,0.,1.);
    ${field(false)}
    base=albedo;
    rough=finish;
    n=rockBump(n,geomN,v,grain*slope);
  }else if(uMaterialKind==50){`);
  src=replace(src,'  // Thin leaf direct',`  float sheet=uMaterialKind==51?.31:(uMaterialKind==54?.489:0.);
  if(sheet>0.){
    col-=sheet*directed;
    if(dot(geomN,l)<0.&&dot(n,l)<0.){
      col+=sqrt(base)*sheet*(-dot(n,l))/PI*(uLightingParity==1?uSunColor*(uSunIntensity*2.2):sun)*shadow(-geomN,l);
    }
  }
  // Thin leaf direct`);
  src=replace(src,'    float pnl=max(dot(n,pl),0.);',`    if(sheet>0.&&dot(geomN,pl)<0.&&dot(n,pl)<0.){
      vec3 pc=clamp(uPointColorIntensity[i].rgb,0.,1.);
      vec3 energy=mix(pc/12.92,pow((pc+.055)/1.055,vec3(2.4)),step(vec3(.04045),pc));
      col+=sqrt(base)*sheet*(-dot(n,pl))/PI*energy*uPointColorIntensity[i].a/max(dist2,.0625);
    }
    float pnl=max(dot(n,pl),0.);`);
  // Preserve the original N.L in the visibility and BRDF denominators.
  return replace(src,'vec3 incident=linearColor*','vec3 incident=(1.-sheet)*linearColor*');
}

export function shelterTrace(src){
  src=replace(src,'fn weatheredCutStoneSurface(',`
fn shelterSurface(m:Material,q:vec3f,n:vec3f,gn:vec3f,v:vec3f)->Surface{
  let k=i32(m.props.w);
  let grain=clamp(m.props.z,0.0,1.0);
  let pigment=m.base.xyz;
  let roughness=m.props.x;
  let fp=2.0*p.up.w*max(.1,distance(q,p.eye.xyz))/f32(p.settings.y)/sqrt(max(.14,abs(dot(gn,v))));
  ${field(true)}
  return Surface(albedo,bumpNormal(n,gn,v,grain*slope),finish);
}
fn thinWeight(kind:u32)->f32{
  if(kind==51u){return 0.31;}
  if(kind==54u){return 0.489;}
  return select(0.0,0.24,kind==12u);
}
fn thinTint(base:vec3f,kind:u32)->vec3f{
  if(kind==12u){return leafTransmit(base);}
  return sqrt(base);
}
fn weatheredCutStoneSurface(`);
  src=replace(src,'else if(kind==44u)',`else if(kind>=51u&&kind<=55u){surface=shelterSurface(m,q,n,gn,-d);}
  else if(kind==44u)`);
  // Reuse the two-sided leaf integrator, including finite shadow rays and
  // cosine sampling. Reflection and transmission probabilities sum to one.
  src=replace(src,'kind==12u&&','thinWeight(kind)>0.0&&',3);
  src=replace(src,'select(1.0,.76,kind==12u)','1.0-thinWeight(kind)',2);
  src=replace(src,'leafTransmit(base)*.24','thinTint(base,kind)*thinWeight(kind)');
  src=replace(src,'leafTransmit(base)*0.24','thinTint(base,kind)*thinWeight(kind)');
  src=replace(src,'rand(s)<.24','rand(s)<thinWeight(kind)');
  return replace(src,'throughput*=leafTransmit(base);','throughput*=thinTint(base,kind);');
}
