"""Серый макет кадра комнаты для Codex (волна 2б): одинаковая геометрия всех шести комнат.
Задняя стена, боковые стены, пол, окно с подоконником (0.50–0.72 × 0.12–0.46) и пустой правый угол под ёлку (0.73–0.97).
Запуск: python tools/room-template.py → work/room-template.png (1536×864)."""
from PIL import Image, ImageDraw

W, H = 1536, 864
im = Image.new('RGB', (W, H), (150, 150, 150))
d = ImageDraw.Draw(im)
X = lambda f: round(f * W)
Y = lambda f: round(f * H)
d.polygon([(0, 0), (X(0.06), 0), (X(0.06), Y(0.62)), (0, Y(0.72))], fill=(120, 120, 120))  # левая стена
d.polygon([(W, 0), (X(0.94), 0), (X(0.94), Y(0.62)), (W, Y(0.72))], fill=(120, 120, 120))  # правая стена
d.rectangle([X(0.06), 0, X(0.94), Y(0.62)], fill=(175, 175, 175))  # задняя стена
d.polygon([(0, Y(0.72)), (X(0.06), Y(0.62)), (X(0.94), Y(0.62)), (W, Y(0.72)), (W, H), (0, H)], fill=(105, 105, 105))  # пол
d.rectangle([X(0.50), Y(0.12), X(0.72), Y(0.46)], fill=(210, 225, 245), outline=(60, 60, 60), width=6)  # окно
d.line([X(0.61), Y(0.12), X(0.61), Y(0.46)], fill=(60, 60, 60), width=5)
d.line([X(0.50), Y(0.29), X(0.72), Y(0.29)], fill=(60, 60, 60), width=5)
d.rectangle([X(0.48), Y(0.46), X(0.74), Y(0.49)], fill=(90, 90, 90))  # подоконник (пустой)
d.rectangle([X(0.73), Y(0.20), X(0.97), Y(0.97)], outline=(200, 60, 60), width=4)  # правый угол — пусто, тут встанет ёлка
im.save('work/room-template.png')
print('work/room-template.png', im.size)
