"""Gerçek etiketi doğru biçimli ambalaja giydirip stüdyo ışığında çizer (Blender Cycles).

  python mockup.py de-aroma-rood          tarifler/de-aroma-rood.json okur, IS/{id}/kesim.png yazar

Tarif: {"tip": "vakum|kutu|karton|teneke|tup|sise|poset|cihaz", "cm": [en, derinlik, boy], "yuz": "yuz.png", ...}. yuz yolları IS/{id} klasörüne göredir."""
import json, math, sys
import bpy, bmesh
from mathutils import Vector, noise
import studyo as S
from ortak import BURASI, IS, etiket_getir


def kenar_dokusu(yol, k, oran=.03, bulanik=0.):
    """Yan yüz görseli yoksa ön yüzün sol, sağ ve üst kenarındaki renk sürer. Çizgilenme olmasın diye ortanca alınır; bulanik (0-1, yüzün boyuna oran) resimli kutularda yumuşak renk geçişi verir."""
    import cv2
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(yol).convert('RGB')).astype(float); h, w = a.shape[:2]; n = max(3, int(w * oran)); c = {}
    for ad, x in (('sol', 2), ('sag', w - n - 2)):
        s = np.median(a[:, x:x + n], 1); g = max(3, h // 90) | 1; p = np.pad(s, ((g // 2, g // 2), (0, 0)), 'edge')
        s = np.median(np.lib.stride_tricks.sliding_window_view(p, g, 0), -1)
        s = np.repeat(s[:, None], 16, 1).astype('float32'); s = cv2.GaussianBlur(s, (0, 0), sigmaX=.1, sigmaY=max(.5, bulanik * h), borderType=cv2.BORDER_REPLICATE)
        f = k / f'_kenar_{ad}.png'; Image.fromarray(s.clip(0, 255).astype('uint8')).save(f); c[ad] = f.name
    u = np.repeat(np.median(a[3:3 + n], 0)[None], 16, 0).astype('float32'); u = cv2.GaussianBlur(u, (0, 0), sigmaX=max(2, bulanik * w * 2), sigmaY=.1, borderType=cv2.BORDER_REPLICATE)
    f = k / '_kenar_ust.png'; Image.fromarray(u.clip(0, 255).astype('uint8')).save(f); c['ust'] = f.name
    return c


def kutu(t, k):
    """Kutu ve vakum paket. Yan yüzler ('sol', 'sag', 'ust'): doku dosyası, düz renk (#rrggbb) veya 'ayna' (desen köşeden döner). Verilmezse ön yüzün kenar rengi devam eder."""
    en, der, boy = (c / 10 for c in t['cm']); vak = t['tip'] == 'vakum'; r = t.get('kose', .32 if vak else .06) / 10
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = Vector((v.co.x * en, v.co.y * der, (v.co.z + .5) * boy))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=6, profile=.6, affect='EDGES')
    if vak:
        bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > .25], cuts=40, use_grid_fill=True)
    t = {**kenar_dokusu(k / t['yuz'], k, bulanik=t.get('kenar_bulanik', 0)), **t}
    lay = bm.loops.layers.uv.new('UVMap'); M = {'on': 0}; malz = [S.malzeme('on', doku=k / t['yuz'], puruz=t.get('puruz', .42), cila=t.get('cila', .07), cila_puruz=.2, parlak=.25)]
    for ad in ('sol', 'sag', 'ust'):
        if t.get(ad) and t[ad] != 'ayna':
            M[ad] = len(malz)
            malz.append(S.malzeme(ad, **({'renk': t[ad]} if t[ad].startswith('#') else {'doku': k / t[ad]}), puruz=t.get('puruz', .42), cila=t.get('cila', .07), cila_puruz=.2, parlak=.25))
    kn = t.get('kenar', .012); bm.normal_update()
    for f in bm.faces:
        n = f.normal; yuz = 'on' if n.y < -.72 else 'ust' if n.z > .72 else 'sol' if n.x < -.6 else 'sag' if n.x > .6 else 'on'
        f.material_index = M.get(yuz, 0)
        for lo in f.loops:
            c = lo.vert.co; u, d, v = c.x / en + .5, c.y / der + .5, c.z / boy
            if yuz == 'sol': uv = (1 - d, v) if 'sol' in M else (kn + d * der / en, v)  # ayna: desen köşeden geri döner
            elif yuz == 'sag': uv = (d, v) if 'sag' in M else (1 - kn - d * der / en, v)
            elif yuz == 'ust': uv = (u, d) if 'ust' in M else (min(max(u, kn), 1 - kn), 1 - kn)
            else: uv = (min(max(u, .002), .998), min(max(v, .002), .998))
            lo[lay].uv = uv
    if vak:  # folyo: yüzler hafif şişkin, kenara yakın küçük çekme izleri
        g = t.get('sisme', .05)
        for v in bm.verts:
            c = v.co; a, b, d = 2 * c.x / en, 2 * c.y / der, 2 * c.z / boy - 1; n = v.normal
            f = (1 - a ** 4) * (1 - d ** 4) if abs(n.y) > .7 else (1 - b ** 4) * (1 - d ** 4) if abs(n.x) > .7 else 0
            v.co += n * (g * f + t.get('kirisik', .0045) * noise.fractal(Vector((c.x * 3.2, c.y * 3.2, c.z * 1.6)), .8, 2.2, 3))
    o = S.nesne('urun', bm, malz)
    if t.get('katlama'): katlama(t, en, der, boy)
    if t.get('kapak'): vida_kapak(o, t, en, der, boy)
    return o, max(en, boy, der)


def katlama(t, en, der, boy):
    """Vakum paketin üst yüzünde düz yatan ince kapama bandı."""
    m = S.malzeme('kat', renk=t.get('kat_renk', '#e4e4e2'), puruz=.5)
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = Vector((v.co.x * en * .93, v.co.y * der * .34 + der * .05, boy + .006 + v.co.z * .012))
    S.nesne('bant', bm, [m], False)


def teneke(t, k):
    """İçecek kutusu. cm: [çap, çap, boy]. Etiket dokusu 360 derece ise 'tam': true, yalnız ön yüz ise ölçülen açı 'aci' (derece)."""
    R, H = t['cm'][0] / 20, t['cm'][2] / 10; rb = R * t.get('boyun', .815); ince = t.get('ince', False)
    al = S.malzeme('al', renk='#d9dadc', metal=1, puruz=.22); et = S.malzeme('etiket', doku=k / t['yuz'], metal=t.get('metal', .4), puruz=t.get('puruz', .32), cila=t.get('cila', .45), cila_puruz=.07)
    z0, z1 = H * .045, H * (.895 if not ince else .905); P = []
    alt = [(0, .06 * R + .02), (R * .55, .05), (R * .68, 0.), (R * .74, 0.), (R * .80, .02), (R * .93, z0 * .62), (R * .985, z0 * .88), (R, z0)]
    P += [(r, z, 0) for r, z in alt[:-3]] + [(r, z, 1) for r, z in alt[-3:]]
    P += [(R, z0 + (z1 - z0) * i / 24, 1) for i in range(1, 25)]
    n = 14
    for i in range(1, n + 1):  # omuz: yumuşak S eğrisi
        s = i / n; P.append((R + (rb - R) * (s * s * (3 - 2 * s)), z1 + (H * .975 - z1) * s, 1 if i < n - 1 else 0))
    ky = R * .035
    P += [(rb + ky * .2, H * .978, 0), (rb + ky, H * .984, 0), (rb + ky * 1.05, H * .993, 0), (rb + ky * .6, H, 0), (rb - ky * .2, H * .999, 0), (rb - ky * .8, H * .99, 0), (rb - ky * 1.1, H * .955, 0), (rb - ky * 2.4, H * .952, 0), (rb - ky * 3.2, H * .962, 0), (0, H * .962, 0)]
    a0, a1 = t.get('v', [z0 * .55 / H, .965]); o = S.cevir(P, malz=[al, et], uv=lambda z: (z / H - a0) / (a1 - a0))
    if not t.get('tam'):  # doku yalnız ön yüzü kaplar: u'yu açıya göre genişlet
        g = 360 / t.get('aci', 180); lay = o.data.uv_layers['UVMap'].data
        for d in lay: d.uv.x = (d.uv.x - .5) * g + .5
    o.rotation_euler.z = math.radians(t.get('don', 0))
    # açma halkası
    bm = bmesh.new(); bmesh.ops.create_circle(bm, cap_ends=True, segments=40, radius=1)
    for v in bm.verts: v.co = Vector((v.co.x * R * .24, v.co.y * R * .40 - R * .12, H * .967))
    h = S.nesne('halka', bm, [al]); h.modifiers.new('k', 'SOLIDIFY').thickness = .03; h.modifiers.new('b', 'BEVEL').width = .008
    return o, H


def tup(t, k):
    """Karton boru (cips tüpü). cm: [çap, çap, boy]."""
    R, H = t['cm'][0] / 20, t['cm'][2] / 10
    et = S.malzeme('etiket', doku=k / t['yuz'], puruz=.38, cila=.35, cila_puruz=.2); al = S.malzeme('al', renk='#d9dadc', metal=1, puruz=.25); kp = S.malzeme('kapak', renk=t.get('kapak', '#f4f4f4'), puruz=.35, gecirgen=.25)
    g = H * .012; kb = H * .045
    P = [(0, .02, 0), (R * .93, .02, 0), (R * .95, 0, 0), (R * 1.02, 0, 0), (R * 1.035, g * .5, 0), (R * 1.02, g, 0), (R, g * 1.2, 1)] + [(R, g * 1.2 + (H - kb - g * 1.2) * i / 20, 1) for i in range(1, 20)]
    P += [(R, H - kb, 2), (R * 1.035, H - kb, 2), (R * 1.045, H - kb * .9, 2), (R * 1.045, H - .03, 2), (R * 1.02, H, 2), (R * .92, H, 2), (R * .9, H - .04, 2), (0, H - .04, 2)]
    o = S.cevir(P, malz=[al, et, kp], uv=lambda z: (z - g) / (H - kb - g))
    if not t.get('tam'):
        a = 360 / t.get('aci', 180)
        for d in o.data.uv_layers['UVMap'].data: d.uv.x = (d.uv.x - .5) * a + .5
    o.rotation_euler.z = math.radians(t.get('don', 0)); return o, H


def yuvarlak_kutu(ad, en, der, boy, r, malz, yer=(0, 0, 0), pah=.06, uvli=False):
    """Köşeleri önden bakınca yuvarlak kutu (cihaz gövdesi, ekran camı, mercek bloğu). yer: ön yüzün orta noktası, gövde +y yönüne uzar."""
    bm = bmesh.new(); n = 14; nokta = []
    for cx, cz, a0 in ((en / 2 - r, boy / 2 - r, 0), (-en / 2 + r, boy / 2 - r, 90), (-en / 2 + r, -boy / 2 + r, 180), (en / 2 - r, -boy / 2 + r, 270)):
        nokta += [(cx + r * math.cos(math.radians(a0 + 90 * i / n)), cz + r * math.sin(math.radians(a0 + 90 * i / n))) for i in range(n + 1)]
    f = bm.faces.new([bm.verts.new((x, 0, z)) for x, z in nokta]); e = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in e['geom']:
        if isinstance(v, bmesh.types.BMVert): v.co.y += der
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if pah: bmesh.ops.bevel(bm, geom=[x for x in bm.edges if len(x.link_faces) == 2 and abs(x.link_faces[0].normal.dot(x.link_faces[1].normal)) < .3], offset=pah, segments=5, affect='EDGES')
    lay = bm.loops.layers.uv.new('UVMap')
    for q in bm.faces:
        for lo in q.loops: lo[lay].uv = (min(max(lo.vert.co.x / en + .5, .003), .997), min(max(lo.vert.co.z / boy + .5, .003), .997)) if uvli else (.001, .001)
    o = S.nesne(ad, bm, [malz]); o.location = yer; m = o.modifiers.new('n', 'WEIGHTED_NORMAL'); m.keep_sharp = True; return o


def cihaz(t, k):
    """Dikdörtgen gövdeli aygıt: ölçülen yerlere fotoğraftan düzeltilmiş yüzler (ekran, mercek, logo) takılır.
    parcalar: {"x","z": gövde sol üst köşesinden parça ortasına cm, "en","boy","kose","cikinti","der","renk"|"yuz","puruz","cila"}"""
    en, der, boy = (c / 10 for c in t['cm']); gen = t.get('govde_boy', t['cm'][2]) / 10
    def m(ad, p): return S.malzeme(ad, renk=p.get('renk', '#ffffff'), doku=k / p['yuz'] if p.get('yuz') else None, puruz=p.get('puruz', .55), cila=p.get('cila', 0), cila_puruz=p.get('cila_puruz', .03), metal=p.get('metal', 0), kabarti=p.get('kabarti'), kabarti_guc=p.get('kabarti_guc', .05), parlak=p.get('parlak', .5))
    o = yuvarlak_kutu('govde', en, der, gen, t.get('kose', .5) / 10, m('govde', t), (0, -der / 2, gen / 2), t.get('pah', .3) / 10, True)
    for i, p in enumerate(t.get('parcalar', [])):
        yuvarlak_kutu(f'p{i}', p['en'] / 10, p.get('der', .2) / 10 + p.get('cikinti', 0) / 10, p['boy'] / 10, p.get('kose', .3) / 10, m(f'p{i}', p), (p['x'] / 10 - en / 2, -der / 2 - p.get('cikinti', 0) / 10, gen - p['z'] / 10), p.get('pah', .05) / 10, True)
    for d in t.get('dugmeler', []):  # üst yüzde yuvarlak düğme: x, y (önden arkaya), çap, boy
        P = [(d['cap'] / 20, 0, 0), (d['cap'] / 20, d['boy'] / 10 - .01, 0), (d['cap'] / 20 - .01, d['boy'] / 10, 0), (0, d['boy'] / 10, 0)]
        S.cevir(P, 64, 'dugme', [m('dugme', d)]).location = (d['x'] / 10 - en / 2, -der / 2 + d['y'] / 10, gen - .002)
    return o, max(en, boy)


def poset(t, k):
    """Şişkin poşet (cips, noodle). cm: [en, kalınlık, boy], doku üst ve alt kaynak bandını da içerir. 'kaynak': bant boyu cm, 'yatay': true ise kaynak bantları sağda ve solda, 'dolgun': 0-1 yanlara kadar doluluk, 'burusuk': kaynak dibindeki kıvrım gücü."""
    en, der, boy = (c / 10 for c in t['cm']); yat = t.get('yatay', False); en, boy = (boy, en) if yat else (en, boy); s = t.get('kaynak', 1.0) / 10 / boy; NU, NV = 150, 230; bm = bmesh.new(); lay = bm.loops.layers.uv.new('UVMap'); dol = t.get('dolgun', .55); br = t.get('burusuk', 1.)
    def nokta(i, j, yon):
        u, v = i / NU, j / NV; a = abs(2 * u - 1); w = min(max((v - s) / (1 - 2 * s), 0), 1); b = abs(2 * w - 1); bant = v < s or v > 1 - s
        f = (1 - a ** (2 + 3 * dol)) ** .62; g = (1 - b ** (3 + 5 * dol)) ** .62; y = der / 2 * f * g
        dip = min(w, 1 - w); kiv = math.exp(-dip / .055) * min(1, dip / .012) * (1 - a ** 6)
        y += br * kiv * .055 * (noise.noise(Vector((u * 17, 3.1 if v > .5 else 9.7, yon))) + .5 * noise.noise(Vector((u * 37, 5.3 if v > .5 else 1.7, yon)))) + br * .012 * noise.fractal(Vector((u * 5, v * 7, yon * 3)), .9, 2, 3) * f * g
        if bant: y = .006 + .004 * math.sin((v if v < .5 else 1 - v) / s * math.pi * 2 * t.get('oluk', 5))
        x = (u - .5) * en * (1 - .045 * g * (der / en) / .3)
        z = v * boy + (.012 * math.sin(u * 9 + v) if bant else 0); return Vector((z - boy / 2, -yon * max(y, .002), x + en / 2)) if yat else Vector((x, -yon * max(y, .002), z))
    for yon in (1, -1):
        V = [[bm.verts.new(nokta(i, j, yon)) for i in range(NU + 1)] for j in range(NV + 1)]
        for j in range(NV):
            for i in range(NU):
                q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]; q = q if yon == 1 else q[::-1]; f = bm.faces.new([V[b][a] for a, b in q]); f.smooth = True
                for lo, (a, b) in zip(f.loops, q): c = (min(max(a / NU, .003), .997), min(max(b / NV, .003), .997)); lo[lay].uv = c[::-1] if yat else c
    if yat: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    o = S.nesne('urun', bm, [S.malzeme('on', doku=k / t['yuz'], puruz=t.get('puruz', .36), cila=t.get('cila', .3), cila_puruz=.16, parlak=.35)]); return o, max(en, boy)


def vida_kapak(o, t, en, der, boy):
    """Karton kutunun üstündeki plastik kapak: {"cap", "boy", "renk", "x", "y"} cm, x ve y üst yüzün ortasına göre."""
    c = t['kapak']; R, H = c['cap'] / 20, c['boy'] / 10; m = S.malzeme('kapak', renk=c.get('renk', '#f4f4f2'), puruz=.35, cila=.15)
    P = [(R * 1.12, 0, 0), (R * 1.12, H * .12, 0), (R * 1.0, H * .16, 0), (R * 1.0, H * .92, 0), (R * .96, H, 0), (0, H, 0)]; q = S.cevir(P, 96, 'vida', [m]); q.location = (c.get('x', 0) / 10, c.get('y', 0) / 10, boy - .004)
    for v in q.data.vertices:  # tırtık
        r = math.hypot(v.co.x, v.co.y)
        if r > R * .98 and H * .15 < v.co.z < H * .95: f = 1 + .018 * math.cos(math.atan2(v.co.y, v.co.x) * 48); v.co.x *= f; v.co.y *= f


def sise(t, k):
    """PET şişe. cm: [çap, çap, boy]. Ölçüler paket fotoğrafından cm olarak okunur, y şişenin üstünden aşağı doğrudur:
    profil [[y, yarıçap], ...] boyundan tabana, "etiket_y": [üst, alt], "sivi_y": sıvı yüzeyi, "sivi": renk, "kapak": {"boy", "cap", "renk"},
    "bel": {"y", "egim", "en", "derin", "oluk"} burgulu bel (yoksa düz), "ayak": 5 tabandaki ayak sayısı."""
    import numpy as np
    H = t['cm'][2]; pr = np.array(t['profil'], float); N = 288; ys = np.concatenate([np.arange(pr[0, 0], H - 2.6, .09), np.linspace(H - 2.6, H, 60)]); b = t.get('bel'); ay = t.get('ayak', 5); e0, e1 = t['etiket_y']; sv = t['sivi_y']
    ys = np.unique(np.concatenate([ys, [sv, e0, e1]])); bm = bmesh.new(); hal = []; g = np.array([-3, -2, -1, 0, 1, 2, 3]) * .16; r0 = np.mean([np.interp(np.clip(ys + d, 0, H), pr[:, 0], pr[:, 1]) for d in g], 0)  # köşeli ölçü noktalarını yumuşatır
    for y, r in zip(ys, r0):
        q = max(0, (y - (H - 2.6)) / 2.6); sat = []
        for i in range(N):
            th = 2 * math.pi * i / N; R = r; z = H - y  # th=0 ön (-y), pozitif sağ
            if b:
                d = (y - (b['y'] + b['egim'] * math.sin(th))) / b['en']; R *= 1 - b['derin'] * math.exp(-d * d)
                w = min(max((y - e1 - .5) / 1.2, 0), 1) * min(max((H - 2.8 - y) / 1.2, 0), 1); o = (y - b['oluk'] * 4 * th / (2 * math.pi)) / b['oluk']; R -= .07 * w * max(0, math.sin(2 * math.pi * o)) ** 3
            if q: v = (.5 - .5 * math.cos(ay * th)) ** 3.6; z += v * 1.5 * q ** 2.2; R *= 1 - .13 * v * math.sin(min(q, .93) * math.pi)
            sat.append(bm.verts.new((R / 10 * math.sin(th), -R / 10 * math.cos(th), z / 10)))
        hal.append(sat)
    alt = bm.verts.new((0, 0, .12)); lay = bm.loops.layers.uv.new('UVMap')
    for j in range(len(ys) - 1):
        m = 2 if ys[j + 1] <= sv + 1e-6 else 0
        for i in range(N): f = bm.faces.new((hal[j + 1][i], hal[j + 1][(i + 1) % N], hal[j][(i + 1) % N], hal[j][i])); f.material_index = m
    for i in range(N): bm.faces.new((alt, hal[-1][(i + 1) % N], hal[-1][i]))
    sivi = S.malzeme('sivi', renk=t['sivi'], puruz=.32, cila=.9, cila_puruz=.06, yuzeyalti=.25); p = next(x for x in sivi.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'); p.inputs['Subsurface Radius'].default_value = (.5, .3, .05); p.inputs['Emission Color'].default_value = S.srgb(t['sivi']); p.inputs['Emission Strength'].default_value = .16
    pet = S.malzeme('pet', renk='#eef3f4', puruz=.08, cila=1, cila_puruz=.03); n, l = pet.node_tree.nodes, pet.node_tree.links; p = next(x for x in n if x.type == 'BSDF_PRINCIPLED'); lw = n.new('ShaderNodeLayerWeight'); lw.inputs[0].default_value = .35
    mr = n.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = .16; mr.inputs['To Max'].default_value = .75; l.new(lw.outputs['Facing'], mr.inputs['Value']); l.new(mr.outputs[0], p.inputs['Alpha'])
    o = S.nesne('urun', bm, [sivi, sivi, pet]); L = np.interp([e0, (e0 + e1) / 2, e1], pr[:, 0], pr[:, 1]) + .035
    P = [(L[0] / 10 - .004, (H - e0) / 10 + .001)] + [(float(np.interp(i / 12, [0, .5, 1], L)) / 10, (H - e0 - (e1 - e0) * i / 12) / 10) for i in range(13)] + [(L[2] / 10 - .004, (H - e1) / 10 - .001)]
    et = S.cevir([(r, z, 0) for r, z in P[::-1]], ad='etiket', malz=[S.malzeme('etiket', doku=k / t['yuz'], puruz=.38, cila=.35, cila_puruz=.12)], uv=lambda z: (z * 10 - (H - e1)) / (e1 - e0)); g = 360 / t.get('aci', 170)
    for d in et.data.uv_layers['UVMap'].data: d.uv.x = (d.uv.x - .5) * g + .5
    rs = float(np.interp(sv, pr[:, 0], pr[:, 1])) - .06; yz = S.cevir([(0, (H - sv) / 10, 0), (rs / 10, (H - sv) / 10, 0)], ad='yuzey', malz=[S.malzeme('yuzey', renk=t['sivi'], puruz=.2)])
    c = t['kapak']; R, B = c['cap'] / 20, c['boy'] / 10; kp = S.malzeme('kapak', renk=c['renk'], puruz=.32, cila=.3); z = (H - c['boy']) / 10
    q = S.cevir([(0, z, 0), (R * .97, z, 0), (R, z + .01, 0)] + [(R, z + .01 + (B - .05) * i / 8, 0) for i in range(1, 9)] + [(R * .96, H / 10 - .008, 0), (R * .9, H / 10, 0), (0, H / 10, 0)], 288, 'kapak', [kp])
    for v in q.data.vertices:
        if math.hypot(v.co.x, v.co.y) > R * .98 and v.co.z > z + B * .16: f = 1 + .02 * math.cos(math.atan2(v.co.y, v.co.x) * 40); v.co.x *= f; v.co.y *= f
    y = pr[0, 0] + .12; hk = S.cevir([(pr[0, 1] / 10, (H - y) / 10 - .008, 0), (pr[0, 1] / 10 + .03, (H - y) / 10 - .006, 0), (pr[0, 1] / 10 + .03, (H - y) / 10 + .006, 0), (pr[0, 1] / 10, (H - y) / 10 + .008, 0)], ad='halka', malz=[pet])
    o.rotation_euler.z = math.radians(t.get('govde_don', 0)); et.rotation_euler.z = math.radians(t.get('don', 0)); return o, H / 10


TIP = {'sise': sise, 'poset': poset, 'karton': kutu, 'cihaz': cihaz, 'kutu': kutu, 'vakum': kutu, 'teneke': teneke, 'tup': tup}


def ciz(ad, ornek=200, boyut=1500):
    id, _, no = ad.partition('--'); t = json.loads((BURASI / 'tarifler' / f'{ad}.json').read_text('utf-8')); k = IS / id; k.mkdir(parents=True, exist_ok=True); etiket_getir(id)
    S.sifirla(boyut, boyut, ornek, pozlama=t.get('pozlama', 0)); o, b = TIP[t['tip']](t, k)
    if t['tip'] in ('kutu', 'vakum', 'cihaz', 'karton', 'poset') and t.get('don'):  # tüm parçalar birlikte döner
        d = bpy.data.objects.new('don', None); bpy.context.collection.objects.link(d)
        for x in list(bpy.context.collection.objects):
            if x is not d: x.parent = d
        d.rotation_euler.z = math.radians(t['don'])
    {'metal': S.metal_isigi, 'koyu': S.koyu_isigi, 'urun': S.urun_isigi}[t.get('isik') or {'teneke': 'metal', 'tup': 'metal', 'sise': 'metal', 'cihaz': 'koyu'}.get(t['tip'], 'urun')](b); H = t['cm'][2] / 10 + (t['kapak']['boy'] / 10 if t['tip'] == 'karton' and isinstance(t.get('kapak'), dict) else 0); b = max(b, H)
    u = 9 * b; e = math.radians(t.get('egim', 7)); c = S.kamera((0, -u, H * .5 + u * math.tan(e)), (0, 0, H * .5 + u * math.tan(e)), 36 * u / (b * 1.42))
    c.data.shift_y = -u * math.tan(e) / (b * 1.42)  # kamera yatay durur, dikey kenarlar dik kalır
    return S.ciz(k / f"kesim{'--' + no if no else ''}.png")


if __name__ == '__main__':
    for id in sys.argv[1:]: print(ciz(id))
