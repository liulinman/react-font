# Blender -b -t 3 --factory-startup --python book.py
import bpy, math, os
from math import pi,sin,cos,sqrt,exp
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.render.threads_mode='FIXED'
scene.render.threads=3
scene.cycles.device='CPU'
scene.cycles.samples=16
scene.cycles.use_denoising=True
scene.cycles.max_bounces=4
scene.cycles.diffuse_bounces=2
scene.cycles.glossy_bounces=2
scene.cycles.seed=0
scene.render.film_transparent=True
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.view_settings.exposure=0
world=bpy.data.worlds.new("Daylight")
world.use_nodes=True
world.node_tree.nodes['Background'].inputs[0].default_value=(.86,.94,1,1)
world.node_tree.nodes['Background'].inputs[1].default_value=.58
scene.world=world

def color(hex):
    def srgb(v):
        v=int(v,16)/255
        return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
    return tuple(srgb(hex[i:i+2]) for i in [0,2,4])+(1,)
def material(name,hex,roughness=.48,coat=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    bsdf=m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value=color(hex)
    bsdf.inputs['Roughness'].default_value=roughness
    bsdf.inputs['Coat Weight'].default_value=coat
    return m

jade=material("Jade","#00A796"[1:],.32,.15)
mint=material('Mint','30D4B4',.45)
paper=material('Book block','FFF6E8',.62)
paperwhite=material('Porcelain','FFFFF9',.62)
teal=material('Turquoise','00A188')
text=material("Ink",'4A9392')
orange=material('Saffron','FF5510',.38,.10)

def mesh(name,vertices,faces,mat,b=0):
    geom=bpy.data.meshes.new(name)
    geom.from_pydata(vertices,[],faces)
    geom.update()
    obj=bpy.data.objects.new(name,geom)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    obj.select_set(False)
    for poly in geom.polygons:
        poly.use_smooth=True
    if b:
        mod=obj.modifiers.new('Soft edges','BEVEL')
        mod.width=b
        mod.segments=4
        mod.limit_method='ANGLE'
        mod.angle_limit=.62
        mod.use_clamp_overlap=True
        mod.harden_normals=True
    w=obj.modifiers.new('Highlights','WEIGHTED_NORMAL')
    w.keep_sharp=True
    return obj

# Extrude curved slabs with independent page profiles and rounded corners.
def slab(name,x1,x2,y1,y2,h,t,mat,r=.1,b=.03,n=60,flip=False):
    arc1=[(x1+r*(1-cos(i*pi/16)),r*(1-sin(i*pi/16))) for i in range(8)]
    arc2=[(x2-(x-x1),d) for x,d in reversed(arc1)]
    middle=[(x1+r+(x2-x1-2*r)*i/n,0) for i in range(n+1)]
    vertices=[]
    faces=[]
    for j,(x,d) in enumerate(arc1+middle+arc2):
        z=h(x)
        thickness=t(x) if callable(t) else t
        for y,k in [(y1+d,z),(y2-d,z),(y2-d,z-thickness),(y1+d,z-thickness)]:
            vertices.append((-x if flip else x,y,k))
        if j:
            i=j*4
            for a in range(4):
                c=(a+1)%4
                faces.append((i+a,i+c,i-4+c,i-4+a))
    faces.extend([(0,1,2,3),tuple(range(j*4,j*4+4))])
    return mesh(name,vertices,faces,mat,b)

def base(x):return .49*(sqrt(x*x+.045)-.21)/2.57-.145*exp(-(x/.27)**2)
slab('Jade cover',-2.76,2.76,-1.98,1.98,base,.31,jade,.235,.074,180)
slab('Endpaper',-2.58,2.58,-1.85,1.85,lambda x:base(x)+.056,.068,mint,.15,.024,160)
def arch(x):
    t=min(1.0,x/2.44)
    return .675*(1-(1-t)**6.0)-.67*t**1.45
def top(x):return base(x)+.655+arch(x)
for flip in [False,True]:
    for i in range(4):
        def bottom(x):return base(x)+.054+.131*i+arch(x)*(.025,.18,.43,.68)[i]
        def upper(x):return base(x)+.054+.131*(i+1)+arch(x)*(.18,.43,.68,.965)[i]
        slab('Pages',.01,2.48-i*.016,-1.75+i*.003,1.75-i*.003,upper,lambda x:upper(x)-bottom(x),paper,.159,.033,72,flip)
    slab('Open page',.012,2.43,-1.75,1.75,top,.089,paperwhite,.162,.026,72,flip)
    def line(y,l,t,mat,offset=0):
        start=.38+offset
        x1,x2=(2.12-l-offset,2.12-offset) if flip else (start,start+l)
        slab('Printed line',x1,x2,y-t/2,y+t/2,lambda x:top(x)+.014,.019,mat,t*.47,.006,42,flip)
    line(1.13,1.14 if flip else 1.02,.247,teal)
    for y,l in zip([.54,-.01,-.56,-1.11],[1.69,1.51,1.66,1.0] if flip else [1.53,1.71,1.55,.84]):
        line(y,l,.132,text)

def bookmark():
    vertices,faces=[],[]
    # A soft woven ribbon sits in the gutter and bends around the fore edge.
    sections=[(1.67,0,0),(.6,0,0),(-1.68,0,0),(-1.77,0,0)]
    for i in range(1,15):
        a=1.33*i/14
        sections.append((-1.77-.21*sin(a),.21*(cos(a)-1),a))
    sections.extend([(-2.055,-.455,1.23),(-2.21,-.64,.98),(-2.39,-.739,.34),(-2.6,-.78,.16)])
    zbase=top(.22)+.09
    segments=12
    for i,(y,z,a) in enumerate(sections):
        for j in range(segments+1):
            t=j/segments*2-1
            x=.064+.232*t
            depth=.036*(t*t-.25)
            notch=.174*(1-abs(t)) if i==len(sections)-1 else 0
            for off in [0,-.066]:
                vertices.append((x,y-(depth+off)*sin(a)+notch*cos(a),zbase+z+(depth+off)*cos(a)+notch*sin(a)))
            s=(segments+1)*2
            k=len(vertices)-2
            if i and j:
                faces.extend([(k,k-2,k-2-s,k-s),(k+1,k-s+1,k-1-s,k-1)])
            if i and j in [0,segments]:
                faces.append((k,k-s,k-s+1,k+1))
            if j and i in [0,len(sections)-1]:
                faces.append((k,k-2,k-1,k+1))
    mesh('Silk bookmark',vertices,faces,orange,.021)
bookmark()
def aim(obj,point):
    obj.rotation_euler=(Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()
def lamp(name,xyz,energy,size,col=(1,1,1)):
    l=bpy.data.lights.new(name,'AREA')
    l.energy=energy
    l.shape='DISK'
    l.size=size
    l.color=col
    o=bpy.data.objects.new(name,l)
    bpy.context.collection.objects.link(o)
    o.location=xyz
    aim(o,(0,0,0))
lamp('Key',(-4,-4,9),715,5,(1,.95,.86))
lamp('Fill',(5,-2,4),275,5,(.74,.91,1))
lamp('Rim',(-1,6,5),535,4,(1,1,.97))
bpy.ops.object.camera_add(location=(4,-8,8.2))
cam=bpy.context.object
aim(cam,(0,0,.5))
cam.data.type='ORTHO'
scene.camera=cam
scene.render.resolution_x=scene.render.resolution_y=512
# Fit image by projection.
bpy.context.view_layer.update()
inv=cam.matrix_world.inverted()
coords=[inv@o.matrix_world@v.co for o in scene.objects if o.type=='MESH' for v in o.data.vertices]
x1,x2=min(p.x for p in coords),max(p.x for p in coords)
y1,y2=min(p.y for p in coords),max(p.y for p in coords)
cam.location+=cam.matrix_world.to_quaternion()@Vector(((x1+x2)/2,(y1+y2)/2,0))
cam.data.ortho_scale=(x2-x1)*1.06
scene.render.resolution_y=round(512*(y2-y1)/(x2-x1))
scene.render.filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)),'book.png')
bpy.ops.render.render(write_still=True)
