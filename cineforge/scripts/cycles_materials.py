"""CineForge: procedural physically-inspired material presets for Blender Cycles.

No external image assets. build_material(spec) accepts the public material color
(sRGB [0,1] or #RRGGBB), roughness, metallic, grain, emissive. Optional kind:
sand, sandstone, weathered-rock, stone, copper, brass, steel, orb, emissive.
Ground/cliff/masonry textures are mapped in stable world coordinates; metal,
orb and lamps use object coordinates to move with their geometry.
"""
import bpy
import math

def _clamp(x, a=0, b=1):
    return min(b,max(a,float(x)))

def _srgb(x):
    x=_clamp(x)
    return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4

def _color(value):
    if isinstance(value,str):
        if len(value)==7 and value[0]=='#':
            value=[int(value[i:i+2],16)/255 for i in (1,3,5)]
        else:
            raise ValueError(f'Invalid material color {value}')
    if not isinstance(value,(list,tuple)) or len(value)!=3:
        raise ValueError('color needs three sRGB channels')
    return tuple(_clamp(x) for x in value)

def _infer(spec,c):
    explicit=spec.get('kind') or spec.get('materialName')
    if explicit:
        label=str(explicit).lower().replace('_','-')
        if label in {'sand','sandstone','weathered-rock','stone','copper','brass','steel','orb','emissive'}:
            return label
    r,g,b=c
    if spec.get('emissive',0)>.35: return 'emissive'
    if spec.get('metallic',0)>.35:
        if b>r*1.5 and g>r*1.5 and spec.get('roughness',1)<.25:return 'orb'
        if r>b*1.6:return 'brass' if g>r*.57 else 'copper'
        return 'steel'
    if r>g*1.4 and g>b*1.35:return 'sandstone'
    return 'stone'

def _set(p,name,value):
    if name in p.inputs:p.inputs[name].default_value=value

def build_material(spec):
    """Return a new bpy.types.Material. Cache by spec in caller when desired."""
    c=_color(spec.get('color',[.5,.5,.5]))
    base=tuple(_srgb(v) for v in c)
    grain=_clamp(spec.get('grain',0.0))
    metallic=_clamp(spec.get('metallic',0.0))
    roughness=_clamp(spec.get('roughness',.65),.06,1)
    emissive=max(0,float(spec.get('emissive',0.0)))
    kind=_infer(spec,c)
    mat=bpy.data.materials.new(name='CineForge '+kind)
    mat.diffuse_color=(*base,1)
    mat.use_nodes=True
    nd=mat.node_tree.nodes
    lk=mat.node_tree.links
    bs=nd.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*base,1)
    bs.inputs['Metallic'].default_value=metallic
    bs.inputs['Roughness'].default_value=roughness
    _set(bs,'Specular IOR Level',.36)
    tex=nd.new('ShaderNodeTexCoord')
    geom=nd.new('ShaderNodeNewGeometry')
    geom.location=(-1250, 350);tex.location=(-1250, 50)
    # Position is world space for static surfaces, with detail scale in scene units.
    # Object coordinates follow the moving parts and preserve their hand-authored grain.
    world=kind in {'sand','sandstone','stone','weathered-rock'}
    coords=geom.outputs['Position'] if world else tex.outputs['Object']
    def noise(scale,detail=2.0,rough=.63,source=None,y=0):
        n=nd.new('ShaderNodeTexNoise')
        n.location=(-940,y)
        n.inputs['Scale'].default_value=scale
        n.inputs['Detail'].default_value=detail
        n.inputs['Roughness'].default_value=rough
        lk.new(source or coords,n.inputs['Vector'])
        return n.outputs['Fac']
    def scaled(vec,y=0):
        n=nd.new('ShaderNodeVectorMath');n.operation='MULTIPLY';n.location=(-1090,y)
        lk.new(coords,n.inputs[0]); n.inputs[1].default_value=vec
        return n.outputs[0]
    def scalar(op,a,b,y=0):
        n=nd.new('ShaderNodeMath');n.operation=op;n.location=(-630,y)
        for i,v in enumerate((a,b)):
            if isinstance(v,(int,float)):n.inputs[i].default_value=v
            else:lk.new(v,n.inputs[i])
        return n.outputs[0]
    def mix(a,b,f=.5,y=0):
        return scalar('ADD',scalar('MULTIPLY',a,1-f,y),scalar('MULTIPLY',b,f,y-100),y+100)
    def ramp(v,entries,y=0):
        n=nd.new('ShaderNodeValToRGB');n.location=(-430,y);r=n.color_ramp
        r.interpolation='LINEAR'
        def rgba(x):return (*x,1) if isinstance(x,tuple) else (x,x,x,1)
        r.elements[0].position,r.elements[0].color=entries[0][0],rgba(entries[0][1])
        r.elements[1].position,r.elements[1].color=entries[-1][0],rgba(entries[-1][1])
        for p,c in entries[1:-1]:
            e=r.elements.new(p);e.color=rgba(c)
        lk.new(v,n.inputs['Fac']);return n.outputs['Color']
    def tint(m,shift=(1,1,1)):
        return tuple(min(1,v*m*s) for v,s in zip(base,shift))
    def bump(v,distance,strength=.5,prior=None,y=0):
        n=nd.new('ShaderNodeBump');n.location=(-180,y)
        n.inputs['Strength'].default_value=strength;n.inputs['Distance'].default_value=distance
        lk.new(v,n.inputs['Height'])
        if prior is not None:lk.new(prior,n.inputs['Normal'])
        return n.outputs['Normal']
    def connect_color(v):lk.new(v,bs.inputs['Base Color'])
    def connect_normal(v):lk.new(v,bs.inputs['Normal'])
    def connect_rough(v,minr,maxr):
        lk.new(ramp(v,[(.12,minr),(.85,maxr)],-180),bs.inputs['Roughness'])
    if kind in {'sandstone','stone','weathered-rock'}:
        cliff=kind=='weathered-rock'
        macro=noise(.54 if cliff else 2.8,3.8,.72,y=420)
        # Stratigraphy is height-dominated, but broad and small offsets interrupt
        # individual laminae instead of painting a regular stack of sine stripes.
        split=nd.new('ShaderNodeSeparateXYZ');split.location=(-1110,630)
        lk.new(coords,split.inputs[0])
        layer_coord=scaled((.45,.45,3.0) if cliff else (.75,.75,2.4),240)
        sediment=noise(1.7 if cliff else 3.9,3.1,.68,layer_coord,140)
        if cliff:
            elevation=scalar('MULTIPLY',split.outputs['Z'],.84,650)
            phase=scalar('ADD',elevation,scalar('MULTIPLY',macro,1.42,540),630)
            phase=scalar('ADD',phase,scalar('MULTIPLY',sediment,.64,460),540)
            band=scalar('FRACT',phase,0,490)
            strata=ramp(band,[(0.,.04),(.11,.12),(.23,.72),(.42,.50),(.64,.85),(.83,.56),(.94,.26),(1.,.04)],420)
            surface=mix(strata,sediment,.30,330)
            color=ramp(surface,[(.10,tint(.25,(.91,.82,.76))),
                                (.30,tint(.55,(.97,.94,.89))),
                                (.53,tint(1.05,(1.02,1.00,.92))),
                                (.76,tint(1.59,(1.06,1.06,1.01))),
                                (.93,tint(1.84,(1.07,1.07,1.04)))],330)
            slope=bump(strata,.28,.80,y=-20)
            ridge=bump(sediment,.18,.69,slope,-160)
        else:
            fissure=nd.new('ShaderNodeTexVoronoi');fissure.feature='DISTANCE_TO_EDGE'
            fissure.location=(-930,-55);lk.new(coords,fissure.inputs['Vector']);fissure.inputs['Scale'].default_value=7.8
            # Thin fissures only, with their visual strength modulated by noisy grain.
            crack=ramp(fissure.outputs['Distance'],[(0.,.13),(.035,.38),(.10,1.),(.24,1.)],-60)
            surface=mix(macro,sediment,.58,330)
            surface=scalar('MULTIPLY',surface,mix(crack,1,.40,-55),220)
            color=ramp(surface,[(.06,tint(.27,(.94,.88,.79))),
                                (.23,tint(.48,(.98,.93,.84))),
                                (.42,tint(.86,(1.04,.98,.90))),
                                (.63,tint(1.34,(1.04,1.04,1.02))),
                                (.84,tint(1.57,(1.08,1.09,1.12)))],350)
            slope=bump(sediment,.11,.73,y=10)
            ridge=bump(crack,.025,.6,slope,-120)
        pore=noise(17 if cliff else 22,2.6,.72,y=-280)
        connect_color(color)
        connect_normal(bump(pore,.044 if cliff else .035,.58,ridge,-460))
        connect_rough(pore,max(.70,roughness-.09),min(1,roughness+.13))
        bs.inputs['Metallic'].default_value=0
        _set(bs,'Specular IOR Level',.25)
    elif kind=='sand':
        # Wind-swept terrain is stochastic with an anisotropic subtle ripple,
        # not evenly spaced corduroy. Existing scene geometry supplies major ridges.
        macro=noise(.75,3.6,.72,y=450)
        mid=noise(4.5,2.3,.69,scaled((1.7,.45,.8),120),100)
        grains=noise(29,2.3,.72,y=-220)
        surface=mix(macro,mid,.40,370)
        surface=mix(surface,grains,.15,290)
        connect_color(ramp(surface,[(.16,tint(.57,(.95,.93,.87))),
                                   (.42,tint(.91)),(.64,tint(1.24,(1.03,1.03,.96))),
                                   (.85,tint(1.48,(1.04,1.06,1.08)))],350))
        n1=bump(mid,.029,.52,y=100)
        connect_normal(bump(grains,.025,.63,n1,-200))
        connect_rough(grains,.83,.99)
        bs.inputs['Metallic'].default_value=0
        _set(bs,'Specular IOR Level',.23)
    elif kind in {'steel','copper','brass'}:
        oxidation=noise(4.2,3.5,.69,y=350)
        # Patches of worn polished high points alternate with browned oxidation.
        scratches=noise(20,2.8,.64,scaled((.42,4.4,6.7),20),0)
        worn=mix(oxidation,scratches,.24,310)
        dark=tint(.12,(.66,.77,.94) if kind=='steel' else (.83,.55,.49))
        light=tint(1.25,(1.01,1.02,1.0))
        color=ramp(worn,[(.18,dark),(.39,tint(.28)),(.49,tint(.66)),(.59,tint(.94)),(.80,light)],310)
        connect_color(color)
        connective=bump(oxidation,.014,.28,y=20)
        connect_normal(bump(scratches,.020,.42+grain*.14,connective,-150))
        lk.new(ramp(oxidation,[(.16,.22),(.47,.67),(.68,.95)],90),bs.inputs['Metallic'])
        connect_rough(oxidation,max(.20,roughness-.03),min(.78,max(.55,roughness+.25)))
        _set(bs,'Coat Weight',.05)
        _set(bs,'Coat Roughness',.25)
    elif kind=='orb':
        veins=noise(4.5,4,.63,y=320)
        connect_color(ramp(veins,[(.13,tint(.23,(.68,.94,1.04))),(.40,tint(.72)),
                                  (.66,tint(1.16,(.86,1.08,1.09))),(.88,tint(1.65,(.88,1.12,1.10)))],290))
        bs.inputs['Metallic'].default_value=max(.67,metallic)
        bs.inputs['Roughness'].default_value=min(.18,roughness)
        _set(bs,'Coat Weight',.45)
        _set(bs,'Coat Roughness',.08)
        # No bump on polished orb; preserve a crisp reflected silhouette.
    elif kind=='emissive':
        shimmer=noise(7,2,.66,y=300)
        warm=(1.0, .30, .028)
        lk.new(ramp(shimmer,[(.12,tint(.72)),(.5,base),(.88,warm)],280),bs.inputs['Base Color'])
        _set(bs,'Emission Color',(*warm,1))
        _set(bs,'Emission Strength',max(.75,min(1.7,emissive*.85)))
        bs.inputs['Roughness'].default_value=.22
        bs.inputs['Metallic'].default_value=.06
    if kind!='emissive' and emissive>0:
        _set(bs,'Emission Color',(*base,1));_set(bs,'Emission Strength',emissive)
    return mat
