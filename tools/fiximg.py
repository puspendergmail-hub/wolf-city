# Re-encode every embedded image of a GLB with Pillow (same format, high quality) so strict encoders accept slightly broken JPG/PNG files.
import sys, io
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from glbtool import read_glb, write_glb
from PIL import Image, ImageFile
ImageFile.LOAD_TRUNCATED_IMAGES = True
src, dst = sys.argv[1], sys.argv[2]
j, b = read_glb(src)
out = bytearray(); views = j['bufferViews']; newviews = []
img_views = {im['bufferView']: im for im in j.get('images', []) if 'bufferView' in im}
for i, bv in enumerate(views):
    o = bv.get('byteOffset', 0); data = bytes(b[o:o + bv['byteLength']])
    if i in img_views:
        im = img_views[i]
        try:
            I = Image.open(io.BytesIO(data)); I.load()
            buf = io.BytesIO()
            if im.get('mimeType') == 'image/png': I.save(buf, 'PNG')
            else: I.convert('RGB').save(buf, 'JPEG', quality=95)
            data = buf.getvalue()
        except Exception as e:
            print('image', i, 'kept as is:', e)
    while len(out) % 4: out.append(0)
    nb = dict(bv); nb['byteOffset'] = len(out); nb['byteLength'] = len(data); nb['buffer'] = 0
    out += data; newviews.append(nb)
j['bufferViews'] = newviews; j['buffers'] = [{'byteLength': len(out)}]
write_glb(dst, j, bytes(out))
