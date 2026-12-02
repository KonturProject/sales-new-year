"""Перекраска вещей комнаты по ключевому цвету #d23cc8: python tools/test_recolor.py"""
import os
import sys
import unittest

from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from recolor import recolor  # noqa: E402


def px(im, x):
    return im.getpixel((x, 0))


class Recolor(unittest.TestCase):
  def test_key_pixel_takes_palette_color_with_its_shading(self):
      im = Image.new('RGBA', (4, 1))
      im.putpixel((0, 0), (0xd2, 0x3c, 0xc8, 255))  # ключ в среднем тоне
      im.putpixel((1, 0), (0x8a, 0x26, 0x82, 255))  # ключ в тени
      out = recolor(im, '#2f6b4a')
      r, g, b, a = px(out, 0)
      assert a == 255 and g > r and g > b  # зелёный
      assert all(abs(c - t) <= 12 for c, t in zip((r, g, b), (0x2f, 0x6b, 0x4a)))
      assert sum(px(out, 1)[:3]) < sum(px(out, 0)[:3])  # тень темнее


  def test_other_colors_stay(self):
      im = Image.new('RGBA', (3, 1))
      for i, c in enumerate([(255, 255, 255, 255), (0xe0, 0xb0, 0x40, 255), (0xb8, 0xc8, 0xe8, 255)]):
          im.putpixel((i, 0), c)
      out = recolor(im, '#2f6b4a')
      assert [px(out, i) for i in range(3)] == [px(im, i) for i in range(3)]


  def test_transparent_stays_transparent(self):
      im = Image.new('RGBA', (1, 1), (0xd2, 0x3c, 0xc8, 0))
      assert recolor(im, '#2f6b4a').getpixel((0, 0))[3] == 0


  def test_pale_key_glow_is_recolored_but_pink_skin_stays(self):
    im = Image.new('RGBA', (2, 1))
    im.putpixel((0, 0), (0xf2, 0xb8, 0xee, 255))  # бледное свечение ключа
    im.putpixel((1, 0), (0xf4, 0xb0, 0xb8, 255))  # розовые ушки котика
    out = recolor(im, '#2f6b4a')
    r, g, b, _ = px(out, 0)
    self.assertTrue(g > r and g > b)
    self.assertEqual(px(out, 1), px(im, 1))


if __name__ == '__main__':
  unittest.main()
