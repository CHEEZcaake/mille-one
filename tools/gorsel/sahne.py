"""Ürünleri aynı stüdyoda, gerçek boy oranıyla yan yana çizer.

  python sahne.py week-ontbijt [week-koffie ...]     sahneler/{ad}.json okur, public/img/s/{ad}.webp yazar
  python sahne.py --deneme week-ontbijt              siteye yazmaz, IS/sahne/{ad}.png bırakır (hızlı, düşük örnek)

Sahne tarifi (ölçüler cm, x: sağa, y: arkaya; ürün boyu olculer.json'dan gelir):
  {"boyut": [1200, 1200], "zemin": "#ffc22e", "duvar": "#ffcb48" (yoksa zemin), "saydam": false | true (gölge yerde) | "duvar" (gölge arkada), "pencere": true,
   "kamera": {"gen": 46, "taban": 0.65, "egim": 8},        gen: y=0 düzleminde görünen genişlik, taban: ürün tabanının yukarıdan oranı
   "urunler": [{"id": "de-aroma-rood", "x": -14, "y": 0, "don": 18, "boy": 15.4, "kaldir": 0, "yatir": 0,
                "kesit": 2-6 (fotoğraf kartının gölge hacmi: 2 yuvarlak, 6 köşeli), "golge_kutu": {"en","der","boy","don","dx","dy","alt"} (yukarıdan çekilmiş ürün),
                "gecir": 0-1 (gölge hacminden geçen ışık, 0.5; sert koyu leke varsa artır)}],
   "aksesuar": [{"tur": "cekirdek|findik|kure|blok|silindir|kemer", ...}]}"""
import json, math, os, random, sys
import bpy, bmesh
import numpy as np
from mathutils import Vector
from PIL import Image
import studyo as S
from mockup import TIP
from ortak import BURASI, IS, URUN, VITRIN, etiket_getir, olculer

GEC = IS / 'sahne'


def kesim_yolu(id):
    for f in (IS / id.split('--')[0] / f"kesim{'--' + id.split('--')[1] if '--' in id else ''}.png", URUN / f'{id}.webp'):
        if f.exists(): return f
    raise SystemExit(f'{id}: kesim yok')


def golge_malz(gec=.5):
    """Görünmez gölge hacminin malzemesi: ışığın bir kısmını geçirir, böylece altındaki zemin simsiyah kesik bir leke olmaz."""
    m = S.malzeme('golge', '#777777'); n, l = m.node_tree.nodes, m.node_tree.links; p = next(x for x in n if x.type == 'BSDF_PRINCIPLED'); c = next(x for x in n if x.type == 'OUTPUT_MATERIAL')
    s = n.new('ShaderNodeBsdfTransparent'); z = n.new('ShaderNodeMixShader'); z.inputs[0].default_value = gec; l.new(p.outputs[0], z.inputs[1]); l.new(s.outputs[0], z.inputs[2]); l.new(z.outputs[0], c.inputs[0]); return m


def kart(u, boy, der):
    """Fotoğraf kesimi: kameraya bakan levha + yalnız gölge veren, silüetten çekilmiş hacim."""
    im = Image.open(kesim_yolu(u['id'])).convert('RGBA'); im = im.crop(im.getchannel('A').point(lambda v: 255 * (v > 40)).getbbox())
    if u.get('ayna'): im = im.transpose(Image.FLIP_LEFT_RIGHT)
    a = np.asarray(im).astype(float); al = a[..., 3:] / 255; GEC.mkdir(parents=True, exist_ok=True)
    from scipy import ndimage as nd  # kenar pikselinin rengi zemine karışmasın diye içteki renk dışarı taşırılır
    i = nd.distance_transform_edt(al[..., 0] < .98, return_distances=False, return_indices=True); ic = nd.distance_transform_edt(al[..., 0] > .5) > 8; a[..., :3] = np.where(ic[..., None], a[..., :3], a[i[0], i[1], :3]); im = Image.fromarray(a.astype('uint8'))
    f = GEC / f"kart-{u['id']}.png"; im.save(f); h = boy / 10; w = h * im.width / im.height; d = der / 10
    m = S.malzeme('kart', doku=f, puruz=.6, parlak=.1); n, l = m.node_tree.nodes, m.node_tree.links; t = n[m['doku']]; p = next(x for x in n if x.type == 'BSDF_PRINCIPLED')
    e = n.new('ShaderNodeEmission'); l.new(t.outputs[0], e.inputs[0]); e.inputs[1].default_value = u.get('isik', .96); k = n.new('ShaderNodeMixShader'); k.inputs[0].default_value = u.get('ozisik', .72)
    s = n.new('ShaderNodeBsdfTransparent'); z = n.new('ShaderNodeMixShader'); c = next(x for x in n if x.type == 'OUTPUT_MATERIAL')
    l.new(p.outputs[0], k.inputs[1]); l.new(e.outputs[0], k.inputs[2]); l.new(t.outputs[1], z.inputs[0]); l.new(s.outputs[0], z.inputs[1]); l.new(k.outputs[0], z.inputs[2]); l.new(z.outputs[0], c.inputs[0])
    bm = bmesh.new(); q = [bm.verts.new(v) for v in ((-w / 2, -d / 2, 0), (w / 2, -d / 2, 0), (w / 2, -d / 2, h), (-w / 2, -d / 2, h))]; y = bm.faces.new(q); lay = bm.loops.layers.uv.new('UVMap')
    for lo, uv in zip(y.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): lo[lay].uv = uv
    o = S.nesne('kart', bm, [m], False); o.visible_shadow = False; o.visible_diffuse = False
    if q := u.get('golge_kutu'):  # yukarıdan çekilmiş 3/4 görünüş: gölgeyi silüet değil, yere gerçek yönünde oturan kutu verir
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts: v.co = Vector((v.co.x * q['en'] / 10, v.co.y * q['der'] / 10, (v.co.z + .5) * q['boy'] / 10 + q.get('alt', .3) / 10))
        g = S.nesne('golge', bm, [golge_malz(u.get('gecir', .5))], False); g.location = (q.get('dx', 0) / 10, q.get('dy', 0) / 10, 0); g.rotation_euler.z = math.radians(q.get('don', 0)); g.visible_camera = False; g.visible_glossy = False; return [o, g]
    A = al[..., 0] > .5; N = 90; bm = bmesh.new(); sat = []  # hacim: her yükseklikte silüet genişliği, elips kesit
    for j in range(N + 1):
        r = A[min(int((1 - j / N) * (A.shape[0] - 1)), A.shape[0] - 1)]; x = np.flatnonzero(r); x0, x1 = (x[0], x[-1]) if len(x) else (A.shape[1] // 2,) * 2
        cx, rx = ((x0 + x1) / 2 / A.shape[1] - .5) * w, max((x1 - x0) / 2 / A.shape[1] * w, .004); us = u.get('kesit', 4)  # 2: yuvarlak, 4+: köşeli
        sat.append([bm.verts.new((cx + rx * abs(math.cos(b)) ** (2 / us) * math.copysign(1, math.cos(b)), d / 2 * abs(math.sin(b)) ** (2 / us) * math.copysign(1, math.sin(b)) + .02, j / N * h)) for b in [2 * math.pi * g / 40 for g in range(40)]])
    for j in range(N):
        for g in range(40): bm.faces.new((sat[j][g], sat[j][(g + 1) % 40], sat[j + 1][(g + 1) % 40], sat[j + 1][g]))
    bm.faces.new(sat[0][::-1]); bm.faces.new(sat[-1]); g = S.nesne('golge', bm, [golge_malz(u.get('gecir', .5))], False); g.location.z = .03; g.visible_camera = False; g.visible_glossy = False
    return [o, g]


def urun(u, olcu):
    once = set(bpy.data.objects); id = u['id']; f = BURASI / 'tarifler' / f'{id}.json'; o = olcu.get(id.split('--')[0], {}); boy = u.get('boy', o.get('boy')); t = json.loads(f.read_text('utf-8')) if f.exists() else {}
    if t.get('tip') in TIP and not u.get('kart'): etiket_getir(id.split('--')[0]); TIP[t['tip']](t, IS / id.split('--')[0]); olc = boy / (t['cm'][2]) if u.get('boy') else 1; don = u.get('don', t.get('don', 0))
    else: kart(u, boy, o.get('der', 5)); olc, don = 1, 0
    p = bpy.data.objects.new('u-' + id, None); bpy.context.collection.objects.link(p)
    for x in set(bpy.data.objects) - once - {p}:
        if x.parent is None: x.parent = p
    p.location = (u['x'] / 10, u.get('y', 0) / 10, u.get('kaldir', 0) / 10); p.scale = (olc,) * 3; p.rotation_euler = (0, math.radians(u.get('yatir', 0)), math.radians(don))


def cekirdek_agi():
    """Kavrulmuş kahve çekirdeği: bir yüzü düz, ortasında S biçimli yarık. Boy 1,1 cm."""
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=32, radius=1)
    for v in bm.verts:
        x, y, z = v.co; v.co = Vector((x * .055, y * .039, z * (.026 if z > 0 else .012)))
        if z < 0: pass
        else:
            c = .006 * math.sin(x * 3.1); g = math.exp(-((y * .039 - c) / .0042) ** 2) * (1 - abs(x) ** 6); v.co.z -= .017 * g
    me = bpy.data.meshes.new('cekirdek'); bm.to_mesh(me); bm.free()
    for f in me.polygons: f.use_smooth = True
    return me


def sac(me, a, malz, boy_z, r=random):
    """Küçük nesneleri yere doğal biçimde serpiştirir; üst üste gelen reddedilir."""
    for m in malz: me.materials.append(m)
    yer = []; dene = 0
    while len(yer) < a['n'] and dene < 6000:
        dene += 1; x, y = r.gauss(a['x'], a.get('yayil', 3)), r.gauss(a['y'], a.get('yayil_y', a.get('yayil', 3) * .5)); c = a.get('cap', 1.05) * (1 if len(yer) < a['n'] * .8 else .8)
        if any((x - p) ** 2 + (y - q) ** 2 < c * c for p, q in yer) or any(abs(x - b[0]) < b[2] and abs(y - b[1]) < b[3] for b in a.get('bos', [])): continue
        yer.append((x, y)); o = bpy.data.objects.new('s', me); bpy.context.collection.objects.link(o); s = r.uniform(.88, 1.12) * a.get('olcek', 1); o.scale = (s,) * 3
        ters = r.random() < a.get('ters', .35); o.location = (x / 10, y / 10, boy_z * s); o.rotation_euler = (r.uniform(-1.9, 1.9) if a.get('serbest') else math.pi * ters + r.uniform(-.3, .3), r.uniform(-.25, .25), r.uniform(0, 6.28))


def findik_agi():
    """Kabuklu fındık, 1,7 cm: basık gövde, sivri uç, altta mat ve pütürlü taban."""
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=64, v_segments=40, radius=1)
    for v in bm.verts:
        x, y, z = v.co; a = math.atan2(y, x); k = (1 - .16 * max(0, z) ** 2) * (1 + .012 * math.sin(a * 9) + .008 * math.sin(a * 17 + 1)) * (1.035 if z < -.42 else 1)
        v.co = Vector((x * .078 * k, y * .072 * k, z * .076 + .02 * max(0, z - .55) ** 1.5 / .3))
    me = bpy.data.meshes.new('findik'); bm.to_mesh(me); bm.free()
    for f in me.polygons: f.use_smooth = True
    return me


def findik_malz():
    m = S.malzeme('findik', '#7a3f1a', puruz=.38, cila=.2, cila_puruz=.3); n, l = m.node_tree.nodes, m.node_tree.links; p = next(x for x in n if x.type == 'BSDF_PRINCIPLED')
    def dugum(t, **g):
        q = n.new(t)
        for a, v in g.items(): q.inputs[a].default_value = v
        return q
    c = dugum('ShaderNodeTexCoord'); s = dugum('ShaderNodeSeparateXYZ'); l.new(c.outputs['Object'], s.inputs[0]); mp = dugum('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (60, 60, 7); l.new(c.outputs['Object'], mp.inputs[0])
    w = dugum('ShaderNodeTexNoise', Scale=1.4, Detail=3); l.new(mp.outputs[0], w.inputs['Vector']); r = n.new('ShaderNodeValToRGB'); l.new(w.outputs[0], r.inputs[0]); e = r.color_ramp.elements; e[0].position, e[0].color = .3, S.srgb('#5f2d10'); e[1].position, e[1].color = .72, S.srgb('#a2602c')
    k = dugum('ShaderNodeTexNoise', Scale=70); t = n.new('ShaderNodeMath'); t.operation = 'MULTIPLY_ADD'; t.inputs[1].default_value = .010; l.new(k.outputs[0], t.inputs[0]); l.new(s.outputs[2], t.inputs[2]); b = dugum('ShaderNodeMapRange'); b.inputs['From Min'].default_value = -.029; b.inputs['From Max'].default_value = -.025; l.new(t.outputs[0], b.inputs[0])
    x = n.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.inputs[6].default_value = S.srgb('#c79a63'); l.new(b.outputs[0], x.inputs[0]); l.new(r.outputs[0], x.inputs[7]); l.new(x.outputs[2], p.inputs['Base Color']); l.new(b.outputs[0], p.inputs['Coat Weight']); return m


def aksesuar(a, zemin):
    t = a['tur']; m = lambda: S.malzeme(t, a.get('renk', zemin), puruz=a.get('puruz', .6)); x, y = a['x'] / 10, a['y'] / 10
    if t == 'cekirdek': sac(cekirdek_agi(), a, [S.malzeme('cekirdek', '#3b2012', puruz=.36, cila=.25, kabarti=30, kabarti_guc=.25)], .013)
    elif t == 'findik': sac(findik_agi(), {'cap': 1.8, 'serbest': True, **a}, [findik_malz()], .072)
    elif t == 'silindir':  # podyum
        r, h = a['cap'] / 20, a['boy'] / 10; p = .02; o = S.cevir([(0, 0), (r, 0), (r, h - p), (r - p * .3, h - p * .3), (r - p, h), (0, h)], 160, 'podyum', [m()]); o.location = (x, y, 0); o.data.set_sharp_from_angle(angle=math.radians(40))
    elif t == 'blok':
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts: v.co = Vector((v.co.x * a['en'] / 10, v.co.y * a['der'] / 10, (v.co.z + .5) * a['boy'] / 10))
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=.025, segments=4, affect='EDGES'); o = S.nesne('blok', bm, [m()]); o.location = (x, y, 0); o.rotation_euler.z = math.radians(a.get('don', 0)); o.modifiers.new('n', 'WEIGHTED_NORMAL')
    elif t == 'kemer':  # arka planda kemer levha
        w, h, d = a['en'] / 10, a['boy'] / 10, a.get('der', 2) / 10; bm = bmesh.new(); r = w / 2
        n = [bm.verts.new(v) for v in [(-r, 0, 0), (r, 0, 0)] + [(r * math.cos(b), 0, h - r + r * math.sin(b)) for b in [math.pi * i / 60 for i in range(61)]]]; f = bm.faces.new(n); e = bmesh.ops.extrude_face_region(bm, geom=[f])
        for v in e['geom']:
            if isinstance(v, bmesh.types.BMVert): v.co.y += d
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = S.nesne('kemer', bm, [m()]); o.location = (x, y, 0); o.data.set_sharp_from_angle(angle=math.radians(30))
    elif t == 'kure': o = S.cevir([(0, 0)] + [(a['cap'] / 20 * math.sin(b), a['cap'] / 20 * (1 - math.cos(b))) for b in [math.pi * i / 80 for i in range(1, 80)]] + [(0, a['cap'] / 10)], 160, 'kure', [m()]); o.location = (x, y, a.get('kaldir', 0) / 10)
    else: raise SystemExit('bilinmeyen aksesuar: ' + t)


def pencere_dokusu(zemin, guc=.55):
    """Soldan gelen pencere ışığı: duvarda eğik, yumuşak kenarlı dört cam izi."""
    from PIL import ImageDraw, ImageFilter
    W = 1200; m = Image.new('L', (W, W)); d = ImageDraw.Draw(m)
    for i in range(2):
        for j in range(3):
            x, y = 40 + i * 250, 60 + j * 165; d.polygon([(x, y), (x + 225, y + 95), (x + 225, y + 95 + 140), (x, y + 140)], fill=255)
    m = np.asarray(m.filter(ImageFilter.GaussianBlur(16))).astype(float) / 255; z = np.array([int(zemin[i:i + 2], 16) for i in (1, 3, 5)], float); sol = 1 - np.linspace(0, 1, W)[None] * .5
    a = z + (255 - z) * (m * sol * guc)[..., None] * .62; f = GEC / 'pencere.png'; GEC.mkdir(parents=True, exist_ok=True); Image.fromarray(a.clip(0, 255).astype('uint8')).save(f); return f


def studyo_kur(s, gen):
    z, dv = s.get('zemin', '#ffffff'), s.get('duvar', s.get('zemin', '#ffffff')); G = gen / 10; arka = s.get('arka', 24) / 10
    if s.get('saydam'):
        bpy.ops.mesh.primitive_plane_add(size=60); o = bpy.context.object; o.is_shadow_catcher = True
        if s['saydam'] == 'duvar': o.rotation_euler.x = math.pi / 2; o.location.y = arka  # yukarıdan çekilmiş ürünler: gölge arkadaki düzleme düşer
        return
    bm = bmesh.new(); R = 1.1; prof = [(-14, 0), (arka - R, 0)] + [(arka - R + R * math.sin(a), R - R * math.cos(a)) for a in [math.pi / 2 * i / 24 for i in range(1, 25)]] + [(arka, 14)]; X = 16
    hat = [(bm.verts.new((-X, y, h)), bm.verts.new((X, y, h))) for y, h in prof]; lay = bm.loops.layers.uv.new('UVMap'); uw = s.get('pencere_olcek', 1.15) * G
    for i, (a, b) in enumerate(zip(hat, hat[1:])):
        f = bm.faces.new((a[0], a[1], b[1], b[0])); f.material_index = int(prof[i][0] >= arka - R - .01)
        for lo in f.loops: c = lo.vert.co; lo[lay].uv = ((c.x + G * .62) / uw, 1 - (s.get('pencere_ust', G * .92) - c.z) / uw)
    S.nesne('fon', bm, [S.malzeme('zemin', z, puruz=.75, parlak=.2), S.malzeme('duvar', dv, doku=pencere_dokusu(dv) if s.get('pencere') else None, puruz=.9, parlak=.1)])


def golge_erit(f, ad):
    """Saydam sahnede gölge görselin kenarında düz çizgiyle kesilmesin: ürün maskesi ikinci bir çizimle alınır, yalnız gölge kenara doğru erir."""
    for o in bpy.context.scene.objects: o.hide_render = o.hide_render or o.is_shadow_catcher
    bpy.context.scene.cycles.samples = 24; h = GEC / f'{ad}-maske.png'; S.ciz(h); a = np.asarray(Image.open(f).convert('RGBA')).astype(float); m = np.asarray(Image.open(h).convert('RGBA'))[..., 3:] / 255
    H, W = m.shape[:2]; r = lambda n, p: np.clip(np.minimum(np.arange(n), n - 1 - np.arange(n)) / (n * p), 0, 1); y = lambda v: v * v * (3 - 2 * v); k = (y(r(W, .16))[None] * y(r(H, .10))[:, None])[..., None]
    al = a[..., 3:] / 255; gol = np.clip((al - .03) / .97, 0, 1) * k; a[..., 3:] = 255 * np.maximum(m, m + (1 - m) * gol); Image.fromarray(a.round().astype('uint8')).save(f)
    x = np.flatnonzero((m[..., 0] > .5).any(0)); p = 100 * min(x[0], W - 1 - x[-1]) / W; print(f'{ad} ürünün kenara uzaklığı %{p:.1f}' + (' UYARI: ürün kenara çok yakın, kamera.gen değerini büyüt' if p < 2.5 else ''))


def ciz(ad, deneme=False):
    s = json.loads((BURASI / 'sahneler' / f'{ad}.json').read_text('utf-8')); W, H = s.get('boyut', [1200, 1200]); k = s.get('kamera', {}); gen = k.get('gen', 46); random.seed(s.get('tohum', 7)); GEC.mkdir(parents=True, exist_ok=True)
    S.sifirla(W, H, 48 if deneme else 384, saydam=bool(s.get('saydam')), pozlama=s.get('pozlama', 0)); olcu = olculer(); studyo_kur(s, gen)
    for u in s['urunler']: urun(u, olcu)
    for a in s.get('aksesuar', []): aksesuar(a, s.get('zemin', '#ffffff'))
    G = gen / 10; u = G * 2.6; e = math.radians(k.get('egim', 8)); b = max(W, H); c = S.kamera((0, -u, u * math.tan(e)), (0, 0, u * math.tan(e)), 36 * u / G * (W / b))
    c.data.shift_y = (k.get('taban', .65) - .5) * H / b - u * math.tan(e) / G * (W / b)  # y=0 çizgisi istenen yüksekliğe oturur, dikeyler dik kalır
    m = (0, 0, G * .18); q = G * G; g = s.get('guc', 1)
    S.isik('ana', (-1.5 * G, -1.15 * G, 1.5 * G), m, .75 * G, .75 * G, 50 * q * g); S.isik('dolgu', (1.7 * G, -1.6 * G, 1.0 * G), m, 1.6 * G, 1.6 * G, 6 * q * g); S.isik('ust', (0, .1 * G, 2.0 * G), (0, .2 * G, 0), 1.8 * G, 1.2 * G, 7 * q * g); S.dunya('#ffffff', .30 * g)
    f = GEC / f'{ad}.png'; S.ciz(f)
    if s.get('saydam'): golge_erit(f, ad)
    if not deneme:
        im = Image.open(f)
        if not s.get('saydam'): im = im.convert('RGB')
        im.save(VITRIN / f'{ad}.webp', quality=88, method=6); print(ad, im.size, os.path.getsize(VITRIN / f'{ad}.webp') // 1024, 'KB')
    return f


if __name__ == '__main__':
    for ad in [a for a in sys.argv[1:] if not a.startswith('--')]: ciz(ad, '--deneme' in sys.argv)
