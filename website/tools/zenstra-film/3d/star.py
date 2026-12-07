# The Zenstra star, in glass: four shards fly in from the corners and lock together, the core lights.
# blender -b --python star.py -- <out_dir> [res_scale=0.6667] [samples=32]   -> s####.png (transparent), 120 frames, 25 fps
# Drawn from the shape of the Zenstra mark (four concave blades around a bright core); the film plays it over its own background.
import bpy, bmesh, math, sys, os
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]; RES = float(argv[1]) if len(argv) > 1 else .6667; SPP = int(argv[2]) if len(argv) > 2 else 32
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.render.fps = 25; sc.frame_start, sc.frame_end = 1, 120

def astroid(a, r=1.0, p=2.3):   # the star's edges: four-point astroids
    c, s = math.cos(a), math.sin(a)
    return Vector((r * math.copysign(abs(c) ** p, c), r * math.copysign(abs(s) ** p, s), 0))

m = bpy.data.materials.new('shard'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value = (.05, .22, 1, 1); b.inputs['Roughness'].default_value = .04
b.inputs['Transmission Weight'].default_value = .4; b.inputs['Metallic'].default_value = .25; b.inputs['IOR'].default_value = 1.5; b.inputs['Coat Weight'].default_value = 1
b.inputs['Emission Color'].default_value = (.15, .4, 1, 1); b.inputs['Emission Strength'].default_value = .25
nt0 = m.node_tree; lw = nt0.nodes.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = .3   # a cyan rim on the edges, as in the mark
rp = nt0.nodes.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].color = (.04, .2, 1, 1); rp.color_ramp.elements[1].color = (.5, .95, 1, 1)
nt0.links.new(lw.outputs['Facing'], rp.inputs[0]); nt0.links.new(rp.outputs[0], b.inputs['Emission Color']); nt0.links.new(rp.outputs[0], b.inputs['Base Color'])

SH = []
for q in range(4):   # one shard per quadrant: the astroid arc, closed by a small inner arc round the core
    me = bpy.data.meshes.new(f's{q}'); ob = bpy.data.objects.new(f's{q}', me); sc.collection.objects.link(ob)
    bm = bmesh.new(); N = 40; a0 = q * math.pi / 2
    outer = [astroid(a0 + .02 + (math.pi / 2 - .04) * i / N) for i in range(N + 1)]
    inner = [astroid(a0 + .05 + (math.pi / 2 - .1) * i / N, .9, 3.4) for i in range(N, -1, -1)]   # a deeper curve inside: each shard is a crescent, the core stays open
    f = bm.faces.new([bm.verts.new(p) for p in outer + inner])
    ex = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, vec=(0, 0, .14), verts=[v for v in ex['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.translate(bm, vec=(0, 0, -.07), verts=bm.verts); bm.to_mesh(me); bm.free()
    bv = ob.modifiers.new('b', 'BEVEL'); bv.width = .02; bv.segments = 3; ob.data.materials.append(m)
    d = Vector((math.cos(a0 + math.pi / 4), math.sin(a0 + math.pi / 4), 0)); SH.append((ob, d))

root = bpy.data.objects.new('root', None); sc.collection.objects.link(root)
for ob, _ in SH: ob.parent = root
core_m = bpy.data.materials.new('core'); core_m.use_nodes = True; nt = core_m.node_tree; nt.nodes.clear()
ce = nt.nodes.new('ShaderNodeEmission'); co = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(ce.outputs[0], co.inputs[0]); ce.inputs['Color'].default_value = (.75, .85, 1, 1)
bpy.ops.mesh.primitive_uv_sphere_add(radius=.06, segments=32, ring_count=16); core = bpy.context.object; core.data.materials.append(core_m); core.parent = root
cl = bpy.data.objects.new('cl', bpy.data.lights.new('cl', 'POINT')); cl.data.color = (.6, .75, 1); cl.data.shadow_soft_size = .1; sc.collection.objects.link(cl); cl.parent = root

def ease(x): x = min(1, max(0, x)); return 1 - (1 - x) ** 3
def back(x, s=1.4): x = min(1, max(0, x)); x -= 1; return 1 + x * x * ((s + 1) * x + s)
for f in range(1, 121):
    t = (f - 1) / 25
    for i, (ob, d) in enumerate(SH):
        k = ease((t - i * .12) / 1.9)   # each shard comes in from its corner, a beat after the last
        ob.location = d * (3.2 * (1 - k)); ob.rotation_euler = (0, 0, (1 - k) * (.9 if i % 2 else -.9)); ob.keyframe_insert('location', frame=f); ob.keyframe_insert('rotation_euler', frame=f)
    root.rotation_euler = (math.radians(90 + 62 * (1 - back((t - .2) / 2.4))), math.radians(-30 * (1 - ease(t / 3.0))), math.radians(-16 - 30 * (1 - ease(t / 3.4))))   # rolls in, ends turned a little so the glass catches light
    root.keyframe_insert('rotation_euler', frame=f)
    lit = ease((t - 2.2) / .5)   # the core lights as the last shard locks
    ce.inputs['Strength'].default_value = 40 * lit; ce.inputs['Strength'].keyframe_insert('default_value', frame=f)
    cl.data.energy = 120 * lit; cl.data.keyframe_insert('energy', frame=f)
    s = .001 + lit; core.scale = (s, s, s); core.keyframe_insert('scale', frame=f)

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0, -7.4, 0); cam.rotation_euler = (math.radians(90), 0, 0); cam.data.lens = 50
root.rotation_mode = 'XYZ'
for ob, _ in SH: pass
for loc, e, c in [((3, -3, 3), 900, (.6, .7, 1)), ((-3.5, -2, -1.5), 600, (.4, .9, 1)), ((0, 3, 2.5), 900, (.5, .5, 1)), ((0, -4, -3), 300, (.3, .5, 1))]:
    L = bpy.data.objects.new('L', bpy.data.lights.new('L', 'AREA')); L.data.energy = e; L.data.color = c; L.data.size = 3; L.location = loc; sc.collection.objects.link(L)
    L.rotation_euler = Vector(loc).to_track_quat('Z', 'Y').to_euler()
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (.03, .02, .1, 1)
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = SPP; sc.cycles.use_denoising = True
sc.cycles.max_bounces = 6; sc.cycles.transmission_bounces = 6; sc.render.use_persistent_data = True
sc.render.film_transparent = True; sc.cycles.film_transparent_glass = True
sc.render.resolution_x, sc.render.resolution_y = int(1920 * RES), int(1080 * RES); sc.render.use_motion_blur = True; sc.render.motion_blur_shutter = .5
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Punchy'
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
for a in bpy.data.actions:
    for c in a.fcurves:
        for kp in c.keyframe_points: kp.interpolation = 'LINEAR'
sc.render.filepath = os.path.join(OUT, 's')
if os.environ.get('STILL'):
    for f in map(int, os.environ['STILL'].split(',')): sc.frame_set(f); sc.render.filepath = os.path.join(OUT, f'still-{f}'); bpy.ops.render.render(write_still=True)
else:
    bpy.ops.render.render(animation=True)
