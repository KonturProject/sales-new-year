"""Клетки фигур маскота: та же раскладка, что у площади (tools/pack.py), — для листов поз Снегурочек (tools/pack_snow.py)."""
import numpy as np
from PIL import Image

CELL_W, CELL_H, FOOT, TALL = 288, 384, 376, 322  # ячейка маскота, линия ног, рост стоящего


def clean(im):
    """Слабая дымка фона → 0, цвет под прозрачным — чёрный (иначе ореол при уменьшении)."""
    a = np.array(im.convert('RGBA')).astype(float)
    a[..., 3] = np.clip((a[..., 3] - 60) / 175, 0, 1) * 255
    a[a[..., 3] == 0] = 0
    return Image.fromarray(a.astype('uint8'), 'RGBA')


def bbox(im):
    return im.getchannel('A').point(lambda v: 255 if v > 90 else 0).getbbox()


def resize(im, k):
    """Уменьшение с домноженной альфой: край без тёмной каймы."""
    a = np.array(im).astype(np.float32)
    a[..., :3] *= a[..., 3:] / 255
    size = (max(1, round(im.width * k)), max(1, round(im.height * k)))
    ch = [Image.fromarray(a[..., i]).resize(size, Image.LANCZOS) for i in range(4)]
    b = np.stack([np.array(c) for c in ch], -1)
    al = np.clip(b[..., 3:], 1e-3, 255)
    b[..., :3] = np.where(b[..., 3:] > 0.5, b[..., :3] * 255 / al, 0)
    return Image.fromarray(np.clip(b, 0, 255).astype('uint8'), 'RGBA')


def grid(im, cols, rows):
    w, h = im.width / cols, im.height / rows
    return [clean(im.crop((round(c * w), round(r * h), round((c + 1) * w), round((r + 1) * h)))) for r in range(rows) for c in range(cols)]


def figure_cells(cells, per_row, stand, airborne=()):
    """Клетки фигур: единый рост по стоящей, ноги на одной линии ряда, центр головы по оси."""
    boxes = [bbox(c) for c in cells]
    k = TALL / (boxes[stand][3] - boxes[stand][1])
    out = []
    for i, c in enumerate(cells):
        row = range(i // per_row * per_row, min(len(cells), (i // per_row + 1) * per_row))
        floor = max(boxes[j][3] for j in row if j not in airborne)
        b = boxes[i]
        cut = resize(c.crop(b), k)
        y = FOOT - cut.height - (30 if i in airborne else round((floor - b[3]) * k))
        head = cut.crop((0, 0, cut.width, int(cut.height * .45)))
        hb = bbox(head) or (0, 0, cut.width, 1)
        x = max(0, min(CELL_W - cut.width, CELL_W // 2 - round((hb[0] + hb[2]) / 2)))
        cell = Image.new('RGBA', (CELL_W, CELL_H))
        if cut.width > CELL_W:
            cut = resize(cut, CELL_W / cut.width)
            y = FOOT - cut.height
        cell.alpha_composite(cut, (x, max(0, y)))
        out.append(cell)
    return out
