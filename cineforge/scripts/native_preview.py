#!/usr/bin/env python3
"""Offline verification bridge: same GLSL + deterministic JS frames, native Mesa EGL.
Requires Linux EGL/GLES3, Pillow, Node. This is NOT a WebGL/browser benchmark.
"""
import ctypes as C, subprocess, json, re, os, pathlib, base64, time, argparse
from PIL import Image
os.environ.setdefault('EGL_PLATFORM','surfaceless')
os.environ.setdefault('MESA_SHADER_CACHE_DIR','/tmp')
P=C.c_void_p; I=C.c_int; U=C.c_uint; F=C.c_float; S=C.c_char_p
egl=C.CDLL('libEGL.so.1'); g=C.CDLL('libGLESv2.so.2')
def bind(lib,name,result,*args):
 fn=getattr(lib,name);fn.restype=result;fn.argtypes=args;return fn
def E(name,res,*args): return bind(egl,name,res,*args)
def G(name,res,*args): return bind(g,'gl'+name,res,*args)
# GLES constants are specified explicitly to avoid extra Python dependencies.
def init(width,height):
 d=E('eglGetDisplay',P,P)(None);a,b=I(),I()
 assert E('eglInitialize',U,P,C.POINTER(I),C.POINTER(I))(d,C.byref(a),C.byref(b))
 assert E('eglBindAPI',U,U)(0x30a0)
 attrs=(I*15)(0x3033,1,0x3040,0x40,0x3025,24,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3038)
 config=P();n=I();assert E('eglChooseConfig',U,P,C.POINTER(I),C.POINTER(P),I,C.POINTER(I))(d,attrs,C.byref(config),1,C.byref(n)) and n.value
 ctx=E('eglCreateContext',P,P,P,P,C.POINTER(I))(d,config,None,(I*3)(0x3098,3,0x3038))
 surf=E('eglCreatePbufferSurface',P,P,P,C.POINTER(I))(d,config,(I*5)(0x3057,width,0x3056,height,0x3038))
 assert ctx and surf and E('eglMakeCurrent',U,P,P,P,P)(d,surf,surf,ctx)
 print('GPU:',G('GetString',S,U)(0x1f01).decode(),flush=True)
def gen(name):
 n=U();G('Gen'+name,None,I,C.POINTER(U))(1,C.byref(n));return n.value
def shader(source,typ):
 sh=G('CreateShader',U,U)(typ);s=S(source.encode());G('ShaderSource',None,U,I,C.POINTER(S),C.POINTER(I))(sh,1,C.byref(s),None);G('CompileShader',None,U)(sh)
 st=I();G('GetShaderiv',None,U,U,C.POINTER(I))(sh,0x8b81,C.byref(st))
 if not st.value:
  log=C.create_string_buffer(8192);G('GetShaderInfoLog',None,U,I,C.POINTER(I),P)(sh,8192,None,log);raise RuntimeError(log.value.decode())
 return sh
def program(v,f):
 p=G('CreateProgram',U)()
 for src,t in [(v,0x8b31),(f,0x8b30)]:G('AttachShader',None,U,U)(p,shader(src,t))
 G('LinkProgram',None,U)(p)
 st=I();G('GetProgramiv',None,U,U,C.POINTER(I))(p,0x8b82,C.byref(st))
 if not st.value:
  log=C.create_string_buffer(8192);G('GetProgramInfoLog',None,U,I,C.POINTER(I),P)(p,8192,None,log);raise RuntimeError(log.value.decode())
 return p
loccache={}
def uniform(p,n,value,kind='f'):
 loc=loccache.setdefault((p,n),G('GetUniformLocation',I,U,S)(p,n.encode()))
 if loc<0:return
 if kind=='m':G('UniformMatrix4fv',None,I,I,C.c_ubyte,C.POINTER(F))(loc,1,0,(F*16)(*value))
 elif kind=='v':G('Uniform3f',None,I,F,F,F)(loc,*value)
 elif kind=='v2':G('Uniform2f',None,I,F,F)(loc,*value)
 elif kind=='v4':G('Uniform4f',None,I,F,F,F,F)(loc,*value)
 elif kind=='v4a':
  assert len(value)>0 and len(value)%4==0
  G('Uniform4fv',None,I,I,C.POINTER(F))(loc,len(value)//4,(F*len(value))(*value))
 elif kind=='i':G('Uniform1i',None,I,I)(loc,value)
 else:G('Uniform1f',None,I,F)(loc,value)
def beam_uniforms(program,frame,active=True):
 packed=frame.get('rasterBeam')
 if not packed:return
 count=packed['count'] if active else 0
 assert isinstance(count,int) and 0<=count<=4
 uniform(program,'uBeamCount',count,'i')
 if not count:return
 for key,glsl in [('positionInner','uBeamPositionInner[0]'),('directionOuter','uBeamDirectionOuter[0]'),('colorIntensity','uBeamColorIntensity[0]'),('rangeScatter','uBeamRangeScatter[0]')]:
  values=packed[key]
  assert len(values)>=count*4 and len(values)%4==0
  uniform(program,glsl,values[:count*4],'v4a')
 uniform(program,'uBeamEye',packed['eye'],'v')
 uniform(program,'uBeamFar',packed['far'])
def mesh_upload(m):
 vao=gen('VertexArrays');G('BindVertexArray',None,U)(vao)
 for key,attr,typ in [('positions',0,0x8892),('normals',1,0x8892),('indices',None,0x8893)]+([('surfacePhase',2,0x8892)] if 'surfacePhase' in m else [('growth',2,0x8892)] if 'growth' in m else []):
  buf=gen('Buffers');data=base64.b64decode(m[key])
  G('BindBuffer',None,U,U)(typ,buf);G('BufferData',None,U,C.c_ssize_t,P,U)(typ,len(data),C.c_char_p(data),0x88e4)
  if attr is not None:G('EnableVertexAttribArray',None,U)(attr);G('VertexAttribPointer',None,U,I,U,C.c_ubyte,I,P)(attr,1 if key in ('surfacePhase','growth') else 3,0x1406,0,0,None)
 return vao,m['count']
def draw(m):
 G('BindVertexArray',None,U)(m[0]);G('DrawElements',None,U,I,U,P)(4,m[1],0x1405,None)
def depth_target(size,height=None):
 height=size if height is None else height
 tex=gen('Textures');fbo=gen('Framebuffers')
 G('BindTexture',None,U,U)(0xde1,tex);G('TexImage2D',None,U,I,I,I,I,I,U,U,P)(0xde1,0,0x81a6,size,height,0,0x1902,0x1405,None)
 for p,v in [(0x2801,0x2600),(0x2800,0x2600),(0x2802,0x812f),(0x2803,0x812f)]:G('TexParameteri',None,U,U,I)(0xde1,p,v)
 G('BindFramebuffer',None,U,U)(0x8d40,fbo);G('FramebufferTexture2D',None,U,U,U,U,I)(0x8d40,0x8d00,0xde1,tex,0)
 G('DrawBuffers',None,I,C.POINTER(U))(1,(U*1)(0));G('ReadBuffer',None,U)(0)
 assert G('CheckFramebufferStatus',U,U)(0x8d40)==0x8cd5
 G('BindFramebuffer',None,U,U)(0x8d40,0);G('BindTexture',None,U,U)(0xde1,0)
 return tex,fbo
def color(c,default):
 if isinstance(c,str):return [int(c[i:i+2],16)/255 for i in [1,3,5]]
 return c if c is not None else default
def hdr_target(w,h,depth=False):
 tex,fbo=gen('Textures'),gen('Framebuffers');rb=gen('Renderbuffers') if depth else 0
 G('BindTexture',None,U,U)(0xde1,tex);G('TexImage2D',None,U,I,I,I,I,I,U,U,P)(0xde1,0,0x881a,w,h,0,0x1908,0x140b,None)
 for k,v in [(0x2801,0x2601),(0x2800,0x2601),(0x2802,0x812f),(0x2803,0x812f)]:G('TexParameteri',None,U,U,I)(0xde1,k,v)
 G('BindFramebuffer',None,U,U)(0x8d40,fbo);G('FramebufferTexture2D',None,U,U,U,U,I)(0x8d40,0x8ce0,0xde1,tex,0)
 if rb:
  G('BindRenderbuffer',None,U,U)(0x8d41,rb);G('RenderbufferStorage',None,U,U,I,I)(0x8d41,0x81a6,w,h);G('FramebufferRenderbuffer',None,U,U,U,U)(0x8d40,0x8d00,0x8d41,rb)
 assert G('CheckFramebufferStatus',U,U)(0x8d40)==0x8cd5,'HDR bloom framebuffer incomplete'
 return tex,fbo,rb
def delete_hdr(targets):
 for tex,fbo,rb in targets:
  G('DeleteTextures',None,I,C.POINTER(U))(1,C.byref(U(tex)));G('DeleteFramebuffers',None,I,C.POINTER(U))(1,C.byref(U(fbo)))
  if rb:G('DeleteRenderbuffers',None,I,C.POINTER(U))(1,C.byref(U(rb)))
def bloom_composite(targets,programs,bloom,tone,skyvao,width,height):
 scene,ping,pong=targets;bright,blur,composite=programs;bw,bh=max(1,width//2),max(1,height//2)
 G('Disable',None,U)(0x0b71);G('DepthMask',None,C.c_ubyte)(0);G('Disable',None,U)(0x0be2);G('BindVertexArray',None,U)(skyvao)
 def dest(t,w,h):
  G('BindFramebuffer',None,U,U)(0x8d40,t[1]);G('Viewport',None,I,I,I,I)(0,0,w,h)
 def source(t,unit=0):
  G('ActiveTexture',None,U)(0x84c0+unit);G('BindTexture',None,U,U)(0xde1,t[0])
 def screen_draw():G('DrawArrays',None,U,I,I)(4,0,3)
 if bloom['intensity']>0:
  dest(ping,bw,bh);G('UseProgram',None,U)(bright);source(scene);uniform(bright,'uScene',0,'i');uniform(bright,'uThreshold',bloom['threshold']);screen_draw()
  G('UseProgram',None,U)(blur);uniform(blur,'uSource',0,'i')
  for k in (1,2):
   step=bloom['radius']*k
   dest(pong,bw,bh);source(ping);uniform(blur,'uStep',[step/bw,0.],'v2');screen_draw()
   dest(ping,bw,bh);source(pong);uniform(blur,'uStep',[0.,step/bh],'v2');screen_draw()
 dest((0,0,0),width,height);G('UseProgram',None,U)(composite);source(scene);uniform(composite,'uScene',0,'i');source(ping if bloom['intensity']>0 else scene,1);uniform(composite,'uBloom',1,'i')
 uniform(composite,'uBloomIntensity',bloom['intensity']);uniform(composite,'uToneShadows',tone['shadows']);uniform(composite,'uToneHighlights',tone['highlights']);screen_draw()
 G('ActiveTexture',None,U)(0x84c0);G('BindTexture',None,U,U)(0xde1,0);G('DepthMask',None,C.c_ubyte)(1);G('Enable',None,U)(0x0b71)
 delete_hdr(targets)
def render(frame,meshes,programs,target,width,height,size,pcf=2,clip_level=None,transmission_pass=False):
 p,depth,sky,skyvao,*bloom_programs=programs;tex,fbo=target;camera=frame['camera'];env=frame['environment'];sun=frame['sun']
 planar=frame.get('reflection') if clip_level is None and not transmission_pass else None;reflection_tex=None
 if planar:
  mirror={**frame,**{k:planar[k] for k in ('camera','forward','right','up','vp')},'reflection':None}
  render(mirror,meshes,programs,target,width,height,size,pcf,clip_level=planar['level'])
  reflection_tex=gen('Textures');G('ActiveTexture',None,U)(0x84c2);G('BindTexture',None,U,U)(0xde1,reflection_tex)
  G('CopyTexImage2D',None,U,I,U,I,I,I,I,I)(0xde1,0,0x1908,0,0,width,height,0)
  for k,v in [(0x2801,0x2601),(0x2800,0x2601),(0x2802,0x812f),(0x2803,0x812f)]:G('TexParameteri',None,U,U,I)(0xde1,k,v)
  G('ActiveTexture',None,U)(0x84c0)
 overscan=frame.get('refraction') if clip_level is None and not transmission_pass else None
 transmission_tex=None;transmission_depth=None
 if overscan:
  wider={**frame,**{k:overscan[k] for k in ('camera','fov','vp','cameraMVP')},'reflection':None,'refraction':None}
  transmission_depth,transmission_depth_fbo=render(wider,meshes,programs,target,width,height,size,pcf,transmission_pass=True)
  transmission_tex=gen('Textures');G('ActiveTexture',None,U)(0x84c1);G('BindTexture',None,U,U)(0xde1,transmission_tex)
  G('CopyTexImage2D',None,U,I,U,I,I,I,I,I)(0xde1,0,0x1908,0,0,width,height,0)
  for k,v in [(0x2801,0x2601),(0x2800,0x2601),(0x2802,0x812f),(0x2803,0x812f)]:G('TexParameteri',None,U,U,I)(0xde1,k,v)
  G('ActiveTexture',None,U)(0x84c0)
 eye=camera['eye'];light=frame['light'];suncolor=color(sun.get('color'),[1,.86,.67]);top=color(env.get('skyTop'),[.14,.28,.46]);horizon=color(env.get('skyHorizon'),[.64,.7,.77])
 intensity=sun.get('intensity',3);exposure=env.get('exposure',1.05);vacuum=frame.get('vacuumUniforms',{'rgba':[0,0,0,0],'angularRadius':0,'cosRadius':1})
 # Shadow pass.
 G('BindFramebuffer',None,U,U)(0x8d40,fbo);G('Viewport',None,I,I,I,I)(0,0,size,size)
 G('Enable',None,U)(0x0b71);G('DepthMask',None,C.c_ubyte)(1);G('Disable',None,U)(0x0b44);G('ColorMask',None,*([C.c_ubyte]*4))(0,0,0,0);G('Clear',None,U)(0x100)
 G('UseProgram',None,U)(depth);G('Enable',None,U)(0x8037);G('PolygonOffset',None,F,F)(1,1)
 for o,mvp in zip(frame['objects'],frame['shadowMVP']):
  if o['castShadow'] and o['material'].get('kind') not in ('water-clear-pool','water-clear-droplet','orbital-clouds','atmosphere-shell') and o['material'].get('opacity',1)>=.999:uniform(depth,'uMVP',mvp,'m');draw(meshes[o['idx']])
 G('Disable',None,U)(0x8037);G('ColorMask',None,*([C.c_ubyte]*4))(1,1,1,1)
 pools=[] if clip_level is not None else [o for o in frame['objects'] if o['material'].get('kind')=='water-clear-pool']
 drops=[] if clip_level is not None else [o for o in frame['objects'] if o['material'].get('kind')=='water-clear-droplet']
 opaque_depth=None
 if (pools and not overscan) or drops or transmission_pass:
  opaque_depth,opaque_depth_fbo=depth_target(width,height)
  G('BindFramebuffer',None,U,U)(0x8d40,opaque_depth_fbo);G('Viewport',None,I,I,I,I)(0,0,width,height)
  G('Enable',None,U)(0x0b71);G('DepthMask',None,C.c_ubyte)(1);G('Disable',None,U)(0x0b44);G('ColorMask',None,*([C.c_ubyte]*4))(0,0,0,0);G('Clear',None,U)(0x100)
  G('UseProgram',None,U)(depth)
  for o,mvp in zip(frame['objects'],frame['cameraMVP']):
   if o['material'].get('kind') not in ('water-clear-pool','water-clear-droplet','orbital-clouds','atmosphere-shell') and o['material'].get('opacity',1)>=.999:uniform(depth,'uMVP',mvp,'m');draw(meshes[o['idx']])
  G('ColorMask',None,*([C.c_ubyte]*4))(1,1,1,1)
 surface_depth=None
 medium=pools[0]['material'].get('absorption') if len(pools)==1 else None
 if medium is not None:
  surface_depth,surface_depth_fbo=depth_target(width,height)
  G('BindFramebuffer',None,U,U)(0x8d40,surface_depth_fbo);G('Viewport',None,I,I,I,I)(0,0,width,height)
  G('Enable',None,U)(0x0b71);G('DepthMask',None,C.c_ubyte)(1);G('Disable',None,U)(0x0b44);G('ColorMask',None,*([C.c_ubyte]*4))(0,0,0,0);G('Clear',None,U)(0x100)
  G('UseProgram',None,U)(depth)
  for o,mvp in zip(frame['objects'],frame['cameraMVP']):
   if o['material'].get('kind')=='water-clear-pool':uniform(depth,'uMVP',mvp,'m');draw(meshes[o['idx']])
  G('ColorMask',None,*([C.c_ubyte]*4))(1,1,1,1)
 # Sky + main pass. Match browser opt-in: display-space water cannot yet share this HDR pass.
 bloom=frame.get('bloomUniforms',{'intensity':0});hdr=bool((bloom['intensity']>0 or any(o['material'].get('opacity',1)<.999 or o['material'].get('kind') in ('orbital-clouds','atmosphere-shell') for o in frame['objects'])) and clip_level is None and not any(o['material'].get('kind') in ('water-clear-pool','water-clear-droplet') for o in frame['objects']))
 targets=[hdr_target(width,height,True),hdr_target(max(1,width//2),max(1,height//2)),hdr_target(max(1,width//2),max(1,height//2))] if hdr else None
 G('BindFramebuffer',None,U,U)(0x8d40,targets[0][1] if hdr else 0);G('Viewport',None,I,I,I,I)(0,0,width,height);G('Clear',None,U)(0x4100)
 G('Disable',None,U)(0x0b71);G('DepthMask',None,C.c_ubyte)(0)
 G('UseProgram',None,U)(sky)
 beam_uniforms(sky,frame,clip_level is None and not transmission_pass)
 uniform(sky,'uHdrOutput',int(hdr),'i');uniform(sky,'uVacuum',vacuum['rgba'],'v4');uniform(sky,'uVacuumSunCos',vacuum['cosRadius'])
 for k,v in dict(uForward=frame['forward'],uRight=frame['right'],uUp=frame['up'],uSun=light,uSunColor=suncolor,uSkyTop=top,uHorizon=horizon).items():uniform(sky,k,v,'v')
 import math
 for k,v in dict(uAspect=frame['aspect'],uTanHalf=math.tan(frame['fov']/2),uExposure=exposure,uIntensity=intensity).items():uniform(sky,k,v)
 clouds=frame.get('cloudUniforms',{'a':[0,0,0,0],'b':[0,0,0,0]});uniform(sky,'uCloudA',clouds['a'],'v4');uniform(sky,'uCloudB',clouds['b'],'v4');tone=frame.get('toneMapUniforms',{'shadows':0,'highlights':0});uniform(sky,'uToneShadows',tone['shadows']);uniform(sky,'uToneHighlights',tone['highlights']);uniform(sky,'uSkyParity',int(env.get('rasterSkyMode')=='physical-approx'),'i');uniform(sky,'uAmbient',env.get('ambient',.7))
 G('BindVertexArray',None,U)(skyvao);G('DrawArrays',None,U,I,I)(4,0,3)
 G('DepthMask',None,C.c_ubyte)(1);G('Enable',None,U)(0x0b71);G('UseProgram',None,U)(p)
 beam_uniforms(p,frame,clip_level is None and not transmission_pass)
 caustics=frame.get('causticUniforms',{'params':[0,0,0,0],'region':[0,0,1,1]});uniform(p,'uCausticParams',caustics['params'],'v4');uniform(p,'uCausticRegion',caustics['region'],'v4');uniform(p,'uHdrOutput',int(hdr),'i');uniform(p,'uVacuum',vacuum['rgba'],'v4');uniform(p,'uVP',frame['vp'],'m');uniform(p,'uLightVP',frame['lightVP'],'m');uniform(p,'uCloudA',clouds['a'],'v4');uniform(p,'uCloudB',clouds['b'],'v4');uniform(p,'uToneShadows',tone['shadows']);uniform(p,'uToneHighlights',tone['highlights'])
 for k,v in dict(uEye=eye,uLight=light,uSunColor=suncolor,uFogColor=color(env.get('fogColor'),horizon),uHorizon=horizon,uSkyTop=top,uResolution=[width,height,0]).items():uniform(p,k,v,'v')
 for k,v in dict(uShadowTexel=1/size,uSunIntensity=intensity,uAmbient=env.get('ambient',.7),uFogDensity=0 if vacuum['rgba'][3] else env.get('fogDensity',.014),uExposure=exposure).items():uniform(p,k,v)
 uniform(p,'uLightingParity',int(env.get('rasterLightingMode')=='physical-approx'),'i')
 uniform(p,'uSunDiskTangent',math.tan(vacuum['angularRadius'] if vacuum['rgba'][3] else max(0,min(.6,sun.get('angularRadius',0)))));rad=frame.get('shadowRadius',8);uniform(p,'uShadowDepthToUv',(5*rad-.1)/max(1e-5,2*rad))
 uniform(p,'uFogParity',int(env.get('rasterFogMode')=='physical-approx'),'i');uniform(p,'uPointParity',int(env.get('rasterPointMode')=='physical-approx'),'i')
 lights=frame.get('lights',[])[:8];uniform(p,'uPointCount',len(lights),'i')
 for i,local in enumerate(lights):
  uniform(p,f'uPointPosition[{i}]',local['position'],'v');uniform(p,f'uPointColorIntensity[{i}]',[*local['color'],local['intensity']],'v4')
 G('ActiveTexture',None,U)(0x84c0);G('BindTexture',None,U,U)(0xde1,tex)
 for k,v in dict(uShadow=0,uOpaqueScene=0,uPlanarScene=0,uOpaqueDepth=0,uDepthAvailable=0,uPlanarEnabled=0,uReflectPass=int(clip_level is not None),uShadowEnabled=1,uPCF=pcf,uWire=0).items():uniform(p,k,v,'i')
 uniform(p,'uReflectClipY',0 if clip_level is None else clip_level)
 def kind_id(kind):return 18 if kind in ('ice','glacial-ice') else 19 if kind=='snow' else 20 if kind=='shell-nacre' else 21 if kind=='shell-nacre-interior' else 22 if kind=='phase-pigment-worn' else 23 if kind=='phase-laminate-worn' else 24 if kind in ('weathered-masonry','stained-masonry') else 25 if kind=='rain-stained-masonry' else 26 if kind in ('sedimentary-rock','weathered-limestone') else 27 if kind=='sedimentary-rock-grain' else 28 if kind=='mineral-microfacet' else 29 if kind=='mineral-microfacet-varied' else 30 if kind=='leaf-surface-parity' else 31 if kind=='leaf-thin-parity' else 32 if kind=='leaf-reflect-parity' else 33 if kind=='glazed-ceramic' else 34 if kind=='woven-linen' else 39 if kind=='tactile-linen' else 35 if kind=='planed-wood' else 36 if kind=='speckled-glaze' else 37 if kind=='planed-wood-varied' else 38 if kind=='tactile-glaze' else 40 if kind=='water-surface-parity' else 41 if kind=='machined-metal' else 42 if kind=='brushed-metal' else 47 if kind=='planetary-surface' else 48 if kind=='orbital-clouds' else 49 if kind=='atmosphere-shell' else 0
 opaque,transparent=[],[]
 uniform(p,'uReceiverOptics',int(surface_depth is not None),'i');uniform(p,'uSurfaceDepth',0,'i')
 if surface_depth:
  G('ActiveTexture',None,U)(0x84c4);G('BindTexture',None,U,U)(0xde1,surface_depth);uniform(p,'uSurfaceDepth',4,'i');uniform(p,'uReceiverAbsorption',[min(20,v) for v in medium],'v');G('ActiveTexture',None,U)(0x84c0)
 for o in frame['objects']:
  m=o['material'];kind=m.get('kind')
  if kind in ('water-clear-pool','water-clear-droplet'):continue
  kid=kind_id(kind);op=max(0.,min(1.,float(m.get('opacity',1))))
  (transparent if op<.999 or kid in (48,49) else opaque).append((o,kid,op))
 def draw_obj(o,kid,op):
  m=o['material'];uniform(p,'uModel',o['model'],'m');uniform(p,'uColor',color(m.get('color'),[.5]*3),'v');uniform(p,'uMaterialKind',kid,'i')
  for k,v in dict(uRough=m.get('roughness',.6),uMetal=m.get('metallic',0),uEmissive=m.get('emissive',0),uGrain=m.get('grain',0),uTransparency=1-op).items():uniform(p,k,v)
  draw(meshes[o['idx']])
 for item in opaque:draw_obj(*item)
 if transparent:
  transparent.sort(key=lambda t:(-round(math.dist(eye,t[0]['model'][12:15]),4),t[1]))
  G('Enable',None,U)(0x0be2);G('BlendFunc',None,U,U)(0x0302,0x0303);G('DepthMask',None,C.c_ubyte)(0)
  for item in transparent:draw_obj(*item)
  G('DepthMask',None,C.c_ubyte)(1);G('Disable',None,U)(0x0be2)
 if (pools or drops) and not transmission_pass:
  opaque=gen('Textures');G('ActiveTexture',None,U)(0x84c1);G('BindTexture',None,U,U)(0xde1,transmission_tex if transmission_tex else opaque)
  if not transmission_tex:G('CopyTexImage2D',None,U,I,U,I,I,I,I,I)(0xde1,0,0x1908,0,0,width,height,0)
  uniform(p,'uRefractionVP',overscan['vp'] if overscan else frame['vp'],'m');uniform(p,'uRefractionScale',overscan['scale'] if overscan else 1.)
  for k,v in [(0x2801,0x2601),(0x2800,0x2601),(0x2802,0x812f),(0x2803,0x812f)]:G('TexParameteri',None,U,U,I)(0xde1,k,v)
  uniform(p,'uOpaqueScene',1,'i');uniform(p,'uCameraForward',frame['forward'],'v');uniform(p,'uMaterialKind',43,'i');uniform(p,'uTransparency',0)
  if opaque_depth or transmission_depth:
   G('ActiveTexture',None,U)(0x84c3);G('BindTexture',None,U,U)(0xde1,transmission_depth if transmission_depth else opaque_depth);uniform(p,'uOpaqueDepth',3,'i');uniform(p,'uDepthAvailable',1,'i');G('ActiveTexture',None,U)(0x84c1)
  if planar:
   G('ActiveTexture',None,U)(0x84c2);G('BindTexture',None,U,U)(0xde1,reflection_tex);uniform(p,'uPlanarScene',2,'i');uniform(p,'uPlanarVP',planar['vp'],'m');uniform(p,'uPlanarLevel',planar['level']);G('ActiveTexture',None,U)(0x84c1)
  for o in pools:
   m=o['material'];uniform(p,'uPlanarEnabled',int(bool(planar) and m.get('planarReflection') is True),'i');uniform(p,'uModel',o['model'],'m');uniform(p,'uColor',color(m.get('color'),[.69,.86,.89]),'v')
   uniform(p,'uWaterDepth',max(.001,min(8,m.get('depth',.65))))
   uniform(p,'uWaterAbsorption',[min(20,v) for v in m.get('absorption',[-1,-1,-1])],'v')
   for k,v in dict(uRough=m.get('roughness',.13),uMetal=0,uEmissive=0,uGrain=m.get('grain',.25)).items():uniform(p,k,v)
   draw(meshes[o['idx']])
  if drops:
   uniform(p,'uRefractionVP',frame['vp'],'m');uniform(p,'uRefractionScale',1.)
   if opaque_depth:
    G('ActiveTexture',None,U)(0x84c3);G('BindTexture',None,U,U)(0xde1,opaque_depth);uniform(p,'uDepthAvailable',1,'i')
   else:uniform(p,'uDepthAvailable',0,'i')
   G('ActiveTexture',None,U)(0x84c1);G('BindTexture',None,U,U)(0xde1,opaque)
   for k,v in [(0x2801,0x2601),(0x2800,0x2601),(0x2802,0x812f),(0x2803,0x812f)]:G('TexParameteri',None,U,U,I)(0xde1,k,v)
   if pools:G('CopyTexImage2D',None,U,I,U,I,I,I,I,I)(0xde1,0,0x1908,0,0,width,height,0)
   uniform(p,'uMaterialKind',46,'i');uniform(p,'uPlanarEnabled',0,'i');G('Enable',None,U)(0x0b44);G('CullFace',None,U)(0x0405)
   for o in drops:
    m=o['material'];uniform(p,'uModel',o['model'],'m');uniform(p,'uColor',color(m.get('color'),[.85,.94,.98]),'v')
    uniform(p,'uWaterDepth',max(.001,min(.5,m.get('depth',.025))));uniform(p,'uWaterAbsorption',[min(20,v) for v in m.get('absorption',[.16,.045,.02])],'v')
    for k,v in dict(uRough=m.get('roughness',.035),uMetal=0,uEmissive=0,uGrain=0).items():uniform(p,k,v)
    draw(meshes[o['idx']])
   G('Disable',None,U)(0x0b44)
  if opaque_depth:
   G('ActiveTexture',None,U)(0x84c3);G('BindTexture',None,U,U)(0xde1,0);G('DeleteTextures',None,I,C.POINTER(U))(1,C.byref(U(opaque_depth)));G('DeleteFramebuffers',None,I,C.POINTER(U))(1,C.byref(U(opaque_depth_fbo)));G('ActiveTexture',None,U)(0x84c1)
  G('BindTexture',None,U,U)(0xde1,0);G('DeleteTextures',None,I,C.POINTER(U))(1,C.byref(U(opaque)));G('ActiveTexture',None,U)(0x84c0)
 if surface_depth:
  G('ActiveTexture',None,U)(0x84c4);G('BindTexture',None,U,U)(0xde1,surface_depth);uniform(p,'uSurfaceDepth',4,'i');uniform(p,'uReceiverAbsorption',[min(20,v) for v in medium],'v');G('ActiveTexture',None,U)(0x84c0)
 if transmission_tex:
  G('ActiveTexture',None,U)(0x84c1);G('BindTexture',None,U,U)(0xde1,0);G('DeleteTextures',None,I,C.POINTER(U))(1,C.byref(U(transmission_tex)))
  G('ActiveTexture',None,U)(0x84c3);G('BindTexture',None,U,U)(0xde1,0);G('DeleteTextures',None,I,C.POINTER(U))(1,C.byref(U(transmission_depth)));G('DeleteFramebuffers',None,I,C.POINTER(U))(1,C.byref(U(transmission_depth_fbo)));G('ActiveTexture',None,U)(0x84c0)
 if surface_depth:
  G('ActiveTexture',None,U)(0x84c4);G('BindTexture',None,U,U)(0xde1,0);G('DeleteTextures',None,I,C.POINTER(U))(1,C.byref(U(surface_depth)));G('DeleteFramebuffers',None,I,C.POINTER(U))(1,C.byref(U(surface_depth_fbo)));G('ActiveTexture',None,U)(0x84c0)
 if reflection_tex:
  G('ActiveTexture',None,U)(0x84c2);G('BindTexture',None,U,U)(0xde1,0);G('DeleteTextures',None,I,C.POINTER(U))(1,C.byref(U(reflection_tex)));G('ActiveTexture',None,U)(0x84c0)
 if transmission_pass:return opaque_depth,opaque_depth_fbo
 if hdr:bloom_composite(targets,bloom_programs,bloom,tone,skyvao,width,height)
 raw=C.create_string_buffer(width*height*4);G('ReadPixels',None,I,I,I,I,U,U,P)(0,0,width,height,0x1908,0x1401,raw)
 err=G('GetError',U)();assert not err,hex(err)
 return Image.frombytes('RGBA',(width,height),raw.raw).transpose(Image.Transpose.FLIP_TOP_BOTTOM).convert('RGB')
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--film',default='alta');ap.add_argument('--time',type=float,default=5);ap.add_argument('--count',type=int,default=1);ap.add_argument('--fps',type=int,default=24);ap.add_argument('--width',type=int,default=960);ap.add_argument('--height',type=int,default=540);ap.add_argument('--output',default='proof');ap.add_argument('--shadow',type=int,default=1024);ap.add_argument('--pcf',type=int,choices=[0,1,2],default=2);ap.add_argument('--module',help='Optional module filename in examples/ (e.g. research-noctis.js)');ap.add_argument('--parameters',help='A/B project parameters JSON file (or inline JSON object), exported by the player')
 args=ap.parse_args();root=pathlib.Path(__file__).resolve().parents[1]
 cmd=['node',str(root/'scripts/export_scene.js'),args.film,str(args.time),str(args.count),str(args.fps),str(args.width/args.height)]
 if args.module is not None:cmd.extend(['--module',args.module])
 if args.parameters is not None:
  params=args.parameters if args.parameters.lstrip().startswith('{') else str(pathlib.Path(args.parameters).resolve())
  cmd.extend(['--parameters',params])
 t=time.monotonic();data=json.loads(subprocess.check_output(cmd,cwd=root))
 print(f'geometry/frame data {time.monotonic()-t:.2f}s: {len(data["meshes"])} unique meshes',flush=True)
 init(args.width,args.height)
 src=(root/'src/renderer.js').read_text();s=dict(re.findall(r'const (\w+) = `(#version 300 es.*?)`;',src,re.S))
 programs=(*[program(s[a],s[b]) for a,b in [('VERTEX','FRAGMENT'),('SHADOW_VERT','SHADOW_FRAG'),('SKY_VERT','SKY_FRAG')]],gen('VertexArrays'),*[program(s['SKY_VERT'],s[b]) for b in ('BLOOM_BRIGHT_FRAG','BLOOM_BLUR_FRAG','BLOOM_COMPOSITE_FRAG')])
 beam_programs=None
 if data.get('beamShaders'):
  # Compile exactly the transformed JS shader pair, never a Python GLSL copy.
  beam_programs=(program(s['VERTEX'],data['beamShaders']['FRAGMENT']),programs[1],program(s['SKY_VERT'],data['beamShaders']['SKY_FRAG']),*programs[3:])
 target=depth_target(args.shadow);meshes=[mesh_upload(m) for m in data['meshes']]
 G('ClearDepthf',None,F)(1);G('ClearColor',None,F,F,F,F)(0,0,0,1);G('DepthFunc',None,U)(0x0203)
 folder=pathlib.Path(args.output);folder.mkdir(parents=True,exist_ok=True)
 start=time.monotonic()
 for i,frame in enumerate(data['frames']):
  active_programs=beam_programs if frame.get('rasterBeam') else programs
  assert active_programs is not None,'Beam frame missing generic shader pair'
  im=render(frame,meshes,active_programs,target,args.width,args.height,args.shadow,args.pcf)
  path=folder/(f'{args.film}.png' if args.count==1 else f'{args.film}-{i:04d}.png')
  im.save(path)
 print(f'{args.count} offline frames rendered and saved in {time.monotonic()-start:.2f}s',flush=True)
if __name__=='__main__':main()
