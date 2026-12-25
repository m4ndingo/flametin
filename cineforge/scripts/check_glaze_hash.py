"""Actual native GLES fragment uint32 hash regression, not browser/hardware timing."""
import ctypes as C,pathlib
import native_preview as n
src=(pathlib.Path(__file__).resolve().parents[1]/'src/renderer.js').read_text();f=src[src.index('vec3 glazeCellHash('):src.index('float glazeCellEdge(')]
W,H=64,1;n.init(W,H);vao=n.gen('VertexArrays');n.G('BindVertexArray',None,n.U)(vao)
vert='#version 300 es\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0.,1.);}'
frag='#version 300 es\nprecision highp float;\n'+f+'\nout vec4 fragColor;void main(){highp int k=int(gl_FragCoord.x)-32;highp ivec3 i=ivec3(k,k*3-17,k*(-2)+9);fragColor=vec4(glazeCellHash(i),1.);}'
p=n.program(vert,frag);n.G('UseProgram',None,n.U)(p);n.G('Viewport',None,n.I,n.I,n.I,n.I)(0,0,W,H);n.G('DrawArrays',None,n.U,n.I,n.I)(4,0,3);raw=C.create_string_buffer(W*H*4);n.G('ReadPixels',None,n.I,n.I,n.I,n.I,n.U,n.U,n.P)(0,0,W,H,0x1908,0x1401,raw)
mask=0xffffffff
expected=[]
for k in range(-32,32):
 x,y,z=[v&mask for v in (k,k*3-17,k*(-2)+9)];h=((x*73856093)^(y*19349663)^(z*83492791))&mask;h=((h^(h>>16))*0x7feb352d)&mask;h=((h^(h>>15))*0x846ca68b)&mask;h=h^(h>>16)
 expected.append(tuple(round(v*255/1023) for v in (h&1023,(h>>10)&1023,(h>>20)&1023)))
actual=[tuple(raw.raw[i:i+3]) for i in range(0,W*4,4)];assert actual==expected,'GLSL integer hash readback differs from 32-bit mirror';assert len(set(actual))==W
print('64/64 signed-cell hashes exact CPU uint32 vs actual GLSL GLES fragment readback')
