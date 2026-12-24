"""Original 3D food for Twiggy, modelled in code and rendered with Blender's Cycles.
   python art/food.py render OUT [name ...]     transparent PNGs, one per dish
   python art/food.py glb OUT                   light meshes for the live hero
Needs: pip install bpy
"""
import math, random, sys, os
import bpy, bmesh
from mathutils import Vector, Matrix, Euler, noise

FLAT = False          # True while exporting GLB: plain colours, fewer polygons
R = random.Random(7)
LIFT = 0.          # how far toppings sit above a mound of rice, set by mound()
MATS = {}

def hexc(h, k=1.0):
    c = [int(h[i:i+2], 16)/255 for i in (1, 3, 5)]
    return tuple(min(1, (x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4)*k) for x in c) + (1,)

def mat(name, a, b=None, rough=.5, sss=0., coat=0., scale=6., bump=.0, bscale=30., metal=0., c=None, spots=None, sssr=(1,.4,.2), trans=0., detail=6):
    key = (name, FLAT)
    if key in MATS: return MATS[key]
    m = bpy.data.materials.new(name); MATS[key] = m
    m.use_nodes = True
    nt = m.node_tree; p = nt.nodes['Principled BSDF']; L = nt.links
    p.inputs['Base Color'].default_value = hexc(a); m.diffuse_color = hexc(a)
    p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    p.inputs['Coat Weight'].default_value = coat; p.inputs['Coat Roughness'].default_value = .12
    p.inputs['Transmission Weight'].default_value = 0 if FLAT else trans
    if FLAT: return m
    p.inputs['Subsurface Weight'].default_value = sss; p.inputs['Subsurface Radius'].default_value = sssr; p.inputs['Subsurface Scale'].default_value = .06
    co = nt.nodes.new('ShaderNodeTexCoord'); info = nt.nodes.new('ShaderNodeObjectInfo')
    add = nt.nodes.new('ShaderNodeVectorMath'); L.new(co.outputs['Object'], add.inputs[0]); 
    mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'SCALE'; mul.inputs[0].default_value = (17, 31, 7); L.new(info.outputs['Random'], mul.inputs['Scale']); L.new(mul.outputs[0], add.inputs[1])
    if b:
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = .62; L.new(add.outputs[0], n.inputs['Vector'])
        r = nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .32; r.color_ramp.elements[1].position = .68
        r.color_ramp.elements[0].color = hexc(b); r.color_ramp.elements[1].color = hexc(a)
        if c: e = r.color_ramp.elements.new(.24); e.color = hexc(c); r.color_ramp.elements[0].position = .2
        L.new(n.outputs[0], r.inputs[0]); out = r.outputs[0]
        if spots:   # char marks, toasted patches: (colour, scale, amount)
            v = nt.nodes.new('ShaderNodeTexNoise'); v.inputs['Scale'].default_value = spots[1]; v.inputs['Detail'].default_value = 8; v.inputs['Roughness'].default_value = .7; L.new(add.outputs[0], v.inputs['Vector'])
            s = nt.nodes.new('ShaderNodeValToRGB'); s.color_ramp.elements[0].position = .9-spots[2]-.05; s.color_ramp.elements[1].position = .9-spots[2]+.09; L.new(v.outputs[0], s.inputs[0])
            mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[7].default_value = hexc(spots[0]); L.new(s.outputs[0], mx.inputs[0]); L.new(out, mx.inputs[6]); out = mx.outputs[2]
        hs = nt.nodes.new('ShaderNodeHueSaturation'); mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs[3].default_value = .82; mr.inputs[4].default_value = 1.12; L.new(info.outputs['Random'], mr.inputs[0]); L.new(mr.outputs[0], hs.inputs['Value']); L.new(out, hs.inputs['Color'])
        L.new(hs.outputs[0], p.inputs['Base Color'])
    if bump:
        bn = nt.nodes.new('ShaderNodeTexNoise'); bn.inputs['Scale'].default_value = bscale; bn.inputs['Detail'].default_value = 7; L.new(add.outputs[0], bn.inputs['Vector'])
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = .03; L.new(bn.outputs[0], bp.inputs['Height']); L.new(bp.outputs[0], p.inputs['Normal'])
    return m

# ---------- palette ----------
M = lambda n: PALETTE[n]()
PALETTE = {
 'steel': lambda: mat('steel', '#c9c6c0', rough=.22, metal=1), 'brass': lambda: mat('brass', '#c98f3f', '#a56f2a', rough=.27, metal=1, scale=3),
 'copper': lambda: mat('copper', '#c0673a', '#9a4a26', rough=.28, metal=1, scale=3), 'iron': lambda: mat('iron', '#2a2624', '#171514', rough=.5, metal=.6, bump=.15, bscale=60),
 'stone': lambda: mat('stone', '#3a3633', '#2b2826', rough=.6, bump=.12, bscale=50), 'cream': lambda: mat('creamware', '#efe6d6', '#e4d8c4', rough=.32, coat=.5),
 'teal': lambda: mat('teal', '#2f5f58', '#234a45', rough=.3, coat=.7), 'clay': lambda: mat('clay', '#a9512c', '#8a3e20', rough=.75, bump=.15, bscale=40),
 'wood': lambda: mat('wood', '#8a5a34', '#5d3a20', rough=.55, scale=3, bump=.1), 'leaf': lambda: mat('leaf', '#3f7a2c', '#2c5c1e', rough=.42, sss=.15, scale=4, coat=.2, sssr=(.3,1,.2)),
 'rice': lambda: mat('rice', '#f4ecd9', '#e8dcc0', rough=.5, sss=.35, scale=4), 'saffron': lambda: mat('saffron', '#eda12b', '#d97f14', rough=.5, sss=.35, scale=4),
 'spicedrice': lambda: mat('spicedrice', '#cf8a3e', '#a8622a', rough=.5, sss=.25, scale=4), 'lemonrice': lambda: mat('lemonrice', '#f2c838', '#e3ae1c', rough=.5, sss=.35, scale=4),
 'redrice': lambda: mat('redrice', '#cf5a28', '#a83a16', rough=.42, sss=.25, scale=4), 'friedrice': lambda: mat('friedrice', '#dcb476', '#b98a4c', rough=.45, sss=.25, scale=4),
 'quinoa': lambda: mat('quinoa', '#dcc596', '#b8965c', rough=.6, sss=.2, scale=6), 'millet': lambda: mat('millet', '#e6b848', '#c98f28', rough=.45, sss=.3, scale=5), 'upma': lambda: mat('upma', '#eedcae', '#dcc284', rough=.55, sss=.3, scale=8),
 'makhani': lambda: mat('makhani', '#dd6a24', '#c04d14', rough=.22, sss=.3, coat=.6, scale=2.5), 'red': lambda: mat('red', '#b0301a', '#7f1c0e', rough=.2, sss=.2, coat=.7, scale=3), 'brown': lambda: mat('brown', '#7c3d1c', '#54260f', rough=.22, sss=.15, coat=.7, scale=3),
 'dal': lambda: mat('dal', '#6e3720', '#4c2413', rough=.25, sss=.2, coat=.6, scale=5), 'chole': lambda: mat('chole', '#8a4a1e', '#5e2e10', rough=.24, coat=.6, scale=4), 'soyglaze': lambda: mat('soyglaze', '#5a2410', '#36130a', rough=.13, coat=1, scale=4),
 'sambar': lambda: mat('sambar', '#c06a22', '#96480f', rough=.2, coat=.6, scale=4), 'bhaji': lambda: mat('bhaji', '#c4431a', '#96300f', rough=.35, coat=.4, scale=6, bump=.5, bscale=16), 'coastal': lambda: mat('coastal', '#d8772c', '#b9541a', rough=.2, sss=.3, coat=.6, scale=3),
 'coconut': lambda: mat('coconut', '#f3ede0', '#e2d8c4', rough=.5, sss=.3, bump=.4, bscale=30), 'greenchutney': lambda: mat('greenchutney', '#5b8a2b', '#3c6a1b', rough=.35, coat=.3, bump=.3, bscale=30), 'redchutney': lambda: mat('redchutney', '#a8301a', '#7e1d0e', rough=.3, coat=.4, bump=.3, bscale=30),
 'creamy': lambda: mat('creamy', '#fff6e2', rough=.25, sss=.4, coat=.4), 'custard': lambda: mat('custard', '#f6d67c', '#efc65e', rough=.25, sss=.5, coat=.4, scale=2), 'rabri': lambda: mat('rabri', '#f8e9bd', '#f0d896', rough=.25, sss=.5, coat=.4, scale=3), 'syrup': lambda: mat('syrup', '#d9912e', '#b96c14', rough=.06, coat=1, trans=.45, scale=2),
 'paneer': lambda: mat('paneer', '#fbf0d6', '#f1ddb0', rough=.5, sss=.4, scale=4, spots=('#a3561c', 5, .36)), 'paneerred': lambda: mat('paneerred', '#f0a02c', '#d2640c', rough=.3, sss=.25, coat=.5, scale=4, spots=('#6a2408', 6, .34)),
 'chicken': lambda: mat('chicken', '#b9581f', '#7c300d', rough=.32, sss=.1, coat=.4, scale=4, bump=.7, bscale=13, spots=('#2e1005', 5, .36)), 'grilled': lambda: mat('grilled', '#d99a58', '#b8702e', rough=.4, sss=.25, coat=.3, scale=5, bump=.3, bscale=18, spots=('#4a2008', 6, .33)),
 'mutton': lambda: mat('mutton', '#6f3218', '#43190a', rough=.35, coat=.5, scale=4, bump=.5, bscale=12), 'fish': lambda: mat('fish', '#d07a28', '#a34f12', rough=.55, scale=6, bump=.8, bscale=22, coat=.15, spots=('#57230a', 5, .36)), 'prawn': lambda: mat('prawn', '#ef8a5a', '#dc5a30', rough=.25, sss=.5, coat=.6, scale=3), 'crab': lambda: mat('crab', '#d4481c', '#a52a0c', rough=.22, coat=.7, scale=4, bump=.25, bscale=20),
 'eggwhite': lambda: mat('eggwhite', '#fdf8ee', '#f6eedd', rough=.3, sss=.5, coat=.3), 'yolk': lambda: mat('yolk', '#f5a81c', '#e48e0c', rough=.45, sss=.4), 'scramble': lambda: mat('scramble', '#f7d264', '#ecb93a', rough=.45, sss=.4, scale=6),
 'dosa': lambda: mat('dosa', '#e0a350', '#c57c2a', rough=.42, sss=.15, coat=.25, scale=3.5, bump=.2, bscale=45, spots=('#8a4312', 7, .4)), 'dosared': lambda: mat('dosared', '#cf7630', '#a94e18', rough=.42, sss=.15, coat=.3, scale=3.5, bump=.25, bscale=45, spots=('#6d2a0a', 7, .42)), 'potato': lambda: mat('potato', '#f0bf3e', '#d99c22', rough=.6, sss=.25, scale=7, bump=.5, bscale=14),
 'idli': lambda: mat('idli', '#fbf7ec', '#f1ead8', rough=.65, sss=.45, scale=6, bump=.35, bscale=55), 'vada': lambda: mat('vada', '#bd7428', '#8f4d14', rough=.55, scale=5, bump=.7, bscale=24, coat=.1, spots=('#5f2b0a', 7, .33)), 'paratha': lambda: mat('paratha', '#e2b56e', '#cf9444', rough=.55, sss=.15, coat=.15, scale=4, bump=.3, bscale=18, spots=('#7c4214', 6, .4)), 'bhatura': lambda: mat('bhatura', '#dc9a45', '#c67d2a', rough=.45, sss=.2, coat=.25, scale=3, bump=.2, bscale=20, spots=('#9a5416', 4, .3)),
 'bun': lambda: mat('bun', '#c8803a', '#ac5f22', rough=.4, coat=.25, scale=3, bump=.08, bscale=60), 'crumb': lambda: mat('crumb', '#f6e2b6', '#ecd094', rough=.8, sss=.2, scale=10, bump=.4, bscale=50), 'puri': lambda: mat('puri', '#dfa044', '#c07a22', rough=.45, coat=.2, scale=4, bump=.3, bscale=30, spots=('#8a4a12', 6, .3)), 'fritter': lambda: mat('fritter', '#c07026', '#94480f', rough=.55, scale=5, bump=.9, bscale=16),
 'sev': lambda: mat('sev', '#f0b52c', '#dd9614', rough=.5), 'puffed': lambda: mat('puffed', '#f3e3bf', '#e6cd98', rough=.75, sss=.2, bump=.3, bscale=30), 'noodle': lambda: mat('noodle', '#e3a94c', '#c98528', rough=.28, sss=.25, coat=.5, scale=3), 'gulab': lambda: mat('gulab', '#7a3410', '#571f07', rough=.14, coat=1, sss=.12, scale=4, bump=.12, bscale=30), 'rasmalai': lambda: mat('rasmalai', '#fbedb8', '#f3dc8c', rough=.4, sss=.5, scale=5, bump=.25, bscale=30),
 'brownie': lambda: mat('brownie', '#45210f', '#2a1208', rough=.6, scale=7, bump=.8, bscale=16), 'choc': lambda: mat('choc', '#3a1608', '#2a0f05', rough=.1, coat=1), 'icecream': lambda: mat('icecream', '#fff4dc', '#f8e6c0', rough=.5, sss=.5, bump=.5, bscale=18), 'jaggery': lambda: mat('jaggery', '#a85a18', '#7c3a0a', rough=.12, coat=1, trans=.25, scale=4),
 'peanut': lambda: mat('peanut', '#e2b679', '#c98f4c', rough=.45, sss=.2, scale=6), 'cashew': lambda: mat('cashew', '#f1d8a6', '#dcb46c', rough=.45, sss=.3), 'almond': lambda: mat('almond', '#f4e4c4', '#d9a868', rough=.5), 'pista': lambda: mat('pista', '#8fae3c', '#66862a', rough=.55), 'walnut': lambda: mat('walnut', '#a8743c', '#7a4d22', rough=.6, bump=.8, bscale=12),
 'coriander': lambda: mat('coriander', '#4f9a2a', '#357a1a', rough=.45, sss=.2, sssr=(.3,1,.2)), 'lettuce': lambda: mat('lettuce', '#86b53c', '#5d9428', rough=.4, sss=.25, scale=3, sssr=(.4,1,.2)), 'greenchilli': lambda: mat('greenchilli', '#4b8f24', '#377518', rough=.25, coat=.5), 'redchilli': lambda: mat('redchilli', '#c3200f', '#8c1006', rough=.22, coat=.6), 'onion': lambda: mat('onion', '#d77fa6', '#f3dbe4', rough=.3, sss=.4, coat=.3, scale=5), 'friedonion': lambda: mat('friedonion', '#7a3a12', '#4d1f06', rough=.4, coat=.3), 'tomato': lambda: mat('tomato', '#d8341a', '#b82210', rough=.2, sss=.3, coat=.6), 'cucumber': lambda: mat('cucumber', '#cfe0a0', '#b3cc78', rough=.3, sss=.4, coat=.3), 'cukeskin': lambda: mat('cukeskin', '#2f6a22', rough=.35), 'capsicum': lambda: mat('capsicum', '#4a9a2c', '#34791c', rough=.2, coat=.6), 'carrot': lambda: mat('carrot', '#ee7c1c', '#d9620e', rough=.35, sss=.2), 'pea': lambda: mat('pea', '#6eb22c', '#549418', rough=.3, coat=.3, sss=.2), 'lemon': lambda: mat('lemon', '#f7d93a', '#efc71c', rough=.3, sss=.3, coat=.4), 'chickpea': lambda: mat('chickpea', '#d8a050', '#b67a2c', rough=.35, sss=.2, coat=.4), 'bean': lambda: mat('bean', '#5a2616', '#3b150a', rough=.25, coat=.6), 'sprout': lambda: mat('sprout', '#b9c866', '#8ba636', rough=.35, sss=.3, coat=.2), 'pomegranate': lambda: mat('pomegranate', '#b8102c', '#8a0820', rough=.12, coat=1, sss=.2), 'corn': lambda: mat('corn', '#f8ce38', '#efb81c', rough=.3, coat=.3, sss=.3), 'mango': lambda: mat('mango', '#f9ab1e', '#ef8f0c', rough=.25, sss=.4, coat=.4), 'grape': lambda: mat('grape', '#3c1a3c', '#2a0f2c', rough=.18, coat=.6), 'apple': lambda: mat('apple', '#f6ecc4', '#ecdca0', rough=.35, sss=.4), 'cumin': lambda: mat('cumin', '#5a3a18', '#3d250c', rough=.6), 'mustard': lambda: mat('mustard', '#2a1a10', rough=.5), 'curryleaf': lambda: mat('curryleaf', '#2f5c1c', '#1f4412', rough=.35, coat=.3), 'saffronthread': lambda: mat('saffronthread', '#c2360a', rough=.5), 'oil': lambda: mat('oil', '#d9560f', rough=.05, coat=1, trans=.5), 'butter': lambda: mat('butter', '#fbe08a', '#f6d264', rough=.3, sss=.5, coat=.3), 'bay': lambda: mat('bay', '#5c6a2c', '#424e1c', rough=.45),
}

# ---------- geometry ----------
def link(me, m, smooth=True, loc=(0,0,0), rot=(0,0,0), scale=(1,1,1)):
    o = bpy.data.objects.new('o', me); bpy.context.collection.objects.link(o)
    if m and not me.materials: me.materials.append(m)
    if smooth: me.polygons.foreach_set('use_smooth', [True]*len(me.polygons))
    o.location, o.rotation_euler = loc, rot; o.scale = scale if not isinstance(scale, (int, float)) else (scale,)*3
    return o
def frombm(bm):
    me = bpy.data.meshes.new('m'); bm.to_mesh(me); bm.free(); return me
def wobble(bm, amp, freq, seed=None):
    s = Vector((R.uniform(0,99),)*3) if seed is None else Vector((seed,)*3)
    bm.normal_update()
    for v in bm.verts: v.co += v.normal * amp * noise.fractal(v.co*freq + s, 1., 2., 4)
def lathe(profile, m, seg=72, loc=(0,0,0)):
    if FLAT: seg = 40
    bm = bmesh.new(); rings = []
    for r, z in profile: rings.append([bm.verts.new((r*math.cos(a), r*math.sin(a), z)) for a in (2*math.pi*i/seg for i in range(seg))] if r > 1e-5 else [bm.verts.new((0,0,z))])
    for A, B in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i+1) % seg
            f = [A[i], A[j], B[j], B[i]] if len(A) > 1 and len(B) > 1 else [A[0], B[j], B[i]] if len(A) == 1 else [A[i], A[j], B[0]]
            bm.faces.new(f)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return link(frombm(bm), m, loc=loc)
def ball(r, sub=4):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=min(sub, 3) if FLAT else sub, radius=r); return bm
def cube(size, bevel, sub=5):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts); bmesh.ops.bevel(bm, geom=bm.edges[:]+bm.verts[:], offset=bevel, segments=3, profile=.6, affect='EDGES')
    if not FLAT: bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
    return bm
def torus(R1, r, a=40, b=14):
    bm = bmesh.new(); g = [[bm.verts.new(((R1+r*math.cos(q))*math.cos(p), (R1+r*math.cos(q))*math.sin(p), r*math.sin(q))) for q in (2*math.pi*j/b for j in range(b))] for p in (2*math.pi*i/a for i in range(a))]
    for i in range(a):
        for j in range(b): bm.faces.new((g[i][j], g[(i+1)%a][j], g[(i+1)%a][(j+1)%b], g[i][(j+1)%b]))
    return bm
def tube(pts, rad, m, res=3, cyc=False):
    cu = bpy.data.curves.new('c', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = rad; cu.bevel_resolution = 1 if FLAT else res; cu.resolution_u = 3 if FLAT else 8; cu.use_fill_caps = True
    s = cu.splines.new('NURBS'); s.points.add(len(pts)-1); s.use_endpoint_u = True; s.order_u = 4; s.use_cyclic_u = cyc
    for p, q in zip(s.points, pts): p.co = (*q, 1)
    o = bpy.data.objects.new('t', cu); bpy.context.collection.objects.link(o); cu.materials.append(m); return o

def spin(): return (R.uniform(-.5,.5), R.uniform(-.5,.5), R.uniform(0, 6.28))
def disc(n, rad, gap=0.):
    """n points in a disc, spread out rather than clumped"""
    pts = []
    for _ in range(n):
        best, bd = None, -1
        for _ in range(12):
            a, r = R.uniform(0, 6.283), rad*math.sqrt(R.random()); p = (r*math.cos(a), r*math.sin(a))
            d = min(((p[0]-q[0])**2+(p[1]-q[1])**2 for q in pts), default=9)
            if d > bd: best, bd = p, d
        pts.append(best)
    return pts

# ---------- parts ----------
def bowl(m='brass', r=1.0, h=.5, loc=(0,0,0), foot=True, handles=False):
    t = .035*r
    p = [(0,.03),(r*.45,.03),(r*.5,0),(r*.56,.0),(r*.6,.05),(r*.82,h*.32),(r*.96,h*.72),(r*1.0,h),(r*1.025,h+.012),(r*1.03,h+.03),(r*1.0,h+.035),(r-t,h),(r*.92,h*.72),(r*.78,h*.36),(r*.55,.1),(0,.08)]
    lathe(p, M(m), loc=loc)
    if handles:
        for s in (-1, 1): tube([(loc[0]+s*r*.98, loc[1]-.2*r, loc[2]+h*.8),(loc[0]+s*r*1.2, loc[1]-.2*r, loc[2]+h*.95),(loc[0]+s*r*1.27, loc[1], loc[2]+h*1.0),(loc[0]+s*r*1.2, loc[1]+.2*r, loc[2]+h*.95),(loc[0]+s*r*.98, loc[1]+.2*r, loc[2]+h*.8)], .035*r, M(m))
def plate(m='cream', r=1.25, loc=(0,0,0)):
    lathe([(0,0),(r*.6,0),(r*.68,.02),(r*.95,.12),(r,.15),(r*1.005,.165),(r*.99,.172),(r*.93,.145),(r*.68,.055),(r*.6,.045),(0,.045)], M(m), loc=loc)
def leaf(r=1.3):
    bm = bmesh.new(); n = 60; g = []
    for i in range(n+1):
        t = i/n*2-1; w = .72*(1-abs(t)**3.2)*r+.02; row = []
        for j in range(17):
            s = j/8-1; row.append(bm.verts.new((t*r*1.28, s*w, .03+.05*abs(s)**.7-.03+.012*math.sin(t*40)*abs(s)+.02*noise.noise(Vector((t*3,s*3,1))))))
        g.append(row)
    for i in range(n):
        for j in range(16): bm.faces.new((g[i][j], g[i+1][j], g[i+1][j+1], g[i][j+1]))
    link(frombm(bm), M('leaf'), rot=(0,0,.35)); tube([(math.cos(.35)*x*r*1.26, math.sin(.35)*x*r*1.26, .03) for x in (-1,-.5,0,.5,1)], .02, M('lettuce'))
def board(r=1.25):
    bm = cube((r*2.3, r*1.7, .12), .04); link(frombm(bm), M('wood'), loc=(0,0,.06), rot=(0,0,.12))
def gravy(m, r=.9, z=.4, amp=.03, freq=4, loc=(0,0)):
    n = 24 if FLAT else 90; bm = bmesh.new(); s = Vector((R.uniform(0,50),)*3); g = {}
    if FLAT: # round, so a light mesh still meets the bowl cleanly
        rings = [[bm.verts.new((d*math.cos(a)+loc[0], d*math.sin(a)+loc[1], z+(amp if d < r else 0)*noise.fractal(Vector((d*math.cos(a), d*math.sin(a), 0))*freq+s, 1., 2., 3))) for a in (2*math.pi*k/40 for k in range(40))] for d in (r*i/9 for i in range(1, 10))]
        bm.faces.new(rings[0])
        for A, B in zip(rings, rings[1:]):
            for k in range(40): bm.faces.new((A[k], B[k], B[(k+1)%40], A[(k+1)%40]))
        return link(frombm(bm), M(m))
    for i in range(n+1):
        for j in range(n+1):
            x, y = (i/n*2-1)*r, (j/n*2-1)*r; d = math.hypot(x, y)
            if d > r*1.02: continue
            g[i,j] = bm.verts.new((x+loc[0], y+loc[1], z+amp*noise.fractal(Vector((x,y,0))*freq+s, 1., 2., 5)))
    for (i,j) in list(g):
        q = [(i,j),(i+1,j),(i+1,j+1),(i,j+1)]
        if all(k in g for k in q): bm.faces.new([g[k] for k in q])
    link(frombm(bm), M(m))
def pieces(kind, m, n, rad, z, size, sink=.3, squash=1., loc=(0,0), variants=5, amp=.12, dome=0.):
    if not n: return
    meshes = []
    for _ in range(min(variants, n)):
        if kind == 'cube': bm = cube((size, size*R.uniform(.85,1.1), size*.72), size*.09); wobble(bm, size*.05, 3/size*.6)
        elif kind == 'blob': bm = ball(size*.6, 4); bmesh.ops.scale(bm, vec=(R.uniform(1,1.35), R.uniform(.75,1), R.uniform(.65,.85)), verts=bm.verts); wobble(bm, size*.32, 1.7/size)
        elif kind == 'ball': bm = ball(size*.5, 4); wobble(bm, size*amp*.4, 2/size)
        elif kind == 'rough': bm = ball(size*.5, 5); wobble(bm, size*.3, 3.6/size)
        elif kind == 'square': bm = cube((size, size, size*.16), size*.04); wobble(bm, size*.12, 1.4/size)
        meshes.append(frombm(bm))
    for i, (x, y) in enumerate(disc(n, rad)):
        rot = spin() if kind != 'square' else (R.uniform(-.9,.9), R.uniform(-.9,.9), R.uniform(0,6))
        up = dome*(1-(x*x+y*y)/(rad*rad+1e-6)) + (LIFT if dome else 0)
        link(meshes[i % len(meshes)], M(m), loc=(x+loc[0], y+loc[1], z+up+size*(.5-sink)*squash), rot=rot, scale=(1,1,squash))
def grain(l=.085, w=.017):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1 if FLAT else 2, radius=1); bmesh.ops.scale(bm, vec=(l, w, w), verts=bm.verts)
    for v in bm.verts: v.co.z += .16*l*(1-(v.co.x/l)**2)
    return frombm(bm)
def mound(ms, r=.88, h=.34, z=.35, n=5200, l=.085, w=.0165, loc=(0,0), base=None, round_=False, lift=0.):
    """ms: [(material, weight, patchiness)]"""
    global LIFT; LIFT = lift
    if FLAT: n = int(n*.11); l *= 1.5; w *= 2.1
    f = lambda d: h*(1-(d/r)**2.3)
    bm = bmesh.new(); rings = 24; g = []
    for i in range(rings+1):
        d = r*i/rings; g.append([bm.verts.new((d*math.cos(a)+loc[0], d*math.sin(a)+loc[1], z+f(d)-.035+.02*noise.noise(Vector((d*math.cos(a)*5, d*math.sin(a)*5, 3))))) for a in (2*math.pi*k/40 for k in range(40))])
    for A, B in zip(g, g[1:]):
        for k in range(40): bm.faces.new((A[k], B[k], B[(k+1)%40], A[(k+1)%40]))
    link(frombm(bm), M(base or ms[0][0]))
    meshes = {}
    for m, _, _ in ms:
        me = grain(l, w) if not round_ else frombm(ball(w*1.6, 1 if FLAT else 2)); me.materials.append(M(m)); meshes[m] = me
    s = Vector((R.uniform(0,50),)*3)
    for _ in range(n):
        a, d = R.uniform(0, 6.283), r*math.sqrt(R.random()); x, y = d*math.cos(a), d*math.sin(a)
        best = max(ms, key=lambda q: q[1]+q[2]*noise.noise(Vector((x,y,hash(q[0]) % 97))*3+s)+R.uniform(0,.25))[0]
        link(meshes[best], None, loc=(x+loc[0], y+loc[1], z+f(d)+R.uniform(-.02,.03)), rot=(R.uniform(-.5,.5), R.uniform(-.55,.55)+d*.3, R.uniform(0,6.28)), scale=R.uniform(.85,1.12))
def herb(n=14, rad=.6, z=.5, size=.085, m='coriander', dome=0., loc=(0,0)):
    ms = []
    for _ in range(3):
        bm = bmesh.new(); k = 15; vs = [bm.verts.new((0,0,0))]; ring = []
        for i in range(k):
            a = 2*math.pi*i/k; q = 1+.38*math.cos(a*3)+.16*math.cos(a*9); ring.append(bm.verts.new((q*math.cos(a), q*math.sin(a), .35*math.sin(a*2+R.random())*.6+.1)))
        for i in range(k): bm.faces.new((vs[0], ring[i], ring[(i+1)%k]))
        bmesh.ops.scale(bm, vec=(size*.62,)*3, verts=bm.verts); ms.append(frombm(bm))
    for i, (x, y) in enumerate(disc(n, rad)): link(ms[i%3], M(m), loc=(x+loc[0], y+loc[1], z+(LIFT if dome else 0)+dome*(1-(x*x+y*y)/(rad*rad))+R.uniform(.0,.03)), rot=(R.uniform(-.5,.5), R.uniform(-.5,.5), R.uniform(0,6)), scale=R.uniform(.75,1.25))
def leaves(m, n, rad, z, L=.16, W=.05, dome=0.):
    bm = bmesh.new(); k = 8; c = []
    for i in range(k+1):
        t = i/k; w = W*math.sin(math.pi*min(t*1.05,1))**.8; c.append([bm.verts.new((L*(t-.5)*2*.5, s*w, .02*math.cos(t*5)+.025*abs(s))) for s in (-1,0,1)])
    for A, B in zip(c, c[1:]):
        for j in (0,1): bm.faces.new((A[j], B[j], B[j+1], A[j+1]))
    me = frombm(bm)
    for x, y in disc(n, rad): link(me, M(m), loc=(x, y, z+(LIFT if dome else 0)+dome*(1-(x*x+y*y)/(rad*rad))), rot=(R.uniform(-.4,.4), R.uniform(-.4,.4), R.uniform(0,6)), scale=R.uniform(.8,1.2))
def rings(n, rad, z, r=.12, t=.016, m='onion', dome=0., loc=(0,0)):
    me = frombm(torus(r, t, 28, 8))
    for x, y in disc(n, rad): link(me, M(m), loc=(x+loc[0], y+loc[1], z+(LIFT if dome else 0)+dome*(1-(x*x+y*y)/(rad*rad+.001))+.02), rot=(R.uniform(-.4,.4), R.uniform(-.4,.4), R.uniform(0,6)), scale=(R.uniform(.7,1.15), R.uniform(.6,1.1), 1.4))
def slices(m, n, rad, z, r=.15, t=.03, skin=None, dome=0., loc=(0,0)):
    for x, y in disc(n, rad):
        o = lathe([(0,0),(r*.96,0),(r,.008),(r,t-.008),(r*.96,t),(0,t)], M(m), seg=36, loc=(x+loc[0], y+loc[1], z+(LIFT if dome else 0)+dome*(1-(x*x+y*y)/(rad*rad+.001)))); o.rotation_euler = (R.uniform(-.5,.5), R.uniform(-.5,.5), 0)
        if skin: s = lathe([(r*1.0,.0),(r*1.03,.006),(r*1.03,t-.006),(r*1.0,t)], M(skin), seg=36, loc=o.location); s.rotation_euler = o.rotation_euler
def lemon(x, y, z, s=.24, rz=0.):
    bm = ball(s, 4)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=(0,0,0), plane_no=(0,1,.25), clear_outer=True); 
    e = [e for e in bm.edges if e.is_boundary]; bmesh.ops.holes_fill(bm, edges=e, sides=0)
    link(frombm(bm), M('lemon'), smooth=False, loc=(x,y,z), rot=(.2,0,rz))
def strands(m, n, rad, z, L=.2, t=.012, dome=0., curl=.5, loc=(0,0)):
    for x, y in disc(n, rad):
        a = R.uniform(0,6.28); zz = z+(LIFT if dome else 0)+dome*(1-(x*x+y*y)/(rad*rad+.001)); l = L*R.uniform(.6,1.2)
        pts = []; px, py = x+loc[0]-math.cos(a)*l/2, y+loc[1]-math.sin(a)*l/2
        for k in range(5): pts.append((px, py, zz+R.uniform(0,.05))); a += R.uniform(-curl,curl); px += math.cos(a)*l/4; py += math.sin(a)*l/4
        tube(pts, t, M(m), res=1)
def noodles(m='noodle', n=150, r=.82, z=.35, h=.32, t=.021):
    if FLAT: n = 46; t = .034
    gravy(m, r*.92, z+h*.25, .06, 3)
    for _ in range(n):
        a = R.uniform(0,6.28); d = r*math.sqrt(R.random())*.8; cx, cy = d*math.cos(a), d*math.sin(a); q = R.uniform(.15,.42); ph = R.uniform(0,6.28); turn = R.uniform(2.5,6.5); pts = []
        for k in range(11):
            u = ph+turn*k/10; x, y = cx+q*math.cos(u)*R.uniform(.9,1.1), cy+q*math.sin(u)*R.uniform(.9,1.1); e = math.hypot(x,y)
            if e > r: x, y, e = x*r/e, y*r/e, r
            pts.append((x, y, z+h*(1-(e/r)**2.2)+R.uniform(-.04,.05)))
        tube(pts, t, M(m), res=2)
def swirl(m='creamy', z=.45, r=.45, t=.022, turns=2.2):
    pts = [(r*(.15+.85*k/40)*math.cos(turns*6.283*k/40), r*(.15+.85*k/40)*math.sin(turns*6.283*k/40), z) for k in range(41)]; o = tube(pts, t, M(m)); o.scale.z = .35; o.location.z = z*.65-.004; 
    for k, q in enumerate(o.data.splines[0].points): q.radius = .5+.7*abs(math.sin(k*.45))
def sidebowl(x, y, fill, r=.34, m='steel', z0=.0, h=.24, top=None):
    bowl(m, r, h, loc=(x,y,z0)); gravy(fill, r*.93, z0+h*.82, .015, 9, loc=(x,y))
    if top: top(x, y, z0+h*.84)
def chilli(x, y, z, m='greenchilli', L=.55, rz=0.):
    pts = [(x+math.cos(rz)*L*(t-.5)-math.sin(rz)*.08*math.sin(t*3), y+math.sin(rz)*L*(t-.5)+math.cos(rz)*.08*math.sin(t*3), z) for t in (0,.25,.5,.75,1)]
    o = tube(pts, .035, M(m)); 
    for p, w in zip(o.data.splines[0].points, (.5,1.1,1,.7,.1)): p.radius = w
def bun(x, y, z, w=.72, h=.42, rz=0., tilt=0.):
    def half(top):
        bm = cube((w, w, h*(.62 if top else .34)), .13 if top else .07); wobble(bm, .018, 2)
        for v in bm.verts:
            q = math.hypot(v.co.x, v.co.y)/(w*.5); lim = .93+.24*(1-top*.35); 
            if q > lim: v.co.x *= lim/q; v.co.y *= lim/q
        if top:
            for v in bm.verts:
                k = max(0, 1-(max(abs(v.co.x), abs(v.co.y))/(w*.52))**4); v.co.z += (.13*k-.05*(1-k) if v.co.z > 0 else 0)
        me = frombm(bm); me.materials.append(M('bun')); me.materials.append(M('crumb'))
        for p in me.polygons:
            if (p.normal.z < -.7) == top and abs(p.normal.z) > .7 or (abs(p.normal.z) < .55 and (p.center.z < 0) == top): p.material_index = 1
        return me
    for top, dz in ((False, h*.17), (True, h*(.34+.62*.5)+.34)): link(half(top), None, loc=(x + (0.06*math.cos(rz) if top else 0), y, z+dz), rot=((tilt if top else 0), 0, rz))
def flatbread(m, r=.95, z=.1, t=.035, loc=(0,0), amp=.045, fold=None):
    n = 26 if FLAT else 64; bm = bmesh.new(); s = Vector((R.uniform(0,50),)*3); g = []
    for i in range(n+1):
        d = r*i/n; g.append([bm.verts.new((d*math.cos(a)*(1+.03*math.sin(a*3+1)), d*math.sin(a), amp*noise.fractal(Vector((d*math.cos(a), d*math.sin(a), 0))*2.4+s, 1.,2.,4))) for a in (2*math.pi*k/72 for k in range(72))])
    for A, B in zip(g, g[1:]):
        for k in range(72): bm.faces.new((A[k], B[k], B[(k+1)%72], A[(k+1)%72]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    if fold is not None:
        for v in bm.verts:
            q = v.co.x*math.cos(fold)+v.co.y*math.sin(fold)
            if q > 0: v.co -= Vector((math.cos(fold), math.sin(fold), 0))*2*q*.97; v.co.z = .11+.05*min(1,q*3)+v.co.z
            else: pass
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=t)
    link(frombm(bm), M(m), loc=(loc[0], loc[1], z))
def dosa(m='dosa', z=.17, r=.27, L=2.5, rz=.35, off=(0,.1)):
    n, k = (40, 44) if FLAT else (90, 110); bm = bmesh.new(); s = Vector((R.uniform(0,50),)*3); g = []
    for i in range(n+1):
        t = i/n; rr = r*(1+.12*math.sin(t*7)*.3); row = []; jag = .06*noise.noise(Vector((i,0,3)))
        for j in range(k+1):
            a = -1.3+j/k*(6.283*1.28); q = rr*(1-.13*j/k) + .014*noise.fractal(Vector((t*8, a*1.6, 0))+s, 1.,2.,4)
            x = (t-.5)*L + (.05*noise.noise(Vector((a*2,i>n/2,1))) if i in (0,n) else 0)
            row.append(bm.verts.new((x, q*math.cos(a)*1.12, q*math.sin(a)*.86+r*.86)))
        g.append(row)
    for i in range(n):
        for j in range(k): bm.faces.new((g[i][j], g[i+1][j], g[i+1][j+1], g[i][j+1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=.014)
    link(frombm(bm), M(m), loc=(off[0], off[1], z), rot=(0,0,rz))
    c, si = math.cos(rz), math.sin(rz)
    for e in (-1, 1): 
        for _ in range(9): 
            b = ball(R.uniform(.06,.11), 3); wobble(b, .03, 9); d = e*(L/2-R.uniform(-.06,.2)); y = R.uniform(-.13,.13); link(frombm(b), M('potato'), loc=(off[0]+c*d-si*y, off[1]+si*d+c*y, z+.12+R.uniform(0,.16)))
def drumstick(x, y, z, rz, s=1., m='chicken'):
    p = [(0,-.42),(.1,-.4),(.2,-.26),(.235,-.08),(.2,.1),(.12,.26),(.07,.36),(.05,.4)]; o = lathe([(a*s,b*s) for a,b in p], M(m), seg=40, loc=(x,y,z)); bm = bmesh.new(); bm.from_mesh(o.data); wobble(bm, .05*s, 5); bm.to_mesh(o.data); bm.free(); o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons))
    e = Euler((math.pi/2-.18, 0, rz)); o.rotation_euler = e; b = lathe([(0,.36*s),(.04*s,.38*s),(.036*s,.58*s),(.06*s,.62*s),(.055*s,.67*s),(0,.69*s)], M('eggwhite'), seg=24, loc=(x,y,z)); b.rotation_euler = e
def egg(x, y, z, rot, s=.2):
    bm = ball(s, 4)
    for v in bm.verts: v.co.x *= 1.3-.1*(v.co.x/s)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=(0,0,0), plane_no=(0,0,1), clear_outer=True); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    link(frombm(bm), M('eggwhite'), smooth=False, loc=(x,y,z), rot=rot)
    b = ball(s*.58, 3); bmesh.ops.scale(b, vec=(1,1,.28), verts=b.verts); link(frombm(b), M('yolk'), loc=(x,y,z), rot=rot)
def prawn(x, y, z, rz, s=.27, m='prawn'):
    pts = [(math.cos(t)*s, math.sin(t)*s, 0) for t in [k*.42-.4 for k in range(11)]]; o = tube(pts, .1, M(m)); 
    for i, p in enumerate(o.data.splines[0].points): p.radius = (.85,1.05,1.1,1.08,1.0,.93,.85,.74,.6,.44,.22)[i] * (1+.09*(i%2))
    o.location = (x,y,z); o.rotation_euler = (R.uniform(-.35,.35), R.uniform(-.35,.35), rz)
    for i in range(1, 9): # shell segments
        a = i*.42-.4; q = link(frombm(torus(.1*[.85,1.05,1.1,1.08,1.0,.93,.85,.74,.6][i]*.99, .013, 24, 8)), M('crab')); q.parent = o; q.location = pts[i]; q.rotation_euler = (math.pi/2, 0, a)
    t = pts[-1]; me = frombm(ball(.07, 3)); 
    for d in (-.5,.5): q = link(me, M(m), loc=(0,0,0), scale=(1.5,.65,.25)); q.parent = o; q.location = (t[0]*1.06, t[1]*1.06-.04, 0); q.rotation_euler = (0,0,3.9+d)

DISHES = {}
def dish(name):
    def w(f): DISHES[name] = f; return f
    return w
def curry(v, g, fill=None, z=.42, **k): bowl(v, 1.0, .52, **k); gravy(g, .93 if z > .4 else .86, z, .028, 4); fill and fill()
def biryani(topping, v='copper', herbs=True):
    bowl(v, 1.0, .55, handles=True); mound([('rice',.6,.5),('saffron',.45,.7),('spicedrice',.38,.7)], .87, .4, .43)
    topping(); strands('friedonion', 26, .72, .52, .17, .012, .3, 1.1)
    if herbs: herb(16, .7, .52, .1, dome=.3); pieces('ball','cashew', 5, .55, .5, .1, dome=.28); leaves('bay', 2, .6, .55, .34, .07, .26)

dish('hyderabadi-chicken-biryani')(lambda: biryani(lambda: (drumstick(-.12,-.18,.86,.9,.95), drumstick(.32,.2,.84,-2.2,.85), pieces('blob','chicken',3,.5,.62,.26,dome=.16))))
dish('mutton-biryani')(lambda: biryani(lambda: pieces('blob','mutton',8,.6,.6,.3,dome=.2), 'brass'))
dish('egg-biryani')(lambda: biryani(lambda: (egg(-.3,-.2,.86,(.35,-.2,.6)), egg(.28,-.12,.86,(.3,.3,2.2)), egg(0,.36,.84,(-.1,.1,4.)))))
dish('paneer-biryani')(lambda: biryani(lambda: pieces('cube','paneerred',9,.62,.6,.23,dome=.2), 'brass'))
dish('veg-dum-biryani')(lambda: biryani(lambda: (pieces('cube','carrot',14,.7,.6,.14,dome=.27), pieces('ball','pea',34,.75,.6,.085,dome=.32), pieces('blob','potato',7,.6,.62,.22,dome=.2), pieces('cube','bean',0,.1,.1,.1))))
dish('butter-chicken')(lambda: curry('copper','makhani', lambda: (pieces('blob','chicken',7,.62,.4,.34,.35), swirl(z=.455,r=.5), herb(9,.45,.52,.1), leaves('bay',1,.3,.5,.3,.06)), handles=True))
dish('rogan-josh')(lambda: curry('iron','red', lambda: (pieces('blob','mutton',8,.62,.4,.34,.35), herb(9,.6,.52,.09), strands('friedonion',9,.5,.5,.18,.012,0,1)), handles=True))
dish('dal-makhani')(lambda: curry('copper','dal', lambda: (pieces('ball','bean',70,.84,.4,.075,.35), swirl(z=.455,r=.55,t=.024), pieces('cube','butter',1,.05,.45,.17), herb(5,.6,.47,.08))))
dish('kadai-paneer')(lambda: curry('iron','red', lambda: (pieces('cube','paneer',10,.68,.4,.27,.25), pieces('square','capsicum',9,.7,.47,.24,.2), pieces('square','tomato',5,.65,.47,.2,.2), herb(9,.6,.55,.09)), handles=True))
dish('paneer-butter-masala')(lambda: curry('brass','makhani', lambda: (pieces('cube','paneer',11,.68,.4,.27,.3), swirl(z=.45,r=.45), herb(8,.5,.55,.09)), handles=True))
@dish('chole-bhature')
def _():
    plate('steel',1.45)
    for x,y,s in ((-.48,.35,1.),(.12,.62,.88)):
        bm = ball(.56*s,5); bmesh.ops.scale(bm, vec=(1.1,1,.5), verts=bm.verts); wobble(bm,.05,2.4); link(frombm(bm), M('bhatura'), loc=(x,y,.33+(.12 if s<1 else 0)), rot=(.12,-.1,x))
    sidebowl(.45,-.42,'chole',.58,'copper',.06,.34); pieces('ball','chickpea',30,.45,.35,.12,.25,loc=(.45,-.42)); herb(6,.35,.45,.09,loc=(.45,-.42))
    rings(4,.2,.13,.16,loc=(-.62,-.55)); lemon(-.95,-.25,.16,.16,.5); chilli(-.5,-.95,.13,rz=.2)
@dish('aloo-paratha')
def _():
    plate('steel',1.4)
    for i in range(3): flatbread('paratha',.98,.1+.07*i,.04,(-.12+.04*i,.08*i))
    pieces('cube','butter',1,.02,.29,.24,loc=(-.1,.15)); sidebowl(.82,-.62,'coconut',.32,'steel',.08); sidebowl(.2,-.98,'redchutney',.24,'steel',.08,.18); herb(3,.2,.36,.09,loc=(-.3,.3))
dish('jeera-rice')(lambda: (bowl('brass',1.,.5), mound([('rice',1,0)],.87,.4,.4,lift=.085), strands('cumin',70,.8,.44,.06,.008,.33,.1), herb(8,.4,.46,.1,dome=.32), leaves('bay',1,.2,.8,.34,.07)))
@dish('idli-sambar')
def _():
    leaf(1.35)
    for x,y,z in ((-.55,.28,.2),(.02,.42,.2),(-.28,-.18,.22),(-.27,.2,.42)):
        o = lathe([(0,-.12),(.18,-.115),(.31,-.055),(.345,0),(.31,.05),(.18,.1),(0,.115)], M('idli'), loc=(x,y,z)); 
        if z>.3: o.rotation_euler=(.12,.1,0)
    sidebowl(.68,-.3,'sambar',.42,'steel',.04,.3,lambda x,y,z:(pieces('cube','carrot',4,.25,z,.09,loc=(x,y)),herb(4,.25,z+.02,.09,loc=(x,y)),leaves('curryleaf',0,1,1)))
    sidebowl(.62,.5,'coconut',.27,'steel',.04,.2,lambda x,y,z:(pieces('ball','mustard',12,.17,z,.02,loc=(x,y)),))
    sidebowl(-.05,-.72,'redchutney',.22,'steel',.04,.17); herb(2,.1,.55,.1,loc=(-.27,.2))
def dosaplate(m, extra):
    leaf(1.42); dosa(m); sidebowl(.1,-.55,'sambar',.33,'steel',.04,.25,lambda x,y,z: herb(4,.2,z,.08,loc=(x,y))); sidebowl(.78,-.38,'coconut',.25,'steel',.04,.19,lambda x,y,z: pieces('ball','mustard',10,.15,z,.02,loc=(x,y))); extra()
dish('masala-dosa')(lambda: dosaplate('dosa', lambda: sidebowl(-.5,-.62,'greenchutney',.23,'steel',.04,.18)))
dish('mysore-masala-dosa')(lambda: dosaplate('dosared', lambda: sidebowl(-.5,-.62,'redchutney',.23,'steel',.04,.18)))
@dish('medu-vada')
def _():
    plate('steel',1.35)
    for x,y,z,r in ((-.5,.22,.2,(0,0,0)),(.1,.48,.2,(0,0,1)),(-.12,-.02,.42,(.5,.15,0)),(-.62,-.42,.2,(0,0,2))):
        bm = torus(.23,.155,64,28); bmesh.ops.scale(bm, vec=(1,1,.82), verts=bm.verts); wobble(bm,.05,7); link(frombm(bm), M('vada'), loc=(x,y,z), rot=r)
    sidebowl(.6,-.38,'sambar',.4,'steel',.06,.28,lambda x,y,z: herb(4,.25,z,.09,loc=(x,y))); sidebowl(-.02,-.8,'coconut',.26,'steel',.06,.19)
dish('lemon-rice')(lambda: (bowl('cream',1.,.45), mound([('lemonrice',1,0)],.87,.4,.35,lift=.085), pieces('ball','peanut',30,.75,.38,.075,.2,dome=.33), leaves('curryleaf',9,.7,.42,.2,.05,.33), pieces('ball','mustard',50,.8,.36,.022,dome=.34), strands('redchilli',4,.5,.45,.22,.025,.3,.4), lemon(.55,-.45,.55,.2,.6)))
dish('rava-upma')(lambda: (bowl('teal',1.,.45), mound([('upma',1,0)],.87,.42,.34,6500,.03,.02,round_=True,lift=.085), pieces('cube','carrot',22,.75,.38,.06,.2,dome=.36), pieces('ball','pea',18,.75,.38,.065,.2,dome=.36), pieces('ball','cashew',8,.6,.38,.1,.2,dome=.36), leaves('curryleaf',7,.6,.42,.18,.045,.34), herb(5,.4,.42,.09,dome=.34)))
dish('chettinad-chicken')(lambda: curry('clay','brown', lambda: (pieces('blob','chicken',8,.64,.4,.34,.3), leaves('curryleaf',12,.7,.52,.2,.05), strands('redchilli',4,.5,.53,.28,.03,0,.4), pieces('ball','mustard',30,.7,.42,.025), herb(4,.5,.55,.08))))
dish('chilli-paneer')(lambda: curry('teal','soyglaze', lambda: (pieces('cube','paneerred',14,.7,.36,.27,.1,dome=.12), pieces('square','capsicum',10,.72,.45,.24,.2,dome=.1), pieces('square','onion',7,.68,.45,.2,.2,dome=.1), strands('greenchilli',6,.6,.6,.12,.02,.08,.3)), z=.34))
dish('kung-pao-chicken')(lambda: curry('stone','soyglaze', lambda: (pieces('blob','chicken',15,.7,.36,.24,.1,dome=.14), pieces('ball','peanut',26,.72,.46,.085,.1,dome=.12), strands('redchilli',9,.62,.52,.26,.032,.1,.5), strands('capsicum',14,.7,.52,.07,.02,.1,.1)), z=.34))
dish('veg-manchurian')(lambda: curry('stone','soyglaze', lambda: (pieces('rough','fritter',13,.68,.36,.32,.15,dome=.12), strands('capsicum',26,.72,.53,.06,.017,.12,.1), pieces('cube','carrot',10,.6,.5,.05,dome=.12)), z=.34))
def fried(rice, extra, v='stone'): bowl(v,1.,.45); mound([(rice,1,0)],.87,.4,.35,lift=.085); pieces('cube','carrot',26,.78,.38,.055,.2,dome=.34); pieces('ball','pea',18,.78,.38,.06,.2,dome=.34); strands('capsicum',26,.75,.42,.055,.015,.34,.1); extra()
dish('egg-fried-rice')(lambda: fried('friedrice', lambda: pieces('blob','scramble',26,.78,.38,.2,.2,dome=.33), 'teal'))
dish('schezwan-fried-rice')(lambda: fried('redrice', lambda: strands('redchilli',7,.6,.44,.22,.026,.32,.4)))
dish('veg-hakka-noodles')(lambda: (bowl('stone',1.,.45), noodles(), strands('carrot',20,.75,.46,.28,.017,.28,.4), strands('capsicum',18,.75,.46,.26,.02,.28,.4), strands('onion',12,.7,.46,.26,.018,.28,.5), herb(5,.5,.5,.08,dome=.26)))
@dish('bhel-puri')
def _():
    bowl('clay',1.,.45); mound([('puffed',1,0)],.87,.4,.35,1500,.05,.03,round_=False); pieces('cube','tomato',18,.75,.4,.08,.2,dome=.44); pieces('cube','onion',20,.75,.4,.07,.2,dome=.44); pieces('ball','peanut',14,.7,.4,.075,.2,dome=.44)
    strands('sev',170 if not FLAT else 40,.7,.44,.2,.009,.46,.9); pieces('ball','pomegranate',26,.7,.44,.05,dome=.45); herb(14,.6,.47,.09,dome=.45)
@dish('chicken-kathi-roll')
def _():
    board()
    for y,z,rz in ((-.32,.38,.12),(.38,.38,.12)):
        pts = 40; o = lathe([(0,-.98),(.2,-.98),(.255,-.95),(.26,0),(.25,.9),(.235,.95),(.21,.93),(.2,.7),(0,.7)], M('paratha'), loc=(0,y,z)); bm=bmesh.new(); bm.from_mesh(o.data); wobble(bm,.03,4); bm.to_mesh(o.data); bm.free(); o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons)); o.rotation_euler=(0,math.pi/2,rz)
        e=(math.cos(rz)*.9, y+math.sin(rz)*.9)
        for m,k,s in (('chicken',6,.2),('onion',5,.1),('capsicum',5,.1),('lettuce',3,.13)):
            for _ in range(k): b=ball(s*.55,3); wobble(b,s*.2,8); link(frombm(b),M(m),loc=(e[0]+R.uniform(-.08,.12),e[1]+R.uniform(-.14,.14),z+R.uniform(-.12,.15)))
        w = lathe([(.272,-1.0),(.278,-.5),(.277,-.02),(.27,-.02),(.265,-1.0)], M('creamy'), loc=(0,y,z)); w.rotation_euler=(0,math.pi/2,rz)
    sidebowl(-.2,-.85,'greenchutney',.22,'steel',.12,.17); rings(3,.15,.14,.13,loc=(.7,-.8)); lemon(.35,-.82,.2,.13,.4)
def pavs(fill, n=2):
    board()
    for i in range(n):
        x,y = (-.52,.16) if i==0 else (.5,.02); bun(x,y,.12,.78,.44,.15 if i==0 else -.2,-.12); fill(x,y)
@dish('vada-pav')
def _():
    def f(x,y):
        bm=ball(.3,5); bmesh.ops.scale(bm,vec=(1.05,1.05,.68),verts=bm.verts); wobble(bm,.05,6); link(frombm(bm),M('fritter'),loc=(x,y-.1,.42)); gravy('greenchutney',.32,.29,.02,6,loc=(x,y-.05))
    pavs(f); chilli(0,-.72,.17,rz=.1); pieces('ball','redchutney',26,.17,.12,.05,loc=(.72,-.74)); chilli(-.5,-.78,.17,rz=-.3,L=.45)
@dish('dabeli')
def _():
    def f(x,y):
        bm=ball(.33,4); bmesh.ops.scale(bm,vec=(1.05,1.05,.45),verts=bm.verts); wobble(bm,.05,6); link(frombm(bm),M('bhaji'),loc=(x,y-.08,.4)); pieces('ball','peanut',9,.32,.42,.075,loc=(x,y-.14)); pieces('ball','pomegranate',16,.36,.42,.055,loc=(x,y-.12)); strands('sev',24,.36,.43,.16,.008,0,.9,loc=(x,y-.12))
    pavs(f); sidebowl(.1,-.78,'redchutney',.2,'steel',.12,.16); pieces('ball','pomegranate',7,.18,.14,.05,loc=(-.6,-.75))
@dish('pav-bhaji')
def _():
    plate('steel',1.45); sidebowl(-.35,.1,'bhaji',.72,'iron',.06,.3); pieces('cube','butter',1,.02,.36,.2,loc=(-.35,.15)); herb(9,.5,.36,.09,loc=(-.35,.1)); pieces('ball','pea',9,.5,.32,.07,loc=(-.35,.1))
    bun(.72,.5,.07,.58,.36,.3); bun(.82,-.25,.07,.58,.36,-.15); pieces('cube','onion',22,.2,.1,.07,loc=(.22,-.85)); lemon(-.35,-.9,.18,.16,.3)
@dish('pani-puri')
def _():
    plate('brass',1.4)
    for i in range(7):
        a=i*.9+.35; x,y=(.72*math.cos(a)-.1,.72*math.sin(a)+.1) if i<6 else (-.1,.1)
        bm=ball(.25,5); wobble(bm,.03,5); bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,.17),plane_no=(R.uniform(-.2,.2),-.2,1),clear_outer=True); bmesh.ops.solidify(bm,geom=bm.faces[:],thickness=.012); link(frombm(bm),M('puri'),loc=(x,y,.29)); pieces('blob','potato',3,.08,.36,.12,loc=(x,y)); pieces('ball','chickpea',3,.1,.43,.08,loc=(x,y)); strands('sev',7,.1,.47,.11,.007,0,.9,loc=(x,y)); herb(2,.07,.5,.07,loc=(x,y))
    sidebowl(.82,-.72,'greenchutney',.34,'steel',.08,.3)
dish('grilled-chicken-bowl')(lambda: (bowl('cream',1.,.45), gravy('lettuce',.92,.34,.09,5), mound([('quinoa',1,0)],.45,.2,.36,1800,.03,.018,loc=(-.42,.3),round_=True), [link(_slab(.62,.24,.13),M('grilled'),loc=(.02+i*.17,-.12-i*.1,.5+i*.015),rot=(.35,.1,.65)) for i in range(4)], slices('cucumber',5,.25,.4,.17,.03,'cukeskin',loc=(-.5,-.38)), pieces('ball','tomato',5,.24,.42,.2,.2,loc=(.45,.52)), pieces('ball','corn',26,.24,.42,.07,.2,loc=(.02,.66)), herb(6,.5,.55,.08)))
def _slab(a,b,c): bm=cube((a,b,c),.05); wobble(bm,.03,4); return frombm(bm)
dish('millet-khichdi')(lambda: (bowl('clay',1.,.45), mound([('millet',1,0)],.88,.25,.37,5200,.03,.021,round_=True,lift=.085), pieces('ball','pea',14,.7,.38,.065,.2,dome=.2), pieces('cube','carrot',14,.7,.38,.06,.2,dome=.2), pieces('cube','butter',1,.02,.6,.16), pieces('ball','cumin',20,.7,.38,.02,dome=.22), herb(9,.55,.42,.1,dome=.2)))
dish('paneer-tikka-salad')(lambda: (bowl('stone',1.,.42), gravy('lettuce',.94,.32,.11,5), herb(26,.8,.38,.3,'lettuce',dome=.1), pieces('cube','paneerred',10,.6,.42,.27,.1,dome=.1), slices('cucumber',7,.72,.42,.16,.03,'cukeskin',dome=.06), pieces('ball','tomato',6,.68,.42,.19,.1,dome=.06), rings(6,.6,.5,.16,dome=.1), pieces('ball','corn',14,.6,.46,.06,dome=.1), herb(6,.5,.62,.08)))
dish('quinoa-salad')(lambda: (bowl('teal',1.,.45), mound([('quinoa',1,0)],.87,.34,.36,6500,.03,.017,round_=True,lift=.085), pieces('cube','cucumber',16,.75,.4,.1,.2,dome=.27), pieces('ball','tomato',7,.68,.4,.17,.25,dome=.24), pieces('ball','pomegranate',30,.75,.41,.055,.2,dome=.28), pieces('blob','walnut',8,.65,.4,.15,.2,dome=.27), herb(14,.7,.45,.1,dome=.28)))
dish('sprouts-chaat')(lambda: (bowl('brass',1.,.45), mound([('sprout',1,0)],.87,.34,.36,700 if not FLAT else 2600,.05,.042,round_=True), strands('creamy',46,.75,.44,.14,.011,.37,1.2), pieces('cube','tomato',14,.72,.42,.08,.2,dome=.37), pieces('cube','onion',16,.72,.42,.07,.2,dome=.37), pieces('ball','pomegranate',22,.7,.43,.055,dome=.37), herb(12,.65,.47,.1,dome=.37), lemon(.5,-.5,.56,.19,.6)))
@dish('chocolate-brownie')
def _():
    plate('stone',1.3)
    for x,y,z,r in ((-.28,.12,.24,.3),(.42,.22,.24,-.2)): bm=cube((.72,.72,.34),.035); wobble(bm,.03,5); link(frombm(bm),M('brownie'),loc=(x,y,z),rot=(0,0,r))
    bm=ball(.31,5); wobble(bm,.045,6); link(frombm(bm),M('icecream'),loc=(.05,.2,.63))
    for i in range(6): a=i*1.05; tube([(.05,.2,.94),(.05+.2*math.cos(a),.2+.2*math.sin(a),.87),(.05+.31*math.cos(a),.2+.31*math.sin(a),.68),(.05+.34*math.cos(a),.2+.34*math.sin(a),.5+R.uniform(-.06,.08))],.035,M('choc'))
    tube([(-.95+.24*k,-.62+.13*(-1)**k,.075) for k in range(9)],.022,M('choc')); pieces('blob','walnut',7,.5,.08,.13,loc=(-.1,-.6))
dish('fruit-custard')(lambda: (bowl('cream',1.,.5), gravy('custard',.94,.42,.012,3), pieces('ball','grape',9,.7,.38,.19,.25), pieces('cube','mango',11,.72,.39,.18,.25), pieces('cube','apple',9,.7,.39,.16,.25), pieces('ball','pomegranate',34,.75,.42,.06,.2), herb(3,.2,.56,.13,'coriander')))
@dish('gulab-jamun')
def _():
    bowl('brass',1.,.45); gravy('syrup',.85,.28,.006,3)
    for x,y,z in ((-.42,-.2,.38),(.12,-.44,.38),(.5,.05,.38),(.12,.42,.38),(-.4,.32,.38),(.05,0,.62)): bm=ball(.255,5); wobble(bm,.012,4); link(frombm(bm),M('gulab'),loc=(x,y,z),rot=spin())
    strands('pista',34,.5,.6,.05,.011,.28,.2); strands('almond',10,.4,.64,.08,.012,.25,.2); strands('saffronthread',8,.4,.7,.1,.004,.2,.8)
@dish('peanut-chikki')
def _():
    plate('clay',1.3)
    for x,y,z,r in ((-.4,.25,.16,.2),(.35,.35,.16,-.15),(-.05,-.35,.16,.1),(.12,.12,.37,.55)):
        bm=cube((.72,.62,.14),.03); wobble(bm,.02,5); link(frombm(bm),M('jaggery'),loc=(x,y,z),rot=(0,0,r))
        for _ in range(34): u,v=R.uniform(-.32,.32),R.uniform(-.27,.27); b=ball(.05,3); bmesh.ops.scale(b,vec=(1.25,.9,.75),verts=b.verts); link(frombm(b),M('peanut'),loc=(x+u*math.cos(r)-v*math.sin(r),y+u*math.sin(r)+v*math.cos(r),z+.075),rot=spin())
    pieces('ball','peanut',9,.3,.08,.095,loc=(.72,-.55))
@dish('rasmalai')
def _():
    bowl('brass',1.,.42); gravy('rabri',.89,.31,.01,3)
    for x,y in ((-.38,-.22),(.36,-.3),(.42,.34),(-.3,.42)): bm=ball(.31,5); bmesh.ops.scale(bm,vec=(1,1,.42),verts=bm.verts); wobble(bm,.025,5); link(frombm(bm),M('rasmalai'),loc=(x,y,.35)); strands('pista',9,.17,.475,.06,.011,0,.2,loc=(x,y)); strands('saffronthread',4,.16,.485,.12,.005,0,.8,loc=(x,y)); strands('almond',3,.14,.48,.09,.012,0,.2,loc=(x,y))
    strands('pista',10,.8,.33,.05,.01); strands('saffronthread',14,.8,.325,.12,.004,0,.8)
dish('prawn-curry')(lambda: curry('clay','coastal', lambda: ([prawn(x,y,.46,R.uniform(0,6)) for x,y in disc(8,.56)], leaves('curryleaf',9,.72,.45,.2,.05), swirl(z=.435,r=.6,t=.014,turns=1.4), strands('redchilli',3,.5,.47,.26,.027,0,.4), herb(5,.6,.5,.09))))
@dish('crab-masala')
def _():
    curry('iron','red', None, handles=True)
    for x,y,s,r in ((-.2,.12,1.,.4),(.42,-.22,.8,2.6)):
        bm=ball(.33*s,5); bmesh.ops.scale(bm,vec=(1.25,.9,.45),verts=bm.verts); wobble(bm,.03,6); link(frombm(bm),M('crab'),loc=(x,y,.55),rot=(.15,.1,r))
        for side in (-1,1):
            for k in range(4): a=r+(0 if side>0 else math.pi)+(k-1.5)*.36; tube([(x+.33*s*math.cos(a),y+.3*s*math.sin(a),.54),(x+.55*s*math.cos(a+.1*side),y+.5*s*math.sin(a+.1*side),.72),(x+.74*s*math.cos(a+.25*side),y+.68*s*math.sin(a+.25*side),.5)],.035*s,M('crab'))
            a=r+(1.05 if side>0 else math.pi-1.05); c=(x+.52*s*math.cos(a),y+.5*s*math.sin(a),.62); tube([(x+.28*s*math.cos(a),y+.26*s*math.sin(a),.56),(x+.42*s*math.cos(a),y+.4*s*math.sin(a),.66),c],.05*s,M('crab')); b=ball(.12*s,4); bmesh.ops.scale(b,vec=(1.6,.8,.7),verts=b.verts); link(frombm(b),M('crab'),loc=c,rot=(0,0,a+.5*side)); tube([c,(c[0]+.17*s*math.cos(a),c[1]+.17*s*math.sin(a),.66),(c[0]+.25*s*math.cos(a+.5*side),c[1]+.25*s*math.sin(a+.5*side),.64)],.035*s,M('crab'))
    leaves('curryleaf',8,.7,.47,.2,.05); herb(8,.65,.5,.09); strands('onion',6,.6,.48,.2,.014,0,1)
@dish('fish-fry')
def _():
    leaf(1.35)
    for x,y,z,r in ((-.42,.25,.2,.5),(.32,.3,.2,.35),(-.05,-.12,.38,.65)):
        bm=ball(.4,5)
        for v in bm.verts: v.co.x*=1.45; v.co.y*=.78*(1-.22*v.co.x); v.co.z*=.32
        wobble(bm,.055,7); link(frombm(bm),M('fish'),loc=(x,y,z),rot=(.05,-.1,r))
    leaves('curryleaf',9,.55,.44,.2,.05); rings(5,.24,.08,.16,loc=(.72,-.42)); lemon(.05,-.68,.16,.17,.4); lemon(-.42,-.6,.16,.16,-.5); herb(4,.4,.5,.09)
@dish('veg-thali')
def _():
    plate('steel',1.6); mound([('rice',1,0)],.42,.24,.06,1700,.07,.014,loc=(0,-.1)); herb(2,.1,.32,.08,loc=(0,-.1))
    sidebowl(-.86,.42,'sambar',.31,'steel',.07,.22,lambda x,y,z: herb(3,.18,z,.08,loc=(x,y))); sidebowl(-.28,.94,'coastal',.31,'steel',.07,.22,lambda x,y,z: pieces('cube','paneer',4,.18,z-.03,.13,loc=(x,y))); sidebowl(.42,.9,'greenchutney',.31,'steel',.07,.22,lambda x,y,z: pieces('ball','pea',9,.2,z-.02,.08,loc=(x,y))); sidebowl(.95,.35,'coconut',.31,'steel',.07,.22); sidebowl(-.98,-.3,'rabri',.27,'steel',.07,.2,lambda x,y,z: strands('pista',6,.12,z,.05,.01,loc=(x,y)))
    flatbread('paratha',.46,.12,.025,(.62,-.55),.03); flatbread('paratha',.46,.17,.025,(.72,-.42),.03); pieces('blob','potato',8,.22,.08,.16,loc=(-.5,-.88)); lemon(.0,-1.02,.16,.12,.2)

# ---------- scene ----------
def reset():
    global LIFT; LIFT = 0.; MATS.clear(); bpy.ops.wm.read_factory_settings(use_empty=True)
def stage(size, samples):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; c = s.cycles; c.samples = samples; c.use_adaptive_sampling = True; c.adaptive_threshold = .03; c.use_denoising = True; c.max_bounces = 6; c.device = 'CPU'
    s.render.film_transparent = True; s.render.resolution_x = s.render.resolution_y = size; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
    s.view_settings.view_transform = 'AgX'
    for look in ('AgX - Punchy', 'Punchy'):
        try: s.view_settings.look = look; break
        except TypeError: pass
    s.view_settings.exposure = .85
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (1,.9,.78,1); bg.inputs[1].default_value = .42
    def area(loc, e, sz, col):
        l = bpy.data.lights.new('l','AREA'); l.energy = e; l.size = sz; l.color = col; o = bpy.data.objects.new('l', l); bpy.context.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector((0,0,.3))-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    area((-3.2,2.8,4.), 330, 1.7, (1,.93,.82)); area((3.8,1.5,2.4), 90, 2.5, (1,.82,.62)); area((.5,-4,3.), 60, 3, (.95,.97,1))
    cam = bpy.data.cameras.new('c'); cam.lens = 85; o = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(o); s.camera = o; bpy.context.view_layer.update()
    pts = [ob.matrix_world @ Vector(b) for ob in s.objects if ob.type in ('MESH','CURVE') for b in ob.bound_box]
    d = Vector((0,-1.02,1.18)).normalized(); target = Vector((0,0,.22)); o.rotation_euler = (-d).to_track_quat('-Z','Y').to_euler(); o.location = target+d*10; bpy.context.view_layer.update()
    inv = o.matrix_world.inverted(); q = [inv @ p for p in pts]; f = max(max(abs(p.x), abs(p.y))/-p.z for p in q); cam.angle = 2*math.atan(f*1.03)

if __name__ == '__main__':
    mode, out, names = sys.argv[1], sys.argv[2], sys.argv[3:]; os.makedirs(out, exist_ok=True)
    if mode == 'render':
        size, samples = int(os.environ.get('SIZE', 720)), int(os.environ.get('SAMPLES', 72))
        for n in names or DISHES:
            R.seed(n); reset(); DISHES[n](); stage(size, samples); bpy.context.scene.render.filepath = os.path.join(out, n+'.png'); bpy.ops.render.render(write_still=True); print('done', n, flush=True)
    else:
        FLAT = True
        for n in names or ['hyderabadi-chicken-biryani','masala-dosa','paneer-butter-masala','gulab-jamun','vada-pav','veg-hakka-noodles','idli-sambar']:
            R.seed(n); reset(); DISHES[n]()
            for o in list(bpy.context.scene.objects): o.select_set(True)
            bpy.context.view_layer.objects.active = bpy.context.scene.objects[0]; bpy.ops.object.convert(target='MESH'); bpy.ops.object.make_single_user(object=True, obdata=True); bpy.ops.object.join()
            o = bpy.context.object; o.name = n; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); print(n, len(o.data.polygons), flush=True)
            bpy.ops.export_scene.gltf(filepath=os.path.join(out, n+'.glb'), export_format='GLB', export_apply=True, export_texcoords=False, export_yup=True)
