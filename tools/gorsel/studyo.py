"""Ortak Blender stüdyosu: ışık, kamera, malzeme ve çizim. mockup.py ve sahne.py kullanır. 1 birim = 10 cm."""
import math, os
import bpy, bmesh
from mathutils import Vector


def sifirla(w=1400, h=1400, ornek=160, saydam=True, pozlama=0.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'; c = s.cycles
    p = bpy.context.preferences.addons['cycles'].preferences
    for tur in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
        try: p.compute_device_type = tur
        except TypeError: continue
        p.get_devices(); kart = [d for d in p.devices if d.type == tur]
        if kart:
            for d in p.devices: d.use = d.type == tur
            c.device = 'GPU'; break
    c.samples = ornek; c.use_denoising = True; c.use_adaptive_sampling = True; c.adaptive_threshold = .008
    try: c.denoiser = 'OPENIMAGEDENOISE'
    except TypeError: pass
    c.max_bounces = 10; c.transparent_max_bounces = 24; c.sample_clamp_indirect = 6; c.caustics_reflective = False; c.caustics_refractive = False
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.render.film_transparent = saydam; s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'; s.view_settings.exposure = pozlama
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'; s.render.image_settings.color_depth = '8'
    return s


def srgb(h):
    h = h.lstrip('#'); v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in v) + (1,)


def dunya(renk='#ffffff', guc=.5):
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True
    b = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    b.inputs[0].default_value = srgb(renk); b.inputs[1].default_value = guc


def bak(o, hedef):
    o.rotation_euler = (Vector(hedef) - o.location).to_track_quat('-Z', 'Y').to_euler()


def isik(ad, yer, hedef, en, boy, guc, renk='#ffffff', yayilma=180):
    l = bpy.data.lights.new(ad, 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y, l.energy = en, boy, guc; l.color = srgb(renk)[:3]; l.spread = math.radians(yayilma)
    o = bpy.data.objects.new(ad, l); bpy.context.collection.objects.link(o); o.location = yer; bak(o, hedef); return o


def kamera(yer, hedef, odak=100):
    c = bpy.data.cameras.new('k'); c.lens = odak; o = bpy.data.objects.new('k', c); bpy.context.collection.objects.link(o)
    o.location = yer; bak(o, hedef); bpy.context.scene.camera = o; c.clip_end = 1000; return o


def urun_isigi(b):
    """Ürün kartı ışığı. b: ürünün en büyük ölçüsü (birim). Ana ışık solda ve üstte, dolgu sağda."""
    m = (0, 0, b * .5); k = b * b
    isik('ana', (-1.9 * b, -1.7 * b, 1.9 * b), m, 1.7 * b, 1.7 * b, 60 * k)
    isik('dolgu', (2.2 * b, -1.5 * b, 1.0 * b), m, 1.5 * b, 2.0 * b, 22 * k)
    isik('ust', (0, .2 * b, 2.6 * b), m, 1.8 * b, 1.4 * b, 15 * k)
    dunya('#ffffff', .40)


def metal_isigi(b):
    """Teneke ve parlak silindir: iki yanda uzun şerit ışık, düzgün dikey parlama verir."""
    m = (0, 0, b * .5); k = b * b
    isik('sol', (-1.7 * b, -1.25 * b, .75 * b), m, .55 * b, 2.6 * b, 46 * k)
    isik('sag', (1.9 * b, -.55 * b, .7 * b), m, .35 * b, 2.6 * b, 20 * k)
    isik('on', (-.5 * b, -3.2 * b, 1.6 * b), m, 2.4 * b, 2.4 * b, 60 * k)
    isik('ust', (0, .2 * b, 2.6 * b), m, 1.6 * b, 1.2 * b, 16 * k)
    dunya('#ffffff', .34)


def koyu_isigi(b):
    """Siyah aygıtlar: ortam ışığı az, kenarları çizen büyük yumuşak kutular. Ekran siyah kalır, gövde hacim kazanır."""
    m = (0, 0, b * .4); k = b * b
    isik('ana', (-2.3 * b, -.9 * b, 1.5 * b), m, 1.5 * b, 1.8 * b, 125 * k)
    isik('dolgu', (2.3 * b, -.4 * b, .9 * b), m, .8 * b, 1.8 * b, 48 * k)
    isik('ust', (0, .3 * b, 2.4 * b), m, 2.2 * b, 1.4 * b, 60 * k)
    isik('on', (-1.2 * b, -3.2 * b, 2.6 * b), m, 1.6 * b, 1.0 * b, 60 * k)
    dunya('#ffffff', .10)


def malzeme(ad, renk='#ffffff', doku=None, metal=0., puruz=.4, cila=0., cila_puruz=.1, uv='UVMap', kabarti=None, kabarti_guc=.1, ior=1.5, gecirgen=0., yuzeyalti=0., parlak=.5):
    m = bpy.data.materials.new(ad); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links
    p = next(x for x in n if x.type == 'BSDF_PRINCIPLED'); g = p.inputs
    g['Base Color'].default_value = srgb(renk); g['Metallic'].default_value = metal; g['Roughness'].default_value = puruz; g['IOR'].default_value = ior; g['Specular IOR Level'].default_value = parlak
    g['Coat Weight'].default_value = cila; g['Coat Roughness'].default_value = cila_puruz; g['Transmission Weight'].default_value = gecirgen; g['Subsurface Weight'].default_value = yuzeyalti
    if doku:
        t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.abspath(doku), check_existing=True); t.interpolation = 'Cubic'; t.extension = 'EXTEND'
        u = n.new('ShaderNodeUVMap'); u.uv_map = uv; l.new(u.outputs[0], t.inputs[0]); l.new(t.outputs[0], g['Base Color']); m['doku'] = t.name
    if kabarti:
        k = n.new('ShaderNodeTexNoise'); k.inputs['Scale'].default_value = kabarti; k.inputs['Detail'].default_value = 4
        c = n.new('ShaderNodeTexCoord'); l.new(c.outputs['Object'], k.inputs['Vector']); b = n.new('ShaderNodeBump'); b.inputs['Strength'].default_value = kabarti_guc; b.inputs['Distance'].default_value = .02
        l.new(k.outputs[0], b.inputs['Height']); l.new(b.outputs[0], g['Normal'])
    return m


def nesne(ad, bm, malz=None, puruzsuz=True):
    me = bpy.data.meshes.new(ad); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(ad, me); bpy.context.collection.objects.link(o)
    for m in malz or []: me.materials.append(m)
    if puruzsuz:
        for f in me.polygons: f.use_smooth = True
    return o


def cevir(profil, dilim=192, ad='torna', malz=None, uv=None):
    """Profili (r, z, malzeme no) z ekseni etrafında döndürür. uv(z)->v verilirse silindirik UV yazar (u=.5 ön, -y)."""
    bm = bmesh.new(); hal = []
    for r, z, *_ in profil:
        hal.append([bm.verts.new((r * math.sin(2 * math.pi * i / dilim), -r * math.cos(2 * math.pi * i / dilim), z)) for i in range(dilim)] if r > 1e-6 else [bm.verts.new((0, 0, z))])
    lay = bm.loops.layers.uv.new('UVMap')
    for k in range(len(profil) - 1):
        a, b = hal[k], hal[k + 1]
        for i in range(dilim):
            j = (i + 1) % dilim
            q = [a[i], a[j], b[j], b[i]] if len(a) > 1 and len(b) > 1 else ([a[0], b[j], b[i]] if len(a) == 1 else [a[i], a[j], b[0]])
            f = bm.faces.new(q); f.material_index = profil[k][2] if len(profil[k]) > 2 else 0
            if uv:
                for lo in f.loops:
                    v = lo.vert.co; ac = i if (lo.vert in (a[i] if len(a) > 1 else None, b[i] if len(b) > 1 else None)) else i + 1
                    lo[lay].uv = ((ac / dilim + .5) % 1.0001 if ac != dilim / 2 else (1. if i == dilim / 2 - 1 else 0.), uv(v.z))
    bm.normal_update(); return nesne(ad, bm, malz)


def ciz(yol):
    s = bpy.context.scene; s.render.filepath = os.path.abspath(yol); bpy.ops.render.render(write_still=True); return yol
