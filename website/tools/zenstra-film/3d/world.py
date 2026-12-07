# The agent world: the opening (act 1) and, with GOVERNED=1, the closing shot.
# blender -b --python world.py -- <out_dir> <start_s> <end_s> [res_scale] [samples]
# Glass "systems" on a glossy floor; agents are points of light that travel between them and multiply;
# one is turned by a hidden instruction and its red spreads. Writes frames and track.json (screen
# positions of the agents the 2D layer labels). Timings in seconds come from timeline.json.
import bpy, bmesh, math, random, json, os, sys
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
argv = sys.argv[sys.argv.index('--') + 1:]
OUT, T0, T1 = argv[0], float(argv[1]), float(argv[2])
RES = float(argv[3]) if len(argv) > 3 else 0.5; SPP = int(argv[4]) if len(argv) > 4 else 24
GOV = os.environ.get('GOVERNED') == '1'
HERE = os.path.dirname(os.path.abspath(__file__)); TL = json.load(open(os.path.join(HERE, '..', 'timeline.json')))
L = {l['k']: l for l in TL['lines']}
FPS = 25; random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.render.fps = FPS
sc.frame_start, sc.frame_end = int(round(T0 * FPS)), int(round(T1 * FPS)) - 1

def emission(name, color, strength):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial'); e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*color, 1); e.inputs['Strength'].default_value = strength
    nt.links.new(e.outputs[0], o.inputs[0]); return m, e
def glass(name, tint, edge):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*tint, 1); b.inputs['Roughness'].default_value = .08
    b.inputs['Transmission Weight'].default_value = .92; b.inputs['Coat Weight'].default_value = 1; b.inputs['IOR'].default_value = 1.45
    # the edges catch light: a fresnel rim of emission
    fr = nt.nodes.new('ShaderNodeLayerWeight'); fr.inputs['Blend'].default_value = .18
    nt.links.new(fr.outputs['Fresnel'], b.inputs['Emission Strength']); b.inputs['Emission Color'].default_value = (*edge, 1)
    return m, b

# floor: glossy dark, with a faint grid of light that fades into the distance
bpy.ops.mesh.primitive_plane_add(size=200); fl = bpy.context.object
fm = bpy.data.materials.new('floor'); fm.use_nodes = True; nt = fm.node_tree; b = nt.nodes['Principled BSDF']
b.inputs['Base Color'].default_value = (.012, .008, .03, 1); b.inputs['Roughness'].default_value = .32; b.inputs['Metallic'].default_value = .4
tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (2.0, 2.0, 1)
br = nt.nodes.new('ShaderNodeTexBrick'); br.inputs['Mortar Size'].default_value = .006; br.inputs['Scale'].default_value = 1.0
br.inputs['Color1'].default_value = (0, 0, 0, 1); br.inputs['Color2'].default_value = (0, 0, 0, 1); br.inputs['Mortar'].default_value = (.2, .25, .9, 1)
br.offset = 0; br.squash = 1
nt.links.new(tc.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], br.inputs['Vector'])
nt.links.new(br.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = .35
fl.data.materials.append(fm)

# systems: clusters of rounded glass slabs with a lit top edge
SYS = []
glassm, _ = glass('sys', (.06, .07, .2), (.45, .55, 1.6))
clusters = [(-7, 6), (6, 9), (-2, 16), (9, 20), (-11, 22), (3, 28), (-6, 33), (12, 34)]
for cx, cy in clusters:
    for j in range(random.randint(3, 5)):
        x, y = cx + random.uniform(-2.4, 2.4), cy + random.uniform(-2.4, 2.4); h = random.uniform(.5, 2.2)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, h / 2)); ob = bpy.context.object
        ob.scale = (random.uniform(.7, 1.3), random.uniform(.7, 1.3), h); bv = ob.modifiers.new('b', 'BEVEL'); bv.width = .08; bv.segments = 3
        ob.data.materials.append(glassm)
        tm, te = emission(f'top{len(SYS)}', (.45, .55, 1), 1.6)
        bpy.ops.mesh.primitive_plane_add(size=1, location=(x, y, h + .01)); tp = bpy.context.object; tp.scale = (ob.scale[0] * .55, ob.scale[1] * .06, 1); tp.data.materials.append(tm)
        SYS.append({'ob': ob, 'top': te, 'pos': Vector((x, y, h + .3))})

# agents: points of light moving between systems along gentle arcs
AG = []
def agent(i, born, red=False):
    m, e = emission(f'ag{i}', (.42, .58, 1), 0)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.075, segments=16, ring_count=8); ob = bpy.context.object; ob.data.materials.append(m)
    route = random.sample(SYS, 4); AG.append({'ob': ob, 'e': e, 'route': route, 'born': born, 'speed': random.uniform(.18, .32), 'phase': random.random(), 'red': red})
N0 = 14; N1 = 90
t_mult, t_red = L['scale']['at'] + .4, L['risk']['at'] + 7.26
for i in range(N1):
    born = T0 if i < N0 else t_mult + (i - N0) / (N1 - N0) * 5.5
    agent(i, born, red=(i == 3))
ahead = [s0 for s0 in SYS if s0['pos'].y > 21]; redsys = sorted(ahead, key=lambda s0: abs(s0['pos'].x - 2) + .3 * (s0['pos'].y - 21))[:4]
LINKS = []
for j, s0 in enumerate(redsys):
    lm, le = emission(f'link{j}', (1, .2, .16), 0)
    bpy.ops.mesh.primitive_cylinder_add(radius=.025, depth=1, vertices=8); lk = bpy.context.object; lk.data.materials.append(lm); LINKS.append((lk, le, s0))

def lerpv(a, b, u): return a + (b - a) * u
RED_AT = Vector((2, 19, 2.4))
def place(a, t):
    if a['red'] and not GOV and t > t_red - 2.5:   # it leaves its route and comes to rest where the camera is looking
        u = min(1, (t - (t_red - 2.5)) / 2.2); u = u * u * (3 - 2 * u); p = lerpv(place_route(a, t_red - 2.5), RED_AT, u); p.z += math.sin(t * 3) * .05; return p
    return place_route(a, t)
def place_route(a, t):
    k = (t * a['speed'] + a['phase']) % 1 * (len(a['route']))
    i = int(k); u = k - i; p0, p1 = a['route'][i % len(a['route'])]['pos'], a['route'][(i + 1) % len(a['route'])]['pos']
    s = u * u * (3 - 2 * u); p = lerpv(p0, p1, s); p.z += math.sin(math.pi * s) * 1.6
    return p

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 32; cam.data.dof.use_dof = True; cam.data.dof.aperture_fstop = 2.2
def camera(t):
    if GOV:   # the close: a slow rise and pull back over the whole, governed system
        u = (t - T0) / max(1, T1 - T0); return Vector((math.sin(u * .8) * 4, -10 - u * 8, 7 + u * 6)), Vector((0, 20, 0))
    u = (t - 4) / 32; pos, look = Vector((-1 + u * 3, -6 + u * 14, 2.4 + u * 1.2)), Vector((u * 2, 22 + u * 8, 1.2))
    z = min(1, max(0, (t - (t_red - 2.2)) / 2.5)); z = z * z * (3 - 2 * z)
    return lerpv(pos, Vector((1.2, 12.5, 3.2)), z * .8), lerpv(look, RED_AT, z)

w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (.018, .008, .05, 1)
for loc, e, c in [((0, 10, 14), 6000, (.5, .4, 1)), ((-18, 40, 12), 2600, (.7, .35, 1)), ((14, 0, 6), 2500, (.3, .5, 1))]:
    Lt = bpy.data.objects.new('L', bpy.data.lights.new('L', 'AREA')); Lt.data.energy = e; Lt.data.color = c; Lt.data.size = 24; Lt.data.shape = 'DISK'; Lt.location = loc
    sc.collection.objects.link(Lt); Lt.rotation_euler = (0, 0, 0)

sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = SPP; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'
sc.cycles.use_adaptive_sampling = True; sc.cycles.adaptive_threshold = .06
sc.cycles.max_bounces = 4; sc.cycles.diffuse_bounces = 1; sc.cycles.glossy_bounces = 2; sc.cycles.transmission_bounces = 3; sc.cycles.transparent_max_bounces = 4; sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
sc.render.use_persistent_data = True
sc.render.use_motion_blur = True; sc.render.motion_blur_shutter = .55
sc.render.resolution_x, sc.render.resolution_y = int(1920 * RES), int(1080 * RES); sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Punchy'
# the compositor: a soft glow on everything bright, like light in a lens
sc.use_nodes = True; ct = sc.node_tree; ct.nodes.clear()
bpy.context.view_layer.use_pass_mist = True; w.mist_settings.start = 8; w.mist_settings.depth = 38; w.mist_settings.falloff = 'QUADRATIC'
rl = ct.nodes.new('CompositorNodeRLayers'); gl = ct.nodes.new('CompositorNodeGlare'); gl.glare_type = 'FOG_GLOW'; gl.quality = 'MEDIUM'; gl.size = 8; gl.mix = -.55; gl.threshold = .8
haze = ct.nodes.new('CompositorNodeMixRGB'); haze.inputs[2].default_value = (.035, .02, .11, 1)
ct.links.new(rl.outputs['Mist'], haze.inputs['Fac']); ct.links.new(rl.outputs['Image'], haze.inputs[1])
co = ct.nodes.new('CompositorNodeComposite'); ct.links.new(haze.outputs['Image'], gl.inputs['Image']); ct.links.new(gl.outputs['Image'], co.inputs['Image'])

# keyframes, per frame: agents' paths and light, the red spread, the camera
track = {}
for f in range(sc.frame_start, sc.frame_end + 1):
    t = f / FPS; sc.frame_set(f)
    for i, a in enumerate(AG):
        p = place(a, t); a['ob'].location = p; a['ob'].keyframe_insert('location', frame=f)
        on = min(1, max(0, (t - a['born']) / .4)); sz = on * (1.6 if a['red'] and t > t_red else 1)
        a['ob'].scale = (sz, sz, sz); a['ob'].keyframe_insert('scale', frame=f)
        red = a['red'] and t > t_red and not GOV
        a['e'].inputs['Color'].default_value = (1, .18, .15, 1) if red else (.42, .58, 1, 1); a['e'].inputs['Color'].keyframe_insert('default_value', frame=f)
        a['e'].inputs['Strength'].default_value = 18 * on * (2.2 if red else 1); a['e'].inputs['Strength'].keyframe_insert('default_value', frame=f)
    for j, (lk, le, s0) in enumerate(LINKS):   # red runs along a line from the turned agent to each system it reaches
        a0 = AG[3]['ob'].location.copy(); grow = 0 if GOV else min(1, max(0, (t - (t_red + .3 + j * .7)) / .6))
        end = lerpv(a0, s0['pos'], grow); mid = (a0 + end) / 2; d = end - a0
        lk.location = mid; lk.scale = (1, 1, max(.001, d.length)); lk.rotation_euler = d.to_track_quat('Z', 'Y').to_euler() if d.length > .001 else (0, 0, 0)
        lk.keyframe_insert('location', frame=f); lk.keyframe_insert('scale', frame=f); lk.keyframe_insert('rotation_euler', frame=f)
        le.inputs['Strength'].default_value = 14 * (grow > 0); le.inputs['Strength'].keyframe_insert('default_value', frame=f)
    for j, s in enumerate(redsys):   # the systems the turned agent reaches go red, one after another
        hit = (not GOV) and t > t_red + .9 + j * .7
        s['top'].inputs['Color'].default_value = (1, .2, .18, 1) if hit else (.45, .55, 1, 1); s['top'].inputs['Color'].keyframe_insert('default_value', frame=f)
        s['top'].inputs['Strength'].default_value = 9 if hit else 3; s['top'].inputs['Strength'].keyframe_insert('default_value', frame=f)
    pos, look = camera(t); cam.location = pos; d = look - pos; cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    cam.keyframe_insert('location', frame=f); cam.keyframe_insert('rotation_euler', frame=f)
    cam.data.dof.focus_distance = (look - pos).length * .55; cam.data.dof.keyframe_insert('focus_distance', frame=f)
for f in range(sc.frame_start, sc.frame_end + 1):   # where the labelled agents land on screen, for the 2D layer
    sc.frame_set(f); track[f] = {str(i): [round(v, 4) for v in world_to_camera_view(sc, cam, AG[i]['ob'].location)[:2]] for i in (0, 1, 2, 3)}
json.dump(track, open(os.path.join(OUT, 'track.json'), 'w'))
for fc in bpy.data.actions:
    for c in fc.fcurves:
        for kp in c.keyframe_points: kp.interpolation = 'LINEAR'
sc.render.filepath = os.path.join(OUT, 'f'); sc.render.image_settings.file_format = 'PNG'
if os.environ.get('STILL'):
    for f in map(int, os.environ['STILL'].split(',')): sc.frame_set(f); sc.render.filepath = os.path.join(OUT, f'still-{f}'); bpy.ops.render.render(write_still=True)
else:
    sc.frame_step = int(os.environ.get('STEP', '1')); bpy.ops.render.render(animation=True)
