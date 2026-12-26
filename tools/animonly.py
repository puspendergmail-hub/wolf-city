# keep only the skeleton nodes and the animation (rotations; hips height) of a GLB: drop meshes, skins, images.
# usage: animonly.py in.glb out.glb clipName
import sys, json, struct
sys.path.insert(0, __import__('os').path.dirname(__file__))
import glbtool as G
src, dst, name = sys.argv[1], sys.argv[2], sys.argv[3]
js, b = G.read_glb(src)
anims = js.get('animations', [])
if not anims: print('no animation'); sys.exit(1)
a = max(anims, key=lambda x: len(x['channels']))
nodes = js['nodes']
keep = []
for ch in a['channels']:
    t = ch['target']; nn = nodes[t['node']].get('name', '')
    if t['path'] == 'rotation' or (t['path'] == 'translation' and nn.endswith('Hips')): keep.append(ch)
out = bytearray(); views = []; accs = []
def copy_acc(i):
    A = dict(js['accessors'][i]); V = js['bufferViews'][A['bufferView']]
    off = V.get('byteOffset', 0) + A.get('byteOffset', 0); n = G.NC[A['type']] * A['count'] * {5126: 4, 5123: 2, 5125: 4, 5121: 1}[A['componentType']]
    stride = V.get('byteStride')
    if stride and stride != n // A['count']:
        data = b''.join(b[off + k * stride: off + k * stride + n // A['count']] for k in range(A['count']))
    else: data = bytes(b[off:off + n])
    while len(out) % 4: out.append(0)
    views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data)}); out.extend(data)
    A['bufferView'] = len(views) - 1; A.pop('byteOffset', None); accs.append(A); return len(accs) - 1
samplers = []; chans = []; cache = {}
for ch in keep:
    s = a['samplers'][ch['sampler']]
    ki = cache.setdefault(s['input'], copy_acc(s['input'])) if s['input'] not in cache else cache[s['input']]
    oi = copy_acc(s['output'])
    samplers.append({'input': ki, 'output': oi, 'interpolation': s.get('interpolation', 'LINEAR')})
    chans.append({'sampler': len(samplers) - 1, 'target': ch['target']})
newnodes = []
for n in nodes:
    m = {k: v for k, v in n.items() if k in ('name', 'children', 'translation', 'rotation', 'scale', 'matrix')}
    newnodes.append(m)
J = {'asset': {'version': '2.0', 'generator': 'wolf animonly'}, 'scene': 0, 'scenes': js['scenes'], 'nodes': newnodes,
     'animations': [{'name': name, 'channels': chans, 'samplers': samplers}], 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(out)}]}
G.write_glb(dst, J, out)
print('ok', name, len(chans), 'channels', len(out), 'bytes')
