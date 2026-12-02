"""Перекраска вещей комнаты (волна 2б): части, закрашенные ключевым пурпуром #d23cc8, получают цвет палитры
с той же светотенью; остальные пиксели не меняются."""
import numpy as np
from PIL import Image

KEY_HUE = (285 / 360, 325 / 360)
KEY_VALUE = 0xd2 / 255  # яркость ключа в среднем тоне: такой пиксель получает цвет палитры как есть


def key_mask(rgb: np.ndarray) -> np.ndarray:
    """Пиксели ключа: тон 285°–325°, насыщенность > 0.10 (бледное свечение ключа тоже), яркость > 0.25 (rgb — 0…1)."""
    mx = rgb.max(-1)
    mn = rgb.min(-1)
    d = np.where(mx - mn == 0, 1e-9, mx - mn)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6
    sat = np.where(mx == 0, 0, (mx - mn) / np.where(mx == 0, 1, mx))
    return (hue >= KEY_HUE[0]) & (hue <= KEY_HUE[1]) & (sat > 0.10) & (mx > 0.25)


def recolor(im: Image.Image, color: str) -> Image.Image:
    a = np.asarray(im.convert('RGBA')).astype(np.float32) / 255
    rgb = a[..., :3]
    mask = key_mask(rgb) & (a[..., 3] > 0)
    target = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
    shade = rgb.max(-1) / KEY_VALUE
    rgb[mask] = np.clip(target[None, :] * shade[mask][:, None], 0, 1)
    return Image.fromarray(np.round(a * 255).astype('uint8'), 'RGBA')


def variants(im: Image.Image, palette: list[str]) -> list[Image.Image]:
    return [recolor(im, c) for c in palette]
