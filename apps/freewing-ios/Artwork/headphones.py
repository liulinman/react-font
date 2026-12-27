"""Create a miniature headphone symbol. blender -b --factory-startup -t 3 -P headphones.py"""
import bpy, math, os, sys
from mathutils import Matrix, Vector
from math import sin, cos, pi, radians as rad, copysign
from pathlib import Path

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.engine = 'CYCLES'
S.cycles.device = 'CPU'
S.render.threads_mode = 'FIXED'
S.render.threads = 3
S.cycles.samples = int(os.environ.get('SAMPLES','20'))
S.cycles.use_denoising = True
S.cycles.max_bounces = 5
S.cycles.diffuse_bounces = 2
S.cycles.glossy_bounces = 3
S.render.resolution_x = S.render.resolution_y = 480
S.render.resolution_percentage = 100
S.render.image_settings.file_format = 'PNG'
S.render.image_settings.color_mode = 'RGBA'
S.render.film_transparent = True
S.render.filepath = str(Path(__file__).resolve().parent / 'headphones.png')
S.view_settings.view_transform = 'AgX'
S.view_settings.look = 'AgX - High Contrast'

def col(hexval):
    def lin(x):
        return ((x+.055)/1.055)**2.4 if x>.04045 else x/12.92
    return tuple(lin(int(hexval[i:i+2],16)/255.) for i in (0,2,4))+(1.,)

S.world = bpy.data.worlds.new('bluebox')
S.world.use_nodes = True
S.world.node_tree.nodes['Background'].inputs[0].default_value=col('d1ddff')
S.world.node_tree.nodes['Background'].inputs[1].default_value=0.43

def mat(name,color,rough=0.35,metal=0.,coat=0.,sheen=0.):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n=m.node_tree.nodes['Principled BSDF']
    n.inputs['Base Color'].default_value=col(color)
    n.inputs['Roughness'].default_value=rough
    n.inputs['Metallic'].default_value=metal
    n.inputs['Coat Weight'].default_value=coat
    n.inputs['Coat Roughness'].default_value=.22
    n.inputs['Sheen Weight'].default_value=sheen
    return m

white=mat('Pearl','ecf2ff',.17,.55)
silver=mat('Aluminium','cedcff',.21,.8)
darkMetal=mat('Titanium','6d89c7',.22,.87)
shell=mat('Overshell','254fff',.255,.17,.25)
head=mat('Polymer','244fff',.315,.205,.135)
driver=mat('Plate','386cff',.36,.375,.105)
seam=mat('Seams','14236d',.31,.12)
leather=mat('Over-ear','122686',.53,.015,.025,.108)
liner=mat('Lining','0e1947',.7)
trim=mat('Trim','809fff',.22,.5,.1)
pad=mat('Arch comfort','6a8cff',.57,.01,0,.08)

def mesh(name,verts,faces,m,sub=0):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.update()
    ob=bpy.data.objects.new(name,data)
    S.collection.objects.link(ob)
    ob.data.materials.append(m)
    for poly in data.polygons:poly.use_smooth=True
    if sub:
        mod=ob.modifiers.new('Smooth','SUBSURF');mod.render_levels=sub
    return ob

def sp(x,p):return copysign(abs(x)**p,x)
def strips(n,k,close=False,flip=False):
    faces=[]
    for r in range(k if close else k-1):
        p=r*n; q=((r+1)%k)*n
        for i in range(n):
            j=(i+1)%n
            f=(p+i,p+j,q+j,q+i)
            faces.append(f if not flip else f[::-1])
    return faces

def band(name,m,profile,start,end,power=.48,offset=0.,shift=0.,w=64,n=48):
    verts=[]
    for j in range(w+1):
        t=start+(end-start)*j/w
        rr,ry=profile(j/w)
        center=Vector((1.765*sin(t),0,1.57*cos(t)+.55))
        normal=Vector((1.57*sin(t),0,1.765*cos(t))).normalized()
        for i in range(n):
            a=i*2*pi/n
            verts.append(center+normal*(rr*sp(cos(a),power)+offset)+Vector((0,ry*sp(sin(a),power),0)))
    faces=strips(n,w+1,False,True)
    faces.extend([tuple(range(n)),tuple(range(w*n,(w+1)*n))[::-1]])
    return mesh(name,verts,faces,m,1)

band('Crown',head,lambda v:(.107,.42-.156*abs(2*v-1)**2),-rad(80),rad(80))
band('Recessed underside',pad,lambda v:(.121*min(1.,.04+9*(1-abs(2*v-1))),.345-.118*abs(2*v-1)**2),-rad(71),rad(71),.78,-.104)
def ferrule(t,half,r,h,m):
    for side in [1,-1]:
        band('Ferrule',m,lambda v:(r,h),rad(side*t-half),rad(side*t+half),.57,w=8)
ferrule(79.3,1.25,.113,.279,trim)
ferrule(81.0,.85,.108,.275,silver)
ferrule(88,8,.073,.148,silver)
ferrule(95,1.85,.105,.189,darkMetal)

for side in [-1,1]:
    angle=rad(17)
    base=Vector((side*1.32,0,-.42))
    X=Vector((side*cos(angle),0,-sin(angle)))
    Y=Vector((0,side,0))
    Z=Vector((side*sin(angle),0,cos(angle)))
    def point(x,y,z):return base+x*X+y*Y+z*Z
    def roll(name,profile,m,power=.81,ys=.85,zs=1.02,n=88,sub=1,close=True):
        verts=[]
        for x,r in profile:
            for i in range(n):
                t=2*pi*i/n
                verts.append(point(x,ys*r*sp(cos(t),power),zs*r*sp(sin(t),power)))
        return mesh(name,verts,strips(n,len(profile),close,False),m,sub)
    def ring(name,x,r,rx,rr,m,k=14):
        return roll(name,[(x+rx*sin(2*pi*j/k),r+rr*cos(2*pi*j/k)) for j in range(k)],m)
    roll('Acoustic lining',[(-.085,.0001),(-.085,.75),(-.055,.8),(.07,.8),(.07,.0001)],liner,.87,close=False)
    roll('Cushion',[(-.17,.995),(-.39,.991),(-.51,.95),(-.59,.875),(-.61,.72),(-.59,.62),(-.53,.526),(-.41,.476),(-.19,.47),(-.08,.501),(-.01,.55),(-.017,.72),(-.052,.893),(-.09,.96)],leather,.86)
    ring('Pad seam',-.235,.982,.016,.014,seam)
    ring('Anchor',-.091,.906,.081,.06,seam)
    roll('Base',[(-.077,.61),(-.089,.88),(-.06,.956),(-.014,.986),(.074,.997),(.127,.967),(.122,.70)],head)
    ring('Shadow',.098,.965,.024,.019,seam)
    roll('Ear cup',[(.112,.81),(.104,.969),(.162,.983),(.317,.966),(.419,.869),(.453,.736),(.447,.605),(.432,.44),(.403,.0001)],shell,close=False)
    ring('Inset',.447,.687,.008,.011,trim)
    roll('Disc',[(.414,.0001),(.422,.666),(.447,.681),(.48,.665),(.499,.574),(.517,.38),(.529,.0001)],driver,.845,close=False)
    def dial(name,start,end,x,y,rr,m):
        verts=[]; n=36
        for z in (start,end):
            for i in range(n):
                t=2*pi*i/n
                verts.append(point(x+rr*cos(t),y+rr*sin(t),z))
        faces=strips(n,2)
        faces+=[tuple(range(n))[::-1],tuple(range(n,2*n))]
        ob=mesh(name,verts,faces,m)
        b=ob.modifiers.new('Dial polish','BEVEL');b.segments=4;b.width=min(rr*.17,(end-start)*.24)
        ob.modifiers.new('Knurl','WEIGHTED_NORMAL')
    dial('Sleeve',.875,1.038,.186,0,.163,shell)
    dial('Tube',1.026,1.215,.182,0,.091,silver)
    if side==1:
        dial('Switch',.855,.95,.198,-.436,.090,seam)
        dial('Volume',.943,1.024,.198,-.436,.094,silver)
        dial('Volume face',1.017,1.036,.198,-.436,.074,trim)
        for i in range(20):
            t=i*pi/10
            dial('Grip',.956,1.010,.198+.093*cos(t),-.436+.093*sin(t),.0067,white)

def look(ob,loc,target):
    ob.location=loc
    ob.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler()

def light(loc,energy,size,tint):
    d=bpy.data.lights.new('Softbox','AREA')
    d.energy=energy*.71;d.shape='DISK';d.size=size;d.color=col(tint)[:3]
    ob=bpy.data.objects.new('Light',d);S.collection.objects.link(ob)
    look(ob,loc,(0,0,0))
light((-3,-4,6),680,4.8,'f8fbff')
light((4,-3,3),420,4.0,'dceaff')
light((1.5,3,4),810,3.6,'eef1ff')
light((-3,0,-1),130,3.8,'becaff')
light((4,-1,-3),148,4,'899fff')
cam=bpy.data.cameras.new('Illustration')
C=bpy.data.objects.new('Camera',cam);S.collection.objects.link(C);S.camera=C
look(C,(7.7,-11,3.8),(0,0,.25))
C.rotation_euler=(C.rotation_euler.to_matrix()@Matrix.Rotation(rad(13),3,'Z')).to_euler()
cam.type='ORTHO'
cam.ortho_scale=5.2
# Adaptive tight fit
T=C.rotation_euler.to_matrix().transposed()
pts=[T @ (vert.co-C.location) for ob in S.objects if ob.type=='MESH' for vert in ob.data.vertices]
mins=[min(p[i] for p in pts) for i in range(2)]
maxs=[max(p[i] for p in pts) for i in range(2)]
C.location += C.rotation_euler.to_matrix() @ Vector(((mins[0]+maxs[0])/2,(mins[1]+maxs[1])/2,0))
cam.ortho_scale=max(maxs[i]-mins[i] for i in range(2))*1.052
bpy.ops.render.render(write_still=True)
