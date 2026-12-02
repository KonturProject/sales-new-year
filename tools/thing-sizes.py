"""Размеры картинок вещей комнаты (ширина×высота thing-<код>-0.webp) → src/room/thingSize.ts.

Рамки вещей считаются в чистой функции (src/room/view.ts), ей нужны пропорции картинок без загрузки.
Запуск после tools/pack.py: python tools/thing-sizes.py
"""
import glob
import os
import re

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rows = []
for path in sorted(glob.glob(os.path.join(ROOT, 'public', 'assets', 'room', 'thing-*-0.webp'))):
    code = int(re.search(r'thing-(\d+)-0\.webp$', path).group(1))
    with Image.open(path) as im:
        rows.append(f'  {code}: [{im.width}, {im.height}],')
out = os.path.join(ROOT, 'src', 'room', 'thingSize.ts')
with open(out, 'w', encoding='utf8', newline='\n') as f:
    f.write('// Сгенерировано tools/thing-sizes.py — не править руками.\n')
    f.write('/** Ширина и высота картинки вещи комнаты (все цвета одного размера). */\n')
    f.write('export const THING_SIZE: Readonly<Record<number, readonly [number, number]>> = {\n')
    f.write('\n'.join(rows) + '\n};\n')
print(len(rows), 'вещей')
