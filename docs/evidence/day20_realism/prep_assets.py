"""Prepare the CC0 assets for the 3D farm (Day 20 realism request). Inputs: verified downloads in scratchpad/dl. Outputs: frontend/public/assets/cc0/.

Processing is recorded in frontend/public/assets/cc0/SOURCES.md. Nothing here is fetched; it only reads the downloaded files.
"""
import json
import os
import struct
import sys

import numpy as np
from PIL import Image

SCR = r'C:\Users\chant\AppData\Local\Temp\claude\ddd72129c11b3cc9\bc5aff4d-d234-41ef-8b90-b6c6f17efc6c\scratchpad\dl'
PH = os.path.join(SCR, 'ph')
UAL = os.path.join(SCR, 'ual2', 'Universal Animation Library 2 [Standard]')
OUT = r'D:\Mekong-RiceTwin\frontend\public\assets\cc0'
os.makedirs(os.path.join(OUT, 'sky'), exist_ok=True)
os.makedirs(os.path.join(OUT, 'textures'), exist_ok=True)
os.makedirs(os.path.join(OUT, 'people'), exist_ok=True)
Image.MAX_IMAGE_PIXELS = None


def save_jpg(img, rel, q=85):
    p = os.path.join(OUT, rel)
    img.save(p, 'JPEG', quality=q, optimize=True, progressive=True)
    print(rel, os.path.getsize(p))


# 1. Sky: 8192x4096 tonemapped JPG -> 4096x2048 (background); the 1k HDR is copied unchanged (image-based lighting).
sky = Image.open(os.path.join(PH, 'sky_tonemapped.jpg')).convert('RGB').resize((4096, 2048), Image.LANCZOS)
save_jpg(sky, 'sky/kloofendal_48d_partly_cloudy_puresky_4k.jpg', 82)
with open(os.path.join(PH, 'kloofendal_48d_partly_cloudy_puresky_1k.hdr'), 'rb') as f, open(os.path.join(OUT, 'sky', 'kloofendal_48d_partly_cloudy_puresky_1k.hdr'), 'wb') as g:
    g.write(f.read())
print('sky/kloofendal_48d_partly_cloudy_puresky_1k.hdr copied')

# 2. Paddy mud: brightness detail only (grey, mean 0.80), so the simulated soil-wetness colour still sets the hue. 512 px + its normal map.
mud = np.asarray(Image.open(os.path.join(PH, 'brown_mud_diff_1k.jpg')).convert('L').resize((512, 512), Image.LANCZOS), dtype=np.float64) / 255
mud = 0.80 + (mud - mud.mean()) * (0.22 / max(mud.std(), 1e-6))  # fixed mean and contrast
save_jpg(Image.fromarray(np.clip(mud * 255, 0, 255).astype(np.uint8), 'L'), 'textures/brown_mud_grey_512.jpg')
save_jpg(Image.open(os.path.join(PH, 'brown_mud_nor_gl_1k.jpg')).convert('RGB').resize((512, 512), Image.LANCZOS), 'textures/brown_mud_nor_gl_512.jpg', 90)

# 3. Shrinkage cracks: a mask (white = crack) from the dark lines of the cracked-mud photo; used as an alpha map whose opacity follows the simulation.
cr = np.asarray(Image.open(os.path.join(PH, 'mud_cracked_dry_03_diff_1k.jpg')).convert('L'), dtype=np.float64) / 255
lo, hi = np.percentile(cr, 4), np.percentile(cr, 22)
mask = np.clip((hi - cr) / max(hi - lo, 1e-6), 0, 1) ** 1.2
save_jpg(Image.fromarray((mask * 255).astype(np.uint8), 'L'), 'textures/mud_cracks_mask_1k.jpg', 88)
save_jpg(Image.open(os.path.join(PH, 'mud_cracked_dry_03_nor_gl_1k.jpg')).convert('RGB').resize((512, 512), Image.LANCZOS), 'textures/mud_cracked_dry_03_nor_gl_512.jpg', 90)

# 4. Grass for bunds and the land between fields: 1k diffuse + normal, unchanged except re-encoding.
save_jpg(Image.open(os.path.join(PH, 'aerial_grass_rock_diff_1k.jpg')).convert('RGB'), 'textures/aerial_grass_rock_diff_1k.jpg', 85)
save_jpg(Image.open(os.path.join(PH, 'aerial_grass_rock_nor_gl_1k.jpg')).convert('RGB').resize((512, 512), Image.LANCZOS), 'textures/aerial_grass_rock_nor_gl_512.jpg', 90)


# 5. People: keep only the animations the farm uses (the 43-clip library is 8 MB). Rebuilds the GLB with only the referenced buffer views.
KEEP = ['Farm_Harvest', 'Farm_PlantSeed', 'Farm_Watering', 'Walk_Carry_Loop', 'Idle_FoldArms_Loop']


def read_glb(p):
    b = open(p, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    off = 20 + jl
    bl = struct.unpack('<I', b[off:off + 4])[0]
    return j, b[off + 8: off + 8 + bl]


def write_glb(j, binary, p):
    while len(binary) % 4:
        binary += b'\0'
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4:
        js += b' '
    total = 12 + 8 + len(js) + 8 + len(binary)
    with open(p, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(binary), 0x004E4942) + binary)
    print(os.path.relpath(p, OUT), os.path.getsize(p))


def repack(src, dst, keep_anims):
    j, binary = read_glb(src)
    if keep_anims is not None:
        j['animations'] = [a for a in j.get('animations', []) if a['name'] in keep_anims]
        missing = set(keep_anims) - {a['name'] for a in j['animations']}
        assert not missing, missing
    used = set()
    for m in j.get('meshes', []):
        for pr in m['primitives']:
            used.update(pr['attributes'].values())
            if 'indices' in pr:
                used.add(pr['indices'])
    for s in j.get('skins', []):
        if 'inverseBindMatrices' in s:
            used.add(s['inverseBindMatrices'])
    for a in j.get('animations', []):
        for smp in a['samplers']:
            used.update([smp['input'], smp['output']])
    acc_map, new_acc = {}, []
    for i, a in enumerate(j['accessors']):
        if i in used:
            acc_map[i] = len(new_acc)
            new_acc.append(a)
    bv_map, new_bv, out = {}, [], bytearray()
    for a in new_acc:
        bvi = a['bufferView']
        if bvi not in bv_map:
            bv = dict(j['bufferViews'][bvi])
            data = binary[bv.get('byteOffset', 0): bv.get('byteOffset', 0) + bv['byteLength']]
            while len(out) % 4:
                out.append(0)
            bv['byteOffset'] = len(out)
            out += data
            bv_map[bvi] = len(new_bv)
            new_bv.append(bv)
        a['bufferView'] = bv_map[bvi]
    for m in j.get('meshes', []):
        for pr in m['primitives']:
            pr['attributes'] = {k: acc_map[v] for k, v in pr['attributes'].items()}
            if 'indices' in pr:
                pr['indices'] = acc_map[pr['indices']]
    for s in j.get('skins', []):
        if 'inverseBindMatrices' in s:
            s['inverseBindMatrices'] = acc_map[s['inverseBindMatrices']]
    for a in j.get('animations', []):
        for smp in a['samplers']:
            smp['input'] = acc_map[smp['input']]
            smp['output'] = acc_map[smp['output']]
    assert not any('images' in j or 'bufferView' in x for x in j.get('images', []))
    j['accessors'], j['bufferViews'] = new_acc, new_bv
    j['buffers'] = [{'byteLength': len(out)}]
    write_glb(j, bytes(out), dst)


repack(os.path.join(UAL, 'Unreal-Godot', 'UAL2_Standard.glb'), os.path.join(OUT, 'people', 'ual2_mannequin_m_farm.glb'), KEEP)
repack(os.path.join(UAL, 'Female Mannequin', 'Unreal-Godot', 'Mannequin_F.glb'), os.path.join(OUT, 'people', 'ual2_mannequin_f.glb'), None)
