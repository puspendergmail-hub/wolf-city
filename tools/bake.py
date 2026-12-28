#!/usr/bin/env python3
"""Makes KTX2 copies of the game's canvas-drawn textures (signs, boards, glass, parking lots).

Input: PNGs saved from the running game by tools/shots.mjs (step "dump") in baked_in/ with meta.json.
Output: models/tex/baked/<id>.ktx2 and models/tex/baked/index.json (key -> file), used by main.js.
  - stored as plain (non-sRGB) RGB/RGBA, flipped the same way the canvas is uploaded, so the GPU sees the same values
  - with words on it: UASTC (quality 3) + zstd, keeps letters sharp
  - without words: ETC1S quality 255 if it stays at 40 dB PSNR or better, else UASTC
"""
import json, os, subprocess, math
from PIL import Image
import numpy as np
meta = json.load(open("baked_in/meta.json"))
os.makedirs("models/tex/baked", exist_ok=True)
idx, rep = {}, []
def run(c):
    r = subprocess.run(c, capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr[-300:])
def psnr(a_png, k):
    if os.path.exists("/tmp/d.png"): os.remove("/tmp/d.png")
    run(["ktx", "extract", "--transcode", "rgba8", "--level", "0", k, "/tmp/d.png"])
    a = np.asarray(Image.open(a_png).convert("RGBA"), float); b = np.asarray(Image.open("/tmp/d.png").convert("RGBA"), float)
    if a.shape != b.shape: return -1
    m = ((a - b) ** 2).mean(); return 99 if m == 0 else 10 * math.log10(65025 / m)
for m in meta:
    src = "baked_in/%s.png" % m["id"]
    if not m.get("ok") or not os.path.exists(src): rep.append("%s skip %s" % (m["id"], m["name"])); continue
    im = Image.open(src).convert("RGBA")
    alpha = m["alpha"] or im.getextrema()[3][0] < 255
    if m["inv"]: im = im.transpose(Image.FLIP_TOP_BOTTOM)
    (im if alpha else im.convert("RGB")).save("/tmp/b.png")
    out = "models/tex/baked/%s.ktx2" % m["id"]
    base = ["ktx", "create", "--format", "R8G8B8A8_UNORM" if alpha else "R8G8B8_UNORM", "--assign-tf", "linear"] + (["--generate-mipmap"] if m["mips"] else [])
    uastc = ["--encode", "uastc", "--uastc-quality", "3", "--zstd", "18"]
    etc = ["--encode", "basis-lz", "--qlevel", "255", "--clevel", "4"]
    try:
        text = bool(m["text"].strip("|"))
        mode = "uastc" if text else "etc1s"
        if os.path.exists(out): os.remove(out)
        run(base + (uastc if text else etc) + ["/tmp/b.png", out]); q = psnr("/tmp/b.png", out)
        if not text and 0 <= q < 40:
            os.remove(out); mode = "uastc"; run(base + uastc + ["/tmp/b.png", out]); q = psnr("/tmp/b.png", out)
        idx[m["key"]] = {"f": m["id"] + ".ktx2", "m": 1 if m["mips"] else 0}
        rep.append("%s %s %dx%d %s alpha=%d png=%d ktx2=%d psnr=%.1f %s" % (m["id"], m["name"], im.size[0], im.size[1], mode, alpha, os.path.getsize(src), os.path.getsize(out), q, m["text"][:40]))
    except Exception as e:
        rep.append("%s FAILED %s %s" % (m["id"], m["name"], str(e)[:150]))
        if os.path.exists(out): os.remove(out)
json.dump(idx, open("models/tex/baked/index.json", "w"), indent=0)
open("bake_report.txt", "w").write("\n".join(rep) + "\n")
print("\n".join(rep[-20:])); print(len(idx), "baked")
