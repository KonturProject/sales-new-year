"""Картинки поляны Снегурочек: python tools/pack_snow.py [папка с заданиями]
Утверждённые работы Codex — в SNOW_JOBS; нет работы — заглушка (замысел, раздел 10: поляна выходит на временных
маскотах в зимних нарядах). Результат — public/assets/snow. В конце печатает, что пока заглушка."""
import json
import math
import os
import sys
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figures import figure_cells, grid  # noqa: E402

JOBS = sys.argv[1] if len(sys.argv) > 1 else 'work/agent-exchange/jobs'
OUT = 'public/assets/snow'
os.makedirs(OUT, exist_ok=True)
CELL_W, CELL_H, FOOT = 288, 384, 376
SACK = 256

# id утверждённых работ («нравится» владельца); None — заглушка
SNOW_JOBS = {
    # листы поз в выбранных нарядах Снегурочек: владелец 05.12 поручил Claude проверить и поставить их самому
    'mascot': {'sr1': 'snow-poses-sr1-001', 'sr2': 'snow-poses-sr2-001', 'sr3': 'snow-poses-sr3-001',
               'sr5': 'snow-poses-sr5-001', 'sr6': 'snow-poses-sr6-001', 'sr9': 'snow-poses-sr9-001'},
    # «нравится» владельца 05.12: фон, мешок, сладости, корона
    'sweets': 'snow-sweets-001', 'sack': 'snow-sack-001', 'glade': 'snow-glade-001', 'crown': 'snow-crown-001',
}
stubs = []


def job_png(job):
    d = f'{JOBS}/{job}/workspace/assets'
    files = sorted(f for f in os.listdir(d) if f.endswith('.png')) if os.path.isdir(d) else []
    return Image.open(f'{d}/{files[0]}').convert('RGBA') if files else None


def save(im, path, quality=90):
    im.save(path, 'WEBP', quality=quality, method=6, alpha_quality=100)
    print(f'{path}: {im.width}×{im.height}, {os.path.getsize(path) // 1024} КБ')


def cells_of(sheet, cols, rows):
    w, h = sheet.width // cols, sheet.height // rows
    return [sheet.crop((c * w, r * h, c * w + w, r * h + h)) for r in range(rows) for c in range(cols)]


def join(cells, cols=4):
    rows = math.ceil(len(cells) / cols)
    im = Image.new('RGBA', (CELL_W * cols, CELL_H * rows))
    for i, c in enumerate(cells):
        im.alpha_composite(c.resize((CELL_W, CELL_H), Image.LANCZOS) if c.size != (CELL_W, CELL_H) else c, (i % cols * CELL_W, i // cols * CELL_H))
    return im


# ---------------------------------------------------------------- маскоты
# заглушка: кадры зимнего листа площади (run 0–3, stand 4, box 5, reach 6, joy 7) → stand, idle, joy, phew, step, 3 танца
STUB_CELLS = [4, 4, 7, 4, 0, 7, 6, 7]
for key, job in SNOW_JOBS['mascot'].items():
    src = job_png(job) if job else None
    if src:
        # лист поз Codex 4×2: рост по стоящей (клетка 0), ноги на одной линии ряда — как у площади
        cells = figure_cells(grid(src, 4, 2), 4, 0)
    else:
        square = Image.open(f'public/assets/mascot-{key}.webp').convert('RGBA')
        cells = [cells_of(square, 4, square.height // CELL_H)[i] for i in STUB_CELLS]
        stubs.append(f'маскот {key}')
    save(join(cells), f'{OUT}/mascot-{key}.webp')


# ---------------------------------------------------------------- мешок: 6 кадров в ряд, низ на одной линии
def stub_sack():
    im = Image.new('RGBA', (SACK * 6, SACK))
    d = ImageDraw.Draw(im)
    canvas, dark, rope = (214, 178, 122, 255), (148, 104, 58, 255), (120, 72, 36, 255)
    for i, h in enumerate([0.32, 0.55, 0.7, 0.85, 0.95, 0.6]):
        x0, bottom = i * SACK, SACK - 6
        top = bottom - round(SACK * h)
        w = 0.82 if i in (0,) else 0.7
        left, right = x0 + round(SACK * (1 - w) / 2), x0 + round(SACK * (1 + w) / 2)
        d.ellipse((left, top + (bottom - top) * 0.18, right, bottom), fill=canvas, outline=dark, width=5)
        if i not in (0, 5):
            neck = x0 + SACK // 2
            d.polygon([(neck - 34, top + 6), (neck + 34, top + 6), (neck + 22, top + (bottom - top) * 0.3), (neck - 22, top + (bottom - top) * 0.3)], fill=canvas, outline=dark)
            d.line((neck - 26, top + (bottom - top) * 0.26, neck + 26, top + (bottom - top) * 0.26), fill=rope, width=7)
        if i == 4:
            for j, c in enumerate([(230, 60, 70), (70, 160, 230), (250, 200, 60)]):
                cx = x0 + SACK // 2 - 30 + j * 30
                d.ellipse((cx - 14, top - 10, cx + 14, top + 18), fill=c + (255,))
        if i == 5:
            d.ellipse((left + 10, top + (bottom - top) * 0.1, right - 10, top + (bottom - top) * 0.36), fill=dark)
    return im


src = job_png(SNOW_JOBS['sack']) if SNOW_JOBS['sack'] else None
if src:
    sack = Image.new('RGBA', (SACK * 6, SACK))
    for i, c in enumerate(cells_of(src, 3, 2)):
        b = c.getchannel('A').getbbox() or (0, 0, c.width, c.height)
        cut = c.crop(b)
        k = min(SACK / cut.width, SACK / cut.height)
        cut = cut.resize((max(1, round(cut.width * k)), max(1, round(cut.height * k))), Image.LANCZOS)
        sack.alpha_composite(cut, (i * SACK + (SACK - cut.width) // 2, SACK - cut.height))
else:
    sack = stub_sack()
    stubs.append('мешок')
save(sack, f'{OUT}/sack.webp')

# ---------------------------------------------------------------- сладости: 12 кадров, атлас Phaser (JSON-hash)
SWEET = 64
src = job_png(SNOW_JOBS['sweets']) if SNOW_JOBS['sweets'] else None
sweets = []
if src:
    for c in cells_of(src, 4, 3):
        b = c.getchannel('A').getbbox() or (0, 0, c.width, c.height)
        cut = c.crop(b)
        k = SWEET / max(cut.width, cut.height)
        cut = cut.resize((max(1, round(cut.width * k)), max(1, round(cut.height * k))), Image.LANCZOS)
        cell = Image.new('RGBA', (SWEET, SWEET))
        cell.alpha_composite(cut, ((SWEET - cut.width) // 2, (SWEET - cut.height) // 2))
        sweets.append(cell)
else:
    colors = [(231, 76, 60), (52, 152, 219), (241, 196, 15), (46, 204, 113), (155, 89, 182), (230, 126, 34)]
    for i in range(12):
        cell = Image.new('RGBA', (SWEET, SWEET))
        d = ImageDraw.Draw(cell)
        c = colors[i % 6] + (255,)
        if i < 6:
            d.ellipse((12, 12, 52, 52), fill=c, outline=(255, 255, 255, 255), width=4)
            d.polygon([(12, 32), (2, 22), (2, 42)], fill=c)
            d.polygon([(52, 32), (62, 22), (62, 42)], fill=c)
        else:
            d.rounded_rectangle((24, 4, 40, 60), 8, fill=(255, 255, 255, 255))
            for y in range(8, 60, 12):
                d.line((24, y, 40, y + 8), fill=c, width=5)
        sweets.append(cell)
    stubs.append('сладости')
sheet = Image.new('RGBA', (SWEET * 12 + 2 * 11, SWEET))
frames = {}
for i, cell in enumerate(sweets):
    x = i * (SWEET + 2)
    sheet.alpha_composite(cell, (x, 0))
    frames[f'sweet-{i}'] = {'frame': {'x': x, 'y': 0, 'w': SWEET, 'h': SWEET}, 'rotated': False, 'trimmed': False,
                            'spriteSourceSize': {'x': 0, 'y': 0, 'w': SWEET, 'h': SWEET}, 'sourceSize': {'w': SWEET, 'h': SWEET}}
save(sheet, f'{OUT}/sweets.webp')
json.dump({'frames': frames, 'meta': {'image': 'sweets.webp', 'size': {'w': sheet.width, 'h': sheet.height}, 'scale': '1'}},
          open(f'{OUT}/sweets.json', 'w', encoding='utf-8'), separators=(',', ':'))

# ---------------------------------------------------------------- фон поляны 1920×1080 и уменьшенный для миниатюры
src = job_png(SNOW_JOBS['glade']) if SNOW_JOBS['glade'] else None
if src:
    glade = src.convert('RGB').resize((1920, 1080), Image.LANCZOS)
else:
    glade = Image.new('RGB', (1920, 1080))
    d = ImageDraw.Draw(glade)
    horizon = round(1080 * 0.41)
    top, low = (0x1b, 0x25, 0x60), (0x6f, 0x7f, 0xc0)
    for y in range(horizon):
        t = y / horizon
        d.line((0, y, 1920, y), fill=tuple(round(a + (b - a) * t) for a, b in zip(top, low)))
    for y in range(horizon, 1080):
        t = (y - horizon) / (1080 - horizon)
        d.line((0, y, 1920, y), fill=tuple(round(a + (b - a) * t) for a, b in zip((0xdf, 0xe9, 0xff), (0xf4, 0xf8, 0xff))))
    cx, cy, rw, rh = 960, round(1080 * 0.72), round(1920 * 0.24 / 2), round(1920 * 0.105 / 2)
    d.ellipse((cx - rw, cy - rh, cx + rw, cy + rh), fill=(0xd2, 0xdc, 0xf2))
    stubs.append('фон поляны')
glade.save(f'{OUT}/glade.jpg', quality=86, optimize=True, progressive=True)
glade.resize((960, 540), Image.LANCZOS).save(f'{OUT}/glade-small.jpg', quality=84, optimize=True, progressive=True)
print(f'{OUT}/glade.jpg, glade-small.jpg')

# ---------------------------------------------------------------- корона (часть 3)
src = job_png(SNOW_JOBS['crown']) if SNOW_JOBS['crown'] else None
if src:
    b = src.getchannel('A').getbbox()
    crown = src.crop(b).resize((256, round(256 * (b[3] - b[1]) / (b[2] - b[0]))), Image.LANCZOS)
else:
    crown = Image.new('RGBA', (256, 160))
    ImageDraw.Draw(crown).polygon([(8, 150), (8, 40), (68, 100), (128, 10), (188, 100), (248, 40), (248, 150)], fill=(245, 196, 81, 255), outline=(160, 110, 30, 255))
    stubs.append('корона')
save(crown, f'{OUT}/crown.webp')

print('заглушки: ' + (', '.join(stubs) if stubs else 'нет'))
