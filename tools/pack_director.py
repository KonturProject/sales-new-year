"""Генеральный директор перед салютом (спека финала, раздел 16): python tools/pack_director.py [папка с заданиями]
Рисунки Codex (поза «рука поднята» — лист из двух нарядов, поза «руки вверх» — по файлу на наряд) → одинаковые холсты
public/assets/finale/director-<наряд>-{wave,cheer}.webp. Наряды: 1 — шуба, 2 — худи. Вторая поза подгоняется по лицу
(размер и место), чтобы при смене картинки голова не прыгала; низ обеих — по краю холста. Фото и имена сюда не попадают."""
import os
import sys

import numpy as np
from PIL import Image

JOBS = sys.argv[1] if len(sys.argv) > 1 else 'work/agent-exchange/jobs'
OUT = 'public/assets/finale'
WAVE = 'people-director-003'
CHEER = {1: 'director-cheer-coat-003', 2: 'director-cheer-hoodie-003'}
W, H = 1300, 1000
# рост «руки вверх» — до макушки; над ней запас холста под кисти
TALL = 900


def load(job, name):
    return Image.open(f'{JOBS}/{job}/workspace/assets/{name}.png').convert('RGBA')


def flat(im):
    """Серый рисунок на среднем фоне — для сравнения лиц."""
    bg = Image.new('RGBA', im.size, (128, 128, 128, 255))
    bg.alpha_composite(im)
    return np.asarray(bg.convert('L'), dtype=np.float32)


def best(face, scene):
    """Где в `scene` лицо `face`: (сходство, x, y) — нормированная корреляция через БПФ."""
    f = face - face.mean()
    shape = [a + b for a, b in zip(scene.shape, face.shape)]
    corr = np.fft.irfft2(np.fft.rfft2(scene, shape) * np.conj(np.fft.rfft2(f, shape)), shape)
    one = np.conj(np.fft.rfft2(np.ones_like(face), shape))
    s1 = np.fft.irfft2(np.fft.rfft2(scene, shape) * one, shape)
    s2 = np.fft.irfft2(np.fft.rfft2(scene * scene, shape) * one, shape)
    var = s2 - s1 * s1 / face.size
    # ровный фон ни на что не похож: там делить почти на ноль нельзя
    ncc = np.where(var > 100 * face.size, corr / np.sqrt(np.maximum(var, 1) * (f * f).sum()), -1)[:scene.shape[0] - face.shape[0], :scene.shape[1] - face.shape[1]]
    y, x = np.unravel_index(np.argmax(ncc), ncc.shape)
    return float(ncc[y, x]), int(x), int(y)


def head(im):
    """Лицо на рисунке «рука поднята»: кожа выше плеч, правее поднятой кисти."""
    a = np.asarray(im).astype(int)
    skin = (a[..., 3] > 200) & (a[..., 0] > 190) & (a[..., 0] - a[..., 2] > 60) & (a[..., 1] > 110) & (a[..., 1] < 200)
    skin[int(im.height * 0.34):] = False
    skin[:, :int(im.width * 0.33)] = False
    ys, xs = np.nonzero(skin)
    return tuple(int(v) for v in (np.percentile(xs, 2), np.percentile(ys, 2), np.percentile(xs, 98), np.percentile(ys, 98)))


def save(im, path):
    im.save(path, 'WEBP', quality=88, method=6, alpha_quality=100)
    print(f'{path}: {im.width}×{im.height}, {os.path.getsize(path) // 1024} КБ')


sheet = load(WAVE, 'person')
for look, job in CHEER.items():
    half = sheet.width // 2
    wave = sheet.crop(((look - 1) * half, 0, look * half, sheet.height))
    wave = wave.crop(wave.getbbox())
    k = TALL / wave.height
    wave = wave.resize((round(wave.width * k), TALL), Image.LANCZOS)
    x0, y0, x1, y1 = head(wave)
    cx = (x0 + x1) // 2  # середина лица — середина холста
    canvas = Image.new('RGBA', (W, H))
    canvas.alpha_composite(wave, (W // 2 - cx, H - TALL))
    save(canvas, f'{OUT}/director-{look}-wave.webp')

    cheer = load(job, 'cheer')
    cheer = cheer.crop(cheer.getbbox())
    q = 0.25  # лицо ищем на четверти размера
    small = wave.resize((round(wave.width * q), round(wave.height * q)), Image.LANCZOS)
    face = flat(small)[round(y0 * q):round(y1 * q), round(x0 * q):round(x1 * q)]
    found = (-1, 0, 0, 1)
    for s in np.arange(0.7, 1.3, 0.01):
        im = cheer.resize((round(cheer.width * s * q), round(cheer.height * s * q)), Image.LANCZOS)
        if im.height > face.shape[0] and im.width > face.shape[1]:
            found = max(found, (*best(face, flat(im)), float(s)))
    score, fx, fy, s = found
    big = cheer.resize((round(cheer.width * s), round(cheer.height * s)), Image.LANCZOS)
    left = W // 2 - cx + x0 - round(fx / q)
    top = H - TALL + y0 - round(fy / q)
    print(f'наряд {look}: лицо совпало на {score:.2f}, масштаб {s:.2f}, рисунок {big.size} в точке ({left}, {top}), низ {top + big.height} из {H}')
    canvas = Image.new('RGBA', (W, H))
    canvas.paste(big, (left, top), big)
    save(canvas, f'{OUT}/director-{look}-cheer.webp')
