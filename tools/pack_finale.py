"""Картинки финала: python tools/pack_finale.py [папка с заданиями]
Листы Codex (спека финала, разделы 6 и 14.8) → клетки площади 288×384 (ноги на линии 376, рост стоящего 322), сохранённые в
половину (клетка 144×192, игра рисует ×2: на экране фигура ~140 точек, а видеопамять финала — 7 МБ вместо 29):
- люди по фото, два образа на каждого: 4×3 — стоит, машет, радуется, поклон; шаг ×4; замах снежком, говорит, хлопает,
  смеётся → public/assets/finale/people-<роль>-<образ>.webp;
- Круэлла: 4×2 — поклон, замах, говорит, хлопает; шаг ×4 → public/assets/finale/lead-extra.webp;
- маскоты: 4×1 — поклон, замах, говорит, хлопает → public/assets/finale/mascot-extra-<группа>.webp;
- ещё трое людей (спека 15.1), один образ: 4×3 как у людей → public/assets/finale/people-<роль>.webp;
- малыши групп (спека 15.2): 4×2 — бег ×4; стоит, радуется, машет, замах → общий лист 8×6, ряд — группа, клетка 96×128
  (треть клетки площади) → public/assets/finale/kids.webp.
Фото и имена сюда не попадают: только роли."""
import math
import os
import sys
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figures import CELL_H, CELL_W, figure_cells, grid, resize  # noqa: E402

JOBS = sys.argv[1] if len(sys.argv) > 1 else 'work/agent-exchange/jobs'
OUT = 'public/assets/finale'
os.makedirs(OUT, exist_ok=True)

# id работ Codex: владелец 19.12 — «добавим всех», выбор образа — в админке
PEOPLE = {(role, look): f'poses-{role}-{look}-001' for role in ('organizer', 'sales', 'product') for look in (1, 2)}
STAFF = {role: f'poses-{role}-001' for role in ('training', 'trainer', 'recruiter')}
LEAD = 'extra-lead-001'
MASCOTS = {g: f'extra-{g}-001' for g in ('sr1', 'sr2', 'sr3', 'sr5', 'sr6', 'sr9')}


def save(im, path, quality=90, k=0.5):
    im = resize(im, k)  # половина клетки: игра рисует ×2 (FINALE_K); малыши — треть
    im.save(path, 'WEBP', quality=quality, method=6, alpha_quality=100)
    print(f'{path}: {im.width}×{im.height}, {os.path.getsize(path) // 1024} КБ')


def join(cells, cols=4):
    im = Image.new('RGBA', (CELL_W * cols, CELL_H * math.ceil(len(cells) / cols)))
    for i, c in enumerate(cells):
        im.alpha_composite(c, (i % cols * CELL_W, i // cols * CELL_H))
    return im


def job_png(job):
    d = f'{JOBS}/{job}/workspace/assets'
    files = sorted(f for f in os.listdir(d) if f.endswith('.png'))
    return Image.open(f'{d}/{files[0]}').convert('RGBA')


for (role, look), job in PEOPLE.items():
    # рост — по стоящей (клетка 0)
    save(join(figure_cells(grid(job_png(job), 4, 3), 4, 0)), f'{OUT}/people-{role}-{look}.webp')

# у Круэллы прямо стоит только шаг «ноги рядом» (клетка 5)
save(join(figure_cells(grid(job_png(LEAD), 4, 2), 4, 5)), f'{OUT}/lead-extra.webp')

for g, job in MASCOTS.items():
    # прямо стоит «хлопает» (клетка 3) — по ней рост, как у стоящего на листе площади
    save(join(figure_cells(grid(job_png(job), 4, 1), 4, 3)), f'{OUT}/mascot-extra-{g}.webp')

for role, job in STAFF.items():
    save(join(figure_cells(grid(job_png(job), 4, 3), 4, 0)), f'{OUT}/people-{role}.webp')

# ряд — группа в порядке GROUPS (src/engine/types.ts); рост — по стоящему (клетка 4)
kids = [c for g in MASCOTS for c in figure_cells(grid(job_png(f'kid-{g}-001'), 4, 2), 4, 4)]
save(join(kids, 8), f'{OUT}/kids.webp', k=1 / 3)
