#!/usr/bin/env python3
"""Turns the game's own texture files (ground, road, walls, facades, water, sky) into KTX2 files.

The original JPG/PNG files are never changed or deleted: each one gets a .ktx2 file beside it, and the game
falls back to the original if a .ktx2 cannot be loaded.

Settings per kind of texture:
  colour (diff / color)      ETC1S quality 255 with mipmaps, sRGB.  If it comes out below 36 dB PSNR it is redone in UASTC.
  roughness / metal-rough    ETC1S quality 255 with mipmaps, linear. Below 38 dB -> UASTC.
  normal maps, terrain mix   UASTC (quality 3) + zstd, linear, mipmaps.  ETC1S is never used for these.
  sky photos                 UASTC (quality 3) + zstd, sRGB, no mipmaps (the game loads them without mipmaps). Below 40 dB -> left as JPG.
Each result is decoded again and compared with the original (PSNR); the report goes to envtex_report.txt.
"""
import glob, os, subprocess, sys, math
from PIL import Image
import numpy as np

def kind(p):
    b = os.path.basename(p)
    if "/sky/" in p: return "sky"
    if "nor_gl" in b or "normalgl" in b or b == "water_normal.png": return "normal"
    if b == "terrain_mix.png": return "data"
    if "_rough_" in b or b.endswith("_mr.jpg"): return "rough"
    return "colour"

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0: raise RuntimeError(" ".join(cmd) + "\n" + r.stdout[-400:] + r.stderr[-400:])

def encode(png, out, srgb, uastc, mips):
    cmd = ["ktx", "create", "--format", "R8G8B8_SRGB" if srgb else "R8G8B8_UNORM", "--assign-tf", "srgb" if srgb else "linear"]
    if mips: cmd += ["--generate-mipmap"]
    if uastc: cmd += ["--encode", "uastc", "--uastc-quality", "3", "--zstd", "18"]
    else: cmd += ["--encode", "basis-lz", "--qlevel", "255", "--clevel", "4"]
    if os.path.exists(out): os.remove(out)
    run(cmd + [png, out])

def psnr(orig_png, ktx):
    try:
        if os.path.exists("/tmp/dec.png"): os.remove("/tmp/dec.png")
        run(["ktx", "extract", "--transcode", "rgba8", "--level", "0", ktx, "/tmp/dec.png"])
        a = np.asarray(Image.open(orig_png).convert("RGB"), dtype=np.float64)
        b = np.asarray(Image.open("/tmp/dec.png").convert("RGB"), dtype=np.float64)
        if a.shape != b.shape: return -1.0
        m = ((a - b) ** 2).mean()
        return 99.0 if m == 0 else 10 * math.log10(255 * 255 / m)
    except Exception as e:
        print("psnr failed", ktx, str(e)[:200]); return -1.0

files = sorted(glob.glob("models/tex/**/*.jpg", recursive=True) + glob.glob("models/tex/**/*.png", recursive=True) + glob.glob("models/sky/*.jpg"))
files = [f for f in files if "/baked/" not in f]
rep = []
for f in files:
    k = kind(f); out = os.path.splitext(f)[0] + ".ktx2"
    im = Image.open(f).convert("RGB"); w, h = im.size
    if k != "sky": im = im.transpose(Image.FLIP_TOP_BOTTOM)   # the game loads these with invertY: store them the way they end up on the GPU
    im.save("/tmp/in.png")
    srgb = k in ("colour", "sky"); mips = k != "sky"
    mode = "uastc" if k in ("normal", "data", "sky") else "etc1s"
    try:
        encode("/tmp/in.png", out, srgb, mode == "uastc", mips)
        q = psnr("/tmp/in.png", out)
        lim = {"colour": 36, "rough": 38}.get(k)
        if lim and 0 <= q < lim:
            mode = "uastc"; encode("/tmp/in.png", out, srgb, True, mips); q = psnr("/tmp/in.png", out)
        if k == "sky" and 0 <= q < 40:
            os.remove(out); mode = "kept-jpg"
        if q < 0 and os.path.exists(out): mode += "(psnr?)"
    except Exception as e:
        print("FAILED", f, str(e)[:300]); mode = "FAILED"; q = -1
        if os.path.exists(out): os.remove(out)
    ks = os.path.getsize(out) if os.path.exists(out) else 0
    line = "%s %s %dx%d %s %d %d %.1f" % (f, k, w, h, mode, os.path.getsize(f), ks, q)
    print(line); rep.append(line)
open("envtex_report.txt", "w").write("file kind size mode orig_bytes ktx2_bytes psnr_db\n" + "\n".join(rep) + "\n")
