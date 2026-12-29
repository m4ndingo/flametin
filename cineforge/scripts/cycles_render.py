#!/usr/bin/env python3
"""CineForge physically based offline renderer, Blender Cycles CPU.
Usage: blender -b -t 8 -P scripts/cycles_render.py -- --input scene.json --output /tmp/scene/
Geometry and transforms originate from deterministic JS frame API; no imported assets.
"""
import bpy, math, sys, json, pathlib, base64, time, argparse, array, subprocess, tempfile
from mathutils import Matrix, Vector
ROOT=pathlib.Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT))
try:
 from cycles_materials import build_material
except ImportError:
 # Minimal physical fallback for installations shipping just this script.
 def build_material(spec):
  c=spec.get('color',[.5]*3)
  if isinstance(c,str): c=[int(c[i:i+2],16)/255 for i in [1,3,5]]
  col=tuple(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in c)
  mat=bpy.data.materials.new('Procedural material');mat.use_nodes=True;n=mat.node_tree.nodes
  bs=n.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*col,1)
  bs.inputs['Metallic'].default_value=spec.get('metallic',0);bs.inputs['Roughness'].default_value=spec.get('roughness',.6)
  bs.inputs['Emission Color'].default_value=(*col,1);bs.inputs['Emission Strength'].default_value=spec.get('emissive',0)
  return mat
C=Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))
CI=C.inverted()
def cv(v):return Vector((v[0],-v[2],v[1]))
def matrix(v):
 return C@Matrix(tuple(tuple(v[col*4+row] for col in range(4)) for row in range(4)))@CI
def decode(s,typ):
 a=array.array(typ);a.frombytes(base64.b64decode(s));
 if sys.byteorder!='little':a.byteswap()
 return a
def rgb(v,d=(.5,.5,.5)):
 if v is None:v=d
 if isinstance(v,str):v=[int(v[i:i+2],16)/255 for i in [1,3,5]]
 return tuple(v)
def linear(v):return tuple(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in v)
def mesh_build(spec,index):
 import numpy as np
 p=np.frombuffer(base64.b64decode(spec['positions']),dtype='<f4').reshape(-1,3)
 norm=np.frombuffer(base64.b64decode(spec['normals']),dtype='<f4').reshape(-1,3)
 idx=np.frombuffer(base64.b64decode(spec['indices']),dtype='<u4').reshape(-1,3)
 # Y up → Z up (determinant +1, unchanged triangle winding).
 pts=p[:,[0,2,1]].copy();pts[:,1]*=-1
 normals=norm[:,[0,2,1]].copy();normals[:,1]*=-1
 geom=np.cross(pts[idx[:,1]]-pts[idx[:,0]],pts[idx[:,2]]-pts[idx[:,0]])
 lens=np.linalg.norm(geom,axis=1);valid=lens>1e-10
 skipped=int((~valid).sum());faces=idx[valid];geom=geom[valid]/lens[valid,None]
 corner=normals[faces].copy()
 # An interpolated steep-ledged surface can produce a supplied smooth
 # normal in the opposite hemisphere of a real triangle. Preserve accepted
 # smooth normals, but project invalid ones onto that face's hemisphere.
 lengths=np.linalg.norm(corner,axis=2,keepdims=True)
 corner=np.divide(corner,np.maximum(lengths,1e-12))
 dots=np.sum(corner*geom[:,None,:],axis=2)
 invalid=(dots<.05)|(lengths[...,0]<1e-7)
 g=np.broadcast_to(geom[:,None,:],corner.shape)
 corner=np.where(invalid[...,None],g,corner)
 repaired=int(invalid.sum())
 mesh=bpy.data.meshes.new('procedural_mesh_%04d'%index)
 mesh.from_pydata(pts.tolist(),[],faces.tolist());mesh.update()
 for poly in mesh.polygons:poly.use_smooth=True
 try:mesh.normals_split_custom_set(corner.reshape(-1,3).tolist())
 except (RuntimeError,ValueError) as err:print('Normal fallback:',index,err)
 return mesh,{'skipped_degenerate_faces':skipped,'repaired_corner_normals':repaired,'faces':len(faces)}

def configure(scene,args):
 scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=args.samples
 scene.cycles.use_denoising=args.denoise;scene.cycles.use_adaptive_sampling=True
 scene.cycles.use_animated_seed=False;scene.cycles.seed=19;scene.render.use_persistent_data=True
 scene.cycles.adaptive_threshold=.055 if args.samples>=16 else .12
 scene.cycles.max_bounces=6;scene.cycles.diffuse_bounces=3;scene.cycles.glossy_bounces=3
 scene.cycles.transparent_max_bounces=3;scene.cycles.volume_bounces=1
 scene.cycles.sample_clamp_indirect=args.clamp_indirect
 scene.render.resolution_x=args.width;scene.render.resolution_y=args.height;scene.render.resolution_percentage=100
 scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGB';scene.render.image_settings.color_depth='8'
 scene.render.film_transparent=False
 scene.view_settings.view_transform='AgX'
 try:scene.view_settings.look='AgX - Medium High Contrast'
 except:pass
 scene.view_settings.exposure=args.exposure
 if args.glow or args.guided_denoise:
  scene.use_nodes=True;t=scene.node_tree;t.nodes.clear()
  rl=t.nodes.new('CompositorNodeRLayers');beauty=rl.outputs['Image']
  if args.glow:
   g=t.nodes.new('CompositorNodeGlare');g.glare_type='FOG_GLOW';g.quality='MEDIUM';g.threshold=1.6;g.size=7
   t.links.new(beauty,g.inputs['Image']);beauty=g.outputs['Image']
  comp=t.nodes.new('CompositorNodeComposite');t.links.new(beauty,comp.inputs['Image'])
  if args.guided_denoise:
   vl=scene.view_layers[0];vl.use_pass_diffuse_color=True;vl.use_pass_normal=True;vl.use_pass_z=True
   of=t.nodes.new('CompositorNodeOutputFile');of.name='Denoise guides';of.base_path=args.guide_path;of.format.file_format='OPEN_EXR';of.format.color_depth='32';of.format.color_mode='RGB'
   of.file_slots[0].path='beauty_';t.links.new(beauty,of.inputs[0])
   for name,socket in [('albedo_','DiffCol'),('normal_','Normal'),('depth_','Depth')]:
    of.file_slots.new(name);t.links.new(rl.outputs[socket],of.inputs[-1])
def world_update(scene,f,args):
 # Analytic Nishita sky supplies physical illumination; optional procedural
 # camera-visible dusk gradient adds art-directed color without a bitmap.
 world=scene.world or bpy.data.worlds.new('Procedural atmosphere');scene.world=world;world.use_nodes=True
 nodes=world.node_tree.nodes;links=world.node_tree.links;nodes.clear()
 out=nodes.new('ShaderNodeOutputWorld');bg=nodes.new('ShaderNodeBackground');sky=nodes.new('ShaderNodeTexSky')
 sky.sky_type='NISHITA';sky.sun_disc=False
 sun=f['sun'];d=cv(sun.get('direction',[.7,1,.4])).normalized()
 if args.sun_elevation is not None:
  az=math.atan2(d.y,d.x);el=math.radians(args.sun_elevation);d=Vector((math.cos(el)*math.cos(az),math.cos(el)*math.sin(az),math.sin(el)))
 sky.sun_elevation=max(.04,math.asin(max(-1,min(1,d.z))));sky.sun_rotation=math.atan2(d.y,d.x)
 sky.air_density=1.1;sky.dust_density=1.55 if args.fog else .7;sky.ozone_density=1.25
 bg.inputs['Strength'].default_value=args.sky_strength
 links.new(sky.outputs['Color'],bg.inputs['Color'])
 if args.sky_style=='dusk':
  def mathnode(op,x,y=None):
   n=nodes.new('ShaderNodeMath');n.operation=op
   for j,v in enumerate((x,y)):
    if v is None:continue
    if hasattr(v,'node'):links.new(v,n.inputs[j])
    else:n.inputs[j].default_value=v
   return n.outputs[0]
  def ramp(value,stops):
   n=nodes.new('ShaderNodeValToRGB');links.new(value,n.inputs[0]);r=n.color_ramp;r.interpolation='EASE'
   r.elements[0].position,r.elements[0].color=stops[0];r.elements[1].position,r.elements[1].color=stops[-1]
   for at,col in stops[1:-1]:r.elements.new(at).color=col
   return n.outputs['Color']
  coords=nodes.new('ShaderNodeTexCoord');sep=nodes.new('ShaderNodeSeparateXYZ');links.new(coords.outputs['Normal'],sep.inputs[0])
  # World shading normal is inward-facing, reverse Z for altitude.
  z=mathnode('MULTIPLY',sep.outputs['Z'],-1.)
  elev=mathnode('MULTIPLY',mathnode('ADD',z,.015),3.7)
  skycol=ramp(elev,[(0.,(.89,.46,.20,1)),(.24,(.51,.34,.25,1)),(.56,(.27,.28,.31,1)),(1.,(.10,.15,.23,1))])
  vec=nodes.new('ShaderNodeVectorMath');vec.operation='MULTIPLY';links.new(coords.outputs['Normal'],vec.inputs[0]);vec.inputs[1].default_value=(2.0,2.0,16.0)
  noise=nodes.new('ShaderNodeTexNoise');links.new(vec.outputs['Vector'],noise.inputs['Vector']);noise.inputs['Scale'].default_value=2.3;noise.inputs['Detail'].default_value=4.0;noise.inputs['Roughness'].default_value=.63
  cloud=mathnode('MULTIPLY',mathnode('MAXIMUM',mathnode('SUBTRACT',noise.outputs['Fac'],.43),0.),1.8)
  cloud=mathnode('MULTIPLY',cloud,.38)
  # Thin streaks against a cooler upper sky, warmed by the low sun.
  mix=nodes.new('ShaderNodeMixRGB');mix.blend_type='MIX';links.new(cloud,mix.inputs[0]);links.new(skycol,mix.inputs[1]);mix.inputs[2].default_value=(.72,.47,.29,1)
  vis=nodes.new('ShaderNodeBackground');links.new(mix.outputs[0],vis.inputs['Color']);vis.inputs['Strength'].default_value=.8
  path=nodes.new('ShaderNodeLightPath');switch=nodes.new('ShaderNodeMixShader');links.new(path.outputs['Is Camera Ray'],switch.inputs[0]);links.new(bg.outputs[0],switch.inputs[1]);links.new(vis.outputs[0],switch.inputs[2]);links.new(switch.outputs[0],out.inputs['Surface'])
 else:links.new(bg.outputs[0],out.inputs['Surface'])
 return d

def make_sun(scene):
 light=bpy.data.lights.new('Solar key','SUN');light.angle=math.radians(4)
 obj=bpy.data.objects.new('Solar key',light);scene.collection.objects.link(obj)
 return obj
def sun_update(obj,f,d,args):
 obj.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler()
 obj.data.energy=f['sun'].get('intensity',3)*args.sun_scale
 obj.data.color=rgb(f['sun'].get('color'),[1,.86,.67])
def make_camera(scene):
 d=bpy.data.cameras.new('Authored camera');d.type='PERSP';d.sensor_fit='VERTICAL';d.sensor_height=24.
 o=bpy.data.objects.new('Authored camera',d);scene.collection.objects.link(o);scene.camera=o
 return o
def camera_update(obj,f):
 c=f['camera'];pos=cv(c['eye']);target=cv(c['target'])
 obj.location=pos;obj.rotation_euler=(target-pos).to_track_quat('-Z','Y').to_euler()
 obj.data.lens=obj.data.sensor_height/(2*math.tan(math.radians(c.get('fov',45))*.5))
 obj.data.clip_start=c.get('near',.05);obj.data.clip_end=max(c.get('far',400),500)
def add_volume(scene,f,args):
 if not args.fog:return None
 density=f.get('environment',{}).get('fogDensity',.012)*args.fog_scale
 # A homogeneous low-density bounded medium, an optional rendering effect.
 # Explicit cube geometry created here solely as a volume integration bound.
 bounds=[(-130,-40,-3),(130,-40,-3),(130,150,-3),(-130,150,-3),(-130,-40,35),(130,-40,35),(130,150,35),(-130,150,35)]
 faces=[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
 mesh=bpy.data.meshes.new('Atmosphere bounds');mesh.from_pydata(bounds,[],faces);mesh.update()
 o=bpy.data.objects.new('Atmosphere bounds',mesh);scene.collection.objects.link(o)
 mat=bpy.data.materials.new('Atmospheric aerosol');mat.use_nodes=True;n=mat.node_tree.nodes;n.clear()
 out=n.new('ShaderNodeOutputMaterial');vol=n.new('ShaderNodeVolumeScatter')
 vol.inputs['Color'].default_value=(.85,.64,.46,1);vol.inputs['Density'].default_value=density;vol.inputs['Anisotropy'].default_value=.28
 mat.node_tree.links.new(vol.outputs['Volume'],out.inputs['Volume']);mesh.materials.append(mat)
 return o
def denoise_guided(folder,frame,scene,output,steps=4):
 # Non-neural spatial a-trous filtering on linear HDR radiance, using actual
 # rendered diffuse albedo, world normal and first-hit depth as edge guides.
 # Shared deterministic filter settings on every frame; no temporal synthesis.
 import numpy as np
 def exr(name):
  path=pathlib.Path(folder)/f'{name}_{frame:04d}.exr'
  img=bpy.data.images.load(str(path),check_existing=False);img.colorspace_settings.name='Non-Color'
  w,h=img.size;a=np.empty(w*h*4,dtype=np.float32);img.pixels.foreach_get(a);bpy.data.images.remove(img)
  return a.reshape(h,w,4)[...,:3].copy()
 beauty=exr('beauty');albedo=exr('albedo');normal=exr('normal');depth=exr('depth')[...,0]
 depth=np.nan_to_num(depth,nan=1e7,posinf=1e7,neginf=0.)
 normal_length=np.linalg.norm(normal,axis=2,keepdims=True);normal/=np.maximum(normal_length,1e-6)
 valid_normal=normal_length[...,0]>.1
 beauty=np.nan_to_num(beauty,nan=0.,posinf=200.,neginf=0.)
 # Radiance is very skewed around emissive details. A log-luminance guide
 # rejects the strongest real intensity edges even on metallic surfaces.
 luminance=np.log1p(np.maximum(0.,beauty@np.array([.2126,.7152,.0722],dtype=np.float32)))
 h,w=depth.shape
 yi=np.arange(h);xi=np.arange(w)
 # Robust luminance guide: median of nearby samples removes isolated Monte
 # Carlo fireflies from filter weights. Actual normal/depth/albedo still
 # preserve geometric boundaries, while the robust guide protects larger
 # emissive structures.
 med=[]
 for dy in (-1,0,1):
  for dx in (-1,0,1):med.append(luminance[np.ix_(np.clip(yi+dy,0,h-1),np.clip(xi+dx,0,w-1))])
 local_median=np.median(np.stack(med,axis=0),axis=0)
 # Clamp isolated unusually bright samples only when nearby guide samples
 # agree on the surface; retain actual emissive boundaries and silhouette.
 flat_count=np.zeros((h,w),np.int16)
 for dy in (-1,0,1):
  for dx in (-1,0,1):
   if dy==dx==0:continue
   ix=np.ix_(np.clip(yi+dy,0,h-1),np.clip(xi+dx,0,w-1))
   an=np.mean(np.abs(albedo-albedo[ix]),axis=2)
   nn=np.clip(1.-np.sum(normal*normal[ix],axis=2),0.,2.);nn=np.where(~valid_normal & ~valid_normal[ix],0.,nn)
   dd=np.abs(depth-depth[ix])/np.maximum(1.,np.minimum(depth,depth[ix]))
   flat_count+=((an<.035)&(nn<.035)&(dd<.025)).astype(np.int16)
 firefly=(flat_count>=5)&(luminance-local_median>.85)
 lum=np.maximum(1e-6,np.expm1(luminance));cap=np.expm1(local_median+.65)
 scale=np.where(firefly,np.minimum(1.,cap/lum),1.);beauty*=scale[...,None];value=beauty.copy()
 luminance=local_median
 for level in range(steps):
  spacing=1<<level;total=np.zeros_like(value);weight=np.zeros((h,w),np.float32)
  # Separable Gaussian-like 3x3 with edge weights; no screen wrapping.
  for oy in (-1,0,1):
   yy=np.clip(yi+oy*spacing,0,h-1)
   for ox in (-1,0,1):
    xx=np.clip(xi+ox*spacing,0,w-1);ix=np.ix_(yy,xx)
    if oy==ox==0:
     ww=np.full((h,w),4.,dtype=np.float32)
    else:
     an=np.mean(np.abs(albedo-albedo[ix]),axis=2)
     nn=np.clip(1.-np.sum(normal*normal[ix],axis=2),0.,2.)
     nn=np.where(~valid_normal & ~valid_normal[ix],0.,nn)
     dd=np.abs(depth-depth[ix])/np.maximum(1.,np.minimum(depth,depth[ix]))
     ld=np.abs(luminance-luminance[ix])
     ww=np.exp(-an*12.-nn*18.-dd*35./max(1.,spacing*.4)-ld*(1.9 if level<2 else 3.5))
     ww*=2. if ox==0 or oy==0 else 1.
    total+=value[ix]*ww[...,None];weight+=ww
  value=total/np.maximum(weight[...,None],.0001)
 # Protect highlights, high frequencies on embossed stone and fine geometry.
 value=.97*value+.03*beauty
 rgba=np.ones((h,w,4),dtype=np.float32);rgba[...,:3]=np.maximum(value,0.)
 img=bpy.data.images.new('Guide filtered linear RGB',width=w,height=h,alpha=True,float_buffer=True)
 img.colorspace_settings.name='Linear Rec.709';img.pixels.foreach_set(rgba.ravel());img.save_render(str(output),scene=scene);bpy.data.images.remove(img)

# Direct cached JSON is not a Film: defend against the three known unsupported
# optics fields, not arbitrary scene validation. Keep this script standalone.
def deny_restricted_scene_data(data):
    def refuse(label):
        # SystemExit also returns non-zero in standalone Blender -P invocation.
        raise SystemExit(f'{label}: legacy native Cycles cannot render the active or malformed experimental route; use the browser WebGL2 P or WebGPU R route')

    def bounded_number(value, low, high):
        # Comparisons reject NaN/Inf; reject booleans despite Python int subclass.
        return type(value) in (int, float) and low <= value <= high

    # Check every frame before output allocation, including late activation in
    # older exports. All serialized objects are rendered by the consumer;
    # unlike a Film's authored frame, no invisible-object exemption applies.
    for frame in data['frames']:
        environment = frame.get('environment') or {}
        atmosphere = environment.get('atmosphere')
        if atmosphere is not None and not (isinstance(atmosphere, dict) and atmosphere.get('enabled') is False):
            refuse('Physical atmosphere')
        for obj in frame['objects']:
            material = obj.get('material') or {}
            if 'energySubstrate' in material and material['energySubstrate'] != 'legacy':
                refuse('Paired-Fresnel substrate')
            if ('clearcoat' in material and not bounded_number(material['clearcoat'], 0, 0) or
                    'clearcoatRoughness' in material and not bounded_number(material['clearcoatRoughness'], .08, .25)):
                refuse('Clearcoat')

def main():
 argv=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--input',required=True);p.add_argument('--output',required=True);p.add_argument('--width',type=int,default=960);p.add_argument('--height',type=int,default=540);p.add_argument('--samples',type=int,default=24);p.add_argument('--exposure',type=float,default=-.4);p.add_argument('--sun-scale',type=float,default=.85);p.add_argument('--clamp-indirect',type=float,default=3.,help='Indirect radiance cap to reduce Monte Carlo fireflies; 0 disables');p.add_argument('--sky-strength',type=float,default=.40);p.add_argument('--sky-style',choices=['physical','dusk'],default='physical');p.add_argument('--sun-elevation',type=float,default=None,help='Optional solar elevation in degrees; keeps scene sun azimuth');p.add_argument('--guided-denoise',action='store_true',help='Use rendered EXR albedo/normal/depth guides, retaining raw png');p.add_argument('--denoise',action='store_true',help='Only enable on builds with OIDN support');p.add_argument('--post-denoise',type=float,default=0,help='Optional FFmpeg spatial non-local means strength (e.g. 3). Retains raw PNG; not OIDN or temporal denoise.');p.add_argument('--fog',action='store_true');p.add_argument('--fog-scale',type=float,default=.16);p.add_argument('--no-glow',dest='glow',action='store_false');p.set_defaults(glow=True);args=p.parse_args(argv)
 data=json.loads(pathlib.Path(args.input).read_text())
 deny_restricted_scene_data(data)
 folder=pathlib.Path(args.output);folder.mkdir(parents=True,exist_ok=True)
 start=time.monotonic();guide_dir=tempfile.TemporaryDirectory(prefix='cineforge-guides-') if args.guided_denoise else None
 args.guide_path=guide_dir.name if guide_dir else ''
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
 scene=bpy.context.scene;configure(scene,args);cam=make_camera(scene);sun=make_sun(scene)
 built=[mesh_build(m,i) for i,m in enumerate(data['meshes'])];meshes=[m for m,_ in built];mesh_audit={k:sum(r[k] for _,r in built) for k in ('skipped_degenerate_faces','repaired_corner_normals','faces')}
 print('Mesh normal audit:',mesh_audit,flush=True)
 placeholder=bpy.data.materials.new('Placeholder')
 for m in meshes:m.materials.append(placeholder)
 materials={};pool=[];first=data['frames'][0];add_volume(scene,first,args)
 setup_seconds=time.monotonic()-start;measurements=[]
 print(f'Created {len(meshes)} shared meshes in {setup_seconds:.2f}s',flush=True)
 world_key=None;d=None
 for i,f in enumerate(data['frames']):
  t=time.monotonic();camera_update(cam,f)
  current_key=json.dumps(f['sun'],sort_keys=True)
  if current_key!=world_key:d=world_update(scene,f,args);world_key=current_key
  sun_update(sun,f,d,args)
  for j,o in enumerate(f['objects']):
   m=meshes[o['idx']]
   if j>=len(pool):
    item=bpy.data.objects.new('Instance_%05d'%j,m);scene.collection.objects.link(item);pool.append(item)
   item=pool[j]
   if item.data!=m:item.data=m
   spec=o.get('material') or {};key=json.dumps(spec,sort_keys=True)
   if key not in materials:materials[key]=build_material(spec)
   item.material_slots[0].link='OBJECT';item.material_slots[0].material=materials[key]
   item.matrix_world=matrix(o['model']);item.hide_render=False
   # View and compare authored castShadow flag. Cycles can let these objects
   # still receive light while not blocking shadow rays.
   item.visible_shadow=bool(o.get('castShadow',True))
  for item in pool[len(f['objects']):]:item.hide_render=True
  scene.frame_set(i+1);scene.render.filepath=str((folder/(f'{data["id"]}.png' if len(data['frames'])==1 else f'{data["id"]}-{i:04d}.png')).resolve())
  bpy.ops.render.render(write_still=True)
  frame_seconds=time.monotonic()-t
  metric={'index':i,'time_seconds':f['time'],'render_save_seconds':frame_seconds,'raw':pathlib.Path(scene.render.filepath).name};measurements.append(metric)
  print(f'CINEFORGE frame {i+1}/{len(data["frames"])} | {f["time"]:.3f}s | render+save {frame_seconds:.3f}s',flush=True)
  if args.guided_denoise:
   raw=pathlib.Path(scene.render.filepath);den=raw.with_stem(raw.stem+'-denoised');q=time.monotonic()
   denoise_guided(args.guide_path,i+1,scene,den)
   metric['guided_denoise_seconds']=time.monotonic()-q;metric['denoised']=den.name
   print(f'CINEFORGE linear guide a-trous denoise {metric["guided_denoise_seconds"]:.3f}s (raw retained)',flush=True)
  elif args.post_denoise>0:
   raw=pathlib.Path(scene.render.filepath); den=raw.with_stem(raw.stem+'-denoised'); q=time.monotonic()
   subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(raw),'-vf',f'format=yuv444p,nlmeans=s={args.post_denoise}:p=5:r=11:pc=5:rc=11','-frames:v','1',str(den)],check=True)
   metric['post_denoise_seconds']=time.monotonic()-q;metric['denoised']=den.name
   print(f'CINEFORGE spatial NLM denoise {metric["post_denoise_seconds"]:.3f}s (raw retained)',flush=True)
 if guide_dir:guide_dir.cleanup()
 total=time.monotonic()-start
 report={'backend':'Blender Cycles CPU','blender_version':bpy.app.version_string,'film':data['id'],'settings':{k:v for k,v in vars(args).items() if k not in ('input','output','guide_path')},'mesh_audit':mesh_audit,'setup_seconds':setup_seconds,'total_seconds':total,'frames':measurements}
 (folder/'cycles-report.json').write_text(json.dumps(report,indent=2))
 print(f'CINEFORGE total elapsed {total:.3f}s; Cycles CPU, {args.width}x{args.height}, {args.samples} max samples',flush=True)
if __name__=='__main__':main()
