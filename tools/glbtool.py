import os
"""GLB helper: inspect size info and shrink textures.
usage: python3 -I glbtool.py info FILE...
       python3 -I glbtool.py shrink IN OUT MAXSIZE
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image


def read_glb(path):
    b = open(path, 'rb').read()
    assert b[:4] == b'glTF', 'not a glb'
    off = 12
    js, binc = None, b''
    while off < len(b):
        ln, typ = struct.unpack('<II', b[off:off + 8])
        chunk = b[off + 8:off + 8 + ln]
        if typ == 0x4E4F534A:
            js = json.loads(chunk)
        elif typ == 0x004E4942:
            binc = chunk
        off += 8 + ln
    return js, bytearray(binc)


def write_glb(path, js, binc):
    jb = json.dumps(js, separators=(',', ':')).encode()
    jb += b' ' * ((4 - len(jb) % 4) % 4)
    binc = bytes(binc) + b'\0' * ((4 - len(binc) % 4) % 4)
    total = 12 + 8 + len(jb) + 8 + len(binc)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(jb), 0x4E4F534A) + jb)
        f.write(struct.pack('<II', len(binc), 0x004E4942) + binc)


def node_matrix(n):
    if 'matrix' in n:
        return np.array(n['matrix'], dtype=float).reshape(4, 4).T
    t = n.get('translation', [0, 0, 0])
    r = n.get('rotation', [0, 0, 0, 1])
    s = n.get('scale', [1, 1, 1])
    x, y, z, w = r
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4)
    M[:3, :3] = R * np.array(s)
    M[:3, 3] = t
    return M


def info(path):
    js, binc = read_glb(path)
    acc = js.get('accessors', [])
    mn = np.array([1e18] * 3)
    mx = -mn
    tris = 0

    def walk(i, P):
        nonlocal mn, mx, tris
        n = js['nodes'][i]
        M = P @ node_matrix(n)
        if 'mesh' in n:
            for p in js['meshes'][n['mesh']]['primitives']:
                a = acc[p['attributes']['POSITION']]
                lo, hi = a['min'], a['max']
                for cx in (lo[0], hi[0]):
                    for cy in (lo[1], hi[1]):
                        for cz in (lo[2], hi[2]):
                            v = M @ np.array([cx, cy, cz, 1.0])
                            mn = np.minimum(mn, v[:3])
                            mx = np.maximum(mx, v[:3])
                if 'indices' in p:
                    tris += acc[p['indices']]['count'] // 3
                else:
                    tris += a['count'] // 3
        for c in n.get('children', []):
            walk(c, M)

    sc = js['scenes'][js.get('scene', 0)]
    for r in sc['nodes']:
        walk(r, np.eye(4))
    imgs = []
    for im in js.get('images', []):
        if 'bufferView' in im:
            bv = js['bufferViews'][im['bufferView']]
            data = bytes(binc[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])
            try:
                w, h = Image.open(io.BytesIO(data)).size
            except Exception:
                w = h = 0
            imgs.append(f'{w}x{h}')
    size = mx - mn
    print(f'{path}: size(x,y,z)={size.round(2).tolist()} tris={tris} images={imgs}')


def shrink(src, dst, maxsize):
    js, binc = read_glb(src)
    views = js.get('bufferViews', [])
    image_views = {}
    for im in js.get('images', []):
        if 'bufferView' in im:
            bvi = im['bufferView']
            bv = views[bvi]
            data = bytes(binc[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])
            try:
                img = Image.open(io.BytesIO(data))
                img.load()
            except Exception:
                continue
            w, h = img.size
            scale = min(1.0, maxsize / max(w, h))
            has_alpha = img.mode in ('RGBA', 'LA') or (img.mode == 'P' and 'transparency' in img.info)
            if has_alpha:
                a = np.asarray(img.convert('RGBA'))[:, :, 3]
                has_alpha = a.min() < 250
            if scale < 1.0:
                img = img.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.LANCZOS)
            out = io.BytesIO()
            if has_alpha:
                img.convert('RGBA').save(out, 'PNG')
                im['mimeType'] = 'image/png'
            else:
                img.convert('RGB').save(out, 'JPEG', quality=85)
                im['mimeType'] = 'image/jpeg'
            new = out.getvalue()
            if len(new) < len(data) or scale < 1.0:
                image_views[bvi] = new
    # rebuild binary buffer
    newbin = bytearray()
    for i, bv in enumerate(views):
        if bv.get('buffer', 0) != 0:
            continue
        o = bv.get('byteOffset', 0)
        data = image_views.get(i, bytes(binc[o:o + bv['byteLength']]))
        while len(newbin) % 4:
            newbin.append(0)
        bv['byteOffset'] = len(newbin)
        bv['byteLength'] = len(data)
        newbin += data
    js['buffers'][0]['byteLength'] = len(newbin)
    write_glb(dst, js, newbin)


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'info':
        for p in sys.argv[2:]:
            try:
                info(p)
            except Exception as e:
                print(p, 'ERR', e)
    elif cmd == 'shrink':
        shrink(sys.argv[2], sys.argv[3], int(sys.argv[4]))


# ---------------- mesh decimation by vertex clustering ----------------
UVKEY = 8      # only split clusters across big UV jumps (texture seams)
NKEY = 1.0     # split clusters by normal direction (0 = off)
MAXF = 0.0075  # never use cells bigger than 0.75% of the car (about 4 cm)
CT = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2), 5123: ('H', 2), 5125: ('I', 4), 5126: ('f', 4)}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
NP = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}


def read_acc(js, binc, i):
    a = js['accessors'][i]
    n, nc = a['count'], NC[a['type']]
    dt = NP[a['componentType']]
    if 'bufferView' not in a:
        return np.zeros((n, nc), dtype=np.float32)
    bv = js['bufferViews'][a['bufferView']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    item = np.dtype(dt).itemsize * nc
    stride = bv.get('byteStride', item)
    raw = np.frombuffer(bytes(binc), dtype=np.uint8, count=stride * (n - 1) + item if n else 0, offset=off)
    if stride == item:
        arr = np.frombuffer(raw.tobytes(), dtype=dt).reshape(n, nc)
    else:
        arr = np.lib.stride_tricks.as_strided(raw, shape=(n, item), strides=(stride, 1)).copy().view(dt).reshape(n, nc)
    arr = arr.astype(np.float64)
    if a.get('normalized'):
        arr = arr / float(np.iinfo(dt).max)
    return arr


def decimate(src, dst, target):
    js, binc = read_glb(src)
    acc = js['accessors']
    prims = [p for m in js['meshes'] for p in m['primitives'] if p.get('mode', 4) == 4]
    only = os.environ.get('DEC_ONLY')
    if only:
        import re
        names = {}
        for n in js['nodes']:
            if 'mesh' in n: names.setdefault(n['mesh'], []).append(n.get('name', ''))
        keep_ids = set()
        for mi, m in enumerate(js['meshes']):
            nm = ' '.join(names.get(mi, [])) + ' ' + m.get('name', '')
            if re.search(only, nm, re.I):
                keep_ids.update(id(p) for p in m['primitives'])
        prims = [p for p in prims if id(p) in keep_ids]
    total = 0
    for p in prims:
        total += (acc[p['indices']]['count'] if 'indices' in p else acc[p['attributes']['POSITION']]['count']) // 3
    print('triangles before', total)
    newbin = bytearray(binc)
    def add(arr, ctype, typ, target_kind=None):
        nonlocal newbin
        while len(newbin) % 4:
            newbin.append(0)
        data = arr.astype(NP[ctype]).tobytes()
        bv = {'buffer': 0, 'byteOffset': len(newbin), 'byteLength': len(data)}
        if target_kind:
            bv['target'] = target_kind
        newbin += data
        js['bufferViews'].append(bv)
        a = {'bufferView': len(js['bufferViews']) - 1, 'componentType': ctype, 'count': len(arr), 'type': typ}
        if typ == 'VEC3' and ctype == 5126:
            a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        js['accessors'].append(a)
        return len(js['accessors']) - 1
    # cell size in world units (same for every part), grown until under target
    scale_of = {}
    mn = np.array([1e18] * 3); mx = -mn
    def walk(i, P):
        nonlocal mn, mx
        n = js['nodes'][i]
        M = P @ node_matrix(n)
        if 'mesh' in n:
            scale_of[n['mesh']] = np.linalg.norm(M[:3, 0])
            for p in js['meshes'][n['mesh']]['primitives']:
                a = acc[p['attributes']['POSITION']]
                for cx in (a['min'][0], a['max'][0]):
                    for cz in (a['min'][2], a['max'][2]):
                        v = M @ np.array([cx, a['min'][1], cz, 1.0]); mn = np.minimum(mn, v[:3]); mx = np.maximum(mx, v[:3])
        for c in n.get('children', []):
            walk(c, M)
    for r in js['scenes'][js.get('scene', 0)]['nodes']:
        walk(r, np.eye(4))
    model_diag = float(np.linalg.norm(mx - mn)) or 1.0
    prim_scale = {}
    for mi, m in enumerate(js['meshes']):
        for p in m['primitives']:
            prim_scale[id(p)] = scale_of.get(mi, 1.0) or 1.0
    factor = 0.0015
    data = []
    for p in prims:
        pos = read_acc(js, binc, p['attributes']['POSITION'])
        nrm = read_acc(js, binc, p['attributes']['NORMAL']) if 'NORMAL' in p['attributes'] else None
        uv = read_acc(js, binc, p['attributes']['TEXCOORD_0']) if 'TEXCOORD_0' in p['attributes'] else None
        idx = read_acc(js, binc, p['indices']).astype(np.int64).reshape(-1) if 'indices' in p else np.arange(len(pos))
        data.append((p, pos, nrm, uv, idx.reshape(-1, 3)))
    for attempt in range(12):
        results = []
        tris = 0
        for (p, pos, nrm, uv, tri) in data:
            cell = model_diag * factor / prim_scale[id(p)]
            key = np.floor((pos - pos.min(0)) / cell).astype(np.int64)
            parts = [key[:, 0], key[:, 1], key[:, 2]]
            if uv is not None and UVKEY:
                uq = np.floor(uv * UVKEY).astype(np.int64)
                parts += [uq[:, 0], uq[:, 1]]
            if nrm is not None and NKEY:
                nq = np.round(nrm * NKEY).astype(np.int64)   # keep hard edges apart
                parts += [nq[:, 0], nq[:, 1], nq[:, 2]]
            k = np.stack(parts, 1)
            _, inv, cnt = np.unique(k, axis=0, return_inverse=True, return_counts=True)
            inv = inv.reshape(-1)
            nv = cnt.shape[0]
            npos = np.zeros((nv, 3)); np.add.at(npos, inv, pos); npos /= cnt[:, None]
            t = inv[tri]
            good = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])
            t = t[good]
            if len(t):
                t = np.unique(np.sort(t, 1), axis=0, return_index=True)[1]
                t = inv[tri][good][np.sort(t)]
            results.append((p, inv, cnt, npos, nrm, uv, t))
            tris += len(t)
        print('factor', round(factor, 4), 'triangles', tris)
        if tris <= target or factor > MAXF:
            break
        factor *= 1.25
    for (p, inv, cnt, npos, nrm, uv, t) in results:
        nv = len(cnt)
        attrs = {'POSITION': add(npos, 5126, 'VEC3', 34962)}
        if nrm is not None:
            nn = np.zeros((nv, 3)); np.add.at(nn, inv, nrm)
            l = np.linalg.norm(nn, axis=1, keepdims=True); l[l == 0] = 1
            attrs['NORMAL'] = add(nn / l, 5126, 'VEC3', 34962)
        if uv is not None:
            nu = np.zeros((nv, 2)); np.add.at(nu, inv, uv); nu /= cnt[:, None]
            attrs['TEXCOORD_0'] = add(nu, 5126, 'VEC2', 34962)
        p['attributes'] = attrs
        if len(t) == 0:
            t = np.zeros((1, 3), dtype=np.int64)
        p['indices'] = add(t.reshape(-1), 5125 if nv > 65535 else 5123, 'SCALAR', 34963)
    # compact: keep only accessors / views that are still used
    used_acc = set()
    for m in js['meshes']:
        for p in m['primitives']:
            used_acc.update(p['attributes'].values())
            if 'indices' in p: used_acc.add(p['indices'])
            for tg in p.get('targets', []): used_acc.update(tg.values())
    for sk in js.get('skins', []):
        if 'inverseBindMatrices' in sk: used_acc.add(sk['inverseBindMatrices'])
    for an in js.get('animations', []):
        for sm in an['samplers']: used_acc.add(sm['input']); used_acc.add(sm['output'])
    amap = {}
    nacc = []
    for i, a in enumerate(js['accessors']):
        if i in used_acc:
            amap[i] = len(nacc); nacc.append(a)
    def remap(d):
        return {k: amap[v] for k, v in d.items()}
    for m in js['meshes']:
        for p in m['primitives']:
            p['attributes'] = remap(p['attributes'])
            if 'indices' in p: p['indices'] = amap[p['indices']]
            if 'targets' in p: p['targets'] = [remap(tg) for tg in p['targets']]
    for sk in js.get('skins', []):
        if 'inverseBindMatrices' in sk: sk['inverseBindMatrices'] = amap[sk['inverseBindMatrices']]
    for an in js.get('animations', []):
        for sm in an['samplers']: sm['input'] = amap[sm['input']]; sm['output'] = amap[sm['output']]
    js['accessors'] = nacc
    used_bv = set(a['bufferView'] for a in nacc if 'bufferView' in a)
    used_bv.update(im['bufferView'] for im in js.get('images', []) if 'bufferView' in im)
    bmap = {}
    nbv = []
    out = bytearray()
    for i, bv in enumerate(js['bufferViews']):
        if i not in used_bv: continue
        while len(out) % 4: out.append(0)
        o = bv.get('byteOffset', 0)
        chunk = newbin[o:o + bv['byteLength']]
        nb = dict(bv); nb['byteOffset'] = len(out)
        out += chunk
        bmap[i] = len(nbv); nbv.append(nb)
    for a in nacc:
        if 'bufferView' in a: a['bufferView'] = bmap[a['bufferView']]
    for im in js.get('images', []):
        if 'bufferView' in im: im['bufferView'] = bmap[im['bufferView']]
    js['bufferViews'] = nbv
    js['buffers'][0]['byteLength'] = len(out)
    write_glb(dst, js, out)


if __name__ == '__main__' and len(sys.argv) > 1 and sys.argv[1] == 'decimate':
    if len(sys.argv) > 5:
        MAXF = float(sys.argv[5])
    if len(sys.argv) > 6:
        NKEY = float(sys.argv[6])
    if len(sys.argv) > 7:
        UVKEY = float(sys.argv[7])
    decimate(sys.argv[2], sys.argv[3], int(sys.argv[4]))
