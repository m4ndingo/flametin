"""Audit Y-up conversion and camera projection without rendering.
blender -b -P scripts/cycles_audit.py -- --input scene.json
"""
import sys,json,pathlib,argparse, math
import bpy
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent))
from cycles_render import cv,matrix,make_camera,camera_update
def main():
 p=argparse.ArgumentParser();p.add_argument('--input',required=True);p.add_argument('--width',type=int,default=960);p.add_argument('--height',type=int,default=540)
 a=p.parse_args(sys.argv[sys.argv.index('--')+1:]);data=json.loads(pathlib.Path(a.input).read_text());f=data['frames'][0];s=bpy.context.scene
 s.render.resolution_x=a.width;s.render.resolution_y=a.height;s.render.resolution_percentage=100
 cam=make_camera(s);camera_update(cam,f);bpy.context.view_layer.update()
 c=f['camera'];eye=Vector(c['eye']);target=Vector(c['target']);forward=(target-eye).normalized();right=forward.cross(Vector((0,1,0))).normalized();up=right.cross(forward).normalized()
 max_cam_err=0
 for v in [target, target+right, target+up, target+forward*2+right*2+up]:
  rel=v-eye;depth=rel.dot(forward);h=math.tan(math.radians(c['fov'])/2)*depth
  expect=(.5+.5*rel.dot(right)/(h*a.width/a.height),.5+.5*rel.dot(up)/h)
  actual=world_to_camera_view(s,cam,cv(v))
  max_cam_err=max(max_cam_err,abs(actual.x-expect[0]),abs(actual.y-expect[1]))
 max_obj_err=0
 for o in f['objects']:
  m=o['model'];v=(.37,-.62,1.12,1.)
  expected=cv(tuple(sum(m[k*4+r]*v[k] for k in range(4)) for r in range(3)))
  actual=matrix(m)@cv(v)
  max_obj_err=max(max_obj_err,(actual-expected).length)
 print(json.dumps({'camera_projection_max_uv_error':max_cam_err,'object_transform_max_world_error':max_obj_err,'tested_objects':len(f['objects']),'pass':max_cam_err<1e-4 and max_obj_err<1e-4}))
 assert max_cam_err<1e-4 and max_obj_err<1e-4
if __name__=='__main__':main()
