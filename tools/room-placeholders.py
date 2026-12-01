"""Временные иконки вещей комнаты (волна 2б, до листов Codex в Task 4): старые вещи — прежняя иконка вещи домика,
новые — заглушка с первыми буквами названия. pack.py с настоящими листами перезапишет их. Запуск: python tools/room-placeholders.py"""
import json, os, re, shutil, subprocess
from PIL import Image, ImageDraw, ImageFont

OUT = 'public/assets/icons'
src = open('src/engine/catalog.ts', encoding='utf8').read()
for code, name in re.findall(r"thing\((\d+), '\w+', '([^']+)'", src):
    dst = f'{OUT}/thing-{code}.webp'
    old = f'{OUT}/decor-{code}.webp'
    if os.path.exists(old):
        shutil.copyfile(old, dst)
        continue
    im = Image.new('RGBA', (112, 112), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([6, 6, 106, 106], 22, fill=(240, 226, 196, 255), outline=(122, 74, 36, 255), width=4)
    try:
        f = ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 30)
    except OSError:
        f = ImageFont.load_default()
    d.text((56, 56), name[:2], fill=(74, 35, 20, 255), font=f, anchor='mm')
    im.save(dst, 'WEBP', quality=90)
print('ok')
